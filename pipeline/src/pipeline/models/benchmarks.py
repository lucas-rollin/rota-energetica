"""Local air pollutants and international benchmark catalog models."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from pipeline.models.common import JsonCatalogModel, SourceId


class LegalLimitsWhtc(BaseModel):
    """Regulatory pollutant emission limits in WHTC test cycle."""

    model_config = ConfigDict(extra="forbid")

    nox_g_kwh: float = Field(
        ...,
        description="Limite regulatório de NOx em g/kWh (ciclo WHTC).",
        title="NOx Limit (g/kWh)",
    )
    pm_g_kwh: float = Field(
        ...,
        description="Limite regulatório de Material Particulado em g/kWh.",
        title="PM Limit (g/kWh)",
    )
    co_g_kwh: float = Field(
        ...,
        description="Limite regulatório de Monóxido de Carbono em g/kWh.",
        title="CO Limit (g/kWh)",
    )
    ch4_slip_g_kwh: float = Field(
        ...,
        description="Limite regulatório de metano fugitivo (slip) em g/kWh.",
        title="CH4 Slip Limit (g/kWh)",
    )


class PowertrainPollutants(BaseModel):
    """Atmospheric criteria pollutant emissions for a specific powertrain."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(
        ...,
        description="Nome descritivo da propulsão.",
        title="Label",
    )
    fossil_co2_g_km: float = Field(
        ...,
        ge=0,
        description="Emissão fóssil direta de CO2 em g/km.",
        title="Fossil CO2 (g/km)",
    )
    methane_ch4_g_km: float = Field(
        ...,
        ge=0,
        description="Emissão de metano não queimado em g/km.",
        title="Methane CH4 (g/km)",
    )
    nox_g_kwh: float = Field(
        ...,
        ge=0,
        description="Emissão ponderada de óxidos de nitrogênio em g/kWh.",
        title="NOx (g/kWh)",
    )
    nox_g_km: float = Field(
        ...,
        ge=0,
        description="Emissão estimada de NOx por quilômetro rodado.",
        title="NOx (g/km)",
    )
    pm25_g_kwh: float = Field(
        ...,
        ge=0,
        description="Emissão de Material Particulado MP2.5 em g/kWh.",
        title="PM2.5 (g/kWh)",
    )
    pm25_g_km: float = Field(
        ...,
        ge=0,
        description="Emissão estimada de MP2.5 em g/km.",
        title="PM2.5 (g/km)",
    )
    noise_db: float = Field(
        ...,
        ge=0,
        description="Nível de ruído externo padronizado em dB(A).",
        title="Noise (dB)",
    )
    urban_impact: str = Field(
        ...,
        description="Classificação do impacto ambiental e na saúde urbana.",
        title="Urban Impact",
    )
    nox_reduction_percent: float = Field(
        ...,
        description="Redução percentual de NOx em relação ao diesel Euro VI.",
        title="NOx Reduction Percent",
    )
    pm_reduction_percent: float = Field(
        ...,
        description="Redução percentual de Material Particulado vs diesel Euro VI.",
        title="PM Reduction Percent",
    )


class LocalPollutantsCatalog(JsonCatalogModel):
    """Catalog of local air pollutants and vehicle emission standards."""

    dollar_schema: str | None = Field(
        default="../../schemas/local_pollutants.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: str = Field(
        ...,
        description="Data de geração do catálogo.",
        title="Generated At",
    )
    reference_standard: str = Field(
        ...,
        description="Norma ambiental regulatória de referência.",
        title="Reference Standard",
    )
    source_id: SourceId = Field(
        ...,
        description="ID da fonte no catálogo de fontes.",
        title="Source Id",
    )
    legal_limits_whtc: LegalLimitsWhtc = Field(
        ...,
        description="Limites máximos legais do Proconve P8 / Euro VI.",
        title="Legal Limits WHTC",
    )
    powertrains: dict[str, PowertrainPollutants] = Field(
        ...,
        description="Emissões de poluentes locais por trem de força.",
        title="Powertrains",
    )


class WtwEmissionsBenchmark(BaseModel):
    """Lifecycle Well-to-Wheel emissions benchmark by powertrain."""

    model_config = ConfigDict(extra="forbid")

    diesel_baseline: float = Field(
        ...,
        description="Emissão WtW do diesel fóssil de referência (gCO2eq/t.km).",
        title="Diesel Baseline",
    )
    biomethane_vinasse: float = Field(
        ...,
        description="Emissão WtW do biometano agroindustrial (gCO2eq/t.km).",
        title="Biomethane Vinasse",
    )
    bev_grid: float = Field(
        ...,
        description="Emissão WtW de caminhão elétrico recarregado na rede local (gCO2eq/t.km).",
        title="BEV Grid",
    )


class EnergyCostBenchmark(BaseModel):
    """Levelized cost of mechanical energy at the crankshaft."""

    model_config = ConfigDict(extra="forbid")

    biomethane: float = Field(
        ...,
        description="Custo nivelado do biometano útil no virabrequim (R$/MWh-eq).",
        title="Biomethane",
    )
    offpeak_electricity: float = Field(
        ...,
        description="Custo de eletricidade fora ponta no virabrequim (R$/MWh-eq).",
        title="Off-Peak Electricity",
    )
    diesel_s10: float = Field(
        ...,
        description="Custo do diesel fóssil útil no virabrequim (R$/MWh-eq).",
        title="Diesel S10",
    )
    hpc_electricity: float | None = Field(
        default=None,
        description="Custo em eletroposto público de alta potência (R$/MWh-eq).",
        title="HPC Electricity",
    )
    commercial_electricity: float | None = Field(
        default=None,
        description="Custo comercial de eletricidade (R$/MWh-eq).",
        title="Commercial Electricity",
    )


class RegionBenchmark(BaseModel):
    """Macroeconomic and decarbonization benchmark profile for a region."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(
        ...,
        description="Nome descritivo da região/país.",
        title="Name",
    )
    code: str = Field(
        ...,
        description="Código ISO ou sigla da região.",
        title="Code",
    )
    currency: str = Field(
        ...,
        description="Moeda local.",
        title="Currency",
    )
    flag: str = Field(
        ...,
        description="Emoji da bandeira nacional.",
        title="Flag",
    )
    renewable_grid_share_percent: float = Field(
        ...,
        ge=0,
        le=100,
        description="Participação de renováveis na matriz elétrica (%).",
        title="Renewable Grid Share (%)",
    )
    grid_carbon_intensity_g_kwh: float = Field(
        ...,
        ge=0,
        description="Intensidade de emissões de carbono da rede elétrica (gCO2eq/kWh).",
        title="Grid Carbon Intensity (gCO2eq/kWh)",
    )
    diesel_price_usd_per_liter: float = Field(
        ...,
        ge=0,
        description="Preço médio de bomba do diesel (US$/L).",
        title="Diesel Price (US$/L)",
    )
    electricity_price_usd_per_kwh: float = Field(
        ...,
        ge=0,
        description="Tarifa média comercial/industrial de eletricidade (US$/kWh).",
        title="Electricity Price (US$/kWh)",
    )
    capex_subsidy_max_usd: float = Field(
        ...,
        ge=0,
        description="Valor máximo de subsídio governamental direto por caminhão (US$).",
        title="Max CAPEX Subsidy (US$)",
    )
    battery_weight_allowance_kg: float = Field(
        ...,
        ge=0,
        description="Compensação legal de peso para baterias na balança (kg).",
        title="Battery Weight Allowance (kg)",
    )
    dominant_pathway: str = Field(
        ...,
        description="Rota tecnológica prioritária na política pública do país.",
        title="Dominant Pathway",
    )
    wtw_emissions_g_co2eq_tkm: WtwEmissionsBenchmark = Field(
        ...,
        description="Emissões de ciclo de vida Well-to-Wheel (gCO2eq/t.km).",
        title="WtW Emissions (gCO2eq/t.km)",
    )
    energy_cost_levelized_mwh_eq: EnergyCostBenchmark = Field(
        ...,
        description="Custo da energia nivelada no eixo mecânico (R$/MWh-eq).",
        title="Energy Cost Levelized (R$/MWh-eq)",
    )
    regulatory_mechanism: str = Field(
        ...,
        description="Instrumentos regulatórios e mercados de carbono em vigor.",
        title="Regulatory Mechanism",
    )
    capex_subsidy_status: str = Field(
        ...,
        description="Políticas de incentivo e subsídios diretos na aquisição de veículos.",
        title="CAPEX Subsidy Status",
    )
    battery_weight_regulation: str = Field(
        ...,
        description="Legislação sobre tolerância de peso e limites da balança.",
        title="Battery Weight Regulation",
    )


class GlobalBenchmarksCatalog(JsonCatalogModel):
    """Catalog of international heavy freight transition benchmarks."""

    dollar_schema: str | None = Field(
        default="../../schemas/global_benchmarks.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: str = Field(
        ...,
        description="Data de geração do catálogo.",
        title="Generated At",
    )
    source_ids: list[SourceId] = Field(
        ...,
        description="Lista de IDs de fontes no catálogo de fontes.",
        title="Source Ids",
    )
    regions: dict[str, RegionBenchmark] = Field(
        ...,
        description="Benchmarks regionais comparativos.",
        title="Regions",
    )
