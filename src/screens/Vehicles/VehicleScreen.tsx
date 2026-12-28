import React, { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Dimensions,
  Platform,
  type NativeSyntheticEvent,
  type NativeScrollEvent
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../app/navigation/routes';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { useVehicles } from '../../hooks/useVehicles';
import { getDatabase } from '../../data/db/database';
import { SQLiteServiceEntryRepo } from '../../data/repositories/SQLiteServiceEntryRepo';
import { SQLiteVehicleCostRepo } from '../../data/repositories/SQLiteVehicleCostRepo';
import { SQLiteTimelineRepo } from '../../data/repositories/SQLiteTimelineRepo';
import VehicleGarageCard from './components/VehicleGarageCard';
import AddVehicleCard from './components/AddVehicleCard';
import type { Vehicle } from '../../domain/entities/Vehicle';
import { useThemedStyles } from '@/theme/readability';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const ADD_CARD_ID = '__add_vehicle__';
const GARAGE_DECELERATION_RATE = Platform.OS === 'ios' ? 0.995 : 0.96;

interface VehicleStats {
  count: number;
  timelineCount: number;
  otherCost: number;
}

interface GaragePagerProps {
  pages: Vehicle[];
  stats: Record<string, VehicleStats>;
  vehicleCount: number;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

const GaragePager = React.memo(function GaragePager({ pages, stats, vehicleCount, onScroll, onScrollEnd }: GaragePagerProps) {
  const styles = useThemedStyles(baseStyles);
  const navigation = useNavigation<Nav>();

  return (
    <ScrollView
      horizontal
      snapToInterval={SCREEN_WIDTH}
      snapToAlignment="start"
      decelerationRate={GARAGE_DECELERATION_RATE}
      disableIntervalMomentum
      overScrollMode="never"
      bounces={false}
      alwaysBounceHorizontal={false}
      removeClippedSubviews={false}
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={onScroll}
      onMomentumScrollEnd={onScrollEnd}
      style={styles.pager}
    >
      {pages.map((item) =>
        item.id === ADD_CARD_ID ? (
          <AddVehicleCard
            key={item.id}
            width={SCREEN_WIDTH}
            hasVehicles={vehicleCount > 0}
            onPress={() => navigation.navigate('AddVehicle', {})}
          />
        ) : (
          <VehicleGarageCard
            key={item.id}
            vehicle={item}
            width={SCREEN_WIDTH}
            serviceCount={stats[item.id]?.count ?? 0}
            totalTimelineEntries={stats[item.id]?.timelineCount ?? 0}
            totalOtherCost={stats[item.id]?.otherCost ?? 0}
            onEdit={() => navigation.navigate('AddVehicle', { editId: item.id })}
            onManage={() => navigation.navigate('VehicleManagement', { vehicleId: item.id })}
            onNavigate={(screen) => navigation.navigate(screen, { vehicleId: item.id })}
          />
        )
      )}
    </ScrollView>
  );
});

export default function VehicleScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { vehicles } = useVehicles();
  const [stats, setStats] = useState<Record<string, VehicleStats>>({});
  const [activeIndex, setActiveIndex] = useState(0);

  const pages = useMemo(() => [...vehicles, { id: ADD_CARD_ID } as Vehicle], [vehicles]);

  const loadStats = useCallback(async () => {
    if (vehicles.length === 0) return;
    const db = await getDatabase();
    const serviceRepo = new SQLiteServiceEntryRepo(db);
    const timelineRepo = new SQLiteTimelineRepo(db);
    const costRepo = new SQLiteVehicleCostRepo(db);
    const results: Record<string, VehicleStats> = {};
    await Promise.all(
      vehicles.map(async (m) => {
        const [count, timelineCount, otherCost] = await Promise.all([
          serviceRepo.getCountForVehicle(m.id),
          timelineRepo.countForVehicle(m.id),
          costRepo.getTotalCost(m.id)
        ]);
        results[m.id] = {
          count,
          timelineCount,
          otherCost
        };
      })
    );
    setStats(results);
  }, [vehicles]);

  useFocusEffect(
    useCallback(() => {
      loadStats();
    }, [loadStats])
  );

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
      const clamped = Math.min(Math.max(index, 0), pages.length - 1);
      setActiveIndex((previous) => (previous === clamped ? previous : clamped));
    },
    [pages.length]
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={typography.h2}>{t('vehicles.garageTitle')}</Text>
          <Text style={typography.bodySmall}>{t('vehicles.garageSubtitle', { count: vehicles.length })}</Text>
        </View>
      </View>

      <GaragePager
        pages={pages}
        stats={stats}
        vehicleCount={vehicles.length}
        onScroll={onScroll}
        onScrollEnd={onScroll}
      />
      {pages.length > 1 && (
        <View style={[styles.dots, { paddingBottom: insets.bottom + spacing.md }]}>
          {pages.map((p, i) => (
            <View key={p.id} style={[styles.dot, i === activeIndex && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },
  pager: { flex: 1 },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  headerLeft: { flex: 1 },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: spacing.md
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.bg3
  },
  dotActive: { width: 22, backgroundColor: colors.accent }
});
