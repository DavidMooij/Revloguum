import { requireNativeModule } from 'expo-modules-core';

interface CancelSubscription {
  remove: () => void;
}

interface BackupServiceNativeModule {
  start: (title: string, body: string, cancelLabel: string) => boolean;
  update: (title: string, body: string) => void;
  stop: (title: string, body: string) => void;
  addListener: (event: 'onCancelRequested', listener: () => void) => CancelSubscription;
}

let nativeModule: BackupServiceNativeModule | null = null;
try {
  nativeModule = requireNativeModule<BackupServiceNativeModule>('BackupService');
} catch {
  nativeModule = null;
}

let cancelRequested = false;

export function isBackupCancelRequested(): boolean {
  return cancelRequested;
}

export function requestBackupCancel(): void {
  cancelRequested = true;
}

export function resetBackupCancelRequest(): void {
  cancelRequested = false;
}

export function subscribeBackupCancel(): CancelSubscription {
  cancelRequested = false;
  if (!nativeModule) return { remove: () => {} };

  return nativeModule.addListener('onCancelRequested', () => {
    cancelRequested = true;
  });
}

export function startBackupNotification(title: string, body: string, cancelLabel: string): void {
  try {
    nativeModule?.start(title, body, cancelLabel);
  } catch {}
}

export function updateBackupNotification(title: string, body: string): void {
  try {
    nativeModule?.update(title, body);
  } catch {}
}

export function stopBackupNotification(title: string, body: string): void {
  try {
    nativeModule?.stop(title, body);
  } catch {}
}
