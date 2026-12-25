import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BackupRecordParser,
  decodeBackupRecord,
  encodeBackupRecord,
  isNewerBackupSchema,
  type BackupRecord
} from '../src/domain/services/backupRecordStream.ts';
import { BACKUP_TABLE_PAYLOAD_KEYS, classifyBackupTables } from '../src/domain/services/backupTables.ts';

function parseChunks(chunks: Uint8Array[]): Promise<BackupRecord[]> {
  const records: BackupRecord[] = [];
  const parser = new BackupRecordParser((record) => {
    records.push(record);
  });
  return (async () => {
    for (const chunk of chunks) await parser.write(chunk);
    await parser.end();
    return records;
  })();
}

test('roundtrip: meta, row, image and end records', async () => {
  const records: BackupRecord[] = [
    { type: 'meta', app: 'Revloguum', formatVersion: 1, exportedAt: 1234567890 },
    { type: 'row', table: 'vehicles', row: { id: 'v1', make: 'Honda', note: 'Grüße\naus der Garage' } },
    { type: 'image', key: 'vehicle_photo_v1', source: 'vehicle', location: 'Honda', data: 'aGVsbG8=' },
    { type: 'image-ref', key: 'cost_c1_0', source: 'cost', location: 'Insurance', id: '0123456789abcdef' },
    { type: 'end', counts: { vehicles: 1 } }
  ];

  const chunks = records.map((record) => encodeBackupRecord(record));
  assert.deepEqual(await parseChunks(chunks), records);
});

test('parser handles arbitrary chunk boundaries and multibyte characters', async () => {
  const records: BackupRecord[] = [
    { type: 'row', table: 'service_entries', row: { id: 's1', notes: 'Ölwechsel – 500 km später ✓' } },
    { type: 'row', table: 'vehicles', row: { id: 'v1', nickname: 'Büffel' } }
  ];
  const bytes = new Uint8Array(records.flatMap((record) => [...encodeBackupRecord(record)]));

  for (const chunkSize of [1, 2, 3, 7, 64]) {
    const chunks: Uint8Array[] = [];
    for (let offset = 0; offset < bytes.length; offset += chunkSize) chunks.push(bytes.slice(offset, offset + chunkSize));
    assert.deepEqual(await parseChunks(chunks), records, `chunk size ${chunkSize}`);
  }
});

test('parser accepts a final record without trailing newline', async () => {
  const record: BackupRecord = { type: 'end', counts: {} };
  const bytes = encodeBackupRecord(record);
  const withoutNewline = bytes.slice(0, bytes.length - 1);
  const parser = new BackupRecordParser(() => {});
  await parser.write(withoutNewline);
  await parser.end();
});

test('every known table roundtrips through the record stream', async () => {
  for (const table of Object.keys(BACKUP_TABLE_PAYLOAD_KEYS)) {
    const record: BackupRecord = { type: 'row', table, row: { id: `${table}-1`, value: 42 } };
    const parsed = await parseChunks([encodeBackupRecord(record)]);
    assert.deepEqual(parsed, [record], table);
  }
});

test('table classification reports unknown tables', () => {
  const result = classifyBackupTables([
    'vehicles',
    'document_pages',
    'open_fuel_receipts',
    'notification_settings',
    'sqlite_sequence',
    'mystery_table'
  ]);

  assert.deepEqual(result.exported, ['vehicles', 'document_pages']);
  assert.deepEqual(result.excluded, ['open_fuel_receipts', 'notification_settings', 'sqlite_sequence']);
  assert.deepEqual(result.unknown, ['mystery_table']);
});

test('meta carries the schema version and roundtrips', async () => {
  const record: BackupRecord = { type: 'meta', app: 'Revloguum', formatVersion: 1, exportedAt: 1, schemaVersion: 18 };
  const [parsed] = await parseChunks([encodeBackupRecord(record)]);
  assert.deepEqual(parsed, record);

  const withoutSchema = decodeBackupRecord('{"type":"meta","app":"Revloguum","formatVersion":1,"exportedAt":1}');
  assert.deepEqual(withoutSchema, { type: 'meta', app: 'Revloguum', formatVersion: 1, exportedAt: 1 });
});

test('backups from a newer schema are detected', () => {
  assert.equal(isNewerBackupSchema(19, 18), true);
  assert.equal(isNewerBackupSchema(18, 18), false);
  assert.equal(isNewerBackupSchema(17, 18), false);
  assert.equal(isNewerBackupSchema(undefined, 18), false);
});

test('rejects invalid records', () => {
  assert.throws(() => decodeBackupRecord('not json'));
  assert.throws(() => decodeBackupRecord('[]'));
  assert.throws(() => decodeBackupRecord('{"type":"nope"}'));
  assert.throws(() => decodeBackupRecord('{"type":"row","table":"","row":{}}'));
  assert.throws(() => decodeBackupRecord('{"type":"image","key":"k","source":"other","location":"x","data":"y"}'));
  assert.throws(() => decodeBackupRecord('{"type":"meta","app":"Revloguum"}'));
});
