import { describe, expect, it } from 'vitest';
import parametersJson from '../../../../data/parameters.json';
import corridorFuelStationsJson from '../../../../data/processed/corridor_fuel_stations.json';
import corridorsJson from '../../../../data/processed/corridors.json';
import defaultPricesJson from '../../../../data/processed/default_prices.json';
import localPollutantsJson from '../../../../data/processed/local_pollutants.json';
import pricesHistoryJson from '../../../../data/processed/prices_history.json';
import type {
  AlternativeId,
  ParameterItem,
  SimulationParameters,
  VehicleParameters,
} from '../types/parameters';
import { getSource, sourcesList, sourcesMap } from './sources';

const webSourceFiles = import.meta.glob<string>(
  [
    '../../components/**/*.{ts,tsx}',
    '../../pages/**/*.astro',
    '../../layouts/**/*.astro',
  ],
  { query: '?raw', import: 'default', eager: true }
);

const SOURCE_REF_ATTR_RE = /<SourceRef\b[^>]*?\bid=["']([PEVI]\d{2})["']/g;
const OBJECT_SOURCE_PROP_RE = /(?:id|source_id)\s*:\s*["']([PEVI]\d{2})["']/g;
const NULLISH_FALLBACK_RE = /\?\?\s*["']([PEVI]\d{2})["']/g;

// All sources in sources.json must be cited in parameters.json, processed/*.json, or web/src/
const DOCUMENTED_CONTEXTUAL_CITATIONS = new Set<string>();

function collectWebCitedIds(): Set<string> {
  const cited = new Set<string>();
  const patterns = [SOURCE_REF_ATTR_RE, OBJECT_SOURCE_PROP_RE, NULLISH_FALLBACK_RE];

  for (const [filePath, content] of Object.entries(webSourceFiles)) {
    if (filePath.includes('.test.')) continue;
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null = pattern.exec(content);
      while (match !== null) {
        cited.add(match[1]);
        match = pattern.exec(content);
      }
    }
  }

  return cited;
}

describe('sources integrity', () => {
  it('loads all sources from sources.json', () => {
    expect(sourcesList.length).toBeGreaterThan(0);
    expect(sourcesMap.size).toBe(sourcesList.length);
  });

  it('contains valid fields for all sources', () => {
    for (const s of sourcesList) {
      expect(s.id).toBeDefined();
      expect(s.name).toBeDefined();
      expect(s.publisher).toBeDefined();
      expect(s.description).toBeDefined();
      expect(s.url, `Source '${s.id}' must include a direct reference URL`).toMatch(
        /^https?:\/\//
      );
      expect(['Primária', 'Adaptada', 'Ilustrativa']).toContain(s.badge);
      expect(s.category).toBeDefined();
      expect(s.terms).toBeDefined();
      expect(s.terms.toLowerCase()).not.toContain('a definir');
      if (s.attribution) {
        expect(s.attribution.length).toBeGreaterThan(0);
      }
    }
  });

  it('guarantees that every source_id referenced in parameters.json (root and segments) exists in sources.json', () => {
    const params = parametersJson as unknown as SimulationParameters;
    const profiles = [
      { prefix: '', general: params.general, vehicles: params.vehicles },
      ...Object.entries(params.segments ?? {}).map(([segId, segProfile]) => ({
        prefix: `segments.${segId}.`,
        general: segProfile!.general,
        vehicles: segProfile!.vehicles,
      })),
    ];

    for (const profile of profiles) {
      for (const [key, item] of Object.entries(profile.general)) {
        if (!item || typeof item !== 'object') continue;
        const sourceId = (item as ParameterItem).source_id;
        expect(sourceId).toBeDefined();
        const source = getSource(sourceId);
        expect(
          source,
          `Source '${sourceId}' referenced in ${profile.prefix}general.${key} not found in sources.json`
        ).toBeDefined();
      }

      const altKeys = Object.keys(profile.vehicles) as AlternativeId[];
      for (const vehId of altKeys) {
        const veh = profile.vehicles[vehId];
        const fieldKeys = Object.keys(veh) as (keyof VehicleParameters)[];
        for (const field of fieldKeys) {
          if (field === 'label') continue;
          const item = veh[field];
          if (item && typeof item === 'object' && 'source_id' in item) {
            const sourceId = item.source_id;
            expect(sourceId).toBeDefined();
            const source = getSource(sourceId);
            expect(
              source,
              `Source '${sourceId}' referenced in ${profile.prefix}vehicles.${vehId}.${field} not found in sources.json`
            ).toBeDefined();
          }
        }
      }
    }
  });

  it('automatically scans web/src and all processed catalogs for source citations with zero uncited entries', () => {
    const webCitedIds = collectWebCitedIds();
    expect(webCitedIds.size).toBeGreaterThan(0);

    for (const id of webCitedIds) {
      expect(getSource(id), `Web source '${id}' not found in sources.json`).toBeDefined();
    }

    const allCitedIds = new Set<string>(webCitedIds);

    // Collect from parameters.json (root and additional segments)
    const params = parametersJson as unknown as SimulationParameters;
    const paramProfiles = [
      { general: params.general, vehicles: params.vehicles },
      ...Object.values(params.segments ?? {}).filter(
        (seg): seg is NonNullable<typeof seg> => Boolean(seg)
      ),
    ];
    for (const profile of paramProfiles) {
      for (const item of Object.values(profile.general)) {
        if (item && typeof item === 'object' && 'source_id' in item) {
          allCitedIds.add((item as ParameterItem).source_id);
        }
      }
      for (const veh of Object.values(profile.vehicles)) {
        for (const [field, item] of Object.entries(veh)) {
          if (field === 'label') continue;
          if (item && typeof item === 'object' && 'source_id' in item) {
            allCitedIds.add((item as ParameterItem).source_id);
          }
        }
      }
    }

    // Check and collect from all data/processed/*.json catalogs
    expect(getSource(localPollutantsJson.source_id)).toBeDefined();
    allCitedIds.add(localPollutantsJson.source_id);

    for (const corridor of corridorsJson.corridors) {
      for (const id of corridor.source_ids) {
        expect(
          getSource(id),
          `Corridor '${corridor.id}' source '${id}' not found`
        ).toBeDefined();
        allCitedIds.add(id);
      }
    }

    for (const station of corridorFuelStationsJson.stations) {
      expect(
        getSource(station.source_id),
        `Station '${station.id}' source '${station.source_id}' not found`
      ).toBeDefined();
      allCitedIds.add(station.source_id);
    }

    for (const [fuelKey, series] of Object.entries(pricesHistoryJson.fuels)) {
      expect(
        getSource(series.source_id),
        `PricesHistory fuel '${fuelKey}' source '${series.source_id}' not found`
      ).toBeDefined();
      allCitedIds.add(series.source_id);
    }

    for (const [fuelKey, item] of Object.entries(defaultPricesJson.defaults)) {
      expect(
        getSource(item.source_id),
        `DefaultPrices fuel '${fuelKey}' source '${item.source_id}' not found`
      ).toBeDefined();
      allCitedIds.add(item.source_id);
    }

    for (const id of DOCUMENTED_CONTEXTUAL_CITATIONS) {
      allCitedIds.add(id);
    }

    // Ensure every entry in sources.json is actually cited somewhere
    for (const source of sourcesList) {
      expect(
        allCitedIds.has(source.id),
        `Source '${source.id}' in sources.json is not cited in parameters.json, processed/*.json, web/src/, or documented contextual citations`
      ).toBe(true);
    }
  });
});
