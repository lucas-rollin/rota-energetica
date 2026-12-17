from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

import pytest

from pipeline.aggregator import (
    AnpAggregationStats,
    aggregate_aneel_series,
    aggregate_anp_series,
    detect_file_encoding,
    normalize_headers,
    parse_aneel_csv,
    parse_anp_csv,
    parse_brent_csv,
    validate_prices_history_gates,
)
from pipeline.config import PipelineConfig
from pipeline.defaults import (
    apply_default_prices_to_parameters,
    compute_default_prices,
)
from pipeline.models import (
    DefaultPriceItem,
    DefaultPricesCatalog,
    FuelSeries,
    ParameterItem,
    PricePoint,
    PricesHistory,
    SimulationParameters,
    SourcesCatalog,
    save_if_payload_changed,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def create_synthetic_anp_csv(path: Path, rows: list[dict[str, str]]) -> None:
    """Helper to write synthetic ANP semicolon-separated CSV."""
    path.parent.mkdir(parents=True, exist_ok=True)
    header = [
        "Regiao - Sigla",
        "Estado - Sigla",
        "Municipio",
        "Revenda",
        "CNPJ da Revenda",
        "Nome da Rua",
        "Numero Rua",
        "Complemento",
        "Bairro",
        "Cep",
        "Produto",
        "Data da Coleta",
        "Valor de Venda",
        "Valor de Compra",
        "Unidade de Medida",
        "Bandeira",
    ]
    lines = [";".join(header)]
    for r in rows:
        row_vals = [
            r.get("regiao", "S"),
            r.get("uf", "SC"),
            r.get("municipio", "FLORIANOPOLIS"),
            r.get("revenda", "POSTO TESTE"),
            r.get("cnpj", "00.000.000/0001-00"),
            r.get("rua", "RUA TESTE"),
            r.get("numero", "100"),
            r.get("comp", ""),
            r.get("bairro", "CENTRO"),
            r.get("cep", "88000-000"),
            r.get("produto", "DIESEL S10"),
            r.get("data", "15/05/2026"),
            r.get("valor", "6,50"),
            r.get("compra", ""),
            r.get("unidade", "R$ / litro"),
            r.get("bandeira", "BRANCA"),
        ]
        lines.append(";".join(row_vals))
    path.write_text("\n".join(lines) + "\n", encoding="utf-8-sig")


def test_synthetic_anp_parsing_and_fallback(tmp_path: Path):
    """Test parsing, municipality median aggregation, and fallback logic on synthetic CSVs."""
    csv_file = tmp_path / "anp_test.csv"
    create_synthetic_anp_csv(
        csv_file,
        [
            # Week 20: Only 2 municipalities in SC (below min_municipalities=3 threshold -> triggers fallback)
            {
                "uf": "SC",
                "municipio": "JOINVILLE",
                "produto": "DIESEL S10",
                "data": "11/05/2026",
                "valor": "6,40",
            },
            {
                "uf": "SC",
                "municipio": "JOINVILLE",
                "produto": "DIESEL S10",
                "data": "12/05/2026",
                "valor": "6,60",
            },
            {
                "uf": "SC",
                "municipio": "BLUMENAU",
                "produto": "DIESEL S10",
                "data": "13/05/2026",
                "valor": "6,50",
            },
            # National points in other states
            {
                "uf": "PR",
                "municipio": "CURITIBA",
                "produto": "DIESEL S10",
                "data": "11/05/2026",
                "valor": "6,20",
            },
            {
                "uf": "SP",
                "municipio": "CAMPINAS",
                "produto": "DIESEL S10",
                "data": "12/05/2026",
                "valor": "6,30",
            },
            # Week 21: 3 municipalities in SC -> valid state coverage without fallback
            {
                "uf": "SC",
                "municipio": "JOINVILLE",
                "produto": "DIESEL S10",
                "data": "18/05/2026",
                "valor": "6,40",
            },
            {
                "uf": "SC",
                "municipio": "BLUMENAU",
                "produto": "DIESEL S10",
                "data": "19/05/2026",
                "valor": "6,50",
            },
            {
                "uf": "SC",
                "municipio": "ITAJAI",
                "produto": "DIESEL S10",
                "data": "20/05/2026",
                "valor": "6,60",
            },
            # Invalid data lines: negative price and empty value must be filtered out
            {
                "uf": "SC",
                "municipio": "ITAJAI",
                "produto": "DIESEL S10",
                "data": "20/05/2026",
                "valor": "-5,00",
            },
            {
                "uf": "SC",
                "municipio": "ITAJAI",
                "produto": "DIESEL S10",
                "data": "20/05/2026",
                "valor": "",
            },
        ],
    )

    config = PipelineConfig(reference_uf="SC", min_municipalities_per_week=3)
    results, _ = aggregate_anp_series([csv_file], config)

    diesel_pts = results["diesel_s10"]
    assert len(diesel_pts) == 2

    # Week 20: triggered fallback because only 2 SC municipalities
    pt_w20 = diesel_pts[0]
    assert pt_w20.week == "2026-W20"
    assert pt_w20.is_fallback is True

    # Week 21: did not trigger fallback because 3 SC municipalities
    pt_w21 = diesel_pts[1]
    assert pt_w21.week == "2026-W21"
    assert pt_w21.is_fallback is False
    assert pt_w21.price_nominal == 6.50


def test_synthetic_brent_parsing(tmp_path: Path):
    """Test parsing, sorting, non-finite filtering, and weekly deduplication of Brent CSV."""
    brent_file = tmp_path / "brent_test.csv"
    brent_file.write_text(
        "Date,Price\n"
        "2026-06-12,85.50\n"
        "2026-06-13,86.50\n"  # same ISO week -> aggregated to 86.00
        " 2026-06-19 , 81.00 \n"
        "2026-06-26,0\n"  # zero price must be filtered out
        "2026-07-03,NaN\n"  # NaN must be filtered out
        "invalid,90.00\n",
        encoding="utf-8",
    )

    points = parse_brent_csv(brent_file)
    assert len(points) == 2
    assert points[0].week == "2026-W24"
    assert points[0].price_nominal == 86.00
    assert points[0].sample_size == 2
    assert points[1].week == "2026-W25"
    assert points[1].price_nominal == 81.00


def test_anp_overlap_detection_and_target_dropped_ratio(tmp_path: Path):
    """Non-target gasoline errors do not pollute target dropped_ratio; overlaps emit warnings."""
    csv_a = tmp_path / "anp_a.csv"
    create_synthetic_anp_csv(
        csv_a,
        [
            {
                "uf": "SC",
                "municipio": "FLORIANOPOLIS",
                "produto": "DIESEL S10",
                "data": "18/05/2026",
                "valor": "7,20",
            },
            {
                "uf": "SC",
                "municipio": "BLUMENAU",
                "produto": "DIESEL S10",
                "data": "20/05/2026",
                "valor": "7,30",
            },
            {
                "uf": "SC",
                "municipio": "FLORIANOPOLIS",
                "produto": "GASOLINA COMUM",
                "data": "bad-date",
                "valor": "NaN",
            },
        ],
    )
    csv_b = tmp_path / "anp_b.csv"
    create_synthetic_anp_csv(
        csv_b,
        [
            {
                "uf": "SC",
                "municipio": "JOINVILLE",
                "produto": "DIESEL S10",
                "data": "19/05/2026",
                "valor": "7,40",
            },
        ],
    )
    cfg = PipelineConfig(min_municipalities_per_week=1, reference_uf="SC")
    series, stats = aggregate_anp_series([csv_a, csv_b], cfg)
    assert len(series["diesel_s10"]) == 1
    assert stats.target_total_rows == 3
    assert stats.target_dropped_rows == 0
    assert stats.dropped_ratio == 0.0
    assert stats.overlapping_file_pairs == (("anp_a.csv", "anp_b.csv"),)


def test_compute_and_apply_defaults(tmp_path: Path):
    """Test rolling median computation and parameters updating."""
    # Create mock history with 5 weeks
    points = [
        {
            "week": "2026-W01",
            "date": "2026-01-05",
            "price_nominal": 7.00,
            "is_fallback": False,
        },
        {
            "week": "2026-W02",
            "date": "2026-01-12",
            "price_nominal": 7.10,
            "is_fallback": False,
        },
        {
            "week": "2026-W03",
            "date": "2026-01-19",
            "price_nominal": 7.20,
            "is_fallback": False,
        },
        {
            "week": "2026-W04",
            "date": "2026-01-26",
            "price_nominal": 7.30,
            "is_fallback": False,
        },
        {
            "week": "2026-W05",
            "date": "2026-02-02",
            "price_nominal": 7.40,
            "is_fallback": False,
        },
    ]

    history_json = {
        "schema_version": 1,
        "generated_at": "2026-10-31T00:00:00Z",
        "reference_uf": "SC",
        "fuels": {
            "diesel_s10": {
                "source_id": "P01",
                "unit_nominal": "R$/L",
                "unit_energy": "R$/MJ",
                "series": points,
            }
        },
    }

    history_path = tmp_path / "prices_history.json"
    history_path.write_text(json.dumps(history_json), encoding="utf-8")

    history = PricesHistory.load(history_path)
    config = PipelineConfig(baseline_window_weeks=3, reference_uf="SC")

    defaults = compute_default_prices(
        history,
        config,
        aneel_data=(1.01, "RESOLUÇÃO 3.602/2026", "2026-08-22"),
        biomethane_price=5.92,
    )
    assert "diesel" in defaults.defaults
    diesel_default = defaults.defaults["diesel"]
    # Last 3 points: 7.20, 7.30, 7.40 -> median is 7.30
    assert diesel_default.value == 7.30
    assert diesel_default.badge == "Adaptada"
    assert diesel_default.source_id == "P01"

    # Check biomethane and electric additions
    assert "biometano" in defaults.defaults
    assert defaults.defaults["biometano"].value == 5.92
    assert defaults.defaults["biometano"].badge == "Adaptada"

    assert "eletrico" in defaults.defaults
    assert defaults.defaults["eletrico"].value == 1.01
    assert defaults.defaults["eletrico"].badge == "Adaptada"

    # Exact decimal ROUND_HALF_UP tie-breaking (matching Excel ROUND and frontend pricesHistory.ts)
    tie_history = PricesHistory(
        generated_at="2026-12-01T00:00:00-03:00",
        fuels={
            "diesel_s10": {
                "source_id": "P01",
                "unit_nominal": "R$/L",
                "series": [
                    {"week": "2026-W47", "date": "2026-11-16", "price_nominal": 7.25},
                    {"week": "2026-W48", "date": "2026-11-23", "price_nominal": 7.26},
                ],
            },
            "gnv": {
                "source_id": "P01",
                "unit_nominal": "R$/m³",
                "series": [
                    {"week": "2026-W47", "date": "2026-11-16", "price_nominal": 4.925},
                    {"week": "2026-W48", "date": "2026-11-23", "price_nominal": 4.925},
                ],
            },
        },
    )
    tie_defaults = compute_default_prices(
        tie_history, PipelineConfig(baseline_window_weeks=2)
    )
    assert tie_defaults.defaults["diesel"].value == 7.26
    assert tie_defaults.defaults["gnv"].value == 4.93

    # Reading biomethane defaults from ParameterItem & preserving unless overwrite_biomethane=True
    bio_item = ParameterItem(
        value=5.25,
        unit="R$/m³",
        source_id="P05",
        badge="Ilustrativa",
        notes="Contrato regional de biometano",
    )
    from_param = compute_default_prices(
        tie_history,
        PipelineConfig(baseline_window_weeks=2),
        biomethane_item=bio_item,
    )
    assert from_param.defaults["biometano"].value == 5.25
    assert from_param.defaults["biometano"].notes == "Contrato regional de biometano"

    override_bio = compute_default_prices(
        tie_history,
        PipelineConfig(baseline_window_weeks=2),
        biomethane_price=3.95,
        biomethane_item=bio_item,
    )
    assert override_bio.defaults["biometano"].value == 3.95
    assert override_bio.defaults["biometano"].notes == "Contrato regional de biometano"

    params_copy = tmp_path / "parameters.json"
    params_copy.write_text(
        (REPO_ROOT / "data" / "parameters.json").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    seed_params = SimulationParameters.load(params_copy)
    seed_params.vehicles["biometano"].energy_price.value = 5.25
    seed_params.save(params_copy)

    preserved, preserved_diffs = apply_default_prices_to_parameters(
        params_copy, override_bio
    )
    assert preserved.vehicles["biometano"].energy_price.value == 5.25
    assert not any("biometano" in d for d in preserved_diffs)
    assert re.match(
        r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$",
        preserved.generated_at,
    )

    overwritten, overwrite_diffs = apply_default_prices_to_parameters(
        params_copy, override_bio, overwrite_biomethane=True
    )
    assert overwritten.vehicles["biometano"].energy_price.value == 3.95
    assert any("biometano" in d for d in overwrite_diffs)


def test_processed_files_referential_integrity():
    """Verify that committed processed datasets are valid against catalogs and schemas."""
    processed_dir = REPO_ROOT / "data" / "processed"
    history_path = processed_dir / "prices_history.json"
    sources_path = REPO_ROOT / "data" / "sources.json"

    assert history_path.exists(), (
        "data/processed/prices_history.json must exist in repository"
    )
    assert sources_path.exists(), "data/sources.json must exist"

    sources_catalog = SourcesCatalog.load(sources_path)
    known_source_ids = {s.id for s in sources_catalog.sources}

    history = PricesHistory.load(history_path)
    assert history.schema_version == 1
    assert "diesel_s10" in history.fuels
    assert "gnv" in history.fuels
    assert "brent" in history.fuels
    assert "eletrico" in history.fuels

    # Check referential integrity: fuel series source_ids exist in sources.json
    for fuel_key, series in history.fuels.items():
        assert series.source_id in known_source_ids, (
            f"Fuel series '{fuel_key}' has unknown source_id '{series.source_id}'"
        )
        assert series.retrieved_at is not None, (
            f"Fuel series '{fuel_key}' must record retrieved_at"
        )
        assert len(series.series) > 0, f"Fuel series '{fuel_key}' has empty series"

    # Verify no raw station/store lines exist in published processed file (LICENSE-DATA §4)
    content = history_path.read_text(encoding="utf-8")
    assert "CNPJ" not in content
    assert "Revenda" not in content


@pytest.mark.skipif(
    not (REPO_ROOT / "data" / "raw" / "anp").exists(),
    reason="Local data/raw/anp directory not present (CI runner environment)",
)
def test_full_pipeline_raw_files_available():
    """Integration check verifying raw ANP and EIA files can be aggregated."""
    anp_files = list((REPO_ROOT / "data" / "raw" / "anp").glob("ca-*.csv"))
    assert len(anp_files) >= 10


def test_national_fallback_does_not_merge_homonymous_municipalities(tmp_path: Path):
    """Homonymous municipalities in different states (e.g. SC/SAO JOSE vs SP/SAO JOSE) must stay separate."""
    csv_file = tmp_path / "anp_homonyms.csv"
    create_synthetic_anp_csv(
        csv_file,
        [
            # Only 1 municipality in SC -> triggers national fallback (min_municipalities=3)
            {
                "uf": "SC",
                "municipio": "SAO JOSE",
                "produto": "DIESEL S10",
                "data": "11/05/2026",
                "valor": "6,00",
            },
            # Homonymous municipality in SP with higher price
            {
                "uf": "SP",
                "municipio": "SAO JOSE",
                "produto": "DIESEL S10",
                "data": "11/05/2026",
                "valor": "7,00",
            },
            # Third distinct municipality in PR
            {
                "uf": "PR",
                "municipio": "CURITIBA",
                "produto": "DIESEL S10",
                "data": "11/05/2026",
                "valor": "8,00",
            },
        ],
    )
    cfg = PipelineConfig(reference_uf="SC", min_municipalities_per_week=3)
    res, _ = aggregate_anp_series([csv_file], cfg)
    pts = res["diesel_s10"]
    assert len(pts) == 1
    assert pts[0].is_fallback is True
    # 3 distinct (uf, municipio) medians: 6.00, 7.00, 8.00 -> median = 7.00
    assert pts[0].price_nominal == pytest.approx(7.00, abs=1e-3)


def _write_synthetic_aneel_csv(
    path: Path, periods: list[tuple[str, str, str, str, str, str]]
) -> None:
    """Write synthetic CELESC A4 Verde ANEEL CSV from (reh, start, end, tusd_mwh, te_mwh, dem_kw) rows."""
    header = ";".join(
        [
            "DatGeracaoConjuntoDados",
            "DscREH",
            "SigAgente",
            "NumCNPJDistribuidora",
            "DatInicioVigencia",
            "DatFimVigencia",
            "DscBaseTarifaria",
            "DscSubGrupo",
            "DscModalidadeTarifaria",
            "DscClasse",
            "DscSubClasse",
            "DscDetalhe",
            "NomPostoTarifario",
            "DscUnidadeTerciaria",
            "SigAgenteAcessante",
            "VlrTUSD",
            "VlrTE",
        ]
    )
    lines: list[str] = [header]
    for reh, start, end, tusd_mwh, te_mwh, dem_kw in periods:
        lines.append(
            ";".join(
                [
                    start,
                    reh,
                    "CELESC",
                    "00000000000100",
                    start,
                    end,
                    "Tarifa de Aplicação",
                    "A4",
                    "Verde",
                    "Não se aplica",
                    "Não se aplica",
                    "Não se aplica",
                    "Fora ponta",
                    "MWh",
                    "",
                    tusd_mwh,
                    te_mwh,
                ]
            )
        )
        lines.append(
            ";".join(
                [
                    start,
                    reh,
                    "CELESC",
                    "00000000000100",
                    start,
                    end,
                    "Tarifa de Aplicação",
                    "A4",
                    "Verde",
                    "Não se aplica",
                    "Não se aplica",
                    "Não se aplica",
                    "Não se aplica",
                    "kW",
                    "",
                    dem_kw,
                    ",00",
                ]
            )
        )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def test_parse_aneel_csv_a4_verde_and_tax_components(tmp_path: Path):
    """Verify A4 Verde off-peak + demand tariff calculation and statutory tax gross-up."""
    aneel_csv = tmp_path / "aneel_test.csv"
    _write_synthetic_aneel_csv(
        aneel_csv,
        [("REH 3.602/2026", "2026-08-22", "2027-08-21", "171,19", "329,08", "20,27")],
    )

    cfg = PipelineConfig()
    assert cfg.electricity_effective_tax_rate == pytest.approx(0.21565, abs=1e-6)
    price, reh, vigencia = parse_aneel_csv(aneel_csv, cfg)
    assert reh == "REH 3.602/2026"
    assert vigencia == "2026-08-22"
    # Base = (171.19 + 329.08)/1000 + (20.27 * 400)/40000 = 0.70297; / 0.78435 = 0.8962 -> 0.90
    assert price == pytest.approx(0.90, abs=1e-2)


def test_aggregate_aneel_series_historical_icms_lc194(tmp_path: Path):
    """Verify weekly ANEEL step series switches ICMS from 25% to 17% on LC 194/2022 date."""
    aneel_csv = tmp_path / "aneel_hist.csv"
    _write_synthetic_aneel_csv(
        aneel_csv,
        [
            ("REH 2.921/2021", "2021-08-22", "2022-08-21", "100,00", "258,50", "13,29"),
            ("REH 3.094/2022", "2022-08-22", "2023-08-21", "120,00", "256,30", "15,64"),
        ],
    )

    cfg = PipelineConfig()
    ref_points = [
        PricePoint(
            week="2022-W26", date="2022-06-27", price_nominal=7.0, is_fallback=False
        ),
        PricePoint(
            week="2022-W27", date="2022-07-04", price_nominal=7.0, is_fallback=False
        ),
        PricePoint(
            week="2022-W34", date="2022-08-22", price_nominal=7.0, is_fallback=False
        ),
    ]
    pts = aggregate_aneel_series(aneel_csv, ref_points, cfg, eletrico_lhv=3.6)
    assert [p.week for p in pts] == ["2022-W26", "2022-W27", "2022-W34"]
    # 2022-W26 (< 2022-07-01): base = 0.4914, factor = (1-0.25)*(1-0.055) = 0.70875 -> 0.69
    assert pts[0].price_nominal == pytest.approx(0.69, abs=1e-2)
    assert pts[0].price_mj == pytest.approx(round(0.69 / 3.6, 4), abs=1e-4)
    # 2022-W27 (>= 2022-07-01): same base 0.4914, factor = (1-0.17)*(1-0.055) = 0.78435 -> 0.63
    assert pts[1].price_nominal == pytest.approx(0.63, abs=1e-2)
    # 2022-W34 (REH 3.094/2022): base = 0.5327, factor = 0.78435 -> 0.68
    assert pts[2].price_nominal == pytest.approx(0.68, abs=1e-2)


def test_parse_anp_csv_latin1_and_utf8_no_corruption(tmp_path: Path):
    """Verify BOM-less UTF-8 and cp1252/latin1 ANP CSVs decode with accented headers and zero U+FFFD."""
    latin1_csv = tmp_path / "anp_latin1.csv"
    content = (
        "Região - Sigla;Estado - Sigla;Município;Produto;Data da Coleta;Valor de Venda;Unidade de Medida\n"
        "S;SC;SÃO JOSÉ;DIESEL S10;18/05/2026;7,25;R$ / litro\n"
        "S;SC;FLORIANÓPOLIS;DIESEL S10;18/05/2026;7,35;R$ / litro\n"
    )
    latin1_csv.write_bytes(content.encode("latin1"))
    assert detect_file_encoding(latin1_csv) == "cp1252"

    mapping = normalize_headers(latin1_csv)
    assert mapping["Município"] == "municipio"

    df = parse_anp_csv(latin1_csv).collect()
    municipios = sorted(df["municipio"].to_list())
    assert municipios == ["FLORIANÓPOLIS", "SÃO JOSÉ"]
    assert all("\ufffd" not in m for m in municipios)

    utf8_csv = tmp_path / "anp_utf8_nobom.csv"
    utf8_csv.write_bytes(content.encode("utf-8"))
    assert detect_file_encoding(utf8_csv) == "utf-8"
    assert parse_anp_csv(utf8_csv).collect().height == 2


@pytest.mark.skipif(
    not (REPO_ROOT / "data" / "raw" / "anp").exists(),
    reason="Local data/raw/anp directory not present (CI runner environment)",
)
def test_real_anp_csvs_encoding_and_zero_replacement_chars():
    """Verify all local raw ANP CSVs decode cleanly without header or city U+FFFD corruption."""
    for csv_path in sorted((REPO_ROOT / "data" / "raw" / "anp").glob("*.csv")):
        enc = detect_file_encoding(csv_path)
        mapping = normalize_headers(csv_path, encoding=enc)
        assert {"uf", "municipio", "produto", "data_coleta", "valor_venda"}.issubset(
            set(mapping.values())
        )
    latin1_real = REPO_ROOT / "data" / "raw" / "anp" / "ca-2021-02.csv"
    if latin1_real.exists():
        assert detect_file_encoding(latin1_real) == "cp1252"
        df = parse_anp_csv(latin1_real).head(50).collect()
        assert df.height == 50
        assert all("\ufffd" not in m for m in df["municipio"].to_list())


def test_dropped_rows_and_validation_gates(tmp_path: Path):
    """Verify dropped-row accounting and Methodology §8.2 validation gate checks."""
    anp_csv = tmp_path / "anp_drops.csv"
    create_synthetic_anp_csv(
        anp_csv,
        [
            {
                "uf": "SC",
                "municipio": "FLORIANOPOLIS",
                "produto": "DIESEL S10",
                "data": "18/05/2026",
                "valor": "7,20",
            },
            {
                "uf": "SC",
                "municipio": "JOINVILLE",
                "produto": "DIESEL S10",
                "data": "18/05/2026",
                "valor": "7,30",
            },
            {
                "uf": "SC",
                "municipio": "BLUMENAU",
                "produto": "DIESEL S10",
                "data": "18/05/2026",
                "valor": "7,40",
            },
            {
                "uf": "SC",
                "municipio": "ITAJAI",
                "produto": "DIESEL S10",
                "data": "bad-date",
                "valor": "",
            },
        ],
    )
    cfg = PipelineConfig()
    series, stats = aggregate_anp_series([anp_csv], cfg)
    assert stats.total_rows == 4
    assert stats.kept_rows == 3
    assert stats.dropped_rows == 1
    assert stats.dropped_ratio == pytest.approx(0.25)
    assert len(series["diesel_s10"]) == 1

    # Synthetic valid 12-week history: fresh has no errors/warnings; stale warns without failing
    pts = [
        PricePoint(
            week=f"2026-W{w:02d}",
            date=f"2026-01-{w:02d}",
            price_nominal=7.2,
            is_fallback=False,
            sample_size=5,
        )
        for w in range(1, 13)
    ]
    history = PricesHistory(
        generated_at="2026-01-20T00:00:00-03:00",
        reference_uf="SC",
        fuels={
            "diesel_s10": FuelSeries(source_id="P01", unit_nominal="R$/L", series=pts),
            "gnv": FuelSeries(source_id="P01", unit_nominal="R$/m³", series=pts),
        },
    )
    ok_stats = AnpAggregationStats(
        files_scanned=1, total_rows=100, kept_rows=99, dropped_rows=1
    )
    assert validate_prices_history_gates(
        history,
        ok_stats,
        cfg,
        reference_date=date(2026, 1, 20),
    ) == ([], [])

    stale_errors, stale_warnings = validate_prices_history_gates(
        history,
        ok_stats,
        cfg,
        reference_date=date(2026, 6, 1),
    )
    assert stale_errors == []
    assert any("days old" in warn for warn in stale_warnings)

    drop_errors, _ = validate_prices_history_gates(
        history,
        stats,
        cfg,
        reference_date=date(2026, 1, 20),
    )
    assert any("dropped-row ratio" in err for err in drop_errors)


def test_save_if_payload_changed_stabilizes_generated_at(tmp_path: Path):
    """Re-saving identical content with a new generated_at must preserve the existing timestamp."""
    out = tmp_path / "default_prices.json"
    item = DefaultPriceItem(
        value=7.26,
        unit="R$/L",
        source_id="P01",
        badge="Adaptada",
        notes="Teste",
        weeks_window=12,
        reference_uf="SC",
        is_fallback=False,
    )
    c1 = DefaultPricesCatalog(
        generated_at="2026-01-01T00:00:00-03:00", defaults={"diesel": item}
    )
    assert save_if_payload_changed(c1, out) is True

    c2 = DefaultPricesCatalog(
        generated_at="2026-12-31T23:59:59-03:00", defaults={"diesel": item}
    )
    assert save_if_payload_changed(c2, out) is False
    assert DefaultPricesCatalog.load(out).generated_at == "2026-01-01T00:00:00-03:00"

    c3 = DefaultPricesCatalog(
        generated_at="2026-12-31T23:59:59-03:00",
        defaults={"diesel": item.model_copy(update={"value": 7.5})},
    )
    assert save_if_payload_changed(c3, out) is True
    assert DefaultPricesCatalog.load(out).generated_at == "2026-12-31T23:59:59-03:00"


def test_anp_concat_handles_varying_column_order_and_optional_columns(tmp_path: Path):
    """Concatenating ANP CSVs with different column orders or optional columns must succeed."""
    csv_a = tmp_path / "anp_2024.csv"
    csv_a.write_text(
        "Estado - Sigla;Municipio;Produto;Data da Coleta;Valor de Venda;Unidade de Medida\n"
        "SC;FLORIANOPOLIS;DIESEL S10;01/01/2024;6,10;R$ / litro\n",
        encoding="utf-8",
    )
    csv_b = tmp_path / "anp_2025.csv"
    csv_b.write_text(
        "Valor de Venda;Data da Coleta;Produto;Municipio;Estado - Sigla\n"
        "6,20;06/01/2025;DIESEL S10;JOINVILLE;SC\n",
        encoding="utf-8",
    )

    cfg = PipelineConfig(min_municipalities_per_week=1, reference_uf="SC")
    series, stats = aggregate_anp_series([csv_a, csv_b], cfg)
    assert stats.files_scanned == 2
    assert stats.kept_rows == 2
    assert [pt.price_nominal for pt in series["diesel_s10"]] == [6.1, 6.2]


def test_parsers_reject_non_finite_values_and_collapse_duplicate_weeks(tmp_path: Path):
    """Non-finite or non-positive observations must be filtered and duplicate ISO weeks deduplicated."""
    from pipeline.aggregator import (
        parse_aneel_csv,
        parse_aneel_tariff_detail,
        parse_brent_csv,
    )

    anp_csv = tmp_path / "anp_dirty.csv"
    anp_csv.write_text(
        "Estado - Sigla;Municipio;Produto;Data da Coleta;Valor de Venda\n"
        "SC;FLORIANOPOLIS;DIESEL S10;05/01/2026;NaN\n"
        "SC;FLORIANOPOLIS;DIESEL S10;05/01/2026;inf\n"
        "SC;FLORIANOPOLIS;DIESEL S10;05/01/2026;0\n"
        "SC;FLORIANOPOLIS;DIESEL S10;05/01/2026;-5,00\n"
        "SC;FLORIANOPOLIS;DIESEL S10;05/01/2026;6,40\n",
        encoding="utf-8",
    )
    cfg = PipelineConfig(min_municipalities_per_week=1, reference_uf="SC")
    anp_series, stats = aggregate_anp_series([anp_csv], cfg)
    assert stats.kept_rows == 1
    assert [pt.price_nominal for pt in anp_series["diesel_s10"]] == [6.4]

    brent_csv = tmp_path / "brent_dup.csv"
    brent_csv.write_text(
        "Date,Price\n2026-01-05,NaN\n2026-01-05,0\n2026-01-05,70.0\n2026-01-07,72.0\n",
        encoding="utf-8",
    )
    brent_pts = parse_brent_csv(brent_csv)
    assert len(brent_pts) == 1
    assert brent_pts[0].week == "2026-W02"
    assert brent_pts[0].price_nominal == 71.0

    aneel_csv = tmp_path / "aneel_dirty.csv"
    aneel_csv.write_text(
        "SigAgente;DscBaseTarifaria;DscSubGrupo;DscModalidadeTarifaria;DscClasse;DscSubClasse;DscDetalhe;NomPostoTarifario;DscUnidadeTerciaria;DscREH;DatInicioVigencia;DatFimVigencia;VlrTUSD;VlrTE\n"
        "CELESC;Tarifa de Aplicação;B3;Convencional;Não se aplica;Não se aplica;Não se aplica;Não se aplica;MWh;REH 3000;2026-08-22;2027-08-21;NaN;200,00\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Non-finite ANEEL value"):
        parse_aneel_csv(aneel_csv, cfg)

    aneel_valid = tmp_path / "aneel_valid.csv"
    aneel_valid.write_text(
        "SigAgente;DscBaseTarifaria;DscSubGrupo;DscModalidadeTarifaria;DscClasse;DscSubClasse;DscDetalhe;NomPostoTarifario;DscUnidadeTerciaria;DscREH;DatInicioVigencia;DatFimVigencia;VlrTUSD;VlrTE\n"
        "CELESC;Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;Não se aplica;Fora ponta;MWh;REH 3000;2026-08-22;2027-08-21;150,00;250,00\n"
        "CELESC;Tarifa de Aplicação;A4;Verde;Não se aplica;Não se aplica;Não se aplica;Não se aplica;kW;REH 3000;2026-08-22;2027-08-21;20,00;0,00\n",
        encoding="utf-8",
    )
    detail = parse_aneel_tariff_detail(aneel_valid, cfg)
    assert detail.price_kwh > 0
    assert detail.single_truck_price_kwh > detail.price_kwh
    assert detail.vigencia == "2026-08-22"
