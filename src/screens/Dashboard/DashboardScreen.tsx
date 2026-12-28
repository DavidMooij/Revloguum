import React, { useState, useCallback, useEffect, useRef } from 'react';
import { SQLiteVehicleCostRepo } from '../../data/repositories/SQLiteVehicleCostRepo';
import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { RootStackParamList } from '../../app/navigation/routes';
import { colors } from '../../theme/colors';
import { typography, typeScale } from '../../theme/typography';
import { spacing, radius } from '../../theme/spacing';
import { useVehicles } from '../../hooks/useVehicles';
import { getDatabase } from '../../data/db/database';
import { SQLiteServiceEntryRepo } from '../../data/repositories/SQLiteServiceEntryRepo';
import { SQLiteServiceTypeRepo } from '../../data/repositories/SQLiteServiceTypeRepo';
import { SQLiteVehicleRepo } from '../../data/repositories/SQLiteVehicleRepo';
import type { FuelEntry } from '../../domain/entities/FuelEntry';
import { SQLiteFuelRepo as FuelRepo } from '../../data/repositories/SQLiteFuelRepo';
import { haptic } from '@/utils/haptics';
import QuickFuelModal from '../Fuel/QuickFuelModal';
import VehicleSelector from './components/VehicleSelector';
import DashboardStatusCard, { type DashboardStatusRow } from './components/DashboardStatusCard';
import { formatCost } from '@/utils/format';
import LastFuelCard from './components/LastFuelCard';
import { getVehicleFunFact } from '@/utils/vehicleFunFact';
import { useServiceTypeLabel } from '@/hooks/useServiceTypeLabel';
import { usePaymentTypes } from '@/hooks/usePaymentTypes';
import { usePaymentTypeLabel } from '@/hooks/usePaymentTypeLabel';
import { useFeedback } from '../components/feedback/Feedbackprovider';
import { useAppStore } from '@/store/appStore';
import { syncNotifications } from '@/notifications/syncNotifications';
import { readLatestOdometerUpdateTs, recalculateVehicleOdometer } from '@/utils/updateVehicleOdometer';
import { daysSince, formatDateShort } from '@/utils/date';
import { useKmUpdates } from '@/hooks/useKmUpdates';
import KmUpdateModal, { type KmUpdateFormData } from '../KmUpdates/KmUpdateModal';
import { computeServiceDueStatus, isServiceOverdue } from '@/domain/services/serviceDue';
import { computePaymentDueSummary, DEFAULT_PAYMENT_HORIZON_DAYS, type PaymentDueOccurrence } from '@/domain/services/paymentDue';
import { MS_PER_DAY } from '@/domain/constants';
import * as Notifications from 'expo-notifications';
import FuelActionButton from './components/FuelActionButton';
import FuelReceiptCameraModal from '../Fuel/FuelReceiptCameraModal';
import { useFuelSettings } from '@/hooks/useFuelSettings';
import { useOpenFuelReceipts } from '@/hooks/useOpenFuelReceipts';
import { fuelReceiptExpiresAt, type CreateOpenFuelReceiptInput, type OpenFuelReceipt } from '@/domain/entities/OpenFuelReceipt';
import AlertModal from '../components/AlertModal';
import { OPEN_FUEL_RECEIPT_NOTIFICATION_TYPE } from '@/notifications/syncOpenFuelReceiptNotifications';
import type { FuelButtonAction } from '@/domain/entities/FuelSettings';
import { useThemedStyles } from '@/theme/readability';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const STALE_ODOMETER_DAYS = 30;
const RECEIPT_EXPIRY_WARNING_DAYS = 3;

export interface OverdueItem {
  serviceTypeId: string;
  serviceTypeName: string;
  serviceTypeIcon: string;
  translationKey?: string;
  kmOverdue: number | null;
  daysOverdue: number | null;
  nextKm: number | null;
  nextDays: number | null;
  neverDone: boolean;
}

export interface NextServiceItem {
  serviceTypeId: string;
  serviceTypeName: string;
  serviceTypeIcon: string;
  translationKey?: string;
  nextKm: number | null;
  nextDays: number | null;
}

interface DashboardData {
  lastFuel: FuelEntry | null;
  fuelConsumption: number | null;
  fuelConsumptionTrend: number | null;
  odometerStandTs: number | null;
  monthCost: number;
  overdueItems: OverdueItem[];
  overduePayments: PaymentDueOccurrence[];
  nextService: NextServiceItem | null;
  nextPayment: PaymentDueOccurrence | null;
}

const EMPTY_DASHBOARD_DATA: DashboardData = {
  lastFuel: null,
  fuelConsumption: null,
  fuelConsumptionTrend: null,
  odometerStandTs: null,
  monthCost: 0,
  overdueItems: [],
  overduePayments: [],
  nextService: null,
  nextPayment: null
};

function computeFuelConsumption(entry: FuelEntry | null, previous: FuelEntry | null): number | null {
  if (!entry || !previous || entry.liters <= 0) return null;
  const km = entry.odometerKm - previous.odometerKm;
  if (km <= 0) return null;
  return (entry.liters / km) * 100;
}

function currentMonthRange(now: Date = new Date()): { startTs: number; endTs: number } {
  return {
    startTs: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
    endTs: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()
  };
}

function computeNextServiceScore(status: {
  nextDays: number | null;
  nextKm: number | null;
  interval: { intervalDays?: number; intervalKm?: number };
}): number {
  const scores: number[] = [];

  if (status.nextDays !== null && status.interval.intervalDays) {
    scores.push(status.nextDays / status.interval.intervalDays);
  }

  if (status.nextKm !== null && status.interval.intervalKm) {
    scores.push(status.nextKm / status.interval.intervalKm);
  }

  return scores.length ? Math.min(...scores) : Number.POSITIVE_INFINITY;
}

export default function DashboardScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const getLabel = useServiceTypeLabel();
  const getPaymentTypeLabel = usePaymentTypeLabel();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { showToast } = useFeedback();
  const { paymentTypes } = usePaymentTypes();
  const { vehicles, activeVehicleId, setActiveVehicleId, refresh } = useVehicles();
  const activeVehicle = vehicles.find((m) => m.id === activeVehicleId) ?? vehicles[0] ?? null;
  const areVehiclesReady = useAppStore((s) => s.areVehiclesReady);
  const { settings: fuelSettings, loading: fuelSettingsLoading } = useFuelSettings();
  const {
    receipts,
    createReceipt,
    discardReceipt,
    completeReceipt,
    refresh: refreshReceipts
  } = useOpenFuelReceipts(activeVehicle?.id);
  const { getReferenceOdometer, addUpdate } = useKmUpdates(activeVehicle?.id ?? null);
  const [data, setData] = useState<DashboardData>(EMPTY_DASHBOARD_DATA);
  const [fuelModalVisible, setFuelModalVisible] = useState(false);
  const [selectedOpenReceipt, setSelectedOpenReceipt] = useState<OpenFuelReceipt | null>(null);
  const [discardReceiptTarget, setDiscardReceiptTarget] = useState<OpenFuelReceipt | null>(null);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [kmModalVisible, setKmModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const loadSeqRef = useRef(0);
  const coldStartHandledRef = useRef(false);
  const cameraOpenedOnStartRef = useRef(false);
  const paymentTypeById = new Map(paymentTypes.map((pt) => [pt.id, pt]));

  const loadData = useCallback(async (vehicleId: string | null) => {
    const seq = ++loadSeqRef.current;

    if (!vehicleId) {
      setData(EMPTY_DASHBOARD_DATA);
      return;
    }

    const db = await getDatabase();
    const vehicleRepo = new SQLiteVehicleRepo(db);
    const serviceRepo = new SQLiteServiceEntryRepo(db);
    const fuelRepo = new FuelRepo(db);
    const costRepo = new SQLiteVehicleCostRepo(db);

    const vehicle = await vehicleRepo.getById(vehicleId);
    if (!vehicle) {
      if (seq === loadSeqRef.current) {
        setData(EMPTY_DASHBOARD_DATA);
      }
      return;
    }

    const { startTs, endTs } = currentMonthRange();
    const [fuelEntries, paymentHistory, paymentIntervals, monthCost] = await Promise.all([
      fuelRepo.fetchFiltered({ vehicleId, limit: 3 }),
      costRepo.getHistory(vehicleId),
      costRepo.getIntervals(vehicleId),
      costRepo.getTotalCostBetween(vehicleId, startTs, endTs)
    ]);

    const [lastFuel = null, previousFuel = null, fuelBeforePrevious = null] = fuelEntries;
    const fuelConsumption = computeFuelConsumption(lastFuel, previousFuel);
    const previousConsumption = computeFuelConsumption(previousFuel, fuelBeforePrevious);
    const fuelConsumptionTrend = fuelConsumption !== null && previousConsumption !== null ? fuelConsumption - previousConsumption : null;
    const odometerStandTs = (await readLatestOdometerUpdateTs(db, vehicleId)) ?? vehicle.createdAt;

    const paymentDue = computePaymentDueSummary({
      intervals: paymentIntervals,
      historyEntries: paymentHistory,
      nowTs: Date.now(),
      horizonEndTs: Date.now() + DEFAULT_PAYMENT_HORIZON_DAYS * MS_PER_DAY
    });

    const nextPayment = paymentDue.upcoming[0] ?? null;
    const overduePayments = paymentDue.overdue;

    let nextService: NextServiceItem | null = null;
    const overdueItems: OverdueItem[] = [];

    if (vehicle.serviceIntervals?.length) {
      const serviceTypeRepo = new SQLiteServiceTypeRepo(db);
      const allTypes = await serviceTypeRepo.getAll();
      const typeMap = new Map(allTypes.map((st) => [st.id, st]));
      const nowTs = Date.now();

      const candidates: {
        item: NextServiceItem;
        score: number;
      }[] = [];

      for (const interval of vehicle.serviceIntervals) {
        const st = typeMap.get(interval.serviceTypeId);
        if (!st) continue;

        const last = await serviceRepo.getLastByTypeForVehicle(vehicleId, interval.serviceTypeId);

        const status = computeServiceDueStatus({
          interval,
          vehicle,
          lastEntry: last,
          nowTs
        });

        if (status.kmOverdue !== null || status.daysOverdue !== null) {
          overdueItems.push({
            serviceTypeId: interval.serviceTypeId,
            serviceTypeName: st.name,
            serviceTypeIcon: st.icon,
            translationKey: st.translationKey,
            kmOverdue: status.kmOverdue,
            daysOverdue: status.daysOverdue,
            nextKm: status.nextKm,
            nextDays: status.nextDays,
            neverDone: status.neverDone
          });
        }

        const isDueByDays = status.nextDays !== null;
        const isDueByKm = status.nextKm !== null;

        if ((isDueByDays || isDueByKm) && !isServiceOverdue(status)) {
          const score = computeNextServiceScore(status);

          candidates.push({
            item: {
              serviceTypeId: interval.serviceTypeId,
              serviceTypeName: st.name,
              serviceTypeIcon: st.icon,
              translationKey: st.translationKey,
              nextKm: status.nextKm,
              nextDays: status.nextDays
            },
            score
          });
        }
      }

      candidates.sort((a, b) => a.score - b.score);
      nextService = candidates[0]?.item ?? null;
    }

    const currentVehicleId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;

    if (seq !== loadSeqRef.current || currentVehicleId !== vehicleId) {
      return;
    }

    setData({
      lastFuel,
      fuelConsumption,
      fuelConsumptionTrend,
      odometerStandTs,
      monthCost,
      overdueItems,
      overduePayments,
      nextService,
      nextPayment
    });
  }, []);

  useEffect(() => {
    void loadData(activeVehicle?.id ?? null);
  }, [activeVehicle?.id, loadData]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const reload = async () => {
        await Promise.all([refresh(), refreshReceipts()]);
        if (!cancelled) {
          const currentId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;
          await loadData(currentId);
        }
      };

      void reload();
      return () => {
        cancelled = true;
        loadSeqRef.current += 1;
      };
    }, [refresh, refreshReceipts, loadData])
  );

  const openCamera = useCallback((onStart = false) => {
    cameraOpenedOnStartRef.current = onStart;
    setCameraVisible(true);
  }, []);

  const runFuelAction = useCallback(
    (action: FuelButtonAction) => {
      if (action === 'camera') openCamera();
      else setFuelModalVisible(true);
    },
    [openCamera]
  );

  useEffect(() => {
    if (coldStartHandledRef.current || fuelSettingsLoading || !areVehiclesReady) return;
    coldStartHandledRef.current = true;
    if (!fuelSettings.cameraOnStart || !activeVehicle) return;

    let cancelled = false;
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (cancelled || response?.notification.request.content.data?.type === OPEN_FUEL_RECEIPT_NOTIFICATION_TYPE) return;
        openCamera(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fuelSettingsLoading, areVehiclesReady, fuelSettings.cameraOnStart, activeVehicle?.id, openCamera]);

  useEffect(() => {
    if (selectedOpenReceipt && !receipts.some((receipt) => receipt.id === selectedOpenReceipt.id)) {
      setSelectedOpenReceipt(null);
    }
  }, [receipts, selectedOpenReceipt]);

  const handleReceiptCreated = useCallback(
    async (input: CreateOpenFuelReceiptInput) => {
      await createReceipt(input);
      showToast({ titleKey: 'toast.receiptSaved', variant: 'success' });
      const currentId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;
      await loadData(currentId);
    },
    [createReceipt, showToast, loadData]
  );

  const closeCamera = useCallback(() => {
    cameraOpenedOnStartRef.current = false;
    setCameraVisible(false);
  }, []);

  const handleCameraPermissionDenied = useCallback(() => {
    const openedOnStart = cameraOpenedOnStartRef.current;
    closeCamera();
    if (!openedOnStart) {
      setFuelModalVisible(true);
      showToast({ titleKey: 'fuelReceipts.cameraPermissionDenied', variant: 'warning' });
    }
  }, [closeCamera, showToast]);

  const closeQuickFuel = useCallback(
    (pendingReceipt?: CreateOpenFuelReceiptInput) => {
      setFuelModalVisible(false);
      if (!pendingReceipt) return;
      void handleReceiptCreated(pendingReceipt).catch(() => {
        showToast({ titleKey: 'fuelReceipts.saveError', variant: 'error' });
      });
    },
    [handleReceiptCreated, showToast]
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), refreshReceipts()]);
      const currentId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;
      await loadData(currentId);
    } finally {
      setRefreshing(false);
    }
  }, [refresh, refreshReceipts, loadData]);

  const handleQuickFuelSave = useCallback(
    async (
      entry: { dateTs: number; odometerKm: number; liters: number; cost: number; notes: string | null },
      selectedVehicleId?: string
    ) => {
      const vehicleId = selectedVehicleId ?? activeVehicle?.id;
      if (!vehicleId) return;

      const db = await getDatabase();
      const fuelRepo = new FuelRepo(db);

      await fuelRepo.insert({
        vehicleId,
        ...entry
      });

      await recalculateVehicleOdometer(db, vehicleId);

      void (async () => {
        await refresh();
        const currentId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;
        await loadData(currentId);
      })();

      void syncNotifications().catch(() => {});
    },
    [activeVehicle, refresh, loadData]
  );

  const handleKmUpdateSave = useCallback(
    async (data: KmUpdateFormData) => {
      if (!activeVehicle) return;

      await addUpdate({
        vehicleId: activeVehicle.id,
        dateTs: data.dateTs,
        odometerKm: data.odometerKm,
        notes: data.notes
      });

      const currentId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;
      await loadData(currentId);
    },
    [activeVehicle, addUpdate, loadData]
  );

  if (!activeVehicle) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text style={typography.h2}>{t('dashboard.title')}</Text>
        </View>
        <View style={styles.emptyCenter}>
          <Icon name="car-side" size={48} color={colors.text3} />
          <Text
            style={[
              typography.h3,
              {
                color: colors.text2,
                marginTop: spacing.lg,
                textAlign: 'center'
              }
            ]}
          >
            {t('dashboard.noVehicles')}
          </Text>
          <TouchableOpacity style={styles.addBtn} onPress={() => navigation.navigate('AddVehicle', {})}>
            <Text style={styles.addBtnText}>{t('dashboard.addVehicle')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function formatServiceDue(item: {
    nextKm: number | null;
    nextDays: number | null;
    kmOverdue: number | null;
    daysOverdue: number | null;
  }): string {
    const parts: string[] = [];

    if (item.kmOverdue !== null) {
      parts.push(t('dashboard.overdueByKm', { km: item.kmOverdue.toLocaleString() }));
    } else if (item.nextKm !== null) {
      parts.push(t('dashboard.inKm', { km: item.nextKm.toLocaleString() }));
    }

    if (item.daysOverdue !== null) {
      parts.push(t('dashboard.overdueByDays', { days: item.daysOverdue }));
    } else if (item.nextDays !== null) {
      parts.push(t('dashboard.inDays', { days: item.nextDays }));
    }

    return parts.join(' · ');
  }

  function formatNextService(service: NextServiceItem | null): string {
    if (!service) return '–';
    return formatServiceDue({ ...service, kmOverdue: null, daysOverdue: null }) || '–';
  }

  const overdueService = data.overdueItems[0] ?? null;

  const formatOverdueServiceSubtitle = (item: OverdueItem | null) => {
    if (!item) return t('dashboard.vehicleUpToDate');

    const due = formatServiceDue(item);
    if (item.neverDone) {
      return due ? `${t('dashboard.neverDone')} · ${due}` : t('dashboard.neverDone');
    }
    return due || t('dashboard.neverDone');
  };

  const formatPaymentDays = (days: number | null) =>
    (days ?? 0) <= 0 ? t('dashboard.dueToday') : t('dashboard.inDays', { days: days ?? 0 });

  const getPaymentCategoryLabel = (category: string) => {
    const type = paymentTypeById.get(category);
    if (type) return getPaymentTypeLabel(type);

    const key = `costs.categories.${category}`;
    const translated = t(key);
    return translated === key ? category : translated;
  };

  const odometerValue = activeVehicle.currentOdometer > 0 ? `${activeVehicle.currentOdometer.toLocaleString()} km` : '–';
  const odometerStandIsStale = data.odometerStandTs !== null && daysSince(data.odometerStandTs) > STALE_ODOMETER_DAYS;

  const overduePayment = data.overduePayments[0] ?? null;
  const openFuelReceipts = receipts.filter((receipt) => receipt.vehicleId === activeVehicle.id);
  const hasReceiptExpiringSoon = openFuelReceipts.some((receipt) => {
    const expiresAt = fuelReceiptExpiresAt(receipt, fuelSettings.retentionDays);
    return expiresAt !== null && expiresAt - Date.now() <= RECEIPT_EXPIRY_WARNING_DAYS * MS_PER_DAY;
  });
  const selectedReceiptVehicle = selectedOpenReceipt
    ? (vehicles.find((vehicle) => vehicle.id === selectedOpenReceipt.vehicleId) ?? activeVehicle)
    : null;

  const overdueRows: DashboardStatusRow[] = [];
  if (overdueService) {
    overdueRows.push({
      id: `service-${overdueService.serviceTypeId}`,
      icon: overdueService.serviceTypeIcon,
      title: getLabel({ name: overdueService.serviceTypeName, translationKey: overdueService.translationKey }),
      detail: formatOverdueServiceSubtitle(overdueService),
      onPress: () => navigation.navigate('VehicleHistory', { vehicleId: activeVehicle.id })
    });
  }
  if (overduePayment) {
    overdueRows.push({
      id: `payment-${overduePayment.intervalId}-${overduePayment.dueTs}`,
      icon: 'receipt',
      title: getPaymentCategoryLabel(overduePayment.category),
      detail: t('dashboard.daysOverdueDetailed', { days: overduePayment.daysOverdue ?? 0 }),
      value: formatCost(overduePayment.amount),
      onPress: () => navigation.navigate('VehicleCosts', { vehicleId: activeVehicle.id })
    });
  }

  const upcomingRows: DashboardStatusRow[] = [];
  if (data.nextService) {
    upcomingRows.push({
      id: `next-service-${data.nextService.serviceTypeId}`,
      icon: data.nextService.serviceTypeIcon,
      title: getLabel({ name: data.nextService.serviceTypeName, translationKey: data.nextService.translationKey }),
      detail: formatNextService(data.nextService),
      onPress: () => navigation.navigate('VehicleHistory', { vehicleId: activeVehicle.id })
    });
  }
  if (data.nextPayment) {
    upcomingRows.push({
      id: `next-payment-${data.nextPayment.intervalId}-${data.nextPayment.dueTs}`,
      icon: 'receipt',
      title: getPaymentCategoryLabel(data.nextPayment.category),
      detail: formatPaymentDays(data.nextPayment.daysUntilDue),
      value: formatCost(data.nextPayment.amount),
      onPress: () => navigation.navigate('VehicleCosts', { vehicleId: activeVehicle.id })
    });
  }

  const nothingPending = overdueRows.length === 0 && upcomingRows.length === 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={typography.h2}>{t('dashboard.title')}</Text>
        <Text style={typography.bodySmall}>{t('dashboard.subtitle')}</Text>
      </View>

      <VehicleSelector
        vehicles={vehicles}
        activeId={activeVehicleId}
        onSelect={(id) => {
          haptic.light();
          setActiveVehicleId(id);
        }}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} colors={[colors.accent]} />
        }
      >
        <LastFuelCard
          entry={data.lastFuel}
          consumption={data.fuelConsumption}
          consumptionTrend={data.fuelConsumptionTrend}
          t={t}
          onPress={() =>
            navigation.navigate('VehicleFuelHistory', {
              vehicleId: activeVehicle.id
            })
          }
        />

        {openFuelReceipts.length > 0 ? (
          <TouchableOpacity
            style={styles.receiptNotice}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => {
              if (openFuelReceipts.length === 1) {
                setSelectedOpenReceipt(openFuelReceipts[0]);
              } else {
                navigation.navigate('OpenFuelReceipts', { vehicleId: activeVehicle.id });
              }
            }}
          >
            <View style={styles.receiptNoticeIcon}>
              <Icon name="receipt" size={17} color={colors.accentText} />
            </View>
            <View style={styles.receiptNoticeText}>
              <Text style={styles.receiptNoticeTitle}>{t('fuelReceipts.dashboardTitle', { count: openFuelReceipts.length })}</Text>
              {hasReceiptExpiringSoon ? <Text style={styles.receiptNoticeHint}>{t('fuelReceipts.dashboardExpiring')}</Text> : null}
            </View>
            <Icon name="chevron-right" size={11} color={colors.text2} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.odoCard}
          onPress={() => {
            haptic.light();
            setKmModalVisible(true);
          }}
          activeOpacity={0.8}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t('kmUpdate.newTitle')}
        >
          <View style={styles.odoIcon}>
            <Icon name="tachometer-alt" size={18} color={colors.accent} />
          </View>

          <View style={styles.odoContent}>
            <Text style={styles.odoValue}>{odometerValue}</Text>

            {odometerStandIsStale && data.odometerStandTs !== null ? (
              <View style={styles.standRow}>
                <Icon name="clock" size={9} color={colors.warningText} />
                <Text style={styles.standHint}>{t('dashboard.standFrom', { date: formatDateShort(data.odometerStandTs) })}</Text>
              </View>
            ) : (
              <Text style={styles.odoJoke}>{getVehicleFunFact(t, activeVehicle.vehicleType, activeVehicle.currentOdometer)}</Text>
            )}
          </View>
        </TouchableOpacity>

        {nothingPending ? (
          <View style={styles.allGoodCard}>
            <View style={styles.allGoodIcon}>
              <Icon name="check" size={20} color={colors.success} />
            </View>

            <Text style={styles.allGoodTitle}>{t('dashboard.allGoodTitle')}</Text>
            <Text style={styles.allGoodSubtitle}>{t('dashboard.allGoodSubtitle')}</Text>
          </View>
        ) : (
          <>
            <DashboardStatusCard title={t('dashboard.statusOverdue')} rows={overdueRows} tone="warning" />
            <DashboardStatusCard title={t('dashboard.statusUpcoming')} rows={upcomingRows} />
          </>
        )}

        <TouchableOpacity
          style={styles.costLine}
          onPress={() =>
            navigation.navigate('VehicleStats', {
              vehicleId: activeVehicle.id
            })
          }
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.openAnalytics')}
        >
          <View style={styles.costLineIcon}>
            <Icon name="wallet" size={11} color={colors.text2} />
          </View>
          <Text style={styles.costLineLabel}>{t('dashboard.thisMonth')}</Text>
          <Text style={styles.costLineValue}>{data.monthCost > 0 ? formatCost(data.monthCost) : '–'}</Text>
          <Icon name="chevron-right" size={10} color={colors.text3} />
        </TouchableOpacity>
      </ScrollView>

      <FuelActionButton
        style={styles.fab}
        onTap={() => runFuelAction(fuelSettings.tapAction)}
        onHold={() => runFuelAction(fuelSettings.holdAction)}
        accessibilityLabel={t('fuelReceipts.buttonAccessibility')}
      />

      <QuickFuelModal
        visible={fuelModalVisible}
        onClose={closeQuickFuel}
        onSave={async (data, selectedVehicleId) => {
          await handleQuickFuelSave(data, selectedVehicleId);
          showToast({ titleKey: 'toast.fuelAdded', variant: 'success' });
        }}
        vehicle={activeVehicle}
        vehicles={vehicles}
        lastEntry={data.lastFuel}
      />

      <FuelReceiptCameraModal
        visible={cameraVisible}
        vehicles={vehicles}
        initialVehicleId={activeVehicle.id}
        onClose={closeCamera}
        onFinish={handleReceiptCreated}
        onPermissionDenied={handleCameraPermissionDenied}
      />

      {selectedOpenReceipt && selectedReceiptVehicle ? (
        <QuickFuelModal
          visible
          openReceipt={selectedOpenReceipt}
          vehicle={selectedReceiptVehicle}
          vehicles={vehicles}
          lastEntry={null}
          onClose={() => setSelectedOpenReceipt(null)}
          onDiscard={() => setDiscardReceiptTarget(selectedOpenReceipt)}
          onSave={async (data, selectedVehicleId) => {
            await completeReceipt(selectedOpenReceipt, {
              vehicleId: selectedVehicleId ?? selectedOpenReceipt.vehicleId,
              ...data
            });
            await refresh();
            const currentId = useAppStore.getState().activeVehicleId ?? useAppStore.getState().vehicles[0]?.id ?? null;
            await loadData(currentId);
            showToast({ titleKey: 'toast.fuelAdded', variant: 'success' });
          }}
        />
      ) : null}

      <AlertModal
        visible={discardReceiptTarget !== null}
        onClose={() => setDiscardReceiptTarget(null)}
        icon="trash-alt"
        iconColor={colors.dangerText}
        title={t('fuelReceipts.deleteTitle')}
        message={t('fuelReceipts.deleteMessage')}
        actions={[
          { label: t('common.cancel'), variant: 'secondary', onPress: () => {} },
          {
            label: t('fuelReceipts.discard'),
            variant: 'danger',
            onPress: async () => {
              if (!discardReceiptTarget) return;
              await discardReceipt(discardReceiptTarget);
              if (selectedOpenReceipt?.id === discardReceiptTarget.id) setSelectedOpenReceipt(null);
              setDiscardReceiptTarget(null);
              showToast({ titleKey: 'toast.receiptDiscarded', variant: 'success' });
            }
          }
        ]}
      />

      <KmUpdateModal
        visible={kmModalVisible}
        onClose={() => setKmModalVisible(false)}
        onSave={async (kmData) => {
          await handleKmUpdateSave(kmData);
          showToast({ titleKey: 'toast.kmUpdateAdded', variant: 'success' });
        }}
        vehicle={activeVehicle}
        getReferenceOdometer={getReferenceOdometer}
        onManage={() =>
          navigation.navigate('KmUpdates', {
            vehicleId: activeVehicle.id
          })
        }
      />
    </View>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },

  header: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm
  },

  scroll: {
    flex: 1
  },

  receiptNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.bg1
  },
  receiptNoticeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg1
  },
  receiptNoticeText: { flex: 1, gap: 2 },
  receiptNoticeTitle: { ...typography.body, color: colors.text0, fontWeight: '700' },
  receiptNoticeHint: { ...typography.bodySmall, color: colors.warningText },

  odoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border1,
    padding: spacing.md
  },

  odoIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md
  },

  odoContent: {
    flex: 1
  },

  odoValue: {
    marginTop: 0,
    fontSize: typeScale.titleXL,
    fontWeight: '800',
    color: colors.text0,
    letterSpacing: -0.8
  },

  odoJoke: {
    marginTop: spacing.xs,
    fontSize: typeScale.bodySmall,
    color: colors.text2,
    fontStyle: 'italic',
    lineHeight: 17
  },

  standRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.xs
  },

  standHint: {
    fontSize: typeScale.caption,
    fontWeight: '600',
    color: colors.warningText
  },

  body: { padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.md, paddingBottom: 120 },

  emptyCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xxl
  },

  addBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.md
  },

  addBtnText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: typeScale.body
  },

  allGoodCard: {
    alignItems: 'center',
    backgroundColor: colors.bg1,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border1,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    overflow: 'hidden'
  },

  allGoodIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.successMuted,
    borderWidth: 1,
    borderColor: colors.border1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md
  },

  allGoodTitle: {
    fontSize: typeScale.subtitle,
    fontWeight: '800',
    color: colors.text0
  },

  allGoodSubtitle: {
    marginTop: spacing.xs,
    fontSize: typeScale.bodySmall,
    color: colors.text2,
    textAlign: 'center'
  },

  costLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },

  costLineIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.bg2,
    alignItems: 'center',
    justifyContent: 'center'
  },

  costLineLabel: {
    flex: 1,
    fontSize: typeScale.bodySmall,
    color: colors.text2
  },

  costLineValue: {
    fontSize: typeScale.bodySmall,
    fontWeight: '700',
    color: colors.text0
  },

  fab: {
    bottom: 49,
    right: spacing.lg - 6
  }
});
