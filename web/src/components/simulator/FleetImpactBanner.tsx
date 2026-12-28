import React, { useMemo } from 'react';
import { Bus, Truck } from 'lucide-react';
import { calculateFleetImpactSummary } from '../../lib/calc';
import { FUEL_THEME, getDieselLabel } from '../../lib/theme/fuels';
import { formatFleetCount } from '../../lib/theme/segments';
import type { SimulationParameters, VehicleSegmentId } from '../../lib/types/parameters';
import type { SimulationResults } from '../../lib/types/scenario';
import { formatCurrency, formatNumber } from '../../lib/utils/format';

interface FleetImpactBannerProps {
  results: SimulationResults;
  params: SimulationParameters;
  fleetSize: number;
  segment?: VehicleSegmentId;
}

export const FleetImpactBanner: React.FC<FleetImpactBannerProps> = ({
  results,
  params,
  fleetSize,
  segment = 'truck',
}) => {
  const VehicleIcon = segment === 'bus' ? Bus : Truck;
  const fleetLabel = formatFleetCount(fleetSize, segment);
  const horizonYears = Math.max(1, Math.round(params.general.horizon_years.value));
  const dieselLabel = getDieselLabel(params.general.biodiesel_blend.value);

  // Find the alternative with maximum cumulative TCO savings vs Diesel
  const { bestAlt, maxSavings, co2AbatedTon, annualOpexSavings } = useMemo(
    () => calculateFleetImpactSummary(results, fleetSize, horizonYears),
    [results, fleetSize, horizonYears]
  );

  if (!bestAlt || maxSavings <= 0) {
    return (
      <div className="bg-base-100 border-base-300/70 flex items-center gap-3 rounded-xl border px-4 py-3.5">
        <div className="bg-primary/10 text-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
          <VehicleIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base-content text-sm font-bold">
            Frota: {fleetLabel} · {horizonYears} {horizonYears === 1 ? 'ano' : 'anos'}
          </h3>
          <p className="text-base-content/70 text-xs">
            {dieselLabel} mantém o menor TCO neste cenário.
          </p>
        </div>
      </div>
    );
  }

  const fuelTheme = FUEL_THEME[bestAlt.id];
  const isCo2Increase = co2AbatedTon < 0;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border p-4 transition-colors ${fuelTheme.bannerClass}`}
    >
      <div className="flex flex-col justify-between gap-3.5 lg:flex-row lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-bold tracking-wider uppercase ${fuelTheme.badgeClass}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${fuelTheme.dotClass}`}
                aria-hidden="true"
              />
              <span>Menor TCO · {bestAlt.name}</span>
            </span>
            <span className="text-base-content/70 text-xs">
              {fleetLabel} · {horizonYears} {horizonYears === 1 ? 'ano' : 'anos'}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-black tracking-tight sm:text-3xl ${fuelTheme.textClass}`}
            >
              {formatCurrency(maxSavings, 0)}
            </span>
            <span className="text-base-content/80 text-xs font-medium sm:text-sm">
              de economia acumulada vs. {dieselLabel}
            </span>
          </div>

          <p className="text-base-content/75 mt-1 text-xs">
            {(results[bestAlt.id]?.tcoBreakdown.infrastructureCapex ?? 0) > 0 ||
            (results.diesel?.tcoBreakdown.infrastructureCapex ?? 0) > 0
              ? `Valor presente líquido · inclui CAPEX de infraestrutura na garagem (${fleetLabel}); exclui financiamento.`
              : bestAlt.id === 'eletrico'
                ? 'Valor presente líquido · atenção: Elétrico usa tarifa A4 Verde de garagem com R$ 0 de carregadores/subestação, enquanto combustíveis em bomba já embutem margem de posto (use o card abaixo para precificar a base).'
                : 'Valor presente líquido · exclui infraestrutura de garagem e financiamento.'}
          </p>
        </div>

        {/* Compact Aggregate KPI Chips */}
        <div className="flex shrink-0 flex-wrap gap-2">
          <div
            className="bg-base-100/85 border-base-300/70 rounded-lg border px-3 py-2 text-center"
            title="WtW (Well-to-Wheel / Poço à Roda): soma as emissões da produção e distribuição da energia (WtT) com as do uso no veículo (TtW)."
          >
            <span className="text-base-content/75 block cursor-help text-xs font-semibold tracking-wider uppercase underline decoration-dotted underline-offset-2">
              {isCo2Increase ? 'CO₂ adicional (WtW)' : 'CO₂ evitado (WtW)'}
            </span>
            <span
              className={`font-mono text-sm font-bold sm:text-base ${
                isCo2Increase ? 'text-warning' : 'text-base-content'
              }`}
            >
              {isCo2Increase
                ? `+${formatNumber(Math.abs(co2AbatedTon), 0)}`
                : formatNumber(co2AbatedTon, 0)}{' '}
              t
            </span>
          </div>

          <div className="bg-base-100/85 border-base-300/70 rounded-lg border px-3 py-2 text-center">
            <span className="text-base-content/75 block text-xs font-semibold tracking-wider uppercase">
              Economia OPEX/ano
            </span>
            <span className="text-base-content font-mono text-sm font-bold sm:text-base">
              {formatCurrency(annualOpexSavings, 0)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
