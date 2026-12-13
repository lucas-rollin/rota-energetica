import { useSyncExternalStore } from 'react';
import type { ActivePriceWindow } from '../data/pricesHistory';
import type { SimulationParameters } from '../types/parameters';

const PARAMS_CHANGE_EVENT = 'rota:params-change';
const PRICE_WINDOW_CHANGE_EVENT = 'rota:price-window-change';
const FLEET_SIZE_CHANGE_EVENT = 'rota:fleet-size-change';

const PARAMS_STORE_KEY = Symbol.for('rota.paramsStore');

interface SharedParamsStore {
  params: SimulationParameters | null;
  priceWindow: ActivePriceWindow | null;
  fleetSize: number | null;
}

type WindowWithStore = Window & {
  [PARAMS_STORE_KEY]?: SharedParamsStore;
};

function getClientStore(): SharedParamsStore | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithStore;
  if (!win[PARAMS_STORE_KEY]) {
    win[PARAMS_STORE_KEY] = {
      params: null,
      priceWindow: null,
      fleetSize: null,
    };
  }
  return win[PARAMS_STORE_KEY];
}

/**
 * Publishes updated simulation parameters across Astro islands on the main scroll page.
 */
export function setSharedSimulationParams(params: SimulationParameters): void {
  const store = getClientStore();
  if (!store) return;
  store.params = params;
  window.dispatchEvent(new CustomEvent(PARAMS_CHANGE_EVENT));
}

function subscribeParams(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(PARAMS_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener(PARAMS_CHANGE_EVENT, callback);
  };
}

/**
 * Subscribes to live parameter edits made in the main Simulator island,
 * falling back to build-time `defaults` during SSR or standalone route visits.
 */
export function useSharedSimulationParams(
  defaults: SimulationParameters
): SimulationParameters;
export function useSharedSimulationParams(
  defaults?: SimulationParameters
): SimulationParameters | undefined;
export function useSharedSimulationParams(
  defaults?: SimulationParameters
): SimulationParameters | undefined {
  return useSyncExternalStore(
    subscribeParams,
    () => getClientStore()?.params ?? defaults,
    () => defaults
  );
}

/**
 * Publishes the active historical date/range selection from "Preços de Energia"
 * so `PriceHistoryChart` highlights the corresponding period.
 */
export function setSharedPriceWindow(windowSelection: ActivePriceWindow | null): void {
  const store = getClientStore();
  if (!store) return;
  store.priceWindow = windowSelection;
  window.dispatchEvent(new CustomEvent(PRICE_WINDOW_CHANGE_EVENT));
}

function subscribePriceWindow(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(PRICE_WINDOW_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener(PRICE_WINDOW_CHANGE_EVENT, callback);
  };
}

/**
 * Subscribes to the active historical price window selected in the Simulator sidebar.
 */
export function useSharedPriceWindow(): ActivePriceWindow | null {
  return useSyncExternalStore(
    subscribePriceWindow,
    () => getClientStore()?.priceWindow ?? null,
    () => null
  );
}

/**
 * Publishes the simulator fleet size so downstream sections (such as ESG) can inspect or
 * opt-in to sync with the active simulator fleet size.
 */
export function setSharedFleetSize(fleetSize: number): void {
  const store = getClientStore();
  if (!store) return;
  store.fleetSize = fleetSize;
  window.dispatchEvent(new CustomEvent(FLEET_SIZE_CHANGE_EVENT));
}

function subscribeFleetSize(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(FLEET_SIZE_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener(FLEET_SIZE_CHANGE_EVENT, callback);
  };
}

/**
 * Subscribes to the live fleet size edited in the Simulator sidebar.
 */
export function useSharedFleetSize(defaultFleetSize = 1): number {
  return useSyncExternalStore(
    subscribeFleetSize,
    () => getClientStore()?.fleetSize ?? defaultFleetSize,
    () => defaultFleetSize
  );
}
