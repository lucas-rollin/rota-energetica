import type * as echarts from 'echarts/core';
import { getBaseTooltipOptions, getChartTheme } from '../../lib/theme/chartTheme';
import { FUEL_THEME, getFuelHex } from '../../lib/theme/fuels';
import type { FreightCorridor, FuelStation } from '../../lib/types/catalogs';
import { escapeHtml, formatNumber } from '../../lib/utils/format';
import {
  projectWebMercator,
  unprojectWebMercator,
  type CorridorCoverageSegment,
  type MapViewport,
} from '../../lib/utils/geo';

export const MAP_COLORS = {
  biomethane: FUEL_THEME.biometano.hex,
  biomethaneUnifiedFill: FUEL_THEME.biometano.fillRgba,
  electric: FUEL_THEME.eletrico.hex,
  electricUnifiedFill: FUEL_THEME.eletrico.fillRgba,
  corridorCovered: FUEL_THEME.biometano.hex,
  corridorCoveredElectric: FUEL_THEME.eletrico.hex,
} as const;

export interface HoveredStationRing {
  technology: FuelStation['technology'];
  coords: [number, number][];
}

export interface UnifiedCoverageLayer {
  technology: FuelStation['technology'];
  rings: [number, number][][];
}

interface BuildCorridorMapOptionInput {
  corridors: FreightCorridor[];
  selectedCorridor: FreightCorridor;
  corridorSegments: CorridorCoverageSegment[];
  visibleStations: FuelStation[];
  showBiomethaneCng: boolean;
  showElectricHpc: boolean;
  unifiedCoverageLayers?: UnifiedCoverageLayer[];
  hoveredStationRing: HoveredStationRing | null;
  effectiveRadiusKm: number;
  viewport: MapViewport;
  shouldResetViewport: boolean;
  isDark: boolean;
}

/**
 * Convert geodesic [lon, lat] rings into a single compound SVG path in projected screen pixels
 * so HTML5 Canvas fills overlapping circles uniformly without alpha stacking.
 */
export function ringCoordsToSvgPath(
  rings: [number, number][][],
  coordFn: (val: [number, number]) => [number, number]
): string {
  const segments: string[] = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const cmds: string[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [px, py] = coordFn(ring[i]);
      cmds.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    cmds.push('Z');
    segments.push(cmds.join(''));
  }
  return segments.join(' ');
}

function buildStationTooltipHtml(
  st: FuelStation,
  effectiveRadiusKm: number,
  isDark: boolean
): string {
  const badgeColor =
    st.technology === 'biomethane_cng'
      ? getFuelHex('biometano', isDark)
      : getFuelHex('eletrico', isDark);
  const techLabel =
    st.technology === 'biomethane_cng' ? 'GNV / Biometano' : 'Eletroposto HPC';
  const kmInfo = st.km_marker != null ? ` • km ${formatNumber(st.km_marker, 0)}` : '';

  return `
    <div style="max-width:280px;white-space:normal;line-height:1.45;">
      <div style="font-weight:700;margin-bottom:3px;">${escapeHtml(st.name)}</div>
      <div style="font-size:11px;margin-bottom:4px;">
        <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${badgeColor};margin-right:5px;"></span>
        <strong>${escapeHtml(techLabel)}</strong> (${escapeHtml(st.status)})
      </div>
      <div style="font-size:11px;opacity:0.9;">
        <div><strong>Rodovia:</strong> ${escapeHtml(st.highway)}${escapeHtml(kmInfo)}</div>
        <div><strong>Local:</strong> ${escapeHtml(st.city)} / ${escapeHtml(st.state)}</div>
        <div><strong>Capacidade:</strong> ${escapeHtml(st.capacity_spec)}</div>
        ${st.operator_network ? `<div><strong>Rede:</strong> ${escapeHtml(st.operator_network)}</div>` : ''}
        <div style="margin-top:4px;font-size:11px;opacity:0.8;">Anel no mapa: raio ${escapeHtml(formatNumber(effectiveRadiusKm, 0))} km (linha reta · salto máx. ${escapeHtml(formatNumber(effectiveRadiusKm * 2, 0))} km) • Fonte: ${escapeHtml(st.source_id)} (${escapeHtml(st.badge)})</div>
      </div>
    </div>
  `;
}

export function buildCorridorMapOption({
  corridors,
  selectedCorridor,
  corridorSegments,
  visibleStations,
  showBiomethaneCng,
  showElectricHpc,
  unifiedCoverageLayers = [],
  hoveredStationRing,
  effectiveRadiusKm,
  viewport,
  shouldResetViewport,
  isDark,
}: BuildCorridorMapOptionInput): echarts.EChartsCoreOption {
  const chartTheme = getChartTheme(isDark);
  const bioColor = getFuelHex('biometano', isDark);
  const elecColor = getFuelHex('eletrico', isDark);

  const otherCorridorLines = corridors
    .filter((c) => c.id !== selectedCorridor.id && c.route_waypoints?.length)
    .map((c) => ({
      name: c.name,
      coords: c.route_waypoints as [number, number][],
    }));

  const coveredRouteColor =
    showBiomethaneCng && !showElectricHpc
      ? bioColor
      : !showBiomethaneCng && showElectricHpc
        ? elecColor
        : chartTheme.corridorMixed;

  const coveredSegments = corridorSegments
    .filter((seg) => seg.covered)
    .map((seg) => ({
      name: `${selectedCorridor.name} (Trecho Coberto)`,
      coords: seg.coords,
    }));

  const uncoveredSegments = corridorSegments
    .filter((seg) => !seg.covered)
    .map((seg) => ({
      name: `${selectedCorridor.name} (Trecho Descoberto)`,
      coords: seg.coords,
    }));

  const toScatterPoints = (tech: FuelStation['technology'], color: string) =>
    visibleStations
      .filter((s) => s.technology === tech)
      .map((s) => {
        const isOperational = s.status === 'Operacional';
        return {
          name: s.name,
          value: [s.longitude, s.latitude],
          station: s,
          symbol: isOperational ? 'circle' : 'diamond',
          symbolSize: isOperational ? 9 : 10,
          itemStyle: isOperational
            ? {
                color,
                borderColor: '#ffffff',
                borderWidth: 1.5,
              }
            : {
                color: isDark ? '#1c1917' : '#ffffff',
                borderColor: color,
                borderWidth: 2,
                borderType: 'dashed',
              },
        };
      });

  const bioPoints = showBiomethaneCng ? toScatterPoints('biomethane_cng', bioColor) : [];
  const hpcPoints = showElectricHpc ? toScatterPoints('electric_hpc', elecColor) : [];

  const geoConfig: Record<string, unknown> = {
    map: 'brasil_uf',
    roam: true,
    projection: {
      project: projectWebMercator,
      unproject: unprojectWebMercator,
    },
    layoutCenter: ['50%', '50%'],
    layoutSize: '94%',
    scaleLimit: { min: 1, max: 14 },
    itemStyle: {
      areaColor: chartTheme.mapArea,
      borderColor: chartTheme.mapBorder,
      borderWidth: 0.9,
    },
    emphasis: {
      label: { show: false },
      itemStyle: {
        areaColor: chartTheme.mapEmphasis,
      },
    },
  };
  if (shouldResetViewport) {
    geoConfig.center = projectWebMercator(viewport.center);
    geoConfig.zoom = viewport.zoom;
  }

  return {
    aria: { enabled: true },
    animation: false,
    tooltip: {
      ...getBaseTooltipOptions(chartTheme),
      trigger: 'item',
      textStyle: {
        color: chartTheme.tooltipText,
        fontSize: 12,
      },
      formatter: (params: unknown) => {
        const item = params as {
          data?: { station?: FuelStation };
          name?: string;
        };
        const st = item.data?.station;
        if (st) {
          return buildStationTooltipHtml(st, effectiveRadiusKm, isDark);
        }
        return escapeHtml(item.name ?? '');
      },
    },
    geo: geoConfig,
    series: [
      {
        name: 'Outros Eixos',
        type: 'lines',
        coordinateSystem: 'geo',
        polyline: true,
        silent: true,
        zlevel: 1,
        data: otherCorridorLines,
        lineStyle: {
          color: chartTheme.corridorOther,
          width: 1.5,
          type: 'dashed',
        },
      },
      {
        name: 'Área Unificada de Cobertura',
        type: 'custom',
        coordinateSystem: 'geo',
        silent: true,
        zlevel: 1,
        renderItem: (
          params: { dataIndex: number },
          api: { coord: (val: [number, number]) => [number, number] }
        ) => {
          const layer = unifiedCoverageLayers[params.dataIndex];
          if (!layer) return null;
          const pathData = ringCoordsToSvgPath(layer.rings, api.coord);
          if (!pathData) return null;
          const isBio = layer.technology === 'biomethane_cng';
          return {
            type: 'path',
            shape: { pathData },
            style: {
              fill: isBio
                ? MAP_COLORS.biomethaneUnifiedFill
                : MAP_COLORS.electricUnifiedFill,
              stroke: 'none',
            },
          };
        },
        data: unifiedCoverageLayers.map((l, i) => [i, l.rings.length]),
      },
      {
        name: 'Eixo Coberto',
        type: 'lines',
        coordinateSystem: 'geo',
        polyline: true,
        silent: true,
        zlevel: 2,
        data: coveredSegments,
        lineStyle: {
          color: coveredRouteColor,
          width: 4.5,
          opacity: 0.95,
          cap: 'round',
          join: 'round',
        },
      },
      {
        name: 'Trecho Descoberto',
        type: 'lines',
        coordinateSystem: 'geo',
        polyline: true,
        silent: true,
        zlevel: 2,
        data: uncoveredSegments,
        lineStyle: {
          color: chartTheme.corridorUncovered,
          width: 4.5,
          opacity: 0.95,
          type: 'dashed',
          cap: 'round',
          join: 'round',
        },
      },
      {
        name: 'Alcance do Ponto em Foco',
        type: 'custom',
        coordinateSystem: 'geo',
        silent: true,
        zlevel: 2,
        renderItem: (
          _params: { dataIndex: number },
          api: { coord: (val: [number, number]) => [number, number] }
        ) => {
          if (!hoveredStationRing) return null;
          const points = hoveredStationRing.coords.map((pt) => api.coord(pt));
          const isBio = hoveredStationRing.technology === 'biomethane_cng';
          return {
            type: 'polygon',
            shape: { points },
            style: {
              fill: isBio
                ? MAP_COLORS.biomethaneUnifiedFill
                : MAP_COLORS.electricUnifiedFill,
              stroke: isBio ? bioColor : elecColor,
              lineWidth: 1.8,
              lineDash: [5, 3],
            },
          };
        },
        data: hoveredStationRing ? [[0, 1]] : [],
      },
      {
        name: 'Postos GNV / Biometano',
        type: 'scatter',
        coordinateSystem: 'geo',
        zlevel: 3,
        symbol: 'circle',
        symbolSize: 9,
        itemStyle: {
          color: bioColor,
          borderColor: '#ffffff',
          borderWidth: 1.5,
        },
        emphasis: {
          scale: 1.45,
        },
        data: bioPoints,
      },
      {
        name: 'Eletropostos HPC (>150 kW)',
        type: 'scatter',
        coordinateSystem: 'geo',
        zlevel: 3,
        symbol: 'circle',
        symbolSize: 9,
        itemStyle: {
          color: elecColor,
          borderColor: '#ffffff',
          borderWidth: 1.5,
        },
        emphasis: {
          scale: 1.45,
        },
        data: hpcPoints,
      },
    ],
  };
}
