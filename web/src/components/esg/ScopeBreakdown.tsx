import React from 'react';
import { Info, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import type { EsgTargetFuel } from '../../lib/calc/esg';
import type { AlternativeId } from '../../lib/types/parameters';
import { FUEL_ORDER, FUEL_THEME, type FuelThemeConfig } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface ScopeBreakdownProps {
  targetFuel: EsgTargetFuel;
  dieselBlendLabel: string;
  annualTonByFuel: Record<AlternativeId, number>;
}

type Scope = 1 | 2 | 3;

const SCOPES: Record<Scope, { label: string; legend: string; theme: FuelThemeConfig }> = {
  1: {
    label: 'Escopo 1*',
    legend: 'Escopo 1* (Escapamento)',
    theme: FUEL_THEME.diesel,
  },
  2: {
    label: 'Escopo 2',
    legend: 'Escopo 2 (Eletricidade)',
    theme: FUEL_THEME.eletrico,
  },
  3: {
    label: 'Escopo 3',
    legend: 'Escopo 3 (Produção)',
    theme: FUEL_THEME.biometano,
  },
};

const OVERVIEW_TIP =
  'Alocação educacional em base WtW inspirada no GHG Protocol: separa emissões fósseis diretas da frota (Escopo 1) das indiretas na rede elétrica (Escopo 2) ou produção do combustível (Escopo 3). Não substitui inventário corporativo auditado.';

const FUEL_SCOPE: Record<AlternativeId, Scope> = {
  diesel: 1,
  gnv: 1,
  biometano: 3,
  eletrico: 2,
};

const TAKEAWAY: Record<EsgTargetFuel, { title: string; body: string; tag: string }> = {
  biometano: {
    title: 'Zera o CO₂ fóssil no Escopo 1',
    body: 'Combustão de CO₂ biogênico é neutra no inventário; emissões de produção e compressão migram para o Escopo 3. Escorregamento residual de CH₄ no escapamento é listado nos poluentes locais e não é somado ao Escopo 1 WtW.',
    tag: 'Reduz CO₂ fóssil no Escopo 1 (com rastreabilidade)',
  },
  eletrico: {
    title: 'Zera o CO₂ fóssil no Escopo 1',
    body: 'Emissão zero no escapamento; a eletricidade do SIN em base WtW MOVER/EPE, já incluindo perdas de rede, é exibida no Escopo 2.',
    tag: 'Zerável no Escopo 2 market-based via I-REC ou PPA',
  },
  gnv: {
    title: 'Mantém carga fóssil no Escopo 1',
    body: 'Combustível fóssil permanece integralmente no inventário direto da frota; na base padrão com Diesel B15 não gera redução de CO₂e WtW.',
    tag: 'Permanece no Escopo 1 fóssil',
  },
};

const ScopeBadge: React.FC<{ scope: Scope; children?: React.ReactNode }> = ({
  scope,
  children,
}) => (
  <span
    className={`rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${SCOPES[scope].theme.badgeClass}`}
  >
    {SCOPES[scope].label}
    {children}
  </span>
);

export const ScopeBreakdown: React.FC<ScopeBreakdownProps> = ({
  targetFuel,
  dieselBlendLabel,
  annualTonByFuel,
}) => {
  const targetScope = FUEL_SCOPE[targetFuel];
  const targetTon = annualTonByFuel[targetFuel];
  const zeroesScope1 = targetScope !== 1;
  const scope1AfterTon = zeroesScope1 ? 0 : targetTon;
  const statusCls = zeroesScope1 ? 'text-success' : 'text-warning';
  const StatusIcon = zeroesScope1 ? CheckCircle2 : AlertTriangle;
  const gnvReducesVsDiesel = annualTonByFuel.gnv < annualTonByFuel.diesel;
  const takeaway =
    targetFuel === 'gnv' && gnvReducesVsDiesel
      ? {
          title: 'Reduz CO₂e, mas mantém Escopo 1 fóssil',
          body: 'Com as premissas editadas, o GNV emite menos que o Diesel, mas segue como combustível fóssil no inventário direto da frota.',
          tag: 'Permanece no Escopo 1 fóssil',
        }
      : TAKEAWAY[targetFuel];

  return (
    <div className="bg-base-100 border-base-300/70 rounded-xl border p-4">
      {/* Header + compact legend */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5">
          <h3 className="text-base-content text-sm font-bold">
            Enquadramento por Escopo (GHG Protocol)
          </h3>
          <span
            className="tooltip tooltip-top inline-flex items-center before:max-w-72 before:text-left before:leading-snug before:font-normal"
            data-tip={OVERVIEW_TIP}
          >
            <button
              type="button"
              aria-label={OVERVIEW_TIP}
              className="text-base-content/75 hover:text-primary focus-visible:text-primary focus-visible:ring-primary/50 inline-flex cursor-help items-center rounded focus-visible:ring-2 focus-visible:outline-none"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </span>
        </div>

        <div className="text-base-content/75 flex flex-wrap items-center gap-3.5 text-xs">
          {([1, 2, 3] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${SCOPES[s].theme.dotClass}`} />
              {SCOPES[s].legend}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* All fuels: scope allocation */}
        <div
          role="list"
          className="divide-base-300/40 border-base-300/60 min-w-0 divide-y overflow-hidden rounded-lg border lg:col-span-5"
        >
          {FUEL_ORDER.map((id) => {
            const theme = FUEL_THEME[id];
            const isSelected = id === targetFuel;
            return (
              <div
                key={id}
                role="listitem"
                aria-current={isSelected ? 'true' : undefined}
                className={`relative grid grid-cols-[minmax(0,1fr)_auto_3.25rem] items-center gap-x-2 px-3 py-2 text-xs ${
                  isSelected ? 'bg-base-200/70' : ''
                }`}
              >
                {/* Selected accent bar */}
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-0 left-0 w-0.5 ${theme.dotClass}`}
                  />
                )}

                {/* Name (+ selected indicator) */}
                <div
                  className={`flex min-w-0 items-center gap-1.5 font-semibold ${theme.textClass}`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${theme.dotClass}`} />
                  <span className="truncate">
                    {id === 'diesel' ? `${dieselBlendLabel} (Base)` : theme.label}
                  </span>

                  {isSelected && (
                    <>
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 sm:hidden"
                        aria-hidden="true"
                      />
                      <span
                        className={`hidden shrink-0 rounded px-1.5 py-0.5 text-xs sm:inline ${theme.pillClass}`}
                      >
                        Selecionado
                      </span>
                      <span className="sr-only sm:hidden">(Selecionado)</span>
                    </>
                  )}
                </div>

                <ScopeBadge scope={FUEL_SCOPE[id]} />

                <span className="text-base-content text-right font-mono font-semibold whitespace-nowrap">
                  {formatNumber(annualTonByFuel[id], 0)}{' '}
                  <span className="text-base-content/75 text-xs">t</span>
                </span>
              </div>
            );
          })}
        </div>

        {/* Inventory reclassification: base vs selected */}
        <div className="bg-base-200/40 border-base-300/60 flex min-w-0 flex-col justify-between rounded-lg border p-3 lg:col-span-4">
          <div className="text-base-content/75 mb-2 flex flex-wrap items-center justify-between gap-1 text-xs font-semibold tracking-wider uppercase">
            <span>Reclassificação no Inventário</span>
            <span>tCO₂e/ano</span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-base-content/80">Escopo 1 (CO₂ fóssil direto)</span>
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-base-content/75 text-xs line-through">
                  {formatNumber(annualTonByFuel.diesel, 0)}
                </span>
                <ArrowRight className="text-base-content/75 h-3 w-3" aria-hidden="true" />
                <span className={`font-bold ${statusCls}`}>
                  {formatNumber(scope1AfterTon, 0)} t
                </span>
              </div>
            </div>

            <div className="border-base-300/50 flex flex-wrap items-center justify-between gap-1.5 border-t pt-2">
              <span className="text-base-content/80">Enquadramento predominante</span>
              <ScopeBadge scope={targetScope}>
                {' '}
                ({formatNumber(targetTon, 0)} t)
              </ScopeBadge>
            </div>
          </div>

          <p className="text-base-content/75 mt-2.5 text-xs leading-snug">
            *Base WtW: Diesel B e GNV agregam WtT+TtW; o escorregamento de CH₄ no
            escapamento (E07) é reportado na tabela de poluentes e não é somado ao
            inventário GHG acima.
          </p>
        </div>

        {/* Strategic & reporting takeaway */}
        <div className="bg-base-200/40 border-base-300/60 flex min-w-0 flex-col justify-between rounded-lg border p-3 lg:col-span-3">
          <div>
            <div
              className={`mb-1.5 flex items-center gap-1.5 text-xs font-bold ${statusCls}`}
            >
              <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {takeaway.title}
            </div>
            <p className="text-base-content/80 text-xs leading-relaxed">
              {takeaway.body}
            </p>
          </div>

          <p className="border-base-300/50 text-base-content/75 mt-2 border-t pt-2 text-xs font-medium">
            {takeaway.tag}
          </p>
        </div>
      </div>
    </div>
  );
};
