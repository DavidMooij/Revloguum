import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import ScreenHeader from '@/screens/components/ScreenHeader';
import SettingsRow from '@/screens/components/SettingsRow';
import { SettingsToggle } from '@/screens/components/SettingsToggle';
import AlertModal from '@/screens/components/AlertModal';
import TimePickerModal from '@/screens/components/TimePickerModal';
import { useFuelSettings } from '@/hooks/useFuelSettings';
import type { FuelButtonAction, FuelReceiptRetentionDays } from '@/domain/entities/FuelSettings';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import { readableColor } from '@/theme/readability';
import { useAppStore } from '@/store/appStore';

const oppositeAction = (action: FuelButtonAction): FuelButtonAction => (action === 'camera' ? 'modal' : 'camera');

export default function FuelSettingsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const readabilityMode = useAppStore((s) => s.readabilityMode);
  const { settings, loading, updateSettings } = useFuelSettings();
  const [hoursModalVisible, setHoursModalVisible] = useState(false);
  const [hoursDraft, setHoursDraft] = useState('3');
  const [timeModalVisible, setTimeModalVisible] = useState(false);

  if (loading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <ScreenHeader title={t('fuelSettings.title')} showBack />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </View>
    );
  }

  const switchColors = {
    false: readableColor('bg4', readabilityMode),
    true: readableColor('accent', readabilityMode)
  };

  const setTapAction = (tapAction: FuelButtonAction) => {
    void updateSettings({ tapAction, holdAction: oppositeAction(tapAction) });
  };

  const setHoldAction = (holdAction: FuelButtonAction) => {
    void updateSettings({ holdAction, tapAction: oppositeAction(holdAction) });
  };

  const openHoursModal = () => {
    setHoursDraft(String(settings.reminderHours));
    setHoursModalVisible(true);
  };

  const saveHoursDraft = () => {
    const parsed = Number.parseInt(hoursDraft, 10);
    const reminderHours = Number.isFinite(parsed) ? Math.min(168, Math.max(1, parsed)) : settings.reminderHours;
    void updateSettings({ reminderHours });
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={t('fuelSettings.title')} subtitle={t('fuelSettings.subtitle')} showBack />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionLabel}>{t('fuelSettings.buttonSection')}</Text>
        <View style={styles.card}>
          <View style={styles.actionSetting}>
            <View style={styles.actionHeading}>
              <Icon name="hand-pointer" size={16} color={colors.accentText} />
              <Text style={styles.actionTitle}>{t('fuelSettings.tap')}</Text>
            </View>
            <SettingsToggle
              fullWidth
              options={[
                { label: t('fuelSettings.actionCamera'), value: 'camera' },
                { label: t('fuelSettings.actionModal'), value: 'modal' }
              ]}
              value={settings.tapAction}
              onChange={setTapAction}
            />
          </View>
          <View style={styles.actionDivider} />
          <View style={styles.actionSetting}>
            <View style={styles.actionHeading}>
              <Icon name="hand-rock" size={16} color={colors.accentText} />
              <Text style={styles.actionTitle}>{t('fuelSettings.hold')}</Text>
            </View>
            <SettingsToggle
              fullWidth
              options={[
                { label: t('fuelSettings.actionCamera'), value: 'camera' },
                { label: t('fuelSettings.actionModal'), value: 'modal' }
              ]}
              value={settings.holdAction}
              onChange={setHoldAction}
            />
          </View>
          <Text style={styles.actionsHint}>{t('fuelSettings.actionsHint')}</Text>
        </View>

        <Text style={styles.sectionLabel}>{t('fuelSettings.captureSection')}</Text>
        <View style={styles.card}>
          <SettingsRow
            icon="camera"
            label={t('fuelSettings.cameraOnStart')}
            sublabel={t('fuelSettings.cameraOnStartHint')}
            right={
              <Switch
                value={settings.cameraOnStart}
                onValueChange={(cameraOnStart) => void updateSettings({ cameraOnStart })}
                trackColor={switchColors}
                thumbColor={colors.white}
              />
            }
          />
        </View>

        <Text style={styles.sectionLabel}>{t('fuelSettings.reminderSection')}</Text>
        <View style={styles.card}>
          <SettingsRow
            icon="bell"
            label={t('fuelSettings.reminder')}
            sublabel={t('fuelSettings.reminderHint')}
            right={
              <Switch
                value={settings.reminderEnabled}
                onValueChange={(reminderEnabled) => void updateSettings({ reminderEnabled })}
                trackColor={switchColors}
                thumbColor={colors.white}
              />
            }
          />
          {settings.reminderEnabled ? (
            <View style={styles.inner}>
              <Text style={styles.fieldLabel}>{t('fuelSettings.reminderMode')}</Text>
              <SettingsToggle
                fullWidth
                options={[
                  { label: t('fuelSettings.afterCapture'), value: 'afterCapture' },
                  { label: t('fuelSettings.daily'), value: 'daily' }
                ]}
                value={settings.reminderMode}
                onChange={(reminderMode) => void updateSettings({ reminderMode })}
              />
              {settings.reminderMode === 'afterCapture' ? (
                <View style={styles.fieldSpacing}>
                  <Text style={styles.fieldLabel}>{t('fuelSettings.hoursAfterCapture')}</Text>
                  <TouchableOpacity
                    style={styles.valueField}
                    onPress={openHoursModal}
                    accessibilityRole="button"
                    accessibilityLabel={t('fuelSettings.hoursAfterCapture')}
                  >
                    <Text style={styles.valueText}>{t('fuelSettings.hoursValue', { hours: settings.reminderHours })}</Text>
                    <Icon name="chevron-right" size={11} color={colors.text2} />
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.fieldSpacing}>
                  <Text style={styles.fieldLabel}>{t('fuelSettings.dailyTime')}</Text>
                  <TouchableOpacity
                    style={styles.valueField}
                    onPress={() => setTimeModalVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('fuelSettings.dailyTime')}
                  >
                    <Text style={styles.valueText}>{settings.reminderTime}</Text>
                    <Icon name="chevron-right" size={11} color={colors.text2} />
                  </TouchableOpacity>
                </View>
              )}
              <Text style={styles.quietHours}>{t('fuelSettings.quietHoursHint')}</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.sectionLabel}>{t('fuelSettings.retentionSection')}</Text>
        <View style={styles.card}>
          <View style={styles.inner}>
            <Text style={styles.fieldLabel}>{t('fuelSettings.retention')}</Text>
            <Text style={styles.retentionValue}>
              {settings.retentionDays === null
                ? t('fuelSettings.retentionNever')
                : t('fuelSettings.retentionDays', { count: settings.retentionDays })}
            </Text>
            <SettingsToggle
              fullWidth
              options={[
                { label: '1', value: '1' },
                { label: '7', value: '7' },
                { label: '30', value: '30' },
                { label: '90', value: '90' },
                { label: '∞', value: 'never' }
              ]}
              value={settings.retentionDays === null ? 'never' : String(settings.retentionDays)}
              onChange={(value) => {
                const retentionDays = (value === 'never' ? null : Number(value)) as FuelReceiptRetentionDays;
                void updateSettings({ retentionDays });
              }}
            />
            <Text style={styles.inlineHint}>{t('fuelSettings.retentionHint')}</Text>
          </View>
        </View>

        <View style={styles.backupNote}>
          <Icon name="info-circle" size={17} color={colors.accentText} />
          <Text style={styles.backupNoteText}>{t('fuelSettings.backupNote')}</Text>
        </View>
      </ScrollView>

      <AlertModal
        visible={hoursModalVisible}
        onClose={() => setHoursModalVisible(false)}
        icon="clock"
        iconColor={colors.accentText}
        title={t('fuelSettings.hoursAfterCapture')}
        message={t('fuelSettings.hoursRangeHint')}
        actions={[
          { label: t('common.cancel'), variant: 'secondary', onPress: () => {} },
          { label: t('common.save'), variant: 'primary', onPress: saveHoursDraft }
        ]}
      >
        <TextInput
          style={styles.modalInput}
          value={hoursDraft}
          onChangeText={(value) => setHoursDraft(value.replace(/[^0-9]/g, '').slice(0, 3))}
          keyboardType="number-pad"
          autoFocus
          selectTextOnFocus
          placeholder="3"
          placeholderTextColor={colors.text2}
        />
      </AlertModal>

      <TimePickerModal
        visible={timeModalVisible}
        value={settings.reminderTime}
        onClose={() => setTimeModalVisible(false)}
        onSave={(reminderTime) => {
          setTimeModalVisible(false);
          void updateSettings({ reminderTime });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: spacing.lg, paddingBottom: 60, gap: spacing.sm },
  sectionLabel: { ...typography.overline, letterSpacing: 1, marginTop: spacing.md, marginLeft: spacing.xs },
  card: {
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    overflow: 'hidden'
  },
  actionSetting: { padding: spacing.md, gap: spacing.md },
  actionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actionTitle: { ...typography.body, color: colors.text0, fontWeight: '700' },
  actionDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border0 },
  inner: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border0 },
  actionsHint: { ...typography.bodySmall, color: colors.text2, lineHeight: 18, padding: spacing.md, paddingTop: spacing.sm },
  inlineHint: { ...typography.bodySmall, color: colors.text2, lineHeight: 18, marginTop: spacing.md },
  fieldLabel: { ...typography.overline, marginBottom: spacing.xs },
  fieldSpacing: { marginTop: spacing.lg },
  valueField: {
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md
  },
  valueText: { ...typography.body, color: colors.text0, fontWeight: '600' },
  modalInput: {
    width: '90%',
    minHeight: 56,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg3,
    color: colors.text0,
    fontSize: typeScale.titleMedium,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm
  },
  quietHours: { ...typography.bodySmall, color: colors.text2, lineHeight: 18, marginTop: spacing.md },
  retentionValue: { ...typography.body, color: colors.text1, marginBottom: spacing.md },
  backupNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.accentMuted
  },
  backupNoteText: { ...typography.bodySmall, flex: 1, color: colors.text1, lineHeight: 19 }
});
