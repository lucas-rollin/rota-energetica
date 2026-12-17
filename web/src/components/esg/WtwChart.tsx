import React from 'react';
import { Calculator } from 'lucide-react';
import type { AlternativeId } from '../../lib/types/parameters';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

export interface WtwRow {
  id: AlternativeId;
  label: string;
  emissionsGPerKm: number;
  carbonIntensityGPerMj: number;
  energyMjPerKm: number;
  minWidthPct: number;
  isBase?: boolean;
}

interface WtwChartProps {
  rows: WtwRow[];
  unit: 'km' | 'mj';
  onUnitChange: (unit: 'km' | 'mj') => void;
  onOpenCalculation?: () => void;
  dieselEnergyMjPerKm: number;
  bevEnergyMjPerKm: number;
  gnvEnergyMjPerKm: number;
}

export const WtwChart: React.FC<WtwChartProps> = ({
  rows,
  unit,
  onUnitChange,
  onOpenCalculation,
  dieselEnergyMjPerKm,
  bevEnergyMjPerKm,
  gnvEnergyMjPerKm,
}) => {
  const baseRow = rows.find((r) => r.isBase) ?? rows[0];
  const baseValue =
    unit === 'km' ? baseRow.emissionsGPerKm : baseRow.carbonIntensityGPerMj;
  const maxValue = Math.max(
    ...rows.map((r) => (unit === 'km' ? r.emissionsGPerKm : r.carbonIntensityGPerMj)),
    1
  );

  const bevEfficiencyMultiple =
    bevEnergyMjPerKm > 0 ? dieselEnergyMjPerKm / bevEnergyMjPerKm : 0;
  const gnvEnergyPenaltyPct =
    dieselEnergyMjPerKm > 0 ? (gnvEnergyMjPerKm / dieselEnergyMjPerKm - 1) * 100 : 0;

  const formatDeltaVsBase = (val: number) => {
    const pct = baseValue > 0 ? ((val - baseValue) / baseValue) * 100 : 0;
    return `${pct > 0 ? '+' : ''}${formatNumber(pct, 1)}%`;
  };

  return (
    <div className="bg-base-100 border-base-300/70 h-full rounded-xl border p-4">
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base-content text-sm font-bold">
            {unit === 'km'
              ? 'Emissões WtW por Quilômetro (gCO₂eq/km)'
              : 'Intensidade WtW por Energia (gCO₂eq/MJ)'}
          </h3>
          <p className="text-base-content/75 mt-0.5 text-xs">
            Poço à Roda (<em>Well-to-Wheel</em>): produção e distribuição da energia (WtT)
            + uso no veículo (TtW).
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div
            className="join"
            role="group"
            aria-label="Unidade de comparação de emissões WtW"
          >
            <button
              type="button"
              onClick={() => onUnitChange('km')}
              aria-pressed={unit === 'km'}
              className={`join-item btn btn-xs ${
                unit === 'km' ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              Por km (veículo)
            </button>
            <button
              type="button"
              onClick={() => onUnitChange('mj')}
              aria-pressed={unit === 'mj'}
              className={`join-item btn btn-xs ${
                unit === 'mj' ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              Por MJ (energético)
            </button>
          </div>

          {onOpenCalculation && (
            <button
              type="button"
              onClick={onOpenCalculation}
              aria-haspopup="dialog"
              className="btn btn-outline border-base-300 btn-xs gap-1 font-semibold"
            >
              <Calculator className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Como calculamos</span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {rows.map((row) => {
          const theme = FUEL_THEME[row.id];
          const metricValue =
            unit === 'km' ? row.emissionsGPerKm : row.carbonIntensityGPerMj;
          const decimals = unit === 'km' ? 0 : 1;
          const shortUnit = unit === 'km' ? 'g/km' : 'g/MJ';
          const fullUnit = unit === 'km' ? 'gCO₂eq/km' : 'gCO₂eq/MJ';
          const rawWidth = Math.round((metricValue / maxValue) * 100);
          const widthPct = Math.max(row.minWidthPct, rawWidth);
          const showUnitInside = widthPct >= 35;

          return (
            <div key={row.id}>
              <div className="mb-1.5 flex justify-between gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${theme.textClass}`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${theme.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{row.label}</span>
                </span>
                <span
                  className={`font-mono font-bold ${
                    row.isBase ? 'text-base-content' : theme.textClass
                  }`}
                >
                  {formatNumber(metricValue, decimals)} {shortUnit}
                  {!row.isBase && ` (${formatDeltaVsBase(metricValue)})`}
                </span>
              </div>
              <div className="bg-base-200 flex h-5 w-full overflow-hidden rounded-full">
                <div
                  className={`${theme.barClass} ${theme.barTextClass} flex h-full items-center justify-center px-2 text-xs font-semibold`}
                  style={{ width: `${widthPct}%` }}
                >
                  {formatNumber(metricValue, decimals)}
                  {showUnitInside ? ` ${fullUnit}` : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {unit === 'km' ? (
        <p className="text-base-content/75 mt-4 text-xs leading-relaxed">
          <strong className="text-base-content">GNV fóssil vs. Diesel B (WtW):</strong> na
          referência padrão, o biodiesel no Diesel B, o <em>upstream</em> do gás e o ciclo
          Otto ({gnvEnergyPenaltyPct >= 0 ? '+' : ''}
          {formatNumber(gnvEnergyPenaltyPct, 0)}% em MJ/km) anulam o ganho de CO₂ do GNV
          fóssil; o ganho imediato está nos poluentes locais ao lado, e a descarbonização
          climática ocorre ao abastecer com Biometano.
        </p>
      ) : (
        <p className="text-base-content/75 mt-4 text-xs leading-relaxed">
          Compara apenas a intensidade do combustível (sem eficiência do motor): BEVs
          consomem ~{formatNumber(bevEfficiencyMultiple, 1)}× menos MJ/km que diesel (
          {formatNumber(bevEnergyMjPerKm, 1)} vs. {formatNumber(dieselEnergyMjPerKm, 1)}),
          e o ciclo Otto a gás consome {gnvEnergyPenaltyPct >= 0 ? '+' : ''}
          {formatNumber(gnvEnergyPenaltyPct, 0)}% mais MJ/km (
          {formatNumber(gnvEnergyMjPerKm, 1)}).
        </p>
      )}
    </div>
  );
};
