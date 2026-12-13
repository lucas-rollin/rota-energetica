from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.models import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    SourcesCatalog,
)
from pipeline.stations import (
    build_brazil_states_geojson,
    build_stations_catalog_from_csv,
    ingest_stations_csv,
    validate_stations_catalog,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_ingest_stations_csv_strips_pii_and_filters_low_power(tmp_path: Path):
    csv_file = tmp_path / "stations.csv"
    csv_file.write_text(
        "id;name;technology;corridor_ids;highway;km_marker;city;state;latitude;longitude;capacity_spec;power_kw;high_flow_truck_ready;CNPJ;Razão Social;source_id;badge\n"
        "st-1;Hub Dutra;biomethane_cng;sp-rio;BR-116;150;Taubaté;SP;-23.026;-45.555;GNC Alta Vazão;;sim;12.345.678/0001-00;POSTO PRIVADO LTDA;I07;Adaptada\n"
        "st-2;Lento 50kW;electric_hpc;sp-rio;BR-116;160;Caçapava;SP;-23.10;-45.70;DC 50kW;50;false;;;I01;Ilustrativa\n"
        "st-3;HPC 300kW;electric_hpc;sp-rio;BR-116;147;São José dos Campos;SP;-23.21;-45.86;HPC 300 kW;300;true;;;I01;Ilustrativa\n",
        encoding="utf-8",
    )

    stations = ingest_stations_csv(csv_file)
    assert len(stations) == 2
    assert [s.id for s in stations] == ["st-1", "st-3"]
    assert stations[0].high_flow_truck_ready is True
    assert stations[1].power_kw == 300.0

    # Verify omitted high_flow_truck_ready defaults conservatively to False
    omitted_csv = tmp_path / "stations_omitted.csv"
    omitted_csv.write_text(
        "id;name;technology;corridor_ids;highway;city;state;latitude;longitude;capacity_spec;source_id\n"
        "st-4;Posto Sem Dado;biomethane_cng;sp-rio;BR-116;Resende;RJ;-22.46;-44.44;GNC;I07\n",
        encoding="utf-8",
    )
    omitted_stations = ingest_stations_csv(omitted_csv)
    assert len(omitted_stations) == 1
    assert omitted_stations[0].high_flow_truck_ready is False
    assert omitted_stations[0].badge == "Ilustrativa"
    assert omitted_stations[0].status == "Operacional"


def test_ingest_stations_csv_requires_technology_and_rejects_duplicates(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
):
    missing_tech_csv = tmp_path / "missing_tech.csv"
    missing_tech_csv.write_text(
        "id;name;corridor_ids;highway;city;state;latitude;longitude;capacity_spec;source_id\n"
        "st-1;Sem Tecnologia;sp-rio;BR-116;Resende;RJ;-22.46;-44.44;GNC;I07\n",
        encoding="utf-8",
    )
    with pytest.raises(ValidationError):
        ingest_stations_csv(missing_tech_csv)

    dup_csv = tmp_path / "dup_stations.csv"
    dup_csv.write_text(
        "id;name;technology;corridor_ids;highway;city;state;latitude;longitude;capacity_spec;source_id;badge\n"
        "st-dup;Posto A;biomethane_cng;sp-rio;BR-116;Resende;RJ;-22.46;-44.44;GNC;I07;Ilustrativa\n"
        "st-dup;Posto B;biomethane_cng;sp-rio;BR-116;Taubaté;SP;-23.02;-45.55;GNC;I07;Ilustrativa\n",
        encoding="utf-8",
    )
    with caplog.at_level("ERROR"):
        with pytest.raises(ValueError, match="Duplicate station ID 'st-dup'"):
            ingest_stations_csv(dup_csv)
    assert "st-dup" in caplog.text


def test_build_stations_catalog_from_csv_stabilizes_timestamp(tmp_path: Path):
    csv_file = tmp_path / "stations.csv"
    csv_file.write_text(
        "id;name;technology;corridor_ids;highway;city;state;latitude;longitude;capacity_spec;source_id;badge\n"
        "st-1;Posto A;biomethane_cng;sp-rio;BR-116;Resende;RJ;-22.46;-44.44;GNC;I07;Ilustrativa\n",
        encoding="utf-8",
    )
    out_json = tmp_path / "stations.json"
    c1 = build_stations_catalog_from_csv(csv_file, out_json)
    assert re.match(
        r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$",
        c1.generated_at,
    )

    # Seed a distinct timestamp on disk with identical stations payload
    seeded = c1.model_copy(update={"generated_at": "2026-01-01T00:00:00-03:00"})
    seeded.save(out_json)

    build_stations_catalog_from_csv(csv_file, out_json)
    assert (
        CorridorFuelStationsCatalog.load(out_json).generated_at
        == "2026-01-01T00:00:00-03:00"
    )


def test_build_brazil_states_geojson(tmp_path: Path):
    raw_geojson = tmp_path / "raw.geo.json"
    raw_geojson.write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {"codarea": "42"},
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [[[-49.123456, -27.654321], [-48.9, -27.5]]],
                        },
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    out_geojson = tmp_path / "out.geo.json"
    count = build_brazil_states_geojson(raw_geojson, out_geojson, precision=3)
    assert count == 1

    parsed = json.loads(out_geojson.read_text(encoding="utf-8"))
    props = parsed["features"][0]["properties"]
    assert props == {"codarea": "42", "sigla": "SC", "name": "Santa Catarina"}
    assert parsed["features"][0]["geometry"]["coordinates"][0][0] == [-49.123, -27.654]


def test_committed_stations_and_geojson():
    geojson_path = REPO_ROOT / "data" / "processed" / "brazil_states.geo.json"
    assert geojson_path.exists()
    geo_data = json.loads(geojson_path.read_text(encoding="utf-8"))
    assert len(geo_data["features"]) == 27

    stations = CorridorFuelStationsCatalog.load(
        REPO_ROOT / "data" / "processed" / "corridor_fuel_stations.json"
    )
    corridors = CorridorsCatalog.load(
        REPO_ROOT / "data" / "processed" / "corridors.json"
    )
    sources = SourcesCatalog.load(REPO_ROOT / "data" / "sources.json")
    errors = validate_stations_catalog(stations, corridors, sources)
    assert errors == []


def test_validate_stations_catalog_flags_corridor_buffer_drift():
    sources = SourcesCatalog.load(REPO_ROOT / "data" / "sources.json")
    corridors = CorridorsCatalog.load(
        REPO_ROOT / "data" / "processed" / "corridors.json"
    )
    stations = CorridorFuelStationsCatalog.load(
        REPO_ROOT / "data" / "processed" / "corridor_fuel_stations.json"
    )
    # Force an off-route corridor assignment, duplicate corridor_id, and Category C source
    st = next(
        s for s in stations.stations if s.id == "gnv-pr-campo-largo-277"
    ).model_copy(
        update={
            "corridor_ids": [
                "curitiba-paranagua",
                "curitiba-paranagua",
                "eixo-nordeste-litoral",
            ],
            "source_id": "V05",
        }
    )
    drifted = stations.model_copy(update={"stations": [st]})
    errors = validate_stations_catalog(drifted, corridors, sources)
    assert any("eixo-nordeste-litoral" in e and "> 15 km" in e for e in errors)
    assert any("duplicate corridor_id" in e for e in errors)
    assert any("Category C source" in e for e in errors)


def test_ingest_stations_csv_handles_comma_decimals_extra_cols_and_quoted_commas(
    tmp_path: Path,
):
    from pipeline.stations import haversine_distance_km

    csv_file = tmp_path / "stations_commas.csv"
    csv_file.write_bytes(
        (
            "id;name;technology;corridor_ids;highway;city;state;latitude;longitude;power_kw;capacity_spec;source_id;badge\n"
            'st-comma;Estação São Paulo;electric_hpc;"sp-rj,sp-curitiba,br-116";BR-116;Guarulhos;SP;"-23,46";"-46,53";"240,5";240 kW;I01;Ilustrativa;extra-trailing-col\n'
        ).encode("cp1252")
    )
    parsed = ingest_stations_csv(csv_file)
    assert len(parsed) == 1
    assert parsed[0].name == "Estação São Paulo"
    assert parsed[0].corridor_ids == ["sp-rj", "sp-curitiba", "br-116"]
    assert parsed[0].latitude == pytest.approx(-23.46)
    assert parsed[0].longitude == pytest.approx(-46.53)
    assert parsed[0].power_kw == pytest.approx(240.5)

    # Antipodal points must never fail sqrt(1 - a) domain clamping
    dist = haversine_distance_km(0.0, 0.0, 0.0, 180.0)
    assert dist > 20000.0
