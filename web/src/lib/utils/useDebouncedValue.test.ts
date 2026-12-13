import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stateSlots: unknown[] = [];
const cleanups: Array<() => void> = [];
let cursor = 0;

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T>(initial: T) => {
      const idx = cursor++;
      if (!(idx in stateSlots)) stateSlots[idx] = initial;
      const setState = (val: T) => {
        stateSlots[idx] = val;
      };
      return [stateSlots[idx] as T, setState] as const;
    },
    useEffect: (effect: () => void | (() => void)) => {
      cursor++;
      const cleanup = effect();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
    },
  };
});

import { useDebouncedValue } from './useDebouncedValue';

describe('useDebouncedValue', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    vi.useFakeTimers();
    stateSlots.length = 0;
    cleanups.length = 0;
    cursor = 0;
    (globalThis as Record<string, unknown>).window = {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };
  });

  afterEach(() => {
    for (const fn of cleanups) fn();
    vi.useRealTimers();
    const g = globalThis as Record<string, unknown>;
    if (originalWindow === undefined) delete g.window;
    else g.window = originalWindow;
  });

  it('propagates updated value only after delayMs elapses', () => {
    cursor = 0;
    expect(useDebouncedValue('initial', 500)).toBe('initial');

    cursor = 0;
    expect(useDebouncedValue('updated', 500)).toBe('initial');

    vi.advanceTimersByTime(499);
    cursor = 0;
    expect(useDebouncedValue('updated', 500)).toBe('initial');

    vi.advanceTimersByTime(1);
    cursor = 0;
    expect(useDebouncedValue('updated', 500)).toBe('updated');
  });
});
