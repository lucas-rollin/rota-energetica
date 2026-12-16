import React, { useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, CustomChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import {
  calculateTcoTornado,
  COMPARABLE_ALTERNATIVE_IDS,
  type ComparableAlternativeId,
} from '../../../lib/calc/sensitivity';
import type { AlternativeId, SimulationParameters } from '../../../lib/types/parameters';
import type { SimulationResults } from '../../../lib/types/scenario';
import { FUEL_ORDER, FUEL_THEME } from '../../../lib/theme/fuels';
import { useDarkMode } from '../../../lib/theme/useDarkMode';
import { ChartContainer } from '../../common/ChartContainer';
import { useEChartsInstance } from '../../common/useEChartsInstance';
import {
  buildTcoComparisonOption,
  buildTcoComparisonTableAndSummary,
  type TcoBreakdownMode,
} from './tcoComparisonModel';
import {
  buildTornadoOption,
  buildTornadoTableAndSummary,
  describeBreakEven,
  formatSignedCurrency,
} from './tcoSensitivityModel';
import { ArrowRight, ArrowLeft } from 'lucide-react';

// Register necessary ECharts components once
echarts.use([
  BarChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  AriaComponent,
  SVGRenderer,
]);

interface TcoComparisonChartProps {
  results: SimulationResults;
  /** Active (effective) parameters the results were simulated with. */
  params: SimulationParameters;
  horizonYears: number;
  fleetSize?: number;
  /** Diesel label for the active biodiesel blend (see `getDieselLabel`). */
  dieselLabel?: string;
}

type TcoMetricMode = TcoBreakdownMode | 'sensitivity';

const SHORT_ALT_LABELS: Record<AlternativeId, string> = {
  diesel: FUEL_THEME.diesel.label,
  gnv: 'GNV',
  biometano: 'Biometano',
  eletrico: 'Elétrico',
};

const ALTERNATIVES: { id: AlternativeId; name: string }[] = FUEL_ORDER.map((id) => ({
  id,
  name: SHORT_ALT_LABELS[id],
}));

const ALT_NAMES: Record<ComparableAlternativeId, string> = {
  gnv: 'GNV',
  biometano: 'Biometano',
  eletrico: 'Elétrico',
};

export const TcoComparisonChart: React.FC<TcoComparisonChartProps> = ({
  results,
  params,
  horizonYears,
  fleetSize = 1,
  dieselLabel = FUEL_THEME.diesel.label,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const alternatives = useMemo(
    () =>
      ALTERNATIVES.map((alt) =>
        alt.id === 'diesel' ? { ...alt, name: dieselLabel } : alt
      ),
    [dieselLabel]
  );
  const [metricMode, setMetricMode] = useState<TcoMetricMode>('total');
  const [sensitivityAlt, setSensitivityAlt] =
    useState<ComparableAlternativeId>('eletrico');
  const isDark = useDarkMode();
  const isSensitivity = metricMode === 'sensitivity';

  const labels = useMemo(
    () => ({ alternativeName: ALT_NAMES[sensitivityAlt], dieselName: dieselLabel }),
    [sensitivityAlt, dieselLabel]
  );

  const tornado = useMemo(
    () => (isSensitivity ? calculateTcoTornado(params, sensitivityAlt, fleetSize) : null),
    [isSensitivity, params, sensitivityAlt, fleetSize]
  );

  const { tableData, summaryText } = useMemo(
    () =>
      tornado
        ? buildTornadoTableAndSummary({ tornado, params, labels, horizonYears })
        : buildTcoComparisonTableAndSummary({
            results,
            alternatives,
            metricMode: metricMode as TcoBreakdownMode,
            horizonYears,
            fleetSize,
          }),
    [tornado, params, labels, results, alternatives, metricMode, horizonYears, fleetSize]
  );

  const chartOption = useMemo<echarts.EChartsCoreOption>(
    () =>
      tornado
        ? buildTornadoOption({ tornado, params, labels, isDark })
        : buildTcoComparisonOption({
            results,
            alternatives,
            metricMode: metricMode as TcoBreakdownMode,
            fleetSize,
            isDark,
          }),
    [tornado, params, labels, results, alternatives, metricMode, fleetSize, isDark]
  );

  useEChartsInstance(chartRef, chartOption);

  const modeButton = (mode: TcoMetricMode, label: string) => (
    <button
      type="button"
      className={`join-item btn btn-xs ${
        metricMode === mode ? 'btn-primary' : 'btn-ghost text-base-content/70'
      }`}
      onClick={() => setMetricMode(mode)}
      aria-pressed={metricMode === mode}
    >
      {label}
    </button>
  );

  const controls = (
    <div className="join" role="group" aria-label="Métrica do TCO">
      {modeButton('total', 'Valor Total (R$)')}
      {modeButton('perKm', 'Por Quilômetro (R$/km)')}
      {modeButton('sensitivity', 'Sensibilidade')}
    </div>
  );

  const subHeader = tornado ? (
    <div className="bg-base-200/40 border-base-300/60 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base-content/75 font-medium">
          Comparar com {dieselLabel}:
        </span>
        <div className="join" role="group" aria-label="Alternativa comparada ao Diesel">
          {COMPARABLE_ALTERNATIVE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`join-item btn btn-xs ${
                sensitivityAlt === id ? 'btn-secondary' : 'btn-ghost text-base-content/70'
              }`}
              onClick={() => setSensitivityAlt(id)}
              aria-pressed={sensitivityAlt === id}
            >
              {ALT_NAMES[id]}
            </button>
          ))}
        </div>
      </div>
      <div className="text-base-content/75 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span>
          Cenário atual:{' '}
          <strong className="text-base-content font-mono">
            {formatSignedCurrency(tornado.baseGap)}
          </strong>
        </span>
        <span aria-hidden="true" className="text-base-content/35 hidden sm:inline">
          ·
        </span>
        <span className="text-base-content/70 flex flex-row items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          {labels.alternativeName} mais barato | {dieselLabel} mais barato
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  ) : undefined;

  const horizonLabel = `${horizonYears} ${horizonYears === 1 ? 'ano' : 'anos'}`;
  const chartTitle = isSensitivity
    ? `Sensibilidade do TCO (${horizonLabel})`
    : `Composição do TCO (${horizonLabel})`;

  const chartCaption = tornado ? (
    <div className="space-y-1.5">
      <p className="text-base-content/85 font-semibold">
        Pontos de empate frente ao {dieselLabel} (uma premissa por vez):
      </p>
      <ul
        className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2"
        aria-label="Pontos de empate"
      >
        {tornado.breakEvens.map((b) => (
          <li
            key={b.id}
            className="before:text-base-content/40 before:mr-1.5 before:content-['•']"
          >
            {describeBreakEven(b, params, sensitivityAlt)}
          </li>
        ))}
      </ul>
    </div>
  ) : undefined;

  const chartAriaLabel = isSensitivity
    ? `Gráfico tornado da diferença de TCO entre ${labels.alternativeName} e ${dieselLabel}, uma premissa por vez`
    : `Gráfico de barras empilhadas comparando a composição do TCO entre ${dieselLabel}, GNV, Biometano e Elétrico`;

  return (
    <ChartContainer
      id="tco-comparison"
      title={chartTitle}
      caption={chartCaption}
      summaryText={summaryText}
      tableData={tableData}
      controls={controls}
      subHeader={subHeader}
    >
      <div
        ref={chartRef}
        className="h-80 w-full sm:h-80 md:h-84"
        role="img"
        aria-label={chartAriaLabel}
      />
    </ChartContainer>
  );
};
