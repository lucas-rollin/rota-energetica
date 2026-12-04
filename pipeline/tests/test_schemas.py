from __future__ import annotations

import json
from pathlib import Path

from pipeline.models import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    DefaultPricesCatalog,
    GlobalBenchmarksCatalog,
    LocalPollutantsCatalog,
    Manifest,
    PricesHistory,
    SimulationParameters,
    SourcesCatalog,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMAS_DIR = REPO_ROOT / "schemas"


def test_no_schema_drift():
    """Verify that committed JSON schemas match Pydantic model definitions."""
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
        disk_file = SCHEMAS_DIR / filename
        assert disk_file.exists(), f"Schema file '{disk_file}' must exist on disk."

        expected_schema = model_cls.model_json_schema()
        expected_schema = {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            **expected_schema,
        }

        actual_schema = json.loads(disk_file.read_text(encoding="utf-8"))

        assert actual_schema == expected_schema, (
            f"Schema drift detected in schemas/{filename}! "
            "The committed schema does not match the Pydantic model. "
            "Run 'pipeline export-schemas' to synchronize schemas."
        )


def test_committed_json_schema_paths_resolve():
    """Verify every committed data JSON declares a $schema path that resolves on disk."""
    data_files = [
        REPO_ROOT / "data" / "manifest.json",
        REPO_ROOT / "data" / "parameters.json",
        REPO_ROOT / "data" / "sources.json",
        REPO_ROOT / "data" / "processed" / "prices_history.json",
        REPO_ROOT / "data" / "processed" / "default_prices.json",
        REPO_ROOT / "data" / "processed" / "corridors.json",
        REPO_ROOT / "data" / "processed" / "corridor_fuel_stations.json",
        REPO_ROOT / "data" / "processed" / "local_pollutants.json",
        REPO_ROOT / "data" / "processed" / "global_benchmarks.json",
    ]
    for json_path in data_files:
        payload = json.loads(json_path.read_text(encoding="utf-8"))
        schema_rel = payload.get("$schema")
        assert isinstance(schema_rel, str) and schema_rel.endswith(".schema.json"), (
            f"{json_path} must declare a valid $schema reference"
        )
        resolved = (json_path.parent / schema_rel).resolve()
        assert resolved.exists() and resolved.parent == SCHEMAS_DIR, (
            f"$schema '{schema_rel}' in {json_path} does not resolve to schemas/ ({resolved})"
        )
