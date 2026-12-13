"""Highway refueling & charging infrastructure validation and GeoJSON preparation."""

from __future__ import annotations

import csv
import json
import logging
import math
from pathlib import Path
from typing import Any

from pipeline.models import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    FreightCorridor,
    FuelStation,
    QualityBadge,
    SourcesCatalog,
    get_current_iso_timestamp,
    save_if_payload_changed,
)

logger = logging.getLogger(__name__)

EARTH_RADIUS_KM = 6371.0
DEFAULT_CORRIDOR_DETOUR_KM = 15.0

# Official IBGE 2-digit state codes mapped to (UF, Name)
IBGE_UF_MAP: dict[str, tuple[str, str]] = {
    "11": ("RO", "Rondônia"),
    "12": ("AC", "Acre"),
    "13": ("AM", "Amazonas"),
    "14": ("RR", "Roraima"),
    "15": ("PA", "Pará"),
    "16": ("AP", "Amapá"),
    "17": ("TO", "Tocantins"),
    "21": ("MA", "Maranhão"),
    "22": ("PI", "Piauí"),
    "23": ("CE", "Ceará"),
    "24": ("RN", "Rio Grande do Norte"),
    "25": ("PB", "Paraíba"),
    "26": ("PE", "Pernambuco"),
    "27": ("AL", "Alagoas"),
    "28": ("SE", "Sergipe"),
    "29": ("BA", "Bahia"),
    "31": ("MG", "Minas Gerais"),
    "32": ("ES", "Espírito Santo"),
    "33": ("RJ", "Rio de Janeiro"),
    "35": ("SP", "São Paulo"),
    "41": ("PR", "Paraná"),
    "42": ("SC", "Santa Catarina"),
    "43": ("RS", "Rio Grande do Sul"),
    "50": ("MS", "Mato Grosso do Sul"),
    "51": ("MT", "Mato Grosso"),
    "52": ("GO", "Goiás"),
    "53": ("DF", "Distrito Federal"),
}

FORBIDDEN_PII_FIELDS = frozenset(
    {
        "cnpj",
        "cpf",
        "razao_social",
        "razão social",
        "cnpj da revenda",
        "revenda_cnpj",
    }
)


def _round_coords(coords: Any, precision: int = 3) -> Any:
    """Recursively round GeoJSON coordinate pairs to reduce payload size."""
    if isinstance(coords, (int, float)):
        return round(float(coords), precision)
    if isinstance(coords, list):
        return [_round_coords(item, precision) for item in coords]
    return coords


def build_brazil_states_geojson(
    raw_geojson_path: Path,
    output_path: Path,
    precision: int = 3,
) -> int:
    """Normalize IBGE UF GeoJSON with state abbreviations and names for ECharts."""
    raw_data = json.loads(raw_geojson_path.read_text(encoding="utf-8"))
    features = raw_data.get("features", [])
    processed_features: list[dict[str, Any]] = []

    for feature in features:
        props = feature.get("properties") or {}
        codarea = str(props.get("codarea", "")).strip()
        sigla, name = IBGE_UF_MAP.get(codarea, (codarea, codarea))
        geom = feature.get("geometry") or {}
        processed_features.append(
            {
                "type": "Feature",
                "properties": {
                    "codarea": codarea,
                    "sigla": sigla,
                    "name": name,
                },
                "geometry": {
                    "type": geom.get("type"),
                    "coordinates": _round_coords(
                        geom.get("coordinates", []), precision=precision
                    ),
                },
            }
        )

    output_payload = {
        "type": "FeatureCollection",
        "features": processed_features,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output_payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    return len(processed_features)


def _parse_optional_float(value: Any, field_name: str) -> float:
    text = str(value).strip().replace(",", ".")
    parsed = float(text)
    if not math.isfinite(parsed):
        raise ValueError(f"Non-finite value for '{field_name}': {value!r}")
    return parsed


def sanitize_station_record(raw: dict[Any, Any]) -> dict[str, Any]:
    """Strip PII/CNPJ columns and normalize a raw station dictionary."""
    cleaned = {
        k.strip(): v
        for k, v in raw.items()
        if isinstance(k, str)
        and k.strip().lower() not in FORBIDDEN_PII_FIELDS
        and v not in ("", None)
    }
    if "corridor_ids" in cleaned and isinstance(cleaned["corridor_ids"], str):
        cleaned["corridor_ids"] = [
            c.strip() for c in cleaned["corridor_ids"].split(",") if c.strip()
        ]
    if "state" in cleaned and isinstance(cleaned["state"], str):
        cleaned["state"] = cleaned["state"].strip().upper()
    if "km_marker" in cleaned and cleaned["km_marker"] is not None:
        cleaned["km_marker"] = _parse_optional_float(cleaned["km_marker"], "km_marker")
    if "power_kw" in cleaned and cleaned["power_kw"] is not None:
        cleaned["power_kw"] = _parse_optional_float(cleaned["power_kw"], "power_kw")
    if "latitude" in cleaned:
        cleaned["latitude"] = _parse_optional_float(cleaned["latitude"], "latitude")
    if "longitude" in cleaned:
        cleaned["longitude"] = _parse_optional_float(cleaned["longitude"], "longitude")
    if "high_flow_truck_ready" in cleaned and isinstance(
        cleaned["high_flow_truck_ready"], str
    ):
        cleaned["high_flow_truck_ready"] = cleaned[
            "high_flow_truck_ready"
        ].strip().lower() in ("true", "1", "sim", "yes")
    return cleaned


def ingest_stations_csv(
    csv_path: Path,
    min_hpc_power_kw: float = 150.0,
) -> list[FuelStation]:
    """Ingest and validate highway station records from a raw CSV export.

    Automatically strips forbidden PII/CNPJ columns and filters out slow EV
    chargers below ``min_hpc_power_kw``.
    """
    from pipeline.aggregator.anp import detect_file_encoding

    stations: list[FuelStation] = []
    seen_ids: set[str] = set()
    encoding = detect_file_encoding(csv_path)

    with open(csv_path, encoding=encoding, newline="") as f:
        header_line = f.readline()
        f.seek(0)
        delimiter = ";" if header_line.count(";") >= header_line.count(",") else ","
        reader = csv.DictReader(f, delimiter=delimiter)

        for row_num, row in enumerate(reader, start=2):
            cleaned = sanitize_station_record(dict(row))
            tech_val = cleaned.get("technology")
            power_val = cleaned.get("power_kw")
            if tech_val == "electric_hpc" and (
                power_val is None or float(power_val) <= min_hpc_power_kw
            ):
                continue

            badge_val: QualityBadge = cleaned.get("badge", "Ilustrativa")
            cleaned["badge"] = badge_val

            station = FuelStation.model_validate(cleaned)
            if station.id in seen_ids:
                msg = f"Duplicate station ID '{station.id}' in '{csv_path}' (row {row_num})."
                logger.error(msg)
                raise ValueError(msg)
            seen_ids.add(station.id)
            stations.append(station)

    return stations


def haversine_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle Haversine distance (km) between two WGS84 points."""
    rad = math.pi / 180.0
    dlat = (lat2 - lat1) * rad
    dlon = (lon2 - lon1) * rad
    a = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(lat1 * rad) * math.cos(lat2 * rad) * math.sin(dlon / 2.0) ** 2
    )
    a = max(0.0, min(1.0, a))
    return 2.0 * EARTH_RADIUS_KM * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _distance_point_to_segment_km(
    pt_lat: float,
    pt_lon: float,
    lat_a: float,
    lon_a: float,
    lat_b: float,
    lon_b: float,
) -> float:
    """Compute minimum great-circle distance (km) from a point to segment AB."""
    mean_lat_rad = ((lat_a + lat_b) / 2.0) * math.pi / 180.0
    cos_lat = max(math.cos(mean_lat_rad), 0.1)
    km_per_deg_lat = (math.pi * EARTH_RADIUS_KM) / 180.0
    km_per_deg_lon = km_per_deg_lat * cos_lat

    bx = (lon_b - lon_a) * km_per_deg_lon
    by = (lat_b - lat_a) * km_per_deg_lat
    px = (pt_lon - lon_a) * km_per_deg_lon
    py = (pt_lat - lat_a) * km_per_deg_lat

    ab2 = bx * bx + by * by
    t = max(0.0, min(1.0, (px * bx + py * by) / ab2)) if ab2 > 1e-9 else 0.0
    proj_lon = lon_a + (lon_b - lon_a) * t
    proj_lat = lat_a + (lat_b - lat_a) * t
    return haversine_distance_km(pt_lat, pt_lon, proj_lat, proj_lon)


def distance_station_to_corridor_km(
    corridor: FreightCorridor,
    station: FuelStation,
) -> float:
    """Compute minimum perpendicular distance (km) from a station to a corridor polyline."""
    waypoints = corridor.route_waypoints or []
    if not waypoints:
        return math.inf
    if len(waypoints) == 1:
        return haversine_distance_km(
            station.latitude, station.longitude, waypoints[0][1], waypoints[0][0]
        )

    return min(
        _distance_point_to_segment_km(
            station.latitude,
            station.longitude,
            waypoints[i][1],
            waypoints[i][0],
            waypoints[i + 1][1],
            waypoints[i + 1][0],
        )
        for i in range(len(waypoints) - 1)
    )


def validate_stations_catalog(
    stations_catalog: CorridorFuelStationsCatalog,
    corridors_catalog: CorridorsCatalog,
    sources_catalog: SourcesCatalog,
    max_detour_km: float = DEFAULT_CORRIDOR_DETOUR_KM,
) -> list[str]:
    """Validate referential integrity, spatial buffer alignment, and data governance rules."""
    errors: list[str] = []
    corridors_by_id = {c.id: c for c in corridors_catalog.corridors}
    sources_by_id = {s.id: s for s in sources_catalog.sources}
    seen_ids: set[str] = set()

    for station in stations_catalog.stations:
        if station.id in seen_ids:
            errors.append(f"Duplicate station ID '{station.id}'")
        seen_ids.add(station.id)

        source = sources_by_id.get(station.source_id)
        if source is None:
            errors.append(
                f"Station '{station.id}' references unknown source_id '{station.source_id}'"
            )
        elif source.category == "C":
            errors.append(
                f"Station '{station.id}' references restricted Category C source '{station.source_id}'"
            )

        listed_corridors: set[str] = set()
        for cid in station.corridor_ids:
            if cid in listed_corridors:
                errors.append(
                    f"Station '{station.id}' has duplicate corridor_id '{cid}'"
                )
                continue
            listed_corridors.add(cid)
            corridor = corridors_by_id.get(cid)
            if corridor is None:
                errors.append(
                    f"Station '{station.id}' references unknown corridor_id '{cid}'"
                )
            elif corridor.route_waypoints:
                dist = distance_station_to_corridor_km(corridor, station)
                if dist > max_detour_km:
                    errors.append(
                        f"Station '{station.id}' lists corridor '{cid}' but sits {dist:.1f} km away (> {max_detour_km:.0f} km buffer)"
                    )

        for cid, corridor in corridors_by_id.items():
            if not corridor.route_waypoints or cid in listed_corridors:
                continue
            dist = distance_station_to_corridor_km(corridor, station)
            if dist <= max_detour_km:
                errors.append(
                    f"Station '{station.id}' is {dist:.1f} km from corridor '{cid}' (<= {max_detour_km:.0f} km buffer) but omits it from corridor_ids"
                )

        if station.technology == "electric_hpc":
            if station.power_kw is None or station.power_kw <= 150:
                errors.append(
                    f"HPC station '{station.id}' must specify power_kw > 150 (got {station.power_kw})"
                )

    return errors


def stations_catalog_from_csv(csv_path: Path) -> CorridorFuelStationsCatalog:
    """Build an in-memory stations catalog from a sanitized CSV input without saving it."""
    return CorridorFuelStationsCatalog(
        generated_at=get_current_iso_timestamp(),
        stations=ingest_stations_csv(csv_path),
    )


def build_stations_catalog_from_csv(
    csv_path: Path,
    output_path: Path,
) -> CorridorFuelStationsCatalog:
    """Build and save ``corridor_fuel_stations.json`` from a sanitized CSV input."""
    catalog = stations_catalog_from_csv(csv_path)
    save_if_payload_changed(catalog, output_path)
    return catalog
