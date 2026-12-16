"""Simulation parameters schema models."""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from pipeline.config import BEN_BIODIESEL_LHV_MJ_PER_L, BEN_DIESEL_FOSSIL_LHV_MJ_PER_L
from pipeline.models.common import (
    IsoTimestampStr,
    JsonCatalogModel,
    QualityBadge,
    SourceId,
)


class ParameterItem(BaseModel):
    """A numerical simulation parameter paired with provenance and quality badge."""

    model_config = ConfigDict(extra="forbid")

    value: float = Field(
        ...,
        description="Valor numérico do parâmetro.",
        title="Value",
    )
    unit: str = Field(
        ...,
        min_length=1,
        description="Unidade de medida (ex: R$/L, km/L, gCO2eq/MJ, fração).",
        title="Unit",
    )
    source_id: SourceId = Field(
        ...,
        description="ID da fonte em docs/fontes.md ou data/sources.json (ex: P01, E01, V01).",
        title="Source Id",
    )
    badge: QualityBadge = Field(
        ...,
        description="Selo de qualidade do dado: 'Primária', 'Adaptada' ou 'Ilustrativa'.",
        title="Badge",
    )
    notes: str | None = Field(
        default=None,
        description="Nota explicativa ou justificativa da premissa adotada.",
        title="Notes",
    )
    min: float | None = Field(
        default=None,
        description="Limite inferior recomendado para slider/entrada.",
        title="Min",
    )
    max: float | None = Field(
        default=None,
        description="Limite superior recomendado para slider/entrada.",
        title="Max",
    )
    step: float | None = Field(
        default=None,
        description="Incremento sugerido para o slider/controle numérico.",
        title="Step",
    )

    @model_validator(mode="after")
    def _validate_bounds_and_step(self) -> ParameterItem:
        if not math.isfinite(self.value):
            raise ValueError(f"Parameter value must be finite (got {self.value}).")
        if self.min is not None and not math.isfinite(self.min):
            raise ValueError(f"Parameter min must be finite (got {self.min}).")
        if self.max is not None and not math.isfinite(self.max):
            raise ValueError(f"Parameter max must be finite (got {self.max}).")
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError(
                f"Parameter min ({self.min}) cannot exceed max ({self.max})."
            )
        if self.min is not None and self.value < self.min:
            raise ValueError(
                f"Parameter value ({self.value}) is below min ({self.min})."
            )
        if self.max is not None and self.value > self.max:
            raise ValueError(
                f"Parameter value ({self.value}) exceeds max ({self.max})."
            )
        if self.step is not None and (not math.isfinite(self.step) or self.step <= 0):
            raise ValueError(f"Parameter step must be positive (got {self.step}).")
        return self


class GeneralParameters(BaseModel):
    """Operational and macroeconomic baseline parameters."""

    model_config = ConfigDict(extra="forbid")

    annual_distance_km: ParameterItem = Field(
        ...,
        description="Quilometragem média percorrida por ano (km/ano).",
        title="Annual Distance (km)",
    )
    horizon_years: ParameterItem = Field(
        ...,
        description="Horizonte de tempo para cálculo do TCO (anos).",
        title="Horizon (years)",
    )
    discount_rate: ParameterItem = Field(
        ...,
        description="Taxa de desconto anual para valor presente do TCO (fração decimal).",
        title="Discount Rate",
    )
    biodiesel_blend: ParameterItem = Field(
        ...,
        description="Teor de biodiesel no diesel B (fração decimal).",
        title="Biodiesel Blend",
    )
    diesel_fossil_carbon_intensity: ParameterItem = Field(
        ...,
        description="Intensidade de carbono do diesel fóssil poço à roda (gCO2eq/MJ).",
        title="Diesel Fossil Carbon Intensity",
    )
    biodiesel_carbon_intensity: ParameterItem = Field(
        ...,
        description="Intensidade de carbono do biodiesel poço à roda (gCO2eq/MJ).",
        title="Biodiesel Carbon Intensity",
    )
    arla_price: ParameterItem = Field(
        ...,
        description="Preço de referência do ARLA 32 (R$/L).",
        title="ARLA 32 Price",
    )
    cbio_price: ParameterItem | None = Field(
        default=None,
        description="Preço de referência do crédito de descarbonização CBIO na B3 (R$/CBIO).",
        title="CBIO Price",
    )


class VehicleParameters(BaseModel):
    """Technical and economic specifications for an energy powertrain."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(
        ...,
        description="Nome de exibição da alternativa energética.",
        title="Label",
    )
    energy_price: ParameterItem = Field(
        ...,
        description="Preço de referência da energia (R$/L, R$/m³ ou R$/kWh).",
        title="Energy Price",
    )
    consumption: ParameterItem | None = Field(
        default=None,
        description="Eficiência de consumo de combustível ou eletricidade (km/L, km/m³ ou km/kWh). Derivado para biometano.",
        title="Consumption",
    )
    energy_density: ParameterItem | None = Field(
        default=None,
        description="Conteúdo energético (MJ por unidade de combustível/energia). Derivado para diesel.",
        title="Energy Density",
    )
    carbon_intensity: ParameterItem | None = Field(
        default=None,
        description="Intensidade de carbono do ciclo poço à roda (gCO2eq/MJ). Derivado para diesel.",
        title="Carbon Intensity",
    )
    vehicle_purchase_price: ParameterItem = Field(
        ...,
        description="Preço total estimado de aquisição do cavalo mecânico (R$).",
        title="Vehicle Purchase Price",
    )
    maintenance_cost_per_km: ParameterItem = Field(
        ...,
        description="Custo operacional de manutenção e desgaste de pneus (R$/km).",
        title="Maintenance Cost Per Km",
    )
    residual_value_ratio: ParameterItem = Field(
        ...,
        description="Fração do preço de aquisição retida ao final do horizonte financeiro (fração decimal de V0).",
        title="Residual Value Ratio",
    )
    charging_efficiency: ParameterItem | None = Field(
        default=None,
        description="Eficiência de recarga da bateria (fração decimal de energia armazenada / energia da rede).",
        title="Charging Efficiency",
    )
    arla_consumption_ratio: ParameterItem | None = Field(
        default=None,
        description="Consumo de ARLA 32 por litro de diesel consumido (L/L).",
        title="ARLA Consumption Ratio",
    )
    payload_penalty_kg: ParameterItem | None = Field(
        default=None,
        description="Impacto da tara do trem de força na capacidade de carga líquida útil (kg em relação ao diesel).",
        title="Payload Penalty (kg)",
    )
    infrastructure_capex_base: ParameterItem | None = Field(
        default=None,
        description="CAPEX opcional de infraestrutura dedicada na base/garagem (compressor, carregador ou subestação) em R$, diluído pelo tamanho da frota N.",
        title="Infrastructure CAPEX Base (BRL)",
    )


class SimulationParameters(JsonCatalogModel):
    """Full schema for default simulation parameters."""

    dollar_schema: str | None = Field(
        default="../schemas/parameters.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: IsoTimestampStr = Field(
        ...,
        description="Data de geração ou última revisão dos parâmetros (timestamp ISO-8601, ex.: AAAA-MM-DDTHH:MM:SS-03:00).",
        title="Generated At",
    )
    general: GeneralParameters = Field(
        ...,
        title="General Parameters",
    )
    vehicles: dict[str, VehicleParameters] = Field(
        ...,
        title="Vehicles",
    )

    @model_validator(mode="after")
    def _validate_input_vs_derived_fields(self) -> SimulationParameters:
        """Enforce canonical powertrain keys and strict input-XOR-derived field separation."""
        expected_keys = {"diesel", "gnv", "biometano", "eletrico"}
        actual_keys = set(self.vehicles.keys())
        if actual_keys != expected_keys:
            raise ValueError(
                "SimulationParameters.vehicles must contain exact canonical keys "
                f"{sorted(expected_keys)} (got {sorted(actual_keys)})."
            )

        for alt_id, vehicle in self.vehicles.items():
            if alt_id == "diesel":
                if vehicle.energy_density is not None:
                    raise ValueError(
                        "vehicles.diesel.energy_density is derived from general.biodiesel_blend and must not be stored as an input."
                    )
                if vehicle.carbon_intensity is not None:
                    raise ValueError(
                        "vehicles.diesel.carbon_intensity is derived from general.biodiesel_blend and must not be stored as an input."
                    )
                if vehicle.consumption is None:
                    raise ValueError("vehicles.diesel.consumption is required.")
            elif alt_id == "biometano":
                if vehicle.consumption is not None:
                    raise ValueError(
                        "vehicles.biometano.consumption is derived from vehicles.gnv.consumption and must not be stored as an input."
                    )
                if vehicle.energy_density is None or vehicle.carbon_intensity is None:
                    raise ValueError(
                        "vehicles.biometano requires energy_density and carbon_intensity inputs."
                    )
            else:
                if (
                    vehicle.consumption is None
                    or vehicle.energy_density is None
                    or vehicle.carbon_intensity is None
                ):
                    raise ValueError(
                        f"vehicles.{alt_id} requires consumption, energy_density, and carbon_intensity inputs."
                    )
        return self


def compute_diesel_blended_lhv(params: SimulationParameters) -> float:
    """Compute volumetric blended LHV (MJ/L) for Diesel B from general.biodiesel_blend."""
    b = params.general.biodiesel_blend.value
    return (1.0 - b) * BEN_DIESEL_FOSSIL_LHV_MJ_PER_L + b * BEN_BIODIESEL_LHV_MJ_PER_L


def compute_biomethane_consumption(params: SimulationParameters) -> float:
    """Derive volumetric biomethane consumption (km/m³) preserving GNV MJ/km demand."""
    gnv = params.vehicles["gnv"]
    bio = params.vehicles["biometano"]
    if (
        gnv.consumption is None
        or gnv.energy_density is None
        or bio.energy_density is None
    ):
        raise ValueError(
            "gnv.consumption, gnv.energy_density, and biometano.energy_density are required."
        )
    return gnv.consumption.value * (bio.energy_density.value / gnv.energy_density.value)
