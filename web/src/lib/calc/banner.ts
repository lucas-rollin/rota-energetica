import type { AlternativeId } from '../types/parameters';
import type { SimulationResults } from '../types/scenario';

export interface FleetImpactSummary {
  bestAlt: { id: AlternativeId; name: string } | null;
  maxSavings: number;
  /** Positive = CO2 avoided vs Diesel B (tCO2e); negative = additional CO2 emitted vs Diesel B. */
  co2AbatedTon: number;
  annualOpexSavings: number;
}

const ALTERNATIVE_IDS: AlternativeId[] = ['biometano', 'eletrico', 'gnv'];

/**
 * Computes fleet-level TCO savings, WtW CO2e delta, and annual OPEX savings for the
 * economically lowest-TCO alternative relative to Diesel B over the full analysis horizon.
 */
export function calculateFleetImpactSummary(
  results: SimulationResults,
  fleetSize: number,
  horizonYears: number
): FleetImpactSummary {
  const dieselRes = results.diesel;
  if (!dieselRes) {
    return {
      bestAlt: null,
      maxSavings: 0,
      co2AbatedTon: 0,
      annualOpexSavings: 0,
    };
  }

  let best: { id: AlternativeId; name: string } | null = null;
  let maxDiff = 0;
  let co2Abated = 0;
  let opexSavings = 0;

  for (const alt of ALTERNATIVE_IDS) {
    const res = results[alt];
    if (!res) continue;

    const tcoDiff = (dieselRes.tco - res.tco) * fleetSize;
    if (tcoDiff > maxDiff) {
      maxDiff = tcoDiff;
      best = { id: alt, name: res.label };
      co2Abated =
        (dieselRes.annualEmissionsTon - res.annualEmissionsTon) *
        horizonYears *
        fleetSize;
      opexSavings =
        (dieselRes.annualOperationalCost - res.annualOperationalCost) * fleetSize;
    }
  }

  return {
    bestAlt: best,
    maxSavings: maxDiff,
    co2AbatedTon: co2Abated,
    annualOpexSavings: opexSavings,
  };
}
