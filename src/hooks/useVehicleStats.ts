import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { TFunction } from 'i18next';
import { getDatabase } from '../data/db/database';
import { SQLiteVehicleRepo } from '../data/repositories/SQLiteVehicleRepo';
import { SQLiteFuelRepo } from '../data/repositories/SQLiteFuelRepo';
import { SQLiteServiceEntryRepo } from '../data/repositories/SQLiteServiceEntryRepo';
import { SQLiteVehicleCostRepo } from '../data/repositories/SQLiteVehicleCostRepo';
import { SQLitePaymentTypeRepo } from '../data/repositories/SQLitePaymentTypeRepo';
import { SQLiteKmUpdateRepo } from '../data/repositories/SQLiteKmUpdateRepo';
import type { Vehicle } from '../domain/entities/Vehicle';
import type { FuelEntry, FuelStats } from '../domain/entities/FuelEntry';
import type { ServiceEntry, ServiceEntryWithDetails } from '../domain/entities/ServiceEntry';
import type { VehicleCost } from '../domain/entities/VehicleCost';
import type { KmUpdate } from '../domain/entities/KmUpdate';
import type { PaymentType } from '../domain/entities/PaymentType';
import type { StatsDateRange } from '../utils/statsDateRange';
import type { LineChartPoint } from '../screens/Vehicles/components/charts/LineChart';
import type { BarChartData } from '../screens/Vehicles/components/charts/BarChart';
import type { DonutSegment } from '../screens/Vehicles/components/charts/DonutChart';
import { colors } from '../theme/colors';
import { ServiceTypeLabelService } from '../domain/services/ServiceTypeLabelService';
import { PaymentTypeLabelService } from '@/domain/services/PaymentTypeLabelService';

const MAX_STATS_ROWS = 100000;
const DEFAULT_MONTH_BUCKETS = 6;
const MAX_MONTH_BUCKETS = 24;
const DEFAULT_YEAR_BUCKETS = 5;
const MAX_YEAR_BUCKETS = 10;

const SERVICE_TYPE_PALETTE = [
  colors.accent,
  colors.accentBright,
  colors.success,
  colors.warning,
  colors.danger,
  '#60A5FA',
  '#F472B6',
  '#34D399'
];

const PAYMENT_CATEGORY_PALETTE: string[] = [
  colors.accent,
  colors.warning,
  colors.success,
  '#60A5FA',
  '#F472B6',
  '#34D399',
  colors.accentBright,
  colors.bg4
];

interface MonthBucket {
  start: number;
  end: number;
  label: string;
}

interface YearBucket {
  start: number;
  end: number;
  label: string;
}

interface StatsSnapshot {
  moto: Vehicle;
  fuelEntries: FuelEntry[];
  serviceEntries: ServiceEntryWithDetails[];
  costs: VehicleCost[];
  kmUpdates: KmUpdate[];
  paymentIntervals: VehicleCost[];
  tyreEntries: ServiceEntry[];
  paymentTypes: PaymentType[];
}

function colorForPaymentCategory(category: string): string {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return PAYMENT_CATEGORY_PALETTE[hash % PAYMENT_CATEGORY_PALETTE.length];
}

function buildMonthBuckets(range: StatsDateRange, locale: string): MonthBucket[] {
  const endDate = range.to !== undefined ? new Date(range.to) : new Date();
  const endMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
  const startMonth =
    range.from !== undefined
      ? new Date(new Date(range.from).getFullYear(), new Date(range.from).getMonth(), 1)
      : new Date(endMonth.getFullYear(), endMonth.getMonth() - (DEFAULT_MONTH_BUCKETS - 1), 1);
  const minStart = new Date(endMonth.getFullYear(), endMonth.getMonth() - (MAX_MONTH_BUCKETS - 1), 1);
  const clampedStart = startMonth < minStart ? minStart : startMonth;
  const buckets: MonthBucket[] = [];

  for (let offset = 0; ; offset++) {
    const date = new Date(clampedStart.getFullYear(), clampedStart.getMonth() + offset, 1);
    if (date > endMonth) break;
    buckets.push({
      start: date.getTime(),
      end: new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999).getTime(),
      label: date.toLocaleString(locale, { month: 'short' })
    });
  }

  return buckets;
}

function buildYearBuckets(range: StatsDateRange): YearBucket[] {
  const endYear = (range.to !== undefined ? new Date(range.to) : new Date()).getFullYear();
  const rawStartYear =
    range.from !== undefined ? new Date(range.from).getFullYear() : endYear - (DEFAULT_YEAR_BUCKETS - 1);
  const startYear = Math.max(rawStartYear, endYear - (MAX_YEAR_BUCKETS - 1));
  const buckets: YearBucket[] = [];

  for (let year = startYear; year <= endYear; year++) {
    buckets.push({
      start: new Date(year, 0, 1).getTime(),
      end: new Date(year, 11, 31, 23, 59, 59, 999).getTime(),
      label: String(year)
    });
  }

  return buckets;
}

function sumInBucket<T>(
  entries: T[],
  bucket: { start: number; end: number },
  getDate: (entry: T) => number,
  getValue: (entry: T) => number
): number {
  let total = 0;
  for (const entry of entries) {
    const date = getDate(entry);
    if (date >= bucket.start && date <= bucket.end) total += getValue(entry);
  }
  return total;
}

function computeFuelStats(entries: FuelEntry[]): FuelStats {
  const totalLiters = entries.reduce((sum, entry) => sum + entry.liters, 0);
  const totalCost = entries.reduce((sum, entry) => sum + entry.cost, 0);
  const totalEntries = entries.length;
  if (entries.length === 0) {
    return { totalLiters: 0, totalCost: 0, totalEntries: 0, avgCostPerLiter: 0, avgConsumption: 0 };
  }

  let minOdo = entries[0].odometerKm;
  let maxOdo = entries[0].odometerKm;
  for (const entry of entries) {
    if (entry.odometerKm < minOdo) minOdo = entry.odometerKm;
    if (entry.odometerKm > maxOdo) maxOdo = entry.odometerKm;
  }
  const kmRange = maxOdo - minOdo;

  return {
    totalLiters,
    totalCost,
    totalEntries,
    avgCostPerLiter: totalLiters > 0 ? totalCost / totalLiters : 0,
    avgConsumption: kmRange > 0 ? (totalLiters / kmRange) * 100 : 0
  };
}

function aggregateServiceCostsByType(entries: ServiceEntryWithDetails[]): { name: string; translationKey?: string; total: number }[] {
  const byType = new Map<string, { name: string; translationKey?: string; total: number }>();
  for (const entry of entries) {
    if (entry.cost == null) continue;
    const existing = byType.get(entry.serviceTypeId) ?? {
      name: entry.serviceTypeName,
      translationKey: entry.translationKey,
      total: 0
    };
    existing.total += entry.cost;
    byType.set(entry.serviceTypeId, existing);
  }
  return [...byType.values()].sort((a, b) => b.total - a.total);
}

function aggregateCostsByCategory(costs: VehicleCost[]): { category: string; total: number }[] {
  const byCategory = new Map<string, number>();
  for (const cost of costs) {
    byCategory.set(cost.category, (byCategory.get(cost.category) ?? 0) + cost.amount);
  }
  return [...byCategory.entries()].map(([category, total]) => ({ category, total }));
}

function buildMonthlyData(
  fuelEntries: FuelEntry[],
  serviceEntries: ServiceEntryWithDetails[],
  vehicleCostEntries: VehicleCost[],
  buckets: MonthBucket[]
): BarChartData[] {
  return buckets.map((bucket) => {
    const fuelCost = sumInBucket(fuelEntries, bucket, (entry) => entry.dateTs, (entry) => entry.cost);
    const serviceCost = sumInBucket(serviceEntries, bucket, (entry) => entry.dateTs, (entry) => entry.cost ?? 0);
    const otherCost = sumInBucket(vehicleCostEntries, bucket, (entry) => entry.dateTs, (entry) => entry.amount);
    return {
      label: bucket.label,
      value: fuelCost + serviceCost + otherCost,
      color: colors.accent
    };
  });
}

function buildMonthlyKmData(readings: { dateTs: number; odometerKm: number }[], buckets: MonthBucket[]): LineChartPoint[] {
  if (readings.length === 0) return [];

  const lastOdoPerMonth = buckets.map((bucket) => {
    const inMonth = readings.filter((entry) => entry.dateTs >= bucket.start && entry.dateTs <= bucket.end);
    if (inMonth.length === 0) return null;
    return Math.max(...inMonth.map((entry) => entry.odometerKm));
  });

  const points: LineChartPoint[] = [];
  for (let i = 1; i < buckets.length; i++) {
    const current = lastOdoPerMonth[i];
    if (current === null) continue;
    let previous: number | null = null;
    for (let j = i - 1; j >= 0; j--) {
      if (lastOdoPerMonth[j] !== null) {
        previous = lastOdoPerMonth[j];
        break;
      }
    }
    if (previous === null) continue;
    const km = current - previous;
    if (km <= 0) continue;
    points.push({
      x: new Date(buckets[i].start).getTime(),
      y: km,
      label: buckets[i].label
    });
  }
  return points;
}

function buildMonthlyPaymentCostData(costs: VehicleCost[], buckets: MonthBucket[]): BarChartData[] {
  return buckets.map((bucket) => ({
    label: bucket.label,
    value: sumInBucket(costs, bucket, (entry) => entry.dateTs, (entry) => entry.amount),
    color: colors.warning
  }));
}

function buildYearlyPaymentCostData(costs: VehicleCost[], buckets: YearBucket[]): BarChartData[] {
  return buckets.map((bucket) => ({
    label: bucket.label,
    value: sumInBucket(costs, bucket, (entry) => entry.dateTs, (entry) => entry.amount),
    color: colors.success
  }));
}

export interface TyreDataPoint {
  dateTs: number;
  odometerKm: number;
  kmSincePrev: number | null;
  notes: string | null;
}

export interface VehicleStatsData {
  moto: Vehicle;
  hasAnyData: boolean;
  hasRangeData: boolean;
  count: number;
  serviceCost: number;
  fuelStats: FuelStats;
  otherCost: number;
  totalCost: number;
  averageFuelFillUpLiters: number;
  operatingCostPerKm: number | null;
  fullCostPerKm: number | null;
  costDonutData: DonutSegment[];
  paymentTypeCostData: DonutSegment[];
  monthlyPaymentCostBarData: BarChartData[];
  yearlyPaymentCostBarData: BarChartData[];
  monthlyPaymentEstimate: number;
  serviceTypeCostData: DonutSegment[];
  priceLineData: LineChartPoint[];
  consumptionLineData: LineChartPoint[];
  monthlyFuelCostBarData: BarChartData[];
  monthlyTotalCostBarData: BarChartData[];
  monthlyKmLineData: LineChartPoint[];
  tyreData: TyreDataPoint[];
}

function buildVehicleStats(snapshot: StatsSnapshot, range: StatsDateRange | undefined, t: TFunction, locale: string): VehicleStatsData {
  const from = range?.from;
  const to = range?.to;
  const inRange = (ts: number) => (from === undefined || ts >= from) && (to === undefined || ts <= to);

  const { moto, paymentTypes, paymentIntervals } = snapshot;
  const paymentTypeById = new Map(paymentTypes.map((pt) => [pt.id, pt]));

  const allFuelStats = computeFuelStats(snapshot.fuelEntries);
  const allServiceCost = snapshot.serviceEntries.reduce((sum, entry) => sum + (entry.cost ?? 0), 0);
  const allOtherCost = snapshot.costs.reduce((sum, cost) => sum + cost.amount, 0);
  const allCostsByCategory = aggregateCostsByCategory(snapshot.costs);
  const totalCost = allServiceCost + allFuelStats.totalCost + allOtherCost;
  const operatingCosts = totalCost;
  const totalKm = Math.max(0, moto.currentOdometer - moto.baseOdometer);
  const averageFuelFillUpLiters = allFuelStats.totalEntries > 0 ? allFuelStats.totalLiters / allFuelStats.totalEntries : 0;
  const operatingCostPerKm = totalKm > 0 ? operatingCosts / totalKm : null;
  const fullCostPerKm =
    totalKm > 0 && moto.residualValue != null
      ? ((moto.purchasePrice ?? 0) - moto.residualValue + operatingCosts) / totalKm
      : null;

  const insuranceCost = allCostsByCategory.find((c) => c.category === 'insurance')?.total ?? 0;
  const maintenanceCost = allCostsByCategory.find((c) => c.category === 'maintenance')?.total ?? 0;
  const otherVehicleCost = allCostsByCategory
    .filter((c) => c.category !== 'insurance' && c.category !== 'maintenance')
    .reduce((sum, c) => sum + c.total, 0);

  const costDonutData: DonutSegment[] = [
    { label: 'stats.service', value: allServiceCost, color: colors.accent },
    { label: 'stats.fuel', value: allFuelStats.totalCost, color: colors.accentBright },
    { label: 'stats.insurance', value: insuranceCost, color: colors.warning },
    { label: 'stats.maintenance', value: maintenanceCost, color: colors.success },
    { label: 'stats.other', value: otherVehicleCost, color: colors.bg4 }
  ].filter((entry) => entry.value > 0);

  const fuelEntries = snapshot.fuelEntries.filter((entry) => inRange(entry.dateTs));
  const serviceEntries = snapshot.serviceEntries.filter((entry) => inRange(entry.dateTs));
  const costs = snapshot.costs.filter((entry) => inRange(entry.dateTs));
  const kmUpdates = snapshot.kmUpdates.filter((entry) => inRange(entry.dateTs));
  const tyreEntries = snapshot.tyreEntries.filter((entry) => inRange(entry.dateTs));
  const hasAnyData =
    snapshot.fuelEntries.length > 0 ||
    snapshot.serviceEntries.length > 0 ||
    snapshot.costs.length > 0 ||
    snapshot.kmUpdates.length > 0 ||
    snapshot.paymentIntervals.length > 0;
  const hasRangeData = fuelEntries.length > 0 || serviceEntries.length > 0 || costs.length > 0 || kmUpdates.length > 0;

  const serviceTypeCosts = aggregateServiceCostsByType(serviceEntries);
  const serviceTypeCostData: DonutSegment[] = serviceTypeCosts
    .filter((entry) => entry.total > 0)
    .map((entry, index) => ({
      label: ServiceTypeLabelService.getLabel(entry, t),
      value: entry.total,
      color: SERVICE_TYPE_PALETTE[index % SERVICE_TYPE_PALETTE.length]
    }));

  const costsByCategory = aggregateCostsByCategory(costs);
  const paymentTypeCostData: DonutSegment[] = costsByCategory
    .filter((entry) => entry.total > 0)
    .map((entry) => {
      const paymentType = paymentTypeById.get(entry.category);
      return {
        label: paymentType
          ? PaymentTypeLabelService.getLabel(paymentType, t)
          : (() => {
              const key = `costs.categories.${entry.category}`;
              const translated = t(key);
              return translated === key ? entry.category : translated;
            })(),
        value: entry.total,
        color: colorForPaymentCategory(entry.category)
      };
    });

  const priceLineData: LineChartPoint[] = fuelEntries
    .filter((entry) => entry.liters > 0)
    .map((entry) => ({
      x: entry.dateTs,
      y: parseFloat((entry.cost / entry.liters).toFixed(3))
    }));

  const consumptionLineData: LineChartPoint[] = fuelEntries
    .slice(1)
    .map((entry, index) => {
      const previous = fuelEntries[index];
      const km = entry.odometerKm - previous.odometerKm;
      if (km <= 0) return null;
      return {
        x: entry.dateTs,
        y: parseFloat(((entry.liters / km) * 100).toFixed(2))
      };
    })
    .filter(Boolean) as LineChartPoint[];

  const monthBuckets = buildMonthBuckets(range ?? {}, locale);
  const yearBuckets = buildYearBuckets(range ?? {});

  const monthlyFuelCostBarData: BarChartData[] = monthBuckets.map((bucket) => ({
    label: bucket.label,
    value: sumInBucket(fuelEntries, bucket, (entry) => entry.dateTs, (entry) => entry.cost),
    color: colors.accentBright
  }));

  const monthlyTotalCostBarData = buildMonthlyData(fuelEntries, serviceEntries, costs, monthBuckets);
  const monthlyPaymentCostBarData = buildMonthlyPaymentCostData(costs, monthBuckets);
  const yearlyPaymentCostBarData = buildYearlyPaymentCostData(costs, yearBuckets);

  const monthlyPaymentEstimate = paymentIntervals.reduce((sum, interval) => {
    if (interval.intervalType === 'monthly') return sum + interval.amount;
    if (interval.intervalType === 'yearly') return sum + interval.amount / 12;
    if (interval.intervalType === 'custom' && interval.intervalDays) {
      return sum + (interval.amount * 30) / interval.intervalDays;
    }
    return sum;
  }, 0);

  const monthlyKmLineData = buildMonthlyKmData([...fuelEntries, ...kmUpdates], monthBuckets);

  const tyreData: TyreDataPoint[] = tyreEntries.map((entry, index) => ({
    dateTs: entry.dateTs,
    odometerKm: entry.odometerKm,
    kmSincePrev: index > 0 ? entry.odometerKm - tyreEntries[index - 1].odometerKm : null,
    notes: entry.notes
  }));

  return {
    moto,
    hasAnyData,
    hasRangeData,
    count: snapshot.serviceEntries.length,
    serviceCost: allServiceCost,
    fuelStats: allFuelStats,
    otherCost: allOtherCost,
    totalCost,
    averageFuelFillUpLiters,
    operatingCostPerKm,
    fullCostPerKm,
    costDonutData,
    paymentTypeCostData,
    monthlyPaymentCostBarData,
    yearlyPaymentCostBarData,
    monthlyPaymentEstimate,
    serviceTypeCostData,
    priceLineData,
    consumptionLineData,
    monthlyFuelCostBarData,
    monthlyTotalCostBarData,
    monthlyKmLineData,
    tyreData
  };
}

export function useVehicleStats(
  vehicleId: string,
  enabled = true,
  range?: StatsDateRange
): VehicleStatsData | null {
  const { t, i18n } = useTranslation();
  const [snapshot, setSnapshot] = useState<StatsSnapshot | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let cancelled = false;

      (async () => {
        const db = await getDatabase();
        const fuelRepo = new SQLiteFuelRepo(db);

        const moto = await new SQLiteVehicleRepo(db).getById(vehicleId);
        if (!moto || cancelled) return;

        const [fuelEntries, serviceEntries, costs, kmUpdates, paymentIntervals, tyreEntries, paymentTypes] = await Promise.all([
          fuelRepo.fetchFiltered({ vehicleId, limit: MAX_STATS_ROWS }),
          new SQLiteServiceEntryRepo(db).fetchFiltered({ vehicleId, limit: MAX_STATS_ROWS }),
          new SQLiteVehicleCostRepo(db).getAll(vehicleId),
          new SQLiteKmUpdateRepo(db).fetchForVehicle(vehicleId),
          new SQLiteVehicleCostRepo(db).getIntervals(vehicleId),
          new SQLiteServiceEntryRepo(db).getAllByTypeForVehicle(vehicleId, 'sys_tyre'),
          new SQLitePaymentTypeRepo(db).getAll()
        ]);

        if (cancelled) return;
        setSnapshot({
          moto,
          fuelEntries: [...fuelEntries].reverse(),
          serviceEntries,
          costs,
          kmUpdates,
          paymentIntervals,
          tyreEntries,
          paymentTypes
        });
      })();

      return () => {
        cancelled = true;
      };
    }, [vehicleId, enabled])
  );

  return useMemo(
    () => (snapshot ? buildVehicleStats(snapshot, range, t, i18n.language) : null),
    [snapshot, range?.from, range?.to, t, i18n.language]
  );
}
