import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { CustomChart, LinesChart, ScatterChart } from 'echarts/charts';
import {
  AriaComponent,
  GeoComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { Compass, Maximize2, Radar } from 'lucide-react';
import { FUEL_THEME } from '../../lib/theme/fuels';
import type { FreightCorridor, FuelStation } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';
import type { CorridorCoverageSegment, MapViewport } from '../../lib/utils/geo';
import {
  buildCorridorMapOption,
  type HoveredStationRing,
  type UnifiedCoverageLayer,
} from './corridorMapOption';

echarts.use([
  GeoComponent,
  LinesChart,
  CustomChart,
  ScatterChart,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
  CanvasRenderer,
]);

export type ViewportScope = 'corridor' | 'brazil';

interface CorridorMapCanvasProps {
  visible: boolean;
  corridors: FreightCorridor[];
  selectedCorridor: FreightCorridor;
  corridorSegments: CorridorCoverageSegment[];
  visibleStations: FuelStation[];
  showBiomethaneCng: boolean;
  showElectricHpc: boolean;
  unifiedCoverageLayers: UnifiedCoverageLayer[];
  showUnifiedCoverage: boolean;
  onToggleUnifiedCoverage: () => void;
  hoveredStationRing: HoveredStationRing | null;
  onHoverStation: (stationId: string | null) => void;
  effectiveRadiusKm: number;
  viewport: MapViewport;
  viewportScope: ViewportScope;
  viewportTick: number;
  onToggleViewportScope: () => void;
  isDark: boolean;
  summaryText: string;
}

export const CorridorMapCanvas: React.FC<CorridorMapCanvasProps> = ({
  visible,
  corridors,
  selectedCorridor,
  corridorSegments,
  visibleStations,
  showBiomethaneCng,
  showElectricHpc,
  unifiedCoverageLayers,
  showUnifiedCoverage,
  onToggleUnifiedCoverage,
  hoveredStationRing,
  onHoverStation,
  effectiveRadiusKm,
  viewport,
  viewportScope,
  viewportTick,
  onToggleViewportScope,
  isDark,
  summaryText,
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);
  const lastViewportKeyRef = useRef<string>('');
  const onHoverStationRef = useRef(onHoverStation);
  const [brazilGeoJson, setBrazilGeoJson] = useState<unknown>(null);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [retryToken, setRetryToken] = useState<number>(0);

  useEffect(() => {
    onHoverStationRef.current = onHoverStation;
  }, [onHoverStation]);

  // Lazy-load Brazil UF GeoJSON only once this island is hydrated via client:visible
  useEffect(() => {
    let active = true;
    import('../../../../data/processed/brazil_states.geo.json')
      .then((mod) => {
        if (active) {
          setBrazilGeoJson('default' in mod ? mod.default : mod);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (active) {
          setLoadError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [retryToken]);

  useEffect(() => {
    if (visible) {
      const timer = setTimeout(() => {
        chartInstanceRef.current?.resize();
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [visible]);

  useEffect(() => {
    if (!chartContainerRef.current || !brazilGeoJson) return;

    if (!echarts.getMap('brasil_uf')) {
      echarts.registerMap(
        'brasil_uf',
        brazilGeoJson as Parameters<typeof echarts.registerMap>[1]
      );
    }

    let chart = echarts.getInstanceByDom(chartContainerRef.current);
    if (!chart) {
      chart = echarts.init(chartContainerRef.current, null, { renderer: 'canvas' });

      chart.on('mouseover', (params: unknown) => {
        const p = params as { data?: { station?: FuelStation } };
        if (p.data?.station?.id) onHoverStationRef.current(p.data.station.id);
      });
      chart.on('mouseout', (params: unknown) => {
        const p = params as { data?: { station?: FuelStation } };
        if (p.data?.station?.id) onHoverStationRef.current(null);
      });
      chart.on('globalout', () => {
        onHoverStationRef.current(null);
      });
    }
    chartInstanceRef.current = chart;

    const currentViewportKey = `${viewportScope}:${selectedCorridor.id}:${viewportTick}`;
    const shouldResetViewport = lastViewportKeyRef.current !== currentViewportKey;
    lastViewportKeyRef.current = currentViewportKey;

    const option = buildCorridorMapOption({
      corridors,
      selectedCorridor,
      corridorSegments,
      visibleStations,
      showBiomethaneCng,
      showElectricHpc,
      unifiedCoverageLayers,
      hoveredStationRing,
      effectiveRadiusKm,
      viewport,
      shouldResetViewport,
      isDark,
    });

    chart.setOption(option, { replaceMerge: ['series'] });
  }, [
    brazilGeoJson,
    corridors,
    selectedCorridor,
    corridorSegments,
    visibleStations,
    showBiomethaneCng,
    showElectricHpc,
    unifiedCoverageLayers,
    hoveredStationRing,
    effectiveRadiusKm,
    viewport,
    viewportScope,
    viewportTick,
    isDark,
  ]);

  useEffect(() => {
    if (!chartContainerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          chartInstanceRef.current?.resize();
        }
      }
    });
    observer.observe(chartContainerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      chartInstanceRef.current?.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  return (
    <div key="map-panel" className={visible ? 'block' : 'hidden'}>
      <div className="border-base-300/70 bg-base-200/20 relative overflow-hidden rounded-xl border">
        <div className="relative">
          <div className="absolute top-2.5 right-2.5 z-10 flex max-w-[calc(100%-1.25rem)] flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onToggleUnifiedCoverage}
              aria-pressed={showUnifiedCoverage}
              title={
                showUnifiedCoverage
                  ? 'Voltar para o modo padrão (raio ao passar o mouse)'
                  : 'Colorir área combinada de cobertura de todos os pontos visíveis'
              }
              className={`btn btn-xs gap-1 border ${
                showUnifiedCoverage
                  ? 'btn-primary border-primary'
                  : 'bg-base-100/90 border-base-300 text-base-content hover:bg-base-100'
              }`}
            >
              <Radar className="h-3 w-3" aria-hidden="true" />
              <span>Área de Cobertura</span>
            </button>
            <button
              type="button"
              onClick={onToggleViewportScope}
              title={
                viewportScope === 'corridor'
                  ? 'Ver Brasil completo'
                  : 'Reenquadrar eixo selecionado'
              }
              className="btn btn-xs bg-base-100/90 border-base-300 text-base-content hover:bg-base-100 gap-1 border"
            >
              {viewportScope === 'corridor' ? (
                <>
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  <span>Brasil</span>
                </>
              ) : (
                <>
                  <Compass className="h-3 w-3" aria-hidden="true" />
                  <span>Focar Eixo</span>
                </>
              )}
            </button>
          </div>
          <div
            ref={chartContainerRef}
            className="h-108 w-full sm:h-128"
            role="img"
            aria-label={summaryText}
          />
          {!brazilGeoJson && !loadError && (
            <div className="text-base-content/70 pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium">
              Carregando malha territorial...
            </div>
          )}
          {!brazilGeoJson && loadError && (
            <div
              role="alert"
              className="text-base-content/85 absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-medium"
            >
              <span>Não foi possível carregar a malha territorial.</span>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => {
                  setLoadError(false);
                  setRetryToken((t) => t + 1);
                }}
              >
                Tentar novamente
              </button>
            </div>
          )}
        </div>

        <div className="border-base-300/60 bg-base-100/95 text-base-content/80 flex flex-wrap items-center gap-4 border-t px-3.5 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-primary inline-block h-1 w-3.5 rounded-full" />
            <span>Trecho Coberto</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="border-error inline-block h-1 w-3.5 border-b-2 border-dashed" />
            <span>Trecho Descoberto</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${FUEL_THEME.biometano.dotClass}`}
            />
            <span>GNV / Biometano</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${FUEL_THEME.eletrico.dotClass}`}
            />
            <span>Eletroposto HPC</span>
          </span>
          <span className="text-base-content/75 ml-auto text-xs">
            {showUnifiedCoverage
              ? `Área combinada de cobertura (raio de ${formatNumber(effectiveRadiusKm, 0)} km)`
              : `Passe o mouse no posto para ver o raio (${formatNumber(effectiveRadiusKm, 0)} km)`}
          </span>
        </div>
      </div>
    </div>
  );
};
