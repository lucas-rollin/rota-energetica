/**
 * Utility functions for consistent Portuguese (pt-BR) number and currency formatting.
 */

const numberFormatterCache = new Map<number, Intl.NumberFormat>();
const currencyFormatterCache = new Map<number, Intl.NumberFormat>();

function getNumberFormatter(decimals: number): Intl.NumberFormat {
  const safeDecimals = Math.max(0, Math.min(20, Math.trunc(decimals)));
  let formatter = numberFormatterCache.get(safeDecimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: safeDecimals,
      maximumFractionDigits: safeDecimals,
    });
    numberFormatterCache.set(safeDecimals, formatter);
  }
  return formatter;
}

function getCurrencyFormatter(decimals: number): Intl.NumberFormat {
  const safeDecimals = Math.max(0, Math.min(20, Math.trunc(decimals)));
  let formatter = currencyFormatterCache.get(safeDecimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: safeDecimals,
      maximumFractionDigits: safeDecimals,
    });
    currencyFormatterCache.set(safeDecimals, formatter);
  }
  return formatter;
}

/**
 * Formats a number in pt-BR locale with fixed decimals.
 */
export function formatNumber(value: number, decimals: number = 2): string {
  if (!Number.isFinite(value)) return '-';
  return getNumberFormatter(decimals).format(value);
}

/**
 * Formats a monetary value in Brazilian Real (R$).
 */
export function formatCurrency(value: number, decimals: number = 2): string {
  if (!Number.isFinite(value)) return 'R$ -';
  return getCurrencyFormatter(decimals).format(value);
}

/**
 * Formats a percentage with explicit sign (+ / -).
 */
export function formatPercent(
  value: number,
  decimals: number = 1,
  showSign: boolean = true
): string {
  if (!Number.isFinite(value)) return '-';
  const safeDecimals = Math.max(0, Math.trunc(decimals));
  const zeroThreshold = 0.5 * 10 ** -safeDecimals;
  if (Math.abs(value) < zeroThreshold) {
    return `${formatNumber(0, safeDecimals)}%`;
  }
  const formatted = formatNumber(Math.abs(value), safeDecimals);
  const sign = value > 0 ? '+' : '-';
  return showSign ? `${sign}${formatted}%` : `${formatted}%`;
}

/**
 * Formats delta relative to baseline.
 */
export function formatDeltaText(diff: number, pct: number, unit: string = ''): string {
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
  const absDiff = Math.abs(diff);
  const formattedDiff = formatNumber(absDiff, 2);
  const formattedPct = formatPercent(pct, 1, false);

  if (Math.abs(diff) < 1e-6) {
    return 'Referência';
  }

  const unitPart = unit ? ` ${unit}` : '';
  return `${sign}${formattedPct} (${sign}${formattedDiff}${unitPart})`;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Counts significant decimal places of a finite number (supports scientific notation like `1e-4`).
 */
export function getDecimalPlaces(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const str = String(Math.abs(value));
  const expIdx = str.indexOf('e-');
  if (expIdx !== -1) {
    const coeff = str.slice(0, expIdx);
    const exp = parseInt(str.slice(expIdx + 2), 10);
    const dotIdx = coeff.indexOf('.');
    const coeffDecimals = dotIdx === -1 ? 0 : coeff.length - dotIdx - 1;
    return coeffDecimals + (Number.isFinite(exp) ? exp : 0);
  }
  const dotIdx = str.indexOf('.');
  return dotIdx === -1 ? 0 : str.length - dotIdx - 1;
}

/**
 * Resolves the consistent decimal precision for a numeric input from its `step`
 * (and optional current `value` so finer stored values are never truncated).
 */
export function resolveStepDecimals(
  step: number,
  value?: number,
  explicitDecimals?: number
): number {
  const baseDecimals = explicitDecimals ?? getDecimalPlaces(step);
  // Strip IEEE-754 binary float noise (e.g. `0.55 * 100 === 55.00000000000001`) before counting decimals.
  const cleanedValue =
    value !== undefined && Number.isFinite(value) ? Number(value.toFixed(6)) : undefined;
  const valueDecimals = cleanedValue !== undefined ? getDecimalPlaces(cleanedValue) : 0;
  return Math.min(6, Math.max(baseDecimals, valueDecimals));
}

/**
 * Formats an editable numeric value with a pt-BR comma decimal separator and no grouping dots.
 */
export function formatEditableDecimal(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return '';
  const safeDecimals = Math.max(0, Math.min(20, Math.trunc(decimals)));
  return value.toFixed(safeDecimals).replace('.', ',');
}

/**
 * Parses a numeric draft string accepting either comma or dot as the decimal separator.
 */
export function parseDecimalDraft(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '' || normalized === '-' || normalized === '.') {
    return Number.NaN;
  }
  return Number(normalized);
}

/**
 * Steps a numeric value by `delta` using fixed-point rounding to avoid IEEE-754 drift,
 * then clamps to optional `[min, max]` bounds.
 */
export function stepDecimalValue(
  current: number,
  delta: number,
  decimals: number,
  min?: number,
  max?: number
): number {
  const precision = Math.min(8, Math.max(decimals, getDecimalPlaces(delta), 4));
  const factor = 10 ** precision;
  let next = Math.round(current * factor + delta * factor) / factor;
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  return Number(next.toFixed(precision));
}

/**
 * Escapes special HTML characters for safe interpolation inside tooltip HTML strings.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}
