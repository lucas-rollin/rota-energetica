import type { AlternativeId, SimulationParameters } from '../types/parameters';
import { simulate } from './simulator';

/**
 * One-at-a-time (OAT) sensitivity of the TCO gap between an alternative and Diesel
 * (Methodology §4.7). Every perturbation is evaluated through `simulate()` so the
 * sensitivity can never drift from the main model.
 */

/** Relative perturbation applied to prices, purchase price, maintenance and distance. */
export const OAT_RELATIVE_PERTURBATION = 0.2;
/** Absolute perturbation (fraction) applied to the alternative's residual value ratio. */
export const OAT_RESIDUAL_DELTA = 0.15;
/** Absolute perturbation (fraction a.a.) applied to the discount rate. */
export const OAT_DISCOUNT_RATE_DELTA = 0.03;

export type ComparableAlternativeId = Exclude<AlternativeId, 'diesel'>;

export const COMPARABLE_ALTERNATIVE_IDS: ComparableAlternativeId[] = [
  'gnv',
  'biometano',
  'eletrico',
];

export type SensitivityDriverId =
  | 'dieselPrice'
  | 'altEnergyPrice'
  | 'altPurchasePrice'
  | 'annualDistance'
  | 'altResidual'
  | 'altMaintenance'
  | 'discountRate';

export type BreakEvenDriverId = Extract<
  SensitivityDriverId,
  'dieselPrice' | 'altEnergyPrice' | 'altPurchasePrice' | 'annualDistance'
>;

export const BREAK_EVEN_DRIVER_IDS: BreakEvenDriverId[] = [
  'dieselPrice',
  'altEnergyPrice',
  'altPurchasePrice',
  'annualDistance',
];

interface DriverDefinition {
  id: SensitivityDriverId;
  read: (p: SimulationParameters, alt: ComparableAlternativeId) => number;
  write: (p: SimulationParameters, alt: ComparableAlternativeId, value: number) => void;
  range: (base: number) => [number, number];
}

const relativeRange = (base: number): [number, number] => [
  base * (1 - OAT_RELATIVE_PERTURBATION),
  base * (1 + OAT_RELATIVE_PERTURBATION),
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const DRIVERS: DriverDefinition[] = [
  {
    id: 'dieselPrice',
    read: (p) => p.vehicles.diesel.energy_price.value,
    write: (p, _alt, v) => {
      p.vehicles.diesel.energy_price.value = v;
    },
    range: relativeRange,
  },
  {
    id: 'altEnergyPrice',
    read: (p, alt) => p.vehicles[alt].energy_price.value,
    write: (p, alt, v) => {
      p.vehicles[alt].energy_price.value = v;
    },
    range: relativeRange,
  },
  {
    id: 'altPurchasePrice',
    read: (p, alt) => p.vehicles[alt].vehicle_purchase_price.value,
    write: (p, alt, v) => {
      p.vehicles[alt].vehicle_purchase_price.value = v;
    },
    range: relativeRange,
  },
  {
    id: 'annualDistance',
    read: (p) => p.general.annual_distance_km.value,
    write: (p, _alt, v) => {
      p.general.annual_distance_km.value = v;
    },
    range: relativeRange,
  },
  {
    id: 'altResidual',
    read: (p, alt) => p.vehicles[alt].residual_value_ratio.value,
    write: (p, alt, v) => {
      p.vehicles[alt].residual_value_ratio.value = v;
    },
    range: (base) => [
      clamp(base - OAT_RESIDUAL_DELTA, 0, 1),
      clamp(base + OAT_RESIDUAL_DELTA, 0, 1),
    ],
  },
  {
    id: 'altMaintenance',
    read: (p, alt) => p.vehicles[alt].maintenance_cost_per_km.value,
    write: (p, alt, v) => {
      p.vehicles[alt].maintenance_cost_per_km.value = v;
    },
    range: relativeRange,
  },
  {
    id: 'discountRate',
    read: (p) => p.general.discount_rate.value,
    write: (p, _alt, v) => {
      p.general.discount_rate.value = v;
    },
    range: (base) => [
      Math.max(0, base - OAT_DISCOUNT_RATE_DELTA),
      base + OAT_DISCOUNT_RATE_DELTA,
    ],
  },
];

const BREAK_EVEN_SET = new Set<SensitivityDriverId>(BREAK_EVEN_DRIVER_IDS);

export interface TornadoDriverResult {
  id: SensitivityDriverId;
  baseInput: number;
  lowInput: number;
  highInput: number;
  /** TCO gap (alternative − Diesel) × fleet with the input at its low value. */
  gapAtLowInput: number;
  /** TCO gap (alternative − Diesel) × fleet with the input at its high value. */
  gapAtHighInput: number;
  /** |gapAtHighInput − gapAtLowInput| */
  span: number;
  /** True when either end of the range flips which option is cheaper. */
  flipsRanking: boolean;
}

export interface BreakEvenResult {
  id: BreakEvenDriverId;
  baseInput: number;
  /** Input value at which the alternative's TCO equals Diesel's; null when unreachable. */
  breakEvenInput: number | null;
  /** (breakEvenInput / baseInput) − 1 */
  relativeChange: number | null;
  /** Side of the break-even value on which the alternative is cheaper than Diesel. */
  alternativeWinsWhen: 'above' | 'below' | null;
}

export interface TcoTornadoResult {
  alternativeId: ComparableAlternativeId;
  fleetSize: number;
  baseAlternativeTco: number;
  baseDieselTco: number;
  /** TCO gap (alternative − Diesel) × fleet in the current scenario; negative = alternative cheaper. */
  baseGap: number;
  /** Drivers sorted by descending span (tornado order). */
  drivers: TornadoDriverResult[];
  breakEvens: BreakEvenResult[];
}

function computeGap(
  params: SimulationParameters,
  alt: ComparableAlternativeId,
  fleetSize: number,
  driver?: DriverDefinition,
  value?: number
): number {
  let target = params;
  if (driver && value !== undefined) {
    target = structuredClone(params);
    driver.write(target, alt, value);
  }
  const results = simulate(target, fleetSize);
  return results[alt].tco - results.diesel.tco;
}

const sign = (value: number) => (Math.abs(value) < 1e-6 ? 0 : Math.sign(value));

/**
 * Solves gap(x) = 0 for a driver the TCO gap is linear in (prices, purchase price and
 * annual distance enter the TCO linearly), reusing the tornado's two endpoint evaluations.
 */
function solveBreakEven(
  params: SimulationParameters,
  alt: ComparableAlternativeId,
  driver: DriverDefinition,
  result: TornadoDriverResult,
  rawBaseGap: number,
  scale: number
): BreakEvenResult {
  const id = driver.id as BreakEvenDriverId;
  const { baseInput, lowInput, highInput, gapAtLowInput, gapAtHighInput } = result;
  const inputSpan = highInput - lowInput;
  const slope =
    inputSpan > 0
      ? (gapAtHighInput - gapAtLowInput) / scale / inputSpan
      : computeGap(params, alt, scale, driver, baseInput + 1) - rawBaseGap;

  if (!Number.isFinite(slope) || Math.abs(slope) < 1e-9) {
    return {
      id,
      baseInput,
      breakEvenInput: null,
      relativeChange: null,
      alternativeWinsWhen: null,
    };
  }

  const breakEvenInput = baseInput - rawBaseGap / slope;
  if (!Number.isFinite(breakEvenInput) || breakEvenInput <= 0) {
    return {
      id,
      baseInput,
      breakEvenInput: null,
      relativeChange: null,
      alternativeWinsWhen: null,
    };
  }

  return {
    id,
    baseInput,
    breakEvenInput,
    relativeChange: baseInput > 0 ? breakEvenInput / baseInput - 1 : null,
    // gap < 0 means the alternative is cheaper; a negative slope makes that true above x*.
    alternativeWinsWhen: slope < 0 ? 'above' : 'below',
  };
}

/**
 * OAT tornado of the TCO gap (alternative − Diesel) around the active scenario, plus
 * break-even values for the drivers the gap is linear in.
 */
export function calculateTcoTornado(
  params: SimulationParameters,
  alternativeId: ComparableAlternativeId,
  fleetSize = 1
): TcoTornadoResult {
  const scale = Number.isFinite(fleetSize) && fleetSize > 0 ? fleetSize : 1;
  const baseResults = simulate(params, scale);
  const rawBaseGap = baseResults[alternativeId].tco - baseResults.diesel.tco;
  const baseGap = rawBaseGap * scale;
  const baseSign = sign(baseGap);

  const evaluated = DRIVERS.map((driver) => {
    const baseInput = driver.read(params, alternativeId);
    const [lowInput, highInput] = driver.range(baseInput);
    const gapAtLowInput =
      computeGap(params, alternativeId, scale, driver, lowInput) * scale;
    const gapAtHighInput =
      computeGap(params, alternativeId, scale, driver, highInput) * scale;
    const result: TornadoDriverResult = {
      id: driver.id,
      baseInput,
      lowInput,
      highInput,
      gapAtLowInput,
      gapAtHighInput,
      span: Math.abs(gapAtHighInput - gapAtLowInput),
      flipsRanking:
        baseSign !== 0 &&
        (sign(gapAtLowInput) !== baseSign || sign(gapAtHighInput) !== baseSign),
    };
    return { driver, result };
  });

  const breakEvens = evaluated
    .filter(({ driver }) => BREAK_EVEN_SET.has(driver.id))
    .map(({ driver, result }) =>
      solveBreakEven(params, alternativeId, driver, result, rawBaseGap, scale)
    );

  const drivers = evaluated.map(({ result }) => result).sort((a, b) => b.span - a.span);

  return {
    alternativeId,
    fleetSize: scale,
    baseAlternativeTco: baseResults[alternativeId].tco * scale,
    baseDieselTco: baseResults.diesel.tco * scale,
    baseGap,
    drivers,
    breakEvens,
  };
}
