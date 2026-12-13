from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest

from pipeline.aggregator import (
    AnpAggregationStats,
    aggregate_aneel_series,
    parse_aneel_csv,
    validate_prices_history_gates,
)
from pipeline.config import PipelineConfig
from pipeline.models import (
    FuelSeries,
    PricePoint,
    PricesHistory,
    Source,
    SourcesCatalog,
)

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"

ANEEL_HEADER = (
    "DatGeracaoConjuntoDados;DscREH;SigAgente;NumCNPJDistribuidora;"
    "DatInicioVigencia;DatFimVigencia;DscBaseTarifaria;DscSubGrupo;"
    "DscModalidadeTarifaria;DscClasse;DscSubClasse;DscDetalhe;"
    "NomPostoTarifario;DscUnidadeTerciaria;SigAgenteAcessante;VlrTUSD;VlrTE\n"
)


def test_aneel_b3_fallback_and_error_paths(tmp_path: Path):
    """Verify ANEEL Group B3 Convencional fallback when A4 Verde rows are absent."""
    cfg = PipelineConfig()
    missing_csv = tmp_path / "does_not_exist.csv"
    with pytest.raises(FileNotFoundError):
        parse_aneel_csv(missing_csv, cfg)
    assert aggregate_aneel_series(missing_csv, [], cfg) == []

    b3_csv = tmp_path / "aneel_b3.csv"
    b3_row = (
        "2026-01-01;REH 3.500/2025;CELESC;000;2025-08-22;2026-08-21;"
        "Tarifa de Aplicação;B3;Convencional;Não se aplica;Não se aplica;"
        "Não se aplica;Não se aplica;MWh;;300,00;400,00\n"
    )
    b3_csv.write_text(ANEEL_HEADER + b3_row, encoding="utf-8")

    # (300 + 400)/1000 = 0.70 base / (1 - 0.225) = 0.9032 -> 0.90
    price, reh, vigencia = parse_aneel_csv(b3_csv, cfg)
    assert reh == "REH 3.500/2025"
    assert vigencia == "2025-08-22"
    assert price == pytest.approx(0.90, abs=1e-2)

    refs = [
        PricePoint(week="2024-W01", date="2024-01-01", price_nominal=6.0),
        PricePoint(week="2025-W35", date="2025-08-25", price_nominal=6.5),
    ]
    pts = aggregate_aneel_series(b3_csv, refs, cfg, eletrico_lhv=3.6)
    assert [p.week for p in pts] == ["2025-W35"]
    assert pts[0].price_nominal == pytest.approx(0.90, abs=1e-2)

    empty_csv = tmp_path / "aneel_other_dist.csv"
    empty_csv.write_text(
        ANEEL_HEADER + b3_row.replace("CELESC", "COPEL"), encoding="utf-8"
    )
    with pytest.raises(ValueError, match="No valid A4/B3"):
        parse_aneel_csv(empty_csv, cfg)


def test_aneel_celesc_fixture_and_class_filtering():
    """Verify CELESC A4 Verde fixture extracts REH 3.602/2026 and filters Ponta/Residencial rows."""
    fixture_csv = FIXTURES_DIR / "celesc_a4_verde.csv"
    assert fixture_csv.exists()
    cfg = PipelineConfig()

    price, reh, vigencia = parse_aneel_csv(fixture_csv, cfg)
    assert reh == "RESOLUÇÃO HOMOLOGATÓRIA Nº 3.602, DE 21 DE AGOSTO DE 2026"
    assert vigencia == "2026-08-22"
    assert price == pytest.approx(0.91, abs=1e-2)

    refs = [
        PricePoint(week="2026-W20", date="2026-05-11", price_nominal=7.0),
        PricePoint(week="2026-W35", date="2026-08-24", price_nominal=7.0),
    ]
    pts = aggregate_aneel_series(fixture_csv, refs, cfg, eletrico_lhv=3.6)
    assert [p.week for p in pts] == ["2026-W20", "2026-W35"]
    # REH 3.511/2025: (144.35+301.23)/1000 + (18.09*400)/40000 = 0.62648; / 0.775 = 0.808 -> 0.81
    assert pts[0].price_nominal == pytest.approx(0.81, abs=1e-2)
    assert pts[1].price_nominal == pytest.approx(0.91, abs=1e-2)


def test_aneel_a4_open_ended_period_and_missing_demand_row(tmp_path: Path):
    """Verify an empty DatFimVigencia keeps A4 and a newer A4 period without kW demand fails."""
    cfg = PipelineConfig()
    lines = (
        (FIXTURES_DIR / "celesc_a4_verde.csv").read_text(encoding="utf-8").splitlines()
    )
    header, old_energy, old_demand, new_energy, new_demand = lines[:5]

    open_ended = tmp_path / "aneel_open_ended.csv"
    open_ended.write_text(
        "\n".join(
            [header]
            + [row.replace('"2027-08-21"', '""') for row in (new_energy, new_demand)]
        )
        + "\n",
        encoding="utf-8",
    )
    price, reh, vigencia = parse_aneel_csv(open_ended, cfg)
    assert reh == "RESOLUÇÃO HOMOLOGATÓRIA Nº 3.602, DE 21 DE AGOSTO DE 2026"
    assert vigencia == "2026-08-22"
    assert price == pytest.approx(0.91, abs=1e-2)

    missing_demand = tmp_path / "aneel_missing_demand.csv"
    missing_demand.write_text(
        "\n".join([header, old_energy, old_demand, new_energy]) + "\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="no matching kW demand row"):
        parse_aneel_csv(missing_demand, cfg)


def test_aneel_explicit_class_filters_and_duplicate_vigencia_errors(tmp_path: Path):
    """Verify DscClasse/DscSubClasse filters and duplicate DatInicioVigencia failure."""
    cfg = PipelineConfig()

    # Non-'Não se aplica' class/subclass must be excluded even when DscDetalhe == 'Não se aplica'
    filtered_csv = tmp_path / "aneel_class_filter.csv"
    filtered_csv.write_text(
        ANEEL_HEADER
        + (
            "2026-01-01;REH 3.602/2026;CELESC;000;2026-08-22;2027-08-21;"
            "Tarifa de Aplicação;A4;Verde;Industrial;Industrial;"
            "Não se aplica;Fora ponta;MWh;;171,19;329,08\n"
        )
        + (
            "2026-01-01;REH 3.602/2026;CELESC;000;2026-08-22;2027-08-21;"
            "Tarifa de Aplicação;A4;Verde;Industrial;Industrial;"
            "Não se aplica;Não se aplica;kW;;20,27;,00\n"
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="No valid A4/B3"):
        parse_aneel_csv(filtered_csv, cfg)

    # Duplicate DatInicioVigencia in A4 join must raise ValueError listing date & distributor
    dup_a4_csv = tmp_path / "aneel_dup_a4.csv"
    dup_a4_csv.write_text(
        ANEEL_HEADER
        + (
            "2026-01-01;REH 3.500/2025;CELESC;000;2026-08-22;2026-12-31;"
            "Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;"
            "Não se aplica;Fora ponta;MWh;;150,00;300,00\n"
        )
        + (
            "2026-01-01;REH 3.500/2025;CELESC;000;2026-08-22;2026-12-31;"
            "Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;"
            "Não se aplica;Não se aplica;kW;;18,00;,00\n"
        )
        + (
            "2026-01-01;REH 3.602/2026;CELESC;000;2026-08-22;2027-08-21;"
            "Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;"
            "Não se aplica;Fora ponta;MWh;;171,19;329,08\n"
        )
        + (
            "2026-01-01;REH 3.602/2026;CELESC;000;2026-08-22;2027-08-21;"
            "Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;"
            "Não se aplica;Não se aplica;kW;;20,27;,00\n"
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="CELESC.*2026-08-22"):
        parse_aneel_csv(dup_a4_csv, cfg)

    # Duplicate DatInicioVigencia in B3 fallback must also raise ValueError
    dup_b3_csv = tmp_path / "aneel_dup_b3.csv"
    dup_b3_csv.write_text(
        ANEEL_HEADER
        + (
            "2026-01-01;REH 3.500/2025;CELESC;000;2025-08-22;2026-08-21;"
            "Tarifa de Aplicação;B3;Convencional;Não se aplica;Não se aplica;"
            "Não se aplica;Não se aplica;MWh;;300,00;400,00\n"
        )
        + (
            "2026-01-01;REH 3.501/2025;CELESC;000;2025-08-22;2026-09-21;"
            "Tarifa de Aplicação;B3;Convencional;Não se aplica;Não se aplica;"
            "Não se aplica;Não se aplica;MWh;;310,00;410,00\n"
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="CELESC.*2025-08-22"):
        parse_aneel_csv(dup_b3_csv, cfg)


def _valid_history() -> PricesHistory:
    pts = [
        PricePoint(
            week=f"2026-W{w:02d}",
            date=f"2026-01-{w:02d}",
            price_nominal=7.2,
            price_mj=0.2,
            is_fallback=False,
            sample_size=5,
        )
        for w in range(1, 13)
    ]
    return PricesHistory(
        generated_at="2026-01-20T00:00:00-03:00",
        reference_uf="SC",
        fuels={
            "diesel_s10": FuelSeries(source_id="P01", unit_nominal="R$/L", series=pts),
            "gnv": FuelSeries(
                source_id="P01",
                unit_nominal="R$/m³",
                series=[p.model_copy() for p in pts],
            ),
        },
    )


def _make_catalog(*source_ids: str) -> SourcesCatalog:
    return SourcesCatalog(
        sources=[
            Source(
                id=sid,
                name=f"Source {sid}",
                publisher="Pub",
                description="Desc",
                badge="Primária",
                category="A",
                terms="Public",
            )
            for sid in source_ids
        ]
    )


def test_validation_gates_all_error_branches():
    """Verify every Methodology §8.2 validation gate triggers on invalid inputs."""
    cfg = PipelineConfig()
    ref = date(2026, 1, 20)
    ok_stats = AnpAggregationStats(
        files_scanned=1, total_rows=100, kept_rows=100, dropped_rows=0
    )

    # 1. Zero ingested rows
    errs, _ = validate_prices_history_gates(
        _valid_history(),
        AnpAggregationStats(files_scanned=0, total_rows=0, kept_rows=0, dropped_rows=0),
        cfg,
        reference_date=ref,
    )
    assert any("No valid ANP rows" in e for e in errs)

    # 2. Missing fuel series
    missing_gnv = _valid_history()
    del missing_gnv.fuels["gnv"]
    errs, _ = validate_prices_history_gates(
        missing_gnv, ok_stats, cfg, reference_date=ref
    )
    assert any("Missing weekly ANP series for 'gnv'" in e for e in errs)

    # 3. Insufficient weeks (< min_baseline_weeks)
    short = _valid_history()
    short.fuels["diesel_s10"].series = short.fuels["diesel_s10"].series[:4]
    errs, _ = validate_prices_history_gates(short, ok_stats, cfg, reference_date=ref)
    assert any("minimum" in e for e in errs)

    # 4. Excessive fallback ratio (baseline & overall)
    fb = _valid_history()
    for p in fb.fuels["diesel_s10"].series:
        p.is_fallback = True
    errs, _ = validate_prices_history_gates(fb, ok_stats, cfg, reference_date=ref)
    assert any("baseline fallback ratio" in e for e in errs)
    assert any("overall fallback ratio" in e for e in errs)

    # 5. Invalid latest date
    bad_date = _valid_history()
    bad_date.fuels["diesel_s10"].series[-1].date = "not-a-date"
    errs, _ = validate_prices_history_gates(bad_date, ok_stats, cfg, reference_date=ref)
    assert any("invalid latest date" in e for e in errs)

    # 6. Unknown source_id + non-positive price + low sample_size
    bad_meta = _valid_history()
    bad_meta.fuels["diesel_s10"].series[0].price_nominal = 0.0
    bad_meta.fuels["gnv"].series[0].sample_size = 0
    errs, _ = validate_prices_history_gates(
        bad_meta,
        ok_stats,
        cfg,
        sources_catalog=_make_catalog("P99"),
        reference_date=ref,
    )
    assert any("unknown source_id" in e for e in errs)
    assert any("non-positive price" in e for e in errs)
    assert any("sample_size=0" in e for e in errs)


def test_aneel_pre_lc194_vigencia_notes_and_dynamic_single_truck():
    """Pre-LC 194/2022 ANEEL vigencia formats 25% ICMS + 30.5% total tax dynamically."""
    from pipeline.defaults import compute_default_prices

    cfg = PipelineConfig()
    catalog = compute_default_prices(
        _valid_history(),
        cfg,
        aneel_data=(0.95, "REH 2.900/2021", "2021-08-22", 1.52),
    )
    notes = catalog.defaults["eletrico"].notes
    assert "30,5%: ICMS 25%" in notes
    assert "~R$ 1,52/kWh" in notes
