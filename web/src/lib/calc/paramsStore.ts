import { useSyncExternalStore } from 'react';
import type { ActivePriceWindow } from '../data/pricesHistory';
import type { SimulationParameters } from '../types/parameters';

const PARAMS_CHANGE_EVENT = 'rota:params-change';
const PRICE_WINDOW_CHANGE_EVENT = 'rota:price-window-change';
const FLEET_SIZE_CHANGE_EVENT = 'rota:fleet-size-change';

let currentSharedParams: SimulationParameters | null = null;
let currentSharedPriceWindow: ActivePriceWindow | null = null;
let currentSharedFleetSize: number | null = null;

/**
 * Publishes updated simulation parameters across Astro islands on the main scroll page.
 */
export function setSharedSimulationParams(params: SimulationParameters): void {
  currentSharedParams = params;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PARAMS_CHANGE_EVENT));
  }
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
    () => currentSharedParams ?? defaults,
    () => defaults
  );
}

/**
 * Publishes the active historical date/range selection from "Preços de Energia"
 * so `PriceHistoryChart` highlights the corresponding period.
 */
export function setSharedPriceWindow(windowSelection: ActivePriceWindow | null): void {
  currentSharedPriceWindow = windowSelection;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PRICE_WINDOW_CHANGE_EVENT));
  }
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
    () => currentSharedPriceWindow,
    () => null
  );
}

/**
 * Publishes the simulator fleet size so downstream sections (such as ESG) can inspect or
 * opt-in to sync with the active simulator fleet size.
 */
export function setSharedFleetSize(fleetSize: number): void {
  currentSharedFleetSize = fleetSize;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FLEET_SIZE_CHANGE_EVENT));
  }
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
    () => currentSharedFleetSize ?? defaultFleetSize,
    () => defaultFleetSize
  );
}
