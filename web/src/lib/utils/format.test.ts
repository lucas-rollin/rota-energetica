import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  formatCurrency,
  formatDeltaText,
  formatEditableDecimal,
  formatNumber,
  formatPercent,
  getDecimalPlaces,
  parseDecimalDraft,
  resolveStepDecimals,
  stepDecimalValue,
} from './format';

describe('format.ts', () => {
  it('formats numbers, currencies, and percentages in pt-BR with non-finite guards', () => {
    expect(formatNumber(1234.567, 2)).toBe('1.234,57');
    expect(formatNumber(Number.NaN)).toBe('-');

    expect(formatCurrency(1000, 0)).toMatch(/R\$\s?1\.000/);
    expect(formatCurrency(Number.POSITIVE_INFINITY)).toBe('R$ -');

    expect(formatPercent(12.34, 1, true)).toBe('+12,3%');
    expect(formatPercent(-5.6, 1, true)).toBe('-5,6%');
    expect(formatPercent(-5.6, 1, false)).toBe('5,6%');
    expect(formatPercent(0.0000001, 1, true)).toBe('0,0%');
    expect(formatPercent(-0.04, 1, true)).toBe('0,0%');
    expect(formatPercent(-0.4, 0, true)).toBe('0%');
    expect(formatPercent(Number.NaN)).toBe('-');
  });

  it('formats delta strings and escapes HTML special characters', () => {
    expect(formatDeltaText(0, 0, 'R$/km')).toBe('Referência');
    expect(formatDeltaText(1.5, 10.0, 'R$/km')).toBe('+10,0% (+1,50 R$/km)');
    expect(formatDeltaText(-2.0, -25.0)).toBe('-25,0% (-2,00)');

    expect(escapeHtml(`<script>"a"&'b'</script>`)).toBe(
      '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;'
    );
    expect(escapeHtml(null)).toBe('');
  });

  it('derives step-aligned decimal precision, formats comma inputs, and steps without min-anchoring drift', () => {
    expect(getDecimalPlaces(0.1)).toBe(1);
    expect(getDecimalPlaces(0.05)).toBe(2);
    expect(getDecimalPlaces(0.005)).toBe(3);
    expect(getDecimalPlaces(5000)).toBe(0);
    expect(getDecimalPlaces(1e-4)).toBe(4);

    // Step governs decimals while preserving finer stored values
    expect(resolveStepDecimals(0.05, 0.8)).toBe(2);
    expect(resolveStepDecimals(0.01, 0.1)).toBe(2);
    expect(resolveStepDecimals(0.005, 0.05)).toBe(3);
    expect(resolveStepDecimals(0.1, 2.5)).toBe(1);
    expect(resolveStepDecimals(0.5, 36.82)).toBe(2);
    expect(resolveStepDecimals(5000, 120000)).toBe(0);
    // IEEE-754 float noise from percentage scaling (e.g. 0.55 * 100, 0.14 * 100, 0.07 * 100) must not inflate decimals
    expect(resolveStepDecimals(5, 0.55 * 100)).toBe(0);
    expect(resolveStepDecimals(1, 0.14 * 100)).toBe(0);
    expect(resolveStepDecimals(0.5, 0.07 * 100)).toBe(1);
    expect(resolveStepDecimals(0.5, 0.145 * 100)).toBe(1);
    expect(formatEditableDecimal(0.55 * 100, resolveStepDecimals(5, 0.55 * 100))).toBe(
      '55'
    );
    expect(formatEditableDecimal(0.14 * 100, resolveStepDecimals(1, 0.14 * 100))).toBe(
      '14'
    );
    expect(formatEditableDecimal(0.07 * 100, resolveStepDecimals(0.5, 0.07 * 100))).toBe(
      '7,0'
    );

    expect(formatEditableDecimal(0.8, 2)).toBe('0,80');
    expect(formatEditableDecimal(0.05, 3)).toBe('0,050');
    expect(formatEditableDecimal(2.5, 1)).toBe('2,5');

    expect(parseDecimalDraft('2,55')).toBeCloseTo(2.55);
    expect(parseDecimalDraft('2.55')).toBeCloseTo(2.55);
    expect(Number.isNaN(parseDecimalDraft(''))).toBe(true);
    expect(Number.isNaN(parseDecimalDraft('-'))).toBe(true);

    // Stepping from 2.5 with step 0.1 and min 0.05 must step to 2.6 / 2.4 (not 2.55 / 2.45)
    expect(stepDecimalValue(2.5, 0.1, 1, 0.05)).toBe(2.6);
    expect(stepDecimalValue(2.5, -0.1, 1, 0.05)).toBe(2.4);
    // Stepping from 4.93 with step 0.05 and min 0.01 must step cleanly by 0.05
    expect(stepDecimalValue(4.93, 0.05, 2, 0.01)).toBe(4.98);
    expect(stepDecimalValue(4.93, -0.05, 2, 0.01)).toBe(4.88);
    // Stepping 0.80 -> 0.85 -> 0.90 avoids float drift
    expect(stepDecimalValue(0.8, 0.05, 2, 0.05)).toBe(0.85);
    expect(stepDecimalValue(0.85, 0.05, 2, 0.05)).toBe(0.9);
  });
});
