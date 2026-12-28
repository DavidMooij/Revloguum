import type * as SQLite from 'expo-sqlite';

export async function migrateV17(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS km_updates (
      id          TEXT PRIMARY KEY NOT NULL,
      vehicle_id  TEXT NOT NULL,
      date_ts     INTEGER NOT NULL,
      odometer_km INTEGER NOT NULL,
      notes       TEXT,
      created_at  INTEGER NOT NULL,
      updated_at  INTEGER NOT NULL,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_km_updates_vehicle_date
      ON km_updates(vehicle_id, date_ts DESC);
    CREATE INDEX IF NOT EXISTS idx_km_updates_vehicle_odometer
      ON km_updates(vehicle_id, odometer_km DESC);
  `);
}
