import React, { useMemo, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkPointComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type {
  AlternativeId,
  SimulationParameters,
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import type { SimulationResults } from '../../../lib/types/scenario';
import {
  calculateYearlyCumulativeCosts,
  getDieselPaybackOutcomes,
} from '../../../lib/calc/payback';
import {
  FUEL_ORDER,
  FUEL_THEME,
  getDieselLabel,
  getFuelHex,
} from '../../../lib/theme/fuels';
import { useDarkMode } from '../../../lib/theme/useDarkMode';
import { formatCurrency, formatNumber } from '../../../lib/utils/format';
import { ChartContainer, type ChartTableData } from '../../common/ChartContainer';
import { useEChartsInstance } from '../../common/useEChartsInstance';
import { buildPaybackTimelineOption } from './paybackTimelineOption';

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkPointComponent,
  TitleComponent,
  AriaComponent,
  SVGRenderer,
]);

interface PaybackTimelineChartProps {
  results: SimulationResults;
  params: SimulationParameters;
  fleetSize?: number;
  segment?: VehicleSegmentId;
}

const SHORT_ALT_LABELS: Record<AlternativeId, string> = {
  diesel: FUEL_THEME.diesel.label,
  gnv: 'GNV',
  biometano: 'Biometano',
  eletrico: 'Elétrico',
};

const ALTERNATIVE_IDS: { id: AlternativeId; name: string }[] = FUEL_ORDER.map((id) => ({
  id,
  name: SHORT_ALT_LABELS[id],
}));

export const PaybackTimelineChart: React.FC<PaybackTimelineChartProps> = ({
  results,
  params,
  fleetSize = 1,
  segment = 'truck',
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const isDark = useDarkMode();

  const horizonYears = Math.max(1, Math.round(params.general.horizon_years.value));
  const dieselLabel = getDieselLabel(params.general.biodiesel_blend.value);
  const alternatives = useMemo(
    () =>
      ALTERNATIVE_IDS.map((alt) => ({
        id: alt.id,
        name: alt.id === 'diesel' ? dieselLabel : alt.name,
        color: getFuelHex(alt.id, isDark),
      })),
    [dieselLabel, isDark]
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
      return `Ponto de equilíbrio (payback) frente ao Diesel: ${parts.join(' · ')}.`;
    }
    return `Ponto de equilíbrio (payback) frente ao Diesel: nenhum supera o Diesel no horizonte de ${resaleYearLabel}.`;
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

  const chartOption = useMemo<echarts.EChartsCoreOption>(
    () =>
      buildPaybackTimelineOption({
        yearlyData,
        horizonYears,
        fleetSize,
        alternatives,
        isDark,
        segment,
      }),
    [yearlyData, horizonYears, fleetSize, alternatives, isDark, segment]
  );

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
