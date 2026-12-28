import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrateLegacyPurchaseCostsInTransaction } from '../src/data/db/migrations/v15_vehicle_purchase_price.ts';

/** Minimal expo-sqlite compatible adapter over node:sqlite for migration tests. */
function createAdapter(db: DatabaseSync) {
  const normalize = (value: unknown): unknown[] => {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : [value];
  };

  return {
    async execAsync(sql: string): Promise<void> {
      db.exec(sql);
    },
    async runAsync(sql: string, value?: unknown): Promise<unknown> {
      return db.prepare(sql).run(...(normalize(value) as never[]));
    },
    async getAllAsync(sql: string, value?: unknown): Promise<unknown[]> {
      return db.prepare(sql).all(...(normalize(value) as never[]));
    },
    async getFirstAsync(sql: string, value?: unknown): Promise<unknown> {
      return db.prepare(sql).get(...(normalize(value) as never[])) ?? null;
    },
    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

test('importing an older backup migrates purchase costs into the vehicle profile', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE vehicles (id TEXT PRIMARY KEY, purchase_price REAL);
    CREATE TABLE vehicle_costs (id TEXT PRIMARY KEY, vehicle_id TEXT, category TEXT, amount REAL, date_ts INTEGER, notes TEXT, image_paths TEXT, created_at INTEGER);
    CREATE TABLE documents (id TEXT PRIMARY KEY, vehicle_id TEXT, owner_type TEXT, owner_id TEXT, title TEXT, category TEXT, date_ts INTEGER, notes TEXT, created_at INTEGER, updated_at INTEGER);
    CREATE TABLE document_pages (id TEXT PRIMARY KEY, document_id TEXT, path TEXT, sort_order INTEGER);
    CREATE TABLE payment_types (id TEXT PRIMARY KEY, name TEXT);

    INSERT INTO vehicles (id, purchase_price) VALUES ('v1', NULL), ('v2', 1000);
    INSERT INTO vehicle_costs VALUES
      ('c1', 'v1', 'purchase', 5000, 1000, 'Kaufpreis', '["img/a.enc"]', 1000),
      ('c2', 'v1', 'purchase', 500, 2000, NULL, '[]', 2000),
      ('c3', 'v1', 'insurance', 300, 3000, 'Versicherung', NULL, 3000);
    INSERT INTO documents VALUES ('d1', 'v1', 'cost', 'c1', 'Kaufvertrag', 'Vertrag', 1000, 'Scan', 1000, 1000);
    INSERT INTO document_pages VALUES ('p1', 'd1', 'img/b.enc', 0);
    INSERT INTO payment_types VALUES ('purchase', 'Kauf'), ('insurance', 'Versicherung');
  `);

  await migrateLegacyPurchaseCostsInTransaction(createAdapter(db) as never);

  // node:sqlite returns null-prototype objects; copy them for deep equality.
  const plain = (rows: unknown[]): Record<string, unknown>[] => rows.map((row) => ({ ...(row as Record<string, unknown>) }));

  const vehicles = plain(db.prepare('SELECT id, purchase_price FROM vehicles ORDER BY id;').all());
  assert.deepEqual(vehicles, [
    { id: 'v1', purchase_price: 5500 },
    { id: 'v2', purchase_price: 1000 }
  ]);

  const remainingCosts = plain(db.prepare('SELECT id FROM vehicle_costs ORDER BY id;').all());
  assert.deepEqual(remainingCosts, [{ id: 'c3' }]);

  const paymentTypes = plain(db.prepare('SELECT id FROM payment_types ORDER BY id;').all());
  assert.deepEqual(paymentTypes, [{ id: 'insurance' }]);

  const documents = db.prepare("SELECT * FROM documents WHERE owner_type = 'vehicle';").all() as {
    vehicle_id: string;
    owner_id: string;
    title: string;
    notes: string;
  }[];
  assert.equal(documents.length, 1);
  assert.equal(documents[0].vehicle_id, 'v1');
  assert.equal(documents[0].owner_id, 'v1');
  assert.equal(documents[0].title, 'Vehicle Purchase - migrated');
  assert.match(documents[0].notes, /Kaufpreis/);
  assert.match(documents[0].notes, /Kaufvertrag · Vertrag/);
  assert.match(documents[0].notes, /Scan/);

  const pages = plain(
    db
      .prepare(
        "SELECT path, sort_order FROM document_pages WHERE document_id = (SELECT id FROM documents WHERE owner_type = 'vehicle') ORDER BY sort_order;"
      )
      .all()
  );
  assert.deepEqual(pages, [
    { path: 'img/a.enc', sort_order: 0 },
    { path: 'img/b.enc', sort_order: 1 }
  ]);
});
