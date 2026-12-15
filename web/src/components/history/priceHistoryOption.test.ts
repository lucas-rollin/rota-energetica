import { describe, expect, it } from 'vitest';
import type { FuelSeries, PricesHistory } from '../../lib/types/prices';
import { indexPriceHistory } from './priceHistoryData';
import { buildPriceHistoryChartOption } from './priceHistoryOption';

const MOCK_DIESEL: FuelSeries = {
  source_id: 'P01',
  unit_nominal: 'R$/L',
  unit_energy: 'R$/MJ',
  series: [
    {
      week: '2026-W10',
      date: '2026-03-02',
      price_nominal: 6.2,
      price_mj: 0.1764,
      is_fallback: false,
    },
    {
      week: '2026-W11',
      date: '2026-03-09',
      price_nominal: 6.3,
      price_mj: 0.1792,
      is_fallback: true,
    },
  ],
};

const MOCK_GNV: FuelSeries = {
  source_id: 'P01',
  unit_nominal: 'R$/m³',
  unit_energy: 'R$/MJ',
  series: [
    {
      week: '2026-W10',
      date: '2026-03-02',
      price_nominal: 4.8,
      price_mj: 0.1304,
      is_fallback: false,
    },
    {
      week: '2026-W11',
      date: '2026-W11'.startsWith('2026') ? '2026-03-09' : '2026-03-09',
      price_nominal: 4.9,
      price_mj: 0.1331,
      is_fallback: false,
    },
  ],
};

const MOCK_ELETRICO: FuelSeries = {
  source_id: 'P06',
  unit_nominal: 'R$/kWh',
  unit_energy: 'R$/MJ',
  series: [
    {
      week: '2026-W10',
      date: '2026-03-02',
      price_nominal: 0.91,
      price_mj: 0.2528,
      is_fallback: false,
    },
    {
      week: '2026-W11',
      date: '2026-03-09',
      price_nominal: 0.92,
      price_mj: 0.2556,
      is_fallback: false,
    },
  ],
};

const MOCK_BRENT: FuelSeries = {
  source_id: 'P02',
  unit_nominal: 'US$/bbl',
  unit_energy: null,
  series: [
    { week: '2026-W10', date: '2026-03-02', price_nominal: 74.5, is_fallback: false },
    { week: '2026-W11', date: '2026-03-09', price_nominal: 76.0, is_fallback: false },
  ],
};

const MOCK_HISTORY: PricesHistory = {
  schema_version: 1,
  generated_at: '2026-12-03T12:00:00-03:00',
  reference_uf: 'SC',
  fuels: {
    diesel_s10: MOCK_DIESEL,
    gnv: MOCK_GNV,
    eletrico: MOCK_ELETRICO,
    brent: MOCK_BRENT,
  },
};

describe('buildPriceHistoryChartOption', () => {
  it('builds nominal option with Brent secondary axis and detached highlight markArea', () => {
    const indexed = indexPriceHistory(MOCK_HISTORY, 'recent', 'nominal');
    const option = buildPriceHistoryChartOption({
      indexed,
      unitMode: 'nominal',
      highlightWindow: {
        startWeek: '2026-W10',
        endWeek: '2026-W11',
        label: 'Janela Base (12 sem.)',
        isCustom: false,
      },
      dieselSeries: MOCK_DIESEL,
      gnvSeries: MOCK_GNV,
      eletricoSeries: MOCK_ELETRICO,
      brentSeries: MOCK_BRENT,
      dieselConsumption: 2.5,
      gnvConsumption: 2.3,
      eletricoEffectiveConsumption: 0.72,
      isDark: false,
    });

    const yAxis = option.yAxis as Array<{
      axisLabel: { formatter: (v: number) => string };
    }>;
    expect(yAxis).toHaveLength(2);
    expect(yAxis[0].axisLabel.formatter(6.5)).toBe('R$ 6,5');
    expect(yAxis[1].axisLabel.formatter(75)).toBe('US$ 75');

    const series = option.series as Array<{
      name: string;
      markArea?: { data: unknown[] };
    }>;
    expect(series.find((s) => s.name.startsWith('Diesel S10'))?.markArea).toBeUndefined();
    const highlightSeries = series.find((s) => s.name === '__baseline_highlight__');
    expect(highlightSeries?.markArea?.data).toHaveLength(1);
    const legend = option.legend as { data: string[] };
    expect(legend.data).not.toContain('__baseline_highlight__');
    expect(legend.data.some((n) => n.includes('Brent'))).toBe(true);
  });

  it('builds single-week markLine highlight, per_km and energy views, and pt-BR tooltip', () => {
    const indexed = indexPriceHistory(MOCK_HISTORY, 'recent', 'energy');
    const option = buildPriceHistoryChartOption({
      indexed,
      unitMode: 'energy',
      highlightWindow: {
        startWeek: '2026-W11',
        endWeek: '2026-W11',
        label: '2026-W11',
        isCustom: true,
      },
      dieselSeries: MOCK_DIESEL,
      gnvSeries: MOCK_GNV,
      dieselConsumption: 2.5,
      gnvConsumption: 2.3,
      eletricoEffectiveConsumption: 0.72,
      isDark: true,
    });

    const yAxis = option.yAxis as Array<{
      name: string;
      axisLabel: { formatter: (v: number) => string };
    }>;
    expect(yAxis).toHaveLength(1);
    expect(yAxis[0].name).toBe('Custo Energético (R$/MJ)');
    expect(yAxis[0].axisLabel.formatter(0.18)).toBe('R$ 0,18');

    const series = option.series as Array<{
      name: string;
      markLine?: { data: unknown[] };
    }>;
    expect(
      series.find((s) => s.name === '__baseline_highlight__')?.markLine?.data
    ).toHaveLength(1);

    const tooltip = option.tooltip as {
      confine?: boolean;
      formatter: (p: unknown) => string;
    };
    expect(tooltip.confine).toBe(true);
    const html = tooltip.formatter([
      {
        axisValue: '2026-W11',
        seriesName: 'Diesel S10 (R$/MJ)',
        value: 0.1792,
        color: '#8a5a36',
      },
      { axisValue: '2026-W11', seriesName: 'GNV (R$/MJ)', value: null, color: '#059669' },
    ]);
    expect(html).toContain('0,1792');
    expect(html).toContain('fallback nacional (BR)');
    expect(tooltip.formatter([])).toBe('');
  });

  it('computes per_km series accurately without eletrico when missing', () => {
    const indexed = indexPriceHistory(MOCK_HISTORY, 'recent', 'per_km');
    const option = buildPriceHistoryChartOption({
      indexed,
      unitMode: 'per_km',
      highlightWindow: null,
      dieselSeries: MOCK_DIESEL,
      gnvSeries: MOCK_GNV,
      dieselConsumption: 2.5,
      gnvConsumption: 2.3,
      eletricoEffectiveConsumption: 0.72,
      isDark: false,
    });

    const yAxis = option.yAxis as Array<{ name: string }>;
    expect(yAxis[0].name).toBe('Custo de Energia (R$/km)');
    const series = option.series as Array<{ name: string; data: Array<number | null> }>;
    expect(series).toHaveLength(2);
    expect(series[0].data[0]).toBeCloseTo(2.48, 3);
  });
});
