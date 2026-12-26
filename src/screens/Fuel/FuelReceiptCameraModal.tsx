import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { Vehicle } from '@/domain/entities/Vehicle';
import { MAX_FUEL_RECEIPT_PHOTOS, type CreateOpenFuelReceiptInput } from '@/domain/entities/OpenFuelReceipt';
import { deleteEncryptedImage, encryptImage } from '@/security/imageEncryption';
import { useFeedback } from '@/screens/components/feedback/Feedbackprovider';
import EncryptedImage from '@/screens/components/EncryptedImage';
import AlertModal from '@/screens/components/AlertModal';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  visible: boolean;
  vehicles: Vehicle[];
  initialVehicleId: string;
  onClose: () => void;
  onFinish: (input: CreateOpenFuelReceiptInput) => Promise<void>;
  onPermissionDenied: () => void;
}

export default function FuelReceiptCameraModal({ visible, vehicles, initialVehicleId, onClose, onFinish, onPermissionDenied }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { showToast } = useFeedback();
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(initialVehicleId);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const photosRef = useRef<string[]>([]);
  const capturedAtRef = useRef(Date.now());

  const updatePhotos = (paths: string[]) => {
    photosRef.current = paths;
    setPhotoPaths(paths);
  };

  const capturePhoto = async (replaceLast = false) => {
    setBusy(true);
    setReviewing(false);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        if (photosRef.current.length === 0) {
          onPermissionDenied();
        } else {
          showToast({ titleKey: 'fuelReceipts.cameraPermissionDenied', variant: 'warning' });
          setReviewing(true);
        }
        return;
      }

      const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
      if (result.canceled || !result.assets[0]) {
        if (photosRef.current.length === 0) onClose();
        else setReviewing(true);
        return;
      }

      const encryptedPath = await encryptImage(result.assets[0].uri);
      const current = photosRef.current;
      if (current.length === 0 || (replaceLast && current.length === 1)) {
        capturedAtRef.current = Date.now();
      }
      const replacedPhoto = replaceLast ? current[current.length - 1] : undefined;
      const nextPaths = replacedPhoto ? [...current.slice(0, -1), encryptedPath] : [...current, encryptedPath];
      updatePhotos(nextPaths);
      if (replacedPhoto) await deleteEncryptedImage(replacedPhoto).catch(() => {});
      setReviewing(true);
    } catch {
      showToast({ titleKey: 'fuelReceipts.captureError', variant: 'error' });
      if (photosRef.current.length === 0) onClose();
      else setReviewing(true);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    photosRef.current = [];
    capturedAtRef.current = Date.now();
    setPhotoPaths([]);
    setSelectedVehicleId(initialVehicleId);
    setReviewing(false);
    setDiscardVisible(false);
    void capturePhoto();
    // The native camera should open once per presentation, not on state updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const retake = async () => {
    await capturePhoto(true);
  };

  const finish = async () => {
    if (photosRef.current.length === 0 || busy) return;
    setBusy(true);
    try {
      await onFinish({
        vehicleId: selectedVehicleId,
        capturedAt: capturedAtRef.current,
        photoPaths: photosRef.current
      });
      onClose();
    } catch {
      showToast({ titleKey: 'fuelReceipts.saveError', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const requestClose = () => {
    if (busy) return;
    if (photosRef.current.length > 0) setDiscardVisible(true);
    else onClose();
  };

  const discard = async () => {
    if (busy) return;
    setBusy(true);
    const paths = photosRef.current;
    updatePhotos([]);
    await Promise.all(paths.map((path) => deleteEncryptedImage(path).catch(() => {})));
    setDiscardVisible(false);
    onClose();
  };

  const currentPhoto = photoPaths[photoPaths.length - 1] ?? null;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={requestClose}>
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.closeButton}
            onPress={requestClose}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
          >
            <Icon name="times" size={20} color={colors.white} />
          </TouchableOpacity>
          <Text style={styles.counter}>
            {t('fuelReceipts.photoCounter', { current: Math.max(1, photoPaths.length), max: MAX_FUEL_RECEIPT_PHOTOS })}
          </Text>
          <View style={styles.closeButton} />
        </View>

        <View style={styles.preview}>
          {busy && !reviewing ? (
            <ActivityIndicator size="large" color={colors.accent} />
          ) : (
            <EncryptedImage path={currentPhoto} style={styles.image} contentFit="contain" />
          )}
        </View>

        {reviewing && currentPhoto ? (
          <View style={styles.bottomPanel}>
            <Text style={styles.label}>{t('fuelReceipts.vehicle')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vehicleRow}>
              {vehicles.map((vehicle) => {
                const selected = vehicle.id === selectedVehicleId;
                return (
                  <TouchableOpacity
                    key={vehicle.id}
                    style={[styles.vehicleChip, selected && styles.vehicleChipSelected]}
                    onPress={() => setSelectedVehicleId(vehicle.id)}
                  >
                    <Text style={[styles.vehicleText, selected && styles.vehicleTextSelected]}>
                      {vehicle.nickname ?? `${vehicle.make} ${vehicle.model}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={styles.actions}>
              <TouchableOpacity style={[styles.action, styles.secondaryAction]} onPress={() => void retake()} disabled={busy}>
                <Icon name="undo" size={15} color={colors.text0} />
                <Text style={styles.secondaryText}>{t('fuelReceipts.retake')}</Text>
              </TouchableOpacity>
              {photoPaths.length < MAX_FUEL_RECEIPT_PHOTOS ? (
                <TouchableOpacity style={[styles.action, styles.secondaryAction]} onPress={() => void capturePhoto()} disabled={busy}>
                  <Icon name="camera" size={15} color={colors.text0} />
                  <Text style={styles.secondaryText}>{t('fuelReceipts.anotherPhoto')}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={[styles.action, styles.doneAction]} onPress={() => void finish()} disabled={busy}>
                {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Icon name="check" size={15} color={colors.white} />}
                <Text style={styles.doneText}>{t('fuelReceipts.done')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>

      <AlertModal
        visible={discardVisible}
        onClose={() => setDiscardVisible(false)}
        icon="trash-alt"
        iconColor={colors.dangerText}
        title={t('fuelReceipts.discardTitle')}
        message={t('fuelReceipts.discardMessage')}
        actions={[
          { label: t('common.cancel'), variant: 'secondary', onPress: () => {} },
          { label: t('fuelReceipts.discard'), variant: 'danger', onPress: () => void discard() }
        ]}
      />
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  counter: { ...typography.bodySmall, color: colors.white, fontWeight: '600' },
  preview: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  bottomPanel: {
    padding: spacing.lg,
    gap: spacing.sm,
    backgroundColor: colors.bg1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl
  },
  label: { ...typography.overline },
  vehicleRow: { gap: spacing.sm, paddingBottom: spacing.sm },
  vehicleChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.border1
  },
  vehicleChipSelected: { borderColor: colors.accent, backgroundColor: colors.accentMuted },
  vehicleText: { ...typography.bodySmall, color: colors.text1 },
  vehicleTextSelected: { color: colors.accentText, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: {
    minHeight: 50,
    flexGrow: 1,
    flexBasis: '30%',
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm
  },
  secondaryAction: { backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border1 },
  secondaryText: { fontSize: typeScale.captionLarge, color: colors.text0, fontWeight: '600' },
  doneAction: { backgroundColor: colors.accent },
  doneText: { fontSize: typeScale.captionLarge, color: colors.white, fontWeight: '700' }
});
