import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList } from '@shopify/flash-list';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../../app/navigation/routes';
import { colors } from '../../theme/colors';
import { spacing, radius } from '../../theme/spacing';
import { typeScale, typography } from '../../theme/typography';
import { useVehicles } from '../../hooks/useVehicles';
import { useTimeline } from '../../hooks/useTimeline';
import { useTimelineActions } from '../../hooks/useTimelineActions';
import { useFuel } from '../../hooks/useFuel';
import { useKmUpdates } from '../../hooks/useKmUpdates';
import { useVehicleCosts } from '../../hooks/useVehicleCost';
import { useServiceTypeLabel } from '../../hooks/useServiceTypeLabel';
import { usePaymentTypes } from '../../hooks/usePaymentTypes';
import { usePaymentTypeLabel } from '../../hooks/usePaymentTypeLabel';
import type { TimelineItem, TimelineItemType } from '../../domain/entities/TimelineItem';
import type { FuelEntry } from '../../domain/entities/FuelEntry';
import type { KmUpdate } from '../../domain/entities/KmUpdate';
import type { VehicleCost } from '../../domain/entities/VehicleCost';
import { getDatabase } from '../../data/db/database';
import { SQLiteFuelRepo } from '../../data/repositories/SQLiteFuelRepo';
import { SQLiteKmUpdateRepo } from '../../data/repositories/SQLiteKmUpdateRepo';
import { SQLiteVehicleCostRepo } from '../../data/repositories/SQLiteVehicleCostRepo';
import { pickBestUnpaidDueForPayment } from '../../domain/services/paymentDue';
import { deleteEncryptedImage, encryptImagePaths } from '../../security/imageEncryption';
import { dateRangeFromPreset, formatDate, type DateRangePreset } from '../../utils/date';
import { formatCost, formatOdometer, formatVehicleName } from '../../utils/format';
import { haptic } from '../../utils/haptics';
import ScreenHeader from '../components/ScreenHeader';
import AlertModal from '../components/AlertModal';
import { useFeedback } from '../components/feedback/Feedbackprovider';
import QuickFuelModal from '../Fuel/QuickFuelModal';
import KmUpdateModal from '../KmUpdates/KmUpdateModal';
import CostEditModal from '../Vehicles/components/costs/CostEditModal';
import TimelineRow, { type TimelineRowData, TIMELINE_DATE_COL_WIDTH, TIMELINE_RAIL_COL_WIDTH } from './components/TimelineRow';
import TimelineFilterSheet, { DEFAULT_TIMELINE_FILTERS, type TimelineFilters } from './components/TimelineFilterSheet';
import { useThemedStyles } from '@/theme/readability';

type Props = NativeStackScreenProps<RootStackParamList, 'Timeline'>;
type RowTarget = Pick<TimelineRowData, 'id' | 'type' | 'kmText' | 'subtitle' | 'amountText' | 'groupId'>;

const DAY_MS = 86400000;

function isSameCalendarDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

const TYPE_LABEL_KEYS: Record<TimelineItemType, string> = {
  fuel: 'timeline.typeFuel',
  service: 'timeline.typeService',
  cost: 'timeline.typeCost',
  km: 'timeline.typeKm'
};

function timelineItemIcon(item: TimelineItem): string {
  switch (item.type) {
    case 'service':
      return item.serviceTypeIcon ?? 'wrench';
    case 'fuel':
      return 'gas-pump';
    case 'cost':
      return 'receipt';
    case 'km':
      return 'tachometer-alt';
  }
}

function timelineTypeIcon(type: TimelineItemType | undefined): string {
  switch (type) {
    case 'service':
      return 'wrench';
    case 'fuel':
      return 'gas-pump';
    case 'cost':
      return 'receipt';
    case 'km':
      return 'tachometer-alt';
    default:
      return 'stream';
  }
}

function deletionToastKey(type: TimelineItemType): string {
  switch (type) {
    case 'fuel':
      return 'toast.fuelDeleted';
    case 'service':
      return 'toast.serviceDeleted';
    case 'cost':
      return 'toast.costDeleted';
    case 'km':
      return 'toast.kmUpdateDeleted';
  }
}

export default function TimelineScreen({ route, navigation }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { vehicleId } = route.params;
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { vehicles, refresh: refreshVehicles } = useVehicles();
  const vehicle = vehicles.find((entry) => entry.id === vehicleId) ?? null;

  const getServiceLabel = useServiceTypeLabel();
  const { paymentTypes } = usePaymentTypes();
  const getPaymentTypeLabel = usePaymentTypeLabel();
  const { deleteItem } = useTimelineActions();
  const { showToast } = useFeedback();
  const { updateEntry: updateFuel } = useFuel({ vehicleId });
  const { getReferenceOdometer, updateEntry: updateKm } = useKmUpdates(vehicleId);
  const { costs, intervals, updateCost } = useVehicleCosts(vehicleId);

  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState<TimelineFilters>(DEFAULT_TIMELINE_FILTERS);
  const [filterVisible, setFilterVisible] = useState(false);
  const [actionTarget, setActionTarget] = useState<RowTarget | null>(null);
  const [implausibleTarget, setImplausibleTarget] = useState<TimelineRowData | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RowTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editingFuel, setEditingFuel] = useState<FuelEntry | null>(null);
  const [editingKm, setEditingKm] = useState<KmUpdate | null>(null);
  const [editingCost, setEditingCost] = useState<VehicleCost | null>(null);
  const [costSaving, setCostSaving] = useState(false);

  const dateRange = useMemo(() => dateRangeFromPreset(filters.datePreset), [filters.datePreset]);

  const timelineFilter = useMemo(
    () => ({
      vehicleId,
      types: filters.types.length > 0 ? filters.types : undefined,
      includeWithoutKm: filters.includeWithoutKm,
      dateFrom: dateRange.from,
      dateTo: dateRange.to,
      searchText: searchText.trim() || undefined
    }),
    [vehicleId, filters.types, filters.includeWithoutKm, dateRange.from, dateRange.to, searchText]
  );

  const { items, loading, loadingMore, hasMore, error, refresh, loadMore } = useTimeline(timelineFilter);

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useFocusEffect(
    useCallback(() => {
      void refreshRef.current();
    }, [])
  );

  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];

    for (const type of filters.types) {
      chips.push({
        key: `type-${type}`,
        label: t(TYPE_LABEL_KEYS[type]),
        onRemove: () => setFilters((prev) => ({ ...prev, types: prev.types.filter((value) => value !== type) }))
      });
    }

    if (!filters.includeWithoutKm) {
      chips.push({
        key: 'no-km',
        label: t('timeline.onlyWithKm'),
        onRemove: () => setFilters((prev) => ({ ...prev, includeWithoutKm: true }))
      });
    }

    if (filters.datePreset !== 'all') {
      chips.push({
        key: 'date',
        label: presetLabel(filters.datePreset, t),
        onRemove: () => setFilters((prev) => ({ ...prev, datePreset: 'all' }))
      });
    }

    return chips;
  }, [filters, t]);

  const labelsHidden = searchText.trim().length > 0 || activeChips.length > 0;

  const prepared = useMemo<TimelineRowData[]>(() => {
    let lastKm: number | null = null;
    let lastKmDateTs: number | null = null;
    let previous: TimelineItem | null = null;

    return items.map((item, index) => {
      const date = new Date(item.dateTs);
      const previousDate = previous ? new Date(previous.dateTs) : null;
      const monthChanged =
        !previousDate || previousDate.getMonth() !== date.getMonth() || previousDate.getFullYear() !== date.getFullYear();
      const yearChange = !!previousDate && previousDate.getFullYear() !== date.getFullYear();

      let gapLabel: string | null = null;
      if (!labelsHidden && previous && previous.odometerKm !== null && item.odometerKm !== null) {
        const km = previous.odometerKm - item.odometerKm;
        const days = Math.max(0, Math.floor((previous.dateTs - item.dateTs) / DAY_MS));
        const parts: string[] = [];
        if (km > 0) parts.push(`+${km.toLocaleString()} km`);
        if (days > 0) parts.push(t('timeline.gapDays', { count: days }));
        if (parts.length > 0) gapLabel = parts.join(' · ');
      }

      const implausible = item.odometerKm !== null && lastKm !== null && item.odometerKm > lastKm;
      const implausibleReferenceKm = implausible ? lastKm : null;
      const implausibleReferenceDateTs = implausible ? lastKmDateTs : null;
      if (item.odometerKm !== null) {
        lastKm = item.odometerKm;
        lastKmDateTs = item.dateTs;
      }

      const row: TimelineRowData = {
        key: item.key,
        id: item.id,
        type: item.type,
        icon: timelineItemIcon(item),
        dateTs: item.dateTs,
        odometerKm: item.odometerKm,
        kmText: item.odometerKm !== null ? formatOdometer(item.odometerKm) : t('timeline.noKm'),
        subtitle: buildSubtitle(item, t, getServiceLabel, paymentTypes, getPaymentTypeLabel),
        amountText: item.amount !== null ? formatCost(item.amount) : null,
        monthLabel:
          monthChanged && index > 0 ? date.toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' }).toUpperCase() : null,
        yearChange,
        gapLabel,
        implausible,
        implausibleReferenceKm,
        implausibleReferenceDateTs,
        repeatDate: previous !== null && isSameCalendarDay(previous.dateTs, item.dateTs),
        groupId: item.groupId
      };

      previous = item;
      return row;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, labelsHidden, i18n.language, t, paymentTypes]);

  // --- search bar show/hide on scroll -------------------------------------
  const [barHeight, setBarHeight] = useState(80);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchFocusedRef = useRef(false);
  searchFocusedRef.current = searchFocused;

  const barAnim = useRef(new Animated.Value(1)).current;
  const barVisibleRef = useRef(true);
  const lastScrollY = useRef(0);

  const setBarVisible = useCallback(
    (visible: boolean) => {
      if (barVisibleRef.current === visible) return;
      barVisibleRef.current = visible;
      Animated.timing(barAnim, {
        toValue: visible ? 1 : 0,
        duration: 180,
        useNativeDriver: true
      }).start();
    },
    [barAnim]
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      const delta = y - lastScrollY.current;

      if (y <= 8) setBarVisible(true);
      else if (delta > 6 && !searchFocusedRef.current) setBarVisible(false);
      else if (delta < -6) setBarVisible(true);

      lastScrollY.current = y;
    },
    [setBarVisible]
  );

  const barTranslateY = barAnim.interpolate({ inputRange: [0, 1], outputRange: [-barHeight, 0] });

  // --- navigation / actions ----------------------------------------------
  const openEntry = useCallback(
    async (target: Pick<TimelineRowData, 'id' | 'type'>) => {
      Keyboard.dismiss();
      const db = await getDatabase();

      switch (target.type) {
        case 'service':
          navigation.navigate('EntryDetail', { entryId: target.id });
          return;
        case 'fuel': {
          const entry = await new SQLiteFuelRepo(db).getById(target.id);
          if (entry) setEditingFuel(entry);
          return;
        }
        case 'km': {
          const entry = await new SQLiteKmUpdateRepo(db).getById(target.id);
          if (entry) setEditingKm(entry);
          return;
        }
        case 'cost': {
          const cost = await new SQLiteVehicleCostRepo(db).getById(target.id);
          if (cost) setEditingCost(cost);
          return;
        }
      }
    },
    [navigation]
  );

  const handleFuelSave = useCallback(
    async (value: { dateTs: number; odometerKm: number; liters: number; cost: number; notes: string | null }) => {
      if (!editingFuel) return;
      await updateFuel(editingFuel.id, value);
      setEditingFuel(null);
      await Promise.all([refresh(), refreshVehicles()]);
      showToast({ titleKey: 'toast.fuelUpdated', variant: 'success' });
    },
    [editingFuel, updateFuel, refresh, refreshVehicles, showToast]
  );

  const handleKmSave = useCallback(
    async (value: { dateTs: number; odometerKm: number; notes: string | null }) => {
      if (!editingKm) return;
      await updateKm(editingKm.id, value);
      setEditingKm(null);
      await refresh();
      showToast({ titleKey: 'toast.kmUpdateUpdated', variant: 'success' });
    },
    [editingKm, updateKm, refresh, showToast]
  );

  const handleCostSubmit = useCallback(
    async (value: {
      category: string;
      amount: number;
      dateTs: number;
      notes: string | null;
      paymentIntervalId: string | null;
      imagePaths: string[];
    }) => {
      if (!editingCost) return;
      setCostSaving(true);
      try {
        const encryptedImagePaths = await encryptImagePaths(value.imagePaths);
        const selectedInterval = value.paymentIntervalId ? (intervals.find((entry) => entry.id === value.paymentIntervalId) ?? null) : null;
        const intervalDueTs =
          selectedInterval && value.paymentIntervalId
            ? pickBestUnpaidDueForPayment({
                interval: selectedInterval,
                historyEntries: costs.filter((entry) => entry.id !== editingCost.id),
                paymentDateTs: value.dateTs
              })
            : null;

        await updateCost(editingCost.id, {
          category: value.category,
          amount: value.amount,
          dateTs: value.dateTs,
          intervalType: null,
          intervalDays: null,
          paymentIntervalId: value.paymentIntervalId,
          intervalDueTs,
          kind: 'history',
          notes: value.notes,
          imagePaths: encryptedImagePaths
        });

        const retainedPaths = new Set(encryptedImagePaths);
        await Promise.all(
          editingCost.imagePaths.filter((path) => !retainedPaths.has(path)).map((path) => deleteEncryptedImage(path).catch(() => {}))
        );

        setEditingCost(null);
        await refresh();
        showToast({ titleKey: 'toast.costUpdated', variant: 'success' });
      } finally {
        setCostSaving(false);
      }
    },
    [editingCost, intervals, costs, updateCost, refresh, showToast]
  );

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await deleteItem(target);
      setDeleteTarget(null);
      await Promise.all([refresh(), refreshVehicles()]);
      showToast({
        titleKey: deletionToastKey(target.type),
        variant: 'success'
      });
    } catch {
      showToast({ titleKey: 'common.unexpectedError', variant: 'error' });
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleteItem, refresh, refreshVehicles, showToast]);

  const resetFilters = useCallback(() => {
    setSearchText('');
    setFilters(DEFAULT_TIMELINE_FILTERS);
  }, []);

  let actionTitle = '';
  let actionMessage: string | undefined;
  if (actionTarget) {
    if (actionTarget.type === 'cost') {
      actionTitle = actionTarget.subtitle;
      actionMessage = actionTarget.amountText ?? undefined;
    } else {
      actionTitle = actionTarget.kmText;
      actionMessage = actionTarget.subtitle;
      if (actionTarget.amountText) actionMessage += `\n${actionTarget.amountText}`;
    }
  }

  const renderHeader = () => (
    <View style={styles.capWrap}>
      <View style={[styles.capRailLine, { top: 6, bottom: 0 }]} />
      <View style={styles.capRow}>
        <Text style={styles.capDate}>{t('timeline.today')}</Text>
        <View style={styles.capRail}>
          <View style={styles.capDot} />
        </View>
        <Text style={styles.capText} numberOfLines={1}>
          {t('timeline.currentStand')}
          {vehicle && vehicle.currentOdometer > 0 ? ` · ${formatOdometer(vehicle.currentOdometer)}` : ''}
        </Text>
      </View>
    </View>
  );

  const renderFooter = () => {
    if (loadingMore) {
      return <ActivityIndicator color={colors.accent} style={styles.footerSpinner} />;
    }
    if (loading || hasMore || !vehicle || items.length === 0) return null;

    const km = vehicle.baseOdometer > 0 ? formatOdometer(vehicle.baseOdometer) : '–';
    const price = vehicle.purchasePrice !== null ? formatCost(vehicle.purchasePrice) : null;

    return (
      <View style={styles.capWrap}>
        <View style={[styles.capRailLine, { top: 0, height: 12 }]} />
        <View style={styles.capRow}>
          <View style={styles.capDateSpace} />
          <View style={styles.capRail}>
            <View style={styles.purchaseBadge}>
              <Icon name="flag" size={9} color={colors.text2} />
            </View>
          </View>
          <View style={styles.purchaseText}>
            <Text style={styles.purchaseTitle}>{t('timeline.purchase')}</Text>
            <Text style={styles.purchaseSub} numberOfLines={1}>
              {price ? `${km} · ${price}` : km}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      );
    }

    return (
      <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <Icon name="stream" size={26} color={colors.text2} />
        </View>
        <Text style={styles.emptyTitle}>{error ? t('timeline.loadError') : t('timeline.noEntries')}</Text>
        <Text style={styles.emptyHint}>{t('timeline.noEntriesHint')}</Text>

        {error ? (
          <TouchableOpacity style={styles.emptyBtn} onPress={() => void refresh()} activeOpacity={0.8}>
            <Text style={styles.emptyBtnText}>{t('timeline.retry')}</Text>
          </TouchableOpacity>
        ) : activeChips.length > 0 || searchText.length > 0 ? (
          <TouchableOpacity style={styles.emptyBtn} onPress={resetFilters} activeOpacity={0.8}>
            <Text style={styles.emptyBtnText}>{t('timeline.clearFilters')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={t('timeline.title')}
        subtitle={vehicle ? formatVehicleName(vehicle.make, vehicle.model, vehicle.nickname) : undefined}
        showBack
      />

      <View style={styles.content}>
        <FlashList
          data={prepared}
          keyExtractor={(item) => item.key}
          renderItem={({ item }) => (
            <TimelineRow
              item={item}
              onPress={() => {
                if (item.implausible) setImplausibleTarget(item);
                else void openEntry(item);
              }}
              onLongPress={() => setActionTarget(item)}
            />
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: barHeight + spacing.sm,
            paddingBottom: insets.bottom + spacing.xxl
          }}
          ListHeaderComponent={renderHeader()}
          ListFooterComponent={renderFooter()}
          ListEmptyComponent={renderEmpty()}
        />

        <Animated.View
          onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}
          style={[styles.searchBar, { opacity: barAnim, transform: [{ translateY: barTranslateY }] }]}
        >
          <View style={styles.searchRow}>
            <View style={styles.searchWrap}>
              <Icon name="search" size={13} color={colors.text2} />
              <TextInput
                style={styles.searchInput}
                value={searchText}
                onChangeText={setSearchText}
                onFocus={() => {
                  setSearchFocused(true);
                  setBarVisible(true);
                }}
                onBlur={() => setSearchFocused(false)}
                placeholder={t('timeline.searchPlaceholder')}
                placeholderTextColor={colors.text2}
                returnKeyType="search"
              />
              {searchText.length > 0 && (
                <TouchableOpacity onPress={() => setSearchText('')} hitSlop={8}>
                  <Icon name="times-circle" size={13} color={colors.text2} />
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={[styles.filterBtn, activeChips.length > 0 && styles.filterBtnActive]}
              onPress={() => {
                haptic.light();
                setBarVisible(true);
                setFilterVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={t('timeline.filter')}
            >
              <Icon name="sliders-h" size={14} color={activeChips.length > 0 ? colors.accent : colors.text1} />
              {activeChips.length > 0 && <View style={styles.filterDot} />}
            </TouchableOpacity>
          </View>

          {activeChips.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {activeChips.map((chip) => (
                <TouchableOpacity key={chip.key} style={styles.activeChip} onPress={chip.onRemove} activeOpacity={0.8}>
                  <Text style={styles.activeChipText}>{chip.label}</Text>
                  <Icon name="times" size={8} color={colors.accentText} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </Animated.View>
      </View>

      <TimelineFilterSheet
        visible={filterVisible}
        initialFilters={filters}
        onClose={() => setFilterVisible(false)}
        onApply={(next) => {
          setFilters(next);
          setFilterVisible(false);
        }}
      />

      <AlertModal
        visible={implausibleTarget !== null}
        onClose={() => setImplausibleTarget(null)}
        icon="exclamation-triangle"
        iconColor={colors.dangerText}
        title={t('timeline.implausibleTitle')}
        message={
          implausibleTarget?.odometerKm != null && implausibleTarget.implausibleReferenceKm != null
            ? t('timeline.implausibleMessage', {
                km: formatOdometer(implausibleTarget.odometerKm),
                newerKm: formatOdometer(implausibleTarget.implausibleReferenceKm),
                date: formatDate(implausibleTarget.implausibleReferenceDateTs ?? implausibleTarget.dateTs)
              })
            : ''
        }
        actions={[
          {
            label: t('common.edit'),
            variant: 'primary',
            onPress: () => {
              if (implausibleTarget) void openEntry(implausibleTarget);
            }
          },
          { label: t('common.ok'), variant: 'secondary', onPress: () => {} }
        ]}
      />

      <AlertModal
        visible={actionTarget !== null}
        onClose={() => setActionTarget(null)}
        icon={timelineTypeIcon(actionTarget?.type)}
        iconColor={colors.accentText}
        title={actionTitle}
        message={actionMessage}
        actions={[
          {
            label: t('common.edit'),
            variant: 'primary',
            onPress: () => {
              if (actionTarget) void openEntry(actionTarget);
            }
          },
          {
            label: t('common.delete'),
            variant: 'danger',
            onPress: () => setDeleteTarget(actionTarget)
          },
          { label: t('common.cancel'), variant: 'secondary', onPress: () => {} }
        ]}
      />

      <AlertModal
        visible={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        icon="trash-alt"
        iconColor={colors.dangerText}
        title={deleteTarget?.groupId ? t('timeline.deleteGroupTitle') : t('timeline.deleteTitle')}
        message={deleteTarget?.groupId ? t('timeline.deleteGroupHint') : t('common.cannotBeUndone')}
        actions={[
          { label: t('common.cancel'), variant: 'secondary', onPress: () => {} },
          {
            label: t('common.delete'),
            variant: 'danger',
            disabled: deleting,
            onPress: () => void handleDelete()
          }
        ]}
      />

      {vehicle && (
        <>
          <QuickFuelModal
            visible={editingFuel !== null}
            editEntry={editingFuel}
            onClose={() => setEditingFuel(null)}
            onSave={handleFuelSave}
            vehicle={vehicle}
            lastEntry={null}
          />

          <KmUpdateModal
            visible={editingKm !== null}
            editEntry={editingKm}
            onClose={() => setEditingKm(null)}
            onSave={handleKmSave}
            vehicle={vehicle}
            getReferenceOdometer={getReferenceOdometer}
          />
        </>
      )}

      <CostEditModal
        visible={editingCost !== null}
        editingCost={editingCost}
        paymentIntervals={intervals}
        paymentTypes={paymentTypes}
        insetsBottom={insets.bottom}
        saving={costSaving}
        onClose={() => setEditingCost(null)}
        onSubmit={handleCostSubmit}
      />
    </View>
  );
}

function presetLabel(preset: DateRangePreset, t: TFunction): string {
  switch (preset) {
    case 'last30':
      return t('timeline.preset30');
    case 'last90':
      return t('timeline.preset90');
    case 'last365':
      return t('timeline.preset365');
    default:
      return t('timeline.presetAll');
  }
}

function buildSubtitle(
  item: TimelineItem,
  t: TFunction,
  getServiceLabel: (value: { name: string; translationKey?: string }) => string,
  paymentTypes: { id: string; name: string; icon: string }[],
  getPaymentTypeLabel: (value: { id: string; name: string; icon: string }) => string
): string {
  switch (item.type) {
    case 'fuel': {
      if (item.liters !== null && item.liters > 0) return `${item.liters.toFixed(1)} L`;
      return t('timeline.fuelEntry');
    }
    case 'service': {
      if (item.groupId && item.serviceTypeName) {
        const names = item.serviceTypeName.split('\u001f');
        const translationKeys = (item.serviceTypeTranslationKey ?? '').split('\u001f');
        return names.map((name, index) => getServiceLabel({ name, translationKey: translationKeys[index] || undefined })).join(', ');
      }

      return item.serviceTypeName
        ? getServiceLabel({ name: item.serviceTypeName, translationKey: item.serviceTypeTranslationKey ?? undefined })
        : t('timeline.typeService');
    }
    case 'cost': {
      const category = item.category ?? '';
      const paymentType = paymentTypes.find((entry) => entry.id === category);
      const fallbackKey = `costs.categories.${category}`;
      const translated = t(fallbackKey);
      if (paymentType) return getPaymentTypeLabel(paymentType);
      return translated === fallbackKey ? category : translated;
    }
    case 'km':
      return item.notes?.trim() || t('timeline.kmUpdateLabel');
  }
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },
  content: { flex: 1, overflow: 'hidden' },

  searchBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.bg0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
    zIndex: 10
  },

  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  searchWrap: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg2
  },

  searchInput: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    color: colors.text0,
    fontSize: typeScale.bodyMedium,
    textAlignVertical: 'center',
    includeFontPadding: false
  },

  filterBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg2,
    alignItems: 'center',
    justifyContent: 'center'
  },

  filterBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted
  },

  filterDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent
  },

  chipRow: { gap: spacing.xs, paddingRight: spacing.lg },

  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.accentMuted,
    borderWidth: 1,
    borderColor: colors.accent
  },

  activeChipText: { fontSize: typeScale.caption, fontWeight: '700', color: colors.accentText },

  capWrap: { position: 'relative' },

  capRailLine: {
    position: 'absolute',
    left: TIMELINE_DATE_COL_WIDTH + TIMELINE_RAIL_COL_WIDTH / 2 - 0.5,
    width: 1,
    backgroundColor: colors.border1
  },

  capRow: { flexDirection: 'row', alignItems: 'center', paddingBottom: spacing.md },

  capDate: {
    width: TIMELINE_DATE_COL_WIDTH,
    textAlign: 'center',
    ...typography.overline,
    fontSize: typeScale.micro,
    color: colors.text2
  },

  capDateSpace: { width: TIMELINE_DATE_COL_WIDTH },

  capRail: { width: TIMELINE_RAIL_COL_WIDTH, alignItems: 'center' },

  capDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg0
  },

  capText: { flex: 1, paddingLeft: spacing.md, fontSize: typeScale.bodySmall, color: colors.text1 },

  purchaseBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.border2,
    alignItems: 'center',
    justifyContent: 'center'
  },

  purchaseText: { flex: 1, paddingLeft: spacing.md },
  purchaseTitle: { ...typography.overline, color: colors.text2 },
  purchaseSub: { marginTop: 1, fontSize: typeScale.captionLarge, color: colors.text1 },

  footerSpinner: { marginVertical: spacing.lg },

  empty: {
    alignItems: 'center',
    paddingTop: spacing.massive,
    paddingHorizontal: spacing.xxl
  },

  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.bg2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md
  },

  emptyTitle: { ...typography.h4, color: colors.text1, textAlign: 'center' },
  emptyHint: { marginTop: spacing.xs, ...typography.bodySmall, textAlign: 'center' },

  emptyBtn: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.accentMuted,
    borderWidth: 1,
    borderColor: colors.accent
  },

  emptyBtnText: { fontSize: typeScale.bodySmall, fontWeight: '700', color: colors.accentText }
});
