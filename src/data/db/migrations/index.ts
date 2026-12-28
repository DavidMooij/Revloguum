import type * as SQLite from 'expo-sqlite';
import { migrateV1 } from './v1_initial';
import { seedSystemServiceTypes } from '../seeds/serviceTypes';
import { migrateV2 } from './v2_images';
import { migrateV3 } from './v3_costs_fuel';
import { migrateV4 } from './v4_fuel_defaults';
import { migrateV5 } from './v5_vehicle_type';
import { migrateV6 } from './v6_serviceTypeTranslationKey';
import { migrateV7 } from './v7_service_group';
import { migrateV8 } from './v8_notification_settings';
import { migrateV9 } from './v9_payment_intervals';
import { migrateV10 } from './v10_payment_types';
import { migrateV11 } from './v11_base_odometer';
import { migrateV12 } from './v12_documents';
import { migrateV13 } from './v13_cost_photos';
import { migrateV14 } from './v14_vehicle_residual_value';
import { migrateV15 } from './v15_vehicle_purchase_price';
import { migrateV16 } from './v16_tank_capacity';
import { migrateV17 } from './v17_km_updates';
import { migrateV18 } from './v18_open_fuel_receipts';

type Migration = (db: SQLite.SQLiteDatabase) => Promise<void>;

const MIGRATIONS: Migration[] = [
  migrateV1,
  migrateV2,
  migrateV3,
  migrateV4,
  migrateV5,
  migrateV6,
  migrateV7,
  migrateV8,
  migrateV9,
  migrateV10,
  migrateV11,
  migrateV12,
  migrateV13,
  migrateV14,
  migrateV15,
  migrateV16,
  migrateV17,
  migrateV18
];

export async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER NOT NULL
    );
  `);

  const row = await db.getFirstAsync<{ version: number }>('SELECT version FROM schema_version LIMIT 1;');
  const currentVersion = row?.version ?? 0;

  for (let i = currentVersion; i < MIGRATIONS.length; i++) {
    await MIGRATIONS[i](db);
    await db.runAsync('DELETE FROM schema_version;');
    await db.runAsync('INSERT INTO schema_version (version) VALUES (?);', [i + 1]);
  }

  if (currentVersion === 0) {
    await seedSystemServiceTypes(db);
  }
}
