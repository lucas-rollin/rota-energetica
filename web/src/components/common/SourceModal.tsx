import React, { useEffect, useRef, useState } from 'react';
import { getSource } from '../../lib/data/sources';
import type { SourceItem } from '../../lib/types/sources';
import { withErrorBoundary } from './ErrorBoundary';
import { SourceCard } from './SourceCard';

export const OPEN_SOURCE_MODAL_EVENT = 'rota:open-source';

export interface OpenSourceModalDetail {
  sourceId: string;
  contextLabel?: string;
  parameterNote?: string;
  triggerElement?: HTMLElement | null;
}

/**
 * Dispatches a global browser event to open the source metadata modal for a catalog ID.
 */
export function openSourceModal(
  sourceId: string,
  contextLabel?: string,
  parameterNote?: string
): boolean {
  const source = getSource(sourceId);
  if (!source) return false;

  if (typeof window !== 'undefined') {
    const triggerElement =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    window.dispatchEvent(
      new CustomEvent<OpenSourceModalDetail>(OPEN_SOURCE_MODAL_EVENT, {
        detail: { sourceId, contextLabel, parameterNote, triggerElement },
      })
    );
  }
  return true;
}

interface SourceModalProps {
  source: SourceItem | null;
  contextLabel?: string;
  parameterNote?: string;
  triggerElement?: HTMLElement | null;
  onClose: () => void;
}

/**
 * Accessible native dialog displaying provenance, methodology, license, and links for a data source.
 * Keeps `<dialog>` mounted and closes via `dialog.close()` so focus restores to the triggering SourceRef.
 */
export const SourceModal: React.FC<SourceModalProps> = ({
  source,
  contextLabel,
  parameterNote,
  triggerElement,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (source) {
      if (triggerElement) {
        previousFocusRef.current = triggerElement;
      } else if (
        !previousFocusRef.current &&
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement
      ) {
        previousFocusRef.current = document.activeElement;
      }

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [source, triggerElement]);

  const restoreFocus = () => {
    const target = previousFocusRef.current;
    previousFocusRef.current = null;
    if (target && target.isConnected && document.activeElement !== target) {
      target.focus();
    }
  };

  const handleRequestClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    } else {
      restoreFocus();
      if (source) onClose();
    }
  };

  const handleDialogClose = () => {
    restoreFocus();
    if (source) {
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={handleDialogClose}
      className="modal modal-bottom sm:modal-middle"
      aria-labelledby={source ? 'source-dialog-title' : undefined}
    >
      {source && (
        <>
          <div className="modal-box bg-base-100 text-base-content border-base-300 max-w-2xl rounded-2xl border p-6 shadow-2xl">
            <SourceCard
              source={source}
              variant="modal"
              contextLabel={contextLabel}
              parameterNote={parameterNote}
              onClose={handleRequestClose}
            />

            <div className="modal-action mt-3">
              <button
                type="button"
                className="btn btn-primary btn-sm px-6"
                onClick={handleRequestClose}
              >
                Fechar
              </button>
            </div>
          </div>
          <form method="dialog" className="modal-backdrop">
            <button type="submit" tabIndex={-1} aria-hidden="true">
              fechar
            </button>
          </form>
        </>
      )}
    </dialog>
  );
};

/**
 * Page-level listener island mounted once in Layout.astro so any SourceRef button can open SourceModal.
 */
const GlobalSourceModalContent: React.FC = () => {
  const [modalState, setModalState] = useState<{
    source: SourceItem;
    contextLabel?: string;
    parameterNote?: string;
    triggerElement?: HTMLElement | null;
  } | null>(null);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const customEvent = event as CustomEvent<OpenSourceModalDetail>;
      const detail = customEvent.detail;
      if (!detail?.sourceId) return;

      const source = getSource(detail.sourceId);
      if (source) {
        setModalState({
          source,
          contextLabel: detail.contextLabel,
          parameterNote: detail.parameterNote,
          triggerElement: detail.triggerElement,
        });
      }
    };

    window.addEventListener(OPEN_SOURCE_MODAL_EVENT, handleOpen);
    return () => {
      window.removeEventListener(OPEN_SOURCE_MODAL_EVENT, handleOpen);
    };
  }, []);

  return (
    <SourceModal
      source={modalState?.source ?? null}
      contextLabel={modalState?.contextLabel}
      parameterNote={modalState?.parameterNote}
      triggerElement={modalState?.triggerElement}
      onClose={() => setModalState(null)}
    />
  );
};

export const GlobalSourceModal = withErrorBoundary(
  GlobalSourceModalContent,
  'Detalhes da Fonte'
);
