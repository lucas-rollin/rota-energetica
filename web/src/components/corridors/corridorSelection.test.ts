import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CORRIDOR_SELECT_EVENT,
  getInitialCorridorSelection,
  publishCorridorSelection,
  useSharedCorridorSelection,
} from './corridorSelection';

let latestStoreHook: {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => string;
  getServerSnapshot: () => string;
} | null = null;

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useSyncExternalStore: (
      subscribe: (onChange: () => void) => () => void,
      getSnapshot: () => string,
      getServerSnapshot: () => string
    ) => {
      latestStoreHook = { subscribe, getSnapshot, getServerSnapshot };
      return getSnapshot();
    },
  };
});

interface GlobalWindowStub {
  window?: unknown;
  CustomEvent?: unknown;
}

describe('corridorSelection.ts (pure Node)', () => {
  const originalWindow = (globalThis as GlobalWindowStub).window;
  const originalCustomEvent = (globalThis as GlobalWindowStub).CustomEvent;

  afterEach(() => {
    latestStoreHook = null;
    if (originalWindow === undefined) {
      delete (globalThis as GlobalWindowStub).window;
    } else {
      (globalThis as GlobalWindowStub).window = originalWindow;
    }
    if (originalCustomEvent === undefined) {
      delete (globalThis as GlobalWindowStub).CustomEvent;
    } else {
      (globalThis as GlobalWindowStub).CustomEvent = originalCustomEvent;
    }
  });

  function installWindowStub(initialSelected?: string) {
    const target = new EventTarget();
    class NodeCustomEvent<T = unknown> extends Event {
      detail: T;
      constructor(type: string, init?: { detail: T }) {
        super(type);
        this.detail = init?.detail as T;
      }
    }
    const stub = {
      __rotaSelectedCorridorId: initialSelected,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    };
    (globalThis as GlobalWindowStub).window = stub;
    (globalThis as GlobalWindowStub).CustomEvent = NodeCustomEvent;
    return stub;
  }

  it('safely handles SSR environment without window', () => {
    delete (globalThis as GlobalWindowStub).window;
    expect(getInitialCorridorSelection('fallback-id')).toBe('fallback-id');
    expect(() => publishCorridorSelection('c1')).not.toThrow();

    const [selectedId, publish] = useSharedCorridorSelection('fallback-id');
    expect(selectedId).toBe('fallback-id');
    expect(publish).toBe(publishCorridorSelection);
    expect(latestStoreHook?.getServerSnapshot()).toBe('fallback-id');

    const unsubscribe = latestStoreHook?.subscribe(() => {});
    expect(() => unsubscribe?.()).not.toThrow();
  });

  it('reads stored window.__rotaSelectedCorridorId or falls back', () => {
    installWindowStub('br-116-sp-cwb');
    expect(getInitialCorridorSelection('default')).toBe('br-116-sp-cwb');

    installWindowStub(undefined);
    expect(getInitialCorridorSelection('default')).toBe('default');
  });

  it('publishes selection events and notifies external store subscribers', () => {
    const win = installWindowStub(undefined);
    const received: string[] = [];
    win.addEventListener(CORRIDOR_SELECT_EVENT, (ev: Event) => {
      received.push((ev as CustomEvent<{ corridorId: string }>).detail.corridorId);
    });

    const [initial, publish] = useSharedCorridorSelection('c1');
    expect(initial).toBe('c1');

    let listenerCalls = 0;
    const unsubscribe = latestStoreHook?.subscribe(() => {
      listenerCalls++;
    });

    publish('c2');
    expect(received).toEqual(['c2']);
    expect(listenerCalls).toBe(1);
    expect(latestStoreHook?.getSnapshot()).toBe('c2');

    unsubscribe?.();
    publish('c3');
    expect(listenerCalls).toBe(1);
    expect(latestStoreHook?.getSnapshot()).toBe('c3');
  });
});
