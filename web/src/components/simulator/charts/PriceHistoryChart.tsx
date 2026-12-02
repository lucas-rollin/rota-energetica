import React, { useMemo, useRef, useEffect, useState } from 'react';
import * as echarts from 'echarts/core';
import { LineChart, type LineSeriesOption } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import {
  useSharedPriceWindow,
  useSharedSimulationParams,
} from '../../../lib/calc/paramsStore';
import { loadPricesHistory } from '../../../lib/data/pricesHistory';
import type { SimulationParameters } from '../../../lib/types/parameters';
import type { PricesHistory, PricePoint } from '../../../lib/types/prices';
import {
  BASE_CHART_GRID,
  BASE_CHART_LEGEND,
  getChartTheme,
  getNarrowChartMedia,
} from '../../../lib/theme/chartTheme';
import { FUEL_THEME } from '../../../lib/theme/fuels';
import { useDarkMode } from '../../../lib/theme/useDarkMode';
import { escapeHtml, formatNumber } from '../../../lib/utils/format';
import {
  ChapterMethodology,
  type ChapterMethodologySource,
} from '../../common/ChapterMethodology';
import { ChartContainer, type ChartTableData } from './ChartContainer';

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  MarkAreaComponent,
  MarkLineComponent,
  AriaComponent,
  SVGRenderer,
]);

interface PriceHistoryChartProps {
  pricesHistory?: PricesHistory;
  defaults?: SimulationParameters;
}

type RangeMode = 'recent' | 'anp' | 'all';
type UnitMode = 'per_km' | 'nominal' | 'energy';

function toCostPerKm(priceNominal: number, effectiveConsumption: number): number | null {
  if (!Number.isFinite(effectiveConsumption) || effectiveConsumption <= 0) return null;
  return Math.round((priceNominal / effectiveConsumption) * 1000) / 1000;
}

export const PriceHistoryChart: React.FC<PriceHistoryChartProps> = ({
  pricesHistory,
  defaults,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);
  const [unitMode, setUnitMode] = useState<UnitMode>('per_km');
  const [loadedHistory, setLoadedHistory] = useState<PricesHistory | null>(null);
  const isDark = useDarkMode();
  const liveParams = useSharedSimulationParams(defaults);
  const sharedPriceWindow = useSharedPriceWindow();
  const windowKey = sharedPriceWindow
    ? `${sharedPriceWindow.startWeek}:${sharedPriceWindow.endWeek}`
    : null;
  const [manualRange, setManualRange] = useState<{
    mode: RangeMode;
    windowKey: string | null;
  }>({ mode: 'recent', windowKey: null });

  // Automatically expand to 2020+ when a pre-2025 period is chosen in "Preços de Energia",
  // while still honoring subsequent manual range toggles.
  const rangeMode: RangeMode =
    manualRange.windowKey === windowKey
      ? manualRange.mode
      : sharedPriceWindow && sharedPriceWindow.startWeek < '2025-W01'
        ? 'anp'
        : manualRange.mode;

  const dieselConsumption = liveParams?.vehicles.diesel.consumption.value ?? 2.5;
  const gnvConsumption = liveParams?.vehicles.gnv.consumption.value ?? 2.2;
  const eletricoBaseConsumption = liveParams?.vehicles.eletrico.consumption.value ?? 0.8;
  const eletricoChargeEfficiency =
    liveParams?.vehicles.eletrico.charging_efficiency?.value ?? 0.9;
  const eletricoEffectiveConsumption = eletricoBaseConsumption * eletricoChargeEfficiency;

  useEffect(() => {
    if (pricesHistory) return;
    let active = true;
    loadPricesHistory().then((data) => {
      if (active) {
        setLoadedHistory(data);
      }
    });
    return () => {
      active = false;
    };
  }, [pricesHistory]);

  const activeHistory = pricesHistory ?? loadedHistory;
  const referenceUf = activeHistory?.reference_uf ?? 'SC';
  const dieselSeries = activeHistory?.fuels.diesel_s10;
  const gnvSeries = activeHistory?.fuels.gnv;
  const eletricoSeries = activeHistory?.fuels.eletrico;
  const brentSeries = activeHistory?.fuels.brent;

  // Active highlight window: custom selected period from sidebar, or default 12-week baseline
  const highlightWindow = useMemo(() => {
    if (sharedPriceWindow) {
      return {
        startWeek: sharedPriceWindow.startWeek,
        endWeek: sharedPriceWindow.endWeek,
        label:
          sharedPriceWindow.startWeek === sharedPriceWindow.endWeek
            ? sharedPriceWindow.startWeek
            : 'Período selecionado',
        isCustom: true,
      };
    }
    const pts = dieselSeries?.series ?? [];
    if (pts.length === 0) return null;
    const recent12 = pts.slice(-12);
    return {
      startWeek: recent12[0].week,
      endWeek: recent12[recent12.length - 1].week,
      label: 'Janela Base (12 sem.)',
      isCustom: false,
    };
  }, [dieselSeries, sharedPriceWindow]);

  const { weeks, dieselMap, gnvMap, eletricoMap, brentMap, fallbackCount } =
    useMemo(() => {
      const dPts = dieselSeries?.series ?? [];
      const gPts = gnvSeries?.series ?? [];
      const ePts = eletricoSeries?.series ?? [];
      const bPts = brentSeries?.series ?? [];

      const minWeek =
        rangeMode === 'recent'
          ? '2025-W01'
          : rangeMode === 'anp'
            ? '2020-W01'
            : '0000-W00';

      const weekSet = new Set<string>();
      const dMap = new Map<string, PricePoint>();
      const gMap = new Map<string, PricePoint>();
      const eMap = new Map<string, PricePoint>();
      const bMap = new Map<string, PricePoint>();

      for (const p of dPts) {
        if (p.week >= minWeek) {
          weekSet.add(p.week);
          dMap.set(p.week, p);
        }
      }
      for (const p of gPts) {
        if (p.week >= minWeek) {
          weekSet.add(p.week);
          gMap.set(p.week, p);
        }
      }
      for (const p of ePts) {
        if (p.week >= minWeek) {
          weekSet.add(p.week);
          eMap.set(p.week, p);
        }
      }
      if (unitMode === 'nominal') {
        for (const p of bPts) {
          if (p.week >= minWeek) {
            weekSet.add(p.week);
            bMap.set(p.week, p);
          }
        }
      }

      const sortedWeeks = Array.from(weekSet).sort();
      let fbCount = 0;
      for (const w of sortedWeeks) {
        if (dMap.get(w)?.is_fallback || gMap.get(w)?.is_fallback) {
          fbCount++;
        }
      }

      return {
        weeks: sortedWeeks,
        dieselMap: dMap,
        gnvMap: gMap,
        eletricoMap: eMap,
        brentMap: bMap,
        fallbackCount: fbCount,
      };
    }, [dieselSeries, gnvSeries, eletricoSeries, brentSeries, rangeMode, unitMode]);

  const tableData: ChartTableData = useMemo(() => {
    const hasEletrico = Boolean(eletricoSeries?.series.length);
    const headers =
      unitMode === 'nominal'
        ? [
            'Semana ISO',
            `Diesel S10 (${dieselSeries?.unit_nominal ?? 'R$/L'})`,
            `GNV (${gnvSeries?.unit_nominal ?? 'R$/m³'})`,
            ...(hasEletrico
              ? [`Elétrico (${eletricoSeries?.unit_nominal ?? 'R$/kWh'})`]
              : []),
            `Brent (${brentSeries?.unit_nominal ?? 'US$/bbl'})`,
            'Cobertura ANP',
          ]
        : unitMode === 'per_km'
          ? [
              'Semana ISO',
              'Diesel S10 (R$/km)',
              'GNV (R$/km)',
              ...(hasEletrico ? ['Elétrico (R$/km)'] : []),
              'Cobertura ANP',
            ]
          : [
              'Semana ISO',
              'Diesel S10 (R$/MJ)',
              'GNV (R$/MJ)',
              ...(hasEletrico ? ['Elétrico (R$/MJ)'] : []),
              'Cobertura ANP',
            ];

    // Show latest 24 weeks in accessible table for readability
    const recentWeeks = weeks.slice(-24).reverse();
    const rows = recentWeeks.map((w) => {
      const d = dieselMap.get(w);
      const g = gnvMap.get(w);
      const e = eletricoMap.get(w);
      const b = brentMap.get(w);
      const isFb = Boolean(d?.is_fallback || g?.is_fallback);
      const cov = isFb ? 'Fallback BR' : referenceUf;

      if (unitMode === 'nominal') {
        return [
          w,
          d ? `R$ ${formatNumber(d.price_nominal, 2)}` : '—',
          g ? `R$ ${formatNumber(g.price_nominal, 2)}` : '—',
          ...(hasEletrico ? [e ? `R$ ${formatNumber(e.price_nominal, 2)}` : '—'] : []),
          b ? `US$ ${formatNumber(b.price_nominal, 2)}` : '—',
          cov,
        ];
      }
      if (unitMode === 'per_km') {
        const dKm = d ? toCostPerKm(d.price_nominal, dieselConsumption) : null;
        const gKm = g ? toCostPerKm(g.price_nominal, gnvConsumption) : null;
        const eKm = e ? toCostPerKm(e.price_nominal, eletricoEffectiveConsumption) : null;
        return [
          w,
          dKm != null ? `R$ ${formatNumber(dKm, 2)}` : '—',
          gKm != null ? `R$ ${formatNumber(gKm, 2)}` : '—',
          ...(hasEletrico ? [eKm != null ? `R$ ${formatNumber(eKm, 2)}` : '—'] : []),
          cov,
        ];
      }
      return [
        w,
        d?.price_mj != null ? `R$ ${formatNumber(d.price_mj, 4)}` : '—',
        g?.price_mj != null ? `R$ ${formatNumber(g.price_mj, 4)}` : '—',
        ...(hasEletrico
          ? [e?.price_mj != null ? `R$ ${formatNumber(e.price_mj, 4)}` : '—']
          : []),
        cov,
      ];
    });

    return { headers, rows };
  }, [
    weeks,
    dieselMap,
    gnvMap,
    eletricoMap,
    brentMap,
    unitMode,
    dieselSeries,
    gnvSeries,
    eletricoSeries,
    brentSeries,
    referenceUf,
    dieselConsumption,
    gnvConsumption,
    eletricoEffectiveConsumption,
  ]);

  useEffect(() => {
    if (!chartRef.current || !activeHistory) return;

    let chart = echarts.getInstanceByDom(chartRef.current);
    if (!chart) {
      chart = echarts.init(chartRef.current, null, { renderer: 'svg' });
      chartInstance.current = chart;
    }

    const dieselData = weeks.map((w) => {
      const pt = dieselMap.get(w);
      if (!pt) return null;
      if (unitMode === 'nominal') return pt.price_nominal;
      if (unitMode === 'per_km') return toCostPerKm(pt.price_nominal, dieselConsumption);
      return pt.price_mj ?? null;
    });
    const gnvData = weeks.map((w) => {
      const pt = gnvMap.get(w);
      if (!pt) return null;
      if (unitMode === 'nominal') return pt.price_nominal;
      if (unitMode === 'per_km') return toCostPerKm(pt.price_nominal, gnvConsumption);
      return pt.price_mj ?? null;
    });
    const eletricoData = weeks.map((w) => {
      const pt = eletricoMap.get(w);
      if (!pt) return null;
      if (unitMode === 'nominal') return pt.price_nominal;
      if (unitMode === 'per_km') {
        return toCostPerKm(pt.price_nominal, eletricoEffectiveConsumption);
      }
      return pt.price_mj ?? null;
    });
    const brentData = weeks.map((w) => brentMap.get(w)?.price_nominal ?? null);

    // Highlighted window (markArea for multi-week range, markLine for single-week selection)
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
              {
                name: highlightWindow.label,
                xAxis: highlightWindow.startWeek,
              },
              {
                xAxis: highlightWindow.endWeek,
              },
            ],
          ]
        : [];
    const markLineData: MarkLineData =
      highlightWindow && isSingleWeekHighlight
        ? [
            {
              name: highlightWindow.label,
              xAxis: highlightWindow.startWeek,
            },
          ]
        : [];

    const chartTheme = getChartTheme(isDark);
    const { tooltipBg, tooltipBorder, tooltipText, axisBorder, gridLine } = chartTheme;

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
        lineStyle: { width: 2.2, color: FUEL_THEME.diesel.hex },
        itemStyle: { color: FUEL_THEME.diesel.hex },
        markArea:
          markAreaData.length > 0
            ? {
                silent: true,
                itemStyle: {
                  color: chartTheme.baselineAreaFill,
                },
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
      },
      {
        name: `GNV (${unitSuffix(gnvSeries?.unit_nominal ?? 'R$/m³')})`,
        type: 'line',
        yAxisIndex: 0,
        data: gnvData,
        showSymbol: false,
        smooth: false,
        lineStyle: { width: 2.2, color: FUEL_THEME.gnv.hex },
        itemStyle: { color: FUEL_THEME.gnv.hex },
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
        lineStyle: { width: 2.2, color: FUEL_THEME.eletrico.hex },
        itemStyle: { color: FUEL_THEME.eletrico.hex },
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

    const option: echarts.EChartsCoreOption = {
      aria: { enabled: true },
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: { color: tooltipText },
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

          let html = `<div style="font-family: inherit; font-size: 12px; min-width: 195px;">`;
          html += `<div style="font-weight: bold; margin-bottom: 4px; border-bottom: 1px solid ${tooltipBorder}; padding-bottom: 4px;">${escapeHtml(week)}${refDate ? ` (${escapeHtml(refDate)})` : ''}</div>`;
          for (const item of items) {
            if (item.value === null || item.value === undefined) continue;
            const dec = unitMode === 'energy' ? 4 : 2;
            html += `<div style="display:flex; justify-content:space-between; gap:10px; margin-bottom:2px;">
              <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:${escapeHtml(item.color)};margin-right:6px;"></span>${escapeHtml(item.seriesName)}</span>
              <span style="font-family:monospace; font-weight:600;">${escapeHtml(formatNumber(item.value, dec))}</span>
            </div>`;
          }
          if (hasFallback) {
            html += `<div style="margin-top:4px; font-size:11px; color:${chartTheme.warningText};">⚠ Semana com fallback nacional (BR)</div>`;
          }
          html += `</div>`;
          return html;
        },
      },
      legend: BASE_CHART_LEGEND,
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
                  formatter: (v: number) => `R$ ${v.toFixed(1)}`,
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
                  formatter: (v: number) => `US$ ${v.toFixed(0)}`,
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
                  formatter: (v: number) => `R$ ${v.toFixed(2)}`,
                },
                splitLine: { lineStyle: { type: 'dashed', color: gridLine } },
              },
            ],
      series: seriesList,
      media: getNarrowChartMedia(10, 11),
    };

    chart.setOption(option, true);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          chart.resize();
        }
      }
    });
    resizeObserver.observe(chartRef.current);

    return () => {
      resizeObserver.disconnect();
    };
  }, [
    weeks,
    dieselMap,
    gnvMap,
    eletricoMap,
    brentMap,
    unitMode,
    highlightWindow,
    dieselSeries,
    gnvSeries,
    eletricoSeries,
    brentSeries,
    activeHistory,
    isDark,
    dieselConsumption,
    gnvConsumption,
    eletricoEffectiveConsumption,
  ]);

  useEffect(() => {
    return () => {
      if (chartInstance.current) {
        chartInstance.current.dispose();
        chartInstance.current = null;
      }
    };
  }, []);

  const highlightedRangeLabel = highlightWindow
    ? highlightWindow.startWeek === highlightWindow.endWeek
      ? `${highlightWindow.isCustom ? 'Semana selecionada' : 'Referência'} destacada (${highlightWindow.startWeek})`
      : `${highlightWindow.isCustom ? 'Período selecionado' : 'Janela padrão de 12 semanas'} destacado (${highlightWindow.startWeek} a ${highlightWindow.endWeek})`
    : '';

  const perKmContext =
    unitMode === 'per_km'
      ? ` Em R$/km, aplica os rendimentos atuais do simulador (Diesel ${formatNumber(dieselConsumption, 2)} km/L, GNV ${formatNumber(gnvConsumption, 2)} km/m³, Elétrico ${formatNumber(eletricoBaseConsumption, 2)} km/kWh × ${Math.round(eletricoChargeEfficiency * 100)}% recarga; apenas energia, sem ARLA/manutenção).`
      : '';

  const summaryText = activeHistory
    ? `Série semanal histórica (${weeks[0] ?? '-'} a ${weeks[weeks.length - 1] ?? '-'}) para ${referenceUf}: Diesel S10, GNV (ANP), Eletricidade A4 Verde com ICMS histórico de SC — 25% até jun/2022 e 17% a partir de jul/2022 via LC 194/2022 + PIS/COFINS 5,5%, sem bandeiras (ANEEL/CELESC) — e Brent (EIA).${perKmContext} ${highlightedRangeLabel}; ${fallbackCount} semanas no período usaram fallback nacional (BR).`
    : `Carregando série semanal histórica (ANP, ANEEL e EIA) para ${referenceUf}...`;

  const historySources: ChapterMethodologySource[] = [
    {
      id: dieselSeries?.source_id ?? 'P01',
      context: `Série Histórica ANP — Diesel S10 e GNV (${referenceUf})`,
      note: dieselSeries?.retrieved_at
        ? `(acesso ${dieselSeries.retrieved_at})`
        : undefined,
    },
    ...(eletricoSeries?.series.length
      ? [
          {
            id: eletricoSeries.source_id,
            context: `Série Histórica ANEEL — Tarifa A4 Verde (${referenceUf})`,
            note: eletricoSeries.retrieved_at
              ? `(acesso ${eletricoSeries.retrieved_at})`
              : undefined,
          },
        ]
      : []),
    {
      id: brentSeries?.source_id ?? 'P02',
      context: 'Série Histórica EIA — Petróleo Brent',
      note: brentSeries?.retrieved_at
        ? `(acesso ${brentSeries.retrieved_at})`
        : undefined,
    },
  ];

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="join" role="group" aria-label="Período da série histórica">
        {(
          [
            { id: 'recent', label: '2025–2026' },
            { id: 'anp', label: 'Desde 2020' },
            { id: 'all', label: 'Brent 1987+' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setManualRange({ mode: opt.id, windowKey })}
            aria-pressed={rangeMode === opt.id}
            className={`join-item btn btn-xs ${
              rangeMode === opt.id ? 'btn-primary' : 'btn-ghost text-base-content/70'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="join" role="group" aria-label="Unidade do gráfico histórico">
        {(
          [
            { id: 'per_km', label: 'R$/km' },
            { id: 'nominal', label: 'Original' },
            { id: 'energy', label: 'R$/MJ' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setUnitMode(opt.id)}
            aria-pressed={unitMode === opt.id}
            className={`join-item btn btn-xs ${
              unitMode === opt.id ? 'btn-primary' : 'btn-ghost text-base-content/70'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <ChartContainer
        id="price-history"
        title={`Histórico Semanal (${referenceUf} · ANP, ANEEL & EIA)`}
        summaryText={summaryText}
        tableData={tableData}
        controls={controls}
      >
        <div className="relative">
          <div
            ref={chartRef}
            className="h-80 w-full sm:h-80 md:h-84"
            role="img"
            aria-label="Gráfico de linhas mostrando séries históricas semanais de Diesel S10, GNV, Eletricidade A4 Verde e Petróleo Brent"
          />
          {!activeHistory && (
            <div className="text-base-content/75 pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium">
              Carregando série histórica de preços...
            </div>
          )}
        </div>
      </ChartContainer>

      <ChapterMethodology
        title="Metodologia das séries históricas e fontes"
        sources={historySources}
      >
        <p>
          <strong>Diesel S10 e GNV (ANP):</strong> mediana semanal por município em{' '}
          {referenceUf}, com fallback automático para a série nacional (BR) em semanas com
          menos de 3 municípios amostrados ({fallbackCount} semanas no período exibido).
        </p>
        <p>
          <strong>Eletricidade A4 Verde (ANEEL / CELESC):</strong> série semanal alinhada
          às resoluções homologatórias em média tensão (energia fora de ponta + demanda
          contratada amortizada em 400 kW / 40 MWh-mês), aplicando por dentro o ICMS
          histórico de SC (25% até jun/2022; 17% a partir de jul/2022 via LC nº 194/2022)
          e PIS/COFINS efetivo de 5,5%, sem bandeiras tarifárias.
        </p>
        <p>
          <strong>Conversão para R$/km e R$/MJ:</strong> em R$/km, aplica os rendimentos
          ativos no simulador (Diesel {formatNumber(dieselConsumption, 2)} km/L · GNV{' '}
          {formatNumber(gnvConsumption, 2)} km/m³ · Elétrico{' '}
          {formatNumber(eletricoBaseConsumption, 2)} km/kWh ×{' '}
          {Math.round(eletricoChargeEfficiency * 100)}% recarga), refletindo apenas o
          custo energético (sem ARLA ou manutenção). Séries históricas são referências
          passadas, não projeções de preços futuros.
        </p>
      </ChapterMethodology>
    </div>
  );
};
