import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { simulate } from '../../lib/calc';
import { useSharedSimulationParams } from '../../lib/calc/paramsStore';
import { CORRIDORS_DATA, STATION_SOURCE_IDS } from '../../lib/data/corridors';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { getSource } from '../../lib/data/sources';
import { FUEL_THEME, getDieselLabel } from '../../lib/theme/fuels';
import type { SimulationParameters } from '../../lib/types';
import type { CorridorsCatalog } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';
import {
  DEFAULT_CORRIDOR_DETOUR_KM,
  OPERATIONAL_DESERT_MAX_COVERED_PERCENT,
} from '../../lib/utils/geo';
import {
  ChapterMethodology,
  type ChapterMethodologySource,
} from '../common/ChapterMethodology';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { useSharedCorridorSelection } from './corridorSelection';

interface CorridorsDashboardProps {
  corridorsData?: CorridorsCatalog;
  stationSourceIds?: string[];
  parameters?: SimulationParameters;
}

const POWERTRAIN_ORDER = ['diesel', 'biometano', 'eletrico'] as const;

const REFERENCE_METRICS_NOTE =
  'Referência: Bio-GNC 600 km úteis (650 km nominais, V07) · BEV 350 km (V08); pode divergir da cobertura personalizada no mapa.';

const CorridorsDashboardContent: React.FC<CorridorsDashboardProps> = ({
  corridorsData = CORRIDORS_DATA,
  stationSourceIds = STATION_SOURCE_IDS,
  parameters = DEFAULT_PARAMETERS,
}) => {
  const liveParameters = useSharedSimulationParams(parameters);
  const [showRefMetricsNote, setShowRefMetricsNote] = useState(false);
  const defaultCorridorId = corridorsData.corridors[0]?.id ?? 'rondonopolis-santos';
  const [selectedCorridorId] = useSharedCorridorSelection(defaultCorridorId);

  const selectedCorridor = useMemo(() => {
    return (
      corridorsData.corridors.find((c) => c.id === selectedCorridorId) ??
      corridorsData.corridors[0]
    );
  }, [corridorsData, selectedCorridorId]);

  const syncedEvaluationDefaults = useMemo(() => {
    const labels: Record<(typeof POWERTRAIN_ORDER)[number], string> = {
      biometano: 'Biometano',
      eletrico: 'Elétrico (BEV)',
      diesel: getDieselLabel(liveParameters.general.biodiesel_blend.value),
    };

    const sim = simulate(liveParameters);
    const dieselGPerKm = sim.diesel.emissionsGPerKm;
    const toReductionPct = (gPerKm: number) =>
      dieselGPerKm > 0 ? Math.round((1 - gPerKm / dieselGPerKm) * 1000) / 10 : 0;

    return {
      labels,
      metrics: {
        biometano: {
          payloadPenaltyKg:
            liveParameters.vehicles.biometano.payload_penalty_kg?.value ?? -350,
          emissionReductionPercent: toReductionPct(sim.biometano.emissionsGPerKm),
        },
        eletrico: {
          payloadPenaltyKg:
            liveParameters.vehicles.eletrico.payload_penalty_kg?.value ?? -2400,
          emissionReductionPercent: toReductionPct(sim.eletrico.emissionsGPerKm),
        },
        diesel: {
          payloadPenaltyKg: liveParameters.vehicles.diesel.payload_penalty_kg?.value ?? 0,
          emissionReductionPercent: 0,
        },
      },
    };
  }, [liveParameters]);

  const corridorSources = useMemo<ChapterMethodologySource[]>(() => {
    const baseSources: ChapterMethodologySource[] = [
      { id: 'I12', context: 'Corredores Logísticos (PNL 2035 — Infra S.A.)' },
      {
        id: 'V10',
        context:
          'Lei da Balança e acréscimo de +1 t no PBT/PBTC (CONTRAN 882/2021 e 1.015/2024)',
      },
      { id: 'V01', context: 'Piso Mínimo de Frete Rodoviário (ANTT)' },
      { id: 'V07', context: 'Autonomia de referência Bio-GNC (Scania G 460)' },
      { id: 'V08', context: 'Autonomia de referência BEV (Sany SE 588)' },
      {
        id: 'I02',
        context: 'Infraestrutura para pesados elétricos e reforço de rede (Mirow & Co)',
      },
      { id: 'I14', context: 'Malha Territorial UF (IBGE)' },
    ];
    const dynamicStationSources: ChapterMethodologySource[] = stationSourceIds.map(
      (id) => ({
        id,
        context: getSource(id)?.name ?? 'Rede de abastecimento e recarga',
      })
    );
    return [...baseSources, ...dynamicStationSources];
  }, [stationSourceIds]);

  return (
    <div className="mt-4 space-y-4">
      <div className="bg-base-100 border-base-300/70 rounded-xl border p-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Column 1: Corridor Physical Profile */}
          <div className="bg-base-200/45 border-base-300/70 min-w-0 space-y-2.5 rounded-lg border p-3.5 lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="bg-base-300/70 text-base-content mb-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium">
                  <span>{selectedCorridor.origin}</span>
                  <span className="font-mono opacity-70">→</span>
                  <span>{selectedCorridor.destination}</span>
                </span>
                <h3 className="text-base-content text-sm font-bold">
                  {selectedCorridor.name}
                </h3>
              </div>
              <div className="text-right">
                <span className="text-primary block font-mono text-sm font-black">
                  {formatNumber(selectedCorridor.distance_km, 0)} km
                </span>
                <span className="text-base-content/75 block text-xs">
                  {selectedCorridor.typical_pbtc}
                </span>
              </div>
            </div>

            <p className="text-base-content/75 text-xs">
              <strong>Carga:</strong> {selectedCorridor.cargo_profile}
            </p>

            <div className="border-base-300/60 space-y-1.5 border-t pt-2 text-xs">
              <div className="text-base-content/75 text-xs font-bold tracking-wider uppercase">
                Rede na Rota
              </div>
              <div>
                <span className="text-base-content/75 text-xs">Diesel: </span>
                <span className="text-base-content font-medium">
                  {selectedCorridor.refueling_points.diesel}
                </span>
              </div>
              <div>
                <span className="text-base-content/75 text-xs">Gás / Biometano: </span>
                <span className={`font-medium ${FUEL_THEME.biometano.textClass}`}>
                  {selectedCorridor.refueling_points.biomethane_cng}
                </span>
              </div>
              <div>
                <span className="text-base-content/75 text-xs">HPC (&gt;150 kW): </span>
                <span className={`font-medium ${FUEL_THEME.eletrico.textClass}`}>
                  {selectedCorridor.refueling_points.electric_hpc}
                </span>
              </div>
            </div>
          </div>

          {/* Column 2: Reference Operational Comparison by Powertrain */}
          <div className="border-base-300/70 min-w-0 overflow-hidden rounded-lg border lg:col-span-7">
            <div className="overflow-x-auto">
              <table className="table-xs sm:table-sm table w-full">
                <caption className="sr-only">
                  Comparação operacional de referência por tecnologia no corredor
                  selecionado
                </caption>
                <thead>
                  <tr className="bg-base-200/50 border-base-300/70 text-base-content/75 border-b text-xs font-semibold uppercase">
                    <th scope="col">Tecnologia</th>
                    <th scope="col">
                      <span className="inline-flex items-center gap-1">
                        <span>Viabilidade (Ref.)</span>
                        <button
                          type="button"
                          onClick={() => setShowRefMetricsNote((prev) => !prev)}
                          aria-expanded={showRefMetricsNote}
                          aria-controls="corridor-ref-metrics-note"
                          aria-label="Explicação dos parâmetros de referência"
                          className="text-base-content/75 hover:text-primary focus-visible:text-primary focus-visible:ring-primary/50 inline-flex cursor-pointer items-center rounded focus-visible:ring-2 focus-visible:outline-none"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </span>
                    </th>
                    <th scope="col">Abastecimento</th>
                    <th scope="col" className="text-right">
                      Carga Útil
                    </th>
                    <th scope="col" className="text-right">
                      CO₂ vs. Diesel
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-base-300/50 divide-y text-xs">
                  {POWERTRAIN_ORDER.map((powertrainId) => {
                    const evalData =
                      selectedCorridor.powertrain_evaluations[powertrainId];
                    if (!evalData) return null;
                    const theme = FUEL_THEME[powertrainId];
                    const synced = syncedEvaluationDefaults.metrics?.[powertrainId];
                    const payloadPenaltyKg =
                      synced?.payloadPenaltyKg ?? evalData.payload_penalty_kg;
                    const emissionReductionPercent =
                      synced?.emissionReductionPercent ??
                      evalData.emission_reduction_percent;

                    return (
                      <tr key={powertrainId} className="hover:bg-base-200/35">
                        <td className="font-semibold whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${theme.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="text-base-content">
                              {syncedEvaluationDefaults.labels[powertrainId]}
                            </span>
                          </span>
                        </td>
                        <td className="text-base-content/85 font-medium">
                          {evalData.feasibility_label}
                        </td>
                        <td>
                          <span className="text-base-content font-mono font-semibold">
                            ~{evalData.refuel_time_minutes} min
                          </span>
                          <span className="text-base-content/75 block text-xs">
                            {evalData.stops_description}
                          </span>
                        </td>
                        <td className="text-right font-mono whitespace-nowrap">
                          <span
                            className={
                              payloadPenaltyKg < 0
                                ? 'text-warning font-semibold'
                                : 'text-base-content/80'
                            }
                          >
                            {payloadPenaltyKg > 0 ? '+' : ''}
                            {formatNumber(payloadPenaltyKg, 0)} kg
                          </span>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex flex-col items-end gap-1">
                            <span className={`font-mono font-bold ${theme.textClass}`}>
                              {emissionReductionPercent > 0
                                ? `-${formatNumber(emissionReductionPercent, 1)}%`
                                : '0%'}
                            </span>
                            <div className="bg-base-300/80 h-1.5 w-16 overflow-hidden rounded-full">
                              <div
                                className={`h-full ${theme.barClass}`}
                                style={{
                                  width: `${Math.max(0, Math.min(100, emissionReductionPercent))}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {showRefMetricsNote && (
              <p
                id="corridor-ref-metrics-note"
                className="border-base-300/60 bg-base-200/35 text-base-content/80 border-t px-3 py-2 text-xs leading-relaxed"
              >
                {REFERENCE_METRICS_NOTE}
              </p>
            )}
          </div>
        </div>
      </div>

      <ChapterMethodology
        title="Metodologia de corredores, cobertura e fontes"
        sources={corridorSources}
      >
        <p>
          <strong>Cobertura espacial e desertos operacionais:</strong> considera apenas
          pontos operacionais dentro de um buffer lateral máximo de{' '}
          {DEFAULT_CORRIDOR_DETOUR_KM} km perpendicular ao traçado da rota. Como dois
          anéis contíguos se tocam a uma distância geodésica de <code>2×R</code>, o modo{' '}
          <em>Margem segura</em> usa <code>R = Autonomia / 4</code> (espaçamento máximo de{' '}
          <code>Autonomia / 2</code> em linha reta, acomodando reserva operacional e
          sinuosidade rodoviária de ~20–30%) e o modo <em>Salto limite</em> usa{' '}
          <code>R = Autonomia / 2</code> (limite contínuo sem folga entre hubs ou ida e
          volta de um único ponto). A classificação depende do percentual coberto e da
          posição dos trechos sem alcance: 100% indica cobertura contínua; entre{' '}
          {OPERATIONAL_DESERT_MAX_COVERED_PERCENT}% e &lt;100%, distingue lacuna nas
          extremidades (apenas pontas descobertas) de descontinuidade no traçado
          (interrupção intermediária); abaixo de {OPERATIONAL_DESERT_MAX_COVERED_PERCENT}%
          classifica o eixo como deserto operacional.
        </p>
        <p>
          <strong>Hubs agregados e escopo regional:</strong> os marcadores operacionais do
          mapa consolidam entroncamentos rodoviários a partir de redes públicas e
          distribuidoras; não representam inventário exaustivo de postos individuais nem
          endereços privados (ver <code>LICENSE-DATA.md</code> §4), e pontos não
          operacionais não contam na cobertura. Hubs GNV baseados apenas no cadastro ANP (
          <code>I07</code>) recebem selo <em>Ilustrativa</em> para prontidão de alta vazão
          pesada, pois o cadastro oficial não discrimina bicos para caminhões (diferente
          dos levantamentos de distribuidoras como <code>I09</code>, <code>I15</code>,{' '}
          <code>I16</code> e <code>I17</code>). Cerca de 80% dos hubs mapeados ficam no
          Sudeste e Sul; não há carregadores HPC cadastrados no Centro-Oeste e a Região
          Norte ainda não conta com eixos ou estações mapeadas nesta versão.
        </p>
        <p>
          <strong>Proxies HPC e gargalos de rede elétrica:</strong> todos os pontos{' '}
          <code>electric_hpc</code> são referências ilustrativas derivadas de mapeamento
          predominantemente de automóveis de passeio (<code>I01</code>, máx. 350 kW, nomes
          genéricos de rede e nenhum carregador pesado MCS ≥400 kW). Além da baixa
          penetração atual de pesados elétricos, reforços de rede em média e alta tensão
          para recarga dedicada levam tipicamente de 6 a 24 meses (<code>I02</code>).
        </p>
        <p>
          <strong>Viabilidade de referência e carga útil:</strong> a tabela comparativa
          usa autonomias padrão (Bio-GNC 650 km nominais de catálogo V07 / 600 km
          operacionais com reserva no mapa · BEV 350 km V08), penalidades ilustrativas de
          carga útil sob a Lei da Balança (CONTRAN 882/2021 alterada pela Res. 1.015/2024,
          V10/V13 — referência de tara bruta, sem descontar o acréscimo de +1 t no
          PBT/PBTC; mesmo veículo e tara para GNV e biometano) e reduções de CO₂eq
          sincronizadas às premissas do simulador TCO, podendo divergir da cobertura
          personalizada exibida no mapa.
        </p>
      </ChapterMethodology>
    </div>
  );
};

export const CorridorsDashboard = withErrorBoundary(
  CorridorsDashboardContent,
  'Viabilidade de Corredores'
);
