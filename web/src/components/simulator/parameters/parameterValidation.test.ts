import { describe, expect, it } from 'vitest';
import type { ParameterItem } from '../../../lib/types/parameters';
import {
  getInvalidDraftMessage,
  getParameterOutOfBounds,
  getParameterValidationContext,
  isAcceptableParameterValue,
  parseParameterDraft,
} from './parameterValidation';

function makeItem(overrides: Partial<ParameterItem> = {}): ParameterItem {
  return {
    value: 3.0,
    unit: 'km/L',
    badge: 'Primária',
    source_id: 'V01',
    min: 1.5,
    max: 6.0,
    step: 0.1,
    notes: '',
    ...overrides,
  };
}

describe('parameterValidation', () => {
  it('enforces strictly positive values when mustBePositive is set', () => {
    const ctx = getParameterValidationContext(makeItem(), true);
    expect(ctx.hasHardLimit).toBe(true);
    expect(isAcceptableParameterValue(0, ctx)).toBe(false);
    expect(isAcceptableParameterValue(-3, ctx)).toBe(false);
    expect(isAcceptableParameterValue(Number.NaN, ctx)).toBe(false);
    expect(isAcceptableParameterValue(2.5, ctx)).toBe(true);
    expect(getInvalidDraftMessage(ctx)).toMatch(/Valor deve ser maior que zero/);
  });

  it('allows zero for non-negative parameters without mustBePositive', () => {
    const ctx = getParameterValidationContext(
      makeItem({ value: 12, unit: 'gCO₂eq/MJ', min: 0, max: 100 }),
      false
    );
    expect(ctx.isSigned).toBe(false);
    expect(ctx.hasHardLimit).toBe(true);
    expect(isAcceptableParameterValue(0, ctx)).toBe(true);
    expect(isAcceptableParameterValue(-10, ctx)).toBe(false);
    expect(getInvalidDraftMessage(ctx)).toMatch(/Valor não pode ser negativo/);
  });

  it('permits negative values for signed parameters (e.g. negative carbon intensity)', () => {
    const ctx = getParameterValidationContext(
      makeItem({ value: -10, unit: 'gCO₂eq/MJ', min: -50, max: 100 }),
      false
    );
    expect(ctx.isSigned).toBe(true);
    expect(ctx.hasHardLimit).toBe(false);
    expect(isAcceptableParameterValue(-10, ctx)).toBe(true);
  });

  it('bounds fraction and L/L parameters to [0, 1]', () => {
    const discountCtx = getParameterValidationContext(
      makeItem({ value: 0.12, unit: 'fração/ano', min: 0, max: 0.3 }),
      false
    );
    expect(discountCtx.isFraction).toBe(true);
    expect(isAcceptableParameterValue(0, discountCtx)).toBe(true);
    expect(isAcceptableParameterValue(1, discountCtx)).toBe(true);
    expect(isAcceptableParameterValue(1.5, discountCtx)).toBe(false);
    expect(isAcceptableParameterValue(-0.1, discountCtx)).toBe(false);
    expect(getInvalidDraftMessage(discountCtx)).toMatch(/Informe uma fração entre 0 e 1/);

    const positiveFractionCtx = getParameterValidationContext(
      makeItem({ value: 0.15, unit: 'L/L', min: 0.05, max: 0.5 }),
      true
    );
    expect(isAcceptableParameterValue(0, positiveFractionCtx)).toBe(false);
    expect(getInvalidDraftMessage(positiveFractionCtx)).toMatch(/maior que 0 até 1/);
  });

  it('parses pt-BR comma decimals and detects out-of-bounds values', () => {
    expect(parseParameterDraft('3,45')).toBeCloseTo(3.45);
    expect(getParameterOutOfBounds(makeItem({ value: 1.0, min: 1.5, max: 6.0 }))).toBe(
      'below'
    );
    expect(getParameterOutOfBounds(makeItem({ value: 7.0, min: 1.5, max: 6.0 }))).toBe(
      'above'
    );
    expect(
      getParameterOutOfBounds(makeItem({ value: 3.0, min: 1.5, max: 6.0 }))
    ).toBeNull();
  });
});
