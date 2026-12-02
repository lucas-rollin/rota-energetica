import React from 'react';
import { Info } from 'lucide-react';
import type { EsgTargetFuel } from '../../lib/calc/esg';
import { formatNumber } from '../../lib/utils/format';

interface ScopeBreakdownProps {
  targetFuel: EsgTargetFuel;
  dieselBlendLabel: string;
  annualDieselTon: number;
  annualAltTon: number;
  scope1Ton: number;
  scope2Ton: number;
  scope3Ton: number;
}

const FUEL_LABEL: Record<EsgTargetFuel, string> = {
  biometano: 'Biometano',
  eletrico: 'Elétrico (BEV)',
  gnv: 'GNV',
};

const SCOPE_STYLES = {
  scope1: 'bg-stone-600 dark:bg-stone-500 text-white',
  scope2: 'bg-sky-700 dark:bg-sky-600 text-white',
  scope3: 'bg-green-700 dark:bg-green-600 text-white',
} as const;

const SCOPE_TOOLTIP = {
  overview:
    'GHG Protocol: Escopo 1 (escapamento), Escopo 2 (eletricidade da rede) e Escopo 3 (produção do combustível).',
  scope1: 'Queima fóssil no veículo (fatores WtW integrais para Diesel e GNV).',
  scope2: 'Eletricidade da rede (SIN) usada na recarga do BEV (base WtW).',
  scope3: 'Produção e compressão do biometano (queima biogênica fora do Escopo 1).',
} as const;

const SCOPE_SUMMARY: Record<EsgTargetFuel, string> = {
  biometano:
    'Zera o Escopo 1 (combustão biogênica neutra); restam apenas emissões de produção e compressão no Escopo 3.',
  eletrico:
    'Zera o Escopo 1 (sem escapamento); transfere uma fração menor para a eletricidade da rede no Escopo 2.',
  gnv: 'Permanece 100% no Escopo 1 como combustível fóssil (fator CNPE inclui produção + escapamento).',
};

interface ScopeSegment {
  key: 'Escopo 1' | 'Escopo 2' | 'Escopo 3';
  ton: number;
  cls: string;
}

const ScopeBar: React.FC<{
  label: string;
  segments: ScopeSegment[];
  max: number;
}> = ({ label, segments, max }) => {
  const totalTon = segments.reduce((sum, s) => sum + s.ton, 0);
  const activeSegments = segments.filter((s) => s.ton > 0);
  const activeLabels = activeSegments.map((s) => s.key).join(' + ');

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="text-base-content font-semibold">{label}</span>
        <span className="text-base-content font-mono font-bold">
          {activeLabels && (
            <span className="text-base-content/65 mr-1.5 font-sans text-[11px] font-medium">
              {activeLabels} ·
            </span>
          )}
          {formatNumber(totalTon, 0)} tCO₂e/ano
        </span>
      </div>
      <div className="bg-base-200 flex h-5 w-full overflow-hidden rounded-full">
        {activeSegments.map((seg) => {
          const rawPct = Math.round((seg.ton / max) * 100);
          const widthPct =
            activeSegments.length === 1
              ? Math.min(100, Math.max(8, rawPct))
              : Math.min(100, Math.max(0, rawPct));
          return (
            <div
              key={seg.key}
              className={`${seg.cls} flex h-full items-center justify-center px-2 text-[10px] font-semibold whitespace-nowrap`}
              style={{ width: `${widthPct}%` }}
              title={`${seg.key}: ${formatNumber(seg.ton, 0)} tCO₂e/ano`}
            >
              {widthPct >= 24 ? seg.key : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ScopeBreakdown: React.FC<ScopeBreakdownProps> = ({
  targetFuel,
  dieselBlendLabel,
  annualDieselTon,
  annualAltTon,
  scope1Ton,
  scope2Ton,
  scope3Ton,
}) => {
  const max = Math.max(annualDieselTon, annualAltTon, 1);

  const altSegments: ScopeSegment[] = [
    { key: 'Escopo 1', ton: scope1Ton, cls: SCOPE_STYLES.scope1 },
    { key: 'Escopo 2', ton: scope2Ton, cls: SCOPE_STYLES.scope2 },
    { key: 'Escopo 3', ton: scope3Ton, cls: SCOPE_STYLES.scope3 },
  ];

  return (
    <div className="bg-base-100 border-base-300/70 rounded-xl border p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5">
          <h3 className="text-base-content text-sm font-bold">
            Enquadramento por Escopo (GHG Protocol)
          </h3>
          <button
            type="button"
            className="tooltip tooltip-top text-base-content/60 hover:text-primary focus-visible:text-primary inline-flex cursor-help items-center before:max-w-56 before:text-left before:leading-snug before:font-normal focus:outline-none"
            data-tip={SCOPE_TOOLTIP.overview}
            aria-label={SCOPE_TOOLTIP.overview}
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="text-base-content/75 flex flex-wrap items-center gap-3 text-[11px]">
          <span
            tabIndex={0}
            className="tooltip tooltip-top inline-flex cursor-help items-center gap-1 underline decoration-dotted underline-offset-2 before:max-w-56 before:text-left before:leading-snug before:font-normal focus:outline-none"
            data-tip={SCOPE_TOOLTIP.scope1}
          >
            <span className="h-2 w-2 rounded-full bg-stone-600 dark:bg-stone-500" />
            Escopo 1 (Escapamento)
          </span>
          <span
            tabIndex={0}
            className="tooltip tooltip-top inline-flex cursor-help items-center gap-1 underline decoration-dotted underline-offset-2 before:max-w-56 before:text-left before:leading-snug before:font-normal focus:outline-none"
            data-tip={SCOPE_TOOLTIP.scope2}
          >
            <span className="h-2 w-2 rounded-full bg-sky-700 dark:bg-sky-600" />
            Escopo 2 (Eletricidade)
          </span>
          <span
            tabIndex={0}
            className="tooltip tooltip-top inline-flex cursor-help items-center gap-1 underline decoration-dotted underline-offset-2 before:max-w-56 before:text-left before:leading-snug before:font-normal focus:outline-none"
            data-tip={SCOPE_TOOLTIP.scope3}
          >
            <span className="h-2 w-2 rounded-full bg-green-700 dark:bg-green-600" />
            Escopo 3 (Produção)
          </span>
        </div>
      </div>

      <div className="space-y-2.5">
        <ScopeBar
          label={`${dieselBlendLabel} (base)`}
          segments={[{ key: 'Escopo 1', ton: annualDieselTon, cls: SCOPE_STYLES.scope1 }]}
          max={max}
        />
        <ScopeBar label={FUEL_LABEL[targetFuel]} segments={altSegments} max={max} />
      </div>

      <p className="border-base-300/60 text-base-content/70 mt-3 border-t pt-2.5 text-[11px] leading-relaxed">
        {SCOPE_SUMMARY[targetFuel]}
      </p>
    </div>
  );
};
