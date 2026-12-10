import React, { useMemo, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { AlternativeId, SimulationParameters } from '../../../lib/types/parameters';
import type { SimulationResults } from '../../../lib/types/scenario';
import {
  calculateYearlyCumulativeCosts,
  getDieselPaybackOutcomes,
} from '../../../lib/calc/payback';
import {
  BASE_CHART_GRID,
  BASE_CHART_LEGEND,
  getChartTheme,
  getNarrowChartMedia,
} from '../../../lib/theme/chartTheme';
import { FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
import { useDarkMode } from '../../../lib/theme/useDarkMode';
import { escapeHtml, formatCurrency, formatNumber } from '../../../lib/utils/format';
import { ChartContainer, type ChartTableData } from '../../common/ChartContainer';
import { useEChartsInstance } from '../../common/useEChartsInstance';

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  AriaComponent,
  SVGRenderer,
]);

interface PaybackTimelineChartProps {
  results: SimulationResults;
  params: SimulationParameters;
  fleetSize?: number;
}

const ALTERNATIVES: { id: AlternativeId; name: string; color: string }[] = [
  { id: 'diesel', name: FUEL_THEME.diesel.label, color: FUEL_THEME.diesel.hex },
  { id: 'gnv', name: 'GNV', color: FUEL_THEME.gnv.hex },
  { id: 'biometano', name: 'Biometano', color: FUEL_THEME.biometano.hex },
  { id: 'eletrico', name: 'Elétrico', color: FUEL_THEME.eletrico.hex },
];

export const PaybackTimelineChart: React.FC<PaybackTimelineChartProps> = ({
  results,
  params,
  fleetSize = 1,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const isDark = useDarkMode();

  const horizonYears = Math.max(1, Math.round(params.general.horizon_years.value));
  const dieselLabel = getDieselLabel(params.general.biodiesel_blend.value);
  const alternatives = useMemo(
    () =>
      ALTERNATIVES.map((alt) =>
        alt.id === 'diesel' ? { ...alt, name: dieselLabel } : alt
      ),
    [dieselLabel]
  );

  // Compute yearly cumulative costs (t = 0..h)
  const yearlyData = useMemo(
    () => calculateYearlyCumulativeCosts(results, params, fleetSize),
    [results, params, fleetSize]
  );

  // Compute crossover / payback estimates vs Diesel for all alternatives
  const paybackText = useMemo(() => {
    const outcomes = getDieselPaybackOutcomes(yearlyData, horizonYears, alternatives);
    const resaleYearLabel = horizonYears === 1 ? '1 ano' : `${horizonYears} anos`;

    if (outcomes.length > 0) {
      const parts = outcomes.map((outcome) =>
        outcome.mode === 'resale'
          ? `${outcome.name}: ${resaleYearLabel} com a revenda`
          : outcome.years === 0
            ? `${outcome.name}: sem sobrepreço inicial`
            : `${outcome.name}: ~${formatNumber(outcome.years, 1)} anos`
      );
      return `Ponto de equilíbrio (payback) frente ao Diesel — ${parts.join(' · ')}.`;
    }
    return `Ponto de equilíbrio (payback) frente ao Diesel — Nenhum supera o Diesel no horizonte de ${resaleYearLabel}.`;
  }, [yearlyData, horizonYears, alternatives]);

  // Table Data for accessibility
  const tableData: ChartTableData = useMemo(() => {
    const headers = ['Ano', dieselLabel, 'GNV', 'Biometano', 'Elétrico'];
    const rows = yearlyData.years.map((year) => {
      const yearLabel = year === 0 ? 'Ano 0 (Aquisição)' : `Fim do Ano ${year}`;
      return [
        yearLabel,
        formatCurrency(yearlyData.seriesData.diesel[year] ?? 0, 0),
        formatCurrency(yearlyData.seriesData.gnv[year] ?? 0, 0),
        formatCurrency(yearlyData.seriesData.biometano[year] ?? 0, 0),
        formatCurrency(yearlyData.seriesData.eletrico[year] ?? 0, 0),
      ];
    });
    rows.push([
      `Fim do Ano ${horizonYears} (após revenda / TCO)`,
      formatCurrency(yearlyData.postResaleTco.diesel ?? 0, 0),
      formatCurrency(yearlyData.postResaleTco.gnv ?? 0, 0),
      formatCurrency(yearlyData.postResaleTco.biometano ?? 0, 0),
      formatCurrency(yearlyData.postResaleTco.eletrico ?? 0, 0),
    ]);
    return { headers, rows };
  }, [yearlyData, horizonYears, dieselLabel]);

  const chartOption = useMemo<echarts.EChartsCoreOption>(() => {
    const series = alternatives.flatMap((alt) => [
      {
        id: alt.id,
        name: alt.name,
        type: 'line' as const,
        smooth: true,
        data: [...yearlyData.seriesData[alt.id], null],
        lineStyle: {
          width: alt.id === 'diesel' ? 3 : 2.5,
          color: alt.color,
        },
        itemStyle: {
          color: alt.color,
        },
        symbolSize: 6,
      },
      {
        id: `${alt.id}-resale`,
        name: alt.name,
        type: 'line' as const,
        smooth: false,
        data: [
          ...Array<number | null>(horizonYears).fill(null),
          yearlyData.seriesData[alt.id][horizonYears] ?? null,
          yearlyData.postResaleTco[alt.id] ?? null,
        ],
        lineStyle: {
          width: alt.id === 'diesel' ? 2.5 : 2,
          type: 'dashed' as const,
          color: alt.color,
        },
        itemStyle: {
          color: alt.color,
        },
        symbol: 'circle',
        symbolSize: 6,
      },
    ]);

    const { tooltipBg, tooltipBorder, tooltipText, axisBorder, gridLine } =
      getChartTheme(isDark);

    return {
      aria: {
        enabled: true,
        decal: {
          show: true,
        },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: { color: tooltipText },
        formatter: (params: unknown) => {
          const items = params as {
            seriesName: string;
            value: number | null | undefined;
            color: string;
            axisValue?: string;
            axisValueLabel: string;
          }[];
          if (!items || items.length === 0) return '';
          const rawAxis = items[0].axisValue ?? items[0].axisValueLabel;
          const isResale = rawAxis === 'resale' || items[0].axisValueLabel === 'Revenda';
          const heading = isResale
            ? `Fim do Ano ${horizonYears} (após revenda / TCO)`
            : rawAxis === '0'
              ? 'Ano 0 (Investimento Inicial)'
              : `Ano ${escapeHtml(rawAxis)}`;

          const seenSeries = new Set<string>();
          let html = `<div style="font-family: inherit; font-size: 12px; min-width: 170px;">`;
          html += `<div style="font-weight: bold; margin-bottom: 6px; border-bottom: 1px solid ${tooltipBorder}; padding-bottom: 4px;">${heading}</div>`;

          for (const item of items) {
            if (typeof item.value !== 'number' || !Number.isFinite(item.value)) continue;
            if (seenSeries.has(item.seriesName)) continue;
            seenSeries.add(item.seriesName);

            html += `<div style="display: flex; justify-content: space-between; gap: 12px; margin-bottom: 3px;">
              <span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background-color:${escapeHtml(item.color)};margin-right:6px;"></span>${escapeHtml(item.seriesName)}</span>
              <span style="font-weight: 600; font-family: monospace;">${escapeHtml(formatCurrency(item.value, 0))}</span>
            </div>`;
          }
          html += `</div>`;
          return html;
        },
      },
      legend: {
        ...BASE_CHART_LEGEND,
        data: alternatives.map((a) => a.name),
      },
      grid: BASE_CHART_GRID,
      xAxis: {
        type: 'category',
        data: [...yearlyData.years.map(String), 'resale'],
        axisLabel: {
          fontSize: 12,
          color: 'currentColor',
          formatter: (val: string) =>
            val === '0' ? '0' : val === 'resale' ? 'Revenda' : `${val}a`,
        },
        axisLine: {
          lineStyle: { color: axisBorder },
        },
      },
      yAxis: {
        type: 'value',
        name:
          fleetSize > 1
            ? `Custo Acumulado (R$, ${fleetSize} caminhões)`
            : 'Custo Acumulado (R$)',
        nameTextStyle: {
          fontSize: 11,
          color: 'currentColor',
        },
        axisLabel: {
          fontSize: 11,
          color: 'currentColor',
          formatter: (value: number) => {
            if (value >= 1_000_000) return `R$ ${(value / 1_000_000).toFixed(1)}M`;
            if (value >= 1_000) return `R$ ${(value / 1_000).toFixed(0)}k`;
            return `R$ ${value}`;
          },
        },
        splitLine: {
          lineStyle: {
            type: 'dashed',
            color: gridLine,
          },
        },
      },
      series,
      media: getNarrowChartMedia(11, 12),
    };
  }, [yearlyData, horizonYears, fleetSize, isDark, alternatives]);

  useEChartsInstance(chartRef, chartOption);

  return (
    <ChartContainer
      id="payback-timeline"
      title="Evolução dos Custos Acumulados e Payback"
      caption={paybackText}
      summaryText={paybackText}
      tableData={tableData}
    >
      <div
        ref={chartRef}
        className="h-76 w-full sm:h-80 md:h-84"
        role="img"
        aria-label="Gráfico de linhas mostrando a evolução cumulativa dos custos descontados (CAPEX, OPEX e dedução do valor residual na revenda final) e ponto de cruzamento de payback"
      />
    </ChartContainer>
  );
};
