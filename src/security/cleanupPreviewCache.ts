import * as FileSystem from 'expo-file-system/legacy';

const TEMP_PREFIXES = ['revloguum_preview_', 'revloguum-import-', 'revloguum_restore_'];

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
  } catch {}
}
