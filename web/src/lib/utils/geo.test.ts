import { describe, expect, it } from 'vitest';
import type { FreightCorridor, FuelStation } from '../types/catalogs';
import {
  buildCorridorCoverageSegments,
  classifyCoverageTier,
  computeCorridorCoverageStats,
  createGeodesicCircleCoords,
  DEFAULT_BEV_OPERATIONAL_AUTONOMY_KM,
  DEFAULT_BIO_GNC_OPERATIONAL_AUTONOMY_KM,
  distanceStationToCorridorKm,
  getCorridorViewport,
  getEffectiveRadiusKm,
  haversineDistanceKm,
  NOMINAL_BEV_AUTONOMY_KM,
  NOMINAL_BIO_GNC_AUTONOMY_KM,
  projectWebMercator,
  unprojectWebMercator,
} from './geo';

const MOCK_CORRIDOR: FreightCorridor = {
  id: 'sp-rio',
  name: 'Via Dutra',
  origin: 'São Paulo (SP)',
  destination: 'Rio de Janeiro (RJ)',
  distance_km: 435,
  cargo_profile: 'Geral',
  typical_pbtc: '45t',
  route_waypoints: [
    [-46.633, -23.55],
    [-43.173, -22.907],
  ],
  refueling_points: {
    diesel: '60+',
    biomethane_cng: '10+',
    electric_hpc: '5+',
  },
  powertrain_evaluations: {},
  source_ids: ['I12'],
};

const MOCK_STATION_SP: FuelStation = {
  id: 'st-sp',
  name: 'Hub SP',
  technology: 'biomethane_cng',
  corridor_ids: ['sp-rio'],
  highway: 'BR-116',
  city: 'São Paulo',
  state: 'SP',
  latitude: -23.55,
  longitude: -46.633,
  capacity_spec: 'GNC Alta Vazão',
  high_flow_truck_ready: true,
  status: 'Operacional',
  badge: 'Adaptada',
  source_id: 'I07',
};

describe('geo utilities', () => {
  it('computes realistic Haversine distance between São Paulo and Rio de Janeiro', () => {
    const dist = haversineDistanceKm(-23.55, -46.633, -22.907, -43.173);
    expect(dist).toBeGreaterThan(350);
    expect(dist).toBeLessThan(370);
  });

  it('computes effective radius for safe vs jump mode (never exceeding half autonomy)', () => {
    expect(DEFAULT_BIO_GNC_OPERATIONAL_AUTONOMY_KM).toBeLessThan(
      NOMINAL_BIO_GNC_AUTONOMY_KM
    );
    expect(DEFAULT_BEV_OPERATIONAL_AUTONOMY_KM).toBeLessThan(NOMINAL_BEV_AUTONOMY_KM);
    expect(DEFAULT_BEV_OPERATIONAL_AUTONOMY_KM % 25).toBe(0);
    expect(DEFAULT_BIO_GNC_OPERATIONAL_AUTONOMY_KM % 25).toBe(0);
    expect(getEffectiveRadiusKm(600, 'safe')).toBe(150);
    expect(getEffectiveRadiusKm(600, 'jump')).toBe(300);
    expect(getEffectiveRadiusKm(900, 'safe')).toBe(225);
    expect(getEffectiveRadiusKm(900, 'jump')).toBe(450);
  });

  it('never marks a 1,000 km station gap as covered for a 600 km truck', () => {
    const longCorridor: FreightCorridor = {
      ...MOCK_CORRIDOR,
      id: 'long-gap',
      distance_km: 1000,
      route_waypoints: [
        [-49.0, -25.0],
        [-49.0, -34.0], // ~1,000 km south along meridian
      ],
    };
    const northStation: FuelStation = {
      ...MOCK_STATION_SP,
      id: 'st-north',
      latitude: -25.0,
      longitude: -49.0,
    };
    const southStation: FuelStation = {
      ...MOCK_STATION_SP,
      id: 'st-south',
      latitude: -34.0,
      longitude: -49.0,
    };

    const jumpStats = computeCorridorCoverageStats(
      longCorridor,
      [northStation, southStation],
      getEffectiveRadiusKm(600, 'jump')
    );
    expect(jumpStats.coveredPercent).toBeLessThan(70);
    expect(jumpStats.maxUncoveredSpanKm).toBeGreaterThan(350);

    const safeStats = computeCorridorCoverageStats(
      longCorridor,
      [northStation, southStation],
      getEffectiveRadiusKm(600, 'safe')
    );
    expect(safeStats.hasOperationalDesert).toBe(true);
    expect(safeStats.coveredPercent).toBeLessThan(40);
  });

  it('builds a closed geodesic ring matching the requested radius', () => {
    const ring = createGeodesicCircleCoords(-46.633, -23.55, 250, 24);
    expect(ring).toHaveLength(25);
    expect(ring[0][0]).toBeCloseTo(ring[ring.length - 1][0], 5);
    expect(ring[0][1]).toBeCloseTo(ring[ring.length - 1][1], 5);

    const northDist = haversineDistanceKm(-23.55, -46.633, ring[0][1], ring[0][0]);
    expect(northDist).toBeCloseTo(250, 0);
  });

  it('detects operational desert when station coverage does not reach end of corridor', () => {
    const lowRadiusStats = computeCorridorCoverageStats(
      MOCK_CORRIDOR,
      [MOCK_STATION_SP],
      120
    );
    expect(lowRadiusStats.hasOperationalDesert).toBe(true);
    expect(lowRadiusStats.coveredPercent).toBeLessThan(50);
    expect(lowRadiusStats.maxUncoveredSpanKm).toBeGreaterThan(200);

    const highRadiusStats = computeCorridorCoverageStats(
      MOCK_CORRIDOR,
      [MOCK_STATION_SP],
      400
    );
    expect(highRadiusStats.hasOperationalDesert).toBe(false);
    expect(highRadiusStats.coveredPercent).toBeCloseTo(100, 1);
  });

  it('excludes off-route stations beyond the corridor detour buffer', () => {
    // Belo Horizonte (~350 km north of Via Dutra) must not count toward SP-RJ coverage
    const offRouteStation: FuelStation = {
      ...MOCK_STATION_SP,
      id: 'st-bh',
      city: 'Belo Horizonte',
      state: 'MG',
      latitude: -19.9167,
      longitude: -43.9345,
    };

    expect(distanceStationToCorridorKm(MOCK_CORRIDOR, MOCK_STATION_SP)).toBeLessThan(1);
    expect(distanceStationToCorridorKm(MOCK_CORRIDOR, offRouteStation)).toBeGreaterThan(
      300
    );

    const stats = computeCorridorCoverageStats(MOCK_CORRIDOR, [offRouteStation], 450);
    expect(stats.onRouteStationsCount).toBe(0);
    expect(stats.coveredPercent).toBe(0);
    expect(stats.hasOperationalDesert).toBe(true);
  });

  it('returns zoomed viewport for corridor and Brazil default for null', () => {
    const br = getCorridorViewport(null);
    expect(br.zoom).toBeLessThan(1.5);

    const dutra = getCorridorViewport(MOCK_CORRIDOR);
    expect(dutra.zoom).toBeGreaterThan(3);
    expect(dutra.center[0]).toBeCloseTo(-44.903, 2);
  });

  it('segments corridor polyline into covered and uncovered stretches', () => {
    const segs = buildCorridorCoverageSegments(MOCK_CORRIDOR, [MOCK_STATION_SP], 150);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    expect(segs[0].covered).toBe(true);
    expect(segs[segs.length - 1].covered).toBe(false);
  });

  it('projects Web Mercator roundtrip and preserves 1:1 circular aspect ratio', () => {
    const [x, y] = projectWebMercator([-46.633, -23.55]);
    const [lonBack, latBack] = unprojectWebMercator([x, y]);
    expect(lonBack).toBeCloseTo(-46.633, 5);
    expect(latBack).toBeCloseTo(-23.55, 5);

    // Geodesic circle in São Paulo (-23.55°) should have equal width and height in Mercator space
    const ring = createGeodesicCircleCoords(-46.633, -23.55, 250, 32);
    const projected = ring.map(projectWebMercator);
    const xs = projected.map((p) => p[0]);
    const ys = projected.map((p) => p[1]);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    expect(width / height).toBeCloseTo(1.0, 2);
  });

  it('excludes non-operational ("Em Expansão" / "Planejado") stations from coverage stats and segments', () => {
    const rjExpanding: FuelStation = {
      ...MOCK_STATION_SP,
      id: 'st-rj-exp',
      city: 'Rio de Janeiro',
      state: 'RJ',
      latitude: -22.907,
      longitude: -43.173,
      status: 'Em Expansão',
      badge: 'Ilustrativa',
    };

    const stats = computeCorridorCoverageStats(
      MOCK_CORRIDOR,
      [MOCK_STATION_SP, rjExpanding],
      180
    );
    expect(stats.activeStationsCount).toBe(1);
    expect(stats.onRouteStationsCount).toBe(1);
    expect(stats.coveredPercent).toBeLessThan(60);
    expect(stats.hasOperationalDesert).toBe(true);
    expect(stats.coverageTier).toBe('desert');

    const segs = buildCorridorCoverageSegments(
      MOCK_CORRIDOR,
      [MOCK_STATION_SP, rjExpanding],
      180
    );
    expect(segs[segs.length - 1].covered).toBe(false);
  });

  it('classifies continuous (100%), edge_gap (ends only), interior_gap (middle), and desert (<60%)', () => {
    // SP-RJ ~361 km: radius 315 km from SP leaves only the RJ endpoint uncovered -> edge_gap
    const edgeGapStats = computeCorridorCoverageStats(
      MOCK_CORRIDOR,
      [MOCK_STATION_SP],
      315
    );
    expect(edgeGapStats.coveredPercent).toBeGreaterThanOrEqual(60);
    expect(edgeGapStats.coveredPercent).toBeLessThan(100);
    expect(edgeGapStats.hasOperationalDesert).toBe(false);
    expect(edgeGapStats.coverageTier).toBe('edge_gap');

    // Stations at both SP and RJ with radius 150 km leave an uncovered middle section (~61 km)
    const rjStation: FuelStation = {
      ...MOCK_STATION_SP,
      id: 'st-rj',
      city: 'Rio de Janeiro',
      state: 'RJ',
      latitude: -22.907,
      longitude: -43.173,
    };
    const interiorGapStats = computeCorridorCoverageStats(
      MOCK_CORRIDOR,
      [MOCK_STATION_SP, rjStation],
      150
    );
    expect(interiorGapStats.coveredPercent).toBeGreaterThanOrEqual(60);
    expect(interiorGapStats.coveredPercent).toBeLessThan(100);
    expect(interiorGapStats.hasOperationalDesert).toBe(false);
    expect(interiorGapStats.coverageTier).toBe('interior_gap');

    const fullStats = computeCorridorCoverageStats(MOCK_CORRIDOR, [MOCK_STATION_SP], 400);
    expect(fullStats.coveredPercent).toBe(100);
    expect(fullStats.coverageTier).toBe('continuous');

    // Direct tier classifier covers 100% requirement and <60% desert cutoff without absolute km
    expect(classifyCoverageTier(99.5, false, false)).toBe('edge_gap');
    expect(classifyCoverageTier(95, true, false)).toBe('interior_gap');
    expect(classifyCoverageTier(59.9, false, false)).toBe('desert');
    expect(classifyCoverageTier(100, false, true)).toBe('continuous');
  });
});
