import { afterEach, describe, expect, it, vi } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import type { ActivePriceWindow } from '../data/pricesHistory';
import type { SimulationParameters } from '../types/parameters';
import {
  setSharedFleetSize,
  setSharedPriceWindow,
  setSharedSimulationParams,
  useSharedFleetSize,
  useSharedPriceWindow,
  useSharedSimulationParams,
} from './paramsStore';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

type CapturedHook<T> = {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => T;
  getServerSnapshot: () => T;
};

let latestHook: CapturedHook<unknown> | null = null;

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useSyncExternalStore: <T>(
      subscribe: (onChange: () => void) => () => void,
      getSnapshot: () => T,
      getServerSnapshot: () => T
    ) => {
      latestHook = { subscribe, getSnapshot, getServerSnapshot };
      return getSnapshot();
    },
  };
});

interface GlobalWindowStub {
  window?: unknown;
  CustomEvent?: unknown;
}

describe('paramsStore.ts (pure Node)', () => {
  const originalWindow = (globalThis as GlobalWindowStub).window;
  const originalCustomEvent = (globalThis as GlobalWindowStub).CustomEvent;

  afterEach(() => {
    latestHook = null;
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

  function installWindowStub() {
    const target = new EventTarget();
    class NodeCustomEvent<T = unknown> extends Event {
      detail: T;
      constructor(type: string, init?: { detail: T }) {
        super(type);
        this.detail = init?.detail as T;
      }
    }
    const stub = {
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    };
    (globalThis as GlobalWindowStub).window = stub;
    (globalThis as GlobalWindowStub).CustomEvent = NodeCustomEvent;
    return stub;
  }

  it('safely handles SSR when window is undefined', () => {
    delete (globalThis as GlobalWindowStub).window;

    expect(() => setSharedSimulationParams(defaultParams)).not.toThrow();
    expect(() => setSharedPriceWindow(null)).not.toThrow();

    const paramsResult = useSharedSimulationParams(defaultParams);
    expect(paramsResult.general.horizon_years.value).toBe(
      defaultParams.general.horizon_years.value
    );
    expect(latestHook?.getServerSnapshot()).toEqual(defaultParams);
    latestHook?.subscribe(() => {})();

    const windowResult = useSharedPriceWindow();
    expect(windowResult).toBeNull();
    expect(latestHook?.getServerSnapshot()).toBeNull();
    latestHook?.subscribe(() => {})();
  });

  it('dispatches params changes and updates external store snapshots', () => {
    const win = installWindowStub();
    let eventCount = 0;
    win.addEventListener('rota:params-change', () => {
      eventCount++;
    });

    useSharedSimulationParams(defaultParams);
    let calls = 0;
    const unsub = latestHook?.subscribe(() => {
      calls++;
    });

    const updated = structuredClone(defaultParams);
    updated.vehicles.diesel.energy_price.value = 7.25;
    setSharedSimulationParams(updated);

    expect(eventCount).toBe(1);
    expect(calls).toBe(1);
    expect(
      (latestHook?.getSnapshot() as SimulationParameters).vehicles.diesel.energy_price
        .value
    ).toBe(7.25);

    unsub?.();
    setSharedSimulationParams(defaultParams);
    expect(calls).toBe(1);
  });

  it('dispatches price window updates and clears to null', () => {
    const win = installWindowStub();
    let eventCount = 0;
    win.addEventListener('rota:price-window-change', () => {
      eventCount++;
    });

    useSharedPriceWindow();
    let calls = 0;
    const unsub = latestHook?.subscribe(() => {
      calls++;
    });

    const windowPayload: ActivePriceWindow = {
      startWeek: '2025-W01',
      endWeek: '2025-W12',
      startDate: '2025-01-06',
      endDate: '2025-03-23',
      weeksCount: 12,
      label: 'Jan–Mar 2025',
    };
    setSharedPriceWindow(windowPayload);
    expect(eventCount).toBe(1);
    expect(calls).toBe(1);
    expect(latestHook?.getSnapshot()).toEqual(windowPayload);

    setSharedPriceWindow(null);
    expect(eventCount).toBe(2);
    expect(calls).toBe(2);
    expect(latestHook?.getSnapshot()).toBeNull();

    unsub?.();
  });

  it('dispatches fleet size updates and keeps SSR isolated', () => {
    delete (globalThis as GlobalWindowStub).window;
    expect(useSharedFleetSize(4)).toBe(4);
    expect(latestHook?.getServerSnapshot()).toBe(4);
    expect(() => setSharedFleetSize(10)).not.toThrow();
    expect(useSharedFleetSize(4)).toBe(4);
    expect(latestHook?.getServerSnapshot()).toBe(4);

    const win = installWindowStub();
    let eventCount = 0;
    win.addEventListener('rota:fleet-size-change', () => {
      eventCount++;
    });

    useSharedFleetSize(1);
    let calls = 0;
    const unsub = latestHook?.subscribe(() => {
      calls++;
    });

    setSharedFleetSize(25);
    expect(eventCount).toBe(1);
    expect(calls).toBe(1);
    expect(latestHook?.getSnapshot()).toBe(25);
    expect(useSharedFleetSize(1)).toBe(25);
    unsub?.();
  });
});
