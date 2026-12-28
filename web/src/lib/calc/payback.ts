import type { AlternativeId, SimulationParameters } from '../types/parameters';
import type { SimulationResults } from '../types/scenario';
import { ALTERNATIVE_IDS } from './simulator';
import { calculateAnnuityDiscountFactor } from './tco';

export interface YearlyCumulativeCosts {
  years: number[];
  seriesData: Record<AlternativeId, number[]>;
  /** Terminal discounted TCO after deducting PV_residual at year h (scaled by fleetSize) */
  postResaleTco: Record<AlternativeId, number>;
}

export interface PaybackCrossoverEstimate {
  id: AlternativeId;
  name: string;
  years: number;
}

export interface DieselPaybackOutcome {
  id: AlternativeId;
  name: string;
  mode: 'operational' | 'resale';
  years: number;
}

export interface PaybackMarkerPoint {
  id: AlternativeId;
  name: string;
  mode: 'operational' | 'resale';
  /** Continuous x coordinate (0..horizonYears for operational, horizonYears + 1 for Revenda) */
  x: number;
  /** Interpolated cumulative cost or terminal post-resale TCO (BRL) */
  y: number;
  /** Exact crossover year (operational) or horizonYears (resale) */
  years: number;
}

/**
 * Compute cumulative discounted cash outflow per year (t = 0..horizonYears) and
 * terminal post-resale TCO at year h (used for the final resale step on the timeline).
 */
export function calculateYearlyCumulativeCosts(
  results: SimulationResults,
  params: SimulationParameters,
  fleetSize = 1
): YearlyCumulativeCosts {
  const horizonYears = Math.max(1, Math.round(params.general.horizon_years.value));
  const discountRate = params.general.discount_rate.value;
  const years = Array.from({ length: horizonYears + 1 }, (_, i) => i);

  const seriesData: Record<AlternativeId, number[]> = {
    diesel: [],
    gnv: [],
    biometano: [],
    eletrico: [],
  };

  const postResaleTco: Record<AlternativeId, number> = {
    diesel: 0,
    gnv: 0,
    biometano: 0,
    eletrico: 0,
  };

  for (const altId of ALTERNATIVE_IDS) {
    const res = results[altId];
    const vehicle = params.vehicles[altId];
    if (!res || !vehicle) continue;

    const infraTotal = Math.max(0, res.tcoBreakdown.infrastructureCapex) * fleetSize;
    const capMult = res.payloadCapacity?.multiplier ?? 1;
    const v0 = (vehicle.vehicle_purchase_price.value * fleetSize + infraTotal) * capMult;
    const annualOpex = res.annualOperationalCost * fleetSize * capMult;
    postResaleTco[altId] = res.tco * fleetSize;

    for (let t = 0; t <= horizonYears; t++) {
      if (t === 0) {
        seriesData[altId].push(v0);
        continue;
      }

      const pvifa = calculateAnnuityDiscountFactor(discountRate, t);
      const cumulative = v0 + annualOpex * pvifa;
      seriesData[altId].push(cumulative);
    }
  }

  return { years, seriesData, postResaleTco };
}

/**
 * Return non-Diesel alternatives whose post-resale TCO is strictly lower than Diesel.
 */
export function getPostResaleTcoWinnersVsDiesel(
  postResaleTco: Record<AlternativeId, number>,
  alternatives: readonly { id: AlternativeId; name: string }[]
): { id: AlternativeId; name: string }[] {
  const dieselTco = postResaleTco.diesel;
  if (!Number.isFinite(dieselTco)) return [];

  return alternatives.filter(
    (alt) =>
      alt.id !== 'diesel' &&
      Number.isFinite(postResaleTco[alt.id]) &&
      postResaleTco[alt.id] < dieselTco - 1e-6
  );
}

/**
 * Combine operational crossovers (0..h) with post-resale TCO wins (at year h)
 * in display order for payback summary reporting.
 */
export function getDieselPaybackOutcomes(
  yearlyData: YearlyCumulativeCosts,
  horizonYears: number,
  alternatives: readonly { id: AlternativeId; name: string }[]
): DieselPaybackOutcome[] {
  const operational = calculateDieselPaybackCrossovers(
    yearlyData.seriesData,
    horizonYears,
    alternatives
  );
  const operationalById = new Map(operational.map((est) => [est.id, est.years]));
  const resaleWinnerIds = new Set(
    getPostResaleTcoWinnersVsDiesel(yearlyData.postResaleTco, alternatives).map(
      (winner) => winner.id
    )
  );

  const outcomes: DieselPaybackOutcome[] = [];
  for (const alt of alternatives) {
    if (alt.id === 'diesel') continue;
    const crossoverYears = operationalById.get(alt.id);
    if (crossoverYears !== undefined) {
      outcomes.push({
        id: alt.id,
        name: alt.name,
        mode: 'operational',
        years: crossoverYears,
      });
    } else if (resaleWinnerIds.has(alt.id)) {
      outcomes.push({
        id: alt.id,
        name: alt.name,
        mode: 'resale',
        years: horizonYears,
      });
    }
  }
  return outcomes;
}

/**
 * Estimate linear crossover payback year vs Diesel for each alternative powertrain.
 */
export function calculateDieselPaybackCrossovers(
  seriesData: Record<AlternativeId, number[]>,
  horizonYears: number,
  alternatives: readonly { id: AlternativeId; name: string }[]
): PaybackCrossoverEstimate[] {
  const dieselSeries = seriesData.diesel;
  if (!dieselSeries || dieselSeries.length === 0) return [];

  const estimates: PaybackCrossoverEstimate[] = [];
  for (const alt of alternatives) {
    if (alt.id === 'diesel') continue;
    const altSeries = seriesData[alt.id];
    if (!altSeries || altSeries.length === 0) continue;

    const maxT = Math.min(horizonYears, dieselSeries.length - 1, altSeries.length - 1);
    if (maxT < 0) continue;

    // No acquisition premium: nothing to recover, so no interpolation. Δ(t) is monotonic,
    // so Δ(h) ≤ 0 means payback is 0; otherwise Diesel overtakes (resale/TCO decides).
    if (altSeries[0] <= dieselSeries[0]) {
      if (altSeries[maxT] <= dieselSeries[maxT]) {
        estimates.push({ id: alt.id, name: alt.name, years: 0 });
      }
      continue;
    }

    for (let t = 1; t <= maxT; t++) {
      if (altSeries[t] <= dieselSeries[t]) {
        const prevDiff = altSeries[t - 1] - dieselSeries[t - 1];
        const currDiff = altSeries[t] - dieselSeries[t];
        const denom = prevDiff - currDiff;
        const frac = Math.abs(denom) > 1e-9 ? prevDiff / denom : 0;
        estimates.push({
          id: alt.id,
          name: alt.name,
          years: Math.max(0, t - 1 + frac),
        });
        break;
      }
    }
  }

  return estimates;
}

/**
 * Compute continuous (x, y) marker coordinates for operational diesel crossovers (0..h)
 * and post-resale TCO wins (at x = horizonYears + 1) on the payback timeline chart.
 */
export function getPaybackMarkerPoints(
  yearlyData: YearlyCumulativeCosts,
  horizonYears: number,
  alternatives: readonly { id: AlternativeId; name: string }[]
): PaybackMarkerPoint[] {
  const outcomes = getDieselPaybackOutcomes(yearlyData, horizonYears, alternatives);
  const markers: PaybackMarkerPoint[] = [];

  for (const outcome of outcomes) {
    if (outcome.mode === 'resale') {
      const y = yearlyData.postResaleTco[outcome.id];
      if (Number.isFinite(y)) {
        markers.push({
          id: outcome.id,
          name: outcome.name,
          mode: 'resale',
          x: horizonYears + 1,
          y,
          years: horizonYears,
        });
      }
      continue;
    }

    const altSeries = yearlyData.seriesData[outcome.id];
    if (!altSeries || altSeries.length === 0) continue;

    const t0 = Math.max(0, Math.min(horizonYears, Math.floor(outcome.years)));
    const t1 = Math.min(horizonYears, t0 + 1);
    const frac = outcome.years - t0;
    const y0 = altSeries[t0];
    const y1 = altSeries[t1];

    if (Number.isFinite(y0) && Number.isFinite(y1)) {
      markers.push({
        id: outcome.id,
        name: outcome.name,
        mode: 'operational',
        x: outcome.years,
        y: y0 + frac * (y1 - y0),
        years: outcome.years,
      });
    }
  }

  return markers;
}
