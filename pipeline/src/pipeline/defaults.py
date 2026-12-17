"""Calculation and updates of default fuel prices from historical observations."""

from __future__ import annotations

import statistics
from decimal import Decimal
from pathlib import Path
from typing import TYPE_CHECKING

from pipeline.config import PipelineConfig
from pipeline.models import (
    DefaultPriceItem,
    DefaultPricesCatalog,
    ParameterItem,
    PricesHistory,
    SimulationParameters,
    get_current_iso_timestamp,
    round_half_up,
)

if TYPE_CHECKING:
    from pipeline.aggregator.aneel import AneelTariffSummary

AUTOMATED_FUEL_KEYS = frozenset({"diesel", "gnv", "eletrico"})


def is_dynamic_biomethane_item(item: ParameterItem, config: PipelineConfig) -> bool:
    """Return True when biomethane uses the standard ANP-tracked adapted model."""
    return item.source_id == config.biomethane_source_id and item.badge == "Adaptada"


def compute_default_prices(
    history: PricesHistory,
    config: PipelineConfig,
    aneel_data: AneelTariffSummary
    | tuple[float, str, str]
    | tuple[float, str, str, float]
    | None = None,
    biomethane_price: float | None = None,
    biomethane_item: ParameterItem | None = None,
    single_truck_monthly_kwh: float = 120000.0 / (0.8 * 0.9) / 12.0,
) -> DefaultPricesCatalog:
    """Calculate rolling median of the last N weeks for fuels, plus ANEEL and biomethane defaults."""
    defaults: dict[str, DefaultPriceItem] = {}

    for prod_key, fuel_key in [("diesel_s10", "diesel"), ("gnv", "gnv")]:
        fuel_series = history.fuels.get(prod_key)
        if not fuel_series or not fuel_series.series:
            continue

        # Take last N weeks using exact Decimal arithmetic so .xx5 ties match ROUND_HALF_UP
        recent_points = fuel_series.series[-config.baseline_window_weeks :]
        prices = [Decimal(str(pt.price_nominal)) for pt in recent_points]

        median_val = round_half_up(statistics.median(prices), 2)
        any_fallback = any(pt.is_fallback for pt in recent_points)
        first_week = recent_points[0].week
        last_week = recent_points[-1].week

        notes = (
            f"Mediana das últimas {len(recent_points)} semanas da pesquisa ANP "
            f"({first_week} a {last_week}) para {config.reference_uf}"
        )
        if any_fallback:
            notes += " (com fallback nacional em semanas de baixa amostragem)"

        defaults[fuel_key] = DefaultPriceItem(
            value=median_val,
            unit=fuel_series.unit_nominal,
            source_id=config.anp_source_id,
            badge="Adaptada",
            notes=notes,
            weeks_window=len(recent_points),
            reference_uf=config.reference_uf,
            is_fallback=any_fallback,
        )

    # Biomethane: adapted SC reference anchored dynamically to ANP GNV SC (P01) +
    # Campos Novos-SC molecule premium grossed up by SC taxes (P05 / P09)
    default_bio_notes = (
        "Referência adaptada SC: GNV ANP SC (P01) + prêmio da molécula Campos Novos-SC "
        "(H2A/Copercampos/SCGÁS R$ 3,00/m³ vs. PV+PR SCGÁS R$ 2,2084/m³ na Res. ARESC 410/2026 P09) "
        "com tributos por dentro em SC (ICMS 12% + PIS/COFINS 9,25% sem ICMS na base; sem série oficial em bomba)"
    )
    gnv_default = defaults.get("gnv")
    if biomethane_price is not None:
        bio_value = round_half_up(biomethane_price, 2)
        bio_source_id = (
            biomethane_item.source_id
            if biomethane_item is not None
            else config.biomethane_source_id
        )
        bio_badge = biomethane_item.badge if biomethane_item is not None else "Adaptada"
        bio_notes = (
            (biomethane_item.notes or default_bio_notes)
            if biomethane_item is not None
            else default_bio_notes
        )
    elif gnv_default is not None and (
        biomethane_item is None or is_dynamic_biomethane_item(biomethane_item, config)
    ):
        bio_value = round_half_up(
            Decimal(str(gnv_default.value))
            + Decimal(str(config.biomethane_pump_premium_brl_m3)),
            2,
        )
        bio_source_id = config.biomethane_source_id
        bio_badge = biomethane_item.badge if biomethane_item is not None else "Adaptada"
        bio_notes = (
            (biomethane_item.notes or default_bio_notes)
            if biomethane_item is not None
            else default_bio_notes
        )
    elif biomethane_item is not None:
        bio_value = biomethane_item.value
        bio_source_id = biomethane_item.source_id
        bio_badge = biomethane_item.badge
        bio_notes = biomethane_item.notes or default_bio_notes
    else:
        bio_value = 5.92
        bio_source_id = config.biomethane_source_id
        bio_badge = "Adaptada"
        bio_notes = default_bio_notes

    defaults["biometano"] = DefaultPriceItem(
        value=bio_value,
        unit="R$/m³",
        source_id=bio_source_id,
        badge=bio_badge,
        notes=bio_notes,
        weeks_window=None,
        reference_uf=config.reference_uf,
        is_fallback=False,
    )

    # Electricity: ANEEL A4 Verde medium-voltage depot tariff + statutory taxes
    if aneel_data is not None:
        if isinstance(aneel_data, tuple):
            if len(aneel_data) == 4:
                price_kwh, reh, vigencia, single_truck_price_kwh = aneel_data
            else:
                price_kwh, reh, vigencia = aneel_data
                single_truck_price_kwh = None
        else:
            price_kwh = aneel_data.price_kwh
            reh = aneel_data.reh
            vigencia = aneel_data.vigencia
            single_truck_price_kwh = aneel_data.single_truck_price_kwh

        icms_rate = (
            config.electricity_icms_rate_pre_lc194
            if vigencia < config.electricity_lc194_effective_date
            else config.electricity_icms_rate
        )
        total_tax_rate = config.electricity_effective_tax_rate_on(vigencia)
        tax_pct_str = f"{total_tax_rate * 100:.1f}".replace(".", ",")
        icms_pct_str = f"{icms_rate * 100:.0f}"
        pis_pct_str = (
            f"{config.electricity_pis_cofins_effective_rate * 100:.1f}".replace(
                ".", ","
            )
        )
        single_truck_note = ""
        if single_truck_price_kwh is not None:
            single_mwh_str = f"{single_truck_monthly_kwh / 1000.0:.1f}".replace(
                ".", ","
            )
            single_price_str = f"{single_truck_price_kwh:.2f}".replace(".", ",")
            single_truck_note = (
                f"; para 1 caminhão dedicado ~{single_mwh_str} MWh-mês a tarifa efetiva "
                f"sobe para ~R$ {single_price_str}/kWh"
            )
        defaults["eletrico"] = DefaultPriceItem(
            value=price_kwh,
            unit="R$/kWh",
            source_id=config.aneel_source_id,
            badge="Adaptada",
            notes=(
                f"Tarifa homologada ANEEL {config.aneel_depot_subgroup} {config.aneel_depot_modality} "
                f"(Fora Ponta + demanda {config.depot_charger_kw:.0f} kW amortizada em "
                f"{config.depot_monthly_kwh_reference / 1000:.0f} MWh-mês, ~3 caminhões por carregador"
                f"{single_truck_note}) "
                f"para base própria ({config.aneel_distributor}, {reh}, vigência {vigencia}) "
                f"com tributos por dentro ({tax_pct_str}%: ICMS {icms_pct_str}% + PIS/COFINS efetivo {pis_pct_str}% sem ICMS na base; sem bandeiras)"
            ),
            weeks_window=None,
            reference_uf=config.reference_uf,
            is_fallback=False,
        )

    return DefaultPricesCatalog(
        generated_at=get_current_iso_timestamp(),
        defaults=defaults,
    )


def apply_default_prices_to_parameters(
    parameters_path: Path,
    defaults_catalog: DefaultPricesCatalog,
    *,
    overwrite_biomethane: bool = False,
    config: PipelineConfig | None = None,
) -> tuple[SimulationParameters, list[str]]:
    """Update data/parameters.json with calculated default prices and return diff summary."""
    from pipeline.config import DEFAULT_CONFIG

    cfg = config or DEFAULT_CONFIG
    params = SimulationParameters.load(parameters_path)
    diffs: list[str] = []

    for fuel_key, default_item in defaults_catalog.defaults.items():
        if fuel_key in params.vehicles:
            old_item = params.vehicles[fuel_key].energy_price
            if fuel_key not in AUTOMATED_FUEL_KEYS and not overwrite_biomethane:
                if not (
                    fuel_key == "biometano"
                    and is_dynamic_biomethane_item(old_item, cfg)
                    and default_item.source_id == cfg.biomethane_source_id
                    and default_item.badge == "Adaptada"
                ):
                    continue
            old_val = old_item.value
            old_source = old_item.source_id
            old_badge = old_item.badge
            old_notes = old_item.notes

            changed = (
                old_val != default_item.value
                or old_source != default_item.source_id
                or old_badge != default_item.badge
                or old_notes != default_item.notes
            )

            # Update fields
            old_item.value = default_item.value
            old_item.source_id = default_item.source_id
            old_item.badge = default_item.badge
            old_item.notes = default_item.notes

            if changed:
                diffs.append(
                    f"Updated '{fuel_key}' energy_price: "
                    f"value {old_val} -> {default_item.value} {default_item.unit}, "
                    f"source {old_source} -> {default_item.source_id}, "
                    f"badge '{old_badge}' -> '{default_item.badge}'"
                )

    params.generated_at = get_current_iso_timestamp()
    return params, diffs
