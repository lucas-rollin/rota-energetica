import { describe, expect, it } from 'vitest';
import type { PricesHistory } from '../../lib/types/prices';
import {
  RECENT_WINDOW_WEEKS,
  buildPriceHistoryTableData,
  getRecentStartWeek,
  indexPriceHistory,
  toCostPerKm,
} from './priceHistoryData';

const SAMPLE_HISTORY: PricesHistory = {
  schema_version: 1,
  generated_at: '2026-06-01T00:00:00Z',
  reference_uf: 'SP',
  fuels: {
    diesel_s10: {
      source_id: 'P01',
      unit_nominal: 'R$/L',
      series: [
        {
          week: '2014-W50',
          date: '2014-12-08',
          price_nominal: 2.6,
          price_mj: 0.074,
          is_fallback: false,
        },
        {
          week: '2019-W50',
          date: '2019-12-09',
          price_nominal: 3.8,
          price_mj: 0.105,
          is_fallback: false,
        },
        {
          week: '2024-W10',
          date: '2024-03-04',
          price_nominal: 6.0,
          price_mj: 0.165,
          is_fallback: false,
        },
        {
          week: '2025-W10',
          date: '2025-03-03',
          price_nominal: 6.2,
          price_mj: 0.171,
          is_fallback: true,
        },
      ],
    },
    gnv: {
      source_id: 'P01',
      unit_nominal: 'R$/m³',
      series: [
        {
          week: '2024-W10',
          date: '2024-03-04',
          price_nominal: 4.5,
          price_mj: 0.12,
          is_fallback: true,
        },
        {
          week: '2025-W10',
          date: '2025-03-03',
          price_nominal: 4.8,
          price_mj: 0.128,
          is_fallback: false,
        },
      ],
    },
    eletrico: {
      source_id: 'P02',
      unit_nominal: 'R$/kWh',
      series: [
        {
          week: '2025-W10',
          date: '2025-03-03',
          price_nominal: 0.85,
          price_mj: 0.236,
          is_fallback: false,
        },
      ],
    },
    brent: {
      source_id: 'P02',
      unit_nominal: 'US$/bbl',
      series: [
        {
          week: '2025-W10',
          date: '2025-03-03',
          price_nominal: 75.5,
          is_fallback: false,
        },
      ],
    },
  },
};

describe('priceHistoryData.ts', () => {
  it('computes rounded cost per km and rejects non-positive or non-finite efficiency', () => {
    expect(toCostPerKm(6.0, 2.5)).toBe(2.4);
    expect(toCostPerKm(6.0, 3)).toBe(2);
    expect(toCostPerKm(6.1234, 2.5)).toBe(2.449);
    expect(toCostPerKm(6.0, 0)).toBeNull();
    expect(toCostPerKm(6.0, -1.5)).toBeNull();
    expect(toCostPerKm(6.0, Number.NaN)).toBeNull();
  });

  it('indexes price history according to rolling 52-week recent / anp / all range modes and brent nominal rule', () => {
    const recent = indexPriceHistory(SAMPLE_HISTORY, 'recent', 'per_km');
    expect(recent.weeks).toEqual(['2014-W50', '2019-W50', '2024-W10', '2025-W10']);
    expect(recent.brentMap.size).toBe(0);
    expect(recent.fallbackCount).toBe(2);

    // Build a 60-week series to verify 'recent' slices strictly to the latest 52 weeks
    const longDiesel = Array.from({ length: 60 }, (_, idx) => {
      const yr = idx < 52 ? 2026 : 2027;
      const wk = idx < 52 ? idx + 1 : idx - 51;
      return {
        week: `${yr}-W${String(wk).padStart(2, '0')}`,
        date: `${yr}-01-01`,
        price_nominal: 6.5,
        price_mj: 0.18,
        is_fallback: idx === 0 || idx === 59,
      };
    });
    const longHistory: PricesHistory = {
      ...SAMPLE_HISTORY,
      fuels: {
        ...SAMPLE_HISTORY.fuels,
        diesel_s10: {
          source_id: 'P01',
          unit_nominal: 'R$/L',
          series: [
            {
              week: '2014-W50',
              date: '2014-12-08',
              price_nominal: 2.6,
              price_mj: 0.074,
              is_fallback: false,
            },
            ...longDiesel,
          ],
        },
        brent: {
          source_id: 'P02',
          unit_nominal: 'US$/bbl',
          series: [
            {
              week: '2026-W01',
              date: '2026-01-01',
              price_nominal: 70,
              is_fallback: false,
            },
            {
              week: '2027-W08',
              date: '2027-02-22',
              price_nominal: 80,
              is_fallback: false,
            },
          ],
        },
      },
    };
    expect(getRecentStartWeek(longHistory)).toBe('2026-W09');
    const longRecent = indexPriceHistory(longHistory, 'recent', 'nominal');
    expect(longRecent.weeks).toHaveLength(RECENT_WINDOW_WEEKS);
    expect(longRecent.weeks[0]).toBe('2026-W09');
    expect(longRecent.weeks[RECENT_WINDOW_WEEKS - 1]).toBe('2027-W08');
    expect(longRecent.brentMap.has('2026-W01')).toBe(false);
    expect(longRecent.brentMap.get('2027-W08')?.price_nominal).toBe(80);
    expect(longRecent.fallbackCount).toBe(1);

    const anp = indexPriceHistory(SAMPLE_HISTORY, 'anp', 'nominal');
    expect(anp.weeks).toEqual(['2019-W50', '2024-W10', '2025-W10']);
    expect(anp.brentMap.get('2025-W10')?.price_nominal).toBe(75.5);
    expect(anp.fallbackCount).toBe(2);

    const all = indexPriceHistory(SAMPLE_HISTORY, 'all', 'energy');
    expect(all.weeks).toEqual(['2014-W50', '2019-W50', '2024-W10', '2025-W10']);
    expect(all.brentMap.size).toBe(0);

    expect(getRecentStartWeek(null)).toBeNull();
    const empty = indexPriceHistory(null, 'all', 'nominal');
    expect(empty.weeks).toEqual([]);
    expect(empty.fallbackCount).toBe(0);
  });

  it('builds table data cleanly across nominal, per_km, and energy modes', () => {
    const commonArgs = {
      referenceUf: 'SP',
      dieselSeries: SAMPLE_HISTORY.fuels.diesel_s10,
      gnvSeries: SAMPLE_HISTORY.fuels.gnv,
      eletricoSeries: SAMPLE_HISTORY.fuels.eletrico,
      brentSeries: SAMPLE_HISTORY.fuels.brent,
      dieselConsumption: 2.5,
      gnvConsumption: 2.2,
      eletricoEffectiveConsumption: 0.72,
    };

    const indexedNominal = indexPriceHistory(SAMPLE_HISTORY, 'anp', 'nominal');
    const nominalTable = buildPriceHistoryTableData({
      indexed: indexedNominal,
      unitMode: 'nominal',
      ...commonArgs,
    });
    expect(nominalTable.headers).toContain('Brent (US$/bbl)');
    expect(nominalTable.headers).toContain('Elétrico (R$/kWh)');
    // Sorted latest week first
    expect(nominalTable.rows[0][0]).toBe('2025-W10');
    expect(nominalTable.rows[0][5]).toBe('Fallback BR');

    const indexedPerKm = indexPriceHistory(SAMPLE_HISTORY, 'anp', 'per_km');
    const perKmTable = buildPriceHistoryTableData({
      indexed: indexedPerKm,
      unitMode: 'per_km',
      ...commonArgs,
    });
    expect(perKmTable.headers).toEqual([
      'Semana ISO',
      'Diesel S10 (R$/km)',
      'GNV (R$/km)',
      'Elétrico (R$/km)',
      'Cobertura ANP',
    ]);
    // 2024-W10 has no eletrico point => '—'
    expect(perKmTable.rows[1][3]).toBe('—');

    const energyTable = buildPriceHistoryTableData({
      indexed: indexedPerKm,
      unitMode: 'energy',
      ...commonArgs,
      eletricoSeries: undefined,
    });
    expect(energyTable.headers).toEqual([
      'Semana ISO',
      'Diesel S10 (R$/MJ)',
      'GNV (R$/MJ)',
      'Cobertura ANP',
    ]);
    expect(energyTable.rows[0][1]).toContain('R$');
  });

  it('handles sparse/missing weekly fuel points and metadata fallbacks gracefully', () => {
    const sparseHistory: PricesHistory = {
      schema_version: 1,
      generated_at: '2026-06-01T00:00:00Z',
      reference_uf: 'RJ',
      fuels: {
        diesel_s10: {
          source_id: 'P01',
          unit_nominal: 'R$/L',
          series: [
            {
              week: '2025-W05',
              date: '2025-01-27',
              price_nominal: 6.1,
              price_mj: null,
              is_fallback: false,
            },
          ],
        },
        eletrico: {
          source_id: 'P02',
          unit_nominal: 'R$/kWh',
          series: [
            {
              week: '2025-W06',
              date: '2025-02-03',
              price_nominal: 0.9,
              price_mj: null,
              is_fallback: false,
            },
          ],
        },
      },
    };

    const indexed = indexPriceHistory(sparseHistory, 'recent', 'nominal');
    const nominalSparse = buildPriceHistoryTableData({
      indexed,
      unitMode: 'nominal',
      referenceUf: 'RJ',
      dieselSeries: undefined,
      gnvSeries: undefined,
      eletricoSeries: undefined,
      brentSeries: undefined,
      dieselConsumption: 0,
      gnvConsumption: 0,
      eletricoEffectiveConsumption: 0,
    });
    expect(nominalSparse.headers).toContain('Diesel S10 (R$/L)');
    expect(nominalSparse.rows[0]).toEqual(['2025-W06', '—', '—', '—', 'RJ']);

    const perKmZeroEff = buildPriceHistoryTableData({
      indexed,
      unitMode: 'per_km',
      referenceUf: 'RJ',
      eletricoSeries: sparseHistory.fuels.eletrico,
      dieselConsumption: 0,
      gnvConsumption: 0,
      eletricoEffectiveConsumption: 0,
    });
    expect(perKmZeroEff.rows[0]).toEqual(['2025-W06', '—', '—', '—', 'RJ']);

    const energyNullMj = buildPriceHistoryTableData({
      indexed,
      unitMode: 'energy',
      referenceUf: 'RJ',
      eletricoSeries: sparseHistory.fuels.eletrico,
      dieselConsumption: 2.5,
      gnvConsumption: 2.2,
      eletricoEffectiveConsumption: 0.72,
    });
    expect(energyNullMj.rows[0]).toEqual(['2025-W06', '—', '—', '—', 'RJ']);
    expect(energyNullMj.rows[1]).toEqual(['2025-W05', '—', '—', '—', 'RJ']);
  });
});
