import React from 'react';
import { DollarSign, Fuel, Globe, Leaf, Scale, ShieldCheck, Zap } from 'lucide-react';
import { FUEL_THEME } from '../../lib/theme/fuels';
import type { RegionBenchmark } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';

interface RegionalMatrixTableProps {
  regionList: RegionBenchmark[];
  dieselPriceBrl: number;
  elecPriceBrl: number;
  payloadPenaltyAbsKg: number;
}

const REGION_SHORT_LABELS: Record<string, string> = {
  BR: 'Brasil (SIN)',
  EU: 'União Europeia',
  US: 'Estados Unidos',
  CN: 'China',
};

const DIESEL_SUBTITLE: Record<string, string> = {
  EU: 'Alta tributação',
  US: 'Baixo imposto',
  CN: 'Tabelado',
};

const ELEC_SUBTITLE: Record<string, string> = {
  EU: 'Custo marginal fóssil',
  US: 'Gás abundante',
  CN: 'Tarifa industrial',
};

const brCellClass = (code: string, extra = '') =>
  code === 'BR' ? `bg-primary/5 border-primary/30 border-x ${extra}`.trim() : '';

export const RegionalMatrixTable: React.FC<RegionalMatrixTableProps> = ({
  regionList,
  dieselPriceBrl,
  elecPriceBrl,
  payloadPenaltyAbsKg,
}) => {
  return (
    <div className="bg-base-100 border-base-300/70 rounded-xl border p-4">
      <div className="-mx-1 overflow-x-auto sm:mx-0">
        <table className="table-xs sm:table-sm table w-full border-collapse">
          <thead>
            <tr className="border-base-300/70 border-b text-xs">
              <th className="bg-base-200/50 text-base-content/70 w-1/4 px-3 py-2.5 font-semibold tracking-wider uppercase">
                Dimensão
              </th>
              {regionList.map((reg) => {
                const isBrazil = reg.code === 'BR';
                return (
                  <th
                    key={reg.code}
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
                    <span className="text-base-content/65 block truncate text-[11px] font-normal">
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
                  <Fuel
                    className={`h-3.5 w-3.5 shrink-0 ${FUEL_THEME.diesel.iconClass}`}
                    aria-hidden="true"
                  />
                  <span>Diesel na Bomba (US$/L)</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center font-mono font-bold ${
                    reg.code === 'BR'
                      ? brCellClass(reg.code, 'text-primary')
                      : 'text-base-content'
                  }`}
                >
                  US$ {formatNumber(reg.diesel_price_usd_per_liter, 2)}
                  <span className="text-base-content/65 block font-sans text-[11px] font-normal">
                    {reg.code === 'BR'
                      ? `SC: R$ ${formatNumber(dieselPriceBrl, 2)}/L`
                      : (DIESEL_SUBTITLE[reg.code] ?? '')}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Zap
                    className={`h-3.5 w-3.5 shrink-0 ${FUEL_THEME.eletrico.iconClass}`}
                    aria-hidden="true"
                  />
                  <span>Eletricidade Pátio (US$/kWh)</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center font-mono font-bold ${
                    reg.code === 'BR'
                      ? brCellClass(reg.code, 'text-primary')
                      : 'text-base-content'
                  }`}
                >
                  US$ {formatNumber(reg.electricity_price_usd_per_kwh, 2)}
                  <span className="text-base-content/65 block font-sans text-[11px] font-normal">
                    {reg.code === 'BR'
                      ? `SC: R$ ${formatNumber(elecPriceBrl, 2)}/kWh`
                      : (ELEC_SUBTITLE[reg.code] ?? '')}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <DollarSign
                    className="text-base-content/55 h-3.5 w-3.5 shrink-0"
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
                  {reg.capex_subsidy_max_usd > 0 ? (
                    <span className="text-success font-mono font-bold">
                      Até US$ {formatNumber(reg.capex_subsidy_max_usd, 0)}
                    </span>
                  ) : (
                    <span className="text-base-content/70 font-mono font-bold">
                      US$ 0
                    </span>
                  )}
                  <span className="text-base-content/65 mt-0.5 block text-[11px] leading-snug">
                    {reg.capex_subsidy_status}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Scale
                    className="text-base-content/55 h-3.5 w-3.5 shrink-0"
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
                  <span className="text-base-content/65 mt-0.5 block text-[11px] leading-snug">
                    {reg.code === 'BR'
                      ? `Perda ~${formatNumber(payloadPenaltyAbsKg, 0)} kg`
                      : reg.battery_weight_regulation}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Leaf
                    className="text-base-content/55 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Matriz Renovável</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center ${brCellClass(reg.code)}`}
                >
                  <span className="text-base-content block font-mono text-xs font-bold">
                    {formatNumber(reg.renewable_grid_share_percent, 1)}%
                  </span>
                  <span className="text-base-content/65 block font-mono text-[11px]">
                    {formatNumber(reg.grid_carbon_intensity_g_kwh, 0)} g/kWh
                  </span>
                </td>
              ))}
            </tr>

            <tr className="hover:bg-base-200/30 transition-colors">
              <td className="text-base-content/85 px-3 py-2 font-semibold">
                <div className="flex items-center gap-1.5">
                  <Globe
                    className="text-base-content/55 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Direção Dominante</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`px-3 py-2 text-center text-[11px] leading-tight font-medium ${
                    reg.code === 'BR'
                      ? brCellClass(reg.code, 'text-primary font-bold')
                      : 'text-base-content/80'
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
                    className="text-base-content/55 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Marco Regulatório</span>
                </div>
              </td>
              {regionList.map((reg) => (
                <td
                  key={reg.code}
                  className={`text-base-content/80 px-3 py-2 text-center text-[11px] leading-tight ${brCellClass(reg.code)}`}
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
