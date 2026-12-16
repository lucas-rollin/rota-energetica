import React from 'react';
import { ChevronDown, ExternalLink, X } from 'lucide-react';
import type { QualityBadge } from '../../lib/types/parameters';
import type { SourceItem } from '../../lib/types/sources';

export function getSourceBadgeClass(badge: QualityBadge): string {
  if (badge === 'Primária') return 'badge-success';
  if (badge === 'Adaptada') return 'badge-info';
  return 'badge-ghost border-base-300 text-base-content/80';
}

interface SourceCardProps {
  source: SourceItem;
  variant?: 'card' | 'modal';
  contextLabel?: string;
  parameterNote?: string;
  onClose?: () => void;
}

/**
 * Shared provenance card for a SourceItem, rendered statically in `/fontes`
 * (`variant="card"`) and interactively inside `SourceModal` (`variant="modal"`).
 */
export const SourceCard: React.FC<SourceCardProps> = ({
  source,
  variant = 'card',
  contextLabel,
  parameterNote,
  onClose,
}) => {
  const isModal = variant === 'modal';
  const badgeClass = getSourceBadgeClass(source.badge);
  const Heading = isModal ? 'h2' : 'h3';

  const content = (
    <>
      <div>
        <header
          className={`border-base-200 border-b ${
            isModal ? 'flex items-start justify-between gap-4 pb-3' : 'mb-2.5 pb-2.5'
          }`}
        >
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="bg-base-200 text-base-content/85 rounded px-2 py-0.5 font-mono text-xs font-bold">
                {source.id}
              </span>
              <span className={`badge badge-sm font-medium ${badgeClass}`}>
                {source.badge}
              </span>
              <span className="text-base-content/75 text-xs font-medium">
                Categoria {source.category}
              </span>
            </div>

            <Heading
              id={isModal ? 'source-dialog-title' : undefined}
              className={`text-base-content leading-snug font-bold ${
                isModal ? 'text-xl' : 'text-base'
              }`}
            >
              {source.name}
            </Heading>

            <p
              className={`text-primary mt-0.5 font-semibold ${
                isModal ? 'text-sm' : 'text-xs'
              }`}
            >
              {source.publisher}
            </p>

            {isModal && contextLabel && (
              <p className="text-base-content/70 mt-0.5 text-xs">
                Referência: {contextLabel}
              </p>
            )}
          </div>

          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn btn-sm btn-circle btn-ghost shrink-0"
              aria-label="Fechar modal de fonte"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </header>

        <div className={isModal ? 'space-y-3.5 py-4 text-sm' : 'space-y-2.5 text-xs'}>
          {isModal && parameterNote && (
            <div className="bg-base-200/55 border-base-300/70 rounded-lg border px-3 py-2.5 text-xs">
              <span className="text-base-content/75 mb-0.5 block font-semibold">
                Premissa neste campo
              </span>
              <p className="text-base-content/90 leading-relaxed">{parameterNote}</p>
            </div>
          )}

          <p className="text-base-content/85 leading-relaxed">{source.description}</p>

          {(source.attribution || source.notes) && (
            <dl
              className={`border-base-200/70 space-y-2.5 border-t pt-3 ${
                isModal ? 'text-sm' : 'text-xs'
              }`}
            >
              {source.attribution && (
                <div className="space-y-0.5">
                  <dt className="text-base-content/75 text-xs font-semibold">
                    Atribuição
                  </dt>
                  <dd className="text-base-content/85 leading-relaxed">
                    {source.attribution}
                  </dd>
                </div>
              )}

              {source.notes &&
                (isModal ? (
                  <div className="space-y-0.5">
                    <dt className="text-base-content/75 text-xs font-semibold">
                      Notas metodológicas
                    </dt>
                    <dd className="text-base-content/85 leading-relaxed">
                      {source.notes}
                    </dd>
                  </div>
                ) : (
                  <div>
                    <dt className="sr-only">Notas metodológicas</dt>
                    <dd>
                      <details className="group">
                        <summary className="text-base-content/75 hover:text-base-content flex cursor-pointer list-none items-center justify-between py-0.5 text-xs font-semibold transition-colors select-none [&::-webkit-details-marker]:hidden">
                          <span>Notas metodológicas</span>
                          <ChevronDown
                            className="text-base-content/75 h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <p className="text-base-content/80 pt-1.5 text-xs leading-relaxed">
                          {source.notes}
                        </p>
                      </details>
                    </dd>
                  </div>
                ))}
            </dl>
          )}
        </div>
      </div>

      <footer
        className={`border-base-200 flex flex-col justify-between gap-2 border-t text-xs sm:flex-row sm:items-center ${
          isModal ? 'pt-3' : 'mt-3 pt-2.5'
        }`}
      >
        <span className="text-base-content/75">
          Termos:{' '}
          <strong className="text-base-content font-semibold">{source.terms}</strong>
          {source.accessed_at && (
            <span className="text-base-content/75">
              {' · '}Acesso: <span className="font-mono">{source.accessed_at}</span>
            </span>
          )}
          {source.terms_url && (
            <>
              {' · '}
              <a
                href={source.terms_url}
                target="_blank"
                rel="noopener noreferrer"
                className="link link-primary inline-flex items-center gap-0.5"
              >
                <span>ver termos</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            </>
          )}
        </span>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {source.archive_url && (
            <a
              href={source.archive_url}
              target="_blank"
              rel="noopener noreferrer"
              className={`btn btn-ghost inline-flex shrink-0 items-center gap-1.5 text-xs ${
                isModal ? 'btn-sm' : 'btn-xs'
              }`}
            >
              <span>Arquivo</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}
          {source.url ? (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`btn btn-outline btn-primary inline-flex shrink-0 items-center gap-1.5 text-xs ${
                isModal ? 'btn-sm' : 'btn-xs'
              }`}
            >
              <span>Visitar fonte</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-base-content/75 italic">
              Link direto não disponível
            </span>
          )}
        </div>
      </footer>
    </>
  );

  if (isModal) {
    return <div>{content}</div>;
  }

  return (
    <article
      id={`source-${source.id}`}
      className="bg-base-100 border-base-200 hover:border-primary/40 flex scroll-mt-24 flex-col justify-between rounded-2xl border p-4 shadow-xs transition-colors lg:scroll-mt-16"
    >
      {content}
    </article>
  );
};
