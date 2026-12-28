import type * as echarts from 'echarts/core';
import type {
  BreakEvenResult,
  ComparableAlternativeId,
  SensitivityDriverId,
  TcoTornadoResult,
} from '../../../lib/calc/sensitivity';
import {
  BASE_CHART_LEGEND,
  getBaseTooltipOptions,
  getChartTheme,
  TORNADO_COLORS,
} from '../../../lib/theme/chartTheme';
import { formatFleetCount } from '../../../lib/theme/segments';
import type {
  SimulationParameters,
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import {
  escapeHtml,
  formatCurrency,
  formatNumber,
  formatPercent,
} from '../../../lib/utils/format';
import type { ChartTableData } from '../../common/ChartContainer';

export const TORNADO_LOW_SERIES = 'Premissa no valor baixo';
export const TORNADO_HIGH_SERIES = 'Premissa no valor alto';

const ENERGY_LABELS: Record<ComparableAlternativeId, string> = {
  gnv: 'Preço do GNV',
  biometano: 'Preço do biometano',
  eletrico: 'Preço da eletricidade',
};

const RANGE_LABELS: Record<SensitivityDriverId, string> = {
  dieselPrice: '±20%',
  altEnergyPrice: '±20%',
  altPurchasePrice: '±20%',
  annualDistance: '±20%',
  altResidual: '±15 p.p.',
  altMaintenance: '±20%',
  discountRate: '±3 p.p.',
};

export interface TornadoLabels {
  alternativeName: string;
  dieselName: string;
}

export function getDriverLabel(
  id: SensitivityDriverId,
  alt: ComparableAlternativeId
): string {
  switch (id) {
    case 'dieselPrice':
      return 'Preço do diesel';
    case 'altEnergyPrice':
      return ENERGY_LABELS[alt];
    case 'altPurchasePrice':
      return 'Preço de aquisição';
    case 'annualDistance':
      return 'Distância anual';
    case 'altResidual':
      return 'Valor residual';
    case 'altMaintenance':
      return 'Manutenção';
    case 'discountRate':
      return 'Taxa de desconto';
  }
}

function unitDenominator(unit: string): string {
  const parts = unit.split('/');
  return parts.length > 1 ? `/${parts.slice(1).join('/')}` : '';
}

export function formatDriverInput(
  id: SensitivityDriverId,
  value: number,
  params: SimulationParameters,
  alt: ComparableAlternativeId
): string {
  switch (id) {
    case 'dieselPrice':
      return `${formatCurrency(value, 2)}${unitDenominator(params.vehicles.diesel.energy_price.unit)}`;
    case 'altEnergyPrice':
      return `${formatCurrency(value, 2)}${unitDenominator(params.vehicles[alt].energy_price.unit)}`;
    case 'altPurchasePrice':
      return formatCurrency(value, 0);
    case 'annualDistance':
      return `${formatNumber(value, 0)} km/ano`;
    case 'altResidual':
      return `${formatNumber(value * 100, 0)}%`;
    case 'altMaintenance':
      return `${formatCurrency(value, 2)}/km`;
    case 'discountRate':
      return `${formatNumber(value * 100, 1)}% a.a.`;
  }
}

/** Signed currency: negative = alternative cheaper than Diesel. */
export function formatSignedCurrency(value: number): string {
  if (!Number.isFinite(value)) return 'R$ -';
  if (Math.abs(value) < 0.5) return formatCurrency(0, 0);
  return `${value > 0 ? '+' : '−'}${formatCurrency(Math.abs(value), 0)}`;
}

function formatSignedAxis(value: number, compact = false): string {
  const abs = Math.abs(value);
  const prefix = value > 0 ? '+' : value < 0 ? '−' : '';
  const currencyPrefix = compact ? '' : 'R$ ';
  if (abs >= 1_000_000) {
    return `${prefix}${currencyPrefix}${formatNumber(abs / 1_000_000, 1)}M`;
  }
  if (abs >= 1_000) {
    return `${prefix}${currencyPrefix}${formatNumber(abs / 1_000, 0)}k`;
  }
  return `${prefix}${currencyPrefix}${formatNumber(abs, 0)}`;
}

function describeGap(gap: number, labels: TornadoLabels): string {
  if (Math.abs(gap) < 0.5)
    return `${labels.alternativeName} empata com o ${labels.dieselName}`;
  return `${labels.alternativeName} custa ${formatCurrency(Math.abs(gap), 0)} ${
    gap < 0 ? 'a menos' : 'a mais'
  } que o ${labels.dieselName}`;
}

function formatBreakEvenDelta(breakEven: BreakEvenResult): string {
  if (breakEven.breakEvenInput === null) return '';
  if (breakEven.id === 'altResidual') {
    const pp = (breakEven.breakEvenInput - breakEven.baseInput) * 100;
    const sign = pp > 0 ? '+' : pp < 0 ? '−' : '';
    return ` (${sign}${formatNumber(Math.abs(pp), 0)} p.p. vs. atual)`;
  }
  if (breakEven.id === 'discountRate') {
    const pp = (breakEven.breakEvenInput - breakEven.baseInput) * 100;
    const sign = pp > 0 ? '+' : pp < 0 ? '−' : '';
    return ` (${sign}${formatNumber(Math.abs(pp), 1)} p.p. vs. atual)`;
  }
  return breakEven.relativeChange !== null
    ? ` (${formatPercent(breakEven.relativeChange * 100, 0)} vs. atual)`
    : '';
}

/** Plain-language break-even value without the driver label, e.g. "abaixo de R$ 1,28/kWh (+41% vs. atual)". */
export function describeBreakEvenCondition(
  breakEven: BreakEvenResult,
  params: SimulationParameters,
  alt: ComparableAlternativeId
): string {
  if (breakEven.breakEvenInput === null || breakEven.alternativeWinsWhen === null) {
    if (breakEven.id === 'altResidual') {
      return 'sem empate entre 0% e 100%';
    }
    if (breakEven.id === 'discountRate') {
      return 'sem empate entre 0% e 50% a.a.';
    }
    return 'sem ponto de empate com valores positivos';
  }
  const value = formatDriverInput(breakEven.id, breakEven.breakEvenInput, params, alt);
  const side = breakEven.alternativeWinsWhen === 'above' ? 'acima de' : 'abaixo de';
  return `${side} ${value}${formatBreakEvenDelta(breakEven)}`;
}

/** Plain-language break-even sentence, e.g. "Preço do diesel acima de R$ 6,10/L (−16% vs. atual)". */
export function describeBreakEven(
  breakEven: BreakEvenResult,
  params: SimulationParameters,
  alt: ComparableAlternativeId
): string {
  const label = getDriverLabel(breakEven.id, alt);
  const condition = describeBreakEvenCondition(breakEven, params, alt);
  if (breakEven.breakEvenInput === null || breakEven.alternativeWinsWhen === null) {
    return `${label}: ${condition}`;
  }
  return `${label} ${condition}`;
}

export function buildTornadoTableAndSummary({
  tornado,
  params,
  labels,
  horizonYears,
  segment = 'truck',
}: {
  tornado: TcoTornadoResult;
  params: SimulationParameters;
  labels: TornadoLabels;
  horizonYears: number;
  segment?: VehicleSegmentId;
}): { tableData: ChartTableData; summaryText: string } {
  const alt = tornado.alternativeId;
  const breakEvenById = new Map(tornado.breakEvens.map((b) => [b.id, b]));

  const headers = [
    'Premissa',
    'Faixa testada',
    'Diferença com valor baixo (R$)',
    'Diferença com valor alto (R$)',
    'Amplitude (R$)',
    'Inverte a vantagem?',
    'Ponto de empate',
  ];

  const rows = tornado.drivers.map((d) => {
    const breakEven = breakEvenById.get(d.id as BreakEvenResult['id']);
    return [
      `${getDriverLabel(d.id, alt)} (${RANGE_LABELS[d.id]})`,
      `${formatDriverInput(d.id, d.lowInput, params, alt)} – ${formatDriverInput(d.id, d.highInput, params, alt)}`,
      formatSignedCurrency(d.gapAtLowInput),
      formatSignedCurrency(d.gapAtHighInput),
      formatCurrency(d.span, 0),
      d.flipsRanking ? 'Sim' : 'Não',
      breakEven ? describeBreakEven(breakEven, params, alt) : '—',
    ];
  });

  const fleetText =
    tornado.fleetSize > 1
      ? ` para frota de ${formatFleetCount(tornado.fleetSize, segment)}`
      : '';
  const top = tornado.drivers[0];
  const flips = tornado.drivers.filter((d) => d.flipsRanking).length;
  const summaryText =
    `Sensibilidade um fator por vez da diferença de TCO entre ${labels.alternativeName} e ` +
    `${labels.dieselName} em ${horizonYears} ${horizonYears === 1 ? 'ano' : 'anos'}${fleetText}. No cenário atual, ` +
    `${describeGap(tornado.baseGap, labels)}. Maior influência: ${getDriverLabel(top.id, alt)}. ` +
    `${flips} de ${tornado.drivers.length} premissas invertem a vantagem dentro da faixa testada.`;

  return { tableData: { headers, rows }, summaryText };
}

interface RenderApi {
  value: (dim: number) => number;
  coord: (val: [number, number]) => [number, number];
  size: (val: [number, number]) => [number, number];
}

function makeBarRenderer(color: string) {
  return (_params: unknown, api: RenderApi) => {
    const row = api.value(0);
    const start = api.coord([api.value(1), row]);
    const end = api.coord([api.value(2), row]);
    const bandHeight = api.size([0, 1])[1];
    const height = Math.max(6, bandHeight * 0.56);
    return {
      type: 'rect',
      shape: {
        x: Math.min(start[0], end[0]),
        y: start[1] - height / 2,
        width: Math.max(1, Math.abs(end[0] - start[0])),
        height,
        r: 2,
      },
      style: { fill: color },
    };
  };
}

export function buildTornadoOption({
  tornado,
  params,
  labels,
  isDark,
}: {
  tornado: TcoTornadoResult;
  params: SimulationParameters;
  labels: TornadoLabels;
  isDark: boolean;
}): echarts.EChartsCoreOption {
  const alt = tornado.alternativeId;
  const chartTheme = getChartTheme(isDark);
  const { tooltipBorder, tooltipText, tooltipMuted, axisBorder, gridLine } = chartTheme;
  const categories = tornado.drivers.map((d) => getDriverLabel(d.id, alt));
  const breakEvenById = new Map(tornado.breakEvens.map((b) => [b.id, b]));
  const lowData = tornado.drivers.map((d, i) => [i, tornado.baseGap, d.gapAtLowInput]);
  const highData = tornado.drivers.map((d, i) => [i, tornado.baseGap, d.gapAtHighInput]);

  const row = (label: string, value: string, strong = false, muted = false) =>
    `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 12px;margin-bottom:3px;">
      <span style="min-width:0;color:${muted ? tooltipMuted : tooltipText};font-weight:${strong ? 600 : 400};">${escapeHtml(label)}</span>
      <span style="font-family:monospace;white-space:nowrap;flex-shrink:0;font-weight:${strong ? 600 : 400};">${escapeHtml(value)}</span>
    </div>`;

  const baseGrid = {
    left: '2%',
    right: '4%',
    top: 38,
    bottom: 56,
    outerBoundsMode: 'same',
    outerBoundsContain: 'axisLabel',
  } as const;

  return {
    aria: { enabled: true },
    tooltip: {
      ...getBaseTooltipOptions(chartTheme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (items: unknown) => {
        const list = items as { dataIndex?: number }[];
        if (!list || list.length === 0) return '';
        const d = tornado.drivers[list[0].dataIndex ?? 0];
        if (!d) return '';
        let html = `<div style="font-family:inherit;font-size:12px;min-width:min(220px, 100%);">`;
        html += `<div style="font-weight:bold;margin-bottom:6px;border-bottom:1px solid ${tooltipBorder};padding-bottom:4px;">${escapeHtml(
          `${getDriverLabel(d.id, alt)} (${RANGE_LABELS[d.id]})`
        )}</div>`;
        html += row(
          `Atual: ${formatDriverInput(d.id, d.baseInput, params, alt)}`,
          formatSignedCurrency(tornado.baseGap),
          false,
          true
        );
        html += row(
          `Baixo: ${formatDriverInput(d.id, d.lowInput, params, alt)}`,
          formatSignedCurrency(d.gapAtLowInput)
        );
        html += row(
          `Alto: ${formatDriverInput(d.id, d.highInput, params, alt)}`,
          formatSignedCurrency(d.gapAtHighInput)
        );
        const breakEven = breakEvenById.get(d.id);
        if (breakEven) {
          html += `<div style="margin-top:6px;padding-top:5px;border-top:1px solid ${tooltipBorder};color:${tooltipText};">`;
          html += `<span style="color:${tooltipMuted};">Empate:</span> `;
          html += `<strong style="font-weight:600;">${escapeHtml(
            describeBreakEvenCondition(breakEven, params, alt)
          )}</strong>`;
          html += `</div>`;
        }
        html += `<div style="margin-top:4px;padding-top:4px;border-top:1px dashed ${tooltipBorder};color:${tooltipMuted};">`;
        html += escapeHtml(
          d.flipsRanking
            ? 'Inverte a vantagem frente ao Diesel dentro da faixa.'
            : 'Não inverte a vantagem dentro da faixa.'
        );
        html += `</div></div>`;
        return html;
      },
    },
    legend: {
      ...BASE_CHART_LEGEND,
      data: [TORNADO_LOW_SERIES, TORNADO_HIGH_SERIES],
    },
    grid: baseGrid,
    xAxis: {
      type: 'value',
      name: `${labels.alternativeName} − ${labels.dieselName} (R$)`,
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { fontSize: 11, color: 'currentColor' },
      axisLabel: {
        fontSize: 11,
        color: 'currentColor',
        hideOverlap: true,
        formatter: (value: number) => formatSignedAxis(value, false),
      },
      splitLine: { lineStyle: { type: 'dashed', color: gridLine } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: categories,
      axisLabel: { fontSize: 11.5, fontWeight: 600, color: 'currentColor' },
      axisLine: { lineStyle: { color: axisBorder } },
      axisTick: { show: false },
    },
    series: [
      {
        name: TORNADO_LOW_SERIES,
        type: 'custom',
        color: TORNADO_COLORS.lowInput,
        encode: { x: [1, 2], y: 0 },
        renderItem: makeBarRenderer(TORNADO_COLORS.lowInput),
        data: lowData,
        markLine: {
          silent: true,
          symbol: 'none',
          data: [
            {
              xAxis: 0,
              lineStyle: { color: tooltipText, type: 'solid', width: 1.5 },
              label: {
                formatter: 'Empate com Diesel',
                position: 'start',
                distance: 6,
                fontSize: 10.5,
                fontWeight: 600,
                color: 'currentColor',
              },
            },
            {
              xAxis: tornado.baseGap,
              lineStyle: { color: tooltipMuted, type: 'dashed', width: 1.2 },
              label: { show: false },
            },
          ],
        },
      },
      {
        name: TORNADO_HIGH_SERIES,
        type: 'custom',
        color: TORNADO_COLORS.highInput,
        encode: { x: [1, 2], y: 0 },
        renderItem: makeBarRenderer(TORNADO_COLORS.highInput),
        data: highData,
      },
    ],
    media: [
      {
        query: { maxWidth: 540 },
        option: {
          grid: { left: 4, right: 10, top: 38, bottom: 68 },
          legend: {
            itemGap: 8,
            itemWidth: 14,
            itemHeight: 10,
            textStyle: { fontSize: 10.5 },
          },
          xAxis: {
            splitNumber: 3,
            axisLabel: {
              fontSize: 10.5,
              hideOverlap: true,
              formatter: (value: number) => formatSignedAxis(value, true),
            },
          },
          yAxis: { axisLabel: { fontSize: 10.5 } },
        },
      },
      {
        option: {
          grid: baseGrid,
          legend: BASE_CHART_LEGEND,
          xAxis: {
            splitNumber: 5,
            axisLabel: {
              fontSize: 11,
              hideOverlap: true,
              formatter: (value: number) => formatSignedAxis(value, false),
            },
          },
          yAxis: { axisLabel: { fontSize: 11.5 } },
        },
      },
    ],
  };
}
