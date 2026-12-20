export type FuelButtonAction = 'camera' | 'modal';
export type FuelReminderMode = 'afterCapture' | 'daily';
export type FuelReceiptRetentionDays = 1 | 7 | 30 | 90 | null;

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
    reminderHours: 3,
    reminderTime: '18:00',
    retentionDays: 90
  };
}
