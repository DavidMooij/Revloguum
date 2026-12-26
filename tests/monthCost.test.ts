import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SQLiteVehicleCostRepo } from '../src/data/repositories/SQLiteVehicleCostRepo.ts';

function createAdapter(db: DatabaseSync) {
  return {
    async getFirstAsync(sql: string, params: unknown[] = []): Promise<unknown> {
      return db.prepare(sql).get(...(params as never[])) ?? null;
    }
  } as never;
}

test('monthly total includes fuel, services and other history costs inside the range only', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE fuel_entries (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      cost REAL NOT NULL
    );
    CREATE TABLE service_entries (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      cost REAL
    );
    CREATE TABLE vehicle_costs (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      kind TEXT,
      date_ts INTEGER NOT NULL,
      amount REAL NOT NULL
    );
  `);

  const start = new Date(2026, 11, 1).getTime();
  const end = new Date(2027, 0, 1).getTime();

  db.exec(`
    INSERT INTO fuel_entries VALUES
      ('f1', 'v1', ${start + 10}, 100),
      ('f2', 'v1', ${end + 10}, 999),
      ('f3', 'v2', ${start + 10}, 888);
    INSERT INTO service_entries VALUES
      ('s1', 'v1', ${start + 20}, 50),
      ('s2', 'v1', ${start + 30}, NULL),
      ('s3', 'v1', ${end + 20}, 777);
    INSERT INTO vehicle_costs VALUES
      ('c1', 'v1', 'history', ${start + 40}, 25),
      ('c2', 'v1', 'interval', ${start + 40}, 500),
      ('c3', 'v1', 'history', ${end + 40}, 666),
      ('c4', 'v2', 'history', ${start + 40}, 555);
  `);

  const repo = new SQLiteVehicleCostRepo(createAdapter(db));
  assert.equal(await repo.getTotalCostBetween('v1', start, end), 175);
});
