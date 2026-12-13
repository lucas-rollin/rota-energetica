import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PricesHistory } from '../types/prices';

const { mockLoadPricesHistory, stateSlots, cleanups } = vi.hoisted(() => ({
  mockLoadPricesHistory: vi.fn<() => Promise<PricesHistory>>(),
  stateSlots: [] as unknown[],
  cleanups: [] as Array<() => void>,
}));

let cursor = 0;

let prevDeps: unknown[] | undefined;

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T>(initial: T) => {
      const idx = cursor++;
      if (!(idx in stateSlots)) stateSlots[idx] = initial;
      const setState = (updater: T | ((prev: T) => T)) => {
        stateSlots[idx] =
          typeof updater === 'function'
            ? (updater as (prev: T) => T)(stateSlots[idx] as T)
            : updater;
      };
      return [stateSlots[idx] as T, setState] as const;
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
      cursor++;
      const changed =
        !prevDeps ||
        !deps ||
        deps.length !== prevDeps.length ||
        deps.some((d, i) => !Object.is(d, prevDeps![i]));
      if (!changed) return;
      prevDeps = deps ? [...deps] : undefined;
      const cleanup = effect();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
    },
  };
});

vi.mock('./pricesHistory', () => ({
  loadPricesHistory: mockLoadPricesHistory,
}));

import { usePricesHistory } from './usePricesHistory';

const MOCK_DATA: PricesHistory = {
  schema_version: 1,
  generated_at: '2026-12-03T12:00:00-03:00',
  reference_uf: 'SC',
  fuels: {},
};

describe('usePricesHistory', () => {
  beforeEach(() => {
    stateSlots.length = 0;
    cleanups.length = 0;
    prevDeps = undefined;
    cursor = 0;
    mockLoadPricesHistory.mockReset();
  });

  afterEach(() => {
    for (const fn of cleanups) fn();
  });

  it('does not fetch when disabled', () => {
    cursor = 0;
    const res = usePricesHistory(false);
    expect(mockLoadPricesHistory).not.toHaveBeenCalled();
    expect(res.history).toBeNull();
    expect(res.failed).toBe(false);
  });

  it('loads data, handles error state, and clears failed on retry success', async () => {
    mockLoadPricesHistory.mockRejectedValueOnce(new Error('network error'));
    cursor = 0;
    let res = usePricesHistory(true);
    await Promise.resolve();
    await Promise.resolve();

    cursor = 0;
    res = usePricesHistory(true);
    expect(res.failed).toBe(true);
    expect(res.history).toBeNull();

    mockLoadPricesHistory.mockResolvedValueOnce(MOCK_DATA);
    res.retry();
    cursor = 0;
    res = usePricesHistory(true);
    await Promise.resolve();
    await Promise.resolve();

    cursor = 0;
    res = usePricesHistory(true);
    expect(res.failed).toBe(false);
    expect(res.history).toEqual(MOCK_DATA);
  });
});
