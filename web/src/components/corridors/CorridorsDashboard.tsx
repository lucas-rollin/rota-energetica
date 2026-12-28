import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import { simulate } from '../../lib/calc';
import { useSharedSegment, useSharedSimulationParams } from '../../lib/calc/paramsStore';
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
  'Referência: GNV / Biometano 600 km úteis (650 km nominais, V07) · BEV 325 km úteis (350 km nominais, V08); pode divergir da cobertura personalizada no mapa.';

const PAYLOAD_METRICS_NOTE =
  'Perda líquida estimada após o acréscimo de +1 t no PBT/PBTC da Res. CONTRAN nº 1.015/2024 (0 kg no gás; -1.400 kg no elétrico).';

const CorridorsDashboardContent: React.FC<CorridorsDashboardProps> = ({
  corridorsData = CORRIDORS_DATA,
  stationSourceIds = STATION_SOURCE_IDS,
  parameters = DEFAULT_PARAMETERS,
}) => {
  const liveParameters = useSharedSimulationParams(parameters);
  const activeSegment = useSharedSegment('truck');
  // Freight corridor feasibility & payload metrics always refer to road-freight trucks.
  const corridorEvalParams = activeSegment === 'bus' ? parameters : liveParameters;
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
      diesel: getDieselLabel(corridorEvalParams.general.biodiesel_blend.value),
    };

    const sim = simulate(corridorEvalParams);
    const dieselGPerKm = sim.diesel.emissionsGPerKm;
    const toReductionPct = (gPerKm: number) =>
      dieselGPerKm > 0 ? Math.round((1 - gPerKm / dieselGPerKm) * 1000) / 10 : 0;

    return {
      labels,
      metrics: {
        biometano: {
          payloadPenaltyKg:
            corridorEvalParams.vehicles.biometano.payload_penalty_kg?.value ?? 0,
          emissionReductionPercent: toReductionPct(sim.biometano.emissionsGPerKm),
        },
        eletrico: {
          payloadPenaltyKg:
            corridorEvalParams.vehicles.eletrico.payload_penalty_kg?.value ?? -1400,
          emissionReductionPercent: toReductionPct(sim.eletrico.emissionsGPerKm),
        },
        diesel: {
          payloadPenaltyKg:
            corridorEvalParams.vehicles.diesel.payload_penalty_kg?.value ?? 0,
          emissionReductionPercent: 0,
        },
      },
    };
  }, [corridorEvalParams]);

  const corridorSources = useMemo<ChapterMethodologySource[]>(() => {
    const baseSources: ChapterMethodologySource[] = [
      { id: 'I12', context: 'Corredores Logísticos (PNL 2035 — Infra S.A.)' },
      {
        id: 'V10',
        context:
          'Lei da Balança e acréscimo de +1 t no PBT/PBTC (CONTRAN 882/2021 e 1.015/2024)',
      },
      { id: 'V01', context: 'Piso Mínimo de Frete Rodoviário (ANTT)' },
      {
        id: 'V07',
        context: 'Autonomia de referência GNV / Biometano GNC (Scania G 460)',
      },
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
                        <span
                          className="tooltip tooltip-bottom inline-flex items-center before:z-20 before:max-w-72 before:text-left before:leading-snug before:font-normal before:normal-case focus-within:z-20 hover:z-20"
                          data-tip={REFERENCE_METRICS_NOTE}
                        >
                          <button
                            type="button"
                            aria-label={REFERENCE_METRICS_NOTE}
                            className="text-base-content/75 hover:text-primary focus-visible:text-primary focus-visible:ring-primary/50 inline-flex cursor-help items-center rounded focus-visible:ring-2 focus-visible:outline-none"
                          >
                            <Info className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                      </span>
                    </th>
                    <th scope="col">Abastecimento</th>
                    <th scope="col" className="text-right">
                      <span className="inline-flex items-center justify-end gap-1">
                        <span>Carga Útil</span>
                        <span
                          className="tooltip tooltip-bottom tooltip-end inline-flex items-center before:z-20 before:max-w-72 before:text-left before:leading-snug before:font-normal before:normal-case focus-within:z-20 hover:z-20"
                          data-tip={PAYLOAD_METRICS_NOTE}
                        >
                          <button
                            type="button"
                            aria-label={PAYLOAD_METRICS_NOTE}
                            className="text-base-content/75 hover:text-primary focus-visible:text-primary focus-visible:ring-primary/50 inline-flex cursor-help items-center rounded focus-visible:ring-2 focus-visible:outline-none"
                          >
                            <Info className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                      </span>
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
                                : emissionReductionPercent < 0
                                  ? `+${formatNumber(Math.abs(emissionReductionPercent), 1)}%`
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
          </div>
        </div>
      </div>

      <ChapterMethodology
        title="Metodologia de corredores, cobertura e fontes"
        sources={corridorSources}
      >
        <p>
          <strong>Cobertura e desertos operacionais:</strong> conta apenas estações
          operacionais a até {DEFAULT_CORRIDOR_DETOUR_KM} km do traçado.{' '}
          <em>Margem segura</em> usa raio igual a um quarto da autonomia para acomodar
          reserva e sinuosidade; <em>Salto limite</em> usa metade da autonomia sem folga.
          Abaixo de {OPERATIONAL_DESERT_MAX_COVERED_PERCENT}% de cobertura o eixo é
          classificado como deserto operacional.
        </p>
        <p>
          <strong>Hubs e abrangência:</strong> os pontos consolidam entroncamentos de
          redes públicas e distribuidoras, sem listar todos os postos individuais. Hubs
          GNV vindos só do cadastro ANP recebem selo <em>Ilustrativa</em> por não
          diferenciarem bicos pesados. Mais de 80% dos pontos ficam no Sul e Sudeste, sem
          HPC no Centro-Oeste nem eixos mapeados no Norte.
        </p>
        <p>
          <strong>Carregadores HPC e rede elétrica:</strong> os pontos elétricos são
          referências ilustrativas derivadas de redes para carros de passeio até 350 kW,
          sem carregadores pesados MCS a partir de 400 kW. Com o filtro de pesados ativo,
          o mapa reflete essa ausência; desmarque-o para inspecionar os proxies HPC.
          Reforços de rede em média e alta tensão levam em geral de 6 a 24 meses.
        </p>
        <p>
          <strong>Tabela comparativa e carga útil:</strong> usa autonomias operacionais
          com reserva (~7–8% abaixo do catálogo: 600 km úteis / 650 km nominais no GNV /
          Biometano GNC e 325 km úteis / 350 km nominais no elétrico), mais reduções de
          CO₂ sincronizadas ao simulador. A carga útil já considera o acréscimo legal de
          +1 t no PBT/PBTC da Res. CONTRAN 1.015/2024, resultando em 0 kg de perda líquida
          no gás e -1.400 kg no elétrico.
        </p>
      </ChapterMethodology>
    </div>
  );
};

export const CorridorsDashboard = withErrorBoundary(
  CorridorsDashboardContent,
  'Viabilidade de Corredores'
);
