import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SQLiteTimelineRepo } from '../src/data/repositories/SQLiteTimelineRepo.ts';

function createAdapter(db: DatabaseSync) {
  return {
    async getAllAsync(sql: string, params: unknown[] = []): Promise<unknown[]> {
      return db.prepare(sql).all(...(params as never[]));
    }
  } as never;
}

function createDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE fuel_entries (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      odometer_km INTEGER NOT NULL,
      notes TEXT,
      cost REAL NOT NULL,
      liters REAL NOT NULL
    );
    CREATE TABLE service_entries (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      service_type_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      odometer_km INTEGER NOT NULL,
      cost REAL,
      notes TEXT,
      group_id TEXT
    );
    CREATE TABLE service_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      translation_key TEXT,
      icon TEXT
    );
    CREATE TABLE vehicle_costs (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      notes TEXT,
      kind TEXT
    );
    CREATE TABLE km_updates (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      odometer_km INTEGER NOT NULL,
      notes TEXT
    );
    INSERT INTO service_types VALUES ('st1', 'Oil', NULL, 'oil-can');
    INSERT INTO fuel_entries VALUES ('f1', 'v1', ${new Date(2026, 0, 20, 10).getTime()}, 12345, 'Fuel stop', 100, 10);
    INSERT INTO service_entries VALUES ('s1', 'v1', 'st1', ${new Date(2026, 0, 19, 9).getTime()}, 500, 200, 'Oil change', NULL);
    INSERT INTO vehicle_costs VALUES ('c1', 'v1', ${new Date(2026, 0, 18, 12).getTime()}, 50, 'insurance', 'Policy 2026', 'history');
    INSERT INTO km_updates VALUES ('k1', 'v1', ${new Date(2026, 0, 17, 8).getTime()}, 12000, 'Check');
  `);
  return db;
}

async function search(db: DatabaseSync, searchText: string): Promise<string[]> {
  const repo = new SQLiteTimelineRepo(createAdapter(db));
  const page = await repo.fetchPage({ vehicleId: 'v1', searchText, limit: 20 });
  return page.items.map((item) => `${item.type}:${item.id}`);
}

test('timeline search matches odometer values, including formatted input', async () => {
  const db = createDb();
  assert.deepEqual(await search(db, '12345'), ['fuel:f1']);
  assert.deepEqual(await search(db, "12'345"), ['fuel:f1']);
  assert.deepEqual(await search(db, '500'), ['service:s1']);
  assert.deepEqual(await search(db, '12000'), ['km:k1']);
});

test('timeline search matches local and ISO date formats', async () => {
  const db = createDb();
  assert.deepEqual(await search(db, '20.01.2026'), ['fuel:f1']);
  assert.deepEqual(await search(db, '19.01.2026'), ['service:s1']);
  assert.deepEqual(await search(db, '2026-01-18'), ['cost:c1']);
});
