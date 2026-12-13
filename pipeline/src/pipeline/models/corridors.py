"""Freight corridors and highway refueling/charging station models."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from pipeline.models.common import (
    IsoTimestampStr,
    JsonCatalogModel,
    QualityBadge,
    SourceId,
)

StationTechnology = Literal["biomethane_cng", "electric_hpc"]
StationStatus = Literal["Operacional", "Em Expansão", "Planejado"]


class RefuelingPoints(BaseModel):
    """Heavy-duty fueling and charging infrastructure along a route."""

    model_config = ConfigDict(extra="forbid")

    diesel: str = Field(
        ...,
        description="Descrição e disponibilidade de postos a diesel.",
        title="Diesel",
    )
    biomethane_cng: str = Field(
        ...,
        description="Disponibilidade de postos de biometano e GNV/GNC.",
        title="Biomethane / CNG",
    )
    electric_hpc: str = Field(
        ...,
        description="Disponibilidade de postos de recarga rápida >150kW.",
        title="Electric HPC",
    )


class PowertrainEvaluation(BaseModel):
    """Operational and environmental evaluation for a specific powertrain on a route."""

    model_config = ConfigDict(extra="forbid")

    feasibility_label: str = Field(
        ...,
        description="Rótulo qualitativo da viabilidade.",
        title="Feasibility Label",
    )
    stops_description: str = Field(
        ...,
        description="Descrição das paradas necessárias para abastecimento/recarga.",
        title="Stops Description",
    )
    refuel_time_minutes: int = Field(
        ...,
        ge=0,
        description="Tempo total estimado de recarga/reabastecimento em minutos.",
        title="Refuel Time (minutes)",
    )
    payload_penalty_kg: float = Field(
        ...,
        description="Impacto na capacidade líquida de carga útil em kg.",
        title="Payload Penalty (kg)",
    )
    emission_reduction_percent: float = Field(
        ...,
        ge=-100,
        le=100,
        description="Redução percentual de emissões de GEE vs diesel.",
        title="Emission Reduction Percent",
    )


class FreightCorridor(BaseModel):
    """Strategic heavy freight transportation corridor."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(
        ...,
        description="Identificador unívoco do corredor rodoviário.",
        title="Id",
    )
    name: str = Field(
        ...,
        description="Nome do corredor e rodovias principais.",
        title="Name",
    )
    origin: str = Field(
        ...,
        description="Polo de origem da carga.",
        title="Origin",
    )
    destination: str = Field(
        ...,
        description="Destino final da carga.",
        title="Destination",
    )
    distance_km: float = Field(
        ...,
        gt=0,
        description="Extensão total do trecho em quilômetros.",
        title="Distance (km)",
    )
    cargo_profile: str = Field(
        ...,
        description="Perfil predominante de carga e segmento.",
        title="Cargo Profile",
    )
    typical_pbtc: str = Field(
        ...,
        description="Configuração veicular típica e PBTC.",
        title="Typical PBTC",
    )
    highways: list[str] | None = Field(
        default=None,
        description="Principais rodovias que compõem o corredor.",
        title="Highways",
    )
    route_waypoints: list[tuple[float, float]] | None = Field(
        default=None,
        description="Sequência ordenada de coordenadas [longitude, latitude] representando o traçado esquemático do corredor.",
        title="Route Waypoints",
    )
    refueling_points: RefuelingPoints = Field(
        ...,
        description="Infraestrutura de abastecimento ao longo da rota.",
        title="Refueling Points",
    )
    powertrain_evaluations: dict[str, PowertrainEvaluation] = Field(
        ...,
        description="Avaliação por tipo de trem de força.",
        title="Powertrain Evaluations",
    )
    source_ids: list[SourceId] = Field(
        ...,
        description="Lista de IDs de fontes associadas no catálogo de fontes.",
        title="Source Ids",
    )


class CorridorsCatalog(JsonCatalogModel):
    """Catalog of strategic Brazilian freight corridors."""

    dollar_schema: str | None = Field(
        default="../../schemas/corridors.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: IsoTimestampStr = Field(
        ...,
        description="Data de geração do catálogo.",
        title="Generated At",
    )
    corridors: list[FreightCorridor] = Field(
        ...,
        description="Lista de corredores mapeados.",
        title="Corridors",
    )


class FuelStation(BaseModel):
    """Georeferenced highway refueling or heavy-duty charging hub."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(
        ...,
        min_length=1,
        description="Identificador único do ponto ou hub rodoviário.",
        title="Id",
    )
    name: str = Field(
        ...,
        min_length=1,
        description="Nome operacional do hub/entroncamento rodoviário (sem PII/CNPJ).",
        title="Name",
    )
    technology: StationTechnology = Field(
        ...,
        description="Tecnologia energética do ponto: 'biomethane_cng' ou 'electric_hpc'.",
        title="Technology",
    )
    corridor_ids: list[str] = Field(
        default_factory=list,
        description="Lista de IDs dos corredores logísticos atendidos (vazia para polos regionais fora de eixo mapeado).",
        title="Corridor Ids",
    )
    highway: str = Field(
        ...,
        min_length=1,
        description="Rodovia principal de localização (ex.: BR-163, SP-330, BR-116).",
        title="Highway",
    )
    km_marker: float | None = Field(
        default=None,
        ge=0,
        description="Quilômetro aproximado na rodovia de referência.",
        title="KM Marker",
    )
    city: str = Field(
        ...,
        min_length=1,
        description="Município de referência.",
        title="City",
    )
    state: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")] = Field(
        ...,
        description="Sigla da Unidade Federativa (UF).",
        title="State",
    )
    latitude: float = Field(
        ...,
        ge=-34.0,
        le=6.0,
        description="Latitude geográfica (graus decimais).",
        title="Latitude",
    )
    longitude: float = Field(
        ...,
        ge=-75.0,
        le=-32.0,
        description="Longitude geográfica (graus decimais).",
        title="Longitude",
    )
    capacity_spec: str = Field(
        ...,
        min_length=1,
        description="Especificação de vazão ou potência instalada (ex.: 'GNC Alta Vazão' ou 'HPC 300 kW CCS2').",
        title="Capacity Spec",
    )
    power_kw: float | None = Field(
        default=None,
        gt=0,
        description="Potência elétrica nominal em kW (para eletropostos HPC >150 kW).",
        title="Power (kW)",
    )
    high_flow_truck_ready: bool = Field(
        default=False,
        description="Indica se o ponto dispõe de acesso/bico/vaga compatível com caminhões pesados.",
        title="High Flow Truck Ready",
    )
    operator_network: str | None = Field(
        default=None,
        description="Rede, concessionária ou distribuidora de referência.",
        title="Operator Network",
    )
    status: StationStatus = Field(
        default="Operacional",
        description="Status operacional do ponto.",
        title="Status",
    )
    badge: QualityBadge = Field(
        ...,
        description="Selo de qualidade do registro ('Primária', 'Adaptada' ou 'Ilustrativa').",
        title="Badge",
    )
    source_id: SourceId = Field(
        ...,
        description="ID da fonte no catálogo data/sources.json.",
        title="Source Id",
    )

    @model_validator(mode="after")
    def _validate_electric_hpc_power(self) -> FuelStation:
        if self.technology == "electric_hpc" and (
            self.power_kw is None or self.power_kw <= 150
        ):
            raise ValueError(
                "FuelStation with technology 'electric_hpc' requires power_kw > 150 kW."
            )
        return self


class CorridorFuelStationsCatalog(JsonCatalogModel):
    """Catalog of georeferenced highway refueling and HPC charging hubs."""

    dollar_schema: str | None = Field(
        default="../../schemas/corridor_fuel_stations.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: IsoTimestampStr = Field(
        ...,
        description="Data de geração do catálogo.",
        title="Generated At",
    )
    stations: list[FuelStation] = Field(
        ...,
        description="Relação de postos/hubs rodoviários georreferenciados.",
        title="Stations",
    )
