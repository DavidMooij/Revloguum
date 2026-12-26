let held = false;

export function acquireBackupLock(): (() => void) | null {
  if (held) return null;
  held = true;
  let released = false;

  return () => {
    if (released) return;
    released = true;
    held = false;
  };
}

export function isBackupLockHeld(): boolean {
  return held;
}
