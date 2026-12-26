import 'react-native-gesture-handler';
import i18n from '../i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, AppState, type AppStateStatus } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';

import { getDatabase } from '../data/db/database';
import { useAppStore } from '../store/appStore';
import { colors } from '../theme/colors';
import { readableColor, useThemedStyles } from '../theme/readability';
import { typography } from '../theme/typography';
import RootNavigator from './navigation/RootNavigator';
import { FeedbackProvider } from '@/screens/components/feedback/Feedbackprovider';
import { syncNotifications } from '@/notifications/syncNotifications';
import { cleanupOpenFuelReceiptFilesAtStartup } from '@/data/openFuelReceiptCleanup';
import { isBackupLockHeld } from '@/data/backupLock';
import { cleanupDecryptedPreviews } from '@/security/cleanupPreviewCache';
import { detectInterruptedBackupRun } from '@/data/backupRunStatus';
import { runBackupIfDue } from '@/data/autoBackupRunner';
import { SQLiteOpenFuelReceiptRepo } from '@/data/repositories/SQLiteOpenFuelReceiptRepo';
import { OPEN_FUEL_RECEIPT_NOTIFICATION_TYPE, syncOpenFuelReceiptNotifications } from '@/notifications/syncOpenFuelReceiptNotifications';
import { navigationRef } from './navigation/navigationRef';

export default function App() {
  const styles = useThemedStyles(baseStyles);
  const isDbReady = useAppStore((s) => s.isDbReady);
  const arePrefsReady = useAppStore((s) => s.arePrefsReady);
  const readabilityMode = useAppStore((s) => s.readabilityMode);
  const setDbReady = useAppStore((s) => s.setDbReady);
  const hydratePreferences = useAppStore((s) => s.hydratePreferences);
  const [initError, setInitError] = useState<string | null>(null);
  const pendingReceiptResponse = useRef<Notifications.NotificationResponse | null>(null);
  const handledReceiptResponses = useRef(new Set<string>());

  const flushReceiptNavigation = useCallback(async () => {
    const response = pendingReceiptResponse.current;
    if (!response || !navigationRef.isReady() || !useAppStore.getState().isDbReady) return;

    const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
    if (handledReceiptResponses.current.has(responseKey)) {
      pendingReceiptResponse.current = null;
      return;
    }
    handledReceiptResponses.current.add(responseKey);
    pendingReceiptResponse.current = null;

    try {
      const db = await getDatabase();
      const repo = new SQLiteOpenFuelReceiptRepo(db);
      const data = response.notification.request.content.data;
      const receiptIds = Array.isArray(data?.receiptIds)
        ? data.receiptIds.filter((id): id is string => typeof id === 'string')
        : [String(data?.receiptId ?? '')];
      await repo.markReminderOpened(receiptIds);
      await syncOpenFuelReceiptNotifications();
      const receipts = await repo.getAll();
      if (receipts.length === 1) {
        navigationRef.navigate('OpenFuelReceipts', { receiptId: receipts[0].id });
      } else if (receipts.length > 1) {
        navigationRef.navigate('OpenFuelReceipts', {});
      }
    } catch {
      // Deleted or invalid receipts are safe to ignore.
    }
  }, []);

  const queueReceiptNavigation = useCallback(
    (response: Notifications.NotificationResponse | null) => {
      if (response?.notification.request.content.data?.type !== OPEN_FUEL_RECEIPT_NOTIFICATION_TYPE) return;
      pendingReceiptResponse.current = response;
      void flushReceiptNavigation();
    },
    [flushReceiptNavigation]
  );

  useEffect(() => {
    hydratePreferences();
  }, [hydratePreferences]);

  useEffect(() => {
    getDatabase()
      .then(() => cleanupOpenFuelReceiptFilesAtStartup())
      .then(() => detectInterruptedBackupRun())
      .then(() => cleanupDecryptedPreviews())
      .then(() => setDbReady(true))
      .catch(() => setInitError(i18n.t('common.databaseOpenFailed')));
  }, [setDbReady]);

  useEffect(() => {
    if (!isDbReady) return;

    syncNotifications();
    void runBackupIfDue();

    const sub = AppState.addEventListener('change', (status: AppStateStatus) => {
      if (status === 'active') {
        syncNotifications();
        void runBackupIfDue();
      } else if (status === 'background') {
        if (!isBackupLockHeld()) void cleanupDecryptedPreviews();
      }
    });

    return () => sub.remove();
  }, [isDbReady]);

  useEffect(() => {
    if (!isDbReady) return;
    const subscription = Notifications.addNotificationResponseReceivedListener(queueReceiptNavigation);
    void Notifications.getLastNotificationResponseAsync().then(queueReceiptNavigation);
    return () => subscription.remove();
  }, [isDbReady, queueReceiptNavigation]);

  if (initError) {
    return (
      <View style={[styles.center, { backgroundColor: readableColor('bg0', readabilityMode) }]}>
        <StatusBar style="light" />
        <Text style={[typography.h3, { color: readableColor('danger', readabilityMode) }]}>{i18n.t('common.error')}</Text>
        <Text
          style={[
            typography.bodySmall,
            {
              marginTop: 8,
              textAlign: 'center',
              color: readableColor('text1', readabilityMode)
            }
          ]}
        >
          {initError}
        </Text>
      </View>
    );
  }

  if (!isDbReady || !arePrefsReady) {
    return (
      <View style={[styles.center, { backgroundColor: readableColor('bg0', readabilityMode) }]}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={readableColor('accent', readabilityMode)} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <FeedbackProvider>
          <StatusBar style="light" />
          <NavigationContainer
            ref={navigationRef}
            onReady={() => void flushReceiptNavigation()}
            theme={{
              dark: true,
              colors: {
                primary: readableColor('accent', readabilityMode),
                background: readableColor('bg0', readabilityMode),
                card: readableColor('bg1', readabilityMode),
                text: readableColor('text0', readabilityMode),
                border: readableColor('border1', readabilityMode),
                notification: readableColor('accent', readabilityMode)
              },
              fonts: {
                regular: { fontFamily: 'System', fontWeight: '400' },
                medium: { fontFamily: 'System', fontWeight: '500' },
                bold: { fontFamily: 'System', fontWeight: '600' },
                heavy: { fontFamily: 'System', fontWeight: '700' }
              }
            }}
          >
            <RootNavigator />
          </NavigationContainer>
        </FeedbackProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const baseStyles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.bg0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  }
});
