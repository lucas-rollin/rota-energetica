import { describe, expect, it } from 'vitest';
import type { FreightCorridor, FuelStation } from '../../lib/types/catalogs';
import { buildCorridorMapOption, MAP_COLORS } from './corridorMapOption';

const CORRIDORS: FreightCorridor[] = [
  {
    id: 'c1',
    name: 'Corredor Norte-Sul',
    origin: 'São Paulo',
    destination: 'Curitiba',
    distance_km: 400,
    cargo_profile: 'Granel',
    typical_pbtc: '74t',
    route_waypoints: [
      [-46.63, -23.55],
      [-49.27, -25.43],
    ],
    refueling_points: { diesel: '20', biomethane_cng: '3', electric_hpc: '1' },
    powertrain_evaluations: {},
    source_ids: ['S01'],
  },
  {
    id: 'c2',
    name: 'Corredor Leste',
    origin: 'Rio',
    destination: 'BH',
    distance_km: 440,
    cargo_profile: 'Geral',
    typical_pbtc: '45t',
    route_waypoints: [
      [-43.2, -22.9],
      [-43.93, -19.92],
    ],
    refueling_points: { diesel: '15', biomethane_cng: '2', electric_hpc: '0' },
    powertrain_evaluations: {},
    source_ids: ['S01'],
  },
];

const STATIONS: FuelStation[] = [
  {
    id: 'st-bio',
    name: 'Posto Bio & GNV',
    technology: 'biomethane_cng',
    corridor_ids: ['c1'],
    highway: 'BR-116',
    km_marker: 210,
    city: 'Registro',
    state: 'SP',
    latitude: -24.49,
    longitude: -47.84,
    capacity_spec: '15.000 m³/dia',
    high_flow_truck_ready: true,
    operator_network: 'Rede Verde',
    status: 'Operacional',
    badge: 'Primária',
    source_id: 'S02',
  },
  {
    id: 'st-hpc',
    name: 'Hub HPC Carga',
    technology: 'electric_hpc',
    corridor_ids: ['c1'],
    highway: 'BR-116',
    km_marker: null,
    city: 'Curitiba',
    state: 'PR',
    latitude: -25.43,
    longitude: -49.27,
    capacity_spec: '350 kW',
    power_kw: 350,
    high_flow_truck_ready: true,
    operator_network: null,
    status: 'Planejado',
    badge: 'Ilustrativa',
    source_id: 'S03',
  },
];

describe('corridorMapOption.ts', () => {
  it('builds light-mode ECharts option with bio-only color, reset viewport, and station tooltips', () => {
    const option = buildCorridorMapOption({
      corridors: CORRIDORS,
      selectedCorridor: CORRIDORS[0],
      corridorSegments: [
        {
          coords: [
            [-46.63, -23.55],
            [-47.84, -24.49],
          ],
          covered: true,
        },
        {
          coords: [
            [-47.84, -24.49],
            [-49.27, -25.43],
          ],
          covered: false,
        },
      ],
      visibleStations: STATIONS,
      showBiomethaneCng: true,
      showElectricHpc: false,
      hoveredStationRing: {
        technology: 'biomethane_cng',
        coords: [
          [-47.9, -24.4],
          [-47.7, -24.5],
        ],
      },
      effectiveRadiusKm: 150,
      viewport: { center: [-47.84, -24.49], zoom: 4 },
      shouldResetViewport: true,
      isDark: false,
    });

    const geo = option.geo as Record<string, unknown>;
    expect(geo.zoom).toBe(4);
    expect(geo.center).toBeDefined();

    const series = option.series as Array<Record<string, unknown>>;
    expect(series).toHaveLength(6);
    expect((series[0].data as unknown[]).length).toBe(1); // other corridor
    expect((series[1].lineStyle as Record<string, unknown>).color).toBe(
      MAP_COLORS.corridorCovered
    );
    expect(series[2].name).toBe('Trecho Descoberto');
    expect((series[2].data as Array<{ name: string }>)[0].name).toContain(
      'Trecho Descoberto'
    );
    expect((series[4].data as unknown[]).length).toBe(1); // bio scatter
    expect((series[5].data as unknown[]).length).toBe(0); // hpc hidden

    // Custom hover polygon renderer
    const customRender = series[3].renderItem as (
      p: { dataIndex: number },
      api: { coord: (pt: [number, number]) => [number, number] }
    ) => Record<string, unknown> | null;
    const polygon = customRender({ dataIndex: 0 }, { coord: (pt) => pt });
    expect(polygon?.type).toBe('polygon');
    expect((polygon?.style as Record<string, unknown>).stroke).toBe(
      MAP_COLORS.biomethane
    );

    // Tooltip formatter handles both station payload and escaped non-station item name
    const tooltip = option.tooltip as { formatter: (params: unknown) => string };
    const bioTooltip = tooltip.formatter({ data: { station: STATIONS[0] } });
    expect(bioTooltip).toContain('Posto Bio &amp; GNV');
    expect(bioTooltip).toContain('km 210');
    expect(bioTooltip).toContain('Rede Verde');

    const fallbackTooltip = tooltip.formatter({ name: '<Corredor>' });
    expect(fallbackTooltip).toBe('&lt;Corredor&gt;');
  });

  it('switches route accent for electric-only, mixed dark mode, and null hover ring', () => {
    const elecOnly = buildCorridorMapOption({
      corridors: CORRIDORS,
      selectedCorridor: CORRIDORS[0],
      corridorSegments: [],
      visibleStations: STATIONS,
      showBiomethaneCng: false,
      showElectricHpc: true,
      hoveredStationRing: {
        technology: 'electric_hpc',
        coords: [[-49.27, -25.43]],
      },
      effectiveRadiusKm: 120,
      viewport: { center: [-49.27, -25.43], zoom: 5 },
      shouldResetViewport: false,
      isDark: true,
    });

    const elecGeo = elecOnly.geo as Record<string, unknown>;
    expect(elecGeo.center).toBeUndefined();
    const elecSeries = elecOnly.series as Array<Record<string, unknown>>;
    expect((elecSeries[1].lineStyle as Record<string, unknown>).color).toBe(
      MAP_COLORS.corridorCoveredElectric
    );
    const hpcData = elecSeries[5].data as Array<Record<string, unknown>>;
    expect(hpcData.length).toBe(1);
    expect(hpcData[0].symbol).toBe('diamond');
    expect((hpcData[0].itemStyle as Record<string, unknown>).borderType).toBe('dashed');

    const customRenderElec = elecSeries[3].renderItem as (
      p: { dataIndex: number },
      api: { coord: (pt: [number, number]) => [number, number] }
    ) => Record<string, unknown> | null;
    const elecPolygon = customRenderElec({ dataIndex: 0 }, { coord: (pt) => pt });
    expect((elecPolygon?.style as Record<string, unknown>).stroke).toBe(
      MAP_COLORS.electric
    );

    const tooltip = elecOnly.tooltip as { formatter: (params: unknown) => string };
    const hpcTooltip = tooltip.formatter({ data: { station: STATIONS[1] } });
    expect(hpcTooltip).toContain('Eletroposto HPC');
    expect(hpcTooltip).not.toContain('Rede:');

    // Mixed technologies and null hover ring
    const mixed = buildCorridorMapOption({
      corridors: CORRIDORS,
      selectedCorridor: CORRIDORS[0],
      corridorSegments: [],
      visibleStations: STATIONS,
      showBiomethaneCng: true,
      showElectricHpc: true,
      hoveredStationRing: null,
      effectiveRadiusKm: 100,
      viewport: { center: [-47.84, -24.49], zoom: 4 },
      shouldResetViewport: false,
      isDark: true,
    });
    const mixedSeries = mixed.series as Array<Record<string, unknown>>;
    const nullRender = mixedSeries[3].renderItem as (
      p: { dataIndex: number },
      api: { coord: (pt: [number, number]) => [number, number] }
    ) => unknown;
    expect(nullRender({ dataIndex: 0 }, { coord: (pt) => pt })).toBeNull();
    expect(mixedSeries[3].data).toEqual([]);
  });
});
