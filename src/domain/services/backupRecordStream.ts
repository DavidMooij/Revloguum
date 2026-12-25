/**
 * Line-delimited JSON records inside the encrypted backup stream.
 * One record per line keeps memory bounded: rows and images are produced and
 * consumed one at a time instead of building a single large JSON payload.
 */

export const BACKUP_RECORD_APP = 'Revloguum';
export const BACKUP_RECORD_FORMAT_VERSION = 1;
export const BACKUP_RECORD_MAX_BYTES = 32 * 1024 * 1024;

export type BackupImageSource = 'vehicle' | 'service' | 'cost' | 'document';

export type BackupRecord =
  | { type: 'meta'; app: string; formatVersion: number; exportedAt: number; schemaVersion?: number }
  | { type: 'row'; table: string; row: Record<string, unknown> }
  | { type: 'image'; key: string; source: BackupImageSource; location: string; data: string }
  | { type: 'image-ref'; key: string; source: BackupImageSource; location: string; id: string }
  | { type: 'end'; counts: Record<string, number> };

const encoder = new TextEncoder();

/** A backup from a newer app version must be rejected before writing anything. */
export function isNewerBackupSchema(backupSchemaVersion: number | undefined, currentSchemaVersion: number): boolean {
  return typeof backupSchemaVersion === 'number' && Number.isFinite(backupSchemaVersion) && backupSchemaVersion > currentSchemaVersion;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function encodeBackupRecord(record: BackupRecord): Uint8Array {
  return encoder.encode(`${JSON.stringify(record)}\n`);
}

export function decodeBackupRecord(line: string): BackupRecord {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    throw new Error('Invalid backup record: not JSON');
  }

  if (!isRecord(value)) throw new Error('Invalid backup record: not an object');

  switch (value.type) {
    case 'meta': {
      if (typeof value.app !== 'string' || typeof value.formatVersion !== 'number' || typeof value.exportedAt !== 'number') {
        throw new Error('Invalid backup record: meta');
      }
      if (value.schemaVersion !== undefined && (typeof value.schemaVersion !== 'number' || !Number.isFinite(value.schemaVersion))) {
        throw new Error('Invalid backup record: meta');
      }
      return {
        type: 'meta',
        app: value.app,
        formatVersion: value.formatVersion,
        exportedAt: value.exportedAt,
        ...(value.schemaVersion !== undefined ? { schemaVersion: value.schemaVersion } : {})
      };
    }
    case 'row':
      if (typeof value.table !== 'string' || value.table.length === 0 || !isRecord(value.row)) {
        throw new Error('Invalid backup record: row');
      }
      return { type: 'row', table: value.table, row: value.row };
    case 'image':
      if (
        typeof value.key !== 'string' ||
        value.key.length === 0 ||
        (value.source !== 'vehicle' && value.source !== 'service' && value.source !== 'cost' && value.source !== 'document') ||
        typeof value.location !== 'string' ||
        typeof value.data !== 'string'
      ) {
        throw new Error('Invalid backup record: image');
      }
      return { type: 'image', key: value.key, source: value.source, location: value.location, data: value.data };
    case 'image-ref':
      if (
        typeof value.key !== 'string' ||
        value.key.length === 0 ||
        (value.source !== 'vehicle' && value.source !== 'service' && value.source !== 'cost' && value.source !== 'document') ||
        typeof value.location !== 'string' ||
        typeof value.id !== 'string' ||
        value.id.length === 0
      ) {
        throw new Error('Invalid backup record: image-ref');
      }
      return { type: 'image-ref', key: value.key, source: value.source, location: value.location, id: value.id };
    case 'end':
      if (!isRecord(value.counts)) throw new Error('Invalid backup record: end');
      return { type: 'end', counts: value.counts as Record<string, number> };
    default:
      throw new Error('Invalid backup record: unknown type');
  }
}

export class BackupRecordParser {
  onRecord: (record: BackupRecord) => Promise<void> | void;
  decoder: TextDecoder;
  remainder: string;

  constructor(onRecord: (record: BackupRecord) => Promise<void> | void) {
    this.onRecord = onRecord;
    this.decoder = new TextDecoder();
    this.remainder = '';
  }

  async write(chunk: Uint8Array): Promise<void> {
    this.remainder += this.decoder.decode(chunk, { stream: true });
    if (this.remainder.length > BACKUP_RECORD_MAX_BYTES) throw new Error('Invalid backup record: line too long');

    let newline = this.remainder.indexOf('\n');
    while (newline >= 0) {
      const line = this.remainder.slice(0, newline);
      this.remainder = this.remainder.slice(newline + 1);
      if (line.trim().length > 0) await this.onRecord(decodeBackupRecord(line));
      newline = this.remainder.indexOf('\n');
    }
  }

  async end(): Promise<void> {
    this.remainder += this.decoder.decode();
    if (this.remainder.trim().length > 0) {
      await this.onRecord(decodeBackupRecord(this.remainder));
    }
    this.remainder = '';
  }
}
