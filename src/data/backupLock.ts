let held = false;

/**
 * Shared lock for every backup writer (manual export, auto-backup, scheduled
 * runs). Returns a release function, or null when another run is active.
 */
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
