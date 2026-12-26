import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { TimelineItemType } from '../../../domain/entities/TimelineItem';
import type { DateRangePreset } from '../../../utils/date';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { typography, typeScale } from '../../../theme/typography';
import { haptic } from '../../../utils/haptics';
import ModalDragHandle from '../../components/ModalDragHandle';
import PrimaryButton from '../../components/PrimaryButton';
import { useThemedStyles } from '@/theme/readability';

export interface TimelineFilters {
  types: TimelineItemType[];
  includeWithoutKm: boolean;
  datePreset: DateRangePreset;
}

export const DEFAULT_TIMELINE_FILTERS: TimelineFilters = {
  types: [],
  includeWithoutKm: true,
  datePreset: 'all'
};

interface Props {
  visible: boolean;
  initialFilters: TimelineFilters;
  onClose: () => void;
  onApply: (filters: TimelineFilters) => void;
}

const TYPE_OPTIONS: { type: TimelineItemType; icon: string; labelKey: string }[] = [
  { type: 'fuel', icon: 'gas-pump', labelKey: 'timeline.typeFuel' },
  { type: 'service', icon: 'wrench', labelKey: 'timeline.typeService' },
  { type: 'cost', icon: 'receipt', labelKey: 'timeline.typeCost' },
  { type: 'km', icon: 'tachometer-alt', labelKey: 'timeline.typeKm' }
];

const DATE_PRESETS: { key: DateRangePreset; labelKey: string }[] = [
  { key: 'last30', labelKey: 'timeline.preset30' },
  { key: 'last90', labelKey: 'timeline.preset90' },
  { key: 'last365', labelKey: 'timeline.preset365' },
  { key: 'all', labelKey: 'timeline.presetAll' }
];

export default function TimelineFilterSheet({ visible, initialFilters, onClose, onApply }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [draft, setDraft] = useState<TimelineFilters>(initialFilters);

  // The sheet is intentionally ephemeral: every opening starts from the
  // currently applied filters and discards unapplied changes.
  useEffect(() => {
    if (visible) setDraft(initialFilters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggleType = (type: TimelineItemType) => {
    haptic.selection();
    setDraft((prev) => ({
      ...prev,
      types: prev.types.includes(type) ? prev.types.filter((value) => value !== type) : [...prev.types, type]
    }));
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <ModalDragHandle onClose={onClose} style={styles.handle} />

          <View style={styles.header}>
            <Text style={styles.title}>{t('timeline.filterTitle')}</Text>
            <TouchableOpacity
              onPress={() => {
                haptic.light();
                setDraft({ ...DEFAULT_TIMELINE_FILTERS, types: [] });
              }}
              hitSlop={8}
            >
              <Text style={styles.resetLink}>{t('timeline.reset')}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ maxHeight: Math.max(220, windowHeight * 0.55) }}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>{t('timeline.type')}</Text>
            <View style={styles.chipRow}>
              <TouchableOpacity
                style={[styles.chip, draft.types.length === 0 && styles.chipActive]}
                onPress={() => {
                  haptic.selection();
                  setDraft((prev) => ({ ...prev, types: [] }));
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.chipText, draft.types.length === 0 && styles.chipTextActive]}>{t('timeline.allTypes')}</Text>
              </TouchableOpacity>

              {TYPE_OPTIONS.map((option) => {
                const active = draft.types.includes(option.type);
                return (
                  <TouchableOpacity
                    key={option.type}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => toggleType(option.type)}
                    activeOpacity={0.8}
                  >
                    <Icon name={option.icon} size={11} color={active ? colors.accentText : colors.text2} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(option.labelKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.switchTitle}>{t('timeline.includeWithoutKm')}</Text>
                <Text style={styles.switchHint}>{t('timeline.includeWithoutKmHint')}</Text>
              </View>
              <Switch
                value={draft.includeWithoutKm}
                onValueChange={(value) => {
                  haptic.selection();
                  setDraft((prev) => ({ ...prev, includeWithoutKm: value }));
                }}
                trackColor={{ false: colors.bg3, true: colors.accentMuted }}
                thumbColor={draft.includeWithoutKm ? colors.accent : colors.text2}
              />
            </View>

            <Text style={styles.sectionLabel}>{t('timeline.dateRange')}</Text>
            <View style={styles.chipRow}>
              {DATE_PRESETS.map((preset) => {
                const active = draft.datePreset === preset.key;
                return (
                  <TouchableOpacity
                    key={preset.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      haptic.selection();
                      setDraft((prev) => ({ ...prev, datePreset: preset.key }));
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(preset.labelKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <PrimaryButton label={t('timeline.apply')} onPress={() => onApply(draft)} style={styles.applyButton} />
        </View>
      </View>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.55)'
  },

  sheet: {
    backgroundColor: colors.bg1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm
  },

  handle: {
    alignSelf: 'center',
    backgroundColor: colors.border2,
    marginBottom: spacing.md
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md
  },

  title: {
    ...typography.h3
  },

  resetLink: {
    fontSize: typeScale.bodySmall,
    fontWeight: '600',
    color: colors.accent
  },

  content: {
    gap: spacing.md,
    paddingBottom: spacing.lg
  },

  sectionLabel: {
    ...typography.overline
  },

  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs
  },

  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
    backgroundColor: colors.bg3,
    borderWidth: 1,
    borderColor: colors.border1
  },

  chipActive: {
    backgroundColor: colors.accentMuted,
    borderColor: colors.accent
  },

  chipText: {
    fontSize: typeScale.captionLarge,
    fontWeight: '500',
    color: colors.text1
  },

  chipTextActive: {
    color: colors.accentText,
    fontWeight: '700'
  },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs
  },

  switchTextWrap: {
    flex: 1
  },

  switchTitle: {
    fontSize: typeScale.bodyMedium,
    fontWeight: '600',
    color: colors.text0
  },

  switchHint: {
    marginTop: 2,
    fontSize: typeScale.captionLarge,
    color: colors.text2
  },

  applyButton: {
    marginTop: spacing.sm
  }
});
