import type { ParameterItem } from '../../../lib/types/parameters';
import {
  formatNumber,
  getDecimalPlaces,
  parseDecimalDraft,
} from '../../../lib/utils/format';

export interface ParameterValidationContext {
  min: number;
  max: number;
  isSigned: boolean;
  isFraction: boolean;
  hasHardLimit: boolean;
  mustBePositive: boolean;
}

export function getParameterValidationContext(
  item: ParameterItem,
  mustBePositive = false
): ParameterValidationContext {
  const min = item.min ?? 0;
  const max = item.max ?? 100;
  const isSigned = item.min !== undefined && item.min < 0;
  // Ratios are physically bounded to [0, 1]; typing a percent (e.g. 15 for 15%) would break the math.
  const isFraction = item.unit.startsWith('fração') || item.unit === 'L/L';
  const hasHardLimit = mustBePositive || isFraction || !isSigned;
  return { min, max, isSigned, isFraction, hasHardLimit, mustBePositive };
}

export function isAcceptableParameterValue(
  val: number,
  ctx: ParameterValidationContext
): boolean {
  return (
    Number.isFinite(val) &&
    (ctx.mustBePositive ? val > 0 : ctx.isSigned || val >= 0) &&
    (!ctx.isFraction || (val >= 0 && val <= 1))
  );
}

export function parseParameterDraft(raw: string): number {
  return parseDecimalDraft(raw);
}

export function getParameterOutOfBounds(item: ParameterItem): 'below' | 'above' | null {
  if (item.min !== undefined && item.value < item.min) return 'below';
  if (item.max !== undefined && item.value > item.max) return 'above';
  return null;
}

export function getInvalidDraftMessage(ctx: ParameterValidationContext): string {
  const minLabel = formatNumber(ctx.min, getDecimalPlaces(ctx.min));
  const maxLabel = formatNumber(ctx.max, getDecimalPlaces(ctx.max));
  if (ctx.isFraction) {
    const rangeHint = ctx.mustBePositive ? 'maior que 0 até 1' : 'entre 0 e 1';
    return `Informe uma fração ${rangeHint}, ex.: 0,15 para 15% (faixa recomendada: ${minLabel} a ${maxLabel}).`;
  }
  if (ctx.mustBePositive) {
    return `Valor deve ser maior que zero (faixa recomendada: ${minLabel} a ${maxLabel}).`;
  }
  return `Valor não pode ser negativo (faixa recomendada: ${minLabel} a ${maxLabel}).`;
}
