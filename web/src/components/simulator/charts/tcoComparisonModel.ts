import type * as echarts from 'echarts/core';
import {
  BASE_CHART_GRID,
  BASE_CHART_LEGEND,
  getBaseTooltipOptions,
  getChartTheme,
  getNarrowChartMedia,
  getTcoBreakdownColors,
} from '../../../lib/theme/chartTheme';
import { formatFleetCount } from '../../../lib/theme/segments';
import type { AlternativeId, VehicleSegmentId } from '../../../lib/types/parameters';
import type { SimulationResults } from '../../../lib/types/scenario';
import { escapeHtml, formatCurrency, formatNumber } from '../../../lib/utils/format';
import type { ChartTableData } from '../../common/ChartContainer';

export type TcoBreakdownMode = 'total' | 'perKm';

export interface TcoAlternativeItem {
  id: AlternativeId;
  name: string;
}

function formatYAxisCurrency(value: number, isPerKm: boolean): string {
  if (isPerKm) {
    return `R$ ${formatNumber(value, 2)}`;
  }
  if (value >= 1_000_000) return `R$ ${formatNumber(value / 1_000_000, 1)}M`;
  if (value >= 1_000) return `R$ ${formatNumber(value / 1_000, 0)}k`;
  return `R$ ${formatNumber(value, 0)}`;
}

export interface BuildTcoComparisonInput {
  results: SimulationResults;
  alternatives: readonly TcoAlternativeItem[];
  metricMode: TcoBreakdownMode;
  horizonYears: number;
  fleetSize: number;
  isDark: boolean;
  segment?: VehicleSegmentId;
}

export interface TcoComparisonTableSummary {
  tableData: ChartTableData;
  summaryText: string;
}

export function buildTcoComparisonTableAndSummary({
  results,
  alternatives,
  metricMode,
  horizonYears,
  fleetSize,
  segment = 'truck',
}: Omit<BuildTcoComparisonInput, 'isDark'>): TcoComparisonTableSummary {
  const isTotal = metricMode === 'total';
  const multiplier = isTotal ? fleetSize : 1;
  const hasPayloadCapacity = alternatives.some(
    (alt) => (results[alt.id]?.tcoBreakdown.pvPayloadCapacity ?? 0) > 1e-6
  );

  const headers = [
    'Alternativa',
    isTotal ? 'Investimento Líq. (R$)' : 'Investimento Líq. (R$/km)',
    isTotal ? 'Energia (R$)' : 'Energia (R$/km)',
    isTotal ? 'Manutenção (R$)' : 'Manutenção (R$/km)',
    isTotal ? 'ARLA 32 (R$)' : 'ARLA 32 (R$/km)',
    ...(hasPayloadCapacity ? [isTotal ? 'Carga Útil (R$)' : 'Carga Útil (R$/km)'] : []),
    isTotal ? 'TCO Total (R$)' : 'Custo Nivelado (R$/km)',
  ];

  const minAlt = alternatives.reduce((cheapest, curr) => {
    const resCurr = results[curr.id];
    const resCheapest = results[cheapest.id];
    if (!resCurr) return cheapest;
    if (!resCheapest || resCurr.tco < resCheapest.tco) return curr;
    return cheapest;
  }, alternatives[0]);

  const rows = alternatives.map((alt) => {
    const res = results[alt.id];
    if (!res) {
      return hasPayloadCapacity
        ? [alt.name, '-', '-', '-', '-', '-', '-']
        : [alt.name, '-', '-', '-', '-', '-'];
    }

    const levelizedKm = res.levelizedKm > 0 ? res.levelizedKm : 1;
    const netInv = isTotal
      ? res.tcoBreakdown.netInvestment * multiplier
      : res.tcoBreakdown.netInvestment / levelizedKm;
    const energy = isTotal
      ? res.tcoBreakdown.pvEnergy * multiplier
      : res.tcoBreakdown.pvEnergy / levelizedKm;
    const maint = isTotal
      ? res.tcoBreakdown.pvMaintenance * multiplier
      : res.tcoBreakdown.pvMaintenance / levelizedKm;
    const arla = isTotal
      ? res.tcoBreakdown.pvArla * multiplier
      : res.tcoBreakdown.pvArla / levelizedKm;
    const payloadCap = isTotal
      ? (res.tcoBreakdown.pvPayloadCapacity ?? 0) * multiplier
      : (res.tcoBreakdown.pvPayloadCapacity ?? 0) / levelizedKm;
    const totalVal = isTotal ? res.tco * multiplier : res.levelizedCostPerKm;

    return [
      alt.name,
      isTotal ? formatCurrency(netInv, 0) : `R$ ${formatNumber(netInv, 2)}`,
      isTotal ? formatCurrency(energy, 0) : `R$ ${formatNumber(energy, 2)}`,
      isTotal ? formatCurrency(maint, 0) : `R$ ${formatNumber(maint, 2)}`,
      arla > 0
        ? isTotal
          ? formatCurrency(arla, 0)
          : `R$ ${formatNumber(arla, 2)}`
        : '—',
      ...(hasPayloadCapacity
        ? [
            payloadCap > 0
              ? isTotal
                ? formatCurrency(payloadCap, 0)
                : `R$ ${formatNumber(payloadCap, 2)}`
              : '—',
          ]
        : []),
      isTotal ? formatCurrency(totalVal, 0) : `R$ ${formatNumber(totalVal, 2)}`,
    ];
  });

  const summaryText = `Comparativo de Custo Total de Propriedade (TCO) em ${horizonYears} ${
    horizonYears === 1 ? 'ano' : 'anos'
  }${
    fleetSize > 1 ? ` para frota de ${formatFleetCount(fleetSize, segment)}` : ''
  }. A alternativa com menor TCO acumulado é ${minAlt.name}. Destaque: ${minAlt.name}.`;

  return {
    tableData: { headers, rows },
    summaryText,
  };
}

export function buildTcoComparisonOption({
  results,
  alternatives,
  metricMode,
  fleetSize,
  isDark,
  segment = 'truck',
}: Omit<BuildTcoComparisonInput, 'horizonYears'>): echarts.EChartsCoreOption {
  const categories = alternatives.map((a) => a.name);
  const chartTheme = getChartTheme(isDark);
  const { tooltipBorder, tooltipText, tooltipMuted, axisBorder, gridLine } = chartTheme;
  const breakdownColors = getTcoBreakdownColors(isDark);

  const isTotal = metricMode === 'total';
  const multiplier = isTotal ? fleetSize : 1;
  const hasPayloadCapacity = alternatives.some(
    (a) => (results[a.id]?.tcoBreakdown.pvPayloadCapacity ?? 0) > 1e-6
  );

  const netInvestmentData = alternatives.map((a) => {
    const res = results[a.id];
    if (!res) return 0;
    return isTotal
      ? res.tcoBreakdown.netInvestment * multiplier
      : res.tcoBreakdown.netInvestment / (res.levelizedKm || 1);
  });

  const energyData = alternatives.map((a) => {
    const res = results[a.id];
    if (!res) return 0;
    return isTotal
      ? res.tcoBreakdown.pvEnergy * multiplier
      : res.tcoBreakdown.pvEnergy / (res.levelizedKm || 1);
  });

  const maintenanceData = alternatives.map((a) => {
    const res = results[a.id];
    if (!res) return 0;
    return isTotal
      ? res.tcoBreakdown.pvMaintenance * multiplier
      : res.tcoBreakdown.pvMaintenance / (res.levelizedKm || 1);
  });

  const arlaData = alternatives.map((a) => {
    const res = results[a.id];
    if (!res) return 0;
    return isTotal
      ? res.tcoBreakdown.pvArla * multiplier
      : res.tcoBreakdown.pvArla / (res.levelizedKm || 1);
  });

  const payloadCapacityData = alternatives.map((a) => {
    const res = results[a.id];
    if (!res) return 0;
    const val = res.tcoBreakdown.pvPayloadCapacity ?? 0;
    return isTotal ? val * multiplier : val / (res.levelizedKm || 1);
  });

  return {
    aria: {
      enabled: true,
      decal: { show: true },
    },
    tooltip: {
      ...getBaseTooltipOptions(chartTheme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const items = params as {
          seriesName: string;
          value: number;
          color: string;
          name: string;
        }[];
        if (!items || items.length === 0) return '';
        const title = items[0].name;
        let sum = 0;
        for (const item of items) {
          sum += item.value;
        }

        let html = `<div style="font-family: inherit; font-size: 12px; min-width: min(180px, 100%);">`;
        html += `<div style="font-weight: bold; margin-bottom: 6px; border-bottom: 1px solid ${tooltipBorder}; padding-bottom: 4px;">${escapeHtml(title)}</div>`;

        for (const item of items) {
          if (item.value <= 0) continue;
          const pct =
            sum > 0 ? formatNumber((item.value / sum) * 100, 1) : formatNumber(0, 1);
          const valStr = isTotal
            ? formatCurrency(item.value, 0)
            : `R$ ${formatNumber(item.value, 2)}/km`;

          html += `<div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin-bottom: 3px;">
            <span style="min-width: 0;"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background-color:${escapeHtml(item.color)};margin-right:6px;"></span>${escapeHtml(item.seriesName)}</span>
            <span style="font-weight: 600; font-family: monospace; white-space: nowrap; flex-shrink: 0;">${escapeHtml(valStr)} <span style="font-weight: normal; color: ${tooltipMuted};">(${pct}%)</span></span>
          </div>`;
        }

        const altItem = alternatives.find((a) => a.name === title);
        const altRes = altItem ? results[altItem.id] : undefined;
        const infraVal =
          altRes && altRes.tcoBreakdown.infrastructureCapex > 0
            ? isTotal
              ? altRes.tcoBreakdown.infrastructureCapex * multiplier
              : altRes.tcoBreakdown.infrastructureCapex / (altRes.levelizedKm || 1)
            : 0;
        if (infraVal > 0) {
          const infraStr = isTotal
            ? formatCurrency(infraVal, 0)
            : `R$ ${formatNumber(infraVal, 2)}/km`;
          html += `<div style="font-size: 11px; color: ${tooltipMuted}; margin-top: 2px; margin-bottom: 2px;">Infra. base (no Invest. Líq.): <strong style="font-family: monospace; color: ${tooltipText};">${escapeHtml(infraStr)}</strong></div>`;
        }

        const sumStr = isTotal ? formatCurrency(sum, 0) : `R$ ${formatNumber(sum, 2)}/km`;
        const totalLabel = isTotal ? 'TCO Total' : 'Custo Nivelado';
        html += `<div style="border-top: 1px solid ${tooltipBorder}; margin-top: 6px; padding-top: 4px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; font-weight: bold;">
          <span>${totalLabel}</span>
          <span style="font-family: monospace; white-space: nowrap; color: ${tooltipText};">${sumStr}</span>
        </div>`;
        html += `</div>`;
        return html;
      },
    },
    legend: {
      ...BASE_CHART_LEGEND,
      data: [
        'Investimento Líquido',
        'Combustível / Energia',
        'Manutenção & Pneus',
        'ARLA 32',
        ...(hasPayloadCapacity ? ['Carga útil'] : []),
      ],
    },
    grid: BASE_CHART_GRID,
    xAxis: {
      type: 'category',
      data: categories,
      axisLabel: {
        interval: 0,
        fontSize: 12,
        fontWeight: 600,
        color: 'currentColor',
      },
      axisLine: { lineStyle: { color: axisBorder } },
    },
    yAxis: {
      type: 'value',
      name: isTotal
        ? fleetSize > 1
          ? `R$ (${formatFleetCount(fleetSize, segment)})`
          : 'R$ (Valor Presente)'
        : 'R$/km',
      nameTextStyle: { fontSize: 11, color: 'currentColor' },
      axisLabel: {
        fontSize: 11,
        color: 'currentColor',
        formatter: (value: number) => formatYAxisCurrency(value, !isTotal),
      },
      splitLine: { lineStyle: { type: 'dashed', color: gridLine } },
    },
    series: [
      {
        name: 'Investimento Líquido',
        type: 'bar',
        stack: 'total',
        data: netInvestmentData,
        color: breakdownColors.netInvestment,
      },
      {
        name: 'Combustível / Energia',
        type: 'bar',
        stack: 'total',
        data: energyData,
        color: breakdownColors.energy,
      },
      {
        name: 'Manutenção & Pneus',
        type: 'bar',
        stack: 'total',
        data: maintenanceData,
        color: breakdownColors.maintenance,
      },
      {
        name: 'ARLA 32',
        type: 'bar',
        stack: 'total',
        data: arlaData,
        color: breakdownColors.arla,
      },
      ...(hasPayloadCapacity
        ? [
            {
              name: 'Carga útil',
              type: 'bar',
              stack: 'total',
              data: payloadCapacityData,
              color: breakdownColors.payloadCapacity,
            },
          ]
        : []),
    ],
    media: getNarrowChartMedia(10.5, 12, hasPayloadCapacity ? 64 : 45),
  };
}
