import type { FreightCorridor, FuelStation } from '../types/catalogs';

const EARTH_RADIUS_KM = 6371.0;
const MERCATOR_MAX_LAT = 85.05112878;

/**
 * Conformal Web Mercator forward projection matching ECharts geo screen space (Y down).
 */
export function projectWebMercator([lon, lat]: [number, number]): [number, number] {
  const clampedLat = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lat));
  const x = (lon * Math.PI) / 180;
  const y = -Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI) / 360));
  return [x, y];
}

/**
 * Conformal Web Mercator inverse projection back to [longitude, latitude].
 */
export function unprojectWebMercator([x, y]: [number, number]): [number, number] {
  const lon = (x * 180) / Math.PI;
  const lat = (2 * Math.atan(Math.exp(-y)) - Math.PI / 2) * (180 / Math.PI);
  return [lon, lat];
}

/**
 * Operational coverage radius mode along a corridor polyline:
 * - `'safe'`: `R = autonomy / 4` (touching disks sit `autonomy / 2` apart in geodesic line,
 *   accounting for road circuity and safety reserve).
 * - `'jump'`: `R = autonomy / 2` (touching disks sit `1× autonomy` apart in geodesic line,
 *   representing the theoretical zero-reserve continuous jump limit or a single-hub round-trip).
 */
export type CoverageRadiusMode = 'safe' | 'jump';

export const NOMINAL_BIO_GNC_AUTONOMY_KM = 650;
export const DEFAULT_BIO_GNC_OPERATIONAL_AUTONOMY_KM = 600;
export const NOMINAL_BEV_AUTONOMY_KM = 350;
export const DEFAULT_BEV_OPERATIONAL_AUTONOMY_KM = 325;

export interface CorridorCoverageSegment {
  covered: boolean;
  coords: [number, number][];
}

export const DEFAULT_CORRIDOR_DETOUR_KM = 15;
export const OPERATIONAL_DESERT_MAX_COVERED_PERCENT = 60;

export type CorridorCoverageTier = 'continuous' | 'edge_gap' | 'interior_gap' | 'desert';

export interface CorridorCoverageStats {
  activeStationsCount: number;
  onRouteStationsCount: number;
  coveredPercent: number;
  maxUncoveredSpanKm: number;
  sampledRouteKm: number;
  hasOperationalDesert: boolean;
  coverageTier: CorridorCoverageTier;
}

/**
 * Classify route coverage health from covered percentage and uncovered-run topology:
 * - `continuous`: 100% of sampled route points covered
 * - `desert`: `< 60%` of sampled route points covered
 * - `edge_gap`: `60%..99.9%` with uncovered stretches only at route endpoints
 * - `interior_gap`: `60%..99.9%` with at least one interior discontinuity
 */
export function classifyCoverageTier(
  coveredPercent: number,
  hasInteriorGap: boolean,
  allPointsCovered = coveredPercent >= 100
): CorridorCoverageTier {
  if (allPointsCovered) {
    return 'continuous';
  }
  if (coveredPercent < OPERATIONAL_DESERT_MAX_COVERED_PERCENT) {
    return 'desert';
  }
  return hasInteriorGap ? 'interior_gap' : 'edge_gap';
}

export interface MapViewport {
  center: [number, number];
  zoom: number;
}

/**
 * Compute great-circle Haversine distance in kilometers between two WGS84 points.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const rawA =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const a = Math.min(1, Math.max(0, rawA));
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Effective geodesic coverage radius in km given operational vehicle autonomy and mode.
 * Because two adjacent stations' disks touch at distance `2 × R`, `'jump'` caps the radius
 * at `autonomy / 2` (never `1× autonomy`, which would span `2× autonomy` between stations),
 * while `'safe'` halves it again (`autonomy / 4`) for reserve and highway circuity.
 */
export function getEffectiveRadiusKm(
  autonomyKm: number,
  mode: CoverageRadiusMode
): number {
  const safeAutonomy = Math.max(0, autonomyKm);
  return mode === 'safe' ? safeAutonomy / 4 : safeAutonomy / 2;
}

/**
 * Generate a closed geodesic ring of [longitude, latitude] vertices around a point.
 */
export function createGeodesicCircleCoords(
  lon: number,
  lat: number,
  radiusKm: number,
  steps = 32
): [number, number][] {
  if (radiusKm <= 0) {
    return [[lon, lat]];
  }

  const angularDistance = radiusKm / EARTH_RADIUS_KM;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAng = Math.sin(angularDistance);
  const cosAng = Math.cos(angularDistance);

  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(sinLat1 * cosAng + cosLat1 * sinAng * Math.cos(theta));
    const lon2 =
      lon1 +
      Math.atan2(Math.sin(theta) * sinAng * cosLat1, cosAng - sinLat1 * Math.sin(lat2));

    coords.push([(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }

  return coords;
}

/**
 * Compute minimum great-circle distance (km) from a point to a polyline segment AB.
 */
export function distancePointToSegmentKm(
  ptLat: number,
  ptLon: number,
  latA: number,
  lonA: number,
  latB: number,
  lonB: number
): number {
  const meanLatRad = (((latA + latB) / 2) * Math.PI) / 180;
  const cosLat = Math.max(Math.cos(meanLatRad), 0.1);
  const kmPerDegLat = (Math.PI * EARTH_RADIUS_KM) / 180;
  const kmPerDegLon = kmPerDegLat * cosLat;

  const ax = 0;
  const ay = 0;
  const bx = (lonB - lonA) * kmPerDegLon;
  const by = (latB - latA) * kmPerDegLat;
  const px = (ptLon - lonA) * kmPerDegLon;
  const py = (ptLat - latA) * kmPerDegLat;

  const ab2 = bx * bx + by * by;
  const t =
    ab2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / ab2)) : 0;
  const projLon = lonA + (lonB - lonA) * t;
  const projLat = latA + (latB - latA) * t;

  return haversineDistanceKm(ptLat, ptLon, projLat, projLon);
}

/**
 * Compute minimum perpendicular distance (km) from a station to a corridor polyline.
 */
export function distanceStationToCorridorKm(
  corridor: FreightCorridor,
  station: FuelStation
): number {
  const waypoints = corridor.route_waypoints ?? [];
  if (waypoints.length === 0) return Infinity;
  if (waypoints.length === 1) {
    return haversineDistanceKm(
      station.latitude,
      station.longitude,
      waypoints[0][1],
      waypoints[0][0]
    );
  }

  let minDist = Infinity;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lonA, latA] = waypoints[i];
    const [lonB, latB] = waypoints[i + 1];
    const d = distancePointToSegmentKm(
      station.latitude,
      station.longitude,
      latA,
      lonA,
      latB,
      lonB
    );
    if (d < minDist) {
      minDist = d;
    }
  }
  return minDist;
}

/**
 * Restrict a station list to active operational infrastructure (`status === 'Operacional'`).
 */
export function filterOperationalStations(stations: FuelStation[]): FuelStation[] {
  return stations.filter((st) => st.status === 'Operacional');
}

/**
 * Filter stations to those physically within `maxDetourKm` of the corridor polyline.
 */
export function filterStationsNearCorridor(
  corridor: FreightCorridor,
  stations: FuelStation[],
  maxDetourKm = DEFAULT_CORRIDOR_DETOUR_KM
): FuelStation[] {
  return stations.filter(
    (st) => distanceStationToCorridorKm(corridor, st) <= maxDetourKm
  );
}

/**
 * Sample a corridor's [lon, lat] polyline at approximately `stepKm` intervals.
 */
export function sampleCorridorRoute(
  waypoints: [number, number][],
  stepKm = 10
): { points: [number, number][]; totalKm: number } {
  if (waypoints.length === 0) {
    return { points: [], totalKm: 0 };
  }
  if (waypoints.length === 1) {
    return { points: [waypoints[0]], totalKm: 0 };
  }

  const points: [number, number][] = [waypoints[0]];
  let totalKm = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lonA, latA] = waypoints[i];
    const [lonB, latB] = waypoints[i + 1];
    const segKm = haversineDistanceKm(latA, lonA, latB, lonB);
    totalKm += segKm;

    const divisions = Math.max(1, Math.ceil(segKm / stepKm));
    for (let d = 1; d <= divisions; d++) {
      const t = d / divisions;
      points.push([lonA + (lonB - lonA) * t, latA + (latB - latA) * t]);
    }
  }

  return { points, totalKm };
}

/**
 * Compute route-based coverage percentage and longest uncovered gap along a corridor polyline.
 * Only operational (`status === 'Operacional'`) stations within `maxDetourKm` (default 15 km)
 * of the route are considered reachable.
 */
export function computeCorridorCoverageStats(
  corridor: FreightCorridor,
  stations: FuelStation[],
  effectiveRadiusKm: number,
  maxDetourKm = DEFAULT_CORRIDOR_DETOUR_KM
): CorridorCoverageStats {
  const waypoints = corridor.route_waypoints ?? [];
  const { points, totalKm } = sampleCorridorRoute(waypoints, 10);
  const operationalStations = filterOperationalStations(stations);
  const onRouteStations = filterStationsNearCorridor(
    corridor,
    operationalStations,
    maxDetourKm
  );

  if (points.length === 0) {
    return {
      activeStationsCount: operationalStations.length,
      onRouteStationsCount: onRouteStations.length,
      coveredPercent: 0,
      maxUncoveredSpanKm: corridor.distance_km,
      sampledRouteKm: corridor.distance_km,
      hasOperationalDesert: true,
      coverageTier: 'desert',
    };
  }

  if (onRouteStations.length === 0) {
    const roundedTotal = Math.round(totalKm);
    return {
      activeStationsCount: operationalStations.length,
      onRouteStationsCount: 0,
      coveredPercent: 0,
      maxUncoveredSpanKm: roundedTotal,
      sampledRouteKm: roundedTotal,
      hasOperationalDesert: true,
      coverageTier: classifyCoverageTier(0, false, false),
    };
  }

  let coveredCount = 0;
  let currentUncoveredRun = 0;
  let maxUncoveredRun = 0;
  let uncoveredRunStart = -1;
  let hasInteriorGap = false;

  const avgStepKm = points.length > 1 ? totalKm / (points.length - 1) : 0;

  for (let i = 0; i < points.length; i++) {
    const [lon, lat] = points[i];
    let minStationDist = Infinity;
    for (const st of onRouteStations) {
      const d = haversineDistanceKm(lat, lon, st.latitude, st.longitude);
      if (d < minStationDist) {
        minStationDist = d;
      }
    }

    if (minStationDist <= effectiveRadiusKm) {
      // A closed run that did not start at index 0 sits strictly inside the corridor
      if (uncoveredRunStart > 0) {
        hasInteriorGap = true;
      }
      uncoveredRunStart = -1;
      coveredCount++;
      currentUncoveredRun = 0;
    } else {
      if (uncoveredRunStart === -1) {
        uncoveredRunStart = i;
      }
      currentUncoveredRun++;
      if (currentUncoveredRun > maxUncoveredRun) {
        maxUncoveredRun = currentUncoveredRun;
      }
    }
  }

  const allPointsCovered = coveredCount === points.length;
  const coveredPercent = (coveredCount / points.length) * 100;
  const maxUncoveredSpanKm = Math.round(maxUncoveredRun * avgStepKm);
  const coverageTier = classifyCoverageTier(
    coveredPercent,
    hasInteriorGap,
    allPointsCovered
  );

  return {
    activeStationsCount: operationalStations.length,
    onRouteStationsCount: onRouteStations.length,
    coveredPercent,
    maxUncoveredSpanKm,
    sampledRouteKm: Math.round(totalKm),
    hasOperationalDesert: coverageTier === 'desert',
    coverageTier,
  };
}

/**
 * Split a corridor's polyline into contiguous covered vs uncovered segments
 * using only operational stations within `maxDetourKm` of the corridor.
 */
export function buildCorridorCoverageSegments(
  corridor: FreightCorridor,
  stations: FuelStation[],
  effectiveRadiusKm: number,
  maxDetourKm = DEFAULT_CORRIDOR_DETOUR_KM
): CorridorCoverageSegment[] {
  const waypoints = corridor.route_waypoints ?? [];
  const { points } = sampleCorridorRoute(waypoints, 10);
  const operationalStations = filterOperationalStations(stations);
  const onRouteStations = filterStationsNearCorridor(
    corridor,
    operationalStations,
    maxDetourKm
  );

  if (points.length < 2) {
    return [];
  }

  const segments: CorridorCoverageSegment[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const ptA = points[i];
    const ptB = points[i + 1];
    const midLon = (ptA[0] + ptB[0]) / 2;
    const midLat = (ptA[1] + ptB[1]) / 2;

    let minDist = Infinity;
    for (const st of onRouteStations) {
      const d = haversineDistanceKm(midLat, midLon, st.latitude, st.longitude);
      if (d < minDist) {
        minDist = d;
      }
    }

    const isCovered = minDist <= effectiveRadiusKm;
    const last = segments[segments.length - 1];
    if (last && last.covered === isCovered) {
      last.coords.push(ptB);
    } else {
      segments.push({
        covered: isCovered,
        coords: [ptA, ptB],
      });
    }
  }

  return segments;
}

/**
 * Compute ECharts Geo center & zoom to frame a selected corridor or full Brazil.
 */
export function getCorridorViewport(corridor: FreightCorridor | null): MapViewport {
  const brazilDefault: MapViewport = {
    center: [-52.5, -14.8],
    zoom: 1.12,
  };

  if (!corridor?.route_waypoints || corridor.route_waypoints.length === 0) {
    return brazilDefault;
  }

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const [lon, lat] of corridor.route_waypoints) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const [minX, minY] = projectWebMercator([minLon, maxLat]);
  const [maxX, maxY] = projectWebMercator([maxLon, minLat]);
  const centerLon = (minLon + maxLon) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const spanX = Math.max(maxX - minX, 0.045);
  const spanY = Math.max(maxY - minY, 0.045);

  const zoom = Math.min(
    6.5,
    Math.max(1.4, 0.72 * Math.min(0.684 / spanX, 0.708 / spanY))
  );

  return {
    center: [Number(centerLon.toFixed(3)), Number(centerLat.toFixed(3))],
    zoom: Number(zoom.toFixed(2)),
  };
}
