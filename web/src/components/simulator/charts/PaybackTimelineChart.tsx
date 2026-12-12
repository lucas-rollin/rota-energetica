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
import type { AlternativeId, SimulationParameters } from '../../../lib/types/parameters';
import type { SimulationResults } from '../../../lib/types/scenario';
import {
  calculateYearlyCumulativeCosts,
  getDieselPaybackOutcomes,
} from '../../../lib/calc/payback';
import { FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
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
}

const ALTERNATIVES: { id: AlternativeId; name: string; color: string }[] = [
  { id: 'diesel', name: FUEL_THEME.diesel.label, color: FUEL_THEME.diesel.hex },
  { id: 'gnv', name: 'GNV', color: FUEL_THEME.gnv.hex },
  { id: 'biometano', name: 'Biometano', color: FUEL_THEME.biometano.hex },
  { id: 'eletrico', name: 'Elétrico', color: FUEL_THEME.eletrico.hex },
];

export const PaybackTimelineChart: React.FC<PaybackTimelineChartProps> = ({
  results,
  params,
  fleetSize = 1,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const isDark = useDarkMode();

  const horizonYears = Math.max(1, Math.round(params.general.horizon_years.value));
  const dieselLabel = getDieselLabel(params.general.biodiesel_blend.value);
  const alternatives = useMemo(
    () =>
      ALTERNATIVES.map((alt) =>
        alt.id === 'diesel' ? { ...alt, name: dieselLabel } : alt
      ),
    [dieselLabel]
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
      return `Ponto de equilíbrio (payback) frente ao Diesel — ${parts.join(' · ')}.`;
    }
    return `Ponto de equilíbrio (payback) frente ao Diesel — Nenhum supera o Diesel no horizonte de ${resaleYearLabel}.`;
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
      }),
    [yearlyData, horizonYears, fleetSize, alternatives, isDark]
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
