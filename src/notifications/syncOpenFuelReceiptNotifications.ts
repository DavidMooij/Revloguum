import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getDatabase } from '@/data/db/database';
import { SQLiteOpenFuelReceiptRepo } from '@/data/repositories/SQLiteOpenFuelReceiptRepo';
import { SecureStoreFuelSettingsRepo } from '@/data/repositories/SecureStoreFuelSettingsRepo';
import { upcomingReceiptReminderEvents } from '@/domain/services/fuelReceiptReminders';
import i18n from '@/i18n';

const CHANNEL_ID = 'revlog-reminders';
const NS = 'revlog-open-fuel-receipts';
export const OPEN_FUEL_RECEIPT_NOTIFICATION_TYPE = 'open-fuel-receipts';

let initialized = false;

async function initLocalNotifications(): Promise<void> {
  if (initialized) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true
    })
  });

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Revlog reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200, 120, 200],
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC
    });
  }
  initialized = true;
}

async function cancelManagedNotifications(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const managed = scheduled.filter((item) => item.content.data?.ns === NS);
  await Promise.all(managed.map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}

async function syncOpenFuelReceiptNotificationsInternal(): Promise<void> {
  try {
    await initLocalNotifications();
    await cancelManagedNotifications();

    const db = await getDatabase();
    const repo = new SQLiteOpenFuelReceiptRepo(db);
    const [settings, receipts] = await Promise.all([new SecureStoreFuelSettingsRepo().get(), repo.getAll()]);

    if (!settings.reminderEnabled || receipts.length === 0) {
      await repo.setNotificationIdForAll(null);
      return;
    }

    // Receipt reminders never request permission themselves.
    const permissions = await Notifications.getPermissionsAsync();
    if (!permissions.granted) {
      await repo.setNotificationIdForAll(null);
      return;
    }

    const events = upcomingReceiptReminderEvents(receipts, settings);
    if (events.length === 0) {
      await repo.setNotificationIdForAll(null);
      return;
    }

    const notificationByReceipt = new Map<string, string>();
    for (const event of events) {
      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title: i18n.t('fuelReceipts.notificationTitle', { count: event.receiptIds.length }),
          body: i18n.t('fuelReceipts.notificationBody'),
          sound: true,
          data: {
            ns: NS,
            type: OPEN_FUEL_RECEIPT_NOTIFICATION_TYPE,
            receiptId: event.receiptIds[0],
            receiptIds: event.receiptIds,
            triggerTs: event.triggerTs
          }
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(event.triggerTs),
          channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined
        }
      });
      for (const receiptId of event.receiptIds) {
        if (!notificationByReceipt.has(receiptId)) notificationByReceipt.set(receiptId, identifier);
      }
    }

    await repo.setNotificationIds(
      receipts.map((receipt) => ({
        receiptId: receipt.id,
        notificationId: notificationByReceipt.get(receipt.id) ?? null
      }))
    );
  } catch {
    // Notifications are optional and must never block receipt creation or app startup.
  }
}

let syncQueue: Promise<void> = Promise.resolve();

export function syncOpenFuelReceiptNotifications(): Promise<void> {
  syncQueue = syncQueue.then(syncOpenFuelReceiptNotificationsInternal, syncOpenFuelReceiptNotificationsInternal);
  return syncQueue;
}
