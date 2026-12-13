import type { PricePoint, PricesHistory } from '../types/prices';

export interface ActivePriceWindow {
  startWeek: string;
  endWeek: string;
  startDate: string;
  endDate: string;
  weeksCount: number;
  label: string;
  isDefault?: boolean;
  isSnapped?: boolean;
}

export interface HistoricalFuelPricesResolution {
  diesel: number | null;
  gnv: number | null;
  eletrico: number | null;
  window: ActivePriceWindow;
}

export interface AnpDateBounds {
  minDate: string;
  maxDate: string;
  defaultStartDate: string;
  defaultEndDate: string;
  defaultStartWeek: string;
  defaultEndWeek: string;
}

let cachedHistoryPromise: Promise<PricesHistory> | null = null;

/**
 * Lazily loads and caches `data/processed/prices_history.json` on the client
 * to avoid embedding the ~568 KB JSON payload into SSR HTML.
 */
export function loadPricesHistory(): Promise<PricesHistory> {
  if (!cachedHistoryPromise) {
    cachedHistoryPromise = import('../../../../data/processed/prices_history.json').then(
      (mod) => ('default' in mod ? mod.default : mod) as unknown as PricesHistory
    );
    // Drop a failed load (e.g. stale chunk after a deploy) so the next call can retry.
    cachedHistoryPromise.catch(() => {
      cachedHistoryPromise = null;
    });
  }
  return cachedHistoryPromise;
}

/** Add `days` calendar days to an ISO `YYYY-MM-DD` string in UTC (timezone-safe). */
export function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function isoDateToUtcMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Round on exact decimal representation using half-up (matches Python Decimal ROUND_HALF_UP & Excel ROUND). */
export function roundHalfUp(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return value;
  const sign = value < 0 ? -1 : 1;
  const absStr = Math.abs(value).toFixed(decimals + 6);
  const [intPart, fracPart = ''] = absStr.split('.');
  const padded = fracPart.padEnd(decimals + 1, '0');
  const keepDigits = padded.slice(0, decimals);
  const nextDigit = Number(padded[decimals] ?? '0');
  const scaled = BigInt(intPart + keepDigits) + (nextDigit >= 5 ? 1n : 0n);
  return (sign * Number(scaled)) / 10 ** decimals;
}

/** Exact statistical median rounded to 2 decimal places via decimal half-up. */
export function computeRoundedMedian(values: number[]): number | null {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return null;
  const sorted = finite.sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return roundHalfUp(med, 2);
}

/** Returns valid date bounds and the default 12-week window for ANP/ANEEL series. */
export function getAnpDateBounds(history: PricesHistory): AnpDateBounds | null {
  const series = history.fuels.diesel_s10?.series ?? [];
  if (series.length === 0) return null;

  const first = series[0];
  const last = series[series.length - 1];
  const recent12 = series.slice(-12);
  const first12 = recent12[0];
  const last12 = recent12[recent12.length - 1];

  return {
    minDate: first.date,
    maxDate: addIsoDays(last.date, 6),
    defaultStartDate: first12.date,
    defaultEndDate: addIsoDays(last12.date, 6),
    defaultStartWeek: first12.week,
    defaultEndWeek: last12.week,
  };
}

interface WeekSpan {
  point: PricePoint;
  startDate: string;
  endDate: string;
}

function buildWeekSpans(series: PricePoint[]): WeekSpan[] {
  return series.map((point, idx) => {
    const nominalEnd = addIsoDays(point.date, 6);
    const nextPoint = series[idx + 1];
    const maxNonOverlappingEnd = nextPoint ? addIsoDays(nextPoint.date, -1) : nominalEnd;
    const endDate = maxNonOverlappingEnd < nominalEnd ? maxNonOverlappingEnd : nominalEnd;
    return { point, startDate: point.date, endDate };
  });
}

function selectWeeksInRange(
  series: PricePoint[],
  startDate: string,
  endDate: string
): { points: PricePoint[]; isSnapped: boolean } {
  if (series.length === 0) return { points: [], isSnapped: false };

  const spans = buildWeekSpans(series);
  const matched = spans
    .filter((s) => s.endDate >= startDate && s.startDate <= endDate)
    .map((s) => s.point);

  if (matched.length > 0) {
    return { points: matched, isSnapped: false };
  }

  // Fallback for dates falling inside survey gaps (e.g., 2020-W35..W42) or outside bounds:
  // snap to the nearest available weekly point by midpoint timestamp.
  const targetMidMs = (isoDateToUtcMs(startDate) + isoDateToUtcMs(endDate)) / 2;
  let nearest = spans[0];
  let bestDiff = Infinity;
  for (const s of spans) {
    const spanMidMs = (isoDateToUtcMs(s.startDate) + isoDateToUtcMs(s.endDate)) / 2;
    const diff = Math.abs(spanMidMs - targetMidMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = s;
    }
  }
  return { points: [nearest.point], isSnapped: true };
}

/**
 * Resolves median historical fuel prices (`diesel`, `gnv`, `eletrico`) for a single
 * ISO date or inclusive date range. `biometano` has no historical series and is left untouched.
 */
export function resolveHistoricalFuelPrices(
  history: PricesHistory,
  rawStartDate: string,
  rawEndDate?: string,
  customLabel?: string
): HistoricalFuelPricesResolution | null {
  const dieselSeries = history.fuels.diesel_s10?.series ?? [];
  if (dieselSeries.length === 0) return null;

  const endCandidate = rawEndDate && rawEndDate.length > 0 ? rawEndDate : rawStartDate;
  const startDate = rawStartDate <= endCandidate ? rawStartDate : endCandidate;
  const endDate = rawStartDate <= endCandidate ? endCandidate : rawStartDate;

  const { points: dieselMatched, isSnapped } = selectWeeksInRange(
    dieselSeries,
    startDate,
    endDate
  );
  if (dieselMatched.length === 0) return null;

  const matchedWeeks = new Set(dieselMatched.map((p) => p.week));
  const gnvMatched = (history.fuels.gnv?.series ?? []).filter((p) =>
    matchedWeeks.has(p.week)
  );
  const eletricoMatched = (history.fuels.eletrico?.series ?? []).filter((p) =>
    matchedWeeks.has(p.week)
  );

  const firstPt = dieselMatched[0];
  const lastPt = dieselMatched[dieselMatched.length - 1];
  const defaultLabel =
    firstPt.week === lastPt.week ? `${firstPt.week}` : `${firstPt.week} a ${lastPt.week}`;

  return {
    diesel: computeRoundedMedian(dieselMatched.map((p) => p.price_nominal)),
    gnv: computeRoundedMedian(gnvMatched.map((p) => p.price_nominal)),
    eletrico: computeRoundedMedian(eletricoMatched.map((p) => p.price_nominal)),
    window: {
      startWeek: firstPt.week,
      endWeek: lastPt.week,
      startDate,
      endDate,
      weeksCount: dieselMatched.length,
      label: customLabel ?? defaultLabel,
      isSnapped,
    },
  };
}
