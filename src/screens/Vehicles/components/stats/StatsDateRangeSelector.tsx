import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '../../../../theme/colors';
import { radius, spacing } from '../../../../theme/spacing';
import { typography, typeScale } from '../../../../theme/typography';
import { haptic } from '../../../../utils/haptics';
import { useThemedStyles } from '@/theme/readability';
import DatePickerField from '../../../AddEntry/components/DatePickerField';
import type { StatsRangePreset } from '../../../../utils/statsDateRange';

interface Props {
  preset: StatsRangePreset;
  onPresetChange: (preset: StatsRangePreset) => void;
  customFromTs: number;
  customToTs: number;
  onCustomFromChange: (ts: number) => void;
  onCustomToChange: (ts: number) => void;
}

const PRESET_OPTIONS: { key: StatsRangePreset; labelKey: string }[] = [
  { key: 'last30', labelKey: 'timeline.preset30' },
  { key: 'last90', labelKey: 'timeline.preset90' },
  { key: 'last365', labelKey: 'timeline.preset365' },
  { key: 'all', labelKey: 'timeline.presetAll' },
  { key: 'custom', labelKey: 'stats.customRange' }
];

export default function StatsDateRangeSelector({
  preset,
  onPresetChange,
  customFromTs,
  customToTs,
  onCustomFromChange,
  onCustomToChange
}: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t('stats.chartsPeriod')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {PRESET_OPTIONS.map((option) => {
          const active = preset === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                haptic.selection();
                onPresetChange(option.key);
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(option.labelKey)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {preset === 'custom' ? (
        <View style={styles.customRow}>
          <View style={styles.customField}>
            <DatePickerField value={customFromTs} onChange={onCustomFromChange} label={t('stats.fromDate')} />
          </View>
          <View style={styles.customField}>
            <DatePickerField value={customToTs} onChange={onCustomToChange} label={t('stats.toDate')} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { ...typography.overline, color: colors.text2 },
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    borderRadius: radius.full,
    backgroundColor: colors.bg3,
    borderWidth: 1,
    borderColor: colors.border1
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentDark
  },
  chipText: { fontSize: typeScale.captionLarge, fontWeight: '500', color: colors.text1 },
  chipTextActive: { color: colors.white, fontWeight: '700' },
  customRow: { flexDirection: 'row', gap: spacing.md },
  customField: { flex: 1 }
});
