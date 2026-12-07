import parametersJson from '../../../../data/parameters.json';
import corridorFuelStationsJson from '../../../../data/processed/corridor_fuel_stations.json';
import corridorsJson from '../../../../data/processed/corridors.json';
import globalBenchmarksJson from '../../../../data/processed/global_benchmarks.json';
import localPollutantsJson from '../../../../data/processed/local_pollutants.json';
import type { SimulationParameters } from '../types/parameters';
import type {
  CorridorFuelStationsCatalog,
  CorridorsCatalog,
  GlobalBenchmarksCatalog,
  LocalPollutantsCatalog,
} from '../types/catalogs';

export const DEFAULT_PARAMETERS = parametersJson as unknown as SimulationParameters;
export const CORRIDORS_DATA = corridorsJson as unknown as CorridorsCatalog;
export const STATIONS_DATA =
  corridorFuelStationsJson as unknown as CorridorFuelStationsCatalog;
export const STATION_SOURCE_IDS = [
  ...new Set(STATIONS_DATA.stations.map((s) => s.source_id)),
];
export const LOCAL_POLLUTANTS_DATA =
  localPollutantsJson as unknown as LocalPollutantsCatalog;
export const GLOBAL_BENCHMARKS_DATA =
  globalBenchmarksJson as unknown as GlobalBenchmarksCatalog;
