import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SQLiteServiceTypeRepo } from '../src/data/repositories/SQLiteServiceTypeRepo.ts';
import { ServiceTypeInUseError } from '../src/domain/repositories/IServiceTypeRepo.ts';

function createAdapter(db: DatabaseSync) {
  const normalize = (params: unknown): unknown[] => {
    if (params === undefined || params === null) return [];
    return Array.isArray(params) ? params : [params];
  };

  return {
    async runAsync(sql: string, params?: unknown): Promise<unknown> {
      return db.prepare(sql).run(...(normalize(params) as never[]));
    },
    async getFirstAsync(sql: string, params?: unknown): Promise<unknown> {
      return db.prepare(sql).get(...(normalize(params) as never[])) ?? null;
    },
    async getAllAsync(sql: string, params?: unknown): Promise<unknown[]> {
      return db.prepare(sql).all(...(normalize(params) as never[]));
    }
  } as never;
}

function createDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE service_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      translation_key TEXT,
      icon TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE service_entries (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      service_type_id TEXT NOT NULL,
      FOREIGN KEY (service_type_id) REFERENCES service_types(id) ON DELETE RESTRICT
    );
    CREATE TABLE vehicles (
      id TEXT PRIMARY KEY,
      service_intervals TEXT
    );
  `);
  db.exec(`
    INSERT INTO service_types (id, name, icon, is_system, sort_order, created_at) VALUES
      ('used-entry', 'Used entry', 'wrench', 0, 0, 1),
      ('used-interval', 'Used interval', 'wrench', 0, 1, 1),
      ('unused', 'Unused', 'wrench', 0, 2, 1),
      ('sys_oil', 'Oil', 'oil-can', 1, 3, 1);
    INSERT INTO service_entries (id, vehicle_id, service_type_id) VALUES ('e1', 'v1', 'used-entry');
    INSERT INTO vehicles (id, service_intervals) VALUES ('v1', '[{"serviceTypeId":"used-interval","intervalKm":10000}]');
  `);
  return db;
}

test('a service type used by an entry cannot be deleted', async () => {
  const db = createDb();
  const repo = new SQLiteServiceTypeRepo(createAdapter(db));

  await assert.rejects(() => repo.delete('used-entry'), ServiceTypeInUseError);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM service_types WHERE id = 'used-entry'").get() as { c: number }).c, 1);
});

test('a service type used by a service interval cannot be deleted', async () => {
  const db = createDb();
  const repo = new SQLiteServiceTypeRepo(createAdapter(db));

  await assert.rejects(() => repo.delete('used-interval'), ServiceTypeInUseError);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM service_types WHERE id = 'used-interval'").get() as { c: number }).c, 1);
});

test('an unused custom service type is deleted', async () => {
  const db = createDb();
  const repo = new SQLiteServiceTypeRepo(createAdapter(db));

  await repo.delete('unused');
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM service_types WHERE id = 'unused'").get() as { c: number }).c, 0);
});

test('system service types are not deleted', async () => {
  const db = createDb();
  const repo = new SQLiteServiceTypeRepo(createAdapter(db));

  await repo.delete('sys_oil');
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM service_types WHERE id = 'sys_oil'").get() as { c: number }).c, 1);
});
