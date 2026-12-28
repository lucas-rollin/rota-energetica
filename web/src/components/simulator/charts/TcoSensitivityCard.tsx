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
import type {
  SimulationParameters,
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import type { PayloadCapacityOptions } from '../../../lib/types/scenario';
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
  /** Optional weight-limited payload capacity options (NREL V13 §2.3.3). */
  payloadOptions?: PayloadCapacityOptions;
  segment?: VehicleSegmentId;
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
  payloadOptions,
  segment = 'truck',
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
    () => calculateTcoTornado(params, sensitivityAlt, fleetSize, payloadOptions),
    [params, sensitivityAlt, fleetSize, payloadOptions]
  );

  const energyBreakEven = useMemo(
    () => computeEnergyBreakEvenPrice(params, sensitivityAlt, fleetSize, payloadOptions),
    [params, sensitivityAlt, fleetSize, payloadOptions]
  );

  const { tableData, summaryText } = useMemo(
    () => buildTornadoTableAndSummary({ tornado, params, labels, horizonYears, segment }),
    [tornado, params, labels, horizonYears, segment]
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
    <div className="bg-base-200/40 border-base-300/60 flex flex-col gap-1.5 rounded-lg border px-3 py-1.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
      <span className="text-base-content/75">
        Cenário atual ({labels.alternativeName} vs. {dieselLabel}):{' '}
        <strong className="text-base-content font-mono whitespace-nowrap">
          {formatSignedCurrency(tornado.baseGap)}
        </strong>
      </span>
      <span className="text-base-content/75 border-base-300/50 flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t pt-1 sm:w-auto sm:justify-end sm:border-t-0 sm:pt-0">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{labels.alternativeName} mais barato</span>
        </span>
        <span className="text-base-content/35 hidden sm:inline" aria-hidden="true">
          |
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span>{dieselLabel} mais barato</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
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
      <ul className="space-y-1" aria-label="Pontos de empate">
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
