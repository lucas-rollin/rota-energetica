"""ANP, ANEEL, and EIA historical price series aggregation package."""

from __future__ import annotations

from pathlib import Path

from pipeline.aggregator.aneel import (
    AneelTariffSummary,
    aggregate_aneel_series,
    parse_aneel_csv,
    parse_aneel_tariff_detail,
)
from pipeline.aggregator.anp import (
    AnpAggregationStats,
    aggregate_anp_series,
    detect_file_encoding,
    normalize_headers,
    parse_anp_csv,
)
from pipeline.aggregator.brent import parse_brent_csv
from pipeline.aggregator.validation import validate_prices_history_gates
from pipeline.config import PipelineConfig
from pipeline.models import (
    FuelSeries,
    PricePoint,
    PricesHistory,
    SimulationParameters,
    compute_diesel_blended_lhv,
    get_current_iso_timestamp,
    round_half_up,
)


def _enrich_anp_points_with_energy(
    points: list[PricePoint], lhv: float
) -> list[PricePoint]:
    """Attach R$/MJ energy-normalized prices to ANP PricePoints."""
    return [
        PricePoint(
            week=pt.week,
            date=pt.date,
            price_nominal=pt.price_nominal,
            price_mj=round_half_up(pt.price_nominal / lhv, 4) if lhv > 0 else None,
            is_fallback=pt.is_fallback,
            sample_size=pt.sample_size,
        )
        for pt in points
    ]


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

    diesel_lhv = compute_diesel_blended_lhv(parameters)
    gnv_density = parameters.vehicles["gnv"].energy_density
    if gnv_density is None:
        raise ValueError("vehicles.gnv.energy_density is required.")
    gnv_lhv = gnv_density.value
    eletrico_vehicle = parameters.vehicles.get("eletrico")
    eletrico_lhv = (
        eletrico_vehicle.energy_density.value
        if eletrico_vehicle and eletrico_vehicle.energy_density is not None
        else 3.6
    )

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


__all__ = [
    "AneelTariffSummary",
    "AnpAggregationStats",
    "aggregate_aneel_series",
    "aggregate_anp_series",
    "build_prices_history",
    "detect_file_encoding",
    "normalize_headers",
    "parse_aneel_csv",
    "parse_aneel_tariff_detail",
    "parse_anp_csv",
    "parse_brent_csv",
    "validate_prices_history_gates",
]
