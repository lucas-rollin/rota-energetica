import { useCallback, useEffect, useState } from 'react';
import type { PricesHistory } from '../types/prices';
import { loadPricesHistory } from './pricesHistory';

/**
 * Lazily loads the shared price history once `enabled` is true. A failed load sets
 * `failed`; `retry` clears it and loads again (failed loads are not cached).
 */
export function usePricesHistory(enabled: boolean) {
  const [history, setHistory] = useState<PricesHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || history) return;
    let active = true;
    loadPricesHistory().then(
      (data) => {
        if (active) {
          setFailed(false);
          setHistory(data);
        }
      },
      () => {
        if (active) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [enabled, history, attempt]);

  // Reset in the handler rather than the effect to avoid a synchronous set-state-in-effect.
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return { history, failed, retry };
}
