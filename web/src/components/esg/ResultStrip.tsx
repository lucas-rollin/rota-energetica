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
  const cbioEquivalentValue = isCbioEligible ? tonsAvoided * cbioPrice : 0;

  return (
    <section aria-label="Resumo de emissões da frota">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/70 text-xs font-semibold">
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
          <div className="text-base-content/65 mt-0.5 text-[11px]">
            vs. {dieselBlendLabel} (base {formatNumber(annualDieselTon, 0)} t/ano)
          </div>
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
            {formatNumber(altEmissionsGPerKm, 0)} gCO₂eq/km por veículo
          </div>
        </div>

        <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
          <div className="text-base-content/70 text-xs font-semibold">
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
            <span className="text-base-content/65 text-xs font-normal">t/ano</span>
          </div>
          <div className="text-base-content/65 mt-0.5 text-[11px]">
            {increased ? 'Acima da linha de base WtW' : 'Líquido WtW abatido'}
          </div>
        </div>
      </div>

      <div className="text-base-content/65 mt-2 flex flex-wrap items-center gap-1.5 px-0.5 text-[11px]">
        <span>
          {isCbioEligible && tonsAvoided > 0
            ? `RenovaBio: ~${formatNumber(tonsAvoided, 0)} CBIOs/ano (~${formatCurrency(cbioEquivalentValue, 0)}/ano a ${formatCurrency(cbioPrice, 0)}/CBIO); emitidos ao produtor, não à frota.`
            : 'RenovaBio: não elegível — apenas biocombustíveis certificados geram CBIOs (emitidos ao produtor).'}
        </span>
        <SourceRef id={cbioSourceId} context="Referência CBIO (RenovaBio)" />
      </div>
    </section>
  );
};
