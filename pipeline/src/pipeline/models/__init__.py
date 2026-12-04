"""Data models, serialization, and JSON Schema export for the pipeline."""

from __future__ import annotations

import json
from pathlib import Path

from pipeline.models.benchmarks import (
    EnergyCostBenchmark,
    GlobalBenchmarksCatalog,
    LegalLimitsWhtc,
    LocalPollutantsCatalog,
    PowertrainPollutants,
    RegionBenchmark,
    WtwEmissionsBenchmark,
)
from pipeline.models.common import (
    JsonCatalogModel,
    QualityBadge,
    SourceCategory,
    SourceId,
    get_current_iso_timestamp,
    has_payload_changed,
    round_half_up,
    save_if_payload_changed,
)
from pipeline.models.corridors import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    FreightCorridor,
    FuelStation,
    PowertrainEvaluation,
    RefuelingPoints,
    StationStatus,
    StationTechnology,
)
from pipeline.models.parameters import (
    GeneralParameters,
    ParameterItem,
    SimulationParameters,
    VehicleParameters,
    compute_biomethane_consumption,
    compute_diesel_blended_lhv,
)
from pipeline.models.prices import (
    DefaultPriceItem,
    DefaultPricesCatalog,
    FuelSeries,
    PricePoint,
    PricesHistory,
)
from pipeline.models.sources import Entry, Manifest, Source, SourcesCatalog


def export_all_schemas(schemas_dir: Path) -> dict[str, Path]:
    """Export JSON Schema for all models to target directory."""
    schemas_dir.mkdir(parents=True, exist_ok=True)
    results: dict[str, Path] = {}
    schema_map = {
        "manifest.schema.json": Manifest,
        "parameters.schema.json": SimulationParameters,
        "sources.schema.json": SourcesCatalog,
        "prices_history.schema.json": PricesHistory,
        "default_prices.schema.json": DefaultPricesCatalog,
        "corridors.schema.json": CorridorsCatalog,
        "corridor_fuel_stations.schema.json": CorridorFuelStationsCatalog,
        "local_pollutants.schema.json": LocalPollutantsCatalog,
        "global_benchmarks.schema.json": GlobalBenchmarksCatalog,
    }
    for filename, model_cls in schema_map.items():
        out_file = schemas_dir / filename
        schema = model_cls.model_json_schema()
        schema = {"$schema": "https://json-schema.org/draft/2020-12/schema", **schema}
        out_file.write_text(
            json.dumps(schema, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        results[filename] = out_file
    return results


__all__ = [
    "CorridorFuelStationsCatalog",
    "CorridorsCatalog",
    "DefaultPriceItem",
    "DefaultPricesCatalog",
    "EnergyCostBenchmark",
    "Entry",
    "FreightCorridor",
    "FuelSeries",
    "FuelStation",
    "GeneralParameters",
    "GlobalBenchmarksCatalog",
    "JsonCatalogModel",
    "LegalLimitsWhtc",
    "LocalPollutantsCatalog",
    "Manifest",
    "ParameterItem",
    "PowertrainEvaluation",
    "PowertrainPollutants",
    "PricePoint",
    "PricesHistory",
    "QualityBadge",
    "RefuelingPoints",
    "RegionBenchmark",
    "SimulationParameters",
    "Source",
    "SourceCategory",
    "SourceId",
    "SourcesCatalog",
    "StationStatus",
    "StationTechnology",
    "VehicleParameters",
    "WtwEmissionsBenchmark",
    "compute_biomethane_consumption",
    "compute_diesel_blended_lhv",
    "export_all_schemas",
    "get_current_iso_timestamp",
    "has_payload_changed",
    "round_half_up",
    "save_if_payload_changed",
    "export_all_schemas",
    "get_current_iso_timestamp",
    "has_payload_changed",
    "save_if_payload_changed",
]
