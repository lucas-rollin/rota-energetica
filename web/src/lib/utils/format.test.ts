import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  formatCurrency,
  formatDeltaText,
  formatNumber,
  formatPercent,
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
});
