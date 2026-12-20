import type * as SQLite from 'expo-sqlite';

export async function migrateV16(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.runAsync('ALTER TABLE vehicles RENAME COLUMN default_tank_liters TO tank_capacity_liters;');
}