import React, { useMemo, useRef, useEffect, useState } from 'react';
import * as echarts from 'echarts/core';
import { LineChart, type LineSeriesOption } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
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
import { SourceRef } from '../../common/SourceRef';
import { ChartContainer, type ChartTableData } from './ChartContainer';

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  MarkAreaComponent,
  AriaComponent,
  SVGRenderer,
]);

interface PriceHistoryChartProps {
  pricesHistory?: PricesHistory;
}

type RangeMode = 'recent' | 'anp' | 'all';
type UnitMode = 'nominal' | 'energy';

export const PriceHistoryChart: React.FC<PriceHistoryChartProps> = ({
  pricesHistory,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);
  const [rangeMode, setRangeMode] = useState<RangeMode>('recent');
  const [unitMode, setUnitMode] = useState<UnitMode>('nominal');
  const [loadedHistory, setLoadedHistory] = useState<PricesHistory | null>(null);
  const isDark = useDarkMode();

  useEffect(() => {
    if (pricesHistory) return;
    let active = true;
    import('../../../../../data/processed/prices_history.json').then((mod) => {
      if (active) {
        const data = ('default' in mod ? mod.default : mod) as unknown as PricesHistory;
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

  // Baseline 12-week window from diesel_s10
  const baselineWindow = useMemo(() => {
    const pts = dieselSeries?.series ?? [];
    if (pts.length === 0) return null;
    const recent12 = pts.slice(-12);
    return {
      startWeek: recent12[0].week,
      endWeek: recent12[recent12.length - 1].week,
    };
  }, [dieselSeries]);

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
      return unitMode === 'nominal' ? pt.price_nominal : (pt.price_mj ?? null);
    });
    const gnvData = weeks.map((w) => {
      const pt = gnvMap.get(w);
      if (!pt) return null;
      return unitMode === 'nominal' ? pt.price_nominal : (pt.price_mj ?? null);
    });
    const eletricoData = weeks.map((w) => {
      const pt = eletricoMap.get(w);
      if (!pt) return null;
      return unitMode === 'nominal' ? pt.price_nominal : (pt.price_mj ?? null);
    });
    const brentData = weeks.map((w) => brentMap.get(w)?.price_nominal ?? null);

    // Baseline 12-week markArea coords if visible in current week window
    type MarkAreaData = NonNullable<NonNullable<LineSeriesOption['markArea']>['data']>;
    const markAreaData: MarkAreaData =
      baselineWindow &&
      weeks.includes(baselineWindow.startWeek) &&
      weeks.includes(baselineWindow.endWeek)
        ? [
            [
              {
                name: 'Janela Base (12 sem.)',
                xAxis: baselineWindow.startWeek,
              },
              {
                xAxis: baselineWindow.endWeek,
              },
            ],
          ]
        : [];

    const chartTheme = getChartTheme(isDark);
    const { tooltipBg, tooltipBorder, tooltipText, axisBorder, gridLine } = chartTheme;

    const seriesList: LineSeriesOption[] = [
      {
        name:
          unitMode === 'nominal'
            ? `Diesel S10 (${dieselSeries?.unit_nominal ?? 'R$/L'})`
            : 'Diesel S10 (R$/MJ)',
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
      },
      {
        name:
          unitMode === 'nominal'
            ? `GNV (${gnvSeries?.unit_nominal ?? 'R$/m³'})`
            : 'GNV (R$/MJ)',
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
        name:
          unitMode === 'nominal'
            ? `Elétrico (${eletricoSeries.unit_nominal ?? 'R$/kWh'})`
            : 'Elétrico (R$/MJ)',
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
                name: 'Custo Energético (R$/MJ)',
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
    baselineWindow,
    dieselSeries,
    gnvSeries,
    eletricoSeries,
    brentSeries,
    activeHistory,
    isDark,
  ]);

  useEffect(() => {
    return () => {
      if (chartInstance.current) {
        chartInstance.current.dispose();
        chartInstance.current = null;
      }
    };
  }, []);

  const summaryText = activeHistory
    ? `Série semanal histórica (${weeks[0] ?? '-'} a ${weeks[weeks.length - 1] ?? '-'}) para ${referenceUf}: Diesel S10, GNV (ANP), Eletricidade A4 Verde com ICMS histórico de SC — 25% até jun/2022 e 17% a partir de jul/2022 via LC 194/2022 + PIS/COFINS 5,5%, sem bandeiras (ANEEL/CELESC) — e Brent (EIA). Janela padrão de 12 semanas destacada (${baselineWindow?.startWeek ?? ''} a ${baselineWindow?.endWeek ?? ''}); ${fallbackCount} semanas no período usaram fallback nacional (BR).`
    : `Carregando série semanal histórica (ANP, ANEEL e EIA) para ${referenceUf}...`;

  const sourceAttribution = (
    <>
      <span className="font-semibold">Fontes:</span>
      <span>ANP — Diesel S10 e GNV ({referenceUf})</span>
      <SourceRef id={dieselSeries?.source_id ?? 'P01'} context="Série Histórica ANP" />
      {dieselSeries?.retrieved_at && (
        <span className="font-mono text-[11px] opacity-90">
          (acesso {dieselSeries.retrieved_at})
        </span>
      )}
      {eletricoSeries?.series.length ? (
        <>
          <span>· ANEEL — Tarifa A4 Verde ({referenceUf})</span>
          <SourceRef id={eletricoSeries.source_id} context="Série Histórica ANEEL" />
          {eletricoSeries.retrieved_at && (
            <span className="font-mono text-[11px] opacity-90">
              (acesso {eletricoSeries.retrieved_at})
            </span>
          )}
        </>
      ) : null}
      <span>· EIA — Petróleo Brent</span>
      <SourceRef id={brentSeries?.source_id ?? 'P02'} context="Série Histórica Brent" />
      {brentSeries?.retrieved_at && (
        <span className="font-mono text-[11px] opacity-90">
          (acesso {brentSeries.retrieved_at})
        </span>
      )}
    </>
  );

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
            onClick={() => setRangeMode(opt.id)}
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
        <button
          type="button"
          onClick={() => setUnitMode('nominal')}
          aria-pressed={unitMode === 'nominal'}
          className={`join-item btn btn-xs ${
            unitMode === 'nominal' ? 'btn-primary' : 'btn-ghost text-base-content/70'
          }`}
        >
          Original
        </button>
        <button
          type="button"
          onClick={() => setUnitMode('energy')}
          aria-pressed={unitMode === 'energy'}
          className={`join-item btn btn-xs ${
            unitMode === 'energy' ? 'btn-primary' : 'btn-ghost text-base-content/70'
          }`}
        >
          R$/MJ
        </button>
      </div>
    </div>
  );

  return (
    <ChartContainer
      id="price-history"
      title={`Histórico Semanal (${referenceUf} · ANP, ANEEL & EIA)`}
      summaryText={summaryText}
      sourceAttribution={sourceAttribution}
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
  );
};
