"""ANP weekly fuel price CSV ingestion and hierarchical municipal aggregation."""

from __future__ import annotations

import codecs
import csv
import io
import logging
from dataclasses import dataclass
from pathlib import Path

import polars as pl

from pipeline.config import PipelineConfig
from pipeline.models import PricePoint, round_half_up

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AnpAggregationStats:
    """Row-accounting metrics collected during ANP CSV ingestion."""

    files_scanned: int
    total_rows: int
    kept_rows: int
    dropped_rows: int
    non_utf8_files: tuple[str, ...] = ()

    @property
    def dropped_ratio(self) -> float:
        return (self.dropped_rows / self.total_rows) if self.total_rows > 0 else 0.0


def detect_file_encoding(file_path: Path, sample_bytes: int = 262_144) -> str:
    """Detect file encoding: UTF-8 with BOM, valid BOM-less UTF-8, or cp1252 fallback."""
    with open(file_path, "rb") as f:
        sample = f.read(sample_bytes)

    if sample.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"

    decoder = codecs.getincrementaldecoder("utf-8")(errors="strict")
    try:
        decoder.decode(sample, final=len(sample) < sample_bytes)
        return "utf-8"
    except UnicodeDecodeError:
        return "cp1252"


def normalize_headers(file_path: Path, encoding: str | None = None) -> dict[str, str]:
    """Map raw ANP Portuguese headers to normalized canonical internal names."""
    resolved_encoding = encoding or detect_file_encoding(file_path)
    with open(file_path, encoding=resolved_encoding, errors="strict") as f:
        reader = csv.reader(f, delimiter=";")
        header = next(reader)

    if any("\ufffd" in col for col in header):
        raise ValueError(
            f"Corrupted header characters detected in '{file_path}' (encoding={resolved_encoding})."
        )

    mapping: dict[str, str] = {}
    for col in header:
        cleaned = col.strip()
        cleaned_lower = cleaned.lower()
        if "estado" in cleaned_lower and "sigla" in cleaned_lower:
            mapping[col] = "uf"
        elif "municipio" in cleaned_lower or "município" in cleaned_lower:
            mapping[col] = "municipio"
        elif "produto" in cleaned_lower:
            mapping[col] = "produto"
        elif "data" in cleaned_lower and "coleta" in cleaned_lower:
            mapping[col] = "data_coleta"
        elif "valor" in cleaned_lower and "venda" in cleaned_lower:
            mapping[col] = "valor_venda"
        elif "unidade" in cleaned_lower and "medida" in cleaned_lower:
            mapping[col] = "unidade_medida"

    required = {"uf", "municipio", "produto", "data_coleta", "valor_venda"}
    missing = required - set(mapping.values())
    if missing:
        raise ValueError(
            f"Missing expected ANP columns {sorted(missing)} in '{file_path}'."
        )
    return mapping


def _scan_anp_normalized_raw(
    file_path: Path, encoding: str | None = None
) -> pl.LazyFrame:
    """Scan an ANP CSV cleanly using its detected encoding without silent lossy corruption."""
    resolved_encoding = encoding or detect_file_encoding(file_path)
    header_mapping = normalize_headers(file_path, encoding=resolved_encoding)

    if resolved_encoding in ("utf-8", "utf-8-sig"):
        lf = pl.scan_csv(
            file_path,
            separator=";",
            encoding="utf8",
            ignore_errors=False,
            infer_schema_length=0,
        )
    else:
        # Polars CSV scanner accepts only utf8/utf8-lossy, so transcode legacy cp1252/latin1 files cleanly.
        utf8_bytes = file_path.read_bytes().decode(resolved_encoding).encode("utf-8")
        lf = pl.read_csv(
            io.BytesIO(utf8_bytes),
            separator=";",
            encoding="utf8",
            ignore_errors=False,
            infer_schema_length=0,
        ).lazy()

    # Project only the required canonical columns in fixed order so pl.concat succeeds
    # across ANP files with varying column ordering or optional columns (e.g. unidade_medida).
    canonical_to_raw = {v: k for k, v in header_mapping.items()}
    canonical_cols = ("uf", "municipio", "produto", "data_coleta", "valor_venda")
    return lf.select(
        [pl.col(canonical_to_raw[col]).alias(col) for col in canonical_cols]
    ).with_columns(
        pl.col("data_coleta")
        .str.strptime(pl.Date, format="%d/%m/%Y", strict=False)
        .alias("date"),
        pl.col("valor_venda")
        .str.replace(",", ".")
        .cast(pl.Float64, strict=False)
        .alias("price"),
        pl.col("uf").str.strip_chars().str.to_uppercase(),
        pl.col("municipio").str.strip_chars().str.to_uppercase(),
        pl.col("produto").str.strip_chars().str.to_uppercase(),
    )


def _filter_valid_anp_rows[FrameT: (pl.LazyFrame, pl.DataFrame)](
    frame: FrameT,
) -> FrameT:
    """Filter valid ANP rows with positive prices and attach ISO week labels."""
    return (
        frame.filter(
            pl.col("date").is_not_null()
            & pl.col("price").is_not_null()
            & (pl.col("price") > 0)
        )
        .with_columns(
            pl.col("date").dt.iso_year().alias("iso_year"),
            pl.col("date").dt.week().alias("iso_week"),
        )
        .with_columns(
            pl.concat_str(
                [
                    pl.col("iso_year").cast(pl.String),
                    pl.lit("-W"),
                    pl.col("iso_week").cast(pl.String).str.zfill(2),
                ]
            ).alias("week")
        )
    )


def parse_anp_csv(file_path: Path) -> pl.LazyFrame:
    """Scan and normalize an ANP weekly price collection CSV file."""
    return _filter_valid_anp_rows(_scan_anp_normalized_raw(file_path))


def aggregate_anp_series(
    anp_files: list[Path],
    config: PipelineConfig,
) -> tuple[dict[str, list[PricePoint]], AnpAggregationStats]:
    """Aggregate weekly ANP fuel prices and return row-accounting statistics."""
    if not anp_files:
        return (
            {"diesel_s10": [], "gnv": []},
            AnpAggregationStats(
                files_scanned=0,
                total_rows=0,
                kept_rows=0,
                dropped_rows=0,
            ),
        )

    raw_frames: list[pl.LazyFrame] = []
    non_utf8_files: list[str] = []
    for f in anp_files:
        enc = detect_file_encoding(f)
        if enc not in ("utf-8", "utf-8-sig"):
            non_utf8_files.append(f.name)
        raw_frames.append(_scan_anp_normalized_raw(f, encoding=enc))

    df_raw = pl.concat(raw_frames).collect()
    total_rows = df_raw.height
    df_all = _filter_valid_anp_rows(df_raw)
    kept_rows = df_all.height
    dropped_rows = total_rows - kept_rows
    stats = AnpAggregationStats(
        files_scanned=len(anp_files),
        total_rows=total_rows,
        kept_rows=kept_rows,
        dropped_rows=dropped_rows,
        non_utf8_files=tuple(non_utf8_files),
    )
    if dropped_rows > 0:
        logger.info(
            "ANP ingestion kept %d/%d rows (dropped %d invalid/empty price rows, %.2f%%).",
            kept_rows,
            total_rows,
            dropped_rows,
            stats.dropped_ratio * 100,
        )

    product_map = {
        "DIESEL S10": "diesel_s10",
        "GNV": "gnv",
    }

    results: dict[str, list[PricePoint]] = {}

    for anp_prod_name, prod_key in product_map.items():
        df_prod = df_all.filter(pl.col("produto") == anp_prod_name)
        if df_prod.is_empty():
            results[prod_key] = []
            continue

        weeks_df = (
            df_prod.group_by("week")
            .agg(pl.col("date").min().alias("start_date"))
            .sort("week")
        )

        price_points: list[PricePoint] = []

        for row in weeks_df.iter_rows(named=True):
            week_str = row["week"]
            start_date_val = str(row["start_date"])

            df_week = df_prod.filter(pl.col("week") == week_str)

            df_state = df_week.filter(pl.col("uf") == config.reference_uf)
            state_muni_count = df_state.select(pl.col("municipio").n_unique()).item()

            use_fallback = state_muni_count < config.min_municipalities_per_week
            active_df = df_week if use_fallback else df_state

            # Hierarchical aggregation:
            # 1. Municipality median (grouped by (uf, municipio) to avoid merging homonyms)
            # 2. State/National median of municipality medians
            muni_medians = active_df.group_by(["uf", "municipio"]).agg(
                pl.col("price").median().alias("muni_median")
            )

            if muni_medians.is_empty():
                continue

            weekly_median = muni_medians.select(pl.col("muni_median").median()).item()
            total_samples = active_df.height

            price_points.append(
                PricePoint(
                    week=week_str,
                    date=start_date_val,
                    price_nominal=round_half_up(float(weekly_median), 3),
                    price_mj=None,
                    is_fallback=use_fallback,
                    sample_size=total_samples,
                )
            )

        results[prod_key] = price_points

    return results, stats
