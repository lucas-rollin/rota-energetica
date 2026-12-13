import localPollutantsJson from '../../../../data/processed/local_pollutants.json';
import type { LocalPollutantsCatalog } from '../types/catalogs';

export const LOCAL_POLLUTANTS_DATA =
  localPollutantsJson as unknown as LocalPollutantsCatalog;
