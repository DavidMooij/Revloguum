import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { RootStackParamList } from '@/app/navigation/routes';
import { useOpenFuelReceipts } from '@/hooks/useOpenFuelReceipts';
import { useFuelSettings } from '@/hooks/useFuelSettings';
import { useVehicles } from '@/hooks/useVehicles';
import { fuelReceiptExpiresAt, type OpenFuelReceipt } from '@/domain/entities/OpenFuelReceipt';
import { MS_PER_DAY } from '@/domain/constants';
import { formatDateTime } from '@/utils/date';
import { formatVehicleName } from '@/utils/format';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import ScreenHeader from '@/screens/components/ScreenHeader';
import EncryptedImage from '@/screens/components/EncryptedImage';
import AlertModal from '@/screens/components/AlertModal';
import { useFeedback } from '@/screens/components/feedback/Feedbackprovider';
import QuickFuelModal from './QuickFuelModal';
import { useThemedStyles } from '@/theme/readability';

type Props = NativeStackScreenProps<RootStackParamList, 'OpenFuelReceipts'>;

export default function OpenFuelReceiptsScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const route = useRoute<Props['route']>();
  const vehicleId = route.params?.vehicleId;
  const { vehicles } = useVehicles();
  const { receipts, loading, refresh, discardReceipt, completeReceipt } = useOpenFuelReceipts(vehicleId);
  const { settings } = useFuelSettings();
  const { showToast } = useFeedback();
  const [selectedReceipt, setSelectedReceipt] = useState<OpenFuelReceipt | null>(null);
  const handledRouteReceiptId = useRef<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OpenFuelReceipt | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  useEffect(() => {
    handledRouteReceiptId.current = null;
  }, [route.params?.receiptId]);

  useEffect(() => {
    const routeReceiptId = route.params?.receiptId;
    if (!routeReceiptId || selectedReceipt || handledRouteReceiptId.current === routeReceiptId) return;
    const receipt = receipts.find((item) => item.id === routeReceiptId);
    if (receipt) {
      handledRouteReceiptId.current = routeReceiptId;
      setSelectedReceipt(receipt);
    }
  }, [receipts, route.params?.receiptId, selectedReceipt]);

  useEffect(() => {
    if (selectedReceipt && !receipts.some((receipt) => receipt.id === selectedReceipt.id)) {
      setSelectedReceipt(null);
    }
  }, [receipts, selectedReceipt]);

  const vehicleName = (id: string) => {
    const vehicle = vehicles.find((item) => item.id === id);
    return vehicle ? formatVehicleName(vehicle.make, vehicle.model, vehicle.nickname) : t('fuelReceipts.title');
  };

  const expiryLabel = (receipt: OpenFuelReceipt) => {
    const expiresAt = fuelReceiptExpiresAt(receipt, settings.retentionDays);
    if (expiresAt === null) return t('fuelReceipts.noExpiry');
    const days = Math.ceil((expiresAt - Date.now()) / MS_PER_DAY);
    return days <= 0 ? t('fuelReceipts.expiresToday') : t('fuelReceipts.expiresInDays', { count: days });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await discardReceipt(deleteTarget);
    if (selectedReceipt?.id === deleteTarget.id) setSelectedReceipt(null);
    setDeleteTarget(null);
    showToast({ titleKey: 'toast.receiptDiscarded', variant: 'success' });
  };

  const selectedVehicle = selectedReceipt
    ? (vehicles.find((vehicle) => vehicle.id === selectedReceipt.vehicleId) ?? vehicles[0] ?? null)
    : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={t('fuelReceipts.title')} subtitle={vehicleId ? vehicleName(vehicleId) : undefined} showBack />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <FlashList
          data={receipts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
          renderItem={({ item }) => (
            <ReanimatedSwipeable
              renderRightActions={() => (
                <TouchableOpacity
                  style={styles.swipeDelete}
                  onPress={() => setDeleteTarget(item)}
                  accessibilityLabel={t('fuelReceipts.swipeDelete')}
                >
                  <Icon name="trash-alt" size={20} color={colors.dangerText} />
                </TouchableOpacity>
              )}
              onSwipeableOpen={() => setDeleteTarget(item)}
              overshootRight={false}
            >
              <TouchableOpacity
                style={styles.receiptRow}
                onPress={() => setSelectedReceipt(item)}
                activeOpacity={0.75}
                accessibilityLabel={t('fuelReceipts.open')}
              >
                <EncryptedImage path={item.photoPaths[0] ?? null} style={styles.thumbnail} />
                <View style={styles.receiptText}>
                  <Text style={styles.date}>{formatDateTime(item.capturedAt)}</Text>
                  <Text style={styles.vehicle} numberOfLines={1}>
                    {vehicleName(item.vehicleId)}
                  </Text>
                  <Text style={styles.expiry}>{expiryLabel(item)}</Text>
                </View>
                <Icon name="chevron-right" size={11} color={colors.text3} />
              </TouchableOpacity>
            </ReanimatedSwipeable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Icon name="receipt" size={38} color={colors.text3} />
              <Text style={styles.emptyTitle}>{t('fuelReceipts.empty')}</Text>
              <Text style={styles.emptyHint}>{t('fuelReceipts.emptyHint')}</Text>
            </View>
          }
        />
      )}

      {selectedReceipt && selectedVehicle ? (
        <QuickFuelModal
          visible
          openReceipt={selectedReceipt}
          vehicle={selectedVehicle}
          vehicles={vehicles}
          lastEntry={null}
          onClose={() => setSelectedReceipt(null)}
          onDiscard={() => setDeleteTarget(selectedReceipt)}
          onSave={async (data, selectedVehicleId) => {
            await completeReceipt(selectedReceipt, {
              vehicleId: selectedVehicleId ?? selectedReceipt.vehicleId,
              ...data
            });
            showToast({ titleKey: 'toast.fuelAdded', variant: 'success' });
          }}
        />
      ) : null}

      <AlertModal
        visible={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        icon="trash-alt"
        iconColor={colors.dangerText}
        title={t('fuelReceipts.deleteTitle')}
        message={t('fuelReceipts.deleteMessage')}
        actions={[
          { label: t('common.cancel'), variant: 'secondary', onPress: () => {} },
          { label: t('fuelReceipts.discard'), variant: 'danger', onPress: () => void confirmDelete() }
        ]}
      />
    </View>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: spacing.lg },
  receiptRow: {
    minHeight: 106,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border1,
    backgroundColor: colors.bg1
  },
  thumbnail: { width: 74, height: 74, borderRadius: radius.md },
  receiptText: { flex: 1, minWidth: 0, gap: spacing.xs },
  date: { ...typography.body, color: colors.text0, fontWeight: '700' },
  vehicle: { ...typography.bodySmall, color: colors.text1 },
  expiry: { fontSize: typeScale.captionLarge, color: colors.warningText },
  swipeDelete: {
    width: 76,
    marginLeft: spacing.sm,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.dangerMuted,
    alignItems: 'center',
    justifyContent: 'center'
  },
  empty: { alignItems: 'center', paddingHorizontal: spacing.xxl, paddingTop: 100, gap: spacing.md },
  emptyTitle: { ...typography.h3, color: colors.text1 },
  emptyHint: { ...typography.bodySmall, color: colors.text2, textAlign: 'center', lineHeight: 20 }
});
