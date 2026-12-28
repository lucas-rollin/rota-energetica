import type * as echarts from 'echarts/core';
import {
  getPaybackMarkerPoints,
  type PaybackMarkerPoint,
  type YearlyCumulativeCosts,
} from '../../../lib/calc/payback';
import {
  BASE_CHART_GRID,
  BASE_CHART_LEGEND,
  getBaseTooltipOptions,
  getChartTheme,
  getNarrowChartMedia,
} from '../../../lib/theme/chartTheme';
import { formatFleetCount } from '../../../lib/theme/segments';
import type { AlternativeId, VehicleSegmentId } from '../../../lib/types/parameters';
import { escapeHtml, formatCurrency, formatNumber } from '../../../lib/utils/format';

export interface PaybackAlternativeItem {
  id: AlternativeId;
  name: string;
  color: string;
}

export interface BuildPaybackTimelineOptionInput {
  yearlyData: YearlyCumulativeCosts;
  horizonYears: number;
  fleetSize: number;
  alternatives: readonly PaybackAlternativeItem[];
  isDark: boolean;
  segment?: VehicleSegmentId;
}

function formatMarkerLabel(marker: PaybackMarkerPoint, multiResale: boolean): string {
  if (marker.mode === 'resale') {
    return multiResale ? `${marker.name} · Revenda` : 'Revenda';
  }
  return marker.years === 0 ? '0a' : `~${formatNumber(marker.years, 1)}a`;
}

function resolveOperationalLabelPositions(
  operationalMarkers: readonly PaybackMarkerPoint[],
  horizonYears: number
): Map<AlternativeId, 'top' | 'bottom' | 'right'> {
  const positions = new Map<AlternativeId, 'top' | 'bottom' | 'right'>();
  const leftEdge = Math.max(0.25, horizonYears * 0.08);
  const crowdGap = Math.max(0.5, horizonYears * 0.16);

  const interior: PaybackMarkerPoint[] = [];
  for (const m of operationalMarkers) {
    if (m.x < leftEdge) {
      positions.set(m.id, 'right');
    } else {
      interior.push(m);
    }
  }

  interior.sort((a, b) => a.x - b.x);
  let prevX: number | null = null;
  let prevPos: 'top' | 'bottom' = 'top';

  for (const m of interior) {
    const pos: 'top' | 'bottom' =
      prevX !== null && m.x - prevX < crowdGap
        ? prevPos === 'top'
          ? 'bottom'
          : 'top'
        : 'top';
    positions.set(m.id, pos);
    prevX = m.x;
    prevPos = pos;
  }

  return positions;
}

function resolveResaleLabelOffsets(
  resaleMarkers: readonly PaybackMarkerPoint[]
): Map<AlternativeId, [number, number]> {
  const offsets = new Map<AlternativeId, [number, number]>();
  if (resaleMarkers.length <= 1) return offsets;

  // Higher y renders higher on the chart (smaller screen y), so sort descending
  const sorted = [...resaleMarkers].sort((a, b) => b.y - a.y);
  const maxY = Math.max(...sorted.map((m) => Math.abs(m.y)), 1);
  const crowdThreshold = maxY * 0.08;

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const closeAbove = i > 0 && sorted[i - 1].y - curr.y < crowdThreshold;
    const closeBelow = i < sorted.length - 1 && curr.y - sorted[i + 1].y < crowdThreshold;

    if (closeAbove && !closeBelow) {
      offsets.set(curr.id, [0, 11]);
    } else if (closeBelow && !closeAbove) {
      offsets.set(curr.id, [0, -11]);
    } else {
      offsets.set(curr.id, [0, 0]);
    }
  }

  return offsets;
}

export function buildPaybackTimelineOption({
  yearlyData,
  horizonYears,
  fleetSize,
  alternatives,
  isDark,
  segment = 'truck',
}: BuildPaybackTimelineOptionInput): echarts.EChartsCoreOption {
  const chartTheme = getChartTheme(isDark);
  const { tooltipBg, tooltipBorder, tooltipText, axisBorder, gridLine } = chartTheme;

  const markerPoints = getPaybackMarkerPoints(yearlyData, horizonYears, alternatives);
  const operationalMarkers = markerPoints.filter((m) => m.mode === 'operational');
  const resaleMarkers = markerPoints.filter((m) => m.mode === 'resale');
  const opLabelPositions = resolveOperationalLabelPositions(
    operationalMarkers,
    horizonYears
  );
  const resaleLabelOffsets = resolveResaleLabelOffsets(resaleMarkers);
  const multiResale = resaleMarkers.length > 1;
  const markerByAlt = new Map(markerPoints.map((m) => [m.id, m]));

  const series = alternatives.flatMap((alt) => {
    const marker = markerByAlt.get(alt.id);
    const operationalPoints = (yearlyData.seriesData[alt.id] ?? []).map(
      (y, t): [number, number] => [t, y]
    );
    const terminalOperational = yearlyData.seriesData[alt.id]?.[horizonYears];
    const terminalResale = yearlyData.postResaleTco[alt.id];
    const resalePoints: [number, number][] =
      typeof terminalOperational === 'number' && typeof terminalResale === 'number'
        ? [
            [horizonYears, terminalOperational],
            [horizonYears + 1, terminalResale],
          ]
        : [];

    const makeMarkPoint = (
      m: PaybackMarkerPoint,
      symbol: 'circle' | 'diamond',
      symbolSize: number,
      position: 'top' | 'bottom' | 'right' | 'left',
      offset?: [number, number]
    ) => ({
      silent: true,
      symbol,
      symbolSize,
      itemStyle: {
        color: alt.color,
        borderColor: tooltipBg,
        borderWidth: 2,
      },
      label: {
        show: true,
        position,
        distance: 6,
        ...(offset ? { offset } : {}),
        formatter: formatMarkerLabel(m, multiResale),
        fontSize: 10.5,
        fontWeight: 600,
        color: tooltipText,
        backgroundColor: tooltipBg,
        borderColor: alt.color,
        borderWidth: 1,
        borderRadius: 4,
        padding: [2, 5],
      },
      data: [{ name: m.name, coord: [m.x, m.y] }],
    });

    const opMarkPoint =
      marker && marker.mode === 'operational'
        ? makeMarkPoint(marker, 'circle', 9, opLabelPositions.get(marker.id) ?? 'top')
        : undefined;

    const resaleMarkPoint =
      marker && marker.mode === 'resale'
        ? makeMarkPoint(marker, 'diamond', 10, 'left', resaleLabelOffsets.get(marker.id))
        : undefined;

    return [
      {
        id: alt.id,
        name: alt.name,
        type: 'line' as const,
        smooth: true,
        data: operationalPoints,
        lineStyle: {
          width: alt.id === 'diesel' ? 3 : 2.5,
          color: alt.color,
        },
        itemStyle: {
          color: alt.color,
        },
        symbolSize: 6,
        markPoint: opMarkPoint,
      },
      {
        id: `${alt.id}-resale`,
        name: alt.name,
        type: 'line' as const,
        smooth: false,
        data: resalePoints,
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
        markPoint: resaleMarkPoint,
      },
    ];
  });

  return {
    aria: {
      enabled: true,
      decal: {
        show: true,
      },
    },
    tooltip: {
      ...getBaseTooltipOptions(chartTheme),
      trigger: 'axis',
      axisPointer: {
        type: 'line',
        snap: true,
      },
      formatter: (params: unknown) => {
        const items = params as {
          seriesName: string;
          value: number | [number, number] | null | undefined;
          color: string;
          axisValue?: number | string;
        }[];
        if (!items || items.length === 0) return '';

        const first = items[0];
        const rawX = Array.isArray(first.value) ? first.value[0] : first.axisValue;
        const xIdx = Math.round(Number(rawX));
        const isResale = xIdx === horizonYears + 1;
        const heading = isResale
          ? `Fim do Ano ${horizonYears} (após revenda / TCO)`
          : xIdx === 0
            ? 'Ano 0 (Investimento Inicial)'
            : `Ano ${escapeHtml(String(xIdx))}`;

        const seenSeries = new Set<string>();
        let html = `<div style="font-family: inherit; font-size: 12px; min-width: min(170px, 100%);">`;
        html += `<div style="font-weight: bold; margin-bottom: 6px; border-bottom: 1px solid ${tooltipBorder}; padding-bottom: 4px;">${heading}</div>`;

        for (const item of items) {
          const yVal = Array.isArray(item.value) ? item.value[1] : item.value;
          if (typeof yVal !== 'number' || !Number.isFinite(yVal)) continue;
          if (seenSeries.has(item.seriesName)) continue;
          seenSeries.add(item.seriesName);

          html += `<div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin-bottom: 3px;">
            <span style="min-width: 0;"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background-color:${escapeHtml(item.color)};margin-right:6px;"></span>${escapeHtml(item.seriesName)}</span>
            <span style="font-weight: 600; font-family: monospace; white-space: nowrap; flex-shrink: 0;">${escapeHtml(formatCurrency(yVal, 0))}</span>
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
      type: 'value',
      min: 0,
      max: horizonYears + 1,
      interval: 1,
      minInterval: 1,
      axisPointer: {
        snap: true,
      },
      axisLabel: {
        fontSize: 12,
        color: 'currentColor',
        hideOverlap: true,
        showMinLabel: true,
        showMaxLabel: true,
        formatter: (val: number) => {
          const rounded = Math.round(val);
          if (rounded === 0) return '0';
          if (rounded === horizonYears + 1) return 'Revenda';
          return `${rounded}a`;
        },
      },
      axisLine: {
        lineStyle: { color: axisBorder },
      },
      splitLine: {
        lineStyle: {
          type: 'dashed',
          color: gridLine,
          opacity: 0.45,
        },
      },
    },
    yAxis: {
      type: 'value',
      name:
        fleetSize > 1
          ? `Custo Acumulado (R$, ${formatFleetCount(fleetSize, segment)})`
          : 'Custo Acumulado (R$)',
      nameTextStyle: {
        fontSize: 11,
        color: 'currentColor',
      },
      axisLabel: {
        fontSize: 11,
        color: 'currentColor',
        formatter: (value: number) => {
          if (value >= 1_000_000) return `R$ ${formatNumber(value / 1_000_000, 1)}M`;
          if (value >= 1_000) return `R$ ${formatNumber(value / 1_000, 0)}k`;
          return `R$ ${formatNumber(value, 0)}`;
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
}
