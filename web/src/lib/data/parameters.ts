import parametersJson from '../../../../data/parameters.json';
import type { SimulationParameters, VehicleSegmentId } from '../types/parameters';

export const DEFAULT_PARAMETERS = parametersJson as unknown as SimulationParameters;

/**
 * Resolves a flat `SimulationParameters` profile for the requested vehicle segment.
 * Root `general` and `vehicles` represent the canonical `'truck'` segment;
 * `'bus'` resolves from `catalog.segments.bus` (falling back to root if absent).
 */
export function resolveSegmentParameters(
  catalog: SimulationParameters,
  segment: VehicleSegmentId
): SimulationParameters {
  if (segment === 'truck') {
    return {
      $schema: catalog.$schema,
      schema_version: catalog.schema_version,
      generated_at: catalog.generated_at,
      general: catalog.general,
      vehicles: catalog.vehicles,
    };
  }
  const busProfile = catalog.segments?.[segment];
  if (!busProfile) {
    return resolveSegmentParameters(catalog, 'truck');
  }
  return {
    $schema: catalog.$schema,
    schema_version: catalog.schema_version,
    generated_at: catalog.generated_at,
    general: busProfile.general,
    vehicles: busProfile.vehicles,
  };
}
