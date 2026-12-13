import globalBenchmarksJson from '../../../../data/processed/global_benchmarks.json';
import type { GlobalBenchmarksCatalog } from '../types/catalogs';

export const GLOBAL_BENCHMARKS_DATA =
  globalBenchmarksJson as unknown as GlobalBenchmarksCatalog;
