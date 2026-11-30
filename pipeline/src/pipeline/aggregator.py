"""ANP and EIA historical price series aggregation engine using Polars."""

from __future__ import annotations

import codecs
import csv
import io
import logging
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import polars as pl

from pipeline.config import PipelineConfig
from pipeline.models import (
    FuelSeries,
    PricePoint,
    PricesHistory,
    SimulationParameters,
    SourcesCatalog,
    get_current_iso_timestamp,
)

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

    return lf.select(
        [pl.col(k).alias(v) for k, v in header_mapping.items()]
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

        # Get all distinct weeks chronologically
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

            # Check state-level samples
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
                    price_nominal=round(float(weekly_median), 3),
                    price_mj=None,  # Will be enriched with LHV
                    is_fallback=use_fallback,
                    sample_size=total_samples,
                )
            )

        results[prod_key] = price_points

    return results, stats


def parse_brent_csv(file_path: Path) -> list[PricePoint]:
    """Parse EIA Europe Brent spot weekly price CSV series."""
    if not file_path.exists():
        return []

    df = (
        pl.read_csv(file_path, ignore_errors=True)
        .with_columns(
            pl.col("Date")
            .str.strptime(pl.Date, format="%Y-%m-%d", strict=False)
            .alias("date"),
            pl.col("Price").cast(pl.Float64, strict=False).alias("price"),
        )
        .filter(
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
        .sort("week")
    )

    points: list[PricePoint] = []
    for row in df.iter_rows(named=True):
        points.append(
            PricePoint(
                week=row["week"],
                date=str(row["date"]),
                price_nominal=round(float(row["price"]), 2),
                price_mj=None,
                is_fallback=False,
                sample_size=1,
            )
        )
    return points


def _extract_aneel_tariff_periods(
    file_path: Path,
    config: PipelineConfig,
) -> list[tuple[str, str, str, float]]:
    """Extract chronological ex-tax ANEEL tariff periods (start, end, reh, base_kwh).

    Prefers Group A4 Verde (off-peak MWh energy + contracted kW demand amortized
    over ``config.depot_monthly_kwh_reference``), falling back to Group B3 Convencional.
    """
    if not file_path.exists():
        raise FileNotFoundError(f"ANEEL data file not found at: {file_path}")

    lf = pl.scan_csv(
        file_path,
        separator=";",
        encoding="utf8-lossy",
        ignore_errors=True,
    )

    base_lf = lf.filter(
        (pl.col("SigAgente").str.strip_chars() == config.aneel_distributor)
        & (pl.col("DscBaseTarifaria").str.strip_chars() == "Tarifa de Aplicação")
        & (pl.col("DscDetalhe").str.strip_chars() == "Não se aplica")
    )

    periods: list[tuple[str, str, str, float]] = []

    if config.aneel_depot_subgroup == "A4":
        a4_energy = (
            base_lf.filter(
                (pl.col("DscSubGrupo").str.strip_chars() == "A4")
                & (
                    pl.col("DscModalidadeTarifaria").str.strip_chars()
                    == config.aneel_depot_modality
                )
                & (pl.col("NomPostoTarifario").str.strip_chars() == "Fora ponta")
                & (pl.col("DscUnidadeTerciaria").str.strip_chars() == "MWh")
            )
            .select(
                ["DatInicioVigencia", "DatFimVigencia", "DscREH", "VlrTUSD", "VlrTE"]
            )
            .unique()
            .collect()
        )
        a4_demand = (
            base_lf.filter(
                (pl.col("DscSubGrupo").str.strip_chars() == "A4")
                & (
                    pl.col("DscModalidadeTarifaria").str.strip_chars()
                    == config.aneel_depot_modality
                )
                & (pl.col("DscUnidadeTerciaria").str.strip_chars() == "kW")
            )
            .select(["DatInicioVigencia", "DatFimVigencia", "DscREH", "VlrTUSD"])
            .unique()
            .collect()
        )
        if not a4_energy.is_empty() and not a4_demand.is_empty():
            joined = a4_energy.join(
                a4_demand,
                on=["DatInicioVigencia", "DatFimVigencia", "DscREH"],
                suffix="_dem",
            ).sort("DatInicioVigencia")
            for row in joined.iter_rows(named=True):
                tusd_mwh = float(str(row["VlrTUSD"]).replace(",", "."))
                te_mwh = float(str(row["VlrTE"]).replace(",", "."))
                demand_kw = float(str(row["VlrTUSD_dem"]).replace(",", "."))
                energy_kwh = (tusd_mwh + te_mwh) / 1000.0
                demand_kwh = (
                    demand_kw * config.depot_charger_kw
                ) / config.depot_monthly_kwh_reference
                periods.append(
                    (
                        str(row["DatInicioVigencia"]).strip(),
                        str(row["DatFimVigencia"]).strip(),
                        str(row["DscREH"]).strip(),
                        energy_kwh + demand_kwh,
                    )
                )
            if periods:
                return periods

    df = (
        base_lf.filter(
            (pl.col("DscSubGrupo").str.strip_chars() == "B3")
            & (pl.col("DscModalidadeTarifaria").str.strip_chars() == "Convencional")
            & (pl.col("DscUnidadeTerciaria").str.strip_chars() == "MWh")
        )
        .select(["DatInicioVigencia", "DatFimVigencia", "DscREH", "VlrTUSD", "VlrTE"])
        .unique()
        .sort("DatInicioVigencia")
        .collect()
    )

    if df.is_empty():
        raise ValueError(
            f"No valid A4/B3 commercial tariff found for distributor '{config.aneel_distributor}' in {file_path}"
        )

    for row in df.iter_rows(named=True):
        vlr_tusd = float(str(row["VlrTUSD"]).replace(",", "."))
        vlr_te = float(str(row["VlrTE"]).replace(",", "."))
        periods.append(
            (
                str(row["DatInicioVigencia"]).strip(),
                str(row["DatFimVigencia"]).strip(),
                str(row["DscREH"]).strip(),
                (vlr_tusd + vlr_te) / 1000.0,
            )
        )
    return periods


def parse_aneel_csv(
    file_path: Path,
    config: PipelineConfig,
) -> tuple[float, str, str]:
    """Parse ANEEL distribution tariff CSV to extract latest depot electricity price with taxes.

    Returns:
        (price_kwh_with_tax, reh_resolution, effective_date)
    """
    periods = _extract_aneel_tariff_periods(file_path, config)
    vigencia, _, reh, base_kwh = periods[-1]
    effective_kwh = base_kwh / (
        1.0 - config.electricity_effective_tax_rate_on(vigencia)
    )
    return round(effective_kwh, 2), reh, vigencia


def aggregate_aneel_series(
    file_path: Path,
    reference_points: list[PricePoint],
    config: PipelineConfig,
    eletrico_lhv: float | None = None,
) -> list[PricePoint]:
    """Build weekly electricity tariff series aligned to reference ISO weeks with historical ICMS."""
    if not file_path.exists() or not reference_points:
        return []

    periods = _extract_aneel_tariff_periods(file_path, config)
    points: list[PricePoint] = []

    for ref_pt in reference_points:
        ref_date = ref_pt.date
        matched = next(
            (
                p
                for p in reversed(periods)
                if p[0] <= ref_date and (not p[1] or ref_date <= p[1])
            ),
            None,
        )
        if matched is None:
            matched = next((p for p in reversed(periods) if p[0] <= ref_date), None)
        if matched is None:
            continue

        _, _, _, base_kwh = matched
        tax_rate = config.electricity_effective_tax_rate_on(ref_date)
        price_kwh = round(base_kwh / (1.0 - tax_rate), 2)
        price_mj = (
            round(price_kwh / eletrico_lhv, 4)
            if eletrico_lhv and eletrico_lhv > 0
            else None
        )
        points.append(
            PricePoint(
                week=ref_pt.week,
                date=ref_date,
                price_nominal=price_kwh,
                price_mj=price_mj,
                is_fallback=False,
                sample_size=1,
            )
        )

    return points


def _enrich_anp_points_with_energy(
    points: list[PricePoint], lhv: float
) -> list[PricePoint]:
    """Attach R$/MJ energy-normalized prices to ANP PricePoints."""
    return [
        PricePoint(
            week=pt.week,
            date=pt.date,
            price_nominal=pt.price_nominal,
            price_mj=round(pt.price_nominal / lhv, 4) if lhv > 0 else None,
            is_fallback=pt.is_fallback,
            sample_size=pt.sample_size,
        )
        for pt in points
    ]


def validate_prices_history_gates(
    history: PricesHistory,
    stats: AnpAggregationStats | None,
    config: PipelineConfig,
    sources_catalog: SourcesCatalog | None = None,
    reference_date: date | None = None,
) -> tuple[list[str], list[str]]:
    """Validate built PricesHistory and ingestion metrics against Methodology §8.2 gates.

    Returns ``(errors, warnings)``. Data-integrity violations are returned as errors;
    wall-clock dataset staleness is returned as a warning to keep builds reproducible.
    """
    errors: list[str] = []
    warnings: list[str] = []
    today = reference_date or date.today()

    if stats is not None:
        if stats.files_scanned == 0 or stats.kept_rows == 0:
            errors.append("No valid ANP rows ingested across input files.")
        elif stats.dropped_ratio > config.max_dropped_row_ratio:
            errors.append(
                f"ANP dropped-row ratio {stats.dropped_ratio:.2%} exceeds limit "
                f"{config.max_dropped_row_ratio:.2%} ({stats.dropped_rows}/{stats.total_rows})."
            )

    known_sources = (
        {s.id for s in sources_catalog.sources} if sources_catalog is not None else None
    )

    for fuel_key in ("diesel_s10", "gnv"):
        series_obj = history.fuels.get(fuel_key)
        if not series_obj or not series_obj.series:
            errors.append(f"Missing weekly ANP series for '{fuel_key}'.")
            continue

        pts = series_obj.series
        if len(pts) < config.min_baseline_weeks:
            errors.append(
                f"Fuel '{fuel_key}' has only {len(pts)} weeks "
                f"(minimum {config.min_baseline_weeks} required)."
            )

        baseline_pts = pts[-config.baseline_window_weeks :]
        baseline_fb_ratio = sum(1 for pt in baseline_pts if pt.is_fallback) / len(
            baseline_pts
        )
        if baseline_fb_ratio > config.max_baseline_fallback_ratio:
            errors.append(
                f"Fuel '{fuel_key}' baseline fallback ratio {baseline_fb_ratio:.1%} "
                f"exceeds limit {config.max_baseline_fallback_ratio:.1%}."
            )

        overall_fb_ratio = sum(1 for pt in pts if pt.is_fallback) / len(pts)
        if overall_fb_ratio > config.max_overall_fallback_ratio:
            errors.append(
                f"Fuel '{fuel_key}' overall fallback ratio {overall_fb_ratio:.1%} "
                f"exceeds limit {config.max_overall_fallback_ratio:.1%}."
            )

        try:
            latest_date = date.fromisoformat(pts[-1].date)
            age_days = (today - latest_date).days
            if age_days > config.max_staleness_days:
                warnings.append(
                    f"Fuel '{fuel_key}' latest observation {pts[-1].date} is {age_days} days old "
                    f"(threshold {config.max_staleness_days} days)."
                )
        except ValueError:
            errors.append(
                f"Fuel '{fuel_key}' has invalid latest date '{pts[-1].date}'."
            )

    for fuel_key, series_obj in history.fuels.items():
        if known_sources is not None and series_obj.source_id not in known_sources:
            errors.append(
                f"Fuel '{fuel_key}' references unknown source_id '{series_obj.source_id}'."
            )
        bad_price = next(
            (
                pt
                for pt in series_obj.series
                if pt.price_nominal <= 0
                or (pt.price_mj is not None and pt.price_mj <= 0)
            ),
            None,
        )
        if bad_price is not None:
            errors.append(
                f"Fuel '{fuel_key}' has non-positive price at week {bad_price.week}."
            )
        bad_sample = next(
            (
                pt
                for pt in series_obj.series
                if pt.sample_size is not None
                and pt.sample_size < config.min_week_sample_size
            ),
            None,
        )
        if bad_sample is not None:
            errors.append(
                f"Fuel '{fuel_key}' has sample_size={bad_sample.sample_size} at week {bad_sample.week}."
            )

    return errors, warnings


def build_prices_history(
    anp_files: list[Path],
    brent_file: Path | None,
    parameters: SimulationParameters,
    config: PipelineConfig,
    retrieved_at_by_source: dict[str, str] | None = None,
    aneel_file: Path | None = None,
) -> tuple[PricesHistory, AnpAggregationStats]:
    """Build complete weekly PricesHistory dataset and return ANP ingestion metrics."""
    anp_series, stats = aggregate_anp_series(anp_files, config)

    diesel_lhv = parameters.vehicles["diesel"].energy_density.value
    gnv_lhv = parameters.vehicles["gnv"].energy_density.value
    eletrico_vehicle = parameters.vehicles.get("eletrico")
    eletrico_lhv = eletrico_vehicle.energy_density.value if eletrico_vehicle else 3.6

    diesel_points = _enrich_anp_points_with_energy(
        anp_series.get("diesel_s10", []), diesel_lhv
    )
    gnv_points = _enrich_anp_points_with_energy(anp_series.get("gnv", []), gnv_lhv)

    brent_points = []
    if brent_file and brent_file.exists():
        brent_points = parse_brent_csv(brent_file)

    reference_points = diesel_points or gnv_points
    eletrico_points: list[PricePoint] = []
    if aneel_file and aneel_file.exists() and reference_points:
        eletrico_points = aggregate_aneel_series(
            aneel_file, reference_points, config, eletrico_lhv=eletrico_lhv
        )

    retrieved_map = retrieved_at_by_source or {}
    fuels = {
        "diesel_s10": FuelSeries(
            source_id=config.anp_source_id,
            retrieved_at=retrieved_map.get(config.anp_source_id),
            unit_nominal="R$/L",
            unit_energy="R$/MJ",
            series=diesel_points,
        ),
        "gnv": FuelSeries(
            source_id=config.anp_source_id,
            retrieved_at=retrieved_map.get(config.anp_source_id),
            unit_nominal="R$/m³",
            unit_energy="R$/MJ",
            series=gnv_points,
        ),
        "brent": FuelSeries(
            source_id=config.brent_source_id,
            retrieved_at=retrieved_map.get(config.brent_source_id),
            unit_nominal="US$/bbl",
            unit_energy=None,
            series=brent_points,
        ),
    }

    if eletrico_points:
        fuels["eletrico"] = FuelSeries(
            source_id=config.aneel_source_id,
            retrieved_at=retrieved_map.get(config.aneel_source_id),
            unit_nominal="R$/kWh",
            unit_energy="R$/MJ",
            series=eletrico_points,
        )

    history = PricesHistory(
        generated_at=get_current_iso_timestamp(),
        reference_uf=config.reference_uf,
        fuels=fuels,
    )
    return history, stats
