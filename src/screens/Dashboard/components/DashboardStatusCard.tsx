import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { typeScale, typography } from '../../../theme/typography';
import { useThemedStyles } from '@/theme/readability';

export interface DashboardStatusRow {
  id: string;
  icon: string;
  title: string;
  detail: string;
  value?: string;
  onPress: () => void;
}

interface Props {
  title: string;
  rows: DashboardStatusRow[];
  tone?: 'normal' | 'warning';
}

export default function DashboardStatusCard({ title, rows, tone = 'normal' }: Props) {
  const styles = useThemedStyles(baseStyles);
  if (rows.length === 0) return null;

  const isWarning = tone === 'warning';

  return (
    <View style={styles.card}>
      {isWarning && <View style={styles.warningBar} />}

      <View style={styles.sectionHeader}>
        <View style={[styles.sectionDot, { backgroundColor: isWarning ? colors.warning : colors.accent }]} />
        <Text style={[styles.sectionTitle, isWarning && { color: colors.warningText }]}>{title}</Text>
      </View>

      {rows.map((row, index) => (
        <TouchableOpacity
          key={row.id}
          style={[styles.row, index > 0 && styles.rowDivider]}
          onPress={row.onPress}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <View style={[styles.iconWrap, isWarning && styles.iconWrapWarning]}>
            <Icon name={row.icon} size={14} color={isWarning ? colors.warning : colors.accent} />
          </View>

          <View style={styles.rowContent}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {row.title}
            </Text>
            <Text style={[styles.rowDetail, isWarning && { color: colors.warningText }]} numberOfLines={2}>
              {row.detail}
            </Text>
          </View>

          {row.value && <Text style={[styles.rowValue, isWarning && { color: colors.warningText }]}>{row.value}</Text>}

          <Icon name="chevron-right" size={10} color={colors.text3} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border1,
    overflow: 'hidden'
  },

  warningBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: colors.warning
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs
  },

  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },

  sectionTitle: {
    ...typography.overline
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 58
  },

  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border1
  },

  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center'
  },

  iconWrapWarning: {
    backgroundColor: colors.warningMuted
  },

  rowContent: {
    flex: 1
  },

  rowTitle: {
    fontSize: typeScale.bodyMedium,
    fontWeight: '700',
    color: colors.text0
  },

  rowDetail: {
    marginTop: 1,
    fontSize: typeScale.captionLarge,
    color: colors.text2
  },

  rowValue: {
    fontSize: typeScale.bodySmall,
    fontWeight: '800',
    color: colors.text0
  }
});
