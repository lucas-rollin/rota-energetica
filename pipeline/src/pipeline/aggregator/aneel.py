"""ANEEL electricity tariff CSV parsing and weekly series builder."""

from __future__ import annotations

import io
import math
from dataclasses import dataclass
from pathlib import Path

import polars as pl

from pipeline.aggregator.anp import detect_file_encoding
from pipeline.config import PipelineConfig
from pipeline.models import PricePoint, round_half_up


@dataclass(frozen=True)
class AneelTariffSummary:
    """Latest commercial depot electricity tariff and 1-truck sensitivity estimate."""

    price_kwh: float
    reh: str
    vigencia: str
    single_truck_price_kwh: float


def _parse_br_float(raw: object, field_name: str, file_path: Path) -> float:
    text = str(raw).strip().replace(",", ".")
    val = float(text)
    if not math.isfinite(val):
        raise ValueError(
            f"Non-finite ANEEL value for '{field_name}' ({raw!r}) in {file_path}"
        )
    return val


def _scan_aneel_csv_clean(file_path: Path) -> pl.LazyFrame:
    encoding = detect_file_encoding(file_path)
    if encoding in ("utf-8", "utf-8-sig"):
        return pl.scan_csv(
            file_path,
            separator=";",
            encoding="utf8",
            ignore_errors=False,
            infer_schema_length=0,
        )
    utf8_bytes = file_path.read_bytes().decode(encoding).encode("utf-8")
    return pl.read_csv(
        io.BytesIO(utf8_bytes),
        separator=";",
        encoding="utf8",
        ignore_errors=False,
        infer_schema_length=0,
    ).lazy()


def _assert_unique_vigencia(
    df: pl.DataFrame,
    distributor: str,
    file_path: Path,
) -> None:
    """Assert at most one tariff row exists per DatInicioVigencia."""
    dups = (
        df.with_columns(pl.col("DatInicioVigencia").cast(pl.String).str.strip_chars())
        .group_by("DatInicioVigencia")
        .len()
        .filter(pl.col("len") > 1)
    )
    if not dups.is_empty():
        dup_dates = sorted(str(d) for d in dups["DatInicioVigencia"].to_list())
        raise ValueError(
            f"Ambiguous ANEEL tariff rows for distributor '{distributor}' in {file_path}: "
            f"duplicate DatInicioVigencia values {dup_dates}"
        )


def _extract_aneel_tariff_components(
    file_path: Path,
    config: PipelineConfig,
) -> list[tuple[str, str, str, float, float]]:
    """Extract chronological ex-tax ANEEL tariff periods (start, end, reh, energy_kwh, demand_kw)."""
    if not file_path.exists():
        raise FileNotFoundError(f"ANEEL data file not found at: {file_path}")

    lf = _scan_aneel_csv_clean(file_path)

    base_lf = lf.filter(
        (pl.col("SigAgente").str.strip_chars() == config.aneel_distributor)
        & (pl.col("DscBaseTarifaria").str.strip_chars() == "Tarifa de Aplicação")
        & (pl.col("DscClasse").str.strip_chars() == "Não se aplica")
        & (pl.col("DscSubClasse").str.strip_chars() == "Não se aplica")
        & (pl.col("DscDetalhe").str.strip_chars() == "Não se aplica")
    )

    periods: list[tuple[str, str, str, float, float]] = []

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
                [
                    pl.col("DatInicioVigencia").str.strip_chars(),
                    pl.col("DatFimVigencia").fill_null("").str.strip_chars(),
                    pl.col("DscREH").str.strip_chars(),
                    pl.col("VlrTUSD").str.strip_chars(),
                    pl.col("VlrTE").str.strip_chars(),
                ]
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
            .select(
                [
                    pl.col("DatInicioVigencia").str.strip_chars(),
                    pl.col("DatFimVigencia").fill_null("").str.strip_chars(),
                    pl.col("DscREH").str.strip_chars(),
                    pl.col("VlrTUSD").str.strip_chars(),
                ]
            )
            .unique()
            .collect()
        )
        if not a4_energy.is_empty():
            # nulls_equal keeps open-ended periods (empty DatFimVigencia) in the join.
            joined = a4_energy.join(
                a4_demand,
                on=["DatInicioVigencia", "DatFimVigencia", "DscREH"],
                suffix="_dem",
                nulls_equal=True,
            ).sort("DatInicioVigencia")
            latest_start = a4_energy["DatInicioVigencia"].max()
            if joined.is_empty() or joined["DatInicioVigencia"].max() != latest_start:
                raise ValueError(
                    f"Latest A4 {config.aneel_depot_modality} energy tariff "
                    f"(vigência {latest_start}) for '{config.aneel_distributor}' has no "
                    f"matching kW demand row in {file_path}"
                )
            _assert_unique_vigencia(joined, config.aneel_distributor, file_path)
            for row in joined.iter_rows(named=True):
                tusd_mwh = _parse_br_float(row["VlrTUSD"], "VlrTUSD", file_path)
                te_mwh = _parse_br_float(row["VlrTE"], "VlrTE", file_path)
                demand_kw = _parse_br_float(
                    row["VlrTUSD_dem"], "VlrTUSD_dem", file_path
                )
                energy_kwh = (tusd_mwh + te_mwh) / 1000.0
                periods.append(
                    (
                        str(row["DatInicioVigencia"]),
                        str(row["DatFimVigencia"]),
                        str(row["DscREH"]),
                        energy_kwh,
                        demand_kw,
                    )
                )
            return periods

    df = (
        base_lf.filter(
            (pl.col("DscSubGrupo").str.strip_chars() == "B3")
            & (pl.col("DscModalidadeTarifaria").str.strip_chars() == "Convencional")
            & (pl.col("DscUnidadeTerciaria").str.strip_chars() == "MWh")
        )
        .select(
            [
                pl.col("DatInicioVigencia").str.strip_chars(),
                pl.col("DatFimVigencia").fill_null("").str.strip_chars(),
                pl.col("DscREH").str.strip_chars(),
                pl.col("VlrTUSD").str.strip_chars(),
                pl.col("VlrTE").str.strip_chars(),
            ]
        )
        .unique()
        .sort("DatInicioVigencia")
        .collect()
    )

    if df.is_empty():
        raise ValueError(
            f"No valid A4/B3 commercial tariff found for distributor '{config.aneel_distributor}' in {file_path}"
        )
    _assert_unique_vigencia(df, config.aneel_distributor, file_path)

    for row in df.iter_rows(named=True):
        vlr_tusd = _parse_br_float(row["VlrTUSD"], "VlrTUSD", file_path)
        vlr_te = _parse_br_float(row["VlrTE"], "VlrTE", file_path)
        periods.append(
            (
                str(row["DatInicioVigencia"]),
                str(row["DatFimVigencia"]),
                str(row["DscREH"]),
                (vlr_tusd + vlr_te) / 1000.0,
                0.0,
            )
        )
    return periods


def _extract_aneel_tariff_periods(
    file_path: Path,
    config: PipelineConfig,
) -> list[tuple[str, str, str, float]]:
    """Extract chronological ex-tax ANEEL tariff periods (start, end, reh, base_kwh)."""
    raw_components = _extract_aneel_tariff_components(file_path, config)
    return [
        (
            start,
            end,
            reh,
            energy_kwh
            + (demand_kw * config.depot_charger_kw)
            / config.depot_monthly_kwh_reference,
        )
        for start, end, reh, energy_kwh, demand_kw in raw_components
    ]


def parse_aneel_tariff_detail(
    file_path: Path,
    config: PipelineConfig,
    single_truck_monthly_kwh: float = 120000.0 / (0.8 * 0.9) / 12.0,
) -> AneelTariffSummary:
    """Parse latest depot electricity tariff plus dynamic 1-truck sensitivity tariff."""
    components = _extract_aneel_tariff_components(file_path, config)
    vigencia, _, reh, energy_kwh, demand_kw = components[-1]
    tax_denom = 1.0 - config.electricity_effective_tax_rate_on(vigencia)
    depot_base_kwh = (
        energy_kwh
        + (demand_kw * config.depot_charger_kw) / config.depot_monthly_kwh_reference
    )
    single_base_kwh = energy_kwh + (
        (demand_kw * config.depot_charger_kw) / single_truck_monthly_kwh
        if single_truck_monthly_kwh > 0
        else 0.0
    )
    return AneelTariffSummary(
        price_kwh=round_half_up(depot_base_kwh / tax_denom, 2),
        reh=reh,
        vigencia=vigencia,
        single_truck_price_kwh=round_half_up(single_base_kwh / tax_denom, 2),
    )


def parse_aneel_csv(
    file_path: Path,
    config: PipelineConfig,
) -> tuple[float, str, str]:
    """Parse ANEEL distribution tariff CSV to extract latest depot electricity price with taxes.

    Returns:
        (price_kwh_with_tax, reh_resolution, effective_date)
    """
    summary = parse_aneel_tariff_detail(file_path, config)
    return summary.price_kwh, summary.reh, summary.vigencia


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
        price_kwh = round_half_up(base_kwh / (1.0 - tax_rate), 2)
        price_mj = (
            round_half_up(price_kwh / eletrico_lhv, 4)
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
