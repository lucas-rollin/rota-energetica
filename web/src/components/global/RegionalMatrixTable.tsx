import React from 'react';
import { Banknote, Globe, Leaf, Scale, ShieldCheck } from 'lucide-react';
import type { RegionBenchmark } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';

interface RegionalMatrixTableProps {
  regionList: RegionBenchmark[];
  payloadPenaltyAbsKg: number;
}

const REGION_SHORT_LABELS: Record<string, string> = {
  BR: 'Brasil (SIN)',
  EU: 'União Europeia',
  US: 'Estados Unidos',
  CN: 'China',
};

const brCellClass = (code: string, extra = '') =>
  code === 'BR' ? `bg-primary/5 border-primary/30 border-x ${extra}`.trim() : '';

export const RegionalMatrixTable: React.FC<RegionalMatrixTableProps> = ({
  regionList,
  payloadPenaltyAbsKg,
}) => {
  return (
    <div className="bg-base-100 border-base-300/70 min-w-0 rounded-xl border p-4">
      <div className="-mx-1 overflow-x-auto sm:mx-0">
        <table className="table-xs sm:table-sm table w-full border-collapse">
          <caption className="sr-only">
            Comparativo regulatório, de matriz elétrica e incentivos entre Brasil, União
            Europeia, Estados Unidos e China
          </caption>
          <thead>
            <tr className="border-base-300/70 border-b text-xs">
              <th
                scope="col"
                className="bg-base-200/50 text-base-content/75 w-1/4 px-3 py-2.5 font-semibold tracking-wider uppercase"
              >
                Dimensão
              </th>
              {regionList.map((reg) => {
                const isBrazil = reg.code === 'BR';
                return (
                  <th
                    key={reg.code}
                    scope="col"
                    className={`w-[18.75%] px-3 py-2.5 text-center ${
                      isBrazil
                        ? 'bg-primary/10 text-primary border-primary/30 border-x font-black'
                        : 'bg-base-200/20 text-base-content font-bold'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1.5 text-sm">
                      <span>{reg.flag}</span>
                      <span className="text-xs sm:text-sm">{reg.code}</span>
                    </div>
                    <span className="text-base-content/75 block truncate text-xs font-normal">
                      {REGION_SHORT_LABELS[reg.code] ?? reg.name}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-base-300/50 divide-y text-xs">
            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Leaf
                    className="text-base-content/75 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Matriz Renovável &amp; Carbono</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center ${brCellClass(reg.code)}`}
                >
                  <span className="text-base-content block font-mono text-xs font-bold">
                    {formatNumber(reg.renewable_grid_share_percent, 1)}% renovável
                  </span>
                  <span className="text-base-content/80 block font-mono text-xs">
                    {formatNumber(reg.grid_carbon_intensity_g_kwh, 1)} gCO₂eq/kWh (
                    {reg.grid_reference_year})
                  </span>
                  <span className="text-base-content/70 mt-0.5 block text-xs leading-snug">
                    {reg.grid_intensity_boundary}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Banknote
                    className="text-base-content/75 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Subsídio CAPEX</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center ${brCellClass(reg.code)}`}
                >
                  <span className="text-base-content/85 block text-xs leading-snug">
                    {reg.capex_subsidy_status}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Scale
                    className="text-base-content/75 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Tolerância PBTC (Bateria)</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center ${brCellClass(reg.code)}`}
                >
                  {reg.battery_weight_allowance_kg > 0 ? (
                    <span className="text-success font-mono font-bold">
                      +{formatNumber(reg.battery_weight_allowance_kg, 0)} kg
                    </span>
                  ) : reg.code === 'CN' ? (
                    <span className="text-base-content font-mono font-bold">
                      0 kg (BaaS)
                    </span>
                  ) : (
                    <span className="text-error font-mono font-bold">
                      0 kg (Sem abono)
                    </span>
                  )}
                  <span className="text-base-content/75 mt-0.5 block text-xs leading-snug">
                    {reg.code === 'BR'
                      ? `Sem abono na Lei da Balança (CONTRAN 882/2021); perda estimada ~${formatNumber(payloadPenaltyAbsKg, 0)} kg`
                      : reg.battery_weight_regulation}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Globe
                    className="text-base-content/75 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Direção Dominante</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center text-xs leading-tight font-medium ${
                    reg.code === 'BR'
                      ? brCellClass(reg.code, 'text-primary font-bold')
                      : 'text-base-content/85'
                  }`}
                >
                  {reg.dominant_pathway}
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck
                    className="text-base-content/75 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Marco Regulatório</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`text-base-content/85 px-3 py-2 text-center text-xs leading-tight ${brCellClass(reg.code)}`}
                >
                  {reg.regulatory_mechanism}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
