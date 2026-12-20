import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import type { Vehicle } from '../domain/entities/Vehicle';
import { defaultFuelSettings, type FuelSettings } from '@/domain/entities/FuelSettings';

const READABILITY_MODE_KEY = 'revloguum.readabilityMode';
const ACTIVE_VEHICLE_KEY = 'revloguum.activeVehicleId';

interface AppState {
  isDbReady: boolean;
  arePrefsReady: boolean;
  activeVehicleId: string | null;
  vehicles: Vehicle[];
  areVehiclesReady: boolean;
  readabilityMode: boolean;
  fuelSettings: FuelSettings;

  setFuelSettings: (settings: FuelSettings) => void;
  setDbReady: (ready: boolean) => void;
  setVehicles: (vehicles: Vehicle[]) => void;
  setActiveVehicleId: (id: string | null) => void;
  setReadabilityMode: (enabled: boolean) => Promise<void>;
  hydratePreferences: () => Promise<void>;
  getActiveVehicle: () => Vehicle | null;
}

export const useAppStore = create<AppState>((set, get) => ({
  isDbReady: false,
  arePrefsReady: false,
  activeVehicleId: null,
  vehicles: [],
  areVehiclesReady: false,
  readabilityMode: false,
  fuelSettings: defaultFuelSettings(),

  setFuelSettings: (fuelSettings) => set({ fuelSettings }),
  setDbReady: (ready) => set({ isDbReady: ready }),

  setVehicles: (vehicles) => {
    const current = get().activeVehicleId;
    const stillExists = vehicles.some((b) => b.id === current);
    set({
      vehicles: vehicles,
      areVehiclesReady: true,
      activeVehicleId: stillExists ? current : vehicles.length > 0 ? vehicles[0].id : null
    });
    const activeVehicleId = stillExists ? current : vehicles.length > 0 ? vehicles[0].id : null;
    if (activeVehicleId) {
      void SecureStore.setItemAsync(ACTIVE_VEHICLE_KEY, activeVehicleId).catch(() => {});
    } else {
      void SecureStore.deleteItemAsync(ACTIVE_VEHICLE_KEY).catch(() => {});
    }
  },

  setActiveVehicleId: (id) => {
    set({ activeVehicleId: id });
    if (id) {
      void SecureStore.setItemAsync(ACTIVE_VEHICLE_KEY, id).catch(() => {});
    } else {
      void SecureStore.deleteItemAsync(ACTIVE_VEHICLE_KEY).catch(() => {});
    }
  },

  setReadabilityMode: async (enabled) => {
    set({ readabilityMode: enabled });
    try {
      await SecureStore.setItemAsync(READABILITY_MODE_KEY, enabled ? '1' : '0');
    } catch {}
  },

  hydratePreferences: async () => {
    try {
      const [storedReadability, storedActiveVehicleId] = await Promise.all([
        SecureStore.getItemAsync(READABILITY_MODE_KEY),
        SecureStore.getItemAsync(ACTIVE_VEHICLE_KEY)
      ]);
      set({ readabilityMode: storedReadability === '1', activeVehicleId: storedActiveVehicleId, arePrefsReady: true });
    } catch {
      set({ arePrefsReady: true });
    }
  },

  getActiveVehicle: () => {
    const { vehicles, activeVehicleId } = get();
    return vehicles.find((b) => b.id === activeVehicleId) ?? null;
  }
}));
