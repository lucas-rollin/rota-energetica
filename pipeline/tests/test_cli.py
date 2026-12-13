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

    parsed_defaults = parser.parse_args(
        ["defaults", "--apply", "--biomethane-price", "4.85"]
    )
    assert parsed_defaults.command == "defaults"
    assert parsed_defaults.apply is True
    assert parsed_defaults.biomethane_price == pytest.approx(4.85)

    parsed_verify = parser.parse_args(
        ["verify", "--manifest", "/tmp/manifest.json", "--root", "/tmp"]
    )
    assert parsed_verify.command == "verify"
    assert parsed_verify.manifest_path == Path("/tmp/manifest.json")
    assert parsed_verify.root_dir == Path("/tmp")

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
    for subcommand in (
        "register",
        "verify",
        "export-schemas",
        "build",
        "defaults",
        "stations",
    ):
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

    for bad_bio in ("0", "-1.5", "nan", "inf"):
        with pytest.raises(SystemExit) as bio_exc:
            cli.main(["defaults", "--biomethane-price", bad_bio])
        assert bio_exc.value.code == 1

    missing_manifest = tmp_path / "missing_manifest.json"
    with pytest.raises(SystemExit) as verify_exc:
        cli.main(
            [
                "verify",
                "--manifest",
                str(missing_manifest),
                "--root",
                str(tmp_path),
            ]
        )
    assert verify_exc.value.code == 1


@pytest.mark.parametrize("aneel_content", [None, "not;a;valid;aneel;file\n"])
def test_defaults_aborts_without_usable_aneel_data(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    aneel_content: str | None,
):
    """Verify 'defaults' exits 1 and writes nothing when ANEEL data is missing or invalid."""
    repo_history = (
        Path(__file__).resolve().parents[2]
        / "data"
        / "processed"
        / "prices_history.json"
    )
    history = tmp_path / "prices_history.json"
    history.write_bytes(repo_history.read_bytes())
    if aneel_content is not None:
        aneel_file = (
            tmp_path
            / "data"
            / "raw"
            / "aneel"
            / "tarifas-homologadas-distribuidoras-energia-eletrica.csv"
        )
        aneel_file.parent.mkdir(parents=True)
        aneel_file.write_text(aneel_content, encoding="utf-8")
    monkeypatch.setattr(cli, "get_repo_root", lambda: tmp_path)

    assert cli.defaults_cmd(["--history", str(history)]) == 1
    assert not (tmp_path / "data" / "processed" / "default_prices.json").exists()


def test_stations_rejects_invalid_csv_without_overwriting_catalog(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """Verify 'stations --input-csv' validates before writing, keeping the existing catalog."""
    repo_root = Path(__file__).resolve().parents[2]
    for rel in (
        "data/sources.json",
        "data/processed/corridors.json",
        "data/processed/corridor_fuel_stations.json",
    ):
        target = tmp_path / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((repo_root / rel).read_bytes())
    stations_path = tmp_path / "data" / "processed" / "corridor_fuel_stations.json"
    original = stations_path.read_bytes()

    bad_csv = tmp_path / "stations.csv"
    bad_csv.write_text(
        "id;name;technology;corridor_ids;highway;city;state;latitude;longitude;capacity_spec;source_id;badge\n"
        "st-1;Posto A;biomethane_cng;sp-rio;BR-116;Resende;RJ;-22.46;-44.44;GNC;I99;Ilustrativa\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(cli, "get_repo_root", lambda: tmp_path)

    assert cli.stations_cmd(["--skip-geojson", "--input-csv", str(bad_csv)]) == 1
    assert stations_path.read_bytes() == original


def test_build_aborts_when_brent_or_aneel_raw_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    """Verify 'pipeline build' refuses to emit broken output when Brent or ANEEL CSV is missing."""
    repo_root = Path(__file__).resolve().parents[2]
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "parameters.json").write_bytes(
        (repo_root / "data" / "parameters.json").read_bytes()
    )
    anp_dir = tmp_path / "data" / "raw" / "anp"
    anp_dir.mkdir(parents=True)
    (anp_dir / "ca-2026-01.csv").write_text(
        "Estado - Sigla;Municipio;Produto;Data da Coleta;Valor de Venda\n"
        "SC;FLORIANOPOLIS;DIESEL S10;05/01/2026;7,20\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(cli, "get_repo_root", lambda: tmp_path)

    out_history = tmp_path / "data" / "processed" / "prices_history.json"
    assert cli.build_cmd(["--output", str(out_history)]) == 1
    assert not out_history.exists()
