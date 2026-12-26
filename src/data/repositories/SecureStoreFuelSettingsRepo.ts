import * as SecureStore from 'expo-secure-store';
import {
  clampReminderHours,
  defaultFuelSettings,
  DEFAULT_REMINDER_HOURS,
  DEFAULT_REMINDER_TIME,
  DEFAULT_RETENTION_DAYS,
  type FuelReceiptRetentionDays,
  type FuelSettings
} from '@/domain/entities/FuelSettings';

const FUEL_SETTINGS_KEY = 'revloguum.fuelSettings';
const RETENTION_VALUES: FuelReceiptRetentionDays[] = [1, 7, 30, 90, null];

export class SecureStoreFuelSettingsRepo {
  async get(): Promise<FuelSettings> {
    const defaults = defaultFuelSettings();

    try {
      const raw = await SecureStore.getItemAsync(FUEL_SETTINGS_KEY);
      if (!raw) return defaults;

      const stored = JSON.parse(raw) as Partial<FuelSettings>;
      const storedRetention = stored.retentionDays === undefined ? DEFAULT_RETENTION_DAYS : stored.retentionDays;
      const retentionDays = RETENTION_VALUES.includes(storedRetention) ? storedRetention : DEFAULT_RETENTION_DAYS;
      const reminderHours =
        typeof stored.reminderHours === 'number' ? clampReminderHours(stored.reminderHours) : DEFAULT_REMINDER_HOURS;
      const reminderTime =
        typeof stored.reminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(stored.reminderTime)
          ? stored.reminderTime
          : DEFAULT_REMINDER_TIME;

      return {
        tapAction: stored.tapAction === 'modal' ? 'modal' : 'camera',
        holdAction: stored.holdAction === 'camera' ? 'camera' : 'modal',
        cameraOnStart: stored.cameraOnStart === true,
        reminderEnabled: stored.reminderEnabled !== false,
        reminderMode: stored.reminderMode === 'daily' ? 'daily' : 'afterCapture',
        reminderHours,
        reminderTime,
        retentionDays
      };
    } catch {
      return defaults;
    }
  }

  async save(settings: FuelSettings): Promise<void> {
    await SecureStore.setItemAsync(FUEL_SETTINGS_KEY, JSON.stringify(settings));
  }
}
