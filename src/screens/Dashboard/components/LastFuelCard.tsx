import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { typography, typeScale } from '../../../theme/typography';
import { formatCost } from '../../../utils/format';
import { formatDateRelative } from '../../../utils/date';
import type { FuelEntry } from '../../../domain/entities/FuelEntry';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  entry: FuelEntry | null;
  /** Average consumption of this fill-up in L/100km, when enough data exists. */
  consumption: number | null;
  /** Difference to the previous fill-up's consumption (positive = worse). */
  consumptionTrend: number | null;
  onPress: () => void;
  t: any;
}

const TREND_EPSILON = 0.05;

export default function LastFuelCard({ entry, consumption, consumptionTrend, onPress, t }: Props) {
  const styles = useThemedStyles(baseStyles);
  const pricePerLiter = entry && entry.liters > 0 ? entry.cost / entry.liters : null;

  let trendDirection: 'down' | 'up' | 'flat' | null = null;
  if (consumptionTrend != null) {
    if (consumptionTrend < -TREND_EPSILON) trendDirection = 'down';
    else if (consumptionTrend > TREND_EPSILON) trendDirection = 'up';
    else trendDirection = 'flat';
  }

  let trendLabel = t('dashboard.consumptionSame');
  if (trendDirection === 'down') trendLabel = t('dashboard.consumptionLower');
  else if (trendDirection === 'up') trendLabel = t('dashboard.consumptionHigher');

  let trendIcon = 'minus';
  if (trendDirection === 'down') trendIcon = 'arrow-down';
  else if (trendDirection === 'up') trendIcon = 'arrow-up';

  const trendColor = colors.text1;
  const trendBackground = colors.bg2;

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={onPress}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Icon name="gas-pump" size={13} color={colors.accent} />

          <Text style={styles.title}>{t('dashboard.lastFuel')}</Text>
        </View>

        <Icon name="chevron-right" size={12} color={colors.text3} />
      </View>

      {!entry ? (
        <Text style={styles.empty}>{t('dashboard.noFuel')}</Text>
      ) : (
        <>
          <View style={styles.mainRow}>
            <View>
              <Text style={styles.big}>{entry.liters.toFixed(1)} L</Text>

              <Text style={styles.sub}>{formatDateRelative(entry.dateTs)}</Text>
            </View>

            <View style={styles.price}>
              <Text style={styles.money}>{formatCost(entry.cost)}</Text>

              {pricePerLiter !== null && <Text style={styles.sub}>{formatCost(pricePerLiter)}/L</Text>}
            </View>
          </View>

          {consumption !== null && (
            <View style={styles.consumptionRow}>
              <Text style={styles.consumptionText}>{t('dashboard.consumptionAvg', { value: consumption.toFixed(1) })}</Text>

              {trendDirection && (
                <View style={[styles.trendPill, { backgroundColor: trendBackground }]} accessible accessibilityLabel={trendLabel}>
                  <Icon name={trendIcon} size={9} color={trendColor} />
                  {consumptionTrend != null && trendDirection !== 'flat' && (
                    <Text style={[styles.trendText, { color: trendColor }]}>{Math.abs(consumptionTrend).toFixed(1)}</Text>
                  )}
                </View>
              )}
            </View>
          )}
        </>
      )}
    </TouchableOpacity>
  );
}

const baseStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    padding: spacing.md,
    gap: spacing.sm
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },

  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },

  title: {
    ...typography.overline
  },

  mainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },

  big: {
    fontSize: typeScale.titleXL,
    fontWeight: '800',
    color: colors.text0
  },

  money: {
    fontSize: typeScale.titleSmall,
    fontWeight: '700',
    color: colors.successText,
    textAlign: 'right'
  },

  price: {
    alignItems: 'flex-end'
  },

  sub: {
    fontSize: typeScale.captionLarge,
    color: colors.text2,
    marginTop: 2
  },

  consumptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border1,
    paddingTop: spacing.sm
  },

  consumptionText: {
    fontSize: typeScale.captionLarge,
    color: colors.text1,
    fontWeight: '600'
  },

  trendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2
  },

  trendText: {
    fontSize: typeScale.micro,
    fontWeight: '800'
  },

  empty: {
    color: colors.text2,
    fontSize: typeScale.bodySmall
  }
});
