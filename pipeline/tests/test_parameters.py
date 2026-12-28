from __future__ import annotations

import json
import re
import struct
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.aggregator import parse_aneel_tariff_detail
from pipeline.config import DEFAULT_CONFIG
from pipeline.defaults import (
    apply_default_prices_to_parameters,
    compute_default_prices,
    format_segment_default_price_notes,
)
from pipeline.models import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    DefaultPricesCatalog,
    LocalPollutantsCatalog,
    Manifest,
    ParameterItem,
    PricesHistory,
    SimulationParameters,
    SourcesCatalog,
    compute_biomethane_consumption,
    compute_diesel_blended_lhv,
    export_all_schemas,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
CELESC_FIXTURE_PATH = (
    Path(__file__).resolve().parent / "fixtures" / "celesc_a4_verde.csv"
)
ISO_TIMESTAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$")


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

    # Check diesel properties (energy_density and carbon_intensity are derived, not inputs)
    diesel = params.vehicles["diesel"]
    assert diesel.energy_price.unit == "R$/L"
    assert diesel.energy_price.badge in ("Primária", "Adaptada", "Ilustrativa")
    assert diesel.energy_density is None
    assert diesel.carbon_intensity is None
    assert diesel.residual_value_ratio.value == 0.50
    assert diesel.arla_consumption_ratio is not None
    assert diesel.arla_consumption_ratio.value == 0.05
    assert compute_diesel_blended_lhv(params) == pytest.approx(35.146)

    # Check biomethane consumption is derived rather than stored
    assert params.vehicles["biometano"].consumption is None
    assert compute_biomethane_consumption(params) == pytest.approx(2.3 * 32.4 / 36.82)

    # Check electric properties
    eletrico = params.vehicles["eletrico"]
    assert eletrico.charging_efficiency is not None
    assert eletrico.charging_efficiency.value == 0.90
    assert eletrico.vehicle_purchase_price.value == 1800000.0

    # Check slider bounds
    assert diesel.energy_price.min is not None
    assert diesel.energy_price.max is not None
    assert diesel.energy_price.step is not None

    # Check optional urban bus segment (Scania K 280 / K 230E 4x2)
    assert params.segments is not None
    assert "bus" in params.segments
    bus = params.get_segment("bus")
    truck = params.get_segment("truck")
    assert truck.general.annual_distance_km.value == 120000.0
    assert bus.general.annual_distance_km.value == 78000.0
    assert bus.general.horizon_years.value == 10.0
    assert set(bus.vehicles.keys()) == {"diesel", "gnv", "biometano", "eletrico"}
    assert bus.vehicles["diesel"].energy_density is None
    assert bus.vehicles["diesel"].carbon_intensity is None
    assert bus.vehicles["biometano"].consumption is None
    assert compute_diesel_blended_lhv(bus) == pytest.approx(35.146)
    assert compute_biomethane_consumption(bus) == pytest.approx(2.0 * 32.4 / 36.82)
    assert bus.vehicles["diesel"].vehicle_purchase_price.value == 750000.0
    assert bus.vehicles["gnv"].vehicle_purchase_price.value == 1050000.0
    assert bus.vehicles["eletrico"].vehicle_purchase_price.value == 2500000.0
    for vehicle in bus.vehicles.values():
        assert vehicle.payload_penalty_kg is None
        assert vehicle.infrastructure_capex_base is not None
        assert vehicle.infrastructure_capex_base.value == 0.0
        assert vehicle.infrastructure_capex_per_vehicle is not None
        assert vehicle.infrastructure_capex_per_vehicle.value == 0.0
        assert vehicle.infrastructure_capex_per_vehicle.max == 1500000.0

    # Check lifted infrastructure ceilings and depot charging window across both segments
    for profile in (truck, bus):
        assert profile.general.depot_charging_window_hours is not None
        assert profile.general.depot_charging_window_hours.value == 6.0
        assert profile.vehicles["eletrico"].infrastructure_capex_base is not None
        assert profile.vehicles["eletrico"].infrastructure_capex_base.max == 250000000.0
        for gas_or_diesel in ("diesel", "gnv", "biometano"):
            infra_base = profile.vehicles[gas_or_diesel].infrastructure_capex_base
            assert infra_base is not None
            assert infra_base.max == 50000000.0
            infra_unit = profile.vehicles[
                gas_or_diesel
            ].infrastructure_capex_per_vehicle
            assert infra_unit is not None
            assert infra_unit.value == 0.0
            assert infra_unit.max == 1500000.0

    # Missing segment raises KeyError cleanly
    no_segments = params.model_copy(update={"segments": None})
    with pytest.raises(KeyError):
        no_segments.get_segment("bus")


def test_load_and_validate_real_sources_catalog():
    sources_path = REPO_ROOT / "data" / "sources.json"
    assert sources_path.exists(), "data/sources.json must exist"

    catalog = SourcesCatalog.load(sources_path)
    assert catalog.schema_version == 1
    assert len(catalog.sources) >= 30

    source_ids = {s.id for s in catalog.sources}
    assert len(source_ids) == len(catalog.sources), "All source IDs must be unique"

    # Cross-reference: all parameter sources (root + segments) must exist in sources catalog
    params_path = REPO_ROOT / "data" / "parameters.json"
    if params_path.exists():
        params = SimulationParameters.load(params_path)
        profiles = [params.get_segment("truck")]
        if params.segments:
            profiles.extend(params.segments.values())
        param_source_ids: set[str] = set()
        for profile in profiles:
            param_source_ids.update(
                {
                    profile.general.annual_distance_km.source_id,
                    profile.general.horizon_years.source_id,
                    profile.general.discount_rate.source_id,
                    profile.general.biodiesel_blend.source_id,
                    profile.general.diesel_fossil_carbon_intensity.source_id,
                    profile.general.biodiesel_carbon_intensity.source_id,
                    profile.general.arla_price.source_id,
                }
            )
            if profile.general.cbio_price is not None:
                param_source_ids.add(profile.general.cbio_price.source_id)
            if profile.general.depot_charging_window_hours is not None:
                param_source_ids.add(
                    profile.general.depot_charging_window_hours.source_id
                )
            for vehicle in profile.vehicles.values():
                param_source_ids.add(vehicle.energy_price.source_id)
                param_source_ids.add(vehicle.vehicle_purchase_price.source_id)
                param_source_ids.add(vehicle.maintenance_cost_per_km.source_id)
                param_source_ids.add(vehicle.residual_value_ratio.source_id)
                if vehicle.consumption is not None:
                    param_source_ids.add(vehicle.consumption.source_id)
                if vehicle.energy_density is not None:
                    param_source_ids.add(vehicle.energy_density.source_id)
                if vehicle.carbon_intensity is not None:
                    param_source_ids.add(vehicle.carbon_intensity.source_id)
                if vehicle.charging_efficiency is not None:
                    param_source_ids.add(vehicle.charging_efficiency.source_id)
                if vehicle.arla_consumption_ratio is not None:
                    param_source_ids.add(vehicle.arla_consumption_ratio.source_id)
                if vehicle.payload_penalty_kg is not None:
                    param_source_ids.add(vehicle.payload_penalty_kg.source_id)
                if vehicle.infrastructure_capex_base is not None:
                    param_source_ids.add(vehicle.infrastructure_capex_base.source_id)
                if vehicle.infrastructure_capex_per_vehicle is not None:
                    param_source_ids.add(
                        vehicle.infrastructure_capex_per_vehicle.source_id
                    )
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
    exported = export_all_schemas(tmp_path)
    schema_file = exported["parameters.schema.json"]
    assert schema_file.exists()

    schema_data = json.loads(schema_file.read_text(encoding="utf-8"))
    assert "$defs" in schema_data
    assert "SimulationParameters" in schema_data["$defs"] or "properties" in schema_data


def test_load_and_validate_new_processed_datasets():
    """Verify that all new processed datasets conform to their Pydantic schemas and sources."""
    sources_catalog = SourcesCatalog.load(REPO_ROOT / "data" / "sources.json")
    known_source_ids = {s.id for s in sources_catalog.sources}

    # 1. Corridors & parity with parameters.json
    params_catalog = SimulationParameters.load(REPO_ROOT / "data" / "parameters.json")
    diesel_v = params_catalog.vehicles["diesel"]
    gnv_v = params_catalog.vehicles["gnv"]
    bio_v = params_catalog.vehicles["biometano"]
    bev_v = params_catalog.vehicles["eletrico"]
    assert diesel_v.consumption is not None and diesel_v.payload_penalty_kg is not None
    assert (
        gnv_v.consumption is not None
        and gnv_v.energy_density is not None
        and gnv_v.payload_penalty_kg is not None
    )
    assert bio_v.carbon_intensity is not None and bio_v.payload_penalty_kg is not None
    assert bio_v.payload_penalty_kg.value == gnv_v.payload_penalty_kg.value
    assert (
        bev_v.consumption is not None
        and bev_v.charging_efficiency is not None
        and bev_v.energy_density is not None
        and bev_v.carbon_intensity is not None
        and bev_v.payload_penalty_kg is not None
    )
    blend = params_catalog.general.biodiesel_blend.value
    blended_lhv = compute_diesel_blended_lhv(params_catalog)
    biodiesel_share = (blend * 33.14) / blended_lhv
    diesel_ci = (
        (1.0 - biodiesel_share)
        * params_catalog.general.diesel_fossil_carbon_intensity.value
        + biodiesel_share * params_catalog.general.biodiesel_carbon_intensity.value
    )
    diesel_g_km = (1.0 / diesel_v.consumption.value) * blended_lhv * diesel_ci
    bio_g_km = (
        (1.0 / gnv_v.consumption.value)
        * gnv_v.energy_density.value
        * bio_v.carbon_intensity.value
    )
    bev_g_km = (
        (1.0 / (bev_v.consumption.value * bev_v.charging_efficiency.value))
        * bev_v.energy_density.value
        * bev_v.carbon_intensity.value
    )
    expected_bio_red = round((1.0 - bio_g_km / diesel_g_km) * 100.0, 1)
    expected_bev_red = round((1.0 - bev_g_km / diesel_g_km) * 100.0, 1)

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
        assert c.route_waypoints is not None and len(c.route_waypoints) >= 9
        assert (
            abs(
                c.powertrain_evaluations["biometano"].emission_reduction_percent
                - expected_bio_red
            )
            <= 0.1
        )
        assert (
            abs(
                c.powertrain_evaluations["eletrico"].emission_reduction_percent
                - expected_bev_red
            )
            <= 0.1
        )
        assert (
            c.powertrain_evaluations["diesel"].payload_penalty_kg
            == diesel_v.payload_penalty_kg.value
        )
        assert (
            c.powertrain_evaluations["biometano"].payload_penalty_kg
            == bio_v.payload_penalty_kg.value
        )
        assert (
            c.powertrain_evaluations["eletrico"].payload_penalty_kg
            == bev_v.payload_penalty_kg.value
        )
        assert (
            c.powertrain_evaluations["eletrico"].emission_reduction_percent
            > c.powertrain_evaluations["biometano"].emission_reduction_percent
        )

    for src in sources_catalog.sources:
        if src.category == "B":
            assert src.terms_url, f"Category B source '{src.id}' must declare terms_url"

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
    assert pollutants.legal_limits_whtc.nox_g_kwh == 0.46
    assert "diesel" in pollutants.powertrains
    assert "gnv" in pollutants.powertrains
    assert "biometano" in pollutants.powertrains
    assert "eletrico" in pollutants.powertrains

    diesel_pt = pollutants.powertrains["diesel"]
    for pt_key in ("gnv", "biometano", "eletrico"):
        pt = pollutants.powertrains[pt_key]
        expected_nox_red = round((1.0 - pt.nox_g_km / diesel_pt.nox_g_km) * 100.0, 1)
        expected_pm_red = round((1.0 - pt.pm25_g_km / diesel_pt.pm25_g_km) * 100.0, 1)
        assert abs(pt.nox_reduction_percent - expected_nox_red) <= 0.1, (
            f"{pt_key} nox_reduction_percent {pt.nox_reduction_percent} != {expected_nox_red}"
        )
        assert abs(pt.pm_reduction_percent - expected_pm_red) <= 0.1, (
            f"{pt_key} pm_reduction_percent {pt.pm_reduction_percent} != {expected_pm_red}"
        )

    gnv_pt = pollutants.powertrains["gnv"]
    bio_pt = pollutants.powertrains["biometano"]
    assert "77,8%" in gnv_pt.urban_impact
    assert "63,2%" in gnv_pt.urban_impact
    assert "77,8%" in bio_pt.urban_impact
    assert "63,2%" in bio_pt.urban_impact
    assert bio_pt.nox_g_kwh == gnv_pt.nox_g_kwh
    assert bio_pt.nox_g_km == gnv_pt.nox_g_km
    assert bio_pt.pm25_g_kwh == gnv_pt.pm25_g_kwh
    assert bio_pt.pm25_g_km == gnv_pt.pm25_g_km
    assert bio_pt.noise_db == gnv_pt.noise_db
    assert bio_pt.methane_ch4_g_km == gnv_pt.methane_ch4_g_km
    assert bio_pt.fossil_co2_g_km == 0.0


def test_parameters_match_computed_defaults(tmp_path: Path):
    """Verify committed parameters.json defaults match default_prices.json, prices_history.json, and ANEEL when present."""
    params_path = REPO_ROOT / "data" / "parameters.json"
    params = SimulationParameters.load(params_path)
    history = PricesHistory.load(
        REPO_ROOT / "data" / "processed" / "prices_history.json"
    )
    defaults_disk = DefaultPricesCatalog.load(
        REPO_ROOT / "data" / "processed" / "default_prices.json"
    )

    # 1. parameters.json (root and segments.bus) and default_prices.json must stay in lockstep for all four fuels.
    assert params.segments is not None and "bus" in params.segments
    for fuel_key in ("diesel", "gnv", "biometano", "eletrico"):
        param_item = params.vehicles[fuel_key].energy_price
        disk_item = defaults_disk.defaults[fuel_key]
        assert param_item.value == disk_item.value
        assert param_item.unit == disk_item.unit
        assert param_item.source_id == disk_item.source_id
        assert param_item.badge == disk_item.badge
        assert param_item.notes == disk_item.notes

        bus_item = params.segments["bus"].vehicles[fuel_key].energy_price
        assert bus_item.value == disk_item.value
        assert bus_item.unit == disk_item.unit
        assert bus_item.source_id == disk_item.source_id
        assert bus_item.badge == disk_item.badge
        assert bus_item.notes == format_segment_default_price_notes(
            fuel_key, disk_item.notes, "bus"
        )
        assert "caminh" not in (bus_item.notes or "").lower()

    # 2. Recompute ANP/biomethane defaults from committed prices_history.json;
    #    validate eletrico against raw ANEEL CSV when available locally (gitignored in CI).
    raw_aneel_path = (
        REPO_ROOT
        / "data"
        / "raw"
        / "aneel"
        / "tarifas-homologadas-distribuidoras-energia-eletrica.csv"
    )
    elec_v = params.vehicles["eletrico"]
    assert elec_v.consumption is not None and elec_v.charging_efficiency is not None
    single_truck_monthly_kwh = (
        params.general.annual_distance_km.value
        / (elec_v.consumption.value * elec_v.charging_efficiency.value)
        / 12.0
    )
    live_aneel = (
        parse_aneel_tariff_detail(
            raw_aneel_path,
            DEFAULT_CONFIG,
            single_truck_monthly_kwh=single_truck_monthly_kwh,
        )
        if raw_aneel_path.is_file()
        else None
    )
    computed_live = compute_default_prices(
        history,
        DEFAULT_CONFIG,
        aneel_data=live_aneel,
        biomethane_item=params.vehicles["biometano"].energy_price,
        single_truck_monthly_kwh=single_truck_monthly_kwh,
    )
    live_fuels = (
        ("diesel", "gnv", "biometano", "eletrico")
        if live_aneel
        else ("diesel", "gnv", "biometano")
    )
    for fuel_key in live_fuels:
        expected = computed_live.defaults[fuel_key]
        disk_item = defaults_disk.defaults[fuel_key]
        assert disk_item.value == expected.value
        assert disk_item.source_id == expected.source_id
        assert disk_item.badge == expected.badge
        assert disk_item.notes == expected.notes

    # 3. Independently verify the static CELESC A4 Verde fixture produces expected defaults.
    assert CELESC_FIXTURE_PATH.exists(), "CELESC A4 Verde fixture must exist"
    fixture_aneel = parse_aneel_tariff_detail(CELESC_FIXTURE_PATH, DEFAULT_CONFIG)
    assert fixture_aneel.price_kwh == 0.90
    assert fixture_aneel.vigencia == "2026-08-22"
    computed = compute_default_prices(
        history,
        DEFAULT_CONFIG,
        aneel_data=fixture_aneel,
        biomethane_item=params.vehicles["biometano"].energy_price,
    )
    assert computed.defaults["eletrico"].value == 0.90
    assert (
        "REH" in computed.defaults["eletrico"].notes
        or "3.602" in computed.defaults["eletrico"].notes
    )

    # Verify apply_default_prices_to_parameters syncs all automated fuels and dynamic biomethane
    # across both root (truck) and segments.bus, while preserving custom contracts independently
    dynamic_params_path = tmp_path / "dynamic_parameters.json"
    dynamic_params = SimulationParameters.load(params_path)
    dynamic_params.vehicles["biometano"].energy_price.value = 5.00
    assert dynamic_params.segments is not None
    bus_vehicles = dynamic_params.segments["bus"].vehicles
    bus_vehicles["diesel"].energy_price.value = 6.50
    bus_vehicles["gnv"].energy_price.value = 4.50
    bus_vehicles["biometano"].energy_price.value = 5.00
    bus_vehicles["eletrico"].energy_price.value = 0.80
    dynamic_params.save(dynamic_params_path)

    synced, synced_diffs = apply_default_prices_to_parameters(
        dynamic_params_path, computed
    )
    assert synced.segments is not None
    for fuel_key in ("diesel", "gnv", "biometano", "eletrico"):
        assert (
            synced.segments["bus"].vehicles[fuel_key].energy_price.value
            == computed.defaults[fuel_key].value
        )
        assert any(f"'{f'bus.{fuel_key}'}'" in d for d in synced_diffs)
    assert (
        synced.vehicles["biometano"].energy_price.value
        == computed.defaults["biometano"].value
    )
    assert any("Updated 'biometano'" in d for d in synced_diffs)
    assert (
        "caminh"
        not in (
            synced.segments["bus"].vehicles["eletrico"].energy_price.notes or ""
        ).lower()
    )

    # Custom biomethane contract in truck must NOT stop dynamic biomethane tracking in bus
    custom_truck_path = tmp_path / "custom_truck_parameters.json"
    custom_truck = SimulationParameters.load(params_path)
    custom_truck.vehicles["biometano"].energy_price.value = 3.85
    custom_truck.vehicles["biometano"].energy_price.badge = "Ilustrativa"
    custom_truck.vehicles["biometano"].energy_price.notes = "Contrato agroindustrial"
    assert custom_truck.segments is not None
    custom_truck.segments["bus"].vehicles["biometano"].energy_price.value = 5.00
    custom_truck.save(custom_truck_path)

    computed_with_custom_truck = compute_default_prices(
        history,
        DEFAULT_CONFIG,
        aneel_data=fixture_aneel,
        biomethane_item=custom_truck.vehicles["biometano"].energy_price,
    )
    assert computed_with_custom_truck.defaults["biometano"].badge == "Ilustrativa"
    preserved, _ = apply_default_prices_to_parameters(
        custom_truck_path, computed_with_custom_truck
    )
    assert preserved.vehicles["biometano"].energy_price.value == 3.85
    assert preserved.vehicles["biometano"].energy_price.badge == "Ilustrativa"
    assert (
        preserved.vehicles["biometano"].energy_price.notes == "Contrato agroindustrial"
    )
    assert preserved.segments is not None
    assert (
        preserved.segments["bus"].vehicles["biometano"].energy_price.value
        == computed.defaults["biometano"].value
    )
    assert (
        preserved.segments["bus"].vehicles["biometano"].energy_price.badge == "Adaptada"
    )

    # Custom biomethane contract in bus is preserved when overwrite_biomethane=False and
    # overwritten without leaking truck custom notes when overwrite_biomethane=True
    custom_bus_path = tmp_path / "custom_bus_parameters.json"
    custom_bus = SimulationParameters.load(params_path)
    assert custom_bus.segments is not None
    custom_bus.segments["bus"].vehicles["biometano"].energy_price.value = 3.50
    custom_bus.segments["bus"].vehicles["biometano"].energy_price.badge = "Ilustrativa"
    custom_bus.segments["bus"].vehicles[
        "biometano"
    ].energy_price.notes = "Contrato municipal"
    custom_bus.save(custom_bus_path)

    bus_preserved, _ = apply_default_prices_to_parameters(custom_bus_path, computed)
    assert bus_preserved.segments is not None
    assert (
        bus_preserved.segments["bus"].vehicles["biometano"].energy_price.value == 3.50
    )
    assert (
        bus_preserved.segments["bus"].vehicles["biometano"].energy_price.notes
        == "Contrato municipal"
    )

    bus_overwritten, _ = apply_default_prices_to_parameters(
        custom_bus_path, computed_with_custom_truck, overwrite_biomethane=True
    )
    assert bus_overwritten.segments is not None
    assert (
        bus_overwritten.segments["bus"].vehicles["biometano"].energy_price.value == 3.85
    )
    assert (
        bus_overwritten.segments["bus"].vehicles["biometano"].energy_price.notes
        == "Contrato municipal"
    )

    # Works cleanly when segments is None and rejects out-of-bounds price updates
    no_seg_path = tmp_path / "no_segments_parameters.json"
    no_seg = SimulationParameters.load(params_path)
    no_seg.segments = None
    no_seg.save(no_seg_path)
    synced_no_seg, _ = apply_default_prices_to_parameters(no_seg_path, computed)
    assert synced_no_seg.segments is None

    oob_catalog = computed.model_copy(
        update={
            "defaults": {
                **computed.defaults,
                "diesel": computed.defaults["diesel"].model_copy(
                    update={"value": 99.0}
                ),
            }
        }
    )
    with pytest.raises(ValidationError):
        apply_default_prices_to_parameters(params_path, oob_catalog)


def test_biomethane_default_tracks_gnv_dynamically():
    """Verify P05 biomethane default tracks ANP GNV SC median + tax-grossed molecule premium."""
    history = PricesHistory.load(
        REPO_ROOT / "data" / "processed" / "prices_history.json"
    )
    shifted_gnv_series = [
        pt.model_copy(update={"price_nominal": round(pt.price_nominal + 0.50, 3)})
        for pt in history.fuels["gnv"].series
    ]
    shifted_history = history.model_copy(
        update={
            "fuels": {
                **history.fuels,
                "gnv": history.fuels["gnv"].model_copy(
                    update={"series": shifted_gnv_series}
                ),
            }
        }
    )

    computed = compute_default_prices(shifted_history, DEFAULT_CONFIG)
    assert computed.defaults["gnv"].value == 5.43
    assert computed.defaults["biometano"].value == 6.42

    overridden = compute_default_prices(
        shifted_history, DEFAULT_CONFIG, biomethane_price=5.10
    )
    assert overridden.defaults["biometano"].value == 5.10


def test_committed_catalog_timestamps_iso_format():
    """Verify every committed JSON catalog uses standardized YYYY-MM-DDTHH:MM:SS-03:00 timestamps."""
    processed_catalogs = sorted(
        p
        for p in (REPO_ROOT / "data" / "processed").glob("*.json")
        if not p.name.endswith(".geo.json")
    )
    catalog_paths = [
        REPO_ROOT / "data" / "manifest.json",
        REPO_ROOT / "data" / "parameters.json",
        *processed_catalogs,
    ]
    assert len(catalog_paths) == 7
    for path in catalog_paths:
        payload = json.loads(path.read_text(encoding="utf-8"))
        generated_at = payload.get("generated_at")
        assert isinstance(generated_at, str), f"{path} missing string generated_at"
        assert ISO_TIMESTAMP_RE.match(generated_at), (
            f"{path} generated_at '{generated_at}' does not match YYYY-MM-DDTHH:MM:SS-03:00"
        )


def test_web_brand_assets_binary_format():
    """Verify web/public/favicon.ico and web/public/og-image.png binary headers and dimensions."""
    ico_path = REPO_ROOT / "web" / "public" / "favicon.ico"
    assert ico_path.exists(), "web/public/favicon.ico must exist"
    ico_bytes = ico_path.read_bytes()
    assert len(ico_bytes) >= 6
    reserved, icon_type, entry_count = struct.unpack_from("<HHH", ico_bytes, 0)
    assert (reserved, icon_type) == (0, 1), (
        "favicon.ico must start with ICO magic 00 00 01 00"
    )
    assert entry_count >= 3, f"Expected >= 3 ICO entries, got {entry_count}"
    sizes: set[tuple[int, int]] = set()
    for i in range(entry_count):
        width_byte, height_byte = struct.unpack_from("<BB", ico_bytes, 6 + i * 16)
        sizes.add((width_byte or 256, height_byte or 256))
    assert {(16, 16), (32, 32), (48, 48)}.issubset(sizes), (
        f"favicon.ico missing required sizes (found {sorted(sizes)})"
    )

    og_path = REPO_ROOT / "web" / "public" / "og-image.png"
    assert og_path.exists(), "web/public/og-image.png must exist"
    png_bytes = og_path.read_bytes()
    assert len(png_bytes) >= 24
    assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n", (
        "og-image.png must have valid PNG signature"
    )
    assert png_bytes[12:16] == b"IHDR", "og-image.png first chunk must be IHDR"
    width, height = struct.unpack_from(">II", png_bytes, 16)
    assert (width, height) == (1200, 630), (
        f"og-image.png must be 1200x630 (got {width}x{height})"
    )


def test_golden_vectors_match_normative_formulas():
    """Verify worked examples in data/golden_vectors.json using pure Python math."""
    vectors = json.loads(
        (REPO_ROOT / "data" / "golden_vectors.json").read_text(encoding="utf-8")
    )
    case = vectors["baseline_5y"]
    inp = case["inputs"]
    exp = case["expected"]

    D = inp["annual_distance_km"]
    h = inp["horizon_years"]
    r = inp["discount_rate"]
    b = inp["biodiesel_blend"]
    pvifa = sum((1 + r) ** -t for t in range(1, h + 1))
    assert pvifa == pytest.approx(exp["pvifa"], rel=1e-9)
    assert D * pvifa == pytest.approx(exp["levelized_km"], rel=1e-9)

    # Diesel B15
    d = inp["diesel"]
    pci_d = (1 - b) * 35.5 + b * 33.14
    e_bio = (b * 33.14) / pci_d
    i_d = (1 - e_bio) * inp["diesel_fossil_carbon_intensity"] + e_bio * inp[
        "biodiesel_carbon_intensity"
    ]
    ce_d = d["energy_price"] / d["consumption"]
    ca_d = d["arla_consumption_ratio"] * inp["arla_price"] / d["consumption"]
    co_d = ce_d + ca_d + d["maintenance_cost_per_km"]
    anual_d = D * co_d
    vp_op_d = anual_d * pvifa
    vp_res_d = d["residual_value_ratio"] * d["vehicle_purchase_price"] * ((1 + r) ** -h)
    tco_d = d["vehicle_purchase_price"] + vp_op_d - vp_res_d
    cum_d = [d["vehicle_purchase_price"]] + [
        d["vehicle_purchase_price"]
        + anual_d * sum((1 + r) ** -k for k in range(1, t + 1))
        for t in range(1, h + 1)
    ]

    assert pci_d == pytest.approx(exp["diesel"]["energy_density_mj_l"], rel=1e-9)
    assert i_d == pytest.approx(exp["diesel"]["effective_carbon_intensity"], rel=1e-9)
    assert co_d == pytest.approx(exp["diesel"]["operational_cost_per_km"], rel=1e-9)
    assert tco_d == pytest.approx(exp["diesel"]["tco"], rel=1e-9)
    assert (pci_d / d["consumption"]) * i_d == pytest.approx(
        exp["diesel"]["emissions_g_per_km"], rel=1e-9
    )
    assert cum_d == pytest.approx(exp["diesel"]["cumulative_cash_outflow"], rel=1e-9)

    # Electric BEV + 6-year payback crossover
    e = inp["eletrico"]
    c_rede = e["consumption"] * e["charging_efficiency"]
    co_e = (e["energy_price"] / c_rede) + e["maintenance_cost_per_km"]
    anual_e = D * co_e
    vp_res_e = e["residual_value_ratio"] * e["vehicle_purchase_price"] * ((1 + r) ** -h)
    tco_e = e["vehicle_purchase_price"] + anual_e * pvifa - vp_res_e
    assert tco_e == pytest.approx(exp["eletrico"]["tco"], rel=1e-9)
    assert ((e["energy_density"] / c_rede) * e["carbon_intensity"]) == pytest.approx(
        exp["eletrico"]["emissions_g_per_km"], rel=1e-9
    )

    h6 = vectors["horizon_6y_payback_crossover"]["horizon_years"]
    cum_d6 = [d["vehicle_purchase_price"]] + [
        d["vehicle_purchase_price"]
        + anual_d * sum((1 + r) ** -k for k in range(1, t + 1))
        for t in range(1, h6 + 1)
    ]
    cum_e6 = [e["vehicle_purchase_price"]] + [
        e["vehicle_purchase_price"]
        + anual_e * sum((1 + r) ** -k for k in range(1, t + 1))
        for t in range(1, h6 + 1)
    ]
    crossover = next(
        (t - 1)
        + (cum_e6[t - 1] - cum_d6[t - 1])
        / ((cum_e6[t - 1] - cum_d6[t - 1]) - (cum_e6[t] - cum_d6[t]))
        for t in range(1, h6 + 1)
        if cum_e6[t] <= cum_d6[t]
    )
    assert crossover == pytest.approx(
        vectors["horizon_6y_payback_crossover"]["expected"][
            "eletrico_payback_years_vs_diesel"
        ],
        rel=1e-9,
    )

    # Urban bus baseline 10y golden vector (Scania K 280 / K 230E 4x2)
    bus_case = vectors["bus_baseline_10y"]
    binp = bus_case["inputs"]
    bexp = bus_case["expected"]
    bD = binp["annual_distance_km"]
    bh = binp["horizon_years"]
    br = binp["discount_rate"]
    bb = binp["biodiesel_blend"]
    bpvifa = sum((1 + br) ** -t for t in range(1, bh + 1))
    assert bpvifa == pytest.approx(bexp["pvifa"], rel=1e-9)
    assert bD * bpvifa == pytest.approx(bexp["levelized_km"], rel=1e-9)

    bd = binp["diesel"]
    bpci_d = (1 - bb) * 35.5 + bb * 33.14
    be_bio = (bb * 33.14) / bpci_d
    bi_d = (1 - be_bio) * binp["diesel_fossil_carbon_intensity"] + be_bio * binp[
        "biodiesel_carbon_intensity"
    ]
    bco_d = (
        bd["energy_price"] / bd["consumption"]
        + bd["arla_consumption_ratio"] * binp["arla_price"] / bd["consumption"]
        + bd["maintenance_cost_per_km"]
    )
    btco_d = (
        bd["vehicle_purchase_price"]
        + bD * bco_d * bpvifa
        - bd["residual_value_ratio"] * bd["vehicle_purchase_price"] * ((1 + br) ** -bh)
    )
    assert bD * bco_d * bpvifa == pytest.approx(
        bexp["diesel"]["pv_operational"], rel=1e-9
    )
    assert bd["residual_value_ratio"] * bd["vehicle_purchase_price"] * (
        (1 + br) ** -bh
    ) == pytest.approx(bexp["diesel"]["pv_residual"], rel=1e-9)
    assert btco_d == pytest.approx(bexp["diesel"]["tco"], rel=1e-9)
    assert btco_d / (bD * bpvifa) == pytest.approx(
        bexp["diesel"]["levelized_cost_per_km"], rel=1e-9
    )
    b_em_d = (bpci_d / bd["consumption"]) * bi_d
    assert b_em_d == pytest.approx(bexp["diesel"]["emissions_g_per_km"], rel=1e-9)
    assert (b_em_d * bD) / 1e6 == pytest.approx(
        bexp["diesel"]["annual_emissions_ton"], rel=1e-9
    )

    bg = binp["gnv"]
    bco_g = bg["energy_price"] / bg["consumption"] + bg["maintenance_cost_per_km"]
    btco_g = (
        bg["vehicle_purchase_price"]
        + bD * bco_g * bpvifa
        - bg["residual_value_ratio"] * bg["vehicle_purchase_price"] * ((1 + br) ** -bh)
    )
    assert bD * bco_g * bpvifa == pytest.approx(bexp["gnv"]["pv_operational"], rel=1e-9)
    assert bg["residual_value_ratio"] * bg["vehicle_purchase_price"] * (
        (1 + br) ** -bh
    ) == pytest.approx(bexp["gnv"]["pv_residual"], rel=1e-9)
    assert btco_g == pytest.approx(bexp["gnv"]["tco"], rel=1e-9)
    assert btco_g / (bD * bpvifa) == pytest.approx(
        bexp["gnv"]["levelized_cost_per_km"], rel=1e-9
    )
    b_em_g = (bg["energy_density"] / bg["consumption"]) * bg["carbon_intensity"]
    assert b_em_g == pytest.approx(bexp["gnv"]["emissions_g_per_km"], rel=1e-9)
    assert (b_em_g * bD) / 1e6 == pytest.approx(
        bexp["gnv"]["annual_emissions_ton"], rel=1e-9
    )

    # Verify GNV operational payback crossover and absence of biomethane/BEV crossover in 10y
    def bus_cum(v0: float, co_km: float, year: int) -> float:
        pvifa_t = sum((1 + br) ** -k for k in range(1, year + 1)) if year > 0 else 0.0
        return v0 + bD * co_km * pvifa_t

    gnv_deltas = [
        bus_cum(bg["vehicle_purchase_price"], bco_g, t)
        - bus_cum(bd["vehicle_purchase_price"], bco_d, t)
        for t in range(bh + 1)
    ]
    t_star = next(t for t in range(1, bh + 1) if gnv_deltas[t] <= 0)
    gnv_payback = (t_star - 1) + gnv_deltas[t_star - 1] / (
        gnv_deltas[t_star - 1] - gnv_deltas[t_star]
    )
    assert gnv_payback == pytest.approx(
        bexp["gnv"]["payback_years_vs_diesel"], rel=1e-9
    )

    bbio = binp["biometano"]
    bc_bio = bg["consumption"] * (bbio["energy_density"] / bg["energy_density"])
    assert bc_bio == pytest.approx(bexp["biometano"]["derived_consumption"], rel=1e-9)
    bco_b = bbio["energy_price"] / bc_bio + bbio["maintenance_cost_per_km"]
    btco_b = (
        bbio["vehicle_purchase_price"]
        + bD * bco_b * bpvifa
        - bbio["residual_value_ratio"]
        * bbio["vehicle_purchase_price"]
        * ((1 + br) ** -bh)
    )
    assert bD * bco_b * bpvifa == pytest.approx(
        bexp["biometano"]["pv_operational"], rel=1e-9
    )
    assert bbio["residual_value_ratio"] * bbio["vehicle_purchase_price"] * (
        (1 + br) ** -bh
    ) == pytest.approx(bexp["biometano"]["pv_residual"], rel=1e-9)
    assert btco_b == pytest.approx(bexp["biometano"]["tco"], rel=1e-9)
    assert btco_b / (bD * bpvifa) == pytest.approx(
        bexp["biometano"]["levelized_cost_per_km"], rel=1e-9
    )
    b_em_b = (bbio["energy_density"] / bc_bio) * bbio["carbon_intensity"]
    assert b_em_b == pytest.approx(bexp["biometano"]["emissions_g_per_km"], rel=1e-9)
    assert (b_em_b * bD) / 1e6 == pytest.approx(
        bexp["biometano"]["annual_emissions_ton"], rel=1e-9
    )
    assert bus_cum(bbio["vehicle_purchase_price"], bco_b, bh) > bus_cum(
        bd["vehicle_purchase_price"], bco_d, bh
    )
    assert bexp["biometano"]["payback_years_vs_diesel"] is None

    be = binp["eletrico"]
    bc_rede = be["consumption"] * be["charging_efficiency"]
    bco_e = be["energy_price"] / bc_rede + be["maintenance_cost_per_km"]
    btco_e = (
        be["vehicle_purchase_price"]
        + bD * bco_e * bpvifa
        - be["residual_value_ratio"] * be["vehicle_purchase_price"] * ((1 + br) ** -bh)
    )
    assert bD * bco_e * bpvifa == pytest.approx(
        bexp["eletrico"]["pv_operational"], rel=1e-9
    )
    assert be["residual_value_ratio"] * be["vehicle_purchase_price"] * (
        (1 + br) ** -bh
    ) == pytest.approx(bexp["eletrico"]["pv_residual"], rel=1e-9)
    assert btco_e == pytest.approx(bexp["eletrico"]["tco"], rel=1e-9)
    assert btco_e / (bD * bpvifa) == pytest.approx(
        bexp["eletrico"]["levelized_cost_per_km"], rel=1e-9
    )
    b_em_e = (be["energy_density"] / bc_rede) * be["carbon_intensity"]
    assert b_em_e == pytest.approx(bexp["eletrico"]["emissions_g_per_km"], rel=1e-9)
    assert (b_em_e * bD) / 1e6 == pytest.approx(
        bexp["eletrico"]["annual_emissions_ton"], rel=1e-9
    )
    assert bus_cum(be["vehicle_purchase_price"], bco_e, bh) > bus_cum(
        bd["vehicle_purchase_price"], bco_d, bh
    )
    assert bexp["eletrico"]["payback_years_vs_diesel"] is None

    # Urban bus 120-vehicle depot golden vector (two-part CAPEX I_unit + I_base / N + MW sizer)
    depot_case = vectors["bus_depot_120_10y"]
    dinp = depot_case["inputs"]
    dexp = depot_case["expected"]
    fleet_n = dinp["fleet_size"]
    t_window = dinp["depot_charging_window_hours"]

    dg_infra = (
        dinp["gnv"]["infrastructure_capex_per_vehicle"]
        + dinp["gnv"]["infrastructure_capex_base"] / fleet_n
    )
    dg_co = (
        dinp["gnv"]["energy_price"] / bg["consumption"] + bg["maintenance_cost_per_km"]
    )
    dg_tco = (
        bg["vehicle_purchase_price"]
        + dg_infra
        + bD * dg_co * bpvifa
        - bg["residual_value_ratio"] * bg["vehicle_purchase_price"] * ((1 + br) ** -bh)
    )
    assert dg_infra == pytest.approx(
        dexp["gnv"]["infrastructure_capex_per_vehicle"], rel=1e-9
    )
    assert dg_tco == pytest.approx(dexp["gnv"]["tco"], rel=1e-9)
    assert dg_tco / (bD * bpvifa) == pytest.approx(
        dexp["gnv"]["levelized_cost_per_km"], rel=1e-9
    )

    db_infra = (
        dinp["biometano"]["infrastructure_capex_per_vehicle"]
        + dinp["biometano"]["infrastructure_capex_base"] / fleet_n
    )
    db_co = dinp["biometano"]["energy_price"] / bc_bio + bbio["maintenance_cost_per_km"]
    db_tco = (
        bbio["vehicle_purchase_price"]
        + db_infra
        + bD * db_co * bpvifa
        - bbio["residual_value_ratio"]
        * bbio["vehicle_purchase_price"]
        * ((1 + br) ** -bh)
    )
    assert db_infra == pytest.approx(
        dexp["biometano"]["infrastructure_capex_per_vehicle"], rel=1e-9
    )
    assert db_tco == pytest.approx(dexp["biometano"]["tco"], rel=1e-9)
    assert db_tco / (bD * bpvifa) == pytest.approx(
        dexp["biometano"]["levelized_cost_per_km"], rel=1e-9
    )

    # Payback crossovers vs Diesel for GNV and Biomethane in depot_120
    for key, v0_alt, infra_alt, co_alt in (
        ("gnv", bg["vehicle_purchase_price"], dg_infra, dg_co),
        ("biometano", bbio["vehicle_purchase_price"], db_infra, db_co),
    ):
        deltas = [
            bus_cum(v0_alt + infra_alt, co_alt, t)
            - bus_cum(bd["vehicle_purchase_price"], bco_d, t)
            for t in range(bh + 1)
        ]
        t_cross = next(t for t in range(1, bh + 1) if deltas[t] <= 0)
        pb = (t_cross - 1) + deltas[t_cross - 1] / (
            deltas[t_cross - 1] - deltas[t_cross]
        )
        assert pb == pytest.approx(dexp[key]["payback_years_vs_diesel"], rel=1e-9)

    de_unit = dinp["eletrico"]["infrastructure_capex_per_vehicle"]
    de_fixed = dinp["eletrico"]["infrastructure_capex_base"] / fleet_n
    de_infra = de_unit + de_fixed
    de_tco = btco_e + de_infra
    de_fleet_y0 = (
        fleet_n * (be["vehicle_purchase_price"] + de_unit)
        + dinp["eletrico"]["infrastructure_capex_base"]
    )
    de_fleet_y10 = de_fleet_y0 + fleet_n * bD * bco_e * bpvifa
    assert de_unit == pytest.approx(
        dexp["eletrico"]["infrastructure_capex_unit"], rel=1e-9
    )
    assert de_fixed == pytest.approx(
        dexp["eletrico"]["infrastructure_capex_fixed_per_vehicle"], rel=1e-9
    )
    assert de_infra == pytest.approx(
        dexp["eletrico"]["infrastructure_capex_per_vehicle"], rel=1e-9
    )
    assert de_tco == pytest.approx(dexp["eletrico"]["tco"], rel=1e-9)
    assert de_tco / (bD * bpvifa) == pytest.approx(
        dexp["eletrico"]["levelized_cost_per_km"], rel=1e-9
    )
    assert de_fleet_y0 == pytest.approx(
        dexp["eletrico"]["fleet_cumulative_year0"], rel=1e-9
    )
    assert de_fleet_y10 == pytest.approx(
        dexp["eletrico"]["fleet_cumulative_year10"], rel=1e-9
    )
    assert dexp["eletrico"]["payback_years_vs_diesel"] is None

    daily_km = bD / 365.0
    bev_daily_mwh = (fleet_n * daily_km / bc_rede) / 1000.0
    bev_mw = bev_daily_mwh / t_window
    gas_comp_mw = (fleet_n * (daily_km / bc_bio) * 0.15 / 1000.0) / t_window
    grid_tier = (
        "hv_required"
        if bev_mw > 4.0
        else ("mv_ceiling" if bev_mw > 2.5 else "mv_standard")
    )
    assert bev_daily_mwh == pytest.approx(
        dexp["depot_power"]["bev_daily_energy_mwh"], rel=1e-9
    )
    assert bev_mw == pytest.approx(
        dexp["depot_power"]["bev_required_power_mw"], rel=1e-9
    )
    assert gas_comp_mw == pytest.approx(
        dexp["depot_power"]["gas_compression_power_mw"], rel=1e-9
    )
    assert grid_tier == dexp["depot_power"]["grid_tier"]


def test_segment_and_physical_parameter_negative_validations():
    """Verify SegmentParameters and SimulationParameters reject invalid segment keys, derived fields, and physical bounds."""
    base_payload = json.loads(
        (REPO_ROOT / "data" / "parameters.json").read_text(encoding="utf-8")
    )

    # Unknown segment key ('van') and forbidden 'truck' key under segments
    bad_seg_key = json.loads(json.dumps(base_payload))
    bad_seg_key["segments"]["van"] = bad_seg_key["segments"]["bus"]
    with pytest.raises(ValidationError):
        SimulationParameters.model_validate(bad_seg_key)

    bad_truck_seg = json.loads(json.dumps(base_payload))
    bad_truck_seg["segments"]["truck"] = bad_truck_seg["segments"]["bus"]
    with pytest.raises(ValidationError):
        SimulationParameters.model_validate(bad_truck_seg)

    # Missing powertrain key inside segments.bus
    missing_alt = json.loads(json.dumps(base_payload))
    del missing_alt["segments"]["bus"]["vehicles"]["eletrico"]
    with pytest.raises(ValidationError, match="canonical keys"):
        SimulationParameters.model_validate(missing_alt)

    # Persisted derived field inside segments.bus
    derived_bio = json.loads(json.dumps(base_payload))
    derived_bio["segments"]["bus"]["vehicles"]["biometano"]["consumption"] = (
        derived_bio["segments"]["bus"]["vehicles"]["gnv"]["consumption"]
    )
    with pytest.raises(ValidationError, match="derived"):
        SimulationParameters.model_validate(derived_bio)

    # Divergent biodiesel_blend across segments
    divergent_blend = json.loads(json.dumps(base_payload))
    divergent_blend["segments"]["bus"]["general"]["biodiesel_blend"]["value"] = 0.2
    with pytest.raises(ValidationError, match="biodiesel_blend"):
        SimulationParameters.model_validate(divergent_blend)

    # Non-integer horizon_years
    fractional_horizon = json.loads(json.dumps(base_payload))
    fractional_horizon["general"]["horizon_years"]["value"] = 5.5
    with pytest.raises(ValidationError, match="positive integer"):
        SimulationParameters.model_validate(fractional_horizon)

    # Missing eletrico.charging_efficiency
    missing_eff = json.loads(json.dumps(base_payload))
    missing_eff["segments"]["bus"]["vehicles"]["eletrico"]["charging_efficiency"] = None
    with pytest.raises(ValidationError, match="charging_efficiency"):
        SimulationParameters.model_validate(missing_eff)

    # arla_consumption_ratio placed on gnv
    bad_arla = json.loads(json.dumps(base_payload))
    bad_arla["vehicles"]["gnv"]["arla_consumption_ratio"] = bad_arla["vehicles"][
        "diesel"
    ]["arla_consumption_ratio"]
    with pytest.raises(ValidationError, match="only valid for diesel"):
        SimulationParameters.model_validate(bad_arla)

    # Negative consumption
    neg_cons = json.loads(json.dumps(base_payload))
    neg_cons["vehicles"]["diesel"]["consumption"]["min"] = -5.0
    neg_cons["vehicles"]["diesel"]["consumption"]["value"] = -1.0
    with pytest.raises(ValidationError, match="consumption must be positive"):
        SimulationParameters.model_validate(neg_cons)

    # Non-positive depot charging window
    bad_window = json.loads(json.dumps(base_payload))
    bad_window["general"]["depot_charging_window_hours"]["min"] = 0.0
    bad_window["general"]["depot_charging_window_hours"]["value"] = 0.0
    with pytest.raises(
        ValidationError, match="depot_charging_window_hours must be positive"
    ):
        SimulationParameters.model_validate(bad_window)

    # Negative infrastructure_capex_per_vehicle
    neg_unit_infra = json.loads(json.dumps(base_payload))
    neg_unit_infra["vehicles"]["eletrico"]["infrastructure_capex_per_vehicle"][
        "min"
    ] = -1000.0
    neg_unit_infra["vehicles"]["eletrico"]["infrastructure_capex_per_vehicle"][
        "value"
    ] = -500.0
    with pytest.raises(
        ValidationError, match="infrastructure_capex_per_vehicle must be non-negative"
    ):
        SimulationParameters.model_validate(neg_unit_infra)


def _collect_source_ids_recursive(node: object) -> set[str]:
    found: set[str] = set()
    if isinstance(node, dict):
        for key, val in node.items():
            if key == "source_id" and isinstance(val, str):
                found.add(val)
            elif key == "source_ids" and isinstance(val, list):
                found.update(v for v in val if isinstance(v, str))
            else:
                found |= _collect_source_ids_recursive(val)
    elif isinstance(node, list):
        for item in node:
            found |= _collect_source_ids_recursive(item)
    return found


def test_processed_catalogs_exclude_category_c_and_match_readme_attribution():
    """No Category-C source_ids may appear in data/processed/*.json, and README must stay in sync."""
    sources = SourcesCatalog.load(REPO_ROOT / "data" / "sources.json").sources
    cat_c_ids = {s.id for s in sources if s.category == "C"}
    assert cat_c_ids == {"V05", "V06"}

    readme_text = (REPO_ROOT / "data" / "processed" / "README.md").read_text(
        encoding="utf-8"
    )
    readme_map: dict[str, set[str]] = {}
    for line in readme_text.splitlines():
        if not line.startswith("| `"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) >= 3:
            filename = cells[0].strip("`")
            readme_map[filename] = set(re.findall(r"`([A-Z]\d{2})`", cells[2]))

    for catalog_path in sorted((REPO_ROOT / "data" / "processed").glob("*.json")):
        if catalog_path.name.endswith(".geo.json"):
            continue
        payload = json.loads(catalog_path.read_text(encoding="utf-8"))
        referenced = _collect_source_ids_recursive(payload)
        assert referenced.isdisjoint(cat_c_ids), (
            f"{catalog_path.name} leaked Category-C source(s): {sorted(referenced & cat_c_ids)}"
        )
        assert catalog_path.name in readme_map, (
            f"{catalog_path.name} missing from data/processed/README.md attribution table"
        )
        assert readme_map[catalog_path.name] == referenced, (
            f"Attribution mismatch for {catalog_path.name}: "
            f"README={sorted(readme_map[catalog_path.name])} vs JSON={sorted(referenced)}"
        )
