import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../../data/parameters.json';
import { simulate } from '../../../lib/calc';
import type { SimulationParameters } from '../../../lib/types/parameters';
import {
  buildTcoComparisonOption,
  buildTcoComparisonTableAndSummary,
  type TcoAlternativeItem,
} from './tcoComparisonModel';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;
const ALTERNATIVES: TcoAlternativeItem[] = [
  { id: 'diesel', name: 'Diesel B15' },
  { id: 'gnv', name: 'GNV' },
  { id: 'biometano', name: 'Biometano' },
  { id: 'eletrico', name: 'Elétrico' },
];

describe('tcoComparisonModel.ts', () => {
  it('builds stacked bar table, summary, and option in total and perKm modes', () => {
    const params = structuredClone(defaultParams);
    const results = simulate(params);

    const totalTable = buildTcoComparisonTableAndSummary({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'total',
      horizonYears: 5,
      fleetSize: 1,
    });
    expect(totalTable.tableData.headers[5]).toBe('TCO Total (R$)');
    expect(totalTable.tableData.rows).toHaveLength(4);
    expect(totalTable.summaryText).toContain('GNV');

    const perKmTable = buildTcoComparisonTableAndSummary({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'perKm',
      horizonYears: 5,
      fleetSize: 1,
    });
    expect(perKmTable.tableData.headers[5]).toBe('Custo Nivelado (R$/km)');
    expect(perKmTable.tableData.rows[1][4]).toBe('—'); // GNV has zero ARLA

    const option = buildTcoComparisonOption({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'total',
      fleetSize: 1,
      isDark: false,
    });
    const series = option.series as Array<Record<string, unknown>>;
    expect(series).toHaveLength(4);
    expect(series.map((s) => s.name)).toEqual([
      'Investimento Líquido',
      'Combustível / Energia',
      'Manutenção & Pneus',
      'ARLA 32',
    ]);
    for (const s of series) {
      expect(s.emphasis).toBeUndefined();
    }

    const yAxis = option.yAxis as { axisLabel: { formatter: (v: number) => string } };
    expect(yAxis.axisLabel.formatter(2_500_000)).toBe('R$ 2,5M');
    expect(yAxis.axisLabel.formatter(45_000)).toBe('R$ 45k');
    expect(yAxis.axisLabel.formatter(500)).toBe('R$ 500');

    const totalTooltip = option.tooltip as {
      confine?: boolean;
      formatter: (p: unknown) => string;
    };
    expect(totalTooltip.confine).toBe(true);
    expect(totalTooltip.formatter([])).toBe('');
    const totalHtml = totalTooltip.formatter([
      {
        seriesName: 'Investimento Líquido',
        value: 500000,
        color: '#475569',
        name: 'Diesel B15',
      },
      { seriesName: 'ARLA 32', value: 0, color: '#8e5d7a', name: 'Diesel B15' },
      {
        seriesName: 'Combustível / Energia',
        value: 1200000,
        color: '#c27828',
        name: 'Diesel B15',
      },
    ]);
    expect(totalHtml).toContain('Diesel B15');
    expect(totalHtml).toContain('Investimento Líquido');
    expect(totalHtml).not.toContain('ARLA 32');
    expect(totalHtml).toContain('TCO Total');

    const perKmOption = buildTcoComparisonOption({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'perKm',
      fleetSize: 1,
      isDark: true,
    });
    const perKmYAxis = perKmOption.yAxis as {
      axisLabel: { formatter: (v: number) => string };
    };
    expect(perKmYAxis.axisLabel.formatter(3.5)).toBe('R$ 3,50');
    const perKmTooltip = perKmOption.tooltip as { formatter: (p: unknown) => string };
    const perKmHtml = perKmTooltip.formatter([
      { seriesName: 'Energia', value: 2.5, color: '#c27828', name: 'GNV' },
    ]);
    expect(perKmHtml).toContain('/km');
    expect(perKmHtml).toContain('Custo Nivelado');
  });

  it('adds Carga útil (capacidade) series and table column only when payload penalty is enabled', () => {
    const results = simulate(structuredClone(defaultParams), 1, {
      enabled: true,
      dieselPayloadKg: 30_000,
    });

    const table = buildTcoComparisonTableAndSummary({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'total',
      horizonYears: 5,
      fleetSize: 1,
    });
    expect(table.tableData.headers).toContain('Carga Útil (R$)');
    expect(table.tableData.rows[0][5]).toBe('—'); // Diesel has 0 payload penalty
    expect(table.tableData.rows[3][5]).not.toBe('—'); // BEV has -1,400 kg penalty

    const option = buildTcoComparisonOption({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'total',
      fleetSize: 1,
      isDark: false,
    });
    const series = option.series as Array<Record<string, unknown>>;
    expect(series).toHaveLength(5);
    expect(series[4].name).toBe('Carga útil');
    const media = option.media as Array<{ option: { grid?: { bottom?: number } } }>;
    expect(media[0].option.grid?.bottom).toBe(64);
  });

  it('formats bus fleet count consistently in summary and yAxis name', () => {
    const results = simulate(defaultParams, 20);
    const { summaryText } = buildTcoComparisonTableAndSummary({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'total',
      horizonYears: 10,
      fleetSize: 20,
      segment: 'bus',
    });
    expect(summaryText).toContain('20 ônibus');

    const option = buildTcoComparisonOption({
      results,
      alternatives: ALTERNATIVES,
      metricMode: 'total',
      fleetSize: 20,
      isDark: false,
      segment: 'bus',
    });
    const yAxis = option.yAxis as { name: string };
    expect(yAxis.name).toBe('R$ (20 ônibus)');
  });
});
