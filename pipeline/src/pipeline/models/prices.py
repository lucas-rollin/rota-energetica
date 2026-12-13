"""Historical fuel prices and default baseline price models."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from pipeline.models.common import (
    IsoDateStr,
    IsoTimestampStr,
    JsonCatalogModel,
    QualityBadge,
    SourceId,
)


class PricePoint(BaseModel):
    """Weekly aggregated price point for an energy source or commodity."""

    model_config = ConfigDict(extra="forbid")

    week: Annotated[
        str, StringConstraints(pattern=r"^[0-9]{4}-W(?:0[1-9]|[1-4][0-9]|5[0-3])$")
    ] = Field(
        ...,
        description="ISO year and week string (e.g. '2026-W24').",
        title="Week",
    )
    date: IsoDateStr = Field(
        ...,
        description="Reference calendar date (start of collection or week, AAAA-MM-DD).",
        title="Date",
    )
    price_nominal: float = Field(
        ...,
        gt=0,
        description="Nominal price in original unit (e.g. R$/L, R$/m³, US$/bbl).",
        title="Price Nominal",
    )
    price_mj: float | None = Field(
        default=None,
        gt=0,
        description="Converted energy price in R$/MJ using LHV, if applicable.",
        title="Price per MJ",
    )
    is_fallback: bool = Field(
        default=False,
        description="True if state coverage was insufficient and national fallback was used.",
        title="Is Fallback",
    )
    sample_size: int | None = Field(
        default=None,
        ge=0,
        description="Number of sampled locations or observations in the week.",
        title="Sample Size",
    )


class FuelSeries(BaseModel):
    """Time series for a specific fuel product or commodity."""

    model_config = ConfigDict(extra="forbid")

    source_id: SourceId = Field(
        ...,
        description="Source ID registered in sources.json (e.g. P01, P02).",
        title="Source Id",
    )
    retrieved_at: IsoDateStr | None = Field(
        default=None,
        description="Reference retrieval date from manifest.json (AAAA-MM-DD).",
        title="Retrieved At",
    )
    unit_nominal: str = Field(
        ...,
        description="Original nominal measurement unit (e.g. 'R$/L', 'R$/m³', 'US$/bbl').",
        title="Unit Nominal",
    )
    unit_energy: str | None = Field(
        default=None,
        description="Energy price unit, typically 'R$/MJ'.",
        title="Unit Energy",
    )
    series: list[PricePoint] = Field(
        default_factory=list,
        description="Chronological series of weekly aggregated price points.",
        title="Series",
    )


class PricesHistory(JsonCatalogModel):
    """Weekly historical prices dataset exported for frontend visualizer."""

    dollar_schema: str | None = Field(
        default="../../schemas/prices_history.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(
        default=1,
        title="Schema Version",
    )
    generated_at: IsoTimestampStr = Field(
        ...,
        description="Timestamp of dataset generation.",
        title="Generated At",
    )
    reference_uf: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")] = Field(
        default="SC",
        description="Reference federated state (UF).",
        title="Reference UF",
    )
    fuels: dict[str, FuelSeries] = Field(
        default_factory=dict,
        description="Fuel and commodity price series keyed by identifier.",
        title="Fuels",
    )


class DefaultPriceItem(BaseModel):
    """Calculated default price baseline with provenance."""

    model_config = ConfigDict(extra="forbid")

    value: float = Field(..., gt=0, title="Value")
    unit: str = Field(..., min_length=1, title="Unit")
    source_id: SourceId = Field(..., title="Source Id")
    badge: QualityBadge = Field(..., title="Badge")
    notes: str = Field(..., title="Notes")
    weeks_window: int | None = Field(default=None, ge=1, title="Weeks Window")
    reference_uf: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")] = Field(
        ..., title="Reference UF"
    )
    is_fallback: bool = Field(default=False, title="Is Fallback")


class DefaultPricesCatalog(JsonCatalogModel):
    """Calculated default baseline prices for fuels."""

    dollar_schema: str | None = Field(
        default="../../schemas/default_prices.schema.json",
        alias="$schema",
        title="$schema",
    )
    schema_version: Literal[1] = Field(default=1, title="Schema Version")
    generated_at: IsoTimestampStr = Field(..., title="Generated At")
    defaults: dict[str, DefaultPriceItem] = Field(
        default_factory=dict, title="Defaults"
    )
