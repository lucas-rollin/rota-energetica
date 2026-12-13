import React from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { SourceRef } from './SourceRef';

export interface ChapterMethodologySource {
  id: string;
  context?: string;
  note?: string;
}

interface ChapterMethodologyProps {
  id?: string;
  title?: string;
  sources?: ChapterMethodologySource[];
  showFontesLink?: boolean;
  children: React.ReactNode;
}

/**
 * Shared collapsible methodology and source-attribution block placed at the end of a chapter.
 * Keeps charts and KPIs scannable while preserving full academic traceability.
 */
export const ChapterMethodology: React.FC<ChapterMethodologyProps> = ({
  id,
  title = 'Metodologia e fontes',
  sources = [],
  showFontesLink = true,
  children,
}) => {
  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;

  const seen = new Set<string>();
  const uniqueSources = sources.filter((src) => {
    if (!src.id || seen.has(src.id)) return false;
    seen.add(src.id);
    return true;
  });

  return (
    <details
      id={id}
      className="bg-base-100 border-base-300/70 group scroll-mt-24 rounded-xl border p-3.5 text-xs lg:scroll-mt-16"
    >
      <summary className="text-base-content flex cursor-pointer list-none items-center justify-between gap-2 font-semibold select-none [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <ChevronDown
          className="text-base-content/75 h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

      <div className="border-base-300/60 text-base-content/80 mt-3 space-y-2.5 border-t pt-3 text-xs leading-relaxed">
        {children}

        {(uniqueSources.length > 0 || showFontesLink) && (
          <div className="border-base-300/50 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
            {uniqueSources.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-base-content/85 font-semibold">Fontes:</span>
                {uniqueSources.map((src) => (
                  <span
                    key={src.id}
                    className="inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <SourceRef id={src.id} context={src.context} />
                    {src.note && (
                      <span className="text-base-content/75 font-mono text-xs">
                        {src.note}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            ) : (
              <span />
            )}

            {showFontesLink && (
              <a
                href={`${baseUrl}fontes/`}
                className="link link-primary inline-flex shrink-0 items-center gap-1 text-xs font-semibold"
              >
                <span>Catálogo completo</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </div>
    </details>
  );
};
