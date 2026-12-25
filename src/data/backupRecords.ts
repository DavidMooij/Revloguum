import type * as SQLite from 'expo-sqlite';
import type { BackupStreamWriter } from '@/domain/services/backupStreamFormat';
import { BACKUP_RECORD_APP, BACKUP_RECORD_FORMAT_VERSION, encodeBackupRecord } from '@/domain/services/backupRecordStream';
import { BACKUP_TABLE_PAYLOAD_KEYS, isSystemTable } from '@/domain/services/backupTables';
import { formatDate } from '@/utils/date';

export type BackupImageSource = 'vehicle' | 'service' | 'cost' | 'document';

export interface BackupImageReference {
  key: string;
  source: BackupImageSource;
  location: string;
  path: string;
}

/** Decides how an image is stored: inline data or a reference into the backup folder. */
export type BackupImageHandler = (image: BackupImageReference) => Promise<void>;

function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function parseImagePaths(value: unknown): string[] {
  let paths = value;
  if (typeof paths === 'string') {
    try {
      paths = JSON.parse(paths);
    } catch {
      return [];
    }
  }
  return Array.isArray(paths) ? paths.filter((path): path is string => typeof path === 'string') : [];
}

function cleanLocation(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return value.replace(/\s+/g, ' ').trim().slice(0, 64);
}

function recordLocation(label: unknown, fallback: string, record: any): string {
  const base = cleanLocation(label, fallback);
  const dateTs = record.date_ts ?? record.dateTs;
  return typeof dateTs === 'number' && Number.isFinite(dateTs) ? `${base} · ${formatDate(dateTs)}` : base;
}

/**
 * Streams every user table as row records and hands image references to the
 * caller. Used by the single-file export (inline images) and auto-backup
 * (images stored as separate files in the backup folder).
 */
export async function writeDatabaseRecords(
  db: SQLite.SQLiteDatabase,
  writer: BackupStreamWriter,
  writeImage: BackupImageHandler
): Promise<Record<string, number>> {
  const schemaRow = await db.getFirstAsync<{ version: number }>('SELECT version FROM schema_version LIMIT 1;');

  await writer.write(
    encodeBackupRecord({
      type: 'meta',
      app: BACKUP_RECORD_APP,
      formatVersion: BACKUP_RECORD_FORMAT_VERSION,
      exportedAt: Date.now(),
      schemaVersion: schemaRow?.version
    })
  );

  const [serviceTypes, documents] = await Promise.all([
    db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM service_types;'),
    db.getAllAsync<{ id: string; title: string }>('SELECT id, title FROM documents;')
  ]);
  const serviceTypeNames = new Map(serviceTypes.map((row) => [row.id, row.name]));
  const documentTitles = new Map(documents.map((row) => [row.id, row.title]));

  const tableRows = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
  );
  const tablesToExport = tableRows
    .map((row) => row.name)
    .filter((name) => !isSystemTable(name) && Object.prototype.hasOwnProperty.call(BACKUP_TABLE_PAYLOAD_KEYS, name));
  const counts: Record<string, number> = {};

  for (const table of tablesToExport) {
    counts[table] = 0;
    for await (const row of db.getEachAsync<Record<string, unknown>>(`SELECT * FROM ${quoteIdentifier(table)};`, [])) {
      counts[table] += 1;
      await writer.write(encodeBackupRecord({ type: 'row', table, row }));
      await writeRowImages(table, row, writeImage, serviceTypeNames, documentTitles);
    }
  }

  await writer.write(encodeBackupRecord({ type: 'end', counts }));
  return counts;
}

async function writeRowImages(
  table: string,
  row: Record<string, unknown>,
  writeImage: BackupImageHandler,
  serviceTypeNames: Map<string, string>,
  documentTitles: Map<string, string>
): Promise<void> {
  if (table === 'vehicles') {
    const photoPath = typeof row.photo_path === 'string' ? row.photo_path : null;
    if (!photoPath) return;
    const vehicleName = String(row.nickname || [row.make, row.model].filter(Boolean).join(' '));
    await writeImage({
      key: `vehicle_photo_${row.id}`,
      source: 'vehicle',
      location: cleanLocation(vehicleName, String(row.id ?? 'vehicle')),
      path: photoPath
    });
    return;
  }

  if (table === 'service_entries') {
    const serviceTypeId = String(row.service_type_id ?? '');
    const label = recordLocation(serviceTypeNames.get(serviceTypeId) ?? serviceTypeId, String(row.id ?? 'service'), row);
    const paths = parseImagePaths(row.image_paths);
    for (let index = 0; index < paths.length; index++) {
      await writeImage({ key: `${row.id}_${index}`, source: 'service', location: `${label} #${index + 1}`, path: paths[index] });
    }
    return;
  }

  if (table === 'vehicle_costs') {
    const label = recordLocation(row.category, String(row.id ?? 'cost'), row);
    const paths = parseImagePaths(row.image_paths);
    for (let index = 0; index < paths.length; index++) {
      await writeImage({ key: `cost_${row.id}_${index}`, source: 'cost', location: `${label} #${index + 1}`, path: paths[index] });
    }
    return;
  }

  if (table === 'document_pages' && typeof row.path === 'string') {
    const documentId = String(row.document_id ?? '');
    const pageIndex = typeof row.sort_order === 'number' ? row.sort_order + 1 : 1;
    await writeImage({
      key: `document_page_${row.id}`,
      source: 'document',
      location: `${cleanLocation(documentTitles.get(documentId), documentId || 'document')} #${pageIndex}`,
      path: row.path
    });
  }
}
