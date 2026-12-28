import React, { useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { ArrowUp } from 'lucide-react';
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
  useSharedSegment,
  useSharedSimulationParams,
} from '../../lib/calc/paramsStore';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { usePricesHistory } from '../../lib/data/usePricesHistory';
import { SEGMENT_META } from '../../lib/theme/segments';
import { useDarkMode } from '../../lib/theme/useDarkMode';
import type { SimulationParameters } from '../../lib/types/parameters';
import type { PricesHistory } from '../../lib/types/prices';
import { formatNumber } from '../../lib/utils/format';
import {
  ChapterMethodology,
  type ChapterMethodologySource,
} from '../common/ChapterMethodology';
import { ChartContainer } from '../common/ChartContainer';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { useEChartsInstance } from '../common/useEChartsInstance';
import {
  buildPriceHistoryTableData,
  getRecentStartWeek,
  indexPriceHistory,
  type HighlightWindow,
  type RangeMode,
  type UnitMode,
} from './priceHistoryData';
import { buildPriceHistoryChartOption } from './priceHistoryOption';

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

const PriceHistoryChartContent: React.FC<PriceHistoryChartProps> = ({
  pricesHistory,
  defaults = DEFAULT_PARAMETERS,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const [unitMode, setUnitMode] = useState<UnitMode>('per_km');
  const {
    history: loadedHistory,
    failed: loadFailed,
    retry: retryLoad,
  } = usePricesHistory(!pricesHistory);
  const isDark = useDarkMode();
  const liveParams = useSharedSimulationParams(defaults);
  const activeSegment = useSharedSegment('truck');
  const sharedPriceWindow = useSharedPriceWindow();
  const windowKey = sharedPriceWindow
    ? `${sharedPriceWindow.startWeek}:${sharedPriceWindow.endWeek}`
    : null;
  const [manualRange, setManualRange] = useState<{
    mode: RangeMode;
    windowKey: string | null;
  }>({ mode: 'recent', windowKey: null });

  const activeHistory = pricesHistory ?? loadedHistory;
  const recentStartWeek = useMemo(
    () => getRecentStartWeek(activeHistory),
    [activeHistory]
  );

  // Automatically expand to 2015+ when a period older than the rolling 1-year window
  // is chosen in "Preços de Energia", while still honoring manual range toggles.
  const rangeMode: RangeMode =
    manualRange.windowKey === windowKey
      ? manualRange.mode
      : sharedPriceWindow &&
          recentStartWeek !== null &&
          sharedPriceWindow.startWeek < recentStartWeek
        ? 'anp'
        : manualRange.mode;

  const dieselConsumption = liveParams?.vehicles.diesel.consumption?.value ?? 2.5;
  const gnvConsumption = liveParams?.vehicles.gnv.consumption?.value ?? 2.3;
  const eletricoBaseConsumption = liveParams?.vehicles.eletrico.consumption?.value ?? 0.8;
  const eletricoChargeEfficiency =
    liveParams?.vehicles.eletrico.charging_efficiency?.value ?? 0.9;
  const eletricoEffectiveConsumption = eletricoBaseConsumption * eletricoChargeEfficiency;

  const referenceUf = activeHistory?.reference_uf ?? 'SC';
  const dieselSeries = activeHistory?.fuels.diesel_s10;
  const gnvSeries = activeHistory?.fuels.gnv;
  const eletricoSeries = activeHistory?.fuels.eletrico;
  const brentSeries = activeHistory?.fuels.brent;

  const highlightWindow = useMemo<HighlightWindow | null>(() => {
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

  const indexed = useMemo(
    () => indexPriceHistory(activeHistory, rangeMode, unitMode),
    [activeHistory, rangeMode, unitMode]
  );

  const tableData = useMemo(
    () =>
      buildPriceHistoryTableData({
        indexed,
        unitMode,
        referenceUf,
        dieselSeries,
        gnvSeries,
        eletricoSeries,
        brentSeries,
        dieselConsumption,
        gnvConsumption,
        eletricoEffectiveConsumption,
      }),
    [
      indexed,
      unitMode,
      referenceUf,
      dieselSeries,
      gnvSeries,
      eletricoSeries,
      brentSeries,
      dieselConsumption,
      gnvConsumption,
      eletricoEffectiveConsumption,
    ]
  );

  const chartOption = useMemo(() => {
    if (!activeHistory) return null;
    return buildPriceHistoryChartOption({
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
    });
  }, [
    activeHistory,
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
  ]);

  useEChartsInstance(chartRef, chartOption);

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
    ? `Série semanal histórica (${indexed.weeks[0] ?? '-'} a ${indexed.weeks[indexed.weeks.length - 1] ?? '-'}) para ${referenceUf}: Diesel S10, GNV (ANP), Eletricidade A4 Verde com ICMS histórico de SC — 25% até jun/2022 e 17% a partir de jul/2022 via LC 194/2022 + PIS/COFINS 5,5%, sem bandeiras (ANEEL/CELESC) — e Brent (EIA).${perKmContext} ${highlightedRangeLabel}; ${indexed.fallbackCount} semanas no período usaram fallback nacional (BR).`
    : loadFailed
      ? 'Não foi possível carregar a série histórica de preços.'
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
            { id: 'recent', label: 'Último ano' },
            { id: 'anp', label: 'Desde 2015' },
            { id: 'all', label: 'Brent 1987+' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setManualRange({ mode: opt.id, windowKey });
              if (opt.id === 'all' && unitMode !== 'nominal') {
                setUnitMode('nominal');
              }
            }}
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
            onClick={() => {
              setUnitMode(opt.id);
              if (opt.id !== 'nominal' && rangeMode === 'all') {
                setManualRange({ mode: 'anp', windowKey });
              }
            }}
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
        {unitMode === 'per_km' && (
          <div className="bg-base-200/50 border-base-300/60 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
            <span className="text-base-content/85">
              <strong>
                Base em R$/km ({SEGMENT_META[activeSegment].label} · apenas energia):
              </strong>{' '}
              Diesel{' '}
              <span className="font-mono font-semibold">
                {formatNumber(dieselConsumption, 1)} km/L
              </span>{' '}
              · GNV{' '}
              <span className="font-mono font-semibold">
                {formatNumber(gnvConsumption, 1)} km/m³
              </span>{' '}
              · Elétrico{' '}
              <span className="font-mono font-semibold">
                {formatNumber(eletricoBaseConsumption, 2)} km/kWh
              </span>{' '}
              <span className="text-base-content/70">
                (×{Math.round(eletricoChargeEfficiency * 100)}% ={' '}
                {formatNumber(eletricoEffectiveConsumption, 2)} na rede)
              </span>
            </span>
            <a
              href="#simulador"
              className="link link-primary flex shrink-0 items-center gap-0.5 font-semibold"
            >
              Ajustar rendimentos
              <ArrowUp className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        <div className="relative">
          <div
            ref={chartRef}
            className="h-80 w-full sm:h-80 md:h-84"
            role="img"
            aria-label="Gráfico de linhas mostrando séries históricas semanais de Diesel S10, GNV, Eletricidade A4 Verde e Petróleo Brent"
          />
          {!activeHistory && !loadFailed && (
            <div className="text-base-content/75 pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium">
              Carregando série histórica de preços...
            </div>
          )}
          {!activeHistory && loadFailed && (
            <div
              role="alert"
              className="text-base-content/85 absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-medium"
            >
              <span>Não foi possível carregar a série histórica de preços.</span>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={retryLoad}
              >
                Tentar novamente
              </button>
            </div>
          )}
        </div>
      </ChartContainer>

      <ChapterMethodology
        title="Metodologia das séries históricas e fontes"
        sources={historySources}
      >
        <p>
          <strong>Diesel S10 e GNV na bomba:</strong> mediana semanal da ANP por município
          em {referenceUf}, com fallback para o Brasil em semanas com menos de 3
          municípios amostrados, caso de {indexed.fallbackCount} semanas no período. A
          tarifa de garagem TG6 não integra esta série.
        </p>
        <p>
          <strong>Eletricidade A4 Verde:</strong> tarifa homologada da ANEEL para a CELESC
          em média tensão, somando energia fora de ponta e demanda de 400 kW amortizada em
          40 MWh/mês, com ICMS histórico de SC e PIS/COFINS efetivo de 5,5% sem ICMS na
          base, sem bandeiras tarifárias.
        </p>
        <p>
          <strong>Conversão para R$/km e R$/MJ:</strong> a visão em R$/MJ divide o preço
          nominal pelo poder calorífico inferior de cada combustível no BEN/EPE. Já a
          visão em R$/km aplica apenas o consumo energético ativo no simulador, sem ARLA
          ou manutenção: Diesel {formatNumber(dieselConsumption, 2)} km/L, GNV{' '}
          {formatNumber(gnvConsumption, 2)} km/m³ e Elétrico{' '}
          {formatNumber(eletricoBaseConsumption, 2)} km/kWh com{' '}
          {Math.round(eletricoChargeEfficiency * 100)}% de eficiência de recarga. Séries
          passadas não projetam preços futuros.
        </p>
      </ChapterMethodology>
    </div>
  );
};

export const PriceHistoryChart = withErrorBoundary(
  PriceHistoryChartContent,
  'Histórico de Preços'
);
