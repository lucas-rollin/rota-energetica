import type { FuelSeries, PricePoint, PricesHistory } from '../../lib/types/prices';
import { formatNumber } from '../../lib/utils/format';
import type { ChartTableData } from '../common/ChartContainer';

export type RangeMode = 'recent' | 'anp' | 'all';
export type UnitMode = 'per_km' | 'nominal' | 'energy';

export const RECENT_WINDOW_WEEKS = 52;

export function getRecentStartWeek(activeHistory: PricesHistory | null): string | null {
  const refSeries =
    activeHistory?.fuels.diesel_s10?.series ??
    activeHistory?.fuels.gnv?.series ??
    activeHistory?.fuels.eletrico?.series;
  if (!refSeries || refSeries.length === 0) return null;
  return refSeries.slice(-RECENT_WINDOW_WEEKS)[0]?.week ?? null;
}

export interface HighlightWindow {
  startWeek: string;
  endWeek: string;
  label: string;
  isCustom: boolean;
}

export interface IndexedPriceHistory {
  weeks: string[];
  dieselMap: Map<string, PricePoint>;
  gnvMap: Map<string, PricePoint>;
  eletricoMap: Map<string, PricePoint>;
  brentMap: Map<string, PricePoint>;
  fallbackCount: number;
}

export function toCostPerKm(
  priceNominal: number,
  effectiveConsumption: number
): number | null {
  if (!Number.isFinite(effectiveConsumption) || effectiveConsumption <= 0) return null;
  return Math.round((priceNominal / effectiveConsumption) * 1000) / 1000;
}

function indexSeriesPoints(
  pts: PricePoint[] | undefined,
  minWeek: string,
  weekSet: Set<string>
): Map<string, PricePoint> {
  const map = new Map<string, PricePoint>();
  if (!pts) return map;
  for (const p of pts) {
    if (p.week >= minWeek) {
      weekSet.add(p.week);
      map.set(p.week, p);
    }
  }
  return map;
}

export function indexPriceHistory(
  activeHistory: PricesHistory | null,
  rangeMode: RangeMode,
  unitMode: UnitMode
): IndexedPriceHistory {
  const minWeek =
    rangeMode === 'recent'
      ? (getRecentStartWeek(activeHistory) ?? '0000-W00')
      : rangeMode === 'anp'
        ? '2015-W01'
        : '0000-W00';

  const weekSet = new Set<string>();
  const dieselMap = indexSeriesPoints(
    activeHistory?.fuels.diesel_s10?.series,
    minWeek,
    weekSet
  );
  const gnvMap = indexSeriesPoints(activeHistory?.fuels.gnv?.series, minWeek, weekSet);
  const eletricoMap = indexSeriesPoints(
    activeHistory?.fuels.eletrico?.series,
    minWeek,
    weekSet
  );
  const brentMap =
    unitMode === 'nominal'
      ? indexSeriesPoints(activeHistory?.fuels.brent?.series, minWeek, weekSet)
      : new Map<string, PricePoint>();

  const weeks = Array.from(weekSet).sort();
  let fallbackCount = 0;
  for (const w of weeks) {
    if (dieselMap.get(w)?.is_fallback || gnvMap.get(w)?.is_fallback) {
      fallbackCount++;
    }
  }

  return { weeks, dieselMap, gnvMap, eletricoMap, brentMap, fallbackCount };
}

interface BuildPriceHistoryTableInput {
  indexed: IndexedPriceHistory;
  unitMode: UnitMode;
  referenceUf: string;
  dieselSeries?: FuelSeries;
  gnvSeries?: FuelSeries;
  eletricoSeries?: FuelSeries;
  brentSeries?: FuelSeries;
  dieselConsumption: number;
  gnvConsumption: number;
  eletricoEffectiveConsumption: number;
}

export function buildPriceHistoryTableData({
  indexed,
  unitMode,
  referenceUf,
  dieselSeries,
  gnvSeries,
  eletricoSeries,
  brentSeries,
  dieselConsumption,
  gnvConsumption,
  eletricoEffectiveConsumption,
}: BuildPriceHistoryTableInput): ChartTableData {
  const { weeks, dieselMap, gnvMap, eletricoMap, brentMap } = indexed;
  const hasEletrico = Boolean(eletricoSeries?.series.length);

  const headers =
    unitMode === 'nominal'
      ? [
          'Semana ISO',
          `Diesel S10 (${dieselSeries?.unit_nominal ?? 'R$/L'})`,
          `GNV (${gnvSeries?.unit_nominal ?? 'R$/m³'})`,
          ...(hasEletrico
            ? [`Elétrico (${eletricoSeries?.unit_nominal ?? 'R$/kWh'})`]
            : []),
          `Brent (${brentSeries?.unit_nominal ?? 'US$/bbl'})`,
          'Cobertura ANP',
        ]
      : unitMode === 'per_km'
        ? [
            'Semana ISO',
            'Diesel S10 (R$/km)',
            'GNV (R$/km)',
            ...(hasEletrico ? ['Elétrico (R$/km)'] : []),
            'Cobertura ANP',
          ]
        : [
            'Semana ISO',
            'Diesel S10 (R$/MJ)',
            'GNV (R$/MJ)',
            ...(hasEletrico ? ['Elétrico (R$/MJ)'] : []),
            'Cobertura ANP',
          ];

  // Show latest 24 weeks in accessible table for readability
  const recentWeeks = weeks.slice(-24).reverse();
  const tableCaption =
    weeks.length > 24
      ? `Exibindo as ${recentWeeks.length} semanas mais recentes (${recentWeeks[recentWeeks.length - 1]} a ${recentWeeks[0]}) de ${weeks.length} semanas no período.`
      : recentWeeks.length > 0
        ? `Exibindo todas as ${recentWeeks.length} semanas no período (${recentWeeks[recentWeeks.length - 1]} a ${recentWeeks[0]}).`
        : undefined;
  const rows = recentWeeks.map((w) => {
    const d = dieselMap.get(w);
    const g = gnvMap.get(w);
    const e = eletricoMap.get(w);
    const b = brentMap.get(w);
    const isFb = Boolean(d?.is_fallback || g?.is_fallback);
    const cov = isFb ? 'Fallback BR' : referenceUf;

    if (unitMode === 'nominal') {
      return [
        w,
        d ? `R$ ${formatNumber(d.price_nominal, 2)}` : '—',
        g ? `R$ ${formatNumber(g.price_nominal, 2)}` : '—',
        ...(hasEletrico ? [e ? `R$ ${formatNumber(e.price_nominal, 2)}` : '—'] : []),
        b ? `US$ ${formatNumber(b.price_nominal, 2)}` : '—',
        cov,
      ];
    }
    if (unitMode === 'per_km') {
      const dKm = d ? toCostPerKm(d.price_nominal, dieselConsumption) : null;
      const gKm = g ? toCostPerKm(g.price_nominal, gnvConsumption) : null;
      const eKm = e ? toCostPerKm(e.price_nominal, eletricoEffectiveConsumption) : null;
      return [
        w,
        dKm != null ? `R$ ${formatNumber(dKm, 2)}` : '—',
        gKm != null ? `R$ ${formatNumber(gKm, 2)}` : '—',
        ...(hasEletrico ? [eKm != null ? `R$ ${formatNumber(eKm, 2)}` : '—'] : []),
        cov,
      ];
    }
    return [
      w,
      d?.price_mj != null ? `R$ ${formatNumber(d.price_mj, 4)}` : '—',
      g?.price_mj != null ? `R$ ${formatNumber(g.price_mj, 4)}` : '—',
      ...(hasEletrico
        ? [e?.price_mj != null ? `R$ ${formatNumber(e.price_mj, 4)}` : '—']
        : []),
      cov,
    ];
  });

  return { headers, rows, caption: tableCaption };
}
