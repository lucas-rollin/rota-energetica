import corridorFuelStationsJson from '../../../../data/processed/corridor_fuel_stations.json';
import corridorsJson from '../../../../data/processed/corridors.json';
import type { CorridorFuelStationsCatalog, CorridorsCatalog } from '../types/catalogs';

export const CORRIDORS_DATA = corridorsJson as unknown as CorridorsCatalog;
export const STATIONS_DATA =
  corridorFuelStationsJson as unknown as CorridorFuelStationsCatalog;
export const STATION_SOURCE_IDS = [
  ...new Set(STATIONS_DATA.stations.map((s) => s.source_id)),
];
