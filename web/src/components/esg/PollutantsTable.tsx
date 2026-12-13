import React from 'react';
import type { EsgTargetFuel } from '../../lib/calc/esg';
import type { LocalPollutantsCatalog } from '../../lib/types/catalogs';
import type { AlternativeId } from '../../lib/types/parameters';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';
import { SourceRef } from '../common/SourceRef';

interface PollutantsTableProps {
  pollutantsData: LocalPollutantsCatalog;
  targetFuel: EsgTargetFuel;
  dieselBlendLabel: string;
}

const MiniBar: React.FC<{ pct: number; cls: string; title: string }> = ({
  pct,
  cls,
  title,
}) => (
  <div
    className="bg-base-200 mt-1 h-1.5 w-full min-w-14 overflow-hidden rounded-full"
    title={title}
  >
    <div
      className={`${cls} h-full rounded-full`}
      style={{ width: `${Math.min(100, Math.max(0, Math.round(pct)))}%` }}
    />
  </div>
);

export const PollutantsTable: React.FC<PollutantsTableProps> = ({
  pollutantsData,
  targetFuel,
  dieselBlendLabel,
}) => {
  const noxLimitGKwh = pollutantsData.legal_limits_whtc.nox_g_kwh || 0.4;
  const pmLimitMgKwh = (pollutantsData.legal_limits_whtc.pm_g_kwh || 0.01) * 1000;
  const ch4SlipLimitGKwh = pollutantsData.legal_limits_whtc.ch4_slip_g_kwh || 0.5;
  const dieselNoiseDb = pollutantsData.powertrains.diesel?.noise_db ?? 78.5;

  const rows = (['diesel', 'biometano', 'eletrico', 'gnv'] as AlternativeId[])
    .map((id) => ({
      id,
      shortLabel:
        id === 'diesel'
          ? `${dieselBlendLabel} (Base)`
          : id === 'biometano'
            ? 'Biometano'
            : id === 'eletrico'
              ? 'Elétrico (BEV)'
              : 'GNV',
      data: pollutantsData.powertrains[id],
    }))
    .filter((r) => Boolean(r.data));

  return (
    <div className="bg-base-100 border-base-300/70 min-w-0 rounded-xl border p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5">
          <h3 className="text-base-content text-sm font-bold">
            Poluentes Locais (PROCONVE P8 / Euro VI)
          </h3>
          <SourceRef
            id={pollutantsData.source_id}
            context="Limites legais PROCONVE P8 / Euro VI (CONAMA 490/2018)"
          />
        </div>
        <span className="text-base-content/75 text-xs">Barras vs. teto legal WHTC</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">
            Emissões locais atmosféricas e ruído por trem de força comparados ao teto
            PROCONVE P8 / Euro VI
          </caption>
          <thead className="border-base-300/70 text-base-content/75 border-b text-xs uppercase">
            <tr>
              <th scope="col" className="py-2 pr-2 text-left font-semibold">
                Propulsão
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                NOx g/kWh
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                MP2,5 mg/kWh
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Ruído dB
              </th>
              <th scope="col" className="py-2 pl-2 text-right font-semibold">
                CH₄ g/km
              </th>
            </tr>
          </thead>
          <tbody className="divide-base-300/50 divide-y">
            {rows.map(({ id, shortLabel, data: p }) => {
              const theme = FUEL_THEME[id];
              const isSelected = id === targetFuel;
              const isDiesel = id === 'diesel';
              const pmMgKwh = p.pm25_g_kwh * 1000;
              const noxPct = (p.nox_g_kwh / noxLimitGKwh) * 100;
              const pmPct = (pmMgKwh / pmLimitMgKwh) * 100;
              const noiseDiff = p.noise_db - dieselNoiseDb;

              return (
                <tr
                  key={id}
                  className={
                    isSelected ? theme.surfaceCardClass : isDiesel ? 'bg-base-200/35' : ''
                  }
                >
                  <td className="py-2.5 pr-2 align-top">
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold ${
                        isDiesel ? 'text-base-content' : theme.textClass
                      }`}
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${theme.dotClass}`}
                        aria-hidden="true"
                      />
                      <span>{shortLabel}</span>
                    </span>
                    {isSelected && (
                      <span
                        className={`badge badge-sm mt-1 block w-fit ${theme.badgeClass}`}
                      >
                        Selecionado
                      </span>
                    )}
                  </td>

                  <td className="px-2 py-2.5 text-right align-top font-mono font-bold">
                    <span className={p.nox_g_kwh === 0 ? 'text-success' : ''}>
                      {formatNumber(p.nox_g_kwh, 2)}
                    </span>
                    {!isDiesel && p.nox_reduction_percent > 0 && (
                      <span className="text-success block text-xs font-semibold">
                        -{formatNumber(p.nox_reduction_percent, 0)}%
                      </span>
                    )}
                    <MiniBar
                      pct={noxPct}
                      cls={theme.barClass}
                      title={`${Math.round(noxPct)}% do limite P8 (${formatNumber(noxLimitGKwh, 2)} g/kWh)`}
                    />
                  </td>

                  <td className="px-2 py-2.5 text-right align-top font-mono font-bold">
                    <span className={pmMgKwh === 0 ? 'text-success' : ''}>
                      {formatNumber(pmMgKwh, 1)}
                    </span>
                    {!isDiesel && p.pm_reduction_percent > 0 && (
                      <span className="text-success block text-xs font-semibold">
                        -{formatNumber(p.pm_reduction_percent, 0)}%
                      </span>
                    )}
                    <MiniBar
                      pct={pmPct}
                      cls={theme.barClass}
                      title={`${Math.round(pmPct)}% do limite P8 (${formatNumber(pmLimitMgKwh, 1)} mg/kWh)`}
                    />
                  </td>

                  <td className="px-2 py-2.5 text-right align-top font-mono font-bold">
                    <span>{formatNumber(p.noise_db, 1)}</span>
                    {!isDiesel && noiseDiff !== 0 && (
                      <span
                        className={`block text-xs font-semibold ${
                          noiseDiff < 0 ? 'text-success' : 'text-warning'
                        }`}
                      >
                        {noiseDiff > 0 ? '+' : ''}
                        {formatNumber(noiseDiff, 1)} dB
                      </span>
                    )}
                  </td>

                  <td className="py-2.5 pl-2 text-right align-top font-mono font-bold">
                    <span className={p.methane_ch4_g_km === 0 ? 'text-success' : ''}>
                      {formatNumber(p.methane_ch4_g_km, 2)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="border-base-300/60 text-base-content/75 mt-3 border-t pt-2.5 text-xs leading-relaxed">
        Tetos P8 (CONAMA 490/2018): NOx ≤ {formatNumber(noxLimitGKwh, 2)} g/kWh · MP ≤{' '}
        {formatNumber(pmLimitMgKwh, 1)} mg/kWh · CH₄ ≤ {formatNumber(ch4SlipLimitGKwh, 1)}{' '}
        g/kWh. CH₄ (g/km) é referência de escapamento fora do inventário WtW; ruído em
        escala logarítmica (-10 dB ≈ metade do som percebido).
      </p>
    </div>
  );
};
