import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { validateOdometerInTimeline, type OdometerTimelineBounds } from '../src/domain/services/odometerTimeline.ts';
import { SQLiteOdometerTimelineRepo } from '../src/data/repositories/SQLiteOdometerTimelineRepo.ts';

function createAdapter(db: DatabaseSync) {
  return {
    async getFirstAsync(sql: string, params: unknown[] = []): Promise<unknown> {
      return db.prepare(sql).get(...(params as never[])) ?? null;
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
      odometer_km INTEGER NOT NULL
    );
    CREATE TABLE service_entries (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      date_ts INTEGER NOT NULL,
      odometer_km INTEGER NOT NULL
    );
  `);
  return db;
}

const day = (month: number, dayOfMonth: number, hour = 10) => new Date(2026, month - 1, dayOfMonth, hour, 0, 0, 0).getTime();

test('validateOdometerInTimeline returns the conflicting entry metadata', () => {
  const bounds: OdometerTimelineBounds = {
    previous: { odometerKm: 400, dateTs: day(1, 18), source: 'fuel' },
    next: { odometerKm: 500, dateTs: day(1, 20), source: 'service' }
  };

  const below = validateOdometerInTimeline(300, bounds);
  assert.deepEqual(below, {
    kind: 'belowPrevious',
    boundaryKm: 400,
    odometerKm: 400,
    dateTs: day(1, 18),
    source: 'fuel'
  });

  const above = validateOdometerInTimeline(600, bounds);
  assert.deepEqual(above, {
    kind: 'aboveNext',
    boundaryKm: 500,
    odometerKm: 500,
    dateTs: day(1, 20),
    source: 'service'
  });

  assert.equal(validateOdometerInTimeline(450, bounds), null);
});

test('SQLiteOdometerTimelineRepo returns source, date and value of the previous/next boundary', async () => {
  const db = createDb();
  db.prepare('INSERT INTO service_entries VALUES (?,?,?,?)').run('s1', 'v1', day(1, 20), 500);
  db.prepare('INSERT INTO fuel_entries VALUES (?,?,?,?)').run('f1', 'v1', day(1, 18), 400);

  const repo = new SQLiteOdometerTimelineRepo(createAdapter(db));
  const bounds = await repo.getBounds('v1', day(1, 19));

  assert.deepEqual(bounds, {
    previous: { odometerKm: 400, dateTs: day(1, 18), source: 'fuel' },
    next: { odometerKm: 500, dateTs: day(1, 20), source: 'service' }
  });

  const excluded = await repo.getBounds('v1', day(1, 19), ['s1']);
  assert.deepEqual(excluded, {
    previous: { odometerKm: 400, dateTs: day(1, 18), source: 'fuel' },
    next: null
  });
});

test('SQLiteOdometerTimelineRepo ignores entries on the same day as the new entry', async () => {
  const db = createDb();
  db.prepare('INSERT INTO fuel_entries VALUES (?,?,?,?)').run('f1', 'v1', day(1, 19), 600);
  db.prepare('INSERT INTO service_entries VALUES (?,?,?,?)').run('s1', 'v1', day(1, 20), 500);

  const repo = new SQLiteOdometerTimelineRepo(createAdapter(db));
  const bounds = await repo.getBounds('v1', day(1, 19));

  assert.deepEqual(bounds, {
    previous: null,
    next: { odometerKm: 500, dateTs: day(1, 20), source: 'service' }
  });
});
