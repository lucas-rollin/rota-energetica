import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../../data/parameters.json';
import {
  calculateYearlyCumulativeCosts,
  getPaybackMarkerPoints,
  simulate,
} from '../../../lib/calc';
import { FUEL_THEME } from '../../../lib/theme/fuels';
import type { SimulationParameters } from '../../../lib/types/parameters';
import { formatNumber } from '../../../lib/utils/format';
import {
  buildPaybackTimelineOption,
  type PaybackAlternativeItem,
} from './paybackTimelineOption';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;
const ALTERNATIVES: PaybackAlternativeItem[] = [
  { id: 'diesel', name: 'Diesel B15', color: FUEL_THEME.diesel.hex },
  { id: 'gnv', name: 'GNV', color: FUEL_THEME.gnv.hex },
  { id: 'biometano', name: 'Biometano', color: FUEL_THEME.biometano.hex },
  { id: 'eletrico', name: 'Elétrico', color: FUEL_THEME.eletrico.hex },
];

describe('paybackTimelineOption.ts', () => {
  it('uses continuous value xAxis and places operational and resale markPoint pins matching getPaybackMarkerPoints', () => {
    const params = structuredClone(defaultParams);
    const results = simulate(params);
    const horizonYears = Math.round(params.general.horizon_years.value);
    const yearlyData = calculateYearlyCumulativeCosts(results, params, 1);
    const expectedMarkers = getPaybackMarkerPoints(
      yearlyData,
      horizonYears,
      ALTERNATIVES
    );

    const option = buildPaybackTimelineOption({
      yearlyData,
      horizonYears,
      fleetSize: 1,
      alternatives: ALTERNATIVES,
      isDark: false,
    });

    const xAxis = option.xAxis as {
      type: string;
      min: number;
      max: number;
      axisLabel: { formatter: (v: number) => string };
    };
    expect(xAxis.type).toBe('value');
    expect(xAxis.min).toBe(0);
    expect(xAxis.max).toBe(horizonYears + 1);
    expect(xAxis.axisLabel.formatter(0)).toBe('0');
    expect(xAxis.axisLabel.formatter(3)).toBe('3a');
    expect(xAxis.axisLabel.formatter(horizonYears + 1)).toBe('Revenda');

    const series = option.series as Array<Record<string, unknown>>;
    const byId = (id: string) => series.find((s) => s.id === id)!;

    for (const marker of expectedMarkers) {
      if (marker.mode === 'operational') {
        const opMark = byId(marker.id).markPoint as {
          label: { formatter: string };
          data: Array<{ coord: [number, number] }>;
        };
        expect(opMark).toBeDefined();
        expect(opMark.data[0].coord[0]).toBeCloseTo(marker.x, 6);
        expect(opMark.data[0].coord[1]).toBeCloseTo(marker.y, 4);
        expect(opMark.label.formatter).toContain(`${formatNumber(marker.years, 1)}a`);
        expect(byId(`${marker.id}-resale`).markPoint).toBeUndefined();
      } else {
        expect(byId(marker.id).markPoint).toBeUndefined();
        const resaleMark = byId(`${marker.id}-resale`).markPoint as {
          symbol: string;
          label: { formatter: string; position: string };
          data: Array<{ coord: [number, number] }>;
        };
        expect(resaleMark).toBeDefined();
        expect(resaleMark.symbol).toBe('diamond');
        expect(resaleMark.label.formatter).toContain('Revenda');
        expect(resaleMark.label.position).toBe('left');
        expect(resaleMark.data[0].coord[0]).toBe(horizonYears + 1);
        expect(resaleMark.data[0].coord[1]).toBeCloseTo(marker.y, 4);
      }
    }

    expect(byId('diesel').markPoint).toBeUndefined();

    const yAxis = option.yAxis as { axisLabel: { formatter: (v: number) => string } };
    expect(yAxis.axisLabel.formatter(2_500_000)).toBe('R$ 2,5M');
    expect(yAxis.axisLabel.formatter(45_000)).toBe('R$ 45k');
    expect(yAxis.axisLabel.formatter(500)).toBe('R$ 500');

    // Tooltip handles empty, Ano 0, intermediate years, and Revenda
    const tooltip = option.tooltip as {
      confine?: boolean;
      formatter: (p: unknown) => string;
    };
    expect(tooltip.confine).toBe(true);
    expect(tooltip.formatter([])).toBe('');
    expect(
      tooltip.formatter([
        { seriesName: 'Diesel B15', value: [0, 850000], color: '#57534e' },
      ])
    ).toContain('Ano 0 (Investimento Inicial)');
    expect(
      tooltip.formatter([{ seriesName: 'GNV', value: [2, 1653848], color: '#4f46e5' }])
    ).toContain('Ano 2');
    expect(
      tooltip.formatter([
        {
          seriesName: 'Elétrico',
          value: [horizonYears + 1, results.eletrico.tco],
          color: '#0284c7',
        },
      ])
    ).toContain(`Fim do Ano ${horizonYears} (após revenda / TCO)`);
  });

  it('staggers nearby operational markers even when index 0 sits at the left edge', () => {
    const option = buildPaybackTimelineOption({
      yearlyData: {
        years: [0, 1, 2, 3, 4, 5],
        seriesData: {
          diesel: [1000, 1400, 1800, 2200, 2600, 3000],
          gnv: [900, 1250, 1600, 1950, 2300, 2650], // x = 0 -> right
          biometano: [1200, 1500, 1800, 2100, 2400, 2700], // x = 2.0 -> top
          eletrico: [1220, 1515, 1810, 2105, 2400, 2695], // x = ~2.09 -> bottom (must not collide with biometano)
        },
        postResaleTco: { diesel: 2800, gnv: 2400, biometano: 2500, eletrico: 2450 },
      },
      horizonYears: 5,
      fleetSize: 2,
      alternatives: ALTERNATIVES,
      isDark: true,
    });

    const series = option.series as Array<Record<string, unknown>>;
    const byId = (id: string) => series.find((s) => s.id === id)!;

    const gnvMark = byId('gnv').markPoint as {
      label: { position: string; formatter: string };
    };
    const bioMark = byId('biometano').markPoint as { label: { position: string } };
    const elecMark = byId('eletrico').markPoint as { label: { position: string } };

    expect(gnvMark.label.position).toBe('right');
    expect(gnvMark.label.formatter).toBe('0a');
    expect(bioMark.label.position).toBe('top');
    expect(elecMark.label.position).toBe('bottom');
  });

  it('staggers vertical offsets and disambiguates labels when multiple alternatives win at resale', () => {
    const option = buildPaybackTimelineOption({
      yearlyData: {
        years: [0, 1, 2, 3],
        seriesData: {
          diesel: [1000, 1400, 1800, 2200],
          gnv: [1200, 1550, 1900, 2250], // no operational crossover, wins at resale
          biometano: [1250, 1580, 1910, 2240], // no operational crossover, wins at resale near GNV
          eletrico: [1300, 1650, 2000, 2350], // loses even after resale
        },
        postResaleTco: { diesel: 2000, gnv: 1850, biometano: 1830, eletrico: 2050 },
      },
      horizonYears: 3,
      fleetSize: 1,
      alternatives: ALTERNATIVES,
      isDark: false,
    });

    const series = option.series as Array<Record<string, unknown>>;
    const byId = (id: string) => series.find((s) => s.id === id)!;

    const gnvResale = byId('gnv-resale').markPoint as {
      label: { formatter: string; offset?: [number, number] };
    };
    const bioResale = byId('biometano-resale').markPoint as {
      label: { formatter: string; offset?: [number, number] };
    };

    expect(gnvResale.label.formatter).toBe('GNV · Revenda');
    expect(bioResale.label.formatter).toBe('Biometano · Revenda');
    expect(gnvResale.label.offset).toEqual([0, -11]);
    expect(bioResale.label.offset).toEqual([0, 11]);
  });

  it('enables hideOverlap with endpoint labels and formats bus fleet count on y-axis at 10y horizon', () => {
    const years = Array.from({ length: 11 }, (_, i) => i);
    const option = buildPaybackTimelineOption({
      yearlyData: {
        years,
        seriesData: {
          diesel: years.map((y) => 750_000 + y * 250_000),
          gnv: years.map((y) => 1_050_000 + y * 200_000),
          biometano: years.map((y) => 1_050_000 + y * 260_000),
          eletrico: years.map((y) => 2_500_000 + y * 120_000),
        },
        postResaleTco: {
          diesel: 2_824_650,
          gnv: 2_701_619,
          biometano: 3_132_394,
          eletrico: 3_313_973,
        },
      },
      horizonYears: 10,
      fleetSize: 20,
      segment: 'bus',
      alternatives: ALTERNATIVES,
      isDark: false,
    });

    const xAxis = option.xAxis as {
      axisLabel: {
        hideOverlap?: boolean;
        showMinLabel?: boolean;
        showMaxLabel?: boolean;
      };
    };
    expect(xAxis.axisLabel.hideOverlap).toBe(true);
    expect(xAxis.axisLabel.showMinLabel).toBe(true);
    expect(xAxis.axisLabel.showMaxLabel).toBe(true);

    const yAxis = option.yAxis as { name: string };
    expect(yAxis.name).toBe('Custo Acumulado (R$, 20 ônibus)');
  });
});
