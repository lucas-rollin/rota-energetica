import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RefObject } from 'react';

const {
  mockInit,
  mockGetInstanceByDom,
  mockSetOption,
  mockResize,
  mockDispose,
  cleanupFns,
  mockResizeObservers,
} = vi.hoisted(() => ({
  mockInit: vi.fn(),
  mockGetInstanceByDom: vi.fn(),
  mockSetOption: vi.fn(),
  mockResize: vi.fn(),
  mockDispose: vi.fn(),
  cleanupFns: [] as Array<() => void>,
  mockResizeObservers: [] as Array<{
    cb: (entries: Array<{ contentRect: { width: number; height: number } }>) => void;
    observe: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  const refs: Array<{ current: unknown }> = [];
  let refCursor = 0;
  return {
    ...actual,
    useRef: <T>(initialValue: T) => {
      const idx = refCursor++;
      if (!refs[idx]) refs[idx] = { current: initialValue };
      return refs[idx];
    },
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (typeof cleanup === 'function') cleanupFns.push(cleanup);
    },
  };
});

vi.mock('echarts/core', () => ({
  init: mockInit,
  getInstanceByDom: mockGetInstanceByDom,
}));

import { useEChartsInstance } from './useEChartsInstance';

describe('useEChartsInstance', () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    cleanupFns.length = 0;
    mockResizeObservers.length = 0;
    mockSetOption.mockReset();
    mockResize.mockReset();
    mockDispose.mockReset();
    mockGetInstanceByDom.mockReset();
    mockInit.mockReset().mockReturnValue({
      setOption: mockSetOption,
      resize: mockResize,
      dispose: mockDispose,
    });

    class StubResizeObserver {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(
        cb: (entries: Array<{ contentRect: { width: number; height: number } }>) => void
      ) {
        mockResizeObservers.push({
          cb,
          observe: this.observe,
          disconnect: this.disconnect,
        });
      }
    }
    globalThis.ResizeObserver = StubResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    for (const fn of cleanupFns) fn();
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it('initializes ECharts when element & option are provided, resizes, and disposes on unmount', () => {
    const fakeEl = {} as HTMLDivElement;
    const containerRef = { current: fakeEl } as RefObject<HTMLDivElement | null>;

    useEChartsInstance(containerRef, { title: { text: 'Teste' } });

    expect(mockGetInstanceByDom).toHaveBeenCalledWith(fakeEl);
    expect(mockInit).toHaveBeenCalledWith(fakeEl, null, { renderer: 'svg' });
    expect(mockSetOption).toHaveBeenCalledWith({ title: { text: 'Teste' } }, true);

    expect(mockResizeObservers).toHaveLength(1);
    mockResizeObservers[0].cb([{ contentRect: { width: 0, height: 0 } }]);
    expect(mockResize).not.toHaveBeenCalled();

    mockResizeObservers[0].cb([{ contentRect: { width: 640, height: 320 } }]);
    expect(mockResize).toHaveBeenCalledTimes(1);

    for (const fn of cleanupFns) fn();
    expect(mockResizeObservers[0].disconnect).toHaveBeenCalled();
    expect(mockDispose).toHaveBeenCalled();
  });

  it('skips init cleanly when container or option is null', () => {
    const emptyRef = { current: null } as RefObject<HTMLDivElement | null>;
    useEChartsInstance(emptyRef, null);
    expect(mockInit).not.toHaveBeenCalled();
  });
});
