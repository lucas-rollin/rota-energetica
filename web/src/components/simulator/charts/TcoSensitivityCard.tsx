import React, { useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { CustomChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import {
  calculateTcoTornado,
  computeEnergyBreakEvenPrice,
  type BreakEvenDriverId,
  type ComparableAlternativeId,
} from '../../../lib/calc/sensitivity';
import { ALTERNATIVE_FUEL_ORDER, FUEL_THEME } from '../../../lib/theme/fuels';
import { useDarkMode } from '../../../lib/theme/useDarkMode';
import type { SimulationParameters } from '../../../lib/types/parameters';
import { formatCurrency, formatPercent } from '../../../lib/utils/format';
import { ChartContainer } from '../../common/ChartContainer';
import { useEChartsInstance } from '../../common/useEChartsInstance';
import {
  buildTornadoOption,
  buildTornadoTableAndSummary,
  describeBreakEven,
  formatSignedCurrency,
} from './tcoSensitivityModel';

echarts.use([
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  AriaComponent,
  SVGRenderer,
]);

interface TcoSensitivityCardProps {
  /** Active (effective) parameters the results were simulated with. */
  params: SimulationParameters;
  horizonYears: number;
  fleetSize?: number;
  /** Diesel label for the active biodiesel blend (see `getDieselLabel`). */
  dieselLabel?: string;
}

const ALT_NAMES: Record<ComparableAlternativeId, string> = {
  gnv: 'GNV',
  biometano: 'Biometano',
  eletrico: 'Elétrico',
};

const ENERGY_SHORT_NAMES: Record<ComparableAlternativeId, string> = {
  gnv: 'GNV',
  biometano: 'Biometano',
  eletrico: 'Eletricidade',
};

const SECONDARY_BREAK_EVEN_IDS: readonly BreakEvenDriverId[] = [
  'dieselPrice',
  'altPurchasePrice',
  'annualDistance',
];

function unitDenominator(unit: string): string {
  const parts = unit.split('/');
  return parts.length > 1 ? `/${parts.slice(1).join('/')}` : '';
}

export const TcoSensitivityCard: React.FC<TcoSensitivityCardProps> = ({
  params,
  horizonYears,
  fleetSize = 1,
  dieselLabel = FUEL_THEME.diesel.label,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const [sensitivityAlt, setSensitivityAlt] =
    useState<ComparableAlternativeId>('eletrico');
  const isDark = useDarkMode();

  const labels = useMemo(
    () => ({ alternativeName: ALT_NAMES[sensitivityAlt], dieselName: dieselLabel }),
    [sensitivityAlt, dieselLabel]
  );

  const tornado = useMemo(
    () => calculateTcoTornado(params, sensitivityAlt, fleetSize),
    [params, sensitivityAlt, fleetSize]
  );

  const energyBreakEven = useMemo(
    () => computeEnergyBreakEvenPrice(params, sensitivityAlt, fleetSize),
    [params, sensitivityAlt, fleetSize]
  );

  const { tableData, summaryText } = useMemo(
    () => buildTornadoTableAndSummary({ tornado, params, labels, horizonYears }),
    [tornado, params, labels, horizonYears]
  );

  const chartOption = useMemo<echarts.EChartsCoreOption>(
    () => buildTornadoOption({ tornado, params, labels, isDark }),
    [tornado, params, labels, isDark]
  );

  useEChartsInstance(chartRef, chartOption);

  const horizonLabel = `${horizonYears} ${horizonYears === 1 ? 'ano' : 'anos'}`;
  const secondaryBreakEvens = tornado.breakEvens.filter((b) =>
    SECONDARY_BREAK_EVEN_IDS.includes(b.id)
  );

  const controls = (
    <div className="join" role="group" aria-label="Alternativa comparada ao Diesel">
      {ALTERNATIVE_FUEL_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          className={`join-item btn btn-xs ${
            sensitivityAlt === id ? 'btn-primary' : 'btn-ghost text-base-content/75'
          }`}
          onClick={() => setSensitivityAlt(id)}
          aria-pressed={sensitivityAlt === id}
        >
          {ALT_NAMES[id]}
        </button>
      ))}
    </div>
  );

  const subHeader = (
    <div className="bg-base-200/40 border-base-300/60 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs">
      <span className="text-base-content/75">
        Cenário atual ({labels.alternativeName} vs. {dieselLabel}):{' '}
        <strong className="text-base-content font-mono">
          {formatSignedCurrency(tornado.baseGap)}
        </strong>
      </span>
      <span className="text-base-content/75 flex flex-row items-center gap-1">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {labels.alternativeName} mais barato | {dieselLabel} mais barato
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </div>
  );

  const energyUnitSuffix = unitDenominator(energyBreakEven.unit);
  const energyBadgeLabel =
    energyBreakEven.breakEvenPrice !== null
      ? `${ENERGY_SHORT_NAMES[sensitivityAlt]} abaixo de ${formatCurrency(energyBreakEven.breakEvenPrice, 2)}${energyUnitSuffix}${
          energyBreakEven.relativeMargin !== null
            ? ` (${formatPercent(energyBreakEven.relativeMargin * 100, 0)} vs. atual)`
            : ''
        }`
      : `${ENERGY_SHORT_NAMES[sensitivityAlt]}: não empata mesmo grátis`;

  const chartCaption = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-base-content/85 font-semibold">
          Pontos de empate de {labels.alternativeName} frente ao {dieselLabel} (uma
          premissa por vez):
        </p>
        <span
          className={`rounded px-2 py-0.5 text-xs font-semibold ${
            energyBreakEven.status === 'already_cheaper'
              ? 'text-success bg-success/10 border-success/25 border'
              : 'text-error bg-error/10 border-error/25 border'
          }`}
        >
          {energyBadgeLabel}
        </span>
      </div>
      <ul
        className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-3"
        aria-label="Pontos de empate"
      >
        {secondaryBreakEvens.map((b) => (
          <li
            key={b.id}
            className="before:text-base-content/40 before:mr-1.5 before:content-['•']"
          >
            {describeBreakEven(b, params, sensitivityAlt)}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <ChartContainer
      id="tco-sensitivity"
      title={`Sensibilidade e Pontos de Empate (${horizonLabel})`}
      subtitle="Quanto cada premissa desloca o TCO frente ao Diesel"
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
        aria-label={`Gráfico tornado da diferença de TCO entre ${labels.alternativeName} e ${dieselLabel}, uma premissa por vez`}
      />
    </ChartContainer>
  );
};
