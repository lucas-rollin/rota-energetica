import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../../data/parameters.json';
import { calculateTcoTornado } from '../../../lib/calc';
import type { SimulationParameters } from '../../../lib/types/parameters';
import {
  buildTornadoOption,
  buildTornadoTableAndSummary,
  describeBreakEven,
  formatDriverInput,
  formatSignedCurrency,
  getDriverLabel,
  TORNADO_HIGH_SERIES,
  TORNADO_LOW_SERIES,
} from './tcoSensitivityModel';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;
const labels = { alternativeName: 'Elétrico', dieselName: 'Diesel B15' };

describe('tcoSensitivityModel.ts', () => {
  it('formats driver labels, inputs and signed gaps', () => {
    const p = defaultParams;
    expect(getDriverLabel('altEnergyPrice', 'eletrico')).toBe('Preço da eletricidade');
    expect(getDriverLabel('altEnergyPrice', 'gnv')).toBe('Preço do GNV');
    expect(formatDriverInput('dieselPrice', 7.26, p, 'eletrico')).toMatch(/7,26\/L$/);
    expect(formatDriverInput('altEnergyPrice', 0.91, p, 'eletrico')).toMatch(/\/kWh$/);
    expect(formatDriverInput('annualDistance', 120000, p, 'eletrico')).toBe(
      '120.000 km/ano'
    );
    expect(formatDriverInput('altResidual', 0.35, p, 'eletrico')).toBe('35%');
    expect(formatDriverInput('discountRate', 0.1, p, 'eletrico')).toBe('10,0% a.a.');
    expect(formatDriverInput('altMaintenance', 0.5, p, 'eletrico')).toMatch(/\/km$/);
    expect(formatSignedCurrency(-1500)).toMatch(/^−R\$/);
    expect(formatSignedCurrency(1500)).toMatch(/^\+R\$/);
    expect(formatSignedCurrency(0.1)).not.toMatch(/^[+−]/);
  });

  it('builds the tornado table and summary', () => {
    const tornado = calculateTcoTornado(defaultParams, 'eletrico', 2);
    const { tableData, summaryText } = buildTornadoTableAndSummary({
      tornado,
      params: defaultParams,
      labels,
      horizonYears: 5,
    });
    expect(tableData.headers[0]).toBe('Premissa');
    expect(tableData.headers).toContain('Ponto de empate');
    expect(tableData.rows).toHaveLength(7);
    expect(tableData.rows[0][0]).toContain(
      getDriverLabel(tornado.drivers[0].id, 'eletrico')
    );
    const withBreakEven = tableData.rows.filter((r) => r[6] !== '—');
    expect(withBreakEven).toHaveLength(7);
    expect(summaryText).toContain('um fator por vez');
    expect(summaryText).toContain('frota de 2 caminhões');
    expect(summaryText).toContain('Maior influência');
  });

  it('describes break-evens, including unreachable ones', () => {
    const tornado = calculateTcoTornado(defaultParams, 'eletrico');
    const diesel = tornado.breakEvens[0];
    const text = describeBreakEven(diesel, defaultParams, 'eletrico');
    expect(text).toMatch(/^Preço do diesel (acima|abaixo) de R\$/);
    expect(
      describeBreakEven(
        {
          id: 'annualDistance',
          baseInput: 1,
          breakEvenInput: null,
          relativeChange: null,
          alternativeWinsWhen: null,
        },
        defaultParams,
        'eletrico'
      )
    ).toContain('sem ponto de empate');
    expect(
      describeBreakEven(
        {
          id: 'altResidual',
          baseInput: 0.35,
          breakEvenInput: null,
          relativeChange: null,
          alternativeWinsWhen: null,
        },
        defaultParams,
        'eletrico'
      )
    ).toContain('0% e 100%');
    expect(
      describeBreakEven(
        {
          id: 'discountRate',
          baseInput: 0.1,
          breakEvenInput: 0.145,
          relativeChange: 0.45,
          alternativeWinsWhen: 'below',
        },
        defaultParams,
        'eletrico'
      )
    ).toContain('p.p.');
  });

  it('builds a horizontal tornado option with parity and current-scenario lines', () => {
    const tornado = calculateTcoTornado(defaultParams, 'gnv');
    const option = buildTornadoOption({
      tornado,
      params: defaultParams,
      labels: { ...labels, alternativeName: 'GNV' },
      isDark: true,
    });
    const yAxis = option.yAxis as { type: string; inverse: boolean; data: string[] };
    expect(yAxis.type).toBe('category');
    expect(yAxis.inverse).toBe(true);
    expect(yAxis.data).toHaveLength(7);

    const xAxis = option.xAxis as {
      axisLabel: { hideOverlap?: boolean; formatter: (v: number) => string };
    };
    expect(xAxis.axisLabel.hideOverlap).toBe(true);
    expect(xAxis.axisLabel.formatter(-250_000)).toBe('−R$ 250k');
    expect(xAxis.axisLabel.formatter(1_500_000)).toBe('+R$ 1,5M');
    expect(xAxis.axisLabel.formatter(0)).toBe('R$ 0');

    const media = option.media as Array<{
      option: {
        xAxis?: {
          splitNumber?: number;
          axisLabel?: { hideOverlap?: boolean; formatter: (v: number) => string };
        };
      };
    }>;
    expect(media[0].option.xAxis?.splitNumber).toBe(3);
    expect(media[0].option.xAxis?.axisLabel?.hideOverlap).toBe(true);
    expect(media[0].option.xAxis?.axisLabel?.formatter(-250_000)).toBe('−250k');
    expect(media[0].option.xAxis?.axisLabel?.formatter(1_500_000)).toBe('+1,5M');
    expect(media[0].option.xAxis?.axisLabel?.formatter(0)).toBe('0');

    const series = option.series as Array<Record<string, unknown>>;
    expect(series.map((s) => s.name)).toEqual([TORNADO_LOW_SERIES, TORNADO_HIGH_SERIES]);
    const markLine = series[0].markLine as {
      data: Array<{ xAxis: number; label: { position?: string; show?: boolean } }>;
    };
    expect(markLine.data.map((d) => d.xAxis)).toEqual([0, tornado.baseGap]);
    // With yAxis.inverse = true, position 'start' places the parity label at the top
    expect(markLine.data[0].label.position).toBe('start');
    expect(markLine.data[1].label.show).toBe(false);
    const grid = option.grid as { top: number; bottom: number };
    expect(grid.top).toBeGreaterThanOrEqual(36);
    expect(grid.bottom).toBeGreaterThanOrEqual(52);

    const renderItem = series[0].renderItem as (
      p: unknown,
      api: {
        value: (dim: number) => number;
        coord: (v: [number, number]) => [number, number];
        size: (v: [number, number]) => [number, number];
      }
    ) => { type: string; shape: { x: number; width: number; height: number } };
    const rows = series[0].data as number[][];
    const rect = renderItem(
      {},
      {
        value: (dim) => rows[0][dim],
        coord: ([x, y]) => [x / 1000, y * 40],
        size: () => [0, 40],
      }
    );
    expect(rect.type).toBe('rect');
    expect(rect.shape.width).toBeGreaterThan(0);
    expect(rect.shape.height).toBeCloseTo(22.4, 5);

    const tooltip = option.tooltip as {
      confine?: boolean;
      formatter: (p: unknown) => string;
    };
    expect(tooltip.confine).toBe(true);
    expect(tooltip.formatter([])).toBe('');
    expect(tooltip.formatter([{ dataIndex: 99 }])).toBe('');
    const html = tooltip.formatter([{ dataIndex: 0 }]);
    expect(html).toContain('Atual:');
    expect(html).toContain('Baixo:');
    expect(html).toContain('Alto:');
    expect(html).toContain('Empate:');
    expect(html).toMatch(/inverte a vantagem/i);
    for (let i = 0; i < tornado.drivers.length; i++) {
      expect(tooltip.formatter([{ dataIndex: i }])).toContain('Empate:');
    }
  });
});
