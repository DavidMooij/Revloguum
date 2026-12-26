export type FuelButtonAction = 'camera' | 'modal';
export type FuelReminderMode = 'afterCapture' | 'daily';
export type FuelReceiptRetentionDays = 1 | 7 | 30 | 90 | null;

export const MIN_REMINDER_HOURS = 1;
export const MAX_REMINDER_HOURS = 168;
export const DEFAULT_REMINDER_HOURS = 3;
export const DEFAULT_REMINDER_TIME = '18:00';
export const DEFAULT_RETENTION_DAYS: FuelReceiptRetentionDays = 90;

export function clampReminderHours(value: number): number {
  return Math.min(MAX_REMINDER_HOURS, Math.max(MIN_REMINDER_HOURS, Math.round(value)));
}

export interface FuelSettings {
  tapAction: FuelButtonAction;
  holdAction: FuelButtonAction;
  cameraOnStart: boolean;
  reminderEnabled: boolean;
  reminderMode: FuelReminderMode;
  reminderHours: number;
  reminderTime: string;
  retentionDays: FuelReceiptRetentionDays;
}

export function defaultFuelSettings(): FuelSettings {
  return {
    tapAction: 'camera',
    holdAction: 'modal',
    cameraOnStart: false,
    reminderEnabled: true,
    reminderMode: 'afterCapture',
    reminderHours: DEFAULT_REMINDER_HOURS,
    reminderTime: DEFAULT_REMINDER_TIME,
    retentionDays: DEFAULT_RETENTION_DAYS
  };
}
