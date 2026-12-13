import React from 'react';
import type { GlobalWtwComparison } from '../../lib/calc/globalWtw';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface GlobalWtwBarsProps {
  comparison: GlobalWtwComparison;
  dieselLabel?: string;
}

const REGION_BAR_META: Record<
  GlobalWtwComparison['rows'][number]['key'],
  { title: string; labelClass: string; barClass: string }
> = {
  'br-bev': {
    title: '🇧🇷 Brasil · BEV',
    labelClass: FUEL_THEME.eletrico.textClass,
    barClass: `${FUEL_THEME.eletrico.barClass} ${FUEL_THEME.eletrico.barTextClass}`,
  },
  'eu-bev': {
    title: '🇪🇺 União Europeia · BEV',
    labelClass: 'text-base-content',
    barClass: 'bg-base-content/75 text-base-100',
  },
  'us-bev': {
    title: '🇺🇸 Estados Unidos · BEV',
    labelClass: 'text-base-content',
    barClass: 'bg-base-content/70 text-base-100',
  },
  'cn-bev': {
    title: '🇨🇳 China · BEV',
    labelClass: 'text-base-content',
    barClass: 'bg-base-content/85 text-base-100',
  },
  'br-diesel': {
    title: '🇧🇷 Brasil · Diesel B15 (Referência)',
    labelClass: FUEL_THEME.diesel.textClass,
    barClass: `${FUEL_THEME.diesel.barClass} ${FUEL_THEME.diesel.barTextClass}`,
  },
};

export const GlobalWtwBars: React.FC<GlobalWtwBarsProps> = ({
  comparison,
  dieselLabel = 'Diesel B15',
}) => {
  const maxEmissions = Math.max(
    1,
    ...comparison.rows.map((row) => Math.max(0, row.emissionsGPerKm))
  );

  const barWidthPct = (val: number) =>
    `${Math.min(100, Math.max(6, Math.round((Math.max(0, val) / maxEmissions) * 1000) / 10))}%`;

  return (
    <div className="bg-base-100 border-base-300/70 min-w-0 rounded-xl border p-4 lg:col-span-7">
      <h3 className="text-base-content text-sm font-bold">
        Emissões WtW de Caminhão Elétrico por Matriz Elétrica (gCO₂eq/km)
      </h3>
      <p className="text-base-content/75 mt-0.5 mb-3.5 text-xs">
        Mesmo perfil pesado do simulador (
        {formatNumber(comparison.bevConsumptionKmPerKwh, 2)} km/kWh ×{' '}
        {formatNumber(comparison.bevChargingEfficiency * 100, 0)}% recarga ⇒{' '}
        {formatNumber(comparison.gridKwhPerKm, 2)} kWh/km na rede) vs. {dieselLabel}{' '}
        ativo.
      </p>

      <div className="space-y-3">
        {comparison.rows.map((row) => {
          const meta = REGION_BAR_META[row.key];
          const rowTitle =
            row.key === 'br-diesel'
              ? `🇧🇷 Brasil · ${dieselLabel} (Referência)`
              : meta.title;
          const detailSuffix =
            row.gridCarbonIntensityGKwh !== null
              ? ` (${formatNumber(row.gridCarbonIntensityGKwh, 0)} g/kWh${
                  row.isBrazil
                    ? ' WtW'
                    : row.gridReferenceYear
                      ? ` · ${row.gridReferenceYear}`
                      : ''
                })`
              : '';

          return (
            <div key={row.key}>
              <div className="mb-1 flex justify-between gap-2 text-xs">
                <span className={`font-semibold ${meta.labelClass}`}>
                  {rowTitle}
                  {detailSuffix}
                </span>
                <span className={`shrink-0 font-mono font-bold ${meta.labelClass}`}>
                  {formatNumber(row.emissionsGPerKm, 1)}
                </span>
              </div>
              <div className="bg-base-200 flex h-5 w-full overflow-hidden rounded-full">
                <div
                  className={`${meta.barClass} flex h-full items-center px-2.5 text-xs font-bold`}
                  style={{ width: barWidthPct(row.emissionsGPerKm) }}
                >
                  {formatNumber(row.emissionsGPerKm, 1)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
