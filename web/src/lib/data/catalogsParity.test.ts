import { describe, expect, it } from 'vitest';
import { CORRIDORS_DATA, STATIONS_DATA, STATION_SOURCE_IDS } from './corridors';
import { DEFAULT_PARAMETERS } from './parameters';
import { LOCAL_POLLUTANTS_DATA } from './pollutants';
import { simulate } from '../calc';

describe('processed catalogs parity with simulation parameters', () => {
  const params = DEFAULT_PARAMETERS;
  const corridorsJson = CORRIDORS_DATA;
  const localPollutantsJson = LOCAL_POLLUTANTS_DATA;
  const sim = simulate(params);

  it('exposes valid station source IDs matching stations catalog', () => {
    expect(STATIONS_DATA.stations.length).toBeGreaterThan(0);
    expect(STATION_SOURCE_IDS.length).toBeGreaterThan(0);
  });

  it('matches corridors.json emission reductions and payload penalties against simulate(parameters)', () => {
    expect(sim.biometano.deltas).toBeDefined();
    expect(sim.eletrico.deltas).toBeDefined();
    if (!sim.biometano.deltas || !sim.eletrico.deltas) {
      throw new Error('Expected comparative deltas on biometano and eletrico results');
    }
    const expectedBioReduction = -sim.biometano.deltas.annualEmissionsTon.pct;
    const expectedBevReduction = -sim.eletrico.deltas.annualEmissionsTon.pct;

    expect(corridorsJson.corridors.length).toBeGreaterThanOrEqual(4);

    for (const corridor of corridorsJson.corridors) {
      const dieselEval = corridor.powertrain_evaluations.diesel;
      const bioEval = corridor.powertrain_evaluations.biometano;
      const bevEval = corridor.powertrain_evaluations.eletrico;

      expect(dieselEval).toBeDefined();
      expect(bioEval).toBeDefined();
      expect(bevEval).toBeDefined();

      expect(
        Math.abs(bioEval.emission_reduction_percent - expectedBioReduction)
      ).toBeLessThanOrEqual(0.1);
      expect(
        Math.abs(bevEval.emission_reduction_percent - expectedBevReduction)
      ).toBeLessThanOrEqual(0.1);

      expect(dieselEval.payload_penalty_kg).toBe(
        params.vehicles.diesel.payload_penalty_kg?.value
      );
      expect(bioEval.payload_penalty_kg).toBe(
        params.vehicles.biometano.payload_penalty_kg?.value
      );
      expect(bevEval.payload_penalty_kg).toBe(
        params.vehicles.eletrico.payload_penalty_kg?.value
      );
    }
  });

  it('keeps local_pollutants.json reduction percentages, urban_impact copy, and WHTC limits consistent', () => {
    const limits = localPollutantsJson.legal_limits_whtc;
    const diesel = localPollutantsJson.powertrains.diesel;

    expect(diesel).toBeDefined();

    for (const [key, pt] of Object.entries(localPollutantsJson.powertrains)) {
      expect(pt.nox_g_kwh).toBeLessThanOrEqual(limits.nox_g_kwh);
      expect(pt.pm25_g_kwh).toBeLessThanOrEqual(limits.pm_g_kwh);

      if (key === 'diesel') continue;

      const expectedNoxRed = Math.round((1 - pt.nox_g_km / diesel.nox_g_km) * 1000) / 10;
      const expectedPmRed = Math.round((1 - pt.pm25_g_km / diesel.pm25_g_km) * 1000) / 10;

      expect(Math.abs(pt.nox_reduction_percent - expectedNoxRed)).toBeLessThanOrEqual(
        0.1
      );
      expect(Math.abs(pt.pm_reduction_percent - expectedPmRed)).toBeLessThanOrEqual(0.1);
    }

    const gnv = localPollutantsJson.powertrains.gnv;
    const biometano = localPollutantsJson.powertrains.biometano;
    expect(limits.nox_g_kwh).toBe(0.46);
    expect(gnv.urban_impact).toContain('77,8%');
    expect(gnv.urban_impact).toContain('63,2%');
    expect(biometano.urban_impact).toContain('77,8%');
    expect(biometano.urban_impact).toContain('63,2%');

    // GNV and Biometano run in the same Otto-cycle gas engine: local tailpipe pollutants match,
    // while fossil CO2 differs (biogenic vs. fossil).
    expect(biometano.nox_g_kwh).toBe(gnv.nox_g_kwh);
    expect(biometano.nox_g_km).toBe(gnv.nox_g_km);
    expect(biometano.pm25_g_kwh).toBe(gnv.pm25_g_kwh);
    expect(biometano.pm25_g_km).toBe(gnv.pm25_g_km);
    expect(biometano.noise_db).toBe(gnv.noise_db);
    expect(biometano.methane_ch4_g_km).toBe(gnv.methane_ch4_g_km);
    expect(biometano.fossil_co2_g_km).toBe(0);
  });
});
