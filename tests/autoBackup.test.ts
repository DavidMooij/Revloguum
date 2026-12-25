import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  backupKeyId,
  buildManifest,
  dbBackupsToDelete,
  diffBackupImages,
  imageFileKeyId,
  imageFileName,
  imageId,
  isAutoBackupDue,
  isAutoBackupTooOld,
  shouldRetryAutoBackup,
  shouldRunAutoBackup
} from '../src/domain/services/autoBackup.ts';
import { defaultAutoBackupSettings } from '../src/domain/entities/AutoBackupSettings.ts';
import { acquireBackupLock } from '../src/data/backupLock.ts';

const configured = {
  ...defaultAutoBackupSettings(),
  enabled: true,
  folderUri: 'content://folder',
  saltHex: 'ab'.repeat(32),
  keyId: backupKeyId('ab'.repeat(32), 650000)
};

test('due after one interval, not before', () => {
  const base = { ...configured, interval: 'daily' as const, lastSuccessAt: 1000 };
  assert.equal(isAutoBackupDue(base, 1000 + 86400000 - 1), false);
  assert.equal(isAutoBackupDue(base, 1000 + 86400000), true);
  assert.equal(isAutoBackupDue({ ...base, enabled: false }, 1000 + 86400000), false);
  assert.equal(isAutoBackupDue({ ...base, folderUri: null }, 1000 + 86400000), false);
});

test('never backed up is due immediately', () => {
  assert.equal(isAutoBackupDue({ ...configured, lastSuccessAt: null }), true);
});

test('too-old warning uses two intervals', () => {
  const base = { ...configured, interval: 'weekly' as const, lastSuccessAt: 0 };
  assert.equal(isAutoBackupTooOld(base, 2 * 7 * 86400000), false);
  assert.equal(isAutoBackupTooOld(base, 2 * 7 * 86400000 + 1), true);
});

test('only one retry after a failure', () => {
  assert.equal(shouldRetryAutoBackup({ ...configured, failureCount: 0 }), false);
  assert.equal(shouldRetryAutoBackup({ ...configured, failureCount: 1 }), true);
  assert.equal(shouldRetryAutoBackup({ ...configured, failureCount: 2 }), false);
  assert.equal(shouldRunAutoBackup({ ...configured, failureCount: 1, lastSuccessAt: Date.now() }), true);
});

const NOW = new Date(2026, 0, 31, 12, 0).getTime();

test('rotation keeps all daily files of the last 30 days', () => {
  const names = [
    'revloguum-db-20260130-100000.rvlg',
    'revloguum-db-20260102-100000.rvlg',
    'revloguum-db-20260101-100000.rvlg',
    'manifest.rvlgm',
    'images/abc.rvlgimg'
  ];
  // 2026-01-01 is exactly 30 days before 2026-01-31 and still kept.
  assert.deepEqual(dbBackupsToDelete(names, NOW), []);
});

test('a rarely opened app keeps at least the newest 3 backups', () => {
  const names = [
    'revloguum-db-20260105-100000.rvlg',
    'revloguum-db-20260104-100000.rvlg',
    'revloguum-db-20260103-100000.rvlg',
    'revloguum-db-20260102-100000.rvlg',
    'revloguum-db-20260101-100000.rvlg'
  ];
  // 2026-03-01: everything is older than 30 days, so only the newest 3 stay.
  assert.deepEqual(dbBackupsToDelete(names, new Date(2026, 2, 1).getTime()), [
    'revloguum-db-20260102-100000.rvlg',
    'revloguum-db-20260101-100000.rvlg'
  ]);
});

test('rotation keeps one file per day and never deletes the newest backup', () => {
  const names = ['revloguum-db-20260130-180000.rvlg', 'revloguum-db-20260130-090000.rvlg', 'revloguum-db-20260129-100000.rvlg'];
  const toDelete = dbBackupsToDelete(names, NOW);
  assert.deepEqual(toDelete, ['revloguum-db-20260130-090000.rvlg']);
  assert.equal(toDelete.includes('revloguum-db-20260130-180000.rvlg'), false);
});

test('image IDs are stable for the same path and size', () => {
  const first = imageId('revloguum_images/1_ab.enc', 1234);
  assert.equal(first, imageId('revloguum_images/1_ab.enc', 1234));
  assert.notEqual(first, imageId('revloguum_images/1_ab.enc', 1235));
  assert.notEqual(first, imageId('revloguum_images/2_ab.enc', 1234));
  assert.match(first, /^[0-9a-f]{16}$/);
  assert.equal(imageFileName(first), `${first}.rvlgimg`);
});

test('manifest diff: missing images are written', () => {
  const current = [{ id: 'a', path: 'p/a', size: 1 }];
  assert.deepEqual(diffBackupImages([], current, 'key1'), { toWrite: current, toDelete: [] });
});

test('manifest diff: deleted images are removed', () => {
  const manifest = [{ id: 'gone', size: 1, keyId: 'key1' }];
  assert.deepEqual(diffBackupImages(manifest, [], 'key1'), { toWrite: [], toDelete: ['gone'] });
});

test('manifest diff: key change rewrites every image', () => {
  const manifest = [
    { id: 'a', size: 1, keyId: 'old' },
    { id: 'b', size: 2, keyId: 'old' }
  ];
  const current = [
    { id: 'a', path: 'p/a', size: 1 },
    { id: 'b', path: 'p/b', size: 2 }
  ];
  assert.deepEqual(diffBackupImages(manifest, current, 'new'), { toWrite: current, toDelete: [] });
  assert.deepEqual(diffBackupImages(manifest, current, 'old'), { toWrite: [], toDelete: [] });
});

test('key ID changes with salt or iterations', () => {
  const salt = '01'.repeat(32);
  assert.equal(backupKeyId(salt, 650000), backupKeyId(salt, 650000));
  assert.notEqual(backupKeyId(salt, 650000), backupKeyId('02'.repeat(32), 650000));
  assert.notEqual(backupKeyId(salt, 650000), backupKeyId(salt, 100000));
});

test('shared lock prevents a second concurrent run', () => {
  const release = acquireBackupLock();
  assert.ok(release);
  assert.equal(acquireBackupLock(), null);
  release?.();
  const second = acquireBackupLock();
  assert.ok(second);
  second?.();
});

test('manifest records every current image with the key ID', () => {
  const manifest = buildManifest([{ id: 'a', path: 'p/a', size: 3 }], 'key1', 42);
  assert.deepEqual(manifest, { version: 1, createdAt: 42, keyId: 'key1', images: [{ id: 'a', size: 3, keyId: 'key1' }] });
});

test('image files are namespaced per key generation', () => {
  const id = '0123456789abcdef';
  const keyId = 'fedcba9876543210';
  assert.equal(imageFileName(id, keyId), `${keyId}_${id}.rvlgimg`);
  assert.equal(imageFileKeyId(imageFileName(id, keyId)), keyId);
  assert.equal(imageFileKeyId(imageFileName(id)), null);
});

test('never-backed-up auto backup retries once, then waits for the interval', () => {
  const base = { ...configured, lastSuccessAt: null, lastAttemptAt: null };
  assert.equal(isAutoBackupDue(base), true);
  assert.equal(
    isAutoBackupDue({ ...base, failureCount: 1, lastAttemptAt: NOW - 1 }, NOW),
    false
  );
  assert.equal(
    shouldRunAutoBackup({ ...base, failureCount: 1, lastAttemptAt: NOW - 1 }, NOW),
    true
  );
  assert.equal(
    shouldRunAutoBackup({ ...base, failureCount: 2, lastAttemptAt: NOW - 1 }, NOW),
    false
  );
  assert.equal(
    isAutoBackupDue({ ...base, failureCount: 2, lastAttemptAt: NOW - 7 * 86400000 }, NOW),
    true
  );
});

test('never-backed-up auto backup is not flagged as too old', () => {
  assert.equal(isAutoBackupTooOld({ ...configured, lastSuccessAt: null }), false);
});
