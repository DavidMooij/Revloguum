import React from 'react';
import { Dimensions, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { colors } from '../../../../theme/colors';
import { radius, spacing } from '../../../../theme/spacing';
import { typography, typeScale } from '../../../../theme/typography';
import { formatCost } from '../../../../utils/format';
import type { BarChartData } from '../charts/BarChart';
import BarChart from '../charts/BarChart';
import type { LineChartPoint } from '../charts/LineChart';
import LineChart from '../charts/LineChart';
import StatsDateRangeSelector from './StatsDateRangeSelector';
import type { StatsRangePreset } from '../../../../utils/statsDateRange';
import { useThemedStyles } from '@/theme/readability';

export type ExpandedChart =
  'price' | 'consumption' | 'monthlyFuel' | 'monthlyPayments' | 'yearlyPayments' | 'monthlyTotal' | 'monthlyKm' | null;

interface Props {
  chart: ExpandedChart;
  onClose: () => void;
  priceData: LineChartPoint[];
  consumptionData: LineChartPoint[];
  monthlyFuelData: BarChartData[];
  monthlyPaymentData: BarChartData[];
  yearlyPaymentData: BarChartData[];
  monthlyTotalData: BarChartData[];
  monthlyKmData: LineChartPoint[];
  rangePreset: StatsRangePreset;
  onRangePresetChange: (preset: StatsRangePreset) => void;
  customFromTs: number;
  customToTs: number;
  onCustomFromChange: (ts: number) => void;
  onCustomToChange: (ts: number) => void;
}

const CHART_WIDTH = Dimensions.get('window').width - spacing.lg * 2;

export default function ExpandedChartModal({
  chart,
  onClose,
  priceData,
  consumptionData,
  monthlyFuelData,
  monthlyPaymentData,
  yearlyPaymentData,
  monthlyTotalData,
  monthlyKmData,
  rangePreset,
  onRangePresetChange,
  customFromTs,
  customToTs,
  onCustomFromChange,
  onCustomToChange
}: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t, i18n } = useTranslation();
  const formatChartDate = (ts: number) =>
    new Date(ts).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short' });
  const formatDetailDate = (ts: number) =>
    new Date(ts).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short', year: 'numeric' });

  const details = getChartDetails(chart, t);
  const detailRows = getDetailRows(
    chart,
    {
      priceData,
      consumptionData,
      monthlyFuelData,
      monthlyPaymentData,
      yearlyPaymentData,
      monthlyTotalData,
      monthlyKmData
    },
    formatDetailDate
  );

  return (
    <Modal visible={chart !== null} animationType="slide" statusBarTranslucent>
      <SafeAreaView style={styles.modal}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{details.title}</Text>
            <Text style={styles.subtitle}>{details.unit}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeButton} hitSlop={12}>
            <Icon name="times" size={16} color={colors.text1} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <StatsDateRangeSelector
            preset={rangePreset}
            onPresetChange={onRangePresetChange}
            customFromTs={customFromTs}
            customToTs={customToTs}
            onCustomFromChange={onCustomFromChange}
            onCustomToChange={onCustomToChange}
          />

          <View style={styles.chartArea}>
            {chart === 'price' && priceData.length >= 2 && (
              <LineChart
                data={priceData}
                width={CHART_WIDTH}
                height={380}
                color={colors.accent}
                unit="CHF/L"
                formatY={(value) => value.toFixed(2)}
                formatX={formatChartDate}
                showDots
              />
            )}
            {chart === 'consumption' && consumptionData.length >= 2 && (
              <LineChart
                data={consumptionData}
                width={CHART_WIDTH}
                height={380}
                color={colors.accentBright}
                unit="L/100km"
                formatY={(value) => value.toFixed(1)}
                formatX={formatChartDate}
                showDots
              />
            )}
            {chart === 'monthlyFuel' && (
              <BarChart
                data={monthlyFuelData}
                width={CHART_WIDTH}
                height={380}
                color={colors.accentBright}
                formatValue={(value) => value.toFixed(0)}
              />
            )}
            {chart === 'monthlyPayments' && (
              <BarChart
                data={monthlyPaymentData}
                width={CHART_WIDTH}
                height={380}
                color={colors.warning}
                formatValue={(value) => value.toFixed(0)}
              />
            )}
            {chart === 'yearlyPayments' && (
              <BarChart
                data={yearlyPaymentData}
                width={CHART_WIDTH}
                height={380}
                color={colors.success}
                formatValue={(value) => value.toFixed(0)}
              />
            )}
            {chart === 'monthlyTotal' && (
              <BarChart
                data={monthlyTotalData}
                width={CHART_WIDTH}
                height={380}
                color={colors.accent}
                formatValue={(value) => value.toFixed(0)}
              />
            )}
            {chart === 'monthlyKm' && monthlyKmData.length >= 2 && (
              <LineChart
                data={monthlyKmData}
                width={CHART_WIDTH}
                height={380}
                color={colors.success}
                unit={t('stats.km')}
                formatY={(value) => value.toFixed(0)}
                showDots
              />
            )}
          </View>

          {detailRows.length > 0 ? (
            <View style={styles.detailList}>
              <Text style={styles.detailTitle}>{t('stats.details')}</Text>
              {detailRows.map((row, index) => (
                <View key={`${row.label}-${index}`} style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{row.label}</Text>
                  <Text style={styles.detailValue}>{row.value}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function getDetailRows(
  chart: ExpandedChart,
  data: {
    priceData: LineChartPoint[];
    consumptionData: LineChartPoint[];
    monthlyFuelData: BarChartData[];
    monthlyPaymentData: BarChartData[];
    yearlyPaymentData: BarChartData[];
    monthlyTotalData: BarChartData[];
    monthlyKmData: LineChartPoint[];
  },
  formatDate: (ts: number) => string
): { label: string; value: string }[] {
  const fromBarData = (rows: BarChartData[], format: (value: number) => string) =>
    rows.map((row) => ({ label: row.label, value: format(row.value) }));

  switch (chart) {
    case 'price':
      return data.priceData.map((point) => ({ label: formatDate(point.x), value: formatCost(point.y) }));
    case 'consumption':
      return data.consumptionData.map((point) => ({
        label: formatDate(point.x),
        value: `${point.y.toFixed(2)} L/100km`
      }));
    case 'monthlyFuel':
      return fromBarData(data.monthlyFuelData, formatCost);
    case 'monthlyPayments':
      return fromBarData(data.monthlyPaymentData, formatCost);
    case 'yearlyPayments':
      return fromBarData(data.yearlyPaymentData, formatCost);
    case 'monthlyTotal':
      return fromBarData(data.monthlyTotalData, formatCost);
    case 'monthlyKm':
      return data.monthlyKmData.map((point) => ({
        label: point.label ?? formatDate(point.x),
        value: `${point.y.toFixed(0)} km`
      }));
    default:
      return [];
  }
}

function getChartDetails(chart: ExpandedChart, t: (key: string) => string): { title: string; unit: string } {
  switch (chart) {
    case 'price':
      return { title: t('stats.gasPriceChart'), unit: 'CHF/L' };
    case 'consumption':
      return { title: t('stats.consumptionChart'), unit: 'L/100km' };
    case 'monthlyFuel':
      return { title: t('stats.fuelCostChart'), unit: 'CHF' };
    case 'monthlyPayments':
      return { title: t('stats.monthlyPaymentCostChart'), unit: 'CHF' };
    case 'yearlyPayments':
      return { title: t('stats.yearlyPaymentCostChart'), unit: 'CHF' };
    case 'monthlyTotal':
      return { title: t('stats.monthlyTotalCostChart'), unit: 'CHF' };
    case 'monthlyKm':
      return { title: t('stats.monthlyKmChart'), unit: t('stats.km') };
    default:
      return { title: '', unit: '' };
  }
}

const baseStyles = StyleSheet.create({
  modal: { flex: 1, backgroundColor: colors.bg0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border0
  },
  title: {
    ...typography.buttonLarge,
    fontWeight: '700',
    color: colors.text0
  },
  subtitle: {
    fontSize: typeScale.caption,
    color: colors.text2,
    marginTop: spacing.xxs
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.bg2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg
  },
  chartArea: {
    alignItems: 'center'
  },
  detailList: {
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    padding: spacing.md,
    gap: spacing.xs
  },
  detailTitle: {
    ...typography.overline,
    color: colors.text2,
    marginBottom: spacing.xs
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border0
  },
  detailLabel: {
    ...typography.bodySmall,
    color: colors.text1,
    flex: 1
  },
  detailValue: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.text0,
    fontVariant: ['tabular-nums']
  }
});
