import type * as echarts from 'echarts/core';
import type { LineSeriesOption } from 'echarts/charts';
import type { FuelSeries, PricePoint } from '../../lib/types/prices';
import {
  BASE_CHART_GRID,
  BASE_CHART_LEGEND,
  getBaseTooltipOptions,
  getChartTheme,
  getNarrowChartMedia,
} from '../../lib/theme/chartTheme';
import { getFuelHex } from '../../lib/theme/fuels';
import { escapeHtml, formatNumber } from '../../lib/utils/format';
import {
  toCostPerKm,
  type HighlightWindow,
  type IndexedPriceHistory,
  type UnitMode,
} from './priceHistoryData';

interface BuildPriceHistoryOptionInput {
  indexed: IndexedPriceHistory;
  unitMode: UnitMode;
  highlightWindow: HighlightWindow | null;
  dieselSeries?: FuelSeries;
  gnvSeries?: FuelSeries;
  eletricoSeries?: FuelSeries;
  brentSeries?: FuelSeries;
  dieselConsumption: number;
  gnvConsumption: number;
  eletricoEffectiveConsumption: number;
  isDark: boolean;
}

function mapSeriesValues(
  weeks: string[],
  pointMap: Map<string, PricePoint>,
  unitMode: UnitMode,
  effectiveConsumption: number
): (number | null)[] {
  return weeks.map((w) => {
    const pt = pointMap.get(w);
    if (!pt) return null;
    if (unitMode === 'nominal') return pt.price_nominal;
    if (unitMode === 'per_km') return toCostPerKm(pt.price_nominal, effectiveConsumption);
    return pt.price_mj ?? null;
  });
}

export function buildPriceHistoryChartOption({
  indexed,
  unitMode,
  highlightWindow,
  dieselSeries,
  gnvSeries,
  eletricoSeries,
  brentSeries,
  dieselConsumption,
  gnvConsumption,
  eletricoEffectiveConsumption,
  isDark,
}: BuildPriceHistoryOptionInput): echarts.EChartsCoreOption {
  const { weeks, dieselMap, gnvMap, eletricoMap, brentMap } = indexed;

  const dieselData = mapSeriesValues(weeks, dieselMap, unitMode, dieselConsumption);
  const gnvData = mapSeriesValues(weeks, gnvMap, unitMode, gnvConsumption);
  const eletricoData = mapSeriesValues(
    weeks,
    eletricoMap,
    unitMode,
    eletricoEffectiveConsumption
  );
  const brentData = weeks.map((w) => brentMap.get(w)?.price_nominal ?? null);

  type MarkAreaData = NonNullable<NonNullable<LineSeriesOption['markArea']>['data']>;
  type MarkLineData = NonNullable<NonNullable<LineSeriesOption['markLine']>['data']>;
  const isSingleWeekHighlight =
    highlightWindow !== null &&
    highlightWindow.startWeek === highlightWindow.endWeek &&
    weeks.includes(highlightWindow.startWeek);

  const markAreaData: MarkAreaData =
    highlightWindow &&
    !isSingleWeekHighlight &&
    weeks.includes(highlightWindow.startWeek) &&
    weeks.includes(highlightWindow.endWeek)
      ? [
          [
            { name: highlightWindow.label, xAxis: highlightWindow.startWeek },
            { xAxis: highlightWindow.endWeek },
          ],
        ]
      : [];

  const markLineData: MarkLineData =
    highlightWindow && isSingleWeekHighlight
      ? [{ name: highlightWindow.label, xAxis: highlightWindow.startWeek }]
      : [];

  const chartTheme = getChartTheme(isDark);
  const { tooltipBorder, axisBorder, gridLine } = chartTheme;
  const dieselColor = getFuelHex('diesel', isDark);
  const gnvColor = getFuelHex('gnv', isDark);
  const eletricoColor = getFuelHex('eletrico', isDark);

  const unitSuffix = (nominalUnit: string) =>
    unitMode === 'nominal' ? nominalUnit : unitMode === 'per_km' ? 'R$/km' : 'R$/MJ';

  const seriesList: LineSeriesOption[] = [
    {
      name: `Diesel S10 (${unitSuffix(dieselSeries?.unit_nominal ?? 'R$/L')})`,
      type: 'line',
      yAxisIndex: 0,
      data: dieselData,
      showSymbol: false,
      smooth: false,
      lineStyle: { width: 2.2, color: dieselColor },
      itemStyle: { color: dieselColor },
    },
    {
      name: `GNV (${unitSuffix(gnvSeries?.unit_nominal ?? 'R$/m³')})`,
      type: 'line',
      yAxisIndex: 0,
      data: gnvData,
      showSymbol: false,
      smooth: false,
      lineStyle: { width: 2.2, color: gnvColor },
      itemStyle: { color: gnvColor },
    },
  ];

  if (eletricoSeries?.series.length) {
    seriesList.push({
      name: `Elétrico (${unitSuffix(eletricoSeries.unit_nominal ?? 'R$/kWh')})`,
      type: 'line',
      step: 'end',
      yAxisIndex: 0,
      data: eletricoData,
      showSymbol: false,
      smooth: false,
      lineStyle: { width: 2.2, color: eletricoColor },
      itemStyle: { color: eletricoColor },
    });
  }

  if (unitMode === 'nominal') {
    seriesList.push({
      name: `Petróleo Brent (${brentSeries?.unit_nominal ?? 'US$/bbl'})`,
      type: 'line',
      yAxisIndex: 1,
      data: brentData,
      showSymbol: false,
      smooth: false,
      lineStyle: { width: 1.8, type: 'dashed', color: chartTheme.brentLine },
      itemStyle: { color: chartTheme.brentLine },
    });
  }

  const legendNames = seriesList.map((s) => s.name as string);
  if (markAreaData.length > 0 || markLineData.length > 0) {
    seriesList.push({
      name: '__baseline_highlight__',
      type: 'line',
      yAxisIndex: 0,
      data: [],
      silent: true,
      showSymbol: false,
      legendHoverLink: false,
      tooltip: { show: false },
      markArea:
        markAreaData.length > 0
          ? {
              silent: true,
              itemStyle: { color: chartTheme.baselineAreaFill },
              label: {
                show: true,
                position: 'insideTop',
                fontSize: 10,
                color: chartTheme.baselineAreaText,
              },
              data: markAreaData,
            }
          : undefined,
      markLine:
        markLineData.length > 0
          ? {
              silent: true,
              symbol: ['none', 'none'],
              lineStyle: {
                color: chartTheme.baselineAreaText,
                width: 1.8,
                type: 'dashed',
              },
              label: {
                show: true,
                position: 'insideEndTop',
                formatter: '{b}',
                fontSize: 10,
                color: chartTheme.baselineAreaText,
              },
              data: markLineData,
            }
          : undefined,
    });
  }

  return {
    aria: { enabled: true },
    tooltip: {
      ...getBaseTooltipOptions(chartTheme),
      trigger: 'axis',
      formatter: (params: unknown) => {
        const items = params as {
          axisValue: string;
          seriesName: string;
          value: number | null;
          color: string;
        }[];
        if (!items || items.length === 0) return '';
        const week = items[0].axisValue;
        const dPt = dieselMap.get(week);
        const gPt = gnvMap.get(week);
        const ePt = eletricoMap.get(week);
        const bPt = brentMap.get(week);
        const refDate = dPt?.date ?? gPt?.date ?? ePt?.date ?? bPt?.date ?? '';
        const hasFallback = Boolean(dPt?.is_fallback || gPt?.is_fallback);

        let html = `<div style="font-family: inherit; font-size: 12px; min-width: min(195px, 100%);">`;
        html += `<div style="font-weight: bold; margin-bottom: 4px; border-bottom: 1px solid ${tooltipBorder}; padding-bottom: 4px;">${escapeHtml(week)}${refDate ? ` (${escapeHtml(refDate)})` : ''}</div>`;
        for (const item of items) {
          if (item.value === null || item.value === undefined) continue;
          const dec = unitMode === 'energy' ? 4 : 2;
          html += `<div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:2px 10px; margin-bottom:2px;">
            <span style="min-width:0;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:${escapeHtml(item.color)};margin-right:6px;"></span>${escapeHtml(item.seriesName)}</span>
            <span style="font-family:monospace; font-weight:600; white-space:nowrap; flex-shrink:0;">${escapeHtml(formatNumber(item.value, dec))}</span>
          </div>`;
        }
        if (hasFallback) {
          html += `<div style="margin-top:4px; font-size:11px; color:${chartTheme.warningText};">⚠ Semana com fallback nacional (BR)</div>`;
        }
        html += `</div>`;
        return html;
      },
    },
    legend: {
      ...BASE_CHART_LEGEND,
      data: legendNames,
    },
    grid: BASE_CHART_GRID,
    xAxis: {
      type: 'category',
      data: weeks,
      axisLabel: { fontSize: 11, color: 'currentColor' },
      axisLine: { lineStyle: { color: axisBorder } },
    },
    yAxis:
      unitMode === 'nominal'
        ? [
            {
              type: 'value',
              name: 'R$/L · R$/m³ · R$/kWh',
              nameTextStyle: { fontSize: 11, color: 'currentColor' },
              axisLabel: {
                fontSize: 11,
                color: 'currentColor',
                formatter: (v: number) => `R$ ${formatNumber(v, 1)}`,
              },
              splitLine: { lineStyle: { type: 'dashed', color: gridLine } },
            },
            {
              type: 'value',
              name: 'Brent (US$/bbl)',
              nameTextStyle: { fontSize: 11, color: 'currentColor' },
              axisLabel: {
                fontSize: 11,
                color: 'currentColor',
                formatter: (v: number) => `US$ ${formatNumber(v, 0)}`,
              },
              splitLine: { show: false },
            },
          ]
        : [
            {
              type: 'value',
              name:
                unitMode === 'per_km'
                  ? 'Custo de Energia (R$/km)'
                  : 'Custo Energético (R$/MJ)',
              nameTextStyle: { fontSize: 11, color: 'currentColor' },
              axisLabel: {
                fontSize: 11,
                color: 'currentColor',
                formatter: (v: number) => `R$ ${formatNumber(v, 2)}`,
              },
              splitLine: { lineStyle: { type: 'dashed', color: gridLine } },
            },
          ],
    series: seriesList,
    media: getNarrowChartMedia(10, 11),
  };
}
