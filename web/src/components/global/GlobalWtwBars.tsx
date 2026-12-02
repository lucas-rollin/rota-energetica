import React from 'react';
import { FUEL_THEME } from '../../lib/theme/fuels';
import type { GlobalBenchmarksCatalog } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';

interface GlobalWtwBarsProps {
  regions: GlobalBenchmarksCatalog['regions'];
}

interface WtwBarEntry {
  key: string;
  label: string;
  value: number;
  labelClass: string;
  barClass: string;
}

export const GlobalWtwBars: React.FC<GlobalWtwBarsProps> = ({ regions }) => {
  const br = regions.brasil;
  const wtwBaseline = br.wtw_emissions_g_co2eq_tkm.diesel_baseline || 104;
  const barWidthPct = (val: number) =>
    `${Math.min(100, Math.max(5, Math.round((Math.abs(val) / wtwBaseline) * 1000) / 10))}%`;

  const rows: WtwBarEntry[] = [
    {
      key: 'br-bio',
      label: '🇧🇷 Biometano Vinhaça (metano evitado)',
      value: br.wtw_emissions_g_co2eq_tkm.biomethane_vinasse,
      labelClass: FUEL_THEME.biometano.textClass,
      barClass: `${FUEL_THEME.biometano.barClass} ${FUEL_THEME.biometano.barTextClass}`,
    },
    {
      key: 'br-bev',
      label: `🇧🇷 Brasil · BEV (SIN · ${formatNumber(br.grid_carbon_intensity_g_kwh, 0)} g/kWh)`,
      value: br.wtw_emissions_g_co2eq_tkm.bev_grid,
      labelClass: FUEL_THEME.eletrico.textClass,
      barClass: `${FUEL_THEME.eletrico.barClass} ${FUEL_THEME.eletrico.barTextClass}`,
    },
    {
      key: 'eu-bev',
      label: `🇪🇺 União Europeia · BEV (${formatNumber(regions.uniao_europeia.grid_carbon_intensity_g_kwh, 0)} g/kWh)`,
      value: regions.uniao_europeia.wtw_emissions_g_co2eq_tkm.bev_grid,
      labelClass: 'text-base-content',
      barClass: 'bg-base-content/50 text-base-100',
    },
    {
      key: 'us-bev',
      label: `🇺🇸 Estados Unidos · BEV (${formatNumber(regions.estados_unidos.grid_carbon_intensity_g_kwh, 0)} g/kWh)`,
      value: regions.estados_unidos.wtw_emissions_g_co2eq_tkm.bev_grid,
      labelClass: 'text-base-content',
      barClass: 'bg-base-content/65 text-base-100',
    },
    {
      key: 'cn-bev',
      label: `🇨🇳 China · BEV (${formatNumber(regions.china.grid_carbon_intensity_g_kwh, 0)} g/kWh)`,
      value: regions.china.wtw_emissions_g_co2eq_tkm.bev_grid,
      labelClass: 'text-base-content',
      barClass: 'bg-base-content/80 text-base-100',
    },
    {
      key: 'diesel',
      label: '🌐 Diesel Fóssil (Base 100%)',
      value: wtwBaseline,
      labelClass: FUEL_THEME.diesel.textClass,
      barClass: `${FUEL_THEME.diesel.barClass} ${FUEL_THEME.diesel.barTextClass}`,
    },
  ];

  return (
    <div className="bg-base-100 border-base-300/70 rounded-xl border p-4 lg:col-span-7">
      <h3 className="text-base-content mb-3.5 text-sm font-bold">
        Emissões WtW por Matriz Elétrica (g CO₂e / t·km)
      </h3>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.key}>
            <div className="mb-1 flex justify-between text-xs">
              <span className={`font-semibold ${row.labelClass}`}>{row.label}</span>
              <span className={`font-mono font-bold ${row.labelClass}`}>
                {formatNumber(row.value, 1)}
              </span>
            </div>
            <div className="bg-base-200 flex h-4.5 w-full overflow-hidden rounded-full">
              <div
                className={`${row.barClass} flex h-full items-center px-2 text-[11px] font-bold`}
                style={{ width: barWidthPct(row.value) }}
              >
                {formatNumber(row.value, 1)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
