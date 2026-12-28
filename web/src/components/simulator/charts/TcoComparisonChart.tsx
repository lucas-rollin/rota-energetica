import React, { useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { AlternativeId, VehicleSegmentId } from '../../../lib/types/parameters';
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

// Register necessary ECharts components once
echarts.use([
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  AriaComponent,
  SVGRenderer,
]);

interface TcoComparisonChartProps {
  results: SimulationResults;
  horizonYears: number;
  fleetSize?: number;
  /** Diesel label for the active biodiesel blend (see `getDieselLabel`). */
  dieselLabel?: string;
  segment?: VehicleSegmentId;
}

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

export const TcoComparisonChart: React.FC<TcoComparisonChartProps> = ({
  results,
  horizonYears,
  fleetSize = 1,
  dieselLabel = FUEL_THEME.diesel.label,
  segment = 'truck',
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const alternatives = useMemo(
    () =>
      ALTERNATIVES.map((alt) =>
        alt.id === 'diesel' ? { ...alt, name: dieselLabel } : alt
      ),
    [dieselLabel]
  );
  const [metricMode, setMetricMode] = useState<TcoBreakdownMode>('total');
  const isDark = useDarkMode();

  const { tableData, summaryText } = useMemo(
    () =>
      buildTcoComparisonTableAndSummary({
        results,
        alternatives,
        metricMode,
        horizonYears,
        fleetSize,
        segment,
      }),
    [results, alternatives, metricMode, horizonYears, fleetSize, segment]
  );

  const chartOption = useMemo<echarts.EChartsCoreOption>(
    () =>
      buildTcoComparisonOption({
        results,
        alternatives,
        metricMode,
        fleetSize,
        isDark,
        segment,
      }),
    [results, alternatives, metricMode, fleetSize, isDark, segment]
  );

  useEChartsInstance(chartRef, chartOption);

  const modeButton = (mode: TcoBreakdownMode, label: string) => (
    <button
      type="button"
      className={`join-item btn btn-xs ${
        metricMode === mode ? 'btn-primary' : 'btn-ghost text-base-content/75'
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
    </div>
  );

  const horizonLabel = `${horizonYears} ${horizonYears === 1 ? 'ano' : 'anos'}`;

  return (
    <ChartContainer
      id="tco-comparison"
      title={`Composição do TCO (${horizonLabel})`}
      summaryText={summaryText}
      tableData={tableData}
      controls={controls}
    >
      <div
        ref={chartRef}
        className="h-80 w-full sm:h-80 md:h-84"
        role="img"
        aria-label={`Gráfico de barras empilhadas comparando a composição do TCO entre ${dieselLabel}, GNV, Biometano e Elétrico`}
      />
    </ChartContainer>
  );
};
