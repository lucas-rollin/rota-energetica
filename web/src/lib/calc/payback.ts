import type { AlternativeId, SimulationParameters } from '../types/parameters';
import type { SimulationResults } from '../types/scenario';
import { ALTERNATIVE_IDS } from './simulator';
import { calculateAnnuityDiscountFactor } from './tco';

export interface YearlyCumulativeCosts {
  years: number[];
  seriesData: Record<AlternativeId, number[]>;
}

export interface PaybackCrossoverEstimate {
  id: AlternativeId;
  name: string;
  years: number;
}

/**
 * Compute cumulative discounted TCO cashflow per year (t = 0..horizonYears) for all alternatives.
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

  for (const altId of ALTERNATIVE_IDS) {
    const res = results[altId];
    const vehicle = params.vehicles[altId];
    if (!res || !vehicle) continue;

    const v0 = vehicle.vehicle_purchase_price.value * fleetSize;
    const annualOpex = res.annualOperationalCost * fleetSize;
    const residualRatio = vehicle.residual_value_ratio.value;

    for (let t = 0; t <= horizonYears; t++) {
      if (t === 0) {
        seriesData[altId].push(v0);
        continue;
      }

      const pvifa = calculateAnnuityDiscountFactor(discountRate, t);
      let cumulative = v0 + annualOpex * pvifa;

      // At final year h, subtract discounted residual value
      if (t === horizonYears) {
        const residualDiscountFactor =
          Math.abs(discountRate) < 1e-12 ? 1 : Math.pow(1 + discountRate, -horizonYears);
        cumulative -= residualRatio * v0 * residualDiscountFactor;
      }

      seriesData[altId].push(cumulative);
    }
  }

  return { years, seriesData };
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

    for (let t = 1; t <= horizonYears; t++) {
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
