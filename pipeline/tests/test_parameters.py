from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.config import DEFAULT_CONFIG
from pipeline.defaults import compute_default_prices
from pipeline.models import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    DefaultPricesCatalog,
    GlobalBenchmarksCatalog,
    LocalPollutantsCatalog,
    Manifest,
    ParameterItem,
    PricesHistory,
    SimulationParameters,
    SourcesCatalog,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_parameter_item_validation():
    item = ParameterItem(
        value=6.89,
        unit="R$/L",
        source_id="P05",
        badge="Adaptada",
        notes="Portaria SUROC 3/2026",
    )
    assert item.value == 6.89
    assert item.badge == "Adaptada"

    # Invalid badge
    with pytest.raises(ValidationError):
        ParameterItem(
            value=6.89,
            unit="R$/L",
            source_id="P05",
            badge="Invalido",  # type: ignore[arg-type]
        )

    # Invalid source_id regex
    with pytest.raises(ValidationError):
        ParameterItem(
            value=6.89,
            unit="R$/L",
            source_id="invalid",
            badge="Primária",
        )


def test_load_and_validate_real_parameters_file():
    params_path = REPO_ROOT / "data" / "parameters.json"
    assert params_path.exists(), "data/parameters.json must exist"

    params = SimulationParameters.load(params_path)
    assert params.schema_version == 1
    assert "diesel" in params.vehicles
    assert "gnv" in params.vehicles
    assert "biometano" in params.vehicles
    assert "eletrico" in params.vehicles

    # Check diesel properties
    diesel = params.vehicles["diesel"]
    assert diesel.energy_price.unit == "R$/L"
    assert diesel.energy_price.badge in ("Primária", "Adaptada", "Ilustrativa")
    assert diesel.carbon_intensity.unit == "gCO2eq/MJ"
    assert diesel.residual_value_ratio.value == 0.50
    assert diesel.arla_consumption_ratio is not None
    assert diesel.arla_consumption_ratio.value == 0.05

    # Check electric properties
    eletrico = params.vehicles["eletrico"]
    assert eletrico.charging_efficiency is not None
    assert eletrico.charging_efficiency.value == 0.90
    assert eletrico.vehicle_purchase_price.value == 1800000.0

    # Check slider bounds
    assert diesel.energy_price.min is not None
    assert diesel.energy_price.max is not None
    assert diesel.energy_price.step is not None


def test_load_and_validate_real_sources_catalog():
    sources_path = REPO_ROOT / "data" / "sources.json"
    assert sources_path.exists(), "data/sources.json must exist"

    catalog = SourcesCatalog.load(sources_path)
    assert catalog.schema_version == 1
    assert len(catalog.sources) >= 30

    source_ids = {s.id for s in catalog.sources}
    assert len(source_ids) == len(catalog.sources), "All source IDs must be unique"

    # Cross-reference: all parameter sources must exist in sources catalog
    params_path = REPO_ROOT / "data" / "parameters.json"
    if params_path.exists():
        params = SimulationParameters.load(params_path)
        param_source_ids = {
            params.general.annual_distance_km.source_id,
            params.general.horizon_years.source_id,
            params.general.discount_rate.source_id,
            params.general.biodiesel_blend.source_id,
            params.general.diesel_fossil_carbon_intensity.source_id,
            params.general.biodiesel_carbon_intensity.source_id,
            params.general.arla_price.source_id,
        }
        for vehicle in params.vehicles.values():
            param_source_ids.update(
                {
                    vehicle.energy_price.source_id,
                    vehicle.consumption.source_id,
                    vehicle.energy_density.source_id,
                    vehicle.carbon_intensity.source_id,
                    vehicle.vehicle_purchase_price.source_id,
                    vehicle.maintenance_cost_per_km.source_id,
                    vehicle.residual_value_ratio.source_id,
                }
            )
            if vehicle.charging_efficiency is not None:
                param_source_ids.add(vehicle.charging_efficiency.source_id)
            if vehicle.arla_consumption_ratio is not None:
                param_source_ids.add(vehicle.arla_consumption_ratio.source_id)
        for sid in param_source_ids:
            assert sid in source_ids, (
                f"Source ID '{sid}' from parameters.json missing from sources.json"
            )

    # Cross-reference: all manifest sources must exist in sources catalog
    manifest_path = REPO_ROOT / "data" / "manifest.json"
    if manifest_path.exists():
        manifest = Manifest.load(manifest_path)
        for entry in manifest.entries:
            assert entry.source_id in source_ids, (
                f"Source ID '{entry.source_id}' from manifest.json missing from sources.json"
            )


def test_export_parameters_schema(tmp_path: Path):
    schema_file = tmp_path / "parameters.schema.json"
    SimulationParameters.export_schema(schema_file)
    assert schema_file.exists()

    schema_data = json.loads(schema_file.read_text(encoding="utf-8"))
    assert "$defs" in schema_data
    assert "SimulationParameters" in schema_data["$defs"] or "properties" in schema_data


def test_load_and_validate_new_processed_datasets():
    """Verify that all new processed datasets conform to their Pydantic schemas and sources."""
    sources_catalog = SourcesCatalog.load(REPO_ROOT / "data" / "sources.json")
    known_source_ids = {s.id for s in sources_catalog.sources}

    # 1. Corridors
    corridors_path = REPO_ROOT / "data" / "processed" / "corridors.json"
    assert corridors_path.exists(), "data/processed/corridors.json must exist"
    corridors = CorridorsCatalog.load(corridors_path)
    assert corridors.schema_version == 1
    assert len(corridors.corridors) >= 4
    for c in corridors.corridors:
        for sid in c.source_ids:
            assert sid in known_source_ids, (
                f"Source '{sid}' in corridors missing from sources.json"
            )
        assert "biometano" in c.powertrain_evaluations
        assert "diesel" in c.powertrain_evaluations
        assert "eletrico" in c.powertrain_evaluations
        assert c.route_waypoints is not None and len(c.route_waypoints) >= 2

    # 2. Corridor Fuel Stations
    stations_path = REPO_ROOT / "data" / "processed" / "corridor_fuel_stations.json"
    assert stations_path.exists(), (
        "data/processed/corridor_fuel_stations.json must exist"
    )
    stations = CorridorFuelStationsCatalog.load(stations_path)
    assert stations.schema_version == 1
    assert len(stations.stations) >= 20
    corridor_ids = {c.id for c in corridors.corridors}
    for s in stations.stations:
        assert s.source_id in known_source_ids, (
            f"Source '{s.source_id}' in stations missing from sources.json"
        )
        for cid in s.corridor_ids:
            assert cid in corridor_ids, (
                f"Station '{s.id}' references unknown corridor '{cid}'"
            )
    stations_raw_text = stations_path.read_text(encoding="utf-8")
    assert "CNPJ" not in stations_raw_text
    assert "CPF" not in stations_raw_text

    # 3. Local Pollutants
    pollutants_path = REPO_ROOT / "data" / "processed" / "local_pollutants.json"
    assert pollutants_path.exists(), "data/processed/local_pollutants.json must exist"
    pollutants = LocalPollutantsCatalog.load(pollutants_path)
    assert pollutants.schema_version == 1
    assert pollutants.source_id in known_source_ids
    assert pollutants.legal_limits_whtc.nox_g_kwh == 0.40
    assert "diesel" in pollutants.powertrains
    assert "biometano" in pollutants.powertrains
    assert "eletrico" in pollutants.powertrains

    # 4. Global Benchmarks
    benchmarks_path = REPO_ROOT / "data" / "processed" / "global_benchmarks.json"
    assert benchmarks_path.exists(), "data/processed/global_benchmarks.json must exist"
    benchmarks = GlobalBenchmarksCatalog.load(benchmarks_path)
    assert benchmarks.schema_version == 1
    for sid in benchmarks.source_ids:
        assert sid in known_source_ids
    assert "brasil" in benchmarks.regions
    assert "uniao_europeia" in benchmarks.regions
    assert "estados_unidos" in benchmarks.regions
    assert "china" in benchmarks.regions


def test_parameters_match_computed_defaults():
    """Verify committed parameters.json defaults match prices_history.json + default_prices.json (CI parity)."""
    params = SimulationParameters.load(REPO_ROOT / "data" / "parameters.json")
    history = PricesHistory.load(
        REPO_ROOT / "data" / "processed" / "prices_history.json"
    )
    defaults_disk = DefaultPricesCatalog.load(
        REPO_ROOT / "data" / "processed" / "default_prices.json"
    )

    computed = compute_default_prices(history, DEFAULT_CONFIG, aneel_data=None)

    for fuel_key in ("diesel", "gnv", "biometano"):
        expected = computed.defaults[fuel_key]
        param_item = params.vehicles[fuel_key].energy_price
        disk_item = defaults_disk.defaults[fuel_key]

        assert param_item.value == expected.value
        assert param_item.source_id == expected.source_id
        assert param_item.badge == expected.badge
        assert param_item.notes == expected.notes
        assert disk_item.value == expected.value
        assert disk_item.notes == expected.notes

    eletrico_disk = defaults_disk.defaults["eletrico"]
    eletrico_param = params.vehicles["eletrico"].energy_price
    assert eletrico_param.value == eletrico_disk.value
    assert eletrico_param.source_id == eletrico_disk.source_id
    assert eletrico_param.badge == eletrico_disk.badge
    assert eletrico_param.notes == eletrico_disk.notes
