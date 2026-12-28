import React, { useMemo, useState } from 'react';
import { AlertTriangle, Info, Map as MapIcon, Table as TableIcon } from 'lucide-react';
import { useSharedSegment } from '../../lib/calc/paramsStore';
import { CORRIDORS_DATA, STATIONS_DATA } from '../../lib/data/corridors';
import { useDarkMode } from '../../lib/theme/useDarkMode';
import type { FreightCorridor, FuelStation } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';
import {
  buildCorridorCoverageSegments,
  computeCorridorCoverageStats,
  createGeodesicCircleCoords,
  DEFAULT_BIO_GNC_OPERATIONAL_AUTONOMY_KM,
  filterOperationalStations,
  getCorridorViewport,
  getEffectiveRadiusKm,
  type CoverageRadiusMode,
} from '../../lib/utils/geo';
import { useDebouncedValue } from '../../lib/utils/useDebouncedValue';
import type { HoveredStationRing, UnifiedCoverageLayer } from './corridorMapOption';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { CorridorMapCanvas, type ViewportScope } from './CorridorMapCanvas';
import { useSharedCorridorSelection } from './corridorSelection';
import { CoverageDiagnosticsStrip } from './CoverageDiagnosticsStrip';
import { MapControlsBar } from './MapControlsBar';
import { StationsTable } from './StationsTable';

interface CorridorInfrastructureMapProps {
  corridors?: FreightCorridor[];
  stations?: FuelStation[];
  initialCorridorId?: string;
}

const CorridorInfrastructureMapContent: React.FC<CorridorInfrastructureMapProps> = ({
  corridors = CORRIDORS_DATA.corridors,
  stations = STATIONS_DATA.stations,
  initialCorridorId,
}) => {
  const defaultCorridorId =
    initialCorridorId ?? corridors[0]?.id ?? 'rondonopolis-santos';
  const [selectedCorridorId, setSelectedCorridorId] =
    useSharedCorridorSelection(defaultCorridorId);
  const [viewportScope, setViewportScope] = useState<ViewportScope>('corridor');
  const [viewportTick, setViewportTick] = useState<number>(0);

  const selectedCorridor = useMemo(
    () => corridors.find((c) => c.id === selectedCorridorId) ?? corridors[0],
    [corridors, selectedCorridorId]
  );

  const handleSelectCorridor = (corridorId: string) => {
    setSelectedCorridorId(corridorId);
    setViewportScope('corridor');
    setViewportTick((t) => t + 1);
  };

  const handleToggleViewportScope = () => {
    if (viewportScope === 'corridor') {
      setViewportScope('brazil');
    } else {
      setViewportScope('corridor');
      setViewportTick((t) => t + 1);
    }
  };

  const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
  const [showBiomethaneCng, setShowBiomethaneCng] = useState<boolean>(true);
  const [showElectricHpc, setShowElectricHpc] = useState<boolean>(false);
  const [onlyHighFlowTruckReady, setOnlyHighFlowTruckReady] = useState<boolean>(true);
  const [onlySelectedCorridorStations, setOnlySelectedCorridorStations] =
    useState<boolean>(false);
  const [autonomyKm, setAutonomyKm] = useState<number>(
    DEFAULT_BIO_GNC_OPERATIONAL_AUTONOMY_KM
  );
  const [radiusMode, setRadiusMode] = useState<CoverageRadiusMode>('safe');
  const [showUnifiedCoverage, setShowUnifiedCoverage] = useState<boolean>(false);
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null);
  const [tableUfFilter, setTableUfFilter] = useState<string>('TODOS');
  const activeSegment = useSharedSegment('truck');
  const isDark = useDarkMode();

  const effectiveRadiusKm = useMemo(
    () => getEffectiveRadiusKm(autonomyKm, radiusMode),
    [autonomyKm, radiusMode]
  );

  const networkFilteredStations = useMemo(() => {
    return stations.filter((st) => {
      if (st.technology === 'biomethane_cng' && !showBiomethaneCng) return false;
      if (st.technology === 'electric_hpc' && !showElectricHpc) return false;
      if (onlyHighFlowTruckReady && !st.high_flow_truck_ready) return false;
      return true;
    });
  }, [stations, showBiomethaneCng, showElectricHpc, onlyHighFlowTruckReady]);

  const visibleStations = useMemo(() => {
    if (!onlySelectedCorridorStations) return networkFilteredStations;
    return networkFilteredStations.filter((st) =>
      st.corridor_ids.includes(selectedCorridor.id)
    );
  }, [networkFilteredStations, onlySelectedCorridorStations, selectedCorridor.id]);

  const corridorStationsCount = useMemo(
    () =>
      networkFilteredStations.filter(
        (st) =>
          st.status === 'Operacional' && st.corridor_ids.includes(selectedCorridor.id)
      ).length,
    [networkFilteredStations, selectedCorridor.id]
  );

  const coverageStats = useMemo(
    () =>
      computeCorridorCoverageStats(
        selectedCorridor,
        networkFilteredStations,
        effectiveRadiusKm
      ),
    [selectedCorridor, networkFilteredStations, effectiveRadiusKm]
  );

  const corridorSegments = useMemo(
    () =>
      buildCorridorCoverageSegments(
        selectedCorridor,
        networkFilteredStations,
        effectiveRadiusKm
      ),
    [selectedCorridor, networkFilteredStations, effectiveRadiusKm]
  );

  const unifiedCoverageLayers = useMemo<UnifiedCoverageLayer[]>(() => {
    if (!showUnifiedCoverage) return [];
    const operational = filterOperationalStations(visibleStations);
    const layers: UnifiedCoverageLayer[] = [];

    if (showBiomethaneCng) {
      const bioRings = operational
        .filter((s) => s.technology === 'biomethane_cng')
        .map((s) =>
          createGeodesicCircleCoords(s.longitude, s.latitude, effectiveRadiusKm, 28)
        );
      if (bioRings.length > 0) {
        layers.push({ technology: 'biomethane_cng', rings: bioRings });
      }
    }

    if (showElectricHpc) {
      const hpcRings = operational
        .filter((s) => s.technology === 'electric_hpc')
        .map((s) =>
          createGeodesicCircleCoords(s.longitude, s.latitude, effectiveRadiusKm, 28)
        );
      if (hpcRings.length > 0) {
        layers.push({ technology: 'electric_hpc', rings: hpcRings });
      }
    }

    return layers;
  }, [
    showUnifiedCoverage,
    visibleStations,
    showBiomethaneCng,
    showElectricHpc,
    effectiveRadiusKm,
  ]);

  const hoveredStationRing = useMemo<HoveredStationRing | null>(() => {
    if (!hoveredStationId) return null;
    const st = visibleStations.find((s) => s.id === hoveredStationId);
    if (!st) return null;
    return {
      technology: st.technology,
      coords: createGeodesicCircleCoords(
        st.longitude,
        st.latitude,
        effectiveRadiusKm,
        32
      ),
    };
  }, [hoveredStationId, visibleStations, effectiveRadiusKm]);

  const viewport = useMemo(() => {
    return viewportScope === 'brazil'
      ? getCorridorViewport(null)
      : getCorridorViewport(selectedCorridor);
    // viewportTick forces re-centering when user clicks "Focar Eixo"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewportScope, selectedCorridor, viewportTick]);

  const availableTableUfs = useMemo(() => {
    const ufs = new Set(visibleStations.map((s) => s.state));
    return ['TODOS', ...Array.from(ufs).sort()];
  }, [visibleStations]);

  const effectiveTableUfFilter = availableTableUfs.includes(tableUfFilter)
    ? tableUfFilter
    : 'TODOS';

  const tableStations = useMemo(() => {
    if (effectiveTableUfFilter === 'TODOS') return visibleStations;
    return visibleStations.filter((s) => s.state === effectiveTableUfFilter);
  }, [visibleStations, effectiveTableUfFilter]);

  const summaryText = useMemo(() => {
    const networks: string[] = [];
    if (showBiomethaneCng) networks.push('GNV/Biometano');
    if (showElectricHpc) networks.push('Eletropostos HPC (>150 kW)');
    const netLabel =
      networks.length > 0 ? networks.join(' e ') : 'nenhuma rede selecionada';
    const coveredPctLabel =
      coverageStats.coverageTier !== 'continuous' && coverageStats.coveredPercent > 99
        ? formatNumber(coverageStats.coveredPercent, 1)
        : formatNumber(coverageStats.coveredPercent, 0);
    const coverageModeLabel = showUnifiedCoverage
      ? ' Área combinada de cobertura visível para todos os pontos filtrados.'
      : '';
    return `Mapa de cobertura para ${selectedCorridor.name} (${formatNumber(selectedCorridor.distance_km, 0)} km) considerando ${netLabel}, autonomia útil de ${formatNumber(autonomyKm, 0)} km (raio geodésico de ${formatNumber(effectiveRadiusKm, 0)} km; espaçamento máximo entre hubs de ${formatNumber(effectiveRadiusKm * 2, 0)} km). Cobertura estimada do eixo: ${coveredPctLabel}%, com maior trecho sem cobertura de ${formatNumber(coverageStats.maxUncoveredSpanKm, 0)} km.${coverageModeLabel}`;
  }, [
    selectedCorridor,
    showBiomethaneCng,
    showElectricHpc,
    autonomyKm,
    effectiveRadiusKm,
    coverageStats,
    showUnifiedCoverage,
  ]);

  const liveSummaryText = useDebouncedValue(summaryText, 600);

  return (
    <section
      aria-labelledby="infra-map-heading"
      className="bg-base-100 border-base-300/70 space-y-4 rounded-xl border p-4"
    >
      {activeSegment === 'bus' && (
        <div
          role="note"
          className="border-info/35 bg-info/10 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs"
        >
          <Info className="text-info mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="text-base-content/85 leading-relaxed">
            <strong>Escopo rodoviário de carga:</strong> o mapa de corredores e a tabela
            abaixo representam rotas de longa distância para caminhões pesados. No modo{' '}
            <strong>Ônibus Urbano</strong>, a operação retorna diariamente à garagem com
            abastecimento ou recarga dedicada na base (como no cenário{' '}
            <em>Garagem SC (TG6)</em> ou tarifa A4 Verde no{' '}
            <a href="#simulador" className="link link-primary font-semibold">
              Simulador TCO
            </a>
            ).
          </p>
        </div>
      )}

      <div className="border-base-300/60 flex flex-col justify-between gap-3 border-b pb-3 lg:flex-row lg:items-center">
        <h3
          id="infra-map-heading"
          className="text-base-content text-sm font-bold sm:text-base"
        >
          Mapa de Infraestrutura &amp; Cobertura por Autonomia
        </h3>

        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <label
              htmlFor="map-corridor-select"
              className="text-base-content/70 text-xs font-semibold whitespace-nowrap"
            >
              Eixo
            </label>
            <select
              id="map-corridor-select"
              value={selectedCorridor.id}
              onChange={(e) => handleSelectCorridor(e.target.value)}
              className="select select-xs select-bordered w-full max-w-65 min-w-0 text-xs font-medium"
            >
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div
            className="join self-start sm:self-auto"
            role="group"
            aria-label="Alternar entre mapa e tabela"
          >
            <button
              type="button"
              onClick={() => setViewMode('map')}
              aria-pressed={viewMode === 'map'}
              className={`join-item btn btn-xs gap-1.5 ${
                viewMode === 'map' ? 'btn-primary' : 'btn-ghost text-base-content/70'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mapa</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`join-item btn btn-xs gap-1.5 ${
                viewMode === 'table' ? 'btn-primary' : 'btn-ghost text-base-content/70'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tabela ({visibleStations.length})</span>
            </button>
          </div>
        </div>
      </div>

      <MapControlsBar
        showBiomethaneCng={showBiomethaneCng}
        onShowBiomethaneCngChange={setShowBiomethaneCng}
        showElectricHpc={showElectricHpc}
        onShowElectricHpcChange={setShowElectricHpc}
        onlyHighFlowTruckReady={onlyHighFlowTruckReady}
        onOnlyHighFlowTruckReadyChange={setOnlyHighFlowTruckReady}
        onlySelectedCorridorStations={onlySelectedCorridorStations}
        onOnlySelectedCorridorStationsChange={setOnlySelectedCorridorStations}
        autonomyKm={autonomyKm}
        onAutonomyKmChange={setAutonomyKm}
        radiusMode={radiusMode}
        onRadiusModeChange={setRadiusMode}
      />

      <CoverageDiagnosticsStrip
        coverageStats={coverageStats}
        corridorStationsCount={corridorStationsCount}
        effectiveRadiusKm={effectiveRadiusKm}
      />

      {showElectricHpc && (
        <div
          role="note"
          className="border-warning/40 bg-warning/10 text-base-content/90 flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs leading-relaxed"
        >
          <AlertTriangle
            className="text-warning mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <p>
            <strong>Ressalva para eletropostos HPC (proxies ilustrativos):</strong> não há
            carregadores públicos pesados MCS (≥400 kW) na base. Os 16 pontos HPC
            cadastrados vêm de mapeamento orientado a carros de passeio (fonte{' '}
            <code>I01</code>, máx. 350 kW) e aparecem apenas ao desmarcar{' '}
            <em>Apenas alta vazão / pesados</em>. O Centro-Oeste não possui pontos HPC
            cadastrados e a Região Norte ainda não está mapeada.
          </p>
        </div>
      )}

      {showBiomethaneCng && (
        <p className="text-base-content/75 px-0.5 text-xs leading-relaxed">
          Hubs GNV com selo <strong>Ilustrativa</strong> (fonte <code>I07</code>, cadastro
          ANP) representam entroncamentos de referência ainda sem confirmação de bico de
          alta vazão pela distribuidora estadual.
        </p>
      )}

      <div className="sr-only" aria-live="polite">
        {liveSummaryText}
      </div>

      <CorridorMapCanvas
        visible={viewMode === 'map'}
        corridors={corridors}
        selectedCorridor={selectedCorridor}
        corridorSegments={corridorSegments}
        visibleStations={visibleStations}
        showBiomethaneCng={showBiomethaneCng}
        showElectricHpc={showElectricHpc}
        unifiedCoverageLayers={unifiedCoverageLayers}
        showUnifiedCoverage={showUnifiedCoverage}
        onToggleUnifiedCoverage={() => setShowUnifiedCoverage((v) => !v)}
        hoveredStationRing={hoveredStationRing}
        onHoverStation={setHoveredStationId}
        effectiveRadiusKm={effectiveRadiusKm}
        viewport={viewport}
        viewportScope={viewportScope}
        viewportTick={viewportTick}
        onToggleViewportScope={handleToggleViewportScope}
        isDark={isDark}
        summaryText={summaryText}
      />

      <StationsTable
        visible={viewMode === 'table'}
        availableUfs={availableTableUfs}
        selectedUf={effectiveTableUfFilter}
        onSelectUf={setTableUfFilter}
        stations={tableStations}
      />
    </section>
  );
};

export const CorridorInfrastructureMap = withErrorBoundary(
  CorridorInfrastructureMapContent,
  'Mapa de Infraestrutura'
);
