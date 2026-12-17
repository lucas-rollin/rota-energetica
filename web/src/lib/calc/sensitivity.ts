import type { AlternativeId, SimulationParameters } from '../types/parameters';
import type { PayloadCapacityOptions } from '../types/scenario';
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

export type BreakEvenDriverId = SensitivityDriverId;

export const BREAK_EVEN_DRIVER_IDS: BreakEvenDriverId[] = [
  'dieselPrice',
  'altEnergyPrice',
  'altPurchasePrice',
  'annualDistance',
  'altResidual',
  'altMaintenance',
  'discountRate',
];

/** Maximum discount rate (50% a.a.) searched when solving the nonlinear discount-rate break-even. */
export const DISCOUNT_RATE_BREAK_EVEN_MAX = 0.5;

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
const ALT_ENERGY_PRICE_DRIVER = DRIVERS.find((d) => d.id === 'altEnergyPrice')!;

export type EnergyBreakEvenStatus =
  'already_cheaper' | 'needs_discount' | 'unreachable_positive';

export interface EnergyBreakEvenPrice {
  alternativeId: ComparableAlternativeId;
  currentPrice: number;
  unit: string;
  /** Maximum positive energy price at which TCO(alt) <= TCO(diesel); null when <= 0 or non-finite. */
  breakEvenPrice: number | null;
  /** Raw mathematical break-even (may be <= 0 when CAPEX + maintenance exceeds Diesel TCO); null if slope is ~0. */
  rawBreakEvenPrice: number | null;
  /** (breakEvenPrice / currentPrice) - 1 when both are positive; otherwise null. */
  relativeMargin: number | null;
  /** Per-vehicle TCO gap (alt - diesel) at currentPrice; negative means the alternative is cheaper. */
  baseGapPerVehicle: number;
  dieselPrice: number;
  dieselUnit: string;
  status: EnergyBreakEvenStatus;
}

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
  value?: number,
  payloadOptions?: PayloadCapacityOptions
): number {
  let target = params;
  if (driver && value !== undefined) {
    target = structuredClone(params);
    driver.write(target, alt, value);
  }
  const results = simulate(target, fleetSize, payloadOptions);
  return results[alt].tco - results.diesel.tco;
}

const sign = (value: number) => (Math.abs(value) < 1e-6 ? 0 : Math.sign(value));

/**
 * Solves gap(r) = 0 on [0, DISCOUNT_RATE_BREAK_EVEN_MAX] using bracketed bisection
 * through `simulate()`, picking the crossing closest to `baseInput`.
 */
function solveDiscountRateBreakEven(
  params: SimulationParameters,
  alt: ComparableAlternativeId,
  driver: DriverDefinition,
  baseInput: number,
  rawBaseGap: number,
  scale: number,
  payloadOptions?: PayloadCapacityOptions
): BreakEvenResult {
  const clampedBase = clamp(baseInput, 0, DISCOUNT_RATE_BREAK_EVEN_MAX);
  const grid = Array.from(
    new Set([
      0,
      0.03,
      0.06,
      0.1,
      0.15,
      0.2,
      0.3,
      0.4,
      DISCOUNT_RATE_BREAK_EVEN_MAX,
      clampedBase,
    ])
  ).sort((a, b) => a - b);

  const evalGap = (r: number) =>
    Math.abs(r - baseInput) < 1e-12
      ? rawBaseGap
      : computeGap(params, alt, scale, driver, r, payloadOptions);

  const samples = grid.map((r) => ({ r, g: evalGap(r) }));

  // Look for an exact hit first, otherwise pick the sign-change bracket closest to baseInput
  const exact = samples.find((s) => Math.abs(s.g) < 1e-6);
  if (exact) {
    const probe =
      exact.r + 0.005 <= DISCOUNT_RATE_BREAK_EVEN_MAX ? exact.r + 0.005 : exact.r - 0.005;
    const probeGap = evalGap(probe);
    const slope = (probeGap - exact.g) / (probe - exact.r);
    return {
      id: 'discountRate',
      baseInput,
      breakEvenInput: exact.r,
      relativeChange: baseInput > 0 ? exact.r / baseInput - 1 : null,
      alternativeWinsWhen: Math.abs(slope) < 1e-9 ? null : slope < 0 ? 'above' : 'below',
    };
  }

  let bestBracket: { lo: number; hi: number; gLo: number; gHi: number } | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (a.g * b.g < 0) {
      const dist = Math.abs((a.r + b.r) / 2 - clampedBase);
      if (dist < bestDist) {
        bestDist = dist;
        bestBracket = { lo: a.r, hi: b.r, gLo: a.g, gHi: b.g };
      }
    }
  }

  if (!bestBracket) {
    return {
      id: 'discountRate',
      baseInput,
      breakEvenInput: null,
      relativeChange: null,
      alternativeWinsWhen: null,
    };
  }

  let { lo, hi, gLo, gHi } = bestBracket;
  for (let iter = 0; iter < 32 && hi - lo > 1e-9; iter++) {
    const mid = (lo + hi) / 2;
    const gMid = evalGap(mid);
    if (Math.abs(gMid) < 1e-6) {
      lo = mid;
      hi = mid;
      break;
    }
    if (gLo * gMid <= 0) {
      hi = mid;
      gHi = gMid;
    } else {
      lo = mid;
      gLo = gMid;
    }
  }

  const root = (lo + hi) / 2;
  const slope = gHi - gLo;
  return {
    id: 'discountRate',
    baseInput,
    breakEvenInput: root,
    relativeChange: baseInput > 0 ? root / baseInput - 1 : null,
    alternativeWinsWhen: Math.abs(slope) < 1e-9 ? null : slope < 0 ? 'above' : 'below',
  };
}

/**
 * Solves gap(x) = 0 for any sensitivity driver: exact linear solve for the 6 linear
 * drivers (reusing the tornado endpoints) and bracketed bisection on [0, 50% a.a.]
 * for the nonlinear discount rate.
 */
function solveBreakEven(
  params: SimulationParameters,
  alt: ComparableAlternativeId,
  driver: DriverDefinition,
  result: TornadoDriverResult,
  rawBaseGap: number,
  scale: number,
  payloadOptions?: PayloadCapacityOptions
): BreakEvenResult {
  const id = driver.id;
  if (id === 'discountRate') {
    return solveDiscountRateBreakEven(
      params,
      alt,
      driver,
      result.baseInput,
      rawBaseGap,
      scale,
      payloadOptions
    );
  }

  const { baseInput, lowInput, highInput, gapAtLowInput, gapAtHighInput } = result;
  const inputSpan = highInput - lowInput;
  const probeStep = id === 'altResidual' ? 0.01 : 1;
  const slope =
    inputSpan > 0
      ? (gapAtHighInput - gapAtLowInput) / scale / inputSpan
      : (computeGap(params, alt, scale, driver, baseInput + probeStep, payloadOptions) -
          rawBaseGap) /
        probeStep;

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
  const isWithinDomain =
    Number.isFinite(breakEvenInput) &&
    (id === 'altResidual'
      ? breakEvenInput >= -1e-9 && breakEvenInput <= 1 + 1e-9
      : id === 'altMaintenance'
        ? breakEvenInput >= -1e-9
        : breakEvenInput > 1e-9);

  if (!isWithinDomain) {
    return {
      id,
      baseInput,
      breakEvenInput: null,
      relativeChange: null,
      alternativeWinsWhen: null,
    };
  }

  const clampedBreakEven =
    id === 'altResidual'
      ? clamp(breakEvenInput, 0, 1)
      : id === 'altMaintenance'
        ? Math.max(0, breakEvenInput)
        : breakEvenInput;

  return {
    id,
    baseInput,
    breakEvenInput: clampedBreakEven,
    relativeChange: baseInput > 0 ? clampedBreakEven / baseInput - 1 : null,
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
  fleetSize = 1,
  payloadOptions?: PayloadCapacityOptions
): TcoTornadoResult {
  const scale = Number.isFinite(fleetSize) && fleetSize > 0 ? fleetSize : 1;
  const baseResults = simulate(params, scale, payloadOptions);
  const rawBaseGap = baseResults[alternativeId].tco - baseResults.diesel.tco;
  const baseGap = rawBaseGap * scale;
  const baseSign = sign(baseGap);

  const evaluated = DRIVERS.map((driver) => {
    const baseInput = driver.read(params, alternativeId);
    const [lowInput, highInput] = driver.range(baseInput);
    const gapAtLowInput =
      computeGap(params, alternativeId, scale, driver, lowInput, payloadOptions) * scale;
    const gapAtHighInput =
      computeGap(params, alternativeId, scale, driver, highInput, payloadOptions) * scale;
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
      solveBreakEven(
        params,
        alternativeId,
        driver,
        result,
        rawBaseGap,
        scale,
        payloadOptions
      )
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

function normalizeFleetSize(fleetSize: number): number {
  return Number.isFinite(fleetSize) && fleetSize >= 1 ? fleetSize : 1;
}

function solveEnergyBreakEvenFromBase(
  params: SimulationParameters,
  alt: ComparableAlternativeId,
  scale: number,
  baseResults: ReturnType<typeof simulate>,
  payloadOptions?: PayloadCapacityOptions
): EnergyBreakEvenPrice {
  const currentPrice = ALT_ENERGY_PRICE_DRIVER.read(params, alt);
  const unit = params.vehicles[alt].energy_price.unit;
  const dieselPrice = params.vehicles.diesel.energy_price.value;
  const dieselUnit = params.vehicles.diesel.energy_price.unit;
  const baseGapPerVehicle = baseResults[alt].tco - baseResults.diesel.tco;

  // TCO(alt) is strictly affine in alt.energy_price, so a +1 unit step via simulate()
  // yields the exact slope (including charging_efficiency, biomethane LHV ratio, PVIFA,
  // residual value, fleet-diluted infrastructure CAPEX, and optional payload multiplier).
  const shiftedGap = computeGap(
    params,
    alt,
    scale,
    ALT_ENERGY_PRICE_DRIVER,
    currentPrice + 1,
    payloadOptions
  );
  const slope = shiftedGap - baseGapPerVehicle;

  if (!Number.isFinite(slope) || Math.abs(slope) < 1e-9) {
    return {
      alternativeId: alt,
      currentPrice,
      unit,
      breakEvenPrice: null,
      rawBreakEvenPrice: null,
      relativeMargin: null,
      baseGapPerVehicle,
      dieselPrice,
      dieselUnit,
      status: baseGapPerVehicle <= 1e-6 ? 'already_cheaper' : 'unreachable_positive',
    };
  }

  const rawBreakEvenPrice = currentPrice - baseGapPerVehicle / slope;
  if (!Number.isFinite(rawBreakEvenPrice) || rawBreakEvenPrice <= 1e-9) {
    return {
      alternativeId: alt,
      currentPrice,
      unit,
      breakEvenPrice: null,
      rawBreakEvenPrice: Number.isFinite(rawBreakEvenPrice) ? rawBreakEvenPrice : null,
      relativeMargin: null,
      baseGapPerVehicle,
      dieselPrice,
      dieselUnit,
      status: 'unreachable_positive',
    };
  }

  const relativeMargin = currentPrice > 0 ? rawBreakEvenPrice / currentPrice - 1 : null;
  const status: EnergyBreakEvenStatus =
    baseGapPerVehicle <= 1e-6 ? 'already_cheaper' : 'needs_discount';

  return {
    alternativeId: alt,
    currentPrice,
    unit,
    breakEvenPrice: rawBreakEvenPrice,
    rawBreakEvenPrice,
    relativeMargin,
    baseGapPerVehicle,
    dieselPrice,
    dieselUnit,
    status,
  };
}

/**
 * Computes the exact break-even energy price (ceiling price to tie Diesel TCO)
 * for a single alternative powertrain, delegating directly to `simulate()`.
 */
export function computeEnergyBreakEvenPrice(
  params: SimulationParameters,
  alternativeId: ComparableAlternativeId,
  fleetSize = 1,
  payloadOptions?: PayloadCapacityOptions
): EnergyBreakEvenPrice {
  const scale = normalizeFleetSize(fleetSize);
  const baseResults = simulate(params, scale, payloadOptions);
  return solveEnergyBreakEvenFromBase(
    params,
    alternativeId,
    scale,
    baseResults,
    payloadOptions
  );
}

/**
 * Computes the exact break-even energy price (ceiling price to tie Diesel TCO)
 * for every alternative in canonical order (`gnv`, `biometano`, `eletrico`).
 */
export function computeEnergyBreakEvenPrices(
  params: SimulationParameters,
  fleetSize = 1,
  payloadOptions?: PayloadCapacityOptions
): Record<ComparableAlternativeId, EnergyBreakEvenPrice> {
  const scale = normalizeFleetSize(fleetSize);
  const baseResults = simulate(params, scale, payloadOptions);

  return {
    gnv: solveEnergyBreakEvenFromBase(params, 'gnv', scale, baseResults, payloadOptions),
    biometano: solveEnergyBreakEvenFromBase(
      params,
      'biometano',
      scale,
      baseResults,
      payloadOptions
    ),
    eletrico: solveEnergyBreakEvenFromBase(
      params,
      'eletrico',
      scale,
      baseResults,
      payloadOptions
    ),
  };
}
