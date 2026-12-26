import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import ScreenHeader from '@/screens/components/ScreenHeader';
import SettingsRow from '@/screens/components/SettingsRow';
import { SettingsToggle } from '@/screens/components/SettingsToggle';
import { useFuelSettings } from '@/hooks/useFuelSettings';
import type { FuelButtonAction, FuelReceiptRetentionDays } from '@/domain/entities/FuelSettings';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { readableColor, useThemedStyles } from '@/theme/readability';
import { useAppStore } from '@/store/appStore';

const oppositeAction = (action: FuelButtonAction): FuelButtonAction => (action === 'camera' ? 'modal' : 'camera');

export default function FuelSettingsScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const readabilityMode = useAppStore((s) => s.readabilityMode);
  const { settings, loading, updateSettings } = useFuelSettings();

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
    </View>
  );
}

const baseStyles = StyleSheet.create({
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
