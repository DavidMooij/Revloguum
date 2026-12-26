import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as FileSystem from 'expo-file-system/legacy';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import ScreenHeader from '@/screens/components/ScreenHeader';
import SettingsRow from '@/screens/components/SettingsRow';
import Divider from '@/screens/components/Divider';
import AlertModal from '@/screens/components/AlertModal';
import LoadingOverlay from '@/screens/components/LoadingOverlay';
import { useExport } from '@/hooks/useExport';
import { useFeedback } from '@/screens/components/feedback/Feedbackprovider';
import { getDatabase } from '@/data/db/database';
import { SQLiteVehicleRepo } from '@/data/repositories/SQLiteVehicleRepo';
import { useAppStore } from '@/store/appStore';
import { formatDateTime } from '@/utils/date';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import BackupPasswordModal from './components/BackupPasswordModal';
import { clearBackupRunStatus, readBackupRunStatus } from '@/data/backupRunStatus';
import {
  isBackupCancelRequested,
  requestBackupCancel,
  startBackupNotification,
  stopBackupNotification,
  subscribeBackupCancel,
  updateBackupNotification
} from '@/native/backupService';
import { useAutoBackupSettings } from '@/hooks/useAutoBackupSettings';
import { backupKeyId, isAutoBackupTooOld } from '@/domain/services/autoBackup';
import { BACKUP_DEFAULT_ITERATIONS } from '@/domain/services/backupStreamFormat';
import { runAutoBackup, type AutoBackupErrorCode } from '@/data/autoBackupRunner';
import { createSafBackupFolder, listDatabaseBackups } from '@/data/backupFolder';
import { formatImportIssueLines, formatImportSummaryLines } from '@/utils/importIssues';
import { SettingsToggle } from '@/screens/components/SettingsToggle';
import { syncNotifications } from '@/notifications/syncNotifications';
import * as Notifications from 'expo-notifications';
import { useThemedStyles } from '@/theme/readability';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type PasswordTarget = 'export' | 'import' | 'autoBackup' | 'folderImport' | null;

interface FolderBackup {
  name: string;
  uri: string;
}

function backupNameToLabel(name: string): string {
  const match = /^revloguum-db-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.rvlg$/.exec(name);
  if (!match) return name;
  return `${match[3]}.${match[2]}.${match[1]} ${match[4]}:${match[5]}`;
}

function folderNameFromUri(uri: string): string {
  const raw = uri.split('/').filter(Boolean).pop() ?? uri;
  try {
    return decodeURIComponent(raw).replace(/^primary:/, '') || raw;
  } catch {
    return raw;
  }
}

function randomSaltHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

type ResultState = { kind: 'exportReady'; fileUri: string } | { kind: 'importDone'; message: string };

export default function BackupSettingsScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const setVehicles = useAppStore((s) => s.setVehicles);
  const { exportDatabase, shareExportFile, saveExportFileToFolder, importDatabase, importFromBackupFolder } = useExport();
  const { showToast } = useFeedback();
  const {
    settings: autoSettings,
    hasPassword,
    loading: autoLoading,
    update: updateAuto,
    setPassword: setAutoPassword,
    reload: reloadAuto
  } = useAutoBackupSettings();
  const isAndroid = Platform.OS === 'android';
  const [backupRunning, setBackupRunning] = useState(false);
  const [runResult, setRunResult] = useState<string | null>(null);
  const [folderBackups, setFolderBackups] = useState<FolderBackup[] | null>(null);
  const [folderImagesUri, setFolderImagesUri] = useState<string | null>(null);
  const [folderBackupUri, setFolderBackupUri] = useState<string | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<PasswordTarget>(null);
  const [busy, setBusy] = useState(false);
  const [cancelableBusy, setCancelableBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);
  const [helpVisible, setHelpVisible] = useState(false);
  const [progressBytes, setProgressBytes] = useState(0);
  const [interrupted, setInterrupted] = useState(false);

  const onProgress = (processedBytes: number) => setProgressBytes(processedBytes);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void readBackupRunStatus().then((status) => {
        if (active) setInterrupted(status?.state === 'interrupted');
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const openPassword = (target: PasswordTarget) => {
    setErrorMessage(null);
    setPasswordTarget(target);
  };

  const requestNotificationPermission = async () => {
    try {
      const current = await Notifications.getPermissionsAsync();
      if (!current.granted) await Notifications.requestPermissionsAsync();
    } catch {
      // The backup must still run when notifications are unavailable.
    }
  };

  const handleExport = async (password: string) => {
    setPasswordTarget(null);
    setBusy(true);
    setCancelableBusy(true);
    setProgressBytes(0);

    const cancelSubscription = subscribeBackupCancel();
    await requestNotificationPermission();
    startBackupNotification(t('backup.exportRunningTitle'), '', t('common.cancel'));

    try {
      const exportResult = await exportDatabase(password, {
        onProgress: (processedBytes) => {
          setProgressBytes(processedBytes);
          updateBackupNotification(t('backup.exportRunningTitle'), formatBytes(processedBytes));
        },
        shouldAbort: isBackupCancelRequested
      });

      if (!exportResult.success) {
        if (exportResult.cancelled) {
          showToast({ titleKey: 'backup.exportCancelled', variant: 'info' });
        } else {
          setErrorMessage(exportResult.error ?? t('settings.exportFailed'));
        }
        return;
      }

      setResult({ kind: 'exportReady', fileUri: exportResult.fileUri });
    } finally {
      cancelSubscription.remove();
      stopBackupNotification('', '');
      setCancelableBusy(false);
      setBusy(false);
    }
  };

  const pickFolder = async () => {
    try {
      const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permission.granted) return;
      updateAuto({ folderUri: permission.directoryUri, folderName: folderNameFromUri(permission.directoryUri) });
    } catch {
      showToast({ titleKey: 'backup.folderError', variant: 'error' });
    }
  };

  const handleAutoBackupPassword = async (password: string) => {
    // A new password always starts a new key set, so every image is rewritten on the next run.
    const saltHex = randomSaltHex();
    const keyId = backupKeyId(saltHex, BACKUP_DEFAULT_ITERATIONS);
    const saved = await setAutoPassword(password, saltHex, keyId);
    if (!saved) {
      showToast({ titleKey: 'backup.exportBusy', variant: 'error' });
      return;
    }
    updateAuto({ failureCount: 0 });
    setPasswordTarget(null);
    showToast({ titleKey: 'toast.settingsSaved', variant: 'success' });
  };

  const handleImport = async (password: string) => {
    setPasswordTarget(null);
    setBusy(true);
    setProgressBytes(0);
    try {
      const importResult = await importDatabase(password, { onProgress });
      if (importResult.success) {
        const db = await getDatabase();
        setVehicles(await new SQLiteVehicleRepo(db).getAll());
        void syncNotifications().catch(() => {});
        const lines = formatImportSummaryLines(t, importResult.summary.counts, importResult.summary.format);
        if (importResult.summary.issues.length > 0) {
          lines.push('', t('settings.importWarnings', { count: importResult.summary.issues.length }));
          lines.push(...formatImportIssueLines(t, importResult.summary.issues));
        }
        setResult({ kind: 'importDone', message: lines.join('\n') });
      } else if (!importResult.cancelled) {
        setErrorMessage(importResult.error ?? t('settings.importFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const pickBackupFolder = async () => {
    try {
      const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permission.granted) {
        setFolderImagesUri(null);
        setFolderBackupUri(null);
        return;
      }

      const folder = createSafBackupFolder(permission.directoryUri);
      const backups = await listDatabaseBackups(folder);
      if (backups.length === 0) {
        setFolderImagesUri(null);
        setFolderBackupUri(null);
        showToast({ titleKey: 'backup.noFolderBackups', variant: 'warning' });
        return;
      }

      const imagesFolder = (await folder.list()).find((file) => file.name === 'images');
      setFolderImagesUri(imagesFolder?.uri ?? null);

      if (backups.length === 1) {
        setFolderBackupUri(backups[0].uri);
        setPasswordTarget('folderImport');
      } else {
        setFolderBackups(backups);
      }
    } catch {
      showToast({ titleKey: 'backup.errorFolder', variant: 'error' });
    }
  };

  const selectFolderBackup = (backup: FolderBackup) => {
    setFolderBackups(null);
    setFolderBackupUri(backup.uri);
    setPasswordTarget('folderImport');
  };

  const handleFolderImport = async (password: string) => {
    if (!folderBackupUri) return;
    setPasswordTarget(null);
    setBusy(true);
    setProgressBytes(0);

    try {
      const importResult = await importFromBackupFolder(password, folderBackupUri, folderImagesUri, { onProgress });
      if (!importResult.success) {
        setErrorMessage(importResult.error ?? t('settings.importFailed'));
        return;
      }

      const db = await getDatabase();
      setVehicles(await new SQLiteVehicleRepo(db).getAll());
      void syncNotifications().catch(() => {});
      const lines = formatImportSummaryLines(t, importResult.summary.counts, importResult.summary.format);
      if (importResult.summary.issues.length > 0) {
        lines.push('', t('settings.importWarnings', { count: importResult.summary.issues.length }));
        lines.push(...formatImportIssueLines(t, importResult.summary.issues));
      }
      setResult({ kind: 'importDone', message: lines.join('\n') });
    } finally {
      setFolderBackupUri(null);
      setFolderImagesUri(null);
      setBusy(false);
    }
  };

  const autoErrorText = (code?: AutoBackupErrorCode) => {
    switch (code) {
      case 'missingPassword':
        return t('backup.errorMissingPassword');
      case 'folderUnavailable':
        return t('backup.errorFolder');
      case 'missingImage':
        return t('backup.errorMissingImage');
      case 'diskFull':
        return t('backup.errorDiskFull');
      case 'verifyFailed':
        return t('backup.errorVerifyFailed');
      default:
        return t('backup.errorUnknown');
    }
  };

  const handleRunBackup = async () => {
    if (backupRunning) return;
    setBackupRunning(true);
    setRunResult(null);
    const cancelSubscription = subscribeBackupCancel();
    await requestNotificationPermission();
    startBackupNotification(t('backup.runRunning'), '', t('common.cancel'));

    try {
      const result = await runAutoBackup({
        force: true,
        shouldAbort: isBackupCancelRequested,
        onProgress: (progress) => {
          const detail =
            progress.phase === 'db' ? formatBytes(progress.done) : progress.phase === 'images' ? `${progress.done}/${progress.total}` : '';
          updateBackupNotification(t('backup.runRunning'), detail);
        }
      });

      if (result.status === 'success') {
        setRunResult(
          t('backup.runSuccess', {
            duration: Math.max(1, Math.round(result.durationMs / 1000)),
            images: result.newImages,
            size: formatBytes(result.bytes)
          })
        );
      } else if (result.status === 'failed') {
        setRunResult(t('backup.runFailed', { error: autoErrorText(result.error) }));
      } else if (result.status === 'cancelled') {
        setRunResult(t('backup.runCancelled'));
      } else if (result.status === 'skipped') {
        setRunResult(t('backup.runSkipped'));
      }

      await reloadAuto();
    } finally {
      cancelSubscription.remove();
      stopBackupNotification('', '');
      setBackupRunning(false);
    }
  };

  const autoIsOld = isAutoBackupTooOld(autoSettings);
  const canRunBackup = autoSettings.folderUri !== null && hasPassword && !backupRunning;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <LoadingOverlay
        visible={busy}
        label={`${t('settings.processingExportImport')}${progressBytes > 0 ? `\n${formatBytes(progressBytes)}` : ''}`}
        cancelLabel={cancelableBusy ? t('common.cancel') : undefined}
        onCancel={cancelableBusy ? requestBackupCancel : undefined}
      />
      <ScreenHeader title={t('backup.title')} subtitle={t('backup.subtitle')} showBack />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {interrupted ? (
          <View style={styles.interruptedCard}>
            <Icon name="exclamation-triangle" size={17} color={colors.warningText} />
            <View style={styles.interruptedText}>
              <Text style={styles.interruptedTitle}>{t('backup.interruptedTitle')}</Text>
              <Text style={styles.interruptedHint}>{t('backup.interruptedMessage')}</Text>
            </View>
            <TouchableOpacity
              style={styles.interruptedDismiss}
              onPress={() => {
                void clearBackupRunStatus();
                setInterrupted(false);
              }}
              accessibilityRole="button"
              accessibilityLabel={t('backup.interruptedDismiss')}
            >
              <Icon name="times" size={15} color={colors.text2} />
            </TouchableOpacity>
          </View>
        ) : null}

        {isAndroid && !autoLoading ? (
          <>
            <Text style={styles.sectionLabel}>{t('backup.sectionAuto')}</Text>

        <View style={[styles.statusCard, autoSettings.lastSuccessAt === null && styles.statusCardEmpty]}>
          <View style={[styles.statusIcon, autoIsOld && styles.statusIconWarning]}>
            <Icon
              name={autoIsOld ? 'exclamation-triangle' : 'shield-alt'}
              size={18}
              color={autoIsOld ? colors.warningText : colors.accentText}
            />
          </View>
          <View style={[styles.statusText, autoSettings.lastSuccessAt === null && styles.statusTextEmpty]}>
            <Text style={[styles.statusTitle, autoSettings.lastSuccessAt === null && styles.statusTitleEmpty]}>
              {autoSettings.lastSuccessAt ? formatDateTime(autoSettings.lastSuccessAt) : t('backup.statusNever')}
            </Text>
            {autoSettings.lastSuccessBytes !== null ? (
              <Text style={styles.statusValue}>{formatBytes(autoSettings.lastSuccessBytes)}</Text>
            ) : null}
            {autoIsOld ? <Text style={[styles.statusHint, styles.statusHintWarning]}>{t('backup.autoBackupOld')}</Text> : null}
          </View>
        </View>

        <View style={styles.section}>
          <SettingsRow
            icon="sync-alt"
            label={t('backup.autoBackup')}
            sublabel={autoSettings.enabled ? t('backup.autoBackupOn') : t('backup.autoBackupOff')}
            right={
              <Switch
                value={autoSettings.enabled}
                onValueChange={(enabled) => {
                  if (enabled && (!autoSettings.folderUri || !hasPassword)) {
                    showToast({ titleKey: 'backup.autoBackupNeedsSetup', variant: 'error' });
                    return;
                  }
                  updateAuto({ enabled });
                }}
                trackColor={{ false: colors.bg4, true: colors.accent }}
                thumbColor={colors.white}
              />
            }
          />
          <Divider />
          <SettingsRow
            icon="folder-open"
            label={t('backup.autoBackupFolder')}
            sublabel={autoSettings.folderName ?? t('backup.autoBackupFolderNone')}
            onPress={() => void pickFolder()}
          />
          <Divider />
          <SettingsRow
            icon="key"
            label={t('backup.autoBackupPassword')}
            sublabel={hasPassword ? t('backup.autoBackupPasswordSet') : t('backup.autoBackupPasswordMissing')}
            onPress={() => setPasswordTarget('autoBackup')}
          />
          <Divider />
          <View style={styles.autoInner}>
            <Text style={styles.fieldLabel}>{t('backup.autoBackupInterval')}</Text>
            <SettingsToggle
              fullWidth
              options={[
                { label: t('backup.intervalDaily'), value: 'daily' },
                { label: t('backup.intervalWeekly'), value: 'weekly' }
              ]}
              value={autoSettings.interval}
              onChange={(interval) => updateAuto({ interval })}
            />
            {!autoSettings.folderUri || !hasPassword ? (
              <Text style={styles.autoWarning}>{t('backup.autoBackupNeedsSetupHint')}</Text>
            ) : null}
            {isAutoBackupTooOld(autoSettings) ? <Text style={styles.autoWarning}>{t('backup.autoBackupOld')}</Text> : null}
          </View>
          <Divider />
          <SettingsRow
            icon="play-circle"
            label={t('backup.runNow')}
            sublabel={t('backup.runNowHint')}
            onPress={canRunBackup ? () => void handleRunBackup() : undefined}
            right={
              backupRunning ? (
                <TouchableOpacity
                  style={styles.cancelRunButton}
                  onPress={requestBackupCancel}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.cancel')}
                >
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text style={styles.cancelRunText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
              ) : undefined
            }
          />
        </View>
          </>
        ) : null}

        <Text style={styles.sectionLabel}>{t('backup.sectionManual')}</Text>
        <View style={styles.section}>
          <SettingsRow
            icon="file-export"
            label={t('backup.export')}
            sublabel={t('backup.exportHint')}
            onPress={() => openPassword('export')}
          />
          <Divider />
          <SettingsRow
            icon="file-import"
            label={t('backup.import')}
            sublabel={t('backup.importHint')}
            onPress={() => openPassword('import')}
          />
          {isAndroid ? (
            <>
              <Divider />
              <SettingsRow
                icon="folder-open"
                label={t('backup.importFolder')}
                sublabel={t('backup.importFolderHint')}
                onPress={() => void pickBackupFolder()}
              />
            </>
          ) : null}
        </View>

        <Text style={styles.sectionLabel}>{t('backup.sectionHelp')}</Text>
        <View style={styles.section}>
          <SettingsRow
            icon="question-circle"
            label={t('backup.help')}
            sublabel={t('backup.helpHint')}
            onPress={() => setHelpVisible(true)}
          />
        </View>
      </ScrollView>

      <BackupPasswordModal
        visible={passwordTarget !== null}
        mode={passwordTarget === 'import' || passwordTarget === 'folderImport' ? 'verify' : 'create'}
        warning={passwordTarget === 'autoBackup' && hasPassword ? t('backup.passwordOverwriteWarning') : null}
        onCancel={() => setPasswordTarget(null)}
        onSubmit={(password) => {
          if (passwordTarget === 'import') void handleImport(password);
          else if (passwordTarget === 'autoBackup') void handleAutoBackupPassword(password);
          else if (passwordTarget === 'folderImport') void handleFolderImport(password);
          else void handleExport(password);
        }}
      />

      <AlertModal
        visible={folderBackups !== null}
        onClose={() => setFolderBackups(null)}
        icon="folder-open"
        iconColor={colors.accentText}
        title={t('backup.selectBackup')}
        actions={[{ label: t('common.cancel'), variant: 'secondary', onPress: () => {} }]}
      >
        <Text style={styles.backupListHint}>{t('backup.selectBackupHint')}</Text>
        <ScrollView style={styles.backupList} showsVerticalScrollIndicator={false}>
          {(folderBackups ?? []).map((backup, index) => (
            <TouchableOpacity
              key={backup.uri}
              style={styles.backupItem}
              onPress={() => selectFolderBackup(backup)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${t('backup.selectBackup')}: ${backupNameToLabel(backup.name)}`}
            >
              <Text style={styles.backupItemText} numberOfLines={1}>
                {backupNameToLabel(backup.name)}
              </Text>
              {index === 0 ? <Text style={styles.backupNewestBadge}>{t('backup.newestBackup')}</Text> : null}
              <Icon name="chevron-right" size={11} color={colors.text2} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      </AlertModal>

      <AlertModal
        visible={errorMessage !== null}
        onClose={() => setErrorMessage(null)}
        icon="exclamation-triangle"
        iconColor={colors.dangerText}
        title={t('common.error')}
        message={errorMessage ?? ''}
        actions={[{ label: t('common.ok'), variant: 'secondary', onPress: () => {} }]}
      />

      <AlertModal
        visible={runResult !== null}
        onClose={() => setRunResult(null)}
        icon="info-circle"
        iconColor={colors.accentText}
        title={t('backup.runResultTitle')}
        message={runResult ?? ''}
        actions={[{ label: t('common.ok'), variant: 'secondary', onPress: () => {} }]}
      />

      <AlertModal
        visible={helpVisible}
        onClose={() => setHelpVisible(false)}
        icon="question-circle"
        iconColor={colors.accentText}
        title={t('backup.helpTitle')}
        actions={[{ label: t('common.ok'), variant: 'secondary', onPress: () => {} }]}
      >
        <View style={styles.helpList}>
          <Text style={styles.helpHeading}>{t('backup.helpIncludedTitle')}</Text>
          <Text style={styles.helpItem}>• {t('backup.helpIncludedData')}</Text>
          <Text style={styles.helpItem}>• {t('backup.helpIncludedDocuments')}</Text>
          <Text style={[styles.helpHeading, styles.helpSpacing]}>{t('backup.helpExcludedTitle')}</Text>
          <Text style={styles.helpItem}>• {t('backup.helpExcludedReceipts')}</Text>
          <Text style={styles.helpItem}>• {t('backup.helpExcludedSettings')}</Text>
          <Text style={[styles.helpItem, styles.helpSpacing]}>{t('backup.helpRestore')}</Text>
          <Text style={styles.helpItem}>{t('backup.helpMerge')}</Text>
          <Text style={styles.helpItem}>{t('backup.helpRetention')}</Text>
          <Text style={[styles.helpItem, styles.helpSpacing]}>{t('backup.passwordNoRecovery')}</Text>
        </View>
      </AlertModal>

      <AlertModal
        visible={result !== null}
        onClose={() => setResult(null)}
        icon="check-circle"
        iconColor={colors.successText}
        title={result?.kind === 'exportReady' ? t('settings.exportReadyTitle') : t('backup.importSuccessTitle')}
        message={result?.kind === 'exportReady' ? t('settings.exportReadyMessage') : (result?.message ?? '')}
        actions={
          result?.kind === 'exportReady'
            ? [
                { label: t('common.cancel'), variant: 'secondary', onPress: () => {} },
                {
                  label: t('settings.exportShareFile'),
                  variant: 'secondary',
                  onPress: () => {
                    const fileUri = result.fileUri;
                    setResult(null);
                    void shareExportFile(fileUri).then((shareResult) => {
                      if (!shareResult.success) showToast({ titleKey: 'settings.sharingFailed', variant: 'error' });
                    });
                  }
                },
                ...(isAndroid
                  ? [
                      {
                        label: t('settings.exportSaveToFolder'),
                        variant: 'primary' as const,
                        onPress: () => {
                          const fileUri = result.fileUri;
                          setResult(null);
                          void saveExportFileToFolder(fileUri).then((saveResult) => {
                            if (!saveResult.success) {
                              showToast({
                                title: saveResult.error ?? t('settings.saveToFolderFailed'),
                                variant: 'error'
                              });
                            } else {
                              showToast({ titleKey: 'settings.savedToFolder', variant: 'success' });
                            }
                          });
                        }
                      }
                    ]
                  : [])
              ]
            : [{ label: t('common.ok'), variant: 'secondary', onPress: () => {} }]
        }
      />
    </View>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },
  scroll: { padding: spacing.lg, paddingBottom: 60, gap: spacing.sm },
  sectionLabel: { ...typography.overline, letterSpacing: 1, marginTop: spacing.md, marginLeft: spacing.xs },
  section: {
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    overflow: 'hidden'
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg1
  },
  statusIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentMuted
  },
  statusCardEmpty: { alignItems: 'center'},
  statusIconWarning: { backgroundColor: colors.warningMuted },
  statusText: { flex: 1, gap: 2 },
  statusTextEmpty: { flex: 0, alignItems: 'center' },
  statusTitle: { ...typography.body, fontWeight: '700', color: colors.text0 },
  statusTitleEmpty: { textAlign: 'center' },
  statusValue: { ...typography.bodySmall, color: colors.text1 },
  statusHint: { ...typography.bodySmall, color: colors.text2, marginTop: 2 },
  statusHintWarning: { color: colors.warningText, fontWeight: '600' },
  interruptedCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warningText,
    backgroundColor: colors.warningMuted
  },
  interruptedText: { flex: 1, gap: 2 },
  interruptedTitle: { ...typography.body, fontWeight: '700', color: colors.warningText },
  interruptedHint: { ...typography.bodySmall, color: colors.text1, lineHeight: 18 },
  interruptedDismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  helpList: { alignSelf: 'stretch', gap: 2 },
  helpHeading: { ...typography.overline, marginTop: spacing.xs },
  helpItem: { ...typography.bodySmall, color: colors.text1, lineHeight: 18 },
  helpSpacing: { marginTop: spacing.md },
  autoInner: { padding: spacing.md },
  cancelRunButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.sm
  },
  cancelRunText: { ...typography.caption, color: colors.text1, fontWeight: '600' },
  fieldLabel: { ...typography.overline, marginBottom: spacing.xs },
  fieldSpacing: { marginTop: spacing.lg },
  backupListHint: { ...typography.bodySmall, color: colors.text2, alignSelf: 'stretch', marginBottom: spacing.xs },
  backupList: { maxHeight: 300, alignSelf: 'stretch' },
  backupItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg3
  },
  backupItemText: { ...typography.bodyMediumStrong, color: colors.text0, flex: 1 },
  backupNewestBadge: {
    fontSize: typeScale.overline,
    fontWeight: '700',
    color: colors.accentText,
    backgroundColor: colors.accentMuted,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    overflow: 'hidden'
  },
  autoStatus: { ...typography.bodySmall, color: colors.text2, marginTop: spacing.md },
  autoWarning: { ...typography.bodySmall, color: colors.warningText, fontWeight: '600', marginTop: spacing.xs }
});
