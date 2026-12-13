import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const capturedSub = vi.hoisted(() => ({
  subscribe: null as ((cb: () => void) => () => void) | null,
  getClient: null as (() => boolean) | null,
  getServer: null as (() => boolean) | null,
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useSyncExternalStore: (
      subscribe: (cb: () => void) => () => void,
      getClient: () => boolean,
      getServer: () => boolean
    ) => {
      capturedSub.subscribe = subscribe;
      capturedSub.getClient = getClient;
      capturedSub.getServer = getServer;
      return getClient();
    },
  };
});

import { useDarkMode } from './useDarkMode';

describe('useDarkMode', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalDocument = (globalThis as { document?: unknown }).document;
  const originalMutationObserver = (globalThis as { MutationObserver?: unknown })
    .MutationObserver;

  beforeEach(() => {
    capturedSub.subscribe = null;
  });

  afterEach(() => {
    const g = globalThis as Record<string, unknown>;
    if (originalWindow === undefined) delete g.window;
    else g.window = originalWindow;
    if (originalDocument === undefined) delete g.document;
    else g.document = originalDocument;
    if (originalMutationObserver === undefined) delete g.MutationObserver;
    else g.MutationObserver = originalMutationObserver;
  });

  it('returns false cleanly on SSR when window/document are missing', () => {
    const g = globalThis as Record<string, unknown>;
    delete g.window;
    delete g.document;

    expect(useDarkMode()).toBe(false);
    expect(capturedSub.getServer?.()).toBe(false);
    const unsub = capturedSub.subscribe?.(() => {});
    unsub?.();
  });

  it('reads data-theme and OS prefers-color-scheme and cleans up observers', () => {
    let themeAttr: string | null = 'dark';
    let osMatches = false;
    const disconnect = vi.fn();
    const observe = vi.fn();
    const mqAdd = vi.fn();
    const mqRemove = vi.fn();
    const docAdd = vi.fn();
    const docRemove = vi.fn();

    const g = globalThis as Record<string, unknown>;
    g.window = {
      matchMedia: () => ({
        matches: osMatches,
        addEventListener: mqAdd,
        removeEventListener: mqRemove,
      }),
    };
    g.document = {
      documentElement: {
        getAttribute: (name: string) => (name === 'data-theme' ? themeAttr : null),
      },
      addEventListener: docAdd,
      removeEventListener: docRemove,
    };
    g.MutationObserver = class {
      observe = observe;
      disconnect = disconnect;
    };

    expect(useDarkMode()).toBe(true);
    themeAttr = 'light';
    expect(capturedSub.getClient?.()).toBe(false);
    themeAttr = null;
    osMatches = true;
    expect(capturedSub.getClient?.()).toBe(true);

    const onChange = vi.fn();
    const unsub = capturedSub.subscribe?.(onChange);
    expect(observe).toHaveBeenCalled();
    expect(mqAdd).toHaveBeenCalled();
    expect(docAdd).toHaveBeenCalled();

    unsub?.();
    expect(disconnect).toHaveBeenCalled();
    expect(mqRemove).toHaveBeenCalled();
    expect(docRemove).toHaveBeenCalled();
  });
});
