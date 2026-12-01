import React, { useMemo, useState } from 'react';
import { calculateFleetEsg } from '../../lib/calc/esg';
import { simulate } from '../../lib/calc/simulator';
import { useSharedSimulationParams } from '../../lib/calc/paramsStore';
import type { LocalPollutantsCatalog } from '../../lib/types/catalogs';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatCurrency, formatNumber } from '../../lib/utils/format';
import { SourceRef } from '../common/SourceRef';
import { TransparencyDisclaimer } from '../common/TransparencyDisclaimer';

interface EsgDashboardProps {
  parameters: SimulationParameters;
  pollutantsData: LocalPollutantsCatalog;
  showDisclaimer?: boolean;
}

export const EsgDashboard: React.FC<EsgDashboardProps> = ({
  parameters,
  pollutantsData,
  showDisclaimer = true,
}) => {
  const liveParameters = useSharedSimulationParams(parameters);
  const [fleetSize, setFleetSize] = useState<number>(45);
  const [monthlyMileage, setMonthlyMileage] = useState<number>(10000);
  const [targetFuel, setTargetFuel] = useState<'biometano' | 'eletrico' | 'gnv'>(
    'biometano'
  );
  const [wtwUnit, setWtwUnit] = useState<'km' | 'mj'>('km');

  const cbioPrice = liveParameters.general.cbio_price?.value ?? 102;
  const cbioSourceId = liveParameters.general.cbio_price?.source_id ?? 'P11';
  const biodieselBlendPct = Math.round(
    liveParameters.general.biodiesel_blend.value * 100
  );
  const dieselBlendLabel = `Diesel B${biodieselBlendPct}`;

  const esg = useMemo(
    () =>
      calculateFleetEsg({
        parameters: liveParameters,
        targetFuel,
        fleetSize,
        monthlyMileage,
      }),
    [liveParameters, targetFuel, fleetSize, monthlyMileage]
  );

  const {
    annualDistanceKm,
    annualAltTon,
    tonsAvoided,
    reductionPercent,
    dieselLitersAvoided,
    scope1Ton,
    scope2Ton,
    scope3Ton,
    reductionScope1Percent,
  } = esg;

  // Under RenovaBio, CBIOs are issued to biofuel producers (not fleet operators),
  // and BEVs / fossil GNV do not generate CBIOs.
  const isCbioEligible = targetFuel === 'biometano';
  const cbioEquivalentValue = isCbioEligible ? tonsAvoided * cbioPrice : 0;

  // Well-to-Wheel emissions per km (gCO₂eq/km) and per MJ (gCO₂eq/MJ) from the core simulation engine
  const simResults = useMemo(() => simulate(liveParameters), [liveParameters]);
  const dieselGPerKm = simResults.diesel.emissionsGPerKm;
  const dieselEffectiveCi = simResults.diesel.effectiveCarbonIntensity;
  const biometanoCi = simResults.biometano.effectiveCarbonIntensity;
  const eletricoCi = simResults.eletrico.effectiveCarbonIntensity;
  const gnvCi = simResults.gnv.effectiveCarbonIntensity;

  const formatDeltaVsBase = (val: number, base: number) => {
    const pct = base > 0 ? ((val - base) / base) * 100 : 0;
    return `${pct > 0 ? '+' : ''}${formatNumber(pct, 1)}%`;
  };

  const wtwRows: {
    id: AlternativeId;
    label: string;
    sourceId: string;
    sourceContext: string;
    emissionsGPerKm: number;
    carbonIntensityGPerMj: number;
    energyMjPerKm: number;
    minWidthPct: number;
    isBase?: boolean;
  }[] = [
    {
      id: 'diesel',
      label: `${dieselBlendLabel} (Base)`,
      sourceId: liveParameters.general.diesel_fossil_carbon_intensity.source_id,
      sourceContext: `Intensidade de carbono WtW — ${dieselBlendLabel} (RenovaCalc / MOVER)`,
      emissionsGPerKm: simResults.diesel.emissionsGPerKm,
      carbonIntensityGPerMj: dieselEffectiveCi,
      energyMjPerKm: simResults.diesel.energyMjPerKm,
      minWidthPct: 0,
      isBase: true,
    },
    {
      id: 'biometano',
      label: 'Biometano (CNPE 4/2026)',
      sourceId: liveParameters.vehicles.biometano.carbon_intensity.source_id,
      sourceContext: 'Mandato CNPE 4/2026 — Biometano',
      emissionsGPerKm: simResults.biometano.emissionsGPerKm,
      carbonIntensityGPerMj: biometanoCi,
      energyMjPerKm: simResults.biometano.energyMjPerKm,
      minWidthPct: 12,
    },
    {
      id: 'eletrico',
      label: 'Elétrico (SIN — MOVER/EPE)',
      sourceId: liveParameters.vehicles.eletrico.carbon_intensity.source_id,
      sourceContext: 'Intensidade WtW do SIN (Programa MOVER / EPE, inclui perdas T&D)',
      emissionsGPerKm: simResults.eletrico.emissionsGPerKm,
      carbonIntensityGPerMj: eletricoCi,
      energyMjPerKm: simResults.eletrico.energyMjPerKm,
      minWidthPct: 10,
    },
    {
      id: 'gnv',
      label: 'GNV (Gás Natural Fóssil)',
      sourceId: liveParameters.vehicles.gnv.carbon_intensity.source_id,
      sourceContext: 'Mandato CNPE 4/2026 — GNV',
      emissionsGPerKm: simResults.gnv.emissionsGPerKm,
      carbonIntensityGPerMj: gnvCi,
      energyMjPerKm: simResults.gnv.energyMjPerKm,
      minWidthPct: 0,
    },
  ];

  const maxWtwValue = Math.max(
    ...wtwRows.map((r) =>
      wtwUnit === 'km' ? r.emissionsGPerKm : r.carbonIntensityGPerMj
    ),
    1
  );
  const baseWtwValue = wtwUnit === 'km' ? dieselGPerKm : dieselEffectiveCi;
  const bevEfficiencyMultiple =
    simResults.eletrico.energyMjPerKm > 0
      ? simResults.diesel.energyMjPerKm / simResults.eletrico.energyMjPerKm
      : 0;
  const gnvEnergyPenaltyPct =
    simResults.diesel.energyMjPerKm > 0
      ? (simResults.gnv.energyMjPerKm / simResults.diesel.energyMjPerKm - 1) * 100
      : 0;

  const formatSignedReduction = (pct: number) => {
    const rounded = Math.round(pct);
    if (rounded > 0) return `-${rounded}%`;
    if (rounded < 0) return `+${Math.abs(rounded)}%`;
    return '0%';
  };

  return (
    <div className="space-y-5">
      {/* Header Stat Overview */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/70 text-xs font-semibold">
            Variação GEE (WtW)
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-black ${
              reductionPercent >= 0 ? 'text-success' : 'text-warning'
            }`}
          >
            {reductionPercent >= 0
              ? `-${formatNumber(reductionPercent, 1)}%`
              : `+${formatNumber(Math.abs(reductionPercent), 1)}%`}
          </div>
          <div className="text-base-content/65 mt-0.5 text-[11px]">
            vs. {dieselBlendLabel}
          </div>
        </div>

        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/70 text-xs font-semibold">CO₂e Evitado</div>
          <div className="text-base-content mt-1 font-mono text-2xl font-black">
            {formatNumber(tonsAvoided, 0)}{' '}
            <span className="text-base-content/65 text-xs font-normal">t/ano</span>
          </div>
          <div className="text-base-content/65 mt-0.5 text-[11px]">Líquido WtW</div>
        </div>

        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/70 text-xs font-semibold">
            Emissão da Frota
          </div>
          <div className="text-base-content mt-1 font-mono text-2xl font-black">
            {formatNumber(annualAltTon, 0)}{' '}
            <span className="text-base-content/65 text-xs font-normal">tCO₂e/ano</span>
          </div>
          <div className="text-base-content/65 mt-0.5 text-[11px]">
            {formatNumber(esg.altEmissionsGPerKm, 0)} gCO₂eq/km por veículo
          </div>
        </div>

        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-base-content/70 text-xs font-semibold">
              RenovaBio (CBIOs)
            </span>
            <SourceRef id={cbioSourceId} context="Referência CBIO (RenovaBio)" />
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-black ${
              isCbioEligible && tonsAvoided > 0 ? 'text-success' : 'text-base-content/55'
            }`}
          >
            {isCbioEligible ? (
              <>
                {formatNumber(tonsAvoided, 0)}{' '}
                <span className="text-base-content/65 text-xs font-normal">
                  CBIOs/ano
                </span>
              </>
            ) : (
              'Não elegível'
            )}
          </div>
          <div className="text-base-content/65 mt-0.5 text-[11px]">
            {isCbioEligible
              ? `Biometano renovável (~${formatCurrency(cbioEquivalentValue, 0)}/ano a ${formatCurrency(cbioPrice, 0)}/CBIO); pertence ao produtor`
              : 'Apenas biocombustíveis certificados (RenovaBio)'}
          </div>
        </div>
      </div>

      {/* Interactive Fleet Decarbonization Tuner */}
      <div className="bg-base-100 border-base-300/70 rounded-xl border p-4">
        <div className="border-base-300/60 mb-4 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <span className="text-base-content text-sm font-bold">
            Simulação de Frota Convertida
          </span>

          <div className="join">
            {(
              [
                { id: 'biometano', label: 'Biometano' },
                { id: 'eletrico', label: 'Elétrico (BEV)' },
                { id: 'gnv', label: 'GNV' },
              ] as const
            ).map((opt) => {
              const isActive = targetFuel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTargetFuel(opt.id)}
                  className={`join-item btn btn-xs gap-1.5 ${
                    isActive
                      ? FUEL_THEME[opt.id].activeButtonClass
                      : 'btn-outline border-base-300'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isActive ? 'bg-white' : FUEL_THEME[opt.id].dotClass
                    }`}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-2">
          <div className="space-y-3.5">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-base-content font-semibold">Frota convertida</span>
                <span className="text-primary font-mono font-bold">
                  {fleetSize} caminhões
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="250"
                step="1"
                value={fleetSize}
                onChange={(e) => setFleetSize(parseInt(e.target.value, 10))}
                className="range range-xs range-primary w-full"
                aria-label="Tamanho da frota convertida"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-base-content font-semibold">
                  Rodagem média mensal
                </span>
                <span className="text-base-content font-mono font-bold">
                  {formatNumber(monthlyMileage, 0)} km/mês
                </span>
              </div>
              <input
                type="range"
                min="4000"
                max="18000"
                step="500"
                value={monthlyMileage}
                onChange={(e) => setMonthlyMileage(parseInt(e.target.value, 10))}
                className="range range-xs range-primary w-full"
                aria-label="Quilometragem média mensal"
              />
            </div>
          </div>

          <div className="bg-base-200/50 border-base-300/70 grid grid-cols-2 gap-3 rounded-lg border p-3.5 text-xs">
            <div>
              <span className="text-base-content/65 block text-[11px]">
                Diesel substituído
              </span>
              <span className="text-base-content font-mono font-bold">
                {formatNumber(dieselLitersAvoided, 0)} L/ano
              </span>
            </div>
            <div>
              <span className="text-base-content/65 block text-[11px]">
                Emissões evitadas (WtW)
              </span>
              <span
                className={`font-mono font-bold ${
                  tonsAvoided >= 0 ? 'text-success' : 'text-warning'
                }`}
              >
                {formatNumber(tonsAvoided, 0)} tCO₂e/ano
              </span>
            </div>
            <div>
              <span className="text-base-content/65 block text-[11px]">
                Distância total
              </span>
              <span className="text-base-content font-mono font-bold">
                {formatNumber((annualDistanceKm * fleetSize) / 1000000, 2)}M km/ano
              </span>
            </div>
            <div>
              <span className="text-base-content/65 block text-[11px]">
                Escopo 1 (direto)
              </span>
              <span
                className={`font-mono font-bold ${
                  reductionScope1Percent >= 0 ? 'text-success' : 'text-warning'
                }`}
              >
                {formatSignedReduction(reductionScope1Percent)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Lifecycle Waterfall & GHG Protocol Scopes */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="bg-base-100 border-base-300/70 flex flex-col justify-between rounded-xl border p-4">
          <div>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base-content text-sm font-bold">
                {wtwUnit === 'km'
                  ? 'Emissões WtW por Quilômetro (gCO₂eq/km)'
                  : 'Intensidade WtW por Energia (gCO₂eq/MJ)'}
              </h3>

              <div
                className="join"
                role="group"
                aria-label="Unidade de comparação de emissões WtW"
              >
                <button
                  type="button"
                  onClick={() => setWtwUnit('km')}
                  aria-pressed={wtwUnit === 'km'}
                  className={`join-item btn btn-xs ${
                    wtwUnit === 'km' ? 'btn-primary' : 'btn-outline border-base-300'
                  }`}
                >
                  Por km (veículo)
                </button>
                <button
                  type="button"
                  onClick={() => setWtwUnit('mj')}
                  aria-pressed={wtwUnit === 'mj'}
                  className={`join-item btn btn-xs ${
                    wtwUnit === 'mj' ? 'btn-primary' : 'btn-outline border-base-300'
                  }`}
                >
                  Por MJ (energético)
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              {wtwRows.map((row) => {
                const theme = FUEL_THEME[row.id];
                const metricValue =
                  wtwUnit === 'km' ? row.emissionsGPerKm : row.carbonIntensityGPerMj;
                const decimals = wtwUnit === 'km' ? 0 : 1;
                const shortUnit = wtwUnit === 'km' ? 'g/km' : 'g/MJ';
                const fullUnit = wtwUnit === 'km' ? 'gCO₂eq/km' : 'gCO₂eq/MJ';
                const rawWidth = Math.round((metricValue / maxWtwValue) * 100);
                const widthPct = Math.max(row.minWidthPct, rawWidth);
                const showUnitInside = widthPct >= 35;

                return (
                  <div key={row.id}>
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex flex-wrap items-center gap-1.5 font-semibold ${theme.textClass}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${theme.dotClass}`}
                          aria-hidden="true"
                        />
                        <span>{row.label}</span>
                        <SourceRef id={row.sourceId} context={row.sourceContext} />
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          row.isBase ? 'text-base-content' : theme.textClass
                        }`}
                      >
                        {formatNumber(metricValue, decimals)} {shortUnit}
                        {!row.isBase &&
                          ` (${formatDeltaVsBase(metricValue, baseWtwValue)})`}
                      </span>
                    </div>
                    <div className="bg-base-200 flex h-5 w-full overflow-hidden rounded-full">
                      <div
                        className={`${theme.barClass} ${theme.barTextClass} flex h-full items-center justify-center px-2 text-[11px] font-semibold`}
                        style={{ width: `${widthPct}%` }}
                      >
                        {formatNumber(metricValue, decimals)}
                        {showUnitInside ? ` ${fullUnit}` : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-base-300/60 text-base-content/70 mt-3 border-t pt-2.5 text-[11px] leading-relaxed">
            {wtwUnit === 'km' ? (
              <p>
                Demanda × CI (MJ/km × gCO₂eq/MJ): Diesel{' '}
                {formatNumber(simResults.diesel.energyMjPerKm, 1)}×
                {formatNumber(dieselEffectiveCi, 1)} · Biometano{' '}
                {formatNumber(simResults.biometano.energyMjPerKm, 1)}×
                {formatNumber(biometanoCi, 1)} · Elétrico{' '}
                {formatNumber(simResults.eletrico.energyMjPerKm, 1)}×
                {formatNumber(eletricoCi, 1)} · GNV{' '}
                {formatNumber(simResults.gnv.energyMjPerKm, 1)}×{formatNumber(gnvCi, 1)}.
                Combina fatores regulatórios WtW com consumo ilustrativo do veículo (V02)
                e PCI (E08).
              </p>
            ) : (
              <p>
                Compara apenas a intensidade do energético (base WtW harmonizada), sem a
                eficiência do trem de força: elétricos consomem ~
                {formatNumber(bevEfficiencyMultiple, 1)}× menos MJ/km que diesel (
                {formatNumber(simResults.eletrico.energyMjPerKm, 1)} vs.{' '}
                {formatNumber(simResults.diesel.energyMjPerKm, 1)} MJ/km), enquanto
                motores ciclo Otto a gás consomem {gnvEnergyPenaltyPct >= 0 ? '+' : ''}
                {formatNumber(gnvEnergyPenaltyPct, 0)}% mais MJ/km (
                {formatNumber(simResults.gnv.energyMjPerKm, 1)} MJ/km).
              </p>
            )}
          </div>
        </div>

        {/* GHG Protocol Scope Attribution */}
        <div className="bg-base-100 border-base-300/70 flex flex-col justify-between rounded-xl border p-4">
          <div>
            <h3 className="text-base-content mb-3.5 text-sm font-bold">
              Inventário por Escopo (GHG Protocol Brasil)
            </h3>

            <div className="space-y-2.5">
              <div className="bg-base-200/50 border-base-300/70 rounded-lg border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-base-content font-semibold">
                    Escopo 1 · Combustão Direta
                  </span>
                  <span className="text-base-content font-mono font-bold">
                    {formatNumber(scope1Ton, 0)} tCO₂e/ano
                  </span>
                </div>
                <p className="text-base-content/65 mt-0.5 text-[11px]">
                  {targetFuel === 'gnv'
                    ? 'Para o GNV, o fator regulatório CNPE consolida WtW total (combustão direta + cadeia upstream WtT), reportado integralmente aqui para comparação direta com o diesel.'
                    : 'Emissões fósseis diretas no escapamento (biometano e BEV zeram esta parcela).'}
                </p>
              </div>

              <div className="bg-base-200/50 border-base-300/70 rounded-lg border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-base-content font-semibold">
                    Escopo 2 · Eletricidade (SIN)
                  </span>
                  <span className="text-base-content font-mono font-bold">
                    {formatNumber(scope2Ton, 0)} tCO₂e/ano
                  </span>
                </div>
                <p className="text-base-content/65 mt-0.5 text-[11px]">
                  Consumo elétrico de recarga (BEV) em base WtW harmonizada (Programa
                  MOVER / EPE, inclui perdas T&amp;D); para Escopo 2 corporativo de
                  geração direta, o MCTI/SIRENE registra 46,1 kg CO₂/MWh (2025).
                </p>
              </div>

              <div className="bg-base-200/50 border-base-300/70 rounded-lg border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-base-content font-semibold">
                    Escopo 3 · Cadeia Upstream (WtT)
                  </span>
                  <span className="text-base-content font-mono font-bold">
                    {formatNumber(scope3Ton, 0)} tCO₂e/ano
                  </span>
                </div>
                <p className="text-base-content/65 mt-0.5 text-[11px]">
                  Processamento, compressão e entrega do biocombustível (biometano).
                </p>
              </div>
            </div>
          </div>

          <div className="border-base-300/60 text-base-content/70 mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]">
            <span>GHG Protocol Brasil &amp; ISO 14040/44</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="badge badge-xs badge-outline">SIN WtW (MOVER/EPE)</span>
              <SourceRef id="E09" context="Base WtW SIN — Programa MOVER / EPE (2024)" />
              <SourceRef id="E02" context="Escopo 2 geração direta — MCTI/SIRENE" />
            </span>
          </div>
        </div>
      </div>

      {/* Local Air Quality Pollutants (CONAMA P8 / Euro VI) */}
      <div className="bg-base-100 border-base-300/70 rounded-xl border p-4">
        <div className="border-base-300/60 mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
          <h3 className="text-base-content text-sm font-bold">
            Poluentes Locais (PROCONVE P8 / Euro VI)
          </h3>
          <span className="text-base-content/70 inline-flex items-center gap-1.5 text-[11px]">
            <span>Limites CONAMA 490/2018</span>
            <SourceRef
              id={pollutantsData.source_id}
              context="Limites legais PROCONVE P8 / Euro VI (CONAMA 490/2018)"
            />
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="table-xs sm:table-sm table w-full">
            <thead>
              <tr className="border-base-300/70 text-base-content/70 border-b text-xs font-semibold uppercase">
                <th>Vetor Energético</th>
                <th className="text-right">NOx (g/kWh)</th>
                <th className="text-right">MP 2.5 (g/kWh)</th>
                <th className="text-right">CH₄ slip (g/km)</th>
                <th className="text-right">Ruído</th>
                <th>Impacto Urbano</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(pollutantsData.powertrains).map(([key, p]) => {
                const isDiesel = key === 'diesel';
                const theme = FUEL_THEME[key as AlternativeId];
                return (
                  <tr
                    key={key}
                    className={`border-base-300/50 border-b ${isDiesel ? 'bg-base-200/35' : ''}`}
                  >
                    <td className="text-xs font-bold">
                      <span className="inline-flex items-center gap-2">
                        {theme && (
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${theme.dotClass}`}
                            aria-hidden="true"
                          />
                        )}
                        <span>{p.label}</span>
                        {isDiesel && (
                          <span className="badge badge-xs badge-ghost">Base</span>
                        )}
                      </span>
                    </td>
                    <td className="text-right font-mono text-xs">
                      <span className={p.nox_g_kwh === 0 ? 'text-success font-bold' : ''}>
                        {formatNumber(p.nox_g_kwh, 2)}
                      </span>
                      {p.nox_reduction_percent > 0 && (
                        <span className="text-success block text-[11px]">
                          -{formatNumber(p.nox_reduction_percent, 0)}%
                        </span>
                      )}
                    </td>
                    <td className="text-right font-mono text-xs">
                      <span
                        className={p.pm25_g_kwh === 0 ? 'text-success font-bold' : ''}
                      >
                        {formatNumber(p.pm25_g_kwh, 3)}
                      </span>
                      {p.pm_reduction_percent > 0 && (
                        <span className="text-success block text-[11px]">
                          -{formatNumber(p.pm_reduction_percent, 0)}%
                        </span>
                      )}
                    </td>
                    <td className="text-right font-mono text-xs">
                      <span
                        className={
                          p.methane_ch4_g_km === 0 ? 'text-success font-bold' : ''
                        }
                      >
                        {formatNumber(p.methane_ch4_g_km, 2)}
                      </span>
                    </td>
                    <td className="text-right font-mono text-xs">
                      {formatNumber(p.noise_db, 1)} dB
                    </td>
                    <td className="text-base-content/80 text-xs">{p.urban_impact}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="text-base-content/65 mt-2.5 text-[11px]">
          Limites P8 (WHTC — CONAMA 490/2018): NOx ≤ 0,40 g/kWh · MP ≤ 0,010 g/kWh · CH₄ ≤
          0,50 g/kWh. Valores por trem de força são referências indicativas de
          homologação/literatura.
        </div>
      </div>

      {showDisclaimer && <TransparencyDisclaimer />}
    </div>
  );
};
