import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { TimelineItemType } from '../../../domain/entities/TimelineItem';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { typeScale, typography } from '../../../theme/typography';
import { useThemedStyles } from '@/theme/readability';

export interface TimelineRowData {
  key: string;
  id: string;
  type: TimelineItemType;
  icon: string;
  dateTs: number;
  odometerKm: number | null;
  kmText: string;
  subtitle: string;
  amountText: string | null;
  monthLabel: string | null;
  yearChange: boolean;
  gapLabel: string | null;
  implausible: boolean;
  /** Newer odometer reading used for the implausibility comparison. */
  implausibleReferenceKm: number | null;
  /** Date of that newer odometer reading. */
  implausibleReferenceDateTs: number | null;
  repeatDate: boolean;
  groupId: string | null;
}

interface Props {
  item: TimelineRowData;
  onPress: () => void;
  onLongPress: () => void;
}

const DATE_COL_WIDTH = 44;
const RAIL_COL_WIDTH = 36;

export const TIMELINE_DATE_COL_WIDTH = DATE_COL_WIDTH;
export const TIMELINE_RAIL_COL_WIDTH = RAIL_COL_WIDTH;

const TYPE_TINTS: Record<TimelineItemType, { tint: string; muted: string }> = {
  fuel: { tint: '#60A5FA', muted: 'rgba(96,165,250,0.12)' },
  service: { tint: colors.accentBright, muted: colors.accentMuted },
  cost: { tint: colors.warningText, muted: colors.warningMuted },
  km: { tint: colors.successText, muted: colors.successMuted }
};

export default function TimelineRow({ item, onPress, onLongPress }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { i18n } = useTranslation();
  const date = new Date(item.dateTs);
  const day = String(date.getDate()).padStart(2, '0');
  const monthShort = date.toLocaleDateString(i18n.language, { month: 'short' }).replace('.', '').toUpperCase();
  const tint = TYPE_TINTS[item.type];
  const hollow = item.odometerKm === null;

  return (
    <View style={styles.wrap}>
      <View style={styles.railLine} pointerEvents="none" />

      {item.monthLabel ? (
        <View style={styles.monthRow}>
          <Text style={[styles.monthText, item.yearChange && styles.monthTextAccent]}>{item.monthLabel}</Text>
        </View>
      ) : null}

      <View style={styles.row}>
        <View style={styles.dateCol}>
          <Text style={[styles.dateDay, item.repeatDate && styles.dateDim]}>{day}</Text>
          <Text style={[styles.dateMonth, item.repeatDate && styles.dateDim]}>{monthShort}</Text>
        </View>

        <View style={styles.railCol}>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: hollow ? colors.bg0 : tint.muted,
                borderWidth: hollow ? 1 : 0,
                borderColor: colors.border2
              }
            ]}
          >
            <Icon name={item.icon} size={12} color={item.implausible ? colors.dangerText : tint.tint} />
          </View>
          {item.implausible ? <View style={styles.warnDot} /> : null}
        </View>

        <TouchableOpacity
          style={[styles.card, item.implausible && styles.cardWarning]}
          onPress={onPress}
          onLongPress={onLongPress}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          {item.type === 'cost' ? (
            <View style={styles.cardTop}>
              <Text style={styles.cardKm} numberOfLines={1}>
                {item.subtitle}
              </Text>
              {item.amountText ? <Text style={styles.cardAmount}>{item.amountText}</Text> : null}
            </View>
          ) : (
            <>
              <View style={styles.cardTop}>
                <Text style={[styles.cardKm, item.implausible && styles.cardKmWarning]} numberOfLines={1}>
                  {item.kmText}
                </Text>
                {item.implausible ? <Icon name="exclamation-triangle" size={10} color={colors.dangerText} /> : null}
              </View>

              <View style={styles.cardBottom}>
                <Text style={styles.cardSubtitle} numberOfLines={2}>
                  {item.subtitle}
                </Text>
                {item.amountText ? <Text style={styles.cardAmount}>{item.amountText}</Text> : null}
              </View>
            </>
          )}
        </TouchableOpacity>
      </View>

      {item.gapLabel ? <Text style={styles.gapText}>{item.gapLabel}</Text> : null}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  wrap: {
    position: 'relative'
  },

  railLine: {
    position: 'absolute',
    left: DATE_COL_WIDTH + RAIL_COL_WIDTH / 2 - 0.5,
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: colors.border1
  },

  monthRow: {
    paddingLeft: DATE_COL_WIDTH + RAIL_COL_WIDTH + spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.sm
  },

  monthText: {
    ...typography.overline,
    color: colors.text2
  },

  monthTextAccent: {
    color: colors.accentText,
    fontWeight: '800'
  },

  row: {
    flexDirection: 'row'
  },

  dateCol: {
    width: DATE_COL_WIDTH,
    alignItems: 'center'
  },

  dateDay: {
    fontSize: typeScale.bodyLarge,
    fontWeight: '800',
    color: colors.text0
  },

  dateMonth: {
    marginTop: 2,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: colors.text2
  },

  dateDim: {
    opacity: 0.35
  },

  railCol: {
    width: RAIL_COL_WIDTH,
    alignItems: 'center'
  },

  badge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },

  warnDot: {
    position: 'absolute',
    top: -2,
    right: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
    borderWidth: 2,
    borderColor: colors.bg0
  },

  card: {
    flex: 1,
    marginRight: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 2
  },

  cardWarning: {
    borderColor: colors.danger
  },

  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs
  },

  cardKm: {
    flex: 1,
    fontSize: typeScale.body,
    fontWeight: '800',
    color: colors.text0
  },

  cardKmWarning: {
    color: colors.dangerText
  },

  cardSubtitle: {
    flex: 1,
    fontSize: typeScale.captionLarge,
    color: colors.text2
  },

  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },

  cardAmount: {
    fontSize: typeScale.captionLarge,
    fontWeight: '700',
    color: colors.text1,
    fontVariant: ['tabular-nums']
  },

  gapText: {
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
    paddingLeft: DATE_COL_WIDTH + RAIL_COL_WIDTH + spacing.md,
    fontSize: typeScale.caption,
    fontWeight: '600',
    letterSpacing: 0.2,
    color: colors.text2
  }
});
