from __future__ import annotations

from pathlib import Path

import pytest

from pipeline import cli


def test_build_parser_registers_all_subcommands():
    """Verify build_parser registers every pipeline subcommand and expected flags."""
    parser = cli.build_parser()

    parsed_build = parser.parse_args(["build", "--check", "--skip-gates"])
    assert parsed_build.command == "build"
    assert parsed_build.check is True
    assert parsed_build.skip_gates is True

    parsed_defaults = parser.parse_args(["defaults", "--apply"])
    assert parsed_defaults.command == "defaults"
    assert parsed_defaults.apply is True

    parsed_export = parser.parse_args(["export-schemas", "-o", "/tmp/schemas"])
    assert parsed_export.command == "export-schemas"
    assert parsed_export.output_dir == Path("/tmp/schemas")

    parsed_stations = parser.parse_args(["stations", "--skip-geojson"])
    assert parsed_stations.command == "stations"
    assert parsed_stations.skip_geojson is True

    parsed_register = parser.parse_args(
        ["register", "-s", "P01", "-u", "https://example.com", "--dry-run"]
    )
    assert parsed_register.command == "register"
    assert parsed_register.source_id == "P01"
    assert parsed_register.dry_run is True


def test_cli_help_lists_all_subcommands(capsys: pytest.CaptureFixture[str]):
    """Verify --help exits with 0 and lists all subcommands via argparse subparsers."""
    with pytest.raises(SystemExit) as exc_info:
        cli.main(["--help"])

    assert exc_info.value.code == 0
    stdout = capsys.readouterr().out
    for subcommand in ("register", "export-schemas", "build", "defaults", "stations"):
        assert subcommand in stdout


def test_cli_invalid_or_missing_subcommand_exits_with_2():
    """Verify argparse rejects missing or unknown subcommands with exit code 2."""
    with pytest.raises(SystemExit) as missing_exc:
        cli.main([])
    assert missing_exc.value.code == 2

    with pytest.raises(SystemExit) as invalid_exc:
        cli.main(["unknown-cmd"])
    assert invalid_exc.value.code == 2


def test_cli_main_dispatches_subcommand_and_propagates_exit_code(tmp_path: Path):
    """Verify cli.main dispatches to the subcommand handler and exits with its code."""
    schemas_dir = tmp_path / "schemas"
    with pytest.raises(SystemExit) as ok_exc:
        cli.main(["export-schemas", "--output-dir", str(schemas_dir)])
    assert ok_exc.value.code == 0
    assert (schemas_dir / "prices_history.schema.json").exists()

    missing_history = tmp_path / "missing_history.json"
    with pytest.raises(SystemExit) as err_exc:
        cli.main(["defaults", "--history", str(missing_history)])
    assert err_exc.value.code == 1
