"""Main CLI dispatcher for the pipeline package."""

from __future__ import annotations

import argparse
import math
import sys
import time
from collections.abc import Callable, Sequence
from pathlib import Path

from pipeline.aggregator import (
    build_prices_history,
    validate_prices_history_gates,
)
from pipeline.config import DEFAULT_CONFIG, get_repo_root
from pipeline.defaults import apply_default_prices_to_parameters, compute_default_prices
from pipeline.models import (
    CorridorFuelStationsCatalog,
    CorridorsCatalog,
    Manifest,
    PricesHistory,
    SimulationParameters,
    SourcesCatalog,
    export_all_schemas,
    has_payload_changed,
    save_if_payload_changed,
)
from pipeline.register import (
    configure_register_parser,
    configure_verify_parser,
    run_register,
    run_verify,
)
from pipeline.stations import (
    build_brazil_states_geojson,
    stations_catalog_from_csv,
    validate_stations_catalog,
)


def configure_export_schemas_parser(parser: argparse.ArgumentParser) -> None:
    """Attach 'export-schemas' CLI arguments to a parser or subparser."""
    parser.add_argument(
        "--output-dir",
        "-o",
        type=Path,
        default=None,
        help="Directory to save schemas (default: <repo_root>/schemas)",
    )


def _run_export_schemas(parsed: argparse.Namespace) -> int:
    if parsed.output_dir is None:
        repo_root = get_repo_root()
        out_dir = repo_root / "schemas"
    else:
        out_dir = parsed.output_dir

    results = export_all_schemas(out_dir)
    print(f"Exported {len(results)} JSON schemas to '{out_dir}':")
    for name, path in results.items():
        print(f"  - {name} ({path})")
    return 0


def _run_subcommand(
    prog: str,
    description: str,
    configure_fn: Callable[[argparse.ArgumentParser], None],
    run_fn: Callable[[argparse.Namespace], int],
    args: Sequence[str] | None,
) -> int:
    parser = argparse.ArgumentParser(prog=prog, description=description)
    configure_fn(parser)
    return run_fn(parser.parse_args(args))


def export_schemas_cmd(args: Sequence[str] | None = None) -> int:
    return _run_subcommand(
        "pipeline export-schemas",
        "Export JSON Schemas from Pydantic models to schemas/*.json",
        configure_export_schemas_parser,
        _run_export_schemas,
        args,
    )


def configure_build_parser(parser: argparse.ArgumentParser) -> None:
    """Attach 'build' CLI arguments to a parser or subparser."""
    parser.add_argument(
        "--raw-dir",
        type=Path,
        default=None,
        help="Path to raw data directory (default: <repo_root>/data/raw)",
    )
    parser.add_argument(
        "--output",
        "-o",
        type=Path,
        default=None,
        help="Output path for prices_history.json (default: <repo_root>/data/processed/prices_history.json)",
    )
    parser.add_argument(
        "--skip-gates",
        action="store_true",
        help="Skip Methodology §8.2 validation gate enforcement.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Check whether output JSON would change without writing to disk.",
    )


def _run_build(parsed: argparse.Namespace) -> int:

    repo_root = get_repo_root()
    raw_dir = parsed.raw_dir or (repo_root / "data" / "raw")
    output_path = parsed.output or (
        repo_root / "data" / "processed" / "prices_history.json"
    )
    params_path = repo_root / "data" / "parameters.json"
    sources_path = repo_root / "data" / "sources.json"

    if not params_path.exists():
        print(f"Error: Parameters file not found at '{params_path}'", file=sys.stderr)
        return 1

    start_time = time.perf_counter()
    params = SimulationParameters.load(params_path)
    sources_catalog = (
        SourcesCatalog.load(sources_path) if sources_path.exists() else None
    )

    anp_dir = raw_dir / "anp"
    anp_files = sorted(anp_dir.glob("ca-*.csv")) if anp_dir.exists() else []

    brent_file = raw_dir / "eia" / "brent-weekly.csv"
    aneel_file = (
        raw_dir / "aneel" / "tarifas-homologadas-distribuidoras-energia-eletrica.csv"
    )
    if not parsed.skip_gates:
        missing_inputs: list[str] = []
        if not anp_files:
            missing_inputs.append(f"ANP CSVs under '{anp_dir}'")
        if not brent_file.is_file():
            missing_inputs.append(f"EIA Brent CSV '{brent_file}'")
        if not aneel_file.is_file():
            missing_inputs.append(f"ANEEL tariff CSV '{aneel_file}'")
        if missing_inputs:
            print(
                "Error: Required raw input(s) missing for 'pipeline build': "
                + "; ".join(missing_inputs),
                file=sys.stderr,
            )
            return 1

    manifest_path = repo_root / "data" / "manifest.json"
    retrieved_at_by_source: dict[str, str] = {}
    if manifest_path.exists():
        manifest = Manifest.load(manifest_path)
        for entry in manifest.entries:
            prev = retrieved_at_by_source.get(entry.source_id)
            if prev is None or entry.retrieved_at > prev:
                retrieved_at_by_source[entry.source_id] = entry.retrieved_at

    print(
        f"Building prices history from {len(anp_files)} ANP files, EIA Brent, and ANEEL..."
    )
    history, stats = build_prices_history(
        anp_files=anp_files,
        brent_file=brent_file,
        parameters=params,
        config=DEFAULT_CONFIG,
        retrieved_at_by_source=retrieved_at_by_source,
        aneel_file=aneel_file,
    )

    print(
        f"ANP ingestion metrics: {stats.kept_rows:,}/{stats.total_rows:,} rows kept "
        f"({stats.dropped_rows:,} dropped, {stats.dropped_ratio:.2%}; "
        f"{len(stats.non_utf8_files)} non-UTF-8 file(s) transcoded)."
    )

    if not parsed.skip_gates:
        gate_errors, gate_warnings = validate_prices_history_gates(
            history,
            stats,
            DEFAULT_CONFIG,
            sources_catalog=sources_catalog,
        )
        for required_fuel in ("diesel_s10", "gnv", "eletrico", "brent"):
            fuel_series = history.fuels.get(required_fuel)
            if not fuel_series or not fuel_series.series:
                gate_errors.append(
                    f"Required fuel series '{required_fuel}' is missing or empty."
                )
        for warn in gate_warnings:
            print(f"Warning: {warn}", file=sys.stderr)
        if gate_errors:
            for err in gate_errors:
                print(f"Gate error: {err}", file=sys.stderr)
            return 1

    if parsed.check:
        changed = has_payload_changed(history, output_path)
        if changed:
            print(
                f"Drift detected: '{output_path}' differs from freshly built payload.",
                file=sys.stderr,
            )
            return 1
        print(f"Up to date: '{output_path}' matches built payload.")
        return 0

    wrote = save_if_payload_changed(history, output_path)
    elapsed = time.perf_counter() - start_time

    diesel_pts = (
        len(history.fuels["diesel_s10"].series) if "diesel_s10" in history.fuels else 0
    )
    gnv_pts = len(history.fuels["gnv"].series) if "gnv" in history.fuels else 0
    brent_pts = len(history.fuels["brent"].series) if "brent" in history.fuels else 0
    eletrico_pts = (
        len(history.fuels["eletrico"].series) if "eletrico" in history.fuels else 0
    )

    status_msg = (
        f"Successfully generated '{output_path}'"
        if wrote
        else f"No data changes; preserved '{output_path}' (generated_at unchanged)"
    )
    print(f"{status_msg} in {elapsed:.2f}s:")
    print(f"  - diesel_s10: {diesel_pts} weekly points")
    print(f"  - gnv:        {gnv_pts} weekly points")
    print(f"  - eletrico:   {eletrico_pts} weekly points")
    print(f"  - brent:      {brent_pts} weekly points")
    return 0


def build_cmd(args: Sequence[str] | None = None) -> int:
    return _run_subcommand(
        "pipeline build",
        "Aggregate raw ANP, EIA, and ANEEL data into data/processed/prices_history.json",
        configure_build_parser,
        _run_build,
        args,
    )


def configure_defaults_parser(parser: argparse.ArgumentParser) -> None:
    """Attach 'defaults' CLI arguments to a parser or subparser."""
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Apply computed default prices to data/parameters.json",
    )
    parser.add_argument(
        "--history",
        type=Path,
        default=None,
        help="Path to prices_history.json (default: <repo_root>/data/processed/prices_history.json)",
    )
    parser.add_argument(
        "--biomethane-price",
        type=float,
        default=None,
        help="Explicit biomethane reference price (R$/m³); overrides custom/non-Adaptada parameters.json entries.",
    )


def _run_defaults(parsed: argparse.Namespace) -> int:
    if parsed.biomethane_price is not None and (
        not math.isfinite(parsed.biomethane_price) or parsed.biomethane_price <= 0
    ):
        print(
            f"Error: --biomethane-price must be a finite positive number (got {parsed.biomethane_price}).",
            file=sys.stderr,
        )
        return 1

    repo_root = get_repo_root()
    history_path = parsed.history or (
        repo_root / "data" / "processed" / "prices_history.json"
    )
    defaults_path = repo_root / "data" / "processed" / "default_prices.json"
    params_path = repo_root / "data" / "parameters.json"

    if not history_path.exists():
        print(
            f"Error: '{history_path}' does not exist. Run 'pipeline build' first.",
            file=sys.stderr,
        )
        return 1

    history = PricesHistory.load(history_path)

    aneel_file = (
        repo_root
        / "data"
        / "raw"
        / "aneel"
        / "tarifas-homologadas-distribuidoras-energia-eletrica.csv"
    )
    # Without ANEEL data 'eletrico' would silently vanish from the catalog, so abort first.
    if not aneel_file.exists():
        print(
            f"Error: ANEEL tariff file '{aneel_file}' not found; "
            "nothing was written. Download it before running 'pipeline defaults'.",
            file=sys.stderr,
        )
        return 1
    biomethane_item = None
    single_truck_monthly_kwh = 120000.0 / (0.8 * 0.9) / 12.0
    if params_path.exists():
        params = SimulationParameters.load(params_path)
        bio_vehicle = params.vehicles.get("biometano")
        if bio_vehicle is not None:
            biomethane_item = bio_vehicle.energy_price
        elec_vehicle = params.vehicles.get("eletrico")
        annual_km = params.general.annual_distance_km.value
        if (
            elec_vehicle is not None
            and elec_vehicle.consumption is not None
            and elec_vehicle.consumption.value > 0
        ):
            eff = (
                elec_vehicle.charging_efficiency.value
                if elec_vehicle.charging_efficiency is not None
                and elec_vehicle.charging_efficiency.value > 0
                else 1.0
            )
            single_truck_monthly_kwh = (
                annual_km / (elec_vehicle.consumption.value * eff) / 12.0
            )

    try:
        from pipeline.aggregator import parse_aneel_tariff_detail

        aneel_data = parse_aneel_tariff_detail(
            aneel_file,
            DEFAULT_CONFIG,
            single_truck_monthly_kwh=single_truck_monthly_kwh,
        )
    except Exception as e:
        print(
            f"Error: Failed to parse ANEEL data ({e}); nothing was written.",
            file=sys.stderr,
        )
        return 1

    catalog = compute_default_prices(
        history,
        DEFAULT_CONFIG,
        aneel_data=aneel_data,
        biomethane_price=parsed.biomethane_price,
        biomethane_item=biomethane_item,
        single_truck_monthly_kwh=single_truck_monthly_kwh,
    )
    wrote_defaults = save_if_payload_changed(catalog, defaults_path)
    if wrote_defaults:
        print(f"Saved default baseline prices to '{defaults_path}':")
    else:
        print(f"No default price changes; preserved '{defaults_path}':")
    for fuel_key, item in catalog.defaults.items():
        fallback_str = (
            " (fallback: BR)" if item.is_fallback else f" ({item.reference_uf})"
        )
        print(
            f"  - {fuel_key}: {item.value:.2f} {item.unit}{fallback_str} [{item.badge}]"
        )

    if parsed.apply:
        updated_params, diffs = apply_default_prices_to_parameters(
            params_path,
            catalog,
            overwrite_biomethane=(parsed.biomethane_price is not None),
        )
        wrote_params = save_if_payload_changed(updated_params, params_path)
        if wrote_params:
            print(f"\nApplied updates to '{params_path}':")
            for diff in diffs:
                print(f"  * {diff}")
        else:
            print(f"\nNo parameter changes; preserved '{params_path}'.")
    else:
        print(
            "\nDry run: pass '--apply' to update data/parameters.json with these values."
        )

    return 0


def defaults_cmd(args: Sequence[str] | None = None) -> int:
    return _run_subcommand(
        "pipeline defaults",
        "Compute 12-week baseline default prices and optionally apply to parameters.json",
        configure_defaults_parser,
        _run_defaults,
        args,
    )


def configure_stations_parser(parser: argparse.ArgumentParser) -> None:
    """Attach 'stations' CLI arguments to a parser or subparser."""
    parser.add_argument(
        "--input-csv",
        type=Path,
        default=None,
        help="Optional sanitized/raw CSV path to rebuild data/processed/corridor_fuel_stations.json",
    )
    parser.add_argument(
        "--skip-geojson",
        action="store_true",
        help="Skip rebuilding brazil_states.geo.json from data/raw/ibge/brazil_uf.geo.json",
    )


def _run_stations(parsed: argparse.Namespace) -> int:

    repo_root = get_repo_root()
    raw_geojson = repo_root / "data" / "raw" / "ibge" / "brazil_uf.geo.json"
    out_geojson = repo_root / "data" / "processed" / "brazil_states.geo.json"
    stations_path = repo_root / "data" / "processed" / "corridor_fuel_stations.json"
    corridors_path = repo_root / "data" / "processed" / "corridors.json"
    sources_path = repo_root / "data" / "sources.json"

    if not parsed.skip_geojson:
        if raw_geojson.exists():
            uf_count = build_brazil_states_geojson(raw_geojson, out_geojson)
            print(f"Built '{out_geojson}' ({uf_count} UF features).")
        else:
            print(
                f"Warning: IBGE GeoJSON input not found at '{raw_geojson}'; skipping '{out_geojson}' rebuild.",
                file=sys.stderr,
            )

    def collect_errors(stations_catalog: CorridorFuelStationsCatalog) -> list[str]:
        errors = validate_stations_catalog(
            stations_catalog,
            CorridorsCatalog.load(corridors_path),
            SourcesCatalog.load(sources_path),
        )
        for err in errors:
            print(f"Validation error: {err}", file=sys.stderr)
        return errors

    if parsed.input_csv is not None:
        if not parsed.input_csv.is_file():
            print(
                f"Error: Stations input CSV not found at '{parsed.input_csv}'.",
                file=sys.stderr,
            )
            return 1
        # Validate before writing so a bad CSV cannot overwrite the existing catalog.
        catalog = stations_catalog_from_csv(parsed.input_csv)
        if collect_errors(catalog):
            print(f"Nothing was written to '{stations_path}'.", file=sys.stderr)
            return 1
        save_if_payload_changed(catalog, stations_path)
        print(f"Ingested {len(catalog.stations)} stations into '{stations_path}'.")

    if not stations_path.exists():
        print(
            f"Error: Stations catalog not found at '{stations_path}'.",
            file=sys.stderr,
        )
        return 1

    stations_catalog = CorridorFuelStationsCatalog.load(stations_path)
    if collect_errors(stations_catalog):
        return 1
    print(
        f"Validated '{stations_path}' ({len(stations_catalog.stations)} stations, 0 errors)."
    )

    return 0


def stations_cmd(args: Sequence[str] | None = None) -> int:
    return _run_subcommand(
        "pipeline stations",
        "Build Brazil UF GeoJSON and validate/ingest corridor fuel stations.",
        configure_stations_parser,
        _run_stations,
        args,
    )


def verify_cmd(args: Sequence[str] | None = None) -> int:
    return _run_subcommand(
        "pipeline verify",
        "Verify raw data files against data/manifest.json SHA-256 digests.",
        configure_verify_parser,
        run_verify,
        args,
    )


def build_parser() -> argparse.ArgumentParser:
    """Build the top-level pipeline CLI argument parser with all subcommands."""
    parser = argparse.ArgumentParser(
        prog="pipeline",
        description="Rota Energética data ingestion, schema export, and aggregation CLI.",
    )
    subparsers = parser.add_subparsers(
        dest="command",
        required=True,
        metavar="<command>",
        title="available commands",
    )

    subcommands: tuple[
        tuple[
            str,
            str,
            Callable[[argparse.ArgumentParser], None],
            Callable[[argparse.Namespace], int],
        ],
        ...,
    ] = (
        (
            "register",
            "Register raw data files in data/manifest.json",
            configure_register_parser,
            run_register,
        ),
        (
            "verify",
            "Verify raw data files against data/manifest.json SHA-256 digests",
            configure_verify_parser,
            run_verify,
        ),
        (
            "export-schemas",
            "Export JSON Schemas from Pydantic models to schemas/*.json",
            configure_export_schemas_parser,
            _run_export_schemas,
        ),
        (
            "build",
            "Aggregate raw data into data/processed/prices_history.json",
            configure_build_parser,
            _run_build,
        ),
        (
            "defaults",
            "Compute rolling baseline prices and optionally update parameters",
            configure_defaults_parser,
            _run_defaults,
        ),
        (
            "stations",
            "Build Brazil GeoJSON and validate/ingest corridor stations",
            configure_stations_parser,
            _run_stations,
        ),
    )

    for name, help_text, configure_fn, handler in subcommands:
        subparser = subparsers.add_parser(
            name,
            help=help_text,
            description=help_text,
        )
        configure_fn(subparser)
        subparser.set_defaults(handler=handler)

    return parser


def main(argv: Sequence[str] | None = None) -> None:
    """Command-line entry point dispatcher."""
    parser = build_parser()
    parsed = parser.parse_args(argv)
    handler: Callable[[argparse.Namespace], int] = parsed.handler
    sys.exit(handler(parsed))


if __name__ == "__main__":
    main()
