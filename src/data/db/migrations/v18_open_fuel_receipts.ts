import type * as SQLite from 'expo-sqlite';

export async function migrateV18(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS open_fuel_receipts (
      id TEXT PRIMARY KEY NOT NULL,
      vehicle_id TEXT NOT NULL,
      captured_at INTEGER NOT NULL,
      photo_paths TEXT NOT NULL,
      notification_id TEXT,
      reminder_opened_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_open_fuel_receipts_vehicle_captured
      ON open_fuel_receipts(vehicle_id, captured_at);

    CREATE INDEX IF NOT EXISTS idx_open_fuel_receipts_captured
      ON open_fuel_receipts(captured_at);
  `);
}
