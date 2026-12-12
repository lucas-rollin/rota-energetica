import React from 'react';
import type { EsgTargetFuel } from '../../lib/calc/esg';
import { formatCurrency, formatNumber } from '../../lib/utils/format';
import { SourceRef } from '../common/SourceRef';

interface ResultStripProps {
  targetFuel: EsgTargetFuel;
  dieselBlendLabel: string;
  reductionPercent: number;
  annualDieselTon: number;
  annualAltTon: number;
  altEmissionsGPerKm: number;
  tonsAvoided: number;
  netEmissionsDeltaTon: number;
  cbioPrice: number;
  cbioSourceId: string;
}

export const ResultStrip: React.FC<ResultStripProps> = ({
  targetFuel,
  dieselBlendLabel,
  reductionPercent,
  annualDieselTon,
  annualAltTon,
  altEmissionsGPerKm,
  tonsAvoided,
  netEmissionsDeltaTon,
  cbioPrice,
  cbioSourceId,
}) => {
  const increased = netEmissionsDeltaTon > 0;
  const isCbioEligible = targetFuel === 'biometano';
  const showCbioValue = isCbioEligible && tonsAvoided > 0;
  const cbioEquivalentValue = showCbioValue ? tonsAvoided * cbioPrice : 0;

  return (
    <section aria-label="Resumo de emissões da frota">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/75 text-xs font-semibold">
            Variação GEE (WtW)
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-black ${
              increased ? 'text-warning' : 'text-success'
            }`}
          >
            {reductionPercent >= 0
              ? `-${formatNumber(reductionPercent, 1)}%`
              : `+${formatNumber(Math.abs(reductionPercent), 1)}%`}
          </div>
          <div className="text-base-content/75 mt-0.5 text-xs">
            vs. {dieselBlendLabel} (base {formatNumber(annualDieselTon, 0)} t/ano)
          </div>
        </div>

        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/75 text-xs font-semibold">
            Emissão da Frota
          </div>
          <div className="text-base-content mt-1 font-mono text-2xl font-black">
            {formatNumber(annualAltTon, 0)}{' '}
            <span className="text-base-content/75 text-xs font-normal">tCO₂e/ano</span>
          </div>
          <div className="text-base-content/75 mt-0.5 text-xs">
            {formatNumber(altEmissionsGPerKm, 0)} gCO₂eq/km por veículo
          </div>
        </div>

        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/75 text-xs font-semibold">
            {increased ? 'CO₂e Adicional (aumento)' : 'CO₂e Evitado'}
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-black ${
              increased ? 'text-warning' : 'text-success'
            }`}
          >
            {increased
              ? `+${formatNumber(netEmissionsDeltaTon, 0)}`
              : formatNumber(tonsAvoided, 0)}{' '}
            <span className="text-base-content/75 text-xs font-normal">t/ano</span>
          </div>
          <div className="text-base-content/75 mt-0.5 text-xs">
            {increased ? 'Acima da linha de base WtW' : 'Líquido WtW abatido'}
          </div>
        </div>

        <div
          className={`rounded-xl border p-3.5 ${
            showCbioValue
              ? 'bg-base-100 border-base-300/70'
              : 'bg-base-200/35 border-base-300/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-base-content/75 text-xs font-semibold">
              RenovaBio (CBIOs)
            </span>
            <SourceRef id={cbioSourceId} context="Referência CBIO (RenovaBio)" />
          </div>

          {showCbioValue ? (
            <>
              <div className="text-base-content mt-1 font-mono text-2xl font-black">
                ~{formatNumber(tonsAvoided, 0)}{' '}
                <span className="text-base-content/75 text-xs font-normal">
                  CBIOs/ano
                </span>
              </div>
              <div className="text-base-content/75 mt-0.5 text-xs">
                ~{formatCurrency(cbioEquivalentValue, 0)}/ano (a{' '}
                {formatCurrency(cbioPrice, 0)}/CBIO) · ao produtor
              </div>
            </>
          ) : (
            <>
              <div className="text-base-content/75 mt-1 font-mono text-2xl font-black">
                Não elegível
              </div>
              <div className="text-base-content/75 mt-0.5 text-xs">
                Somente biocombustíveis (ao produtor)
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
