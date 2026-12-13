from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.cli import verify_cmd
from pipeline.inspector import compute_sha256, inspect_csv
from pipeline.models import Entry, Manifest
from pipeline.register import main as register_main
from pipeline.register import verify_manifest


def test_entry_validation():
    valid_entry = Entry(
        source_id="P01",
        file="data/raw/anp/ca-2026-01.csv",
        origin_url="https://example.com/data",
        acquisition="manual",
        retrieved_at="2026-10-09",
        sha256="a" * 64,
        rows=100,
        date_range=["2026-01-01", "2026-06-30"],
    )
    assert valid_entry.source_id == "P01"
    assert valid_entry.rows == 100

    # Invalid source_id
    with pytest.raises(ValidationError):
        Entry(
            source_id="invalid",
            file="data/raw/test.csv",
            origin_url="https://example.com",
            acquisition="manual",
            retrieved_at="2026-10-09",
            sha256="a" * 64,
        )

    # Invalid file paths (absolute, traversal, backslash, empty)
    for bad_file in ("/etc/passwd", "../secret.csv", "data\\raw\\test.csv", ""):
        with pytest.raises(ValidationError):
            Entry(
                source_id="P01",
                file=bad_file,
                origin_url="https://example.com",
                acquisition="manual",
                retrieved_at="2026-10-09",
                sha256="a" * 64,
            )

    # Invalid sha256 (not 64 hex chars)
    with pytest.raises(ValidationError):
        Entry(
            source_id="P01",
            file="data/raw/test.csv",
            origin_url="https://example.com",
            acquisition="manual",
            retrieved_at="2026-10-09",
            sha256="abc",
        )


def test_manifest_upsert_and_save(tmp_path: Path):
    manifest_file = tmp_path / "manifest.json"
    manifest = Manifest.load(manifest_file)
    assert len(manifest.entries) == 0

    entry1 = Entry(
        source_id="P01",
        file="data/raw/anp/ca-2026-01.csv",
        origin_url="https://example.com",
        acquisition="manual",
        retrieved_at="2026-10-09",
        sha256="a" * 64,
    )
    is_new, _ = manifest.upsert_entry(entry1)
    assert is_new is True
    assert len(manifest.entries) == 1

    manifest.save(manifest_file)
    assert manifest_file.exists()

    # Reload from disk
    reloaded = Manifest.load(manifest_file)
    assert len(reloaded.entries) == 1
    assert reloaded.entries[0].source_id == "P01"

    # Update existing entry with new sha
    entry1_updated = Entry(
        source_id="P01",
        file="data/raw/anp/ca-2026-01.csv",
        origin_url="https://example.com",
        acquisition="manual",
        retrieved_at="2026-10-10",
        sha256="b" * 64,
    )
    is_new2, _msg = manifest.upsert_entry(entry1_updated)
    assert is_new2 is False
    assert len(manifest.entries) == 1
    assert manifest.entries[0].sha256 == "b" * 64


def test_inspect_csv(tmp_path: Path):
    sample_csv = tmp_path / "sample.csv"
    sample_csv.write_text(
        "Data da Coleta;Produto;Valor de Venda\n"
        "02/01/2026;DIESEL;6,50\n"
        "15/03/2026;DIESEL;6,60\n"
        "30/06/2026;DIESEL;6,70\n",
        encoding="utf-8",
    )

    sha = compute_sha256(sample_csv)
    assert len(sha) == 64

    rows, date_range = inspect_csv(sample_csv)
    assert rows == 3
    assert date_range == ["2026-01-02", "2026-06-30"]

    aneel_csv = tmp_path / "aneel_vigencia.csv"
    aneel_csv.write_text(
        "SigAgente;DatInicioVigencia;DatFimVigencia;VlrTUSD\n"
        "CELESC-DIS;2024-08-22;2025-08-21;300,00\n"
        "CELESC-DIS;2025-08-22;2026-08-21;310,00\n",
        encoding="utf-8",
    )
    a_rows, a_range = inspect_csv(aneel_csv)
    assert a_rows == 2
    assert a_range == ["2024-08-22", "2026-08-21"]


def test_register_cli_dry_run(tmp_path: Path):
    sample_csv = tmp_path / "test_data.csv"
    sample_csv.write_text(
        "Date,Price\n2026-01-01,75.0\n2026-02-01,78.0\n", encoding="utf-8"
    )
    manifest_file = tmp_path / "manifest.json"

    ret = register_main(
        [
            "--source",
            "P02",
            "--origin-url",
            "https://eia.gov",
            "--file",
            str(sample_csv),
            "--manifest",
            str(manifest_file),
            "--root",
            str(tmp_path),
            "--dry-run",
        ]
    )
    assert ret == 0
    assert not manifest_file.exists()


def test_register_cli_execution(tmp_path: Path):
    sample_csv = tmp_path / "test_data.csv"
    sample_csv.write_text(
        "Date,Price\n2026-01-01,75.0\n2026-02-01,78.0\n", encoding="utf-8"
    )
    manifest_file = tmp_path / "manifest.json"

    ret = register_main(
        [
            "--source",
            "P02",
            "--origin-url",
            "https://eia.gov",
            "--file",
            str(sample_csv),
            "--manifest",
            str(manifest_file),
            "--root",
            str(tmp_path),
        ]
    )
    assert ret == 0
    assert manifest_file.exists()

    content = json.loads(manifest_file.read_text(encoding="utf-8"))
    assert content["schema_version"] == 1
    assert len(content["entries"]) == 1
    assert content["entries"][0]["source_id"] == "P02"
    assert content["entries"][0]["file"] == "test_data.csv"
    assert content["entries"][0]["rows"] == 2
    assert content["entries"][0]["date_range"] == ["2026-01-01", "2026-02-01"]


def test_register_rejects_file_outside_root(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    repo_dir = tmp_path / "repo"
    repo_dir.mkdir()
    outside_csv = tmp_path / "outside.csv"
    outside_csv.write_text("Date,Price\n2026-01-01,75.0\n", encoding="utf-8")
    manifest_file = repo_dir / "manifest.json"

    ret = register_main(
        [
            "--source",
            "P02",
            "--origin-url",
            "https://eia.gov",
            "--file",
            str(outside_csv),
            "--manifest",
            str(manifest_file),
            "--root",
            str(repo_dir),
        ]
    )
    assert ret == 1
    assert not manifest_file.exists()
    assert "outside repository root" in capsys.readouterr().err


def test_verify_manifest_and_cli(tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    raw_file = tmp_path / "data" / "raw" / "eia" / "brent-weekly.csv"
    raw_file.parent.mkdir(parents=True)
    raw_file.write_text("Date,Price\n2026-01-01,75.0\n", encoding="utf-8")

    manifest_file = tmp_path / "data" / "manifest.json"
    manifest = Manifest(
        generated_at="2026-12-07T10:00:00-03:00",
        entries=[
            Entry(
                source_id="P02",
                file="data/raw/eia/brent-weekly.csv",
                origin_url="https://datahub.io/core/oil-prices",
                acquisition="manual",
                retrieved_at="2026-11-29",
                sha256=compute_sha256(raw_file),
                rows=1,
            )
        ],
    )
    manifest.save(manifest_file)

    assert verify_cmd(["--manifest", str(manifest_file), "--root", str(tmp_path)]) == 0
    assert "Verified 1/1 manifest entries." in capsys.readouterr().out

    # Tampered file triggers SHA-256 mismatch
    raw_file.write_text("Date,Price\n2026-01-01,99.0\n", encoding="utf-8")
    assert verify_cmd(["--manifest", str(manifest_file), "--root", str(tmp_path)]) == 1
    assert "SHA-256 mismatch" in capsys.readouterr().err

    # Missing file triggers error
    raw_file.unlink()
    assert verify_cmd(["--manifest", str(manifest_file), "--root", str(tmp_path)]) == 1
    assert "Missing file" in capsys.readouterr().err

    # Empty manifest fails
    empty_manifest = tmp_path / "empty_manifest.json"
    Manifest(generated_at="2026-12-07T10:00:00-03:00", entries=[]).save(empty_manifest)
    verified, total, errs = verify_manifest(empty_manifest, tmp_path)
    assert (verified, total) == (0, 0)
    assert any("no entries" in e for e in errs)

    # Malformed JSON manifest fails
    bad_manifest = tmp_path / "bad_manifest.json"
    bad_manifest.write_text("{not valid json", encoding="utf-8")
    verified, total, errs = verify_manifest(bad_manifest, tmp_path)
    assert (verified, total) == (0, 0)
    assert any("Invalid manifest" in e for e in errs)

    # Missing manifest fails (without silently initializing empty manifest)
    missing_manifest = tmp_path / "does_not_exist.json"
    verified, total, errs = verify_manifest(missing_manifest, tmp_path)
    assert (verified, total) == (0, 0)
    assert any("not found" in e for e in errs)

    # Traversal entry in raw JSON is rejected on load; symlink escape is caught by verify_manifest
    traversal_manifest = tmp_path / "traversal_manifest.json"
    traversal_manifest.write_text(
        json.dumps(
            {
                "schema_version": 1,
                "generated_at": "2026-12-07T10:00:00-03:00",
                "entries": [
                    {
                        "source_id": "P02",
                        "file": "../outside.csv",
                        "origin_url": "https://datahub.io/core/oil-prices",
                        "acquisition": "manual",
                        "retrieved_at": "2026-11-29",
                        "sha256": "a" * 64,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    verified, total, errs = verify_manifest(traversal_manifest, tmp_path)
    assert (verified, total) == (0, 0)
    assert any("Invalid manifest" in e for e in errs)

    outside_target = tmp_path / "outside_secret.csv"
    outside_target.write_text("secret\n", encoding="utf-8")
    root_dir = tmp_path / "sandbox_root"
    (root_dir / "data").mkdir(parents=True)
    symlink_file = root_dir / "data" / "escape.csv"
    symlink_file.symlink_to(outside_target)
    symlink_manifest = root_dir / "manifest.json"
    Manifest(
        generated_at="2026-12-07T10:00:00-03:00",
        entries=[
            Entry(
                source_id="P02",
                file="data/escape.csv",
                origin_url="https://datahub.io/core/oil-prices",
                acquisition="manual",
                retrieved_at="2026-11-29",
                sha256=compute_sha256(outside_target),
            )
        ],
    ).save(symlink_manifest)
    verified, total, errs = verify_manifest(symlink_manifest, root_dir)
    assert (verified, total) == (0, 1)
    assert any("escapes root" in e for e in errs)


def test_register_rejects_unknown_source_id(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    repo_root = Path(__file__).resolve().parents[2]
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True)
    (data_dir / "sources.json").write_bytes(
        (repo_root / "data" / "sources.json").read_bytes()
    )
    sample_csv = data_dir / "sample.csv"
    sample_csv.write_text("Date,Price\n2026-01-01,75.0\n", encoding="utf-8")
    manifest_file = data_dir / "manifest.json"

    ret = register_main(
        [
            "--source",
            "P99",
            "--origin-url",
            "https://example.org",
            "--file",
            str(sample_csv),
            "--manifest",
            str(manifest_file),
            "--root",
            str(tmp_path),
        ]
    )
    assert ret == 1
    assert not manifest_file.exists()
    assert "Unknown source_id 'P99'" in capsys.readouterr().err


def test_register_prune_missing_removes_only_deleted_entries_for_source(tmp_path: Path):
    old_anp = tmp_path / "data" / "raw" / "anp" / "ca-2026-m07-diesel-gnv.csv"
    new_anp = tmp_path / "data" / "raw" / "anp" / "ca-2026-02.csv"
    other_brent = tmp_path / "data" / "raw" / "eia" / "brent-weekly.csv"
    old_anp.parent.mkdir(parents=True)
    other_brent.parent.mkdir(parents=True)
    old_anp.write_text(
        "Data da Coleta;Produto;Valor de Venda\n01/07/2026;DIESEL S10;6,50\n",
        encoding="utf-8",
    )
    new_anp.write_text(
        "Data da Coleta;Produto;Valor de Venda\n01/07/2026;DIESEL S10;6,55\n",
        encoding="utf-8",
    )
    other_brent.write_text("Date,Price\n2026-07-01,75.0\n", encoding="utf-8")

    manifest_file = tmp_path / "data" / "manifest.json"
    assert (
        register_main(
            [
                "--source",
                "P01",
                "--origin-url",
                "https://anp.gov.br",
                "--file",
                str(old_anp),
                "--manifest",
                str(manifest_file),
                "--root",
                str(tmp_path),
            ]
        )
        == 0
    )
    assert (
        register_main(
            [
                "--source",
                "P02",
                "--origin-url",
                "https://eia.gov",
                "--file",
                str(other_brent),
                "--manifest",
                str(manifest_file),
                "--root",
                str(tmp_path),
            ]
        )
        == 0
    )

    # Simulate replacing monthly slice with full semester file and deleting other source file
    old_anp.unlink()
    other_brent.unlink()

    assert (
        register_main(
            [
                "--source",
                "P01",
                "--origin-url",
                "https://anp.gov.br",
                "--file",
                str(new_anp),
                "--manifest",
                str(manifest_file),
                "--root",
                str(tmp_path),
                "--prune-missing",
            ]
        )
        == 0
    )

    loaded = Manifest.load(manifest_file)
    files_by_source = [(e.source_id, e.file) for e in loaded.entries]
    assert ("P01", "data/raw/anp/ca-2026-02.csv") in files_by_source
    assert ("P01", "data/raw/anp/ca-2026-m07-diesel-gnv.csv") not in files_by_source
    # Entries belonging to other sources (P02) are untouched
    assert ("P02", "data/raw/eia/brent-weekly.csv") in files_by_source
