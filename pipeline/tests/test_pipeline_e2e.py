from __future__ import annotations

import re
import shutil
from datetime import date, timedelta
from pathlib import Path

import pytest

from pipeline import cli
from pipeline.aggregator import build_prices_history
from pipeline.config import PipelineConfig
from pipeline.defaults import (
    apply_default_prices_to_parameters,
    compute_default_prices,
)
from pipeline.models import (
    PricesHistory,
    SimulationParameters,
    compute_diesel_blended_lhv,
    save_if_payload_changed,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _write_12w_anp_csv(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "Regiao - Sigla;Estado - Sigla;Municipio;Produto;"
        "Data da Coleta;Valor de Venda;Unidade de Medida\n"
    )
    rows: list[str] = []
    start = date(2026, 1, 5)  # Monday 2026-W02
    cities = ["FLORIANOPOLIS", "JOINVILLE", "BLUMENAU"]
    for w in range(14):
        d_str = (start + timedelta(weeks=w)).strftime("%d/%m/%Y")
        for idx, city in enumerate(cities):
            diesel_val = f"{7.10 + idx * 0.10:.2f}".replace(".", ",")
            gnv_val = f"{4.80 + idx * 0.10:.2f}".replace(".", ",")
            rows.append(f"S;SC;{city};DIESEL S10;{d_str};{diesel_val};R$ / litro\n")
            rows.append(f"S;SC;{city};GNV;{d_str};{gnv_val};R$ / m3\n")
    path.write_text(header + "".join(rows), encoding="utf-8-sig")


def _write_brent_csv(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "Date,Price\n2026-01-05,74.50\n2026-01-12,75.25\n",
        encoding="utf-8",
    )


def _write_aneel_a4_csv(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "DatGeracaoConjuntoDados;DscREH;SigAgente;NumCNPJDistribuidora;"
        "DatInicioVigencia;DatFimVigencia;DscBaseTarifaria;DscSubGrupo;"
        "DscModalidadeTarifaria;DscClasse;DscSubClasse;DscDetalhe;"
        "NomPostoTarifario;DscUnidadeTerciaria;SigAgenteAcessante;VlrTUSD;VlrTE\n"
    )
    row_mwh = (
        "2026-01-01;REH 3.602/2026;CELESC;000;2025-08-22;2027-08-21;"
        "Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;"
        "Não se aplica;Fora ponta;MWh;;171,19;329,08\n"
    )
    row_kw = (
        "2026-01-01;REH 3.602/2026;CELESC;000;2025-08-22;2027-08-21;"
        "Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;"
        "Não se aplica;Não se aplica;kW;;20,27;,00\n"
    )
    path.write_text(header + row_mwh + row_kw, encoding="utf-8")


def test_build_prices_history_and_apply_defaults(tmp_path: Path):
    """Verify end-to-end PricesHistory construction and parameters.json default updates."""
    anp_csv = tmp_path / "anp" / "ca-2026-01.csv"
    brent_csv = tmp_path / "eia" / "brent-weekly.csv"
    aneel_csv = tmp_path / "aneel" / "aneel.csv"
    _write_12w_anp_csv(anp_csv)
    _write_brent_csv(brent_csv)
    _write_aneel_a4_csv(aneel_csv)

    params = SimulationParameters.load(REPO_ROOT / "data" / "parameters.json")
    cfg = PipelineConfig()

    history, stats = build_prices_history(
        anp_files=[anp_csv],
        brent_file=brent_csv,
        parameters=params,
        config=cfg,
        retrieved_at_by_source={
            "P01": "2026-04-10",
            "P02": "2026-04-11",
            "P06": "2026-04-12",
        },
        aneel_file=aneel_csv,
    )

    assert stats.kept_rows == 84
    assert set(history.fuels.keys()) == {"diesel_s10", "gnv", "brent", "eletrico"}
    assert history.fuels["diesel_s10"].retrieved_at == "2026-04-10"
    diesel_lhv = compute_diesel_blended_lhv(params)
    assert history.fuels["diesel_s10"].series[0].price_mj == pytest.approx(
        round(7.20 / diesel_lhv, 4)
    )
    assert history.fuels["eletrico"].series[0].price_nominal == pytest.approx(
        0.90, abs=1e-2
    )

    defaults_catalog = compute_default_prices(
        history, cfg, aneel_data=(0.90, "REH 3.602/2026", "2025-08-22")
    )
    params_copy = tmp_path / "parameters.json"
    shutil.copy(REPO_ROOT / "data" / "parameters.json", params_copy)

    # Force a clear delta so apply_default_prices_to_parameters records diffs
    seed = SimulationParameters.load(params_copy)
    seed.vehicles["diesel"].energy_price.value = 5.00
    seed.save(params_copy)

    updated, diffs = apply_default_prices_to_parameters(params_copy, defaults_catalog)
    assert updated.vehicles["diesel"].energy_price.value == pytest.approx(
        7.20, abs=1e-2
    )
    assert updated.vehicles["eletrico"].energy_price.value == pytest.approx(
        0.90, abs=1e-2
    )
    assert any("diesel" in d for d in diffs)

    assert save_if_payload_changed(updated, params_copy) is True
    # Re-applying identical defaults produces no diffs and keeps file unchanged
    _, second_diffs = apply_default_prices_to_parameters(params_copy, defaults_catalog)
    assert second_diffs == []


def test_cli_build_check_defaults_and_export_schemas(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    """Exercise CLI commands in an isolated temp repository layout."""
    data_dir = tmp_path / "data"
    raw_dir = data_dir / "raw"
    processed_dir = data_dir / "processed"
    processed_dir.mkdir(parents=True)

    _write_12w_anp_csv(raw_dir / "anp" / "ca-2026-01.csv")
    _write_brent_csv(raw_dir / "eia" / "brent-weekly.csv")
    _write_aneel_a4_csv(
        raw_dir / "aneel" / "tarifas-homologadas-distribuidoras-energia-eletrica.csv"
    )
    shutil.copy(REPO_ROOT / "data" / "parameters.json", data_dir / "parameters.json")
    shutil.copy(REPO_ROOT / "data" / "sources.json", data_dir / "sources.json")
    shutil.copy(REPO_ROOT / "data" / "manifest.json", data_dir / "manifest.json")

    monkeypatch.setattr(cli, "get_repo_root", lambda: tmp_path)

    # 1. export-schemas
    schemas_out = tmp_path / "schemas"
    assert cli.export_schemas_cmd(["--output-dir", str(schemas_out)]) == 0
    assert (schemas_out / "prices_history.schema.json").exists()

    # 2. build + --check (up-to-date vs drifted)
    out_history = processed_dir / "prices_history.json"
    assert cli.build_cmd(["--raw-dir", str(raw_dir), "--output", str(out_history)]) == 0
    assert out_history.exists()
    assert (
        cli.build_cmd(
            ["--raw-dir", str(raw_dir), "--output", str(out_history), "--check"]
        )
        == 0
    )

    drifted = PricesHistory.load(out_history)
    drifted.fuels["diesel_s10"].series[0].price_nominal = 9.99
    drifted.save(out_history)
    assert (
        cli.build_cmd(
            ["--raw-dir", str(raw_dir), "--output", str(out_history), "--check"]
        )
        == 1
    )
    assert cli.build_cmd(["--raw-dir", str(raw_dir), "--output", str(out_history)]) == 0

    # 3. defaults dry-run & --apply: syncs standard P05/Adaptada biomethane with GNV shift
    assert cli.defaults_cmd(["--history", str(out_history)]) == 0
    assert (processed_dir / "default_prices.json").exists()
    assert cli.defaults_cmd(["--history", str(out_history), "--apply"]) == 0
    synced_params = SimulationParameters.load(data_dir / "parameters.json")
    assert synced_params.vehicles["diesel"].energy_price.value == pytest.approx(7.20)
    assert synced_params.vehicles["gnv"].energy_price.value == pytest.approx(4.90)
    assert synced_params.vehicles["biometano"].energy_price.value == pytest.approx(5.89)

    # Custom biomethane contracts (badge != 'Adaptada') are preserved unless --biomethane-price is passed
    seeded_params = SimulationParameters.load(data_dir / "parameters.json")
    seeded_params.vehicles["biometano"].energy_price.value = 5.45
    seeded_params.vehicles["biometano"].energy_price.badge = "Ilustrativa"
    seeded_params.save(data_dir / "parameters.json")

    assert cli.defaults_cmd(["--history", str(out_history), "--apply"]) == 0
    updated_params = SimulationParameters.load(data_dir / "parameters.json")
    assert updated_params.vehicles["diesel"].energy_price.value == pytest.approx(7.20)
    assert updated_params.vehicles["biometano"].energy_price.value == pytest.approx(
        5.45
    )
    assert re.match(
        r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$",
        updated_params.generated_at,
    )

    assert (
        cli.defaults_cmd(
            [
                "--history",
                str(out_history),
                "--apply",
                "--biomethane-price",
                "4.90",
            ]
        )
        == 0
    )
    overridden_params = SimulationParameters.load(data_dir / "parameters.json")
    assert overridden_params.vehicles["biometano"].energy_price.value == pytest.approx(
        4.90
    )
