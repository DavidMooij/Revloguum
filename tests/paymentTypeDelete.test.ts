import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SQLitePaymentTypeRepo } from '../src/data/repositories/SQLitePaymentTypeRepo.ts';
import { PaymentTypeInUseError } from '../src/domain/repositories/IPaymentTypeRepo.ts';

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
    }
  } as never;
}

function createDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE payment_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      translation_key TEXT,
      icon TEXT NOT NULL DEFAULT 'receipt',
      is_system INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE vehicle_costs (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'history',
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      date_ts INTEGER NOT NULL
    );
    INSERT INTO payment_types (id, name, icon, is_system, sort_order, created_at) VALUES
      ('used-cost', 'Used cost', 'receipt', 0, 0, 1),
      ('used-interval', 'Used interval', 'receipt', 0, 1, 1),
      ('unused', 'Unused', 'receipt', 0, 2, 1),
      ('insurance', 'Insurance', 'shield-alt', 1, 3, 1);
    INSERT INTO vehicle_costs (id, vehicle_id, kind, category, amount, date_ts) VALUES
      ('c1', 'v1', 'history', 'used-cost', 100, 1),
      ('i1', 'v1', 'interval', 'used-interval', 50, 1);
  `);
  return db;
}

test('a payment type used by a cost cannot be deleted', async () => {
  const db = createDb();
  const repo = new SQLitePaymentTypeRepo(createAdapter(db));

  await assert.rejects(() => repo.delete('used-cost'), PaymentTypeInUseError);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM payment_types WHERE id = 'used-cost'").get() as { c: number }).c, 1);
});

test('a payment type used by a payment interval cannot be deleted', async () => {
  const db = createDb();
  const repo = new SQLitePaymentTypeRepo(createAdapter(db));

  await assert.rejects(() => repo.delete('used-interval'), PaymentTypeInUseError);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM payment_types WHERE id = 'used-interval'").get() as { c: number }).c, 1);
});

test('an unused custom payment type is deleted', async () => {
  const db = createDb();
  const repo = new SQLitePaymentTypeRepo(createAdapter(db));

  await repo.delete('unused');
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM payment_types WHERE id = 'unused'").get() as { c: number }).c, 0);
});

test('system payment types are not deleted', async () => {
  const db = createDb();
  const repo = new SQLitePaymentTypeRepo(createAdapter(db));

  await repo.delete('insurance');
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM payment_types WHERE id = 'insurance'").get() as { c: number }).c, 1);
});
