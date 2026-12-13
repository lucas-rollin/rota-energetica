import { describe, expect, it } from 'vitest';
import defaultPricesJson from '../../../../data/processed/default_prices.json';
import pricesHistoryJson from '../../../../data/processed/prices_history.json';
import type { PricesHistory } from '../types/prices';
import {
  addIsoDays,
  computeRoundedMedian,
  getAnpDateBounds,
  resolveHistoricalFuelPrices,
} from './pricesHistory';

const SYNTHETIC_HISTORY: PricesHistory = {
  schema_version: 1,
  generated_at: '2026-11-29T00:00:00-03:00',
  reference_uf: 'SC',
  fuels: {
    diesel_s10: {
      source_id: 'P01',
      retrieved_at: '2026-11-29',
      unit_nominal: 'R$/L',
      unit_energy: 'R$/MJ',
      series: [
        { week: '2020-W34', date: '2020-08-17', price_nominal: 3.4, is_fallback: false },
        // Gap simulating ANP 2020-W35..W42 COVID pause
        { week: '2020-W43', date: '2020-10-19', price_nominal: 3.6, is_fallback: false },
        { week: '2022-W26', date: '2022-06-27', price_nominal: 7.5, is_fallback: false },
        { week: '2022-W27', date: '2022-07-04', price_nominal: 7.3, is_fallback: false },
      ],
    },
    gnv: {
      source_id: 'P01',
      retrieved_at: '2026-11-29',
      unit_nominal: 'R$/m³',
      unit_energy: 'R$/MJ',
      series: [
        { week: '2020-W34', date: '2020-08-17', price_nominal: 3.1, is_fallback: false },
        { week: '2020-W43', date: '2020-10-19', price_nominal: 3.2, is_fallback: false },
        { week: '2022-W26', date: '2022-06-27', price_nominal: 5.4, is_fallback: false },
        { week: '2022-W27', date: '2022-07-04', price_nominal: 5.0, is_fallback: false },
      ],
    },
    eletrico: {
      source_id: 'P06',
      retrieved_at: '2026-10-18',
      unit_nominal: 'R$/kWh',
      unit_energy: 'R$/MJ',
      series: [
        { week: '2020-W34', date: '2020-08-17', price_nominal: 0.63, is_fallback: false },
        { week: '2020-W43', date: '2020-10-19', price_nominal: 0.69, is_fallback: false },
        { week: '2022-W26', date: '2022-06-27', price_nominal: 0.71, is_fallback: false },
        { week: '2022-W27', date: '2022-07-04', price_nominal: 0.63, is_fallback: false },
      ],
    },
  },
};

describe('pricesHistory helpers', () => {
  it('computes rounded statistical medians for odd, even, tie half-up, and empty arrays', () => {
    expect(computeRoundedMedian([])).toBeNull();
    expect(computeRoundedMedian([7.5, 7.1, 7.3])).toBe(7.3);
    expect(computeRoundedMedian([7.1, 7.2, 7.4, 7.9])).toBe(7.3);
    // Exact decimal half-up tie-breaking matching Python Decimal ROUND_HALF_UP & Excel ROUND
    expect(computeRoundedMedian([4.925, 4.925])).toBe(4.93);
    expect(computeRoundedMedian([7.25, 7.26])).toBe(7.26);
    expect(computeRoundedMedian([1.004, 1.006])).toBe(1.01);
  });

  it('adds calendar days in UTC safely across month boundaries', () => {
    expect(addIsoDays('2026-11-23', 6)).toBe('2026-11-29');
    expect(addIsoDays('2024-02-28', 2)).toBe('2024-03-01');
  });

  it('matches a single mid-week calendar date to its containing ISO week without snapping', () => {
    const res = resolveHistoricalFuelPrices(SYNTHETIC_HISTORY, '2022-06-30');
    expect(res).not.toBeNull();
    expect(res?.window.startWeek).toBe('2022-W26');
    expect(res?.window.endWeek).toBe('2022-W26');
    expect(res?.window.weeksCount).toBe(1);
    expect(res?.window.isSnapped).toBe(false);
    expect(res?.diesel).toBe(7.5);
    expect(res?.gnv).toBe(5.4);
    expect(res?.eletrico).toBe(0.71);
  });

  it('computes range median and normalizes reversed start/end dates', () => {
    const res = resolveHistoricalFuelPrices(
      SYNTHETIC_HISTORY,
      '2022-07-10',
      '2022-06-27'
    );
    expect(res).not.toBeNull();
    expect(res?.window.startWeek).toBe('2022-W26');
    expect(res?.window.endWeek).toBe('2022-W27');
    expect(res?.window.weeksCount).toBe(2);
    expect(res?.window.isSnapped).toBe(false);
    expect(res?.diesel).toBe(7.4);
    expect(res?.gnv).toBe(5.2);
    expect(res?.eletrico).toBe(0.67);
  });

  it('snaps gracefully to the nearest week when selecting inside an ANP survey gap', () => {
    const res = resolveHistoricalFuelPrices(SYNTHETIC_HISTORY, '2020-10-10');
    expect(res).not.toBeNull();
    expect(res?.window.isSnapped).toBe(true);
    expect(res?.window.startWeek).toBe('2020-W43');
    expect(res?.diesel).toBe(3.6);
  });

  it('reproduces committed 12-week default prices from prices_history.json', () => {
    const history = pricesHistoryJson as unknown as PricesHistory;
    const bounds = getAnpDateBounds(history);
    expect(bounds).not.toBeNull();

    const res = resolveHistoricalFuelPrices(
      history,
      bounds!.defaultStartDate,
      bounds!.defaultEndDate
    );
    expect(res).not.toBeNull();
    expect(res?.window.weeksCount).toBe(12);
    expect(res?.diesel).toBe(defaultPricesJson.defaults.diesel.value);
    expect(res?.gnv).toBe(defaultPricesJson.defaults.gnv.value);

    // Electricity default uses the latest ANEEL period immediately, so during the ~11 weeks
    // after a tariff change its 12-week history median can differ from default_prices.json.
    const eletricoLast12 = (history.fuels.eletrico?.series ?? [])
      .slice(-12)
      .map((p) => p.price_nominal);
    expect(res?.eletrico).toBe(computeRoundedMedian(eletricoLast12));
    if (new Set(eletricoLast12).size === 1) {
      expect(res?.eletrico).toBe(defaultPricesJson.defaults.eletrico.value);
    }
  });
});
