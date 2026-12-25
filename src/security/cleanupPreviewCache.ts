import * as FileSystem from 'expo-file-system/legacy';

const TEMP_PREFIXES = ['revloguum_preview_', 'revloguum-import-', 'revloguum_restore_'];

/**
 * Removes decrypted image previews and interrupted import/restore temp files
 * from the cache directory. Runs at app start and, when no backup is running,
 * when the app goes to the background so plaintext copies do not stay on disk.
 */
export async function cleanupDecryptedPreviews(): Promise<void> {
  try {
    const cacheDirectory = FileSystem.cacheDirectory;
    if (!cacheDirectory) return;

    const names = await FileSystem.readDirectoryAsync(cacheDirectory);
    await Promise.all(
      names
        .filter((name) => TEMP_PREFIXES.some((prefix) => name.startsWith(prefix)))
        .map((name) => FileSystem.deleteAsync(`${cacheDirectory}${name}`, { idempotent: true }).catch(() => {}))
    );
  } catch {
    // Cache cleanup must never block the app.
  }
}
