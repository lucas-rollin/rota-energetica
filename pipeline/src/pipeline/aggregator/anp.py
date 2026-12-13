"""ANP weekly fuel price CSV ingestion and hierarchical municipal aggregation."""

from __future__ import annotations

import codecs
import csv
import hashlib
import io
import logging
from dataclasses import dataclass
from datetime import date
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
    target_total_rows: int | None = None
    target_kept_rows: int | None = None
    target_dropped_rows: int | None = None
    overlapping_file_pairs: tuple[tuple[str, str], ...] = ()

    @property
    def dropped_ratio(self) -> float:
        if self.target_total_rows is not None and self.target_total_rows > 0:
            dropped = (
                self.target_dropped_rows if self.target_dropped_rows is not None else 0
            )
            return dropped / self.target_total_rows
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
        .str.strip_chars()
        .str.strptime(pl.Date, format="%d/%m/%Y", strict=False)
        .alias("date"),
        pl.col("valor_venda")
        .str.strip_chars()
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
    """Filter valid ANP rows with finite positive prices and attach ISO week labels."""
    return (
        frame.filter(
            pl.col("date").is_not_null()
            & pl.col("price").is_not_null()
            & pl.col("price").is_finite()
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


ANP_PRODUCT_KEY_MAP: dict[str, str] = {
    "DIESEL S10": "diesel_s10",
    "GNV": "gnv",
}


def _file_sha256(file_path: Path) -> str:
    digest = hashlib.sha256()
    with open(file_path, "rb") as fh:
        while chunk := fh.read(1_048_576):
            digest.update(chunk)
    return digest.hexdigest()


def aggregate_anp_series(
    anp_files: list[Path],
    config: PipelineConfig,
) -> tuple[dict[str, list[PricePoint]], AnpAggregationStats]:
    """Aggregate weekly ANP fuel prices and return row-accounting statistics."""
    target_products = tuple(p.strip().upper() for p in config.anp_products)
    results: dict[str, list[PricePoint]] = {
        ANP_PRODUCT_KEY_MAP.get(p, p.lower().replace(" ", "_")): []
        for p in target_products
    }
    if not anp_files:
        return (
            results,
            AnpAggregationStats(
                files_scanned=0,
                total_rows=0,
                kept_rows=0,
                dropped_rows=0,
            ),
        )

    raw_frames: list[pl.LazyFrame] = []
    non_utf8_files: list[str] = []
    seen_hashes: dict[str, str] = {}
    scanned_count = 0

    for idx, f in enumerate(anp_files):
        file_hash = _file_sha256(f)
        if file_hash in seen_hashes:
            logger.warning(
                "Skipping exact duplicate ANP input '%s' (identical SHA-256 to '%s').",
                f.name,
                seen_hashes[file_hash],
            )
            continue
        seen_hashes[file_hash] = f.name
        scanned_count += 1
        enc = detect_file_encoding(f)
        if enc not in ("utf-8", "utf-8-sig"):
            non_utf8_files.append(f.name)
        raw_frames.append(
            _scan_anp_normalized_raw(f, encoding=enc).with_columns(
                pl.lit(idx).alias("_file_idx"),
                pl.lit(f.name).alias("_file_name"),
            )
        )

    df_raw = pl.concat(raw_frames).collect()
    total_rows = df_raw.height
    df_all = _filter_valid_anp_rows(df_raw)
    kept_rows = df_all.height
    dropped_rows = total_rows - kept_rows

    df_target_raw = df_raw.filter(pl.col("produto").is_in(target_products))
    target_total_rows = df_target_raw.height
    df_target = df_all.filter(pl.col("produto").is_in(target_products))
    target_kept_rows = df_target.height
    target_dropped_rows = target_total_rows - target_kept_rows

    # Detect overlapping date intervals across distinct ANP CSV inputs
    spans_df = (
        df_target.group_by(["_file_idx", "_file_name"])
        .agg(
            pl.col("date").min().alias("min_date"),
            pl.col("date").max().alias("max_date"),
        )
        .sort(["min_date", "max_date", "_file_idx"])
    )
    overlapping_pairs: list[tuple[str, str]] = []
    file_spans: list[tuple[str, date, date]] = [
        (r["_file_name"], r["min_date"], r["max_date"])
        for r in spans_df.iter_rows(named=True)
    ]
    for i in range(len(file_spans)):
        name_a, _, max_a = file_spans[i]
        for j in range(i + 1, len(file_spans)):
            name_b, min_b, _ = file_spans[j]
            if min_b <= max_a:
                overlapping_pairs.append((name_a, name_b))
                logger.warning(
                    "Overlapping ANP input date ranges detected between '%s' and '%s'.",
                    name_a,
                    name_b,
                )
            else:
                break

    stats = AnpAggregationStats(
        files_scanned=scanned_count,
        total_rows=total_rows,
        kept_rows=kept_rows,
        dropped_rows=dropped_rows,
        non_utf8_files=tuple(non_utf8_files),
        target_total_rows=target_total_rows,
        target_kept_rows=target_kept_rows,
        target_dropped_rows=target_dropped_rows,
        overlapping_file_pairs=tuple(overlapping_pairs),
    )
    if target_dropped_rows > 0:
        logger.info(
            "ANP ingestion kept %d/%d target rows (dropped %d invalid/empty price rows, %.2f%%).",
            target_kept_rows,
            target_total_rows,
            target_dropped_rows,
            stats.dropped_ratio * 100,
        )

    for anp_prod_name in target_products:
        prod_key = ANP_PRODUCT_KEY_MAP.get(
            anp_prod_name, anp_prod_name.lower().replace(" ", "_")
        )
        df_prod = df_target.filter(pl.col("produto") == anp_prod_name)
        if df_prod.is_empty():
            results[prod_key] = []
            continue

        week_starts = df_prod.group_by("week").agg(
            pl.col("date").min().alias("start_date")
        )
        # Hierarchical aggregation:
        # 1. Municipality median (grouped by (week, uf, municipio) to avoid merging homonyms)
        # 2. State/National median of municipality medians
        state_weekly = (
            df_prod.filter(pl.col("uf") == config.reference_uf)
            .group_by(["week", "uf", "municipio"])
            .agg(
                pl.col("price").median().alias("muni_median"),
                pl.len().alias("muni_samples"),
            )
            .group_by("week")
            .agg(
                pl.len().alias("state_munis"),
                pl.col("muni_median").median().alias("state_median"),
                pl.col("muni_samples").sum().alias("state_samples"),
            )
        )
        nat_weekly = (
            df_prod.group_by(["week", "uf", "municipio"])
            .agg(
                pl.col("price").median().alias("muni_median"),
                pl.len().alias("muni_samples"),
            )
            .group_by("week")
            .agg(
                pl.col("muni_median").median().alias("nat_median"),
                pl.col("muni_samples").sum().alias("nat_samples"),
            )
        )

        weekly_df = (
            week_starts.join(nat_weekly, on="week", how="inner")
            .join(state_weekly, on="week", how="left")
            .with_columns(
                (
                    pl.col("state_munis").fill_null(0)
                    < config.min_municipalities_per_week
                ).alias("is_fallback")
            )
            .with_columns(
                pl.when(pl.col("is_fallback"))
                .then(pl.col("nat_median"))
                .otherwise(pl.col("state_median"))
                .alias("weekly_median"),
                pl.when(pl.col("is_fallback"))
                .then(pl.col("nat_samples"))
                .otherwise(pl.col("state_samples"))
                .alias("sample_size"),
            )
            .sort("week")
        )

        results[prod_key] = [
            PricePoint(
                week=row["week"],
                date=str(row["start_date"]),
                price_nominal=round_half_up(float(row["weekly_median"]), 3),
                price_mj=None,
                is_fallback=bool(row["is_fallback"]),
                sample_size=int(row["sample_size"]),
            )
            for row in weekly_df.iter_rows(named=True)
        ]

    return results, stats
