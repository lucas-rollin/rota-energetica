import React from 'react';
import { Fuel, Leaf, Zap, Flame } from 'lucide-react';
import type { DepotPowerEstimate } from '../../lib/calc/depotPower';
import type { AlternativeId } from '../../lib/types/parameters';
import type { MetricComparison, SimulationResults } from '../../lib/types/scenario';
import { FUEL_ORDER, FUEL_THEME } from '../../lib/theme/fuels';
import { formatCurrency, formatNumber, formatPercent } from '../../lib/utils/format';

interface ResultCardsProps {
  results: SimulationResults;
  dieselLabel?: string;
  residualBand?: Record<AlternativeId, { lowTco: number; highTco: number }>;
  depotPower?: DepotPowerEstimate;
}

interface DeltaBadgeProps {
  delta?: MetricComparison;
  lowerIsBetter?: boolean;
}

const DeltaBadge: React.FC<DeltaBadgeProps> = ({ delta, lowerIsBetter = true }) => {
  if (!delta) {
    return (
      <span className="text-base-content/75 bg-base-200 rounded px-1.5 py-0.5 text-xs font-medium">
        Ref.
      </span>
    );
  }

  const diffDecimals = Math.abs(delta.diff) < 0.01 ? 3 : 2;
  const formattedDiff =
    Math.abs(delta.diff) < 1e-6
      ? '0,00'
      : `${delta.diff > 0 ? '+' : ''}${formatNumber(delta.diff, diffDecimals)}`;

  if (Math.abs(delta.pct) < 0.05) {
    const pctText =
      Math.abs(delta.pct) < 1e-6
        ? '0%'
        : `${delta.pct > 0 ? '+' : ''}${formatNumber(delta.pct, 2)}%`;
    return (
      <span
        className="text-base-content/75 bg-base-200/80 border-base-300/70 rounded border px-1.5 py-0.5 font-mono text-xs font-semibold"
        title={`Praticamente empatado com o Diesel: ${formattedDiff} R$/km (${pctText})`}
      >
        ≈ 0%
      </span>
    );
  }

  const isGood = lowerIsBetter ? delta.diff < 0 : delta.diff > 0;
  const colorClass = isGood
    ? 'text-success bg-success/10 border border-success/25'
    : 'text-error bg-error/10 border border-error/25';

  return (
    <span
      className={`rounded px-1.5 py-0.5 font-mono text-xs font-bold ${colorClass}`}
      title={`Diferença absoluta: ${formattedDiff} R$/km`}
    >
      {formatPercent(delta.pct, 1)}
    </span>
  );
};

function formatCompactBrlMagnitude(value: number): string {
  if (!Number.isFinite(value)) return '-';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}${formatNumber(abs / 1_000_000, 2)}M`;
  if (abs >= 1_000) return `${sign}${formatNumber(abs / 1_000, 0)}k`;
  return `${sign}${formatNumber(abs, 0)}`;
}

function formatCompactBrlRange(minValue: number, maxValue: number): string {
  return `R$ ${formatCompactBrlMagnitude(minValue)} – ${formatCompactBrlMagnitude(maxValue)}`;
}

const POWERTRAIN_ICONS: Record<AlternativeId, React.ReactNode> = {
  diesel: (
    <Fuel className={`h-4 w-4 ${FUEL_THEME.diesel.iconClass}`} aria-hidden="true" />
  ),
  gnv: <Flame className={`h-4 w-4 ${FUEL_THEME.gnv.iconClass}`} aria-hidden="true" />,
  biometano: (
    <Leaf className={`h-4 w-4 ${FUEL_THEME.biometano.iconClass}`} aria-hidden="true" />
  ),
  eletrico: (
    <Zap className={`h-4 w-4 ${FUEL_THEME.eletrico.iconClass}`} aria-hidden="true" />
  ),
};

export const ResultCards: React.FC<ResultCardsProps> = ({
  results,
  dieselLabel,
  residualBand,
  depotPower,
}) => {
  const minTco = Math.min(
    ...FUEL_ORDER.map((id) => results[id]?.tco ?? Number.POSITIVE_INFINITY)
  );

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {FUEL_ORDER.map((alt) => {
        const res = results[alt];
        if (!res) return null;

        const isDiesel = alt === 'diesel';
        const fuelTheme = FUEL_THEME[alt];
        const infraCapexPerVehicle = res.tcoBreakdown.infrastructureCapex;
        const isLowestTco = Math.abs(res.tco - minTco) < 1e-2;

        return (
          <div
            key={alt}
            className={`card bg-base-100 border-base-300/70 rounded-xl border transition-colors ${fuelTheme.borderAccent}`}
          >
            <div className="card-body flex flex-col justify-between gap-2.5 p-3.5">
              <div>
                {/* Header: Icon + Label + Menor TCO badge */}
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {POWERTRAIN_ICONS[alt]}
                    <h3 className="text-base-content truncate text-sm font-bold">
                      {isDiesel && dieselLabel ? dieselLabel : res.label}
                    </h3>
                  </div>
                  {isLowestTco && (
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-xs whitespace-nowrap ${fuelTheme.pillClass}`}
                    >
                      Menor TCO
                    </span>
                  )}
                </div>

                {/* Primary Metric: Operational Cost / km */}
                <div className="bg-base-200/55 mb-2.5 flex items-baseline justify-between rounded-lg px-2.5 py-2">
                  <div className="flex items-baseline gap-1">
                    <span className="text-base-content font-mono text-xl font-black">
                      {formatCurrency(res.operationalCostPerKm, 2)}
                    </span>
                    <span className="text-base-content/75 text-xs">/km</span>
                  </div>
                  <DeltaBadge delta={res.deltas?.operationalCostPerKm} />
                </div>

                {/* Secondary Metrics */}
                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-base-content/75 text-xs">TCO Total</span>
                    <span className="text-base-content font-mono font-bold">
                      {formatCurrency(res.tco, 0)}
                    </span>
                  </div>

                  {residualBand?.[alt] && (
                    <div
                      className="flex items-center justify-between gap-2 text-xs"
                      title={`Residual otimista (+15 p.p.): ${formatCurrency(residualBand[alt].highTco, 0)} · Conservador (−15 p.p.): ${formatCurrency(residualBand[alt].lowTco, 0)}`}
                    >
                      <span className="text-base-content/75 shrink-0 whitespace-nowrap">
                        Faixa residual
                      </span>
                      <span className="text-base-content/80 font-mono whitespace-nowrap">
                        {formatCompactBrlRange(
                          residualBand[alt].highTco,
                          residualBand[alt].lowTco
                        )}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-base-content/75">
                      Emissões{' '}
                      <abbr
                        title="Well-to-Wheel (Poço à Roda): soma emissões da produção e distribuição da energia (WtT) e do uso no veículo (TtW)"
                        className="cursor-help underline decoration-dotted underline-offset-2"
                      >
                        WtW
                      </abbr>
                    </span>
                    <span className="text-base-content/85 font-mono whitespace-nowrap">
                      {formatNumber(res.annualEmissionsTon, 0)} tCO₂e/ano
                    </span>
                  </div>

                  {infraCapexPerVehicle > 0 && (
                    <div
                      className="flex items-center justify-between text-xs"
                      title={
                        res.tcoBreakdown.infrastructureCapexUnit > 0 &&
                        res.tcoBreakdown.infrastructureCapexFixedPerVehicle > 0
                          ? `Infraestrutura por veículo: ${formatCurrency(res.tcoBreakdown.infrastructureCapexUnit, 0)} + fixa diluída na frota: ${formatCurrency(res.tcoBreakdown.infrastructureCapexFixedPerVehicle, 0)}/un.`
                          : res.tcoBreakdown.infrastructureCapexUnit > 0
                            ? `Infraestrutura proporcional por veículo (I_unit): ${formatCurrency(res.tcoBreakdown.infrastructureCapexUnit, 0)}/un.`
                            : `Infraestrutura fixa na base diluída pela frota (I_base ÷ N): ${formatCurrency(res.tcoBreakdown.infrastructureCapexFixedPerVehicle, 0)}/un.`
                      }
                    >
                      <span className="text-base-content/75">Infra. base/un</span>
                      <span className="text-warning font-mono font-medium">
                        +{formatCurrency(infraCapexPerVehicle, 0)}
                      </span>
                    </div>
                  )}

                  {alt === 'eletrico' && depotPower && (
                    <div
                      className="flex items-center justify-between gap-2 text-xs"
                      title={`Potência média na garagem (${depotPower.fleetSize} un em ${formatNumber(depotPower.chargingWindowHours, Number.isInteger(depotPower.chargingWindowHours) ? 0 : 1)} h de recarga gerenciada): ${depotPower.gridTier === 'hv_required' ? 'exige alta tensão (> 4 MW)' : depotPower.gridTier === 'mv_ceiling' ? 'limite de média tensão (2,5–4 MW)' : 'compatível com média tensão A4 (≤ 2,5 MW)'}.`}
                    >
                      <span className="text-base-content/75 cursor-help underline decoration-dotted underline-offset-2">
                        Potência (
                        {formatNumber(
                          depotPower.chargingWindowHours,
                          Number.isInteger(depotPower.chargingWindowHours) ? 0 : 1
                        )}
                        h)
                      </span>
                      <span
                        className={`font-mono whitespace-nowrap ${
                          depotPower.gridTier === 'hv_required'
                            ? 'text-error font-semibold'
                            : depotPower.gridTier === 'mv_ceiling'
                              ? 'text-warning font-semibold'
                              : 'text-base-content/85'
                        }`}
                      >
                        {depotPower.bevRequiredPowerMw < 1
                          ? `${formatNumber(depotPower.bevRequiredPowerMw * 1000, 0)} kW`
                          : `${formatNumber(depotPower.bevRequiredPowerMw, 2)} MW`}
                        {depotPower.gridTier === 'hv_required'
                          ? ' · AT'
                          : depotPower.gridTier === 'mv_ceiling'
                            ? ' · Lim. MT'
                            : ''}
                      </span>
                    </div>
                  )}

                  {res.payloadPenaltyKg !== undefined && res.payloadPenaltyKg !== 0 && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="text-base-content/75 cursor-help underline decoration-dotted underline-offset-2"
                        title={
                          res.payloadCapacity?.enabled &&
                          res.payloadCapacity.extraCostPct > 0
                            ? `Penalidade ativa no TCO (método Buy, NREL V13 §2.3.3): fator ${formatNumber(res.payloadCapacity.multiplier, 3)}× (+${formatNumber(res.payloadCapacity.extraCostPct, 1)}% = +${formatCurrency(res.payloadCapacity.capacityCostPv, 0)}/un sobre carga base de ${formatNumber(res.payloadCapacity.dieselPayloadKg, 0)} kg).`
                            : 'Perda líquida estimada após o acréscimo legal de +1 t no PBT/PBTC e eixo dianteiro de 7 t da Res. CONTRAN nº 1.015/2024 (tara bruta menos +1 t).'
                        }
                      >
                        Carga útil (líq.)
                      </span>
                      <span
                        className={`font-mono font-medium whitespace-nowrap ${
                          res.payloadPenaltyKg < 0
                            ? 'text-warning'
                            : 'text-base-content/85'
                        }`}
                      >
                        {res.payloadPenaltyKg > 0 ? '+' : ''}
                        {formatNumber(res.payloadPenaltyKg, 0)} kg
                        {res.payloadCapacity?.enabled &&
                          res.payloadCapacity.extraCostPct > 0 && (
                            <span className="text-base-content/75 ml-1 font-normal">
                              (+{formatNumber(res.payloadCapacity.extraCostPct, 1)}%)
                            </span>
                          )}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
