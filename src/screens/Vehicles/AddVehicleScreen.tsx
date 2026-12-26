import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../app/navigation/routes';
import { colors } from '../../theme/colors';
import { spacing } from '../../theme/spacing';
import { typeScale, typography } from '../../theme/typography';
import { useVehicles } from '../../hooks/useVehicles';
import { getDatabase } from '../../data/db/database';
import { SQLiteVehicleRepo } from '../../data/repositories/SQLiteVehicleRepo';
import ScreenHeader from '../components/ScreenHeader';
import TextInputField from '../components/TextInputField';
import PrimaryButton from '../components/PrimaryButton';
import AlertModal from '../components/AlertModal';
import { haptic } from '@/utils/haptics';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import type { Vehicle, VehicleType } from '../../domain/entities/Vehicle';
import { vehicleTypeIcon } from '../../utils/vehicleType';
import { decryptImage, encryptImage } from '@/security/imageEncryption';
import { useFeedback } from '../components/feedback/Feedbackprovider';
import { useThemedStyles } from '@/theme/readability';

type Props = NativeStackScreenProps<RootStackParamList, 'AddVehicle'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function AddVehicleScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Props['route']>();
  const editId = route.params?.editId;
  const isEditing = !!editId;

  const { vehicles, addVehicle, deleteVehicle, updateVehicle } = useVehicles();
  const { showToast, showCelebration } = useFeedback();

  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [nickname, setNickname] = useState('');
  const [purchaseOdometer, setPurchaseOdometer] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [residualValue, setResidualValue] = useState('');
  const [tankCapacityLiters, setTankCapacityLiters] = useState('');
  const [defaultFuelPrice, setDefaultFuelPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{
    make?: string;
    model?: string;
    purchaseOdometer?: string;
    purchasePrice?: string;
    residualValue?: string;
    tankCapacity?: string;
  }>({});
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);
  const [displayUri, setDisplayUri] = useState<string | null>(null);
  const [vehicleType, setVehicleType] = useState<VehicleType>('motorcycle');
  const [originalVehicle, setOriginalVehicle] = useState<Vehicle | null>(null);
  const [deleteAlert, setDeleteAlert] = useState(false);
  const [errorAlert, setErrorAlert] = useState<string | null>(null);

  const vehicleTypeLabel =
    vehicleType === 'motorcycle'
      ? t('vehicles.vehicleTypeMotorcycle')
      : vehicleType === 'car'
        ? t('vehicles.vehicleTypeCar')
        : t('vehicles.vehicleTypeOther');

  useEffect(() => {
    if (!editId) return;
    (async () => {
      const db = await getDatabase();
      const repo = new SQLiteVehicleRepo(db);
      const moto = await repo.getById(editId);
      if (!moto) return;
      setOriginalVehicle(moto);
      setMake(moto.make);
      setModel(moto.model);
      setYear(moto.year ? String(moto.year) : '');
      setNickname(moto.nickname ?? '');
      setPurchaseOdometer(String(moto.baseOdometer));
      setPurchasePrice(moto.purchasePrice != null ? String(moto.purchasePrice) : '');
      setResidualValue(moto.residualValue != null ? String(moto.residualValue) : '');
      setTankCapacityLiters(moto.tankCapacityLiters ? String(moto.tankCapacityLiters) : '');
      setDefaultFuelPrice(moto.defaultFuelPrice ? String(moto.defaultFuelPrice) : '');
      setPhotoPath(moto.photoPath ?? null);
      setVehicleType(moto.vehicleType ?? 'motorcycle');
    })();
  }, [editId]);

  const [photoReloadKey, setPhotoReloadKey] = useState(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setPhotoReloadKey((value) => value + 1);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!photoPath) return;
    decryptImage(photoPath)
      .then(setDisplayUri)
      .catch(() => {});
  }, [photoPath, photoReloadKey]);

  const pickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    if (!result.canceled) {
      setNewPhotoUri(result.assets[0].uri);
      setDisplayUri(result.assets[0].uri);
    }
  };

  const validate = useCallback(() => {
    const errs: typeof errors = {};
    if (!make.trim()) errs.make = t('vehicles.errorMakeRequired');
    if (!model.trim()) errs.model = t('vehicles.errorModelRequired');
    const odo = parseInt(purchaseOdometer, 10);
    if (isNaN(odo) || odo < 0) errs.purchaseOdometer = t('vehicles.errorPurchaseOdometerInvalid');
    const purchase = purchasePrice.trim() ? Number.parseFloat(purchasePrice) : null;
    if (purchasePrice.trim() && (!Number.isFinite(purchase) || purchase! < 0)) {
      errs.purchasePrice = t('vehicles.errorPurchasePriceInvalid');
    }
    const residual = residualValue.trim() ? Number.parseFloat(residualValue) : null;
    if (residualValue.trim() && (!Number.isFinite(residual) || residual! < 0)) errs.residualValue = t('vehicles.errorResidualValueInvalid');
    const capacity = tankCapacityLiters.trim() ? parseFloat(tankCapacityLiters) : NaN;
    if (tankCapacityLiters.trim() && (!Number.isFinite(capacity) || capacity <= 0)) {
      errs.tankCapacity = t('vehicles.errorTankCapacityInvalid');
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }, [make, model, purchaseOdometer, purchasePrice, residualValue, tankCapacityLiters, t]);

  const handleSave = useCallback(async () => {
    if (!validate()) {
      haptic.error();
      return;
    }
    haptic.light();
    setSaving(true);
    try {
      const parsedYear = year.trim() ? parseInt(year, 10) : null;
      const parsedPurchaseOdometer = parseInt(purchaseOdometer, 10);
      const parsedPurchasePrice = purchasePrice.trim() ? Number.parseFloat(purchasePrice) : null;
      const parsedResidualValue = residualValue.trim() ? Number.parseFloat(residualValue) : null;
      const parsedTankCapacityLiters = tankCapacityLiters.trim() ? parseFloat(tankCapacityLiters) : null;
      const parsedFuelPrice = defaultFuelPrice.trim() ? parseFloat(defaultFuelPrice) : null;
      const payload = {
        make: make.trim(),
        model: model.trim(),
        year: parsedYear,
        nickname: nickname.trim() || null,
        currentOdometer: originalVehicle?.currentOdometer ?? parsedPurchaseOdometer,
        baseOdometer: parsedPurchaseOdometer,
        purchasePrice: parsedPurchasePrice,
        residualValue: parsedResidualValue,
        photoPath: newPhotoUri ? await encryptImage(newPhotoUri) : (photoPath ?? null),
        tankCapacityLiters: parsedTankCapacityLiters,
        defaultFuelPrice: parsedFuelPrice,
        serviceIntervals: originalVehicle?.serviceIntervals ?? [],
        vehicleType
      };

      const wasFirstVehicle = !isEditing && vehicles.length === 0;

      if (isEditing && editId) {
        await updateVehicle(editId, payload);
        haptic.success();
        showToast({ titleKey: 'toast.vehicleUpdated', variant: 'success' });
      } else {
        await addVehicle(payload);
        haptic.success();
        if (wasFirstVehicle) {
          showCelebration({
            titleKey: 'celebration.firstVehicle.title',
            subtitleKey: 'celebration.firstVehicle.subtitle',
            variant: 'milestone'
          });
        } else {
          showToast({ titleKey: 'toast.vehicleAdded', variant: 'success' });
        }
      }

      navigation.goBack();
    } catch {
      haptic.error();
      setErrorAlert(t('common.unexpectedError'));
    } finally {
      setSaving(false);
    }
  }, [
    validate,
    make,
    model,
    year,
    nickname,
    purchaseOdometer,
    purchasePrice,
    residualValue,
    tankCapacityLiters,
    defaultFuelPrice,
    vehicleType,
    isEditing,
    editId,
    originalVehicle,
    vehicles,
    addVehicle,
    updateVehicle,
    navigation,
    newPhotoUri,
    photoPath,
    showToast,
    showCelebration
  ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <ScreenHeader
          title={isEditing ? t('vehicles.editType', { type: vehicleTypeLabel }) : t('vehicles.addType', { type: vehicleTypeLabel })}
          showBack
          rightElement={
            isEditing ? (
              <TouchableOpacity
                onPress={() => {
                  haptic.error();
                  setDeleteAlert(true);
                }}
                hitSlop={12}
                style={styles.deleteBtn}
              >
                <Icon name="trash-alt" size={16} color={colors.danger} />
              </TouchableOpacity>
            ) : null
          }
        />

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <TouchableOpacity onPress={pickPhoto} activeOpacity={0.8}>
            <View style={styles.photoCard}>
              {displayUri ? (
                <Image source={{ uri: displayUri }} style={styles.photo} />
              ) : (
                <View style={styles.placeholder}>
                  <Icon name={vehicleTypeIcon(vehicleType)} size={34} color={colors.text2} />
                  <Text style={styles.placeholderText}>{vehicleTypeLabel}</Text>
                </View>
              )}
              <View style={styles.badge}>
                <Icon name="pen" size={10} color={colors.bg0} />
              </View>
            </View>
          </TouchableOpacity>

          <View>
            <Text style={styles.sectionTitle}>{t('vehicles.vehicleType')}</Text>
            <View style={styles.typeSelector}>
              {(['motorcycle', 'car', 'other'] as VehicleType[]).map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[styles.typeOption, vehicleType === type && styles.typeOptionActive]}
                  onPress={() => {
                    haptic.selection();
                    setVehicleType(type);
                  }}
                  activeOpacity={0.8}
                >
                  <Icon name={vehicleTypeIcon(type)} size={20} color={vehicleType === type ? colors.accent : colors.text2} />
                  <Text style={[styles.typeLabel, vehicleType === type && styles.typeLabelActive]}>
                    {t(`vehicles.vehicleType${type.charAt(0).toUpperCase() + type.slice(1)}` as any)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <TextInputField
            label={t('vehicles.make')}
            value={make}
            onChangeText={setMake}
            placeholder={t('vehicles.placeholderMake')}
            autoCapitalize="words"
            error={errors.make}
          />
          <TextInputField
            label={t('vehicles.model')}
            value={model}
            onChangeText={setModel}
            placeholder={t('vehicles.placeholderModel')}
            autoCapitalize="words"
            error={errors.model}
          />
          <TextInputField
            label={t('vehicles.nickname')}
            value={nickname}
            onChangeText={setNickname}
            placeholder={t('vehicles.placeholderNickname')}
            autoCapitalize="words"
          />
          <View style={styles.row}>
            <TextInputField
              label={t('vehicles.year')}
              value={year}
              onChangeText={setYear}
              placeholder={t('vehicles.placeholderYear')}
              keyboardType="numeric"
              containerStyle={{ flex: 1 }}
            />
            <TextInputField
              label={t('vehicles.purchaseOdometer')}
              value={purchaseOdometer}
              onChangeText={setPurchaseOdometer}
              keyboardType="numeric"
              placeholder={t('vehicles.placeholderPurchaseOdometer')}
              error={errors.purchaseOdometer}
              containerStyle={{ flex: 1 }}
            />
          </View>
          <View style={styles.row}>
            <TextInputField
              label={t('vehicles.purchasePrice')}
              value={purchasePrice}
              onChangeText={setPurchasePrice}
              keyboardType="decimal-pad"
              placeholder={t('vehicles.placeholderPurchasePrice')}
              suffix="CHF"
              error={errors.purchasePrice}
              containerStyle={{ flex: 1 }}
            />
            <TextInputField
              label={t('vehicles.residualValue')}
              value={residualValue}
              onChangeText={setResidualValue}
              keyboardType="decimal-pad"
              placeholder={t('vehicles.placeholderResidualValue')}
              suffix="CHF"
              error={errors.residualValue}
              containerStyle={{ flex: 1 }}
            />
          </View>
          <View style={styles.sectionHeader}>
            <Icon name="gas-pump" size={13} color={colors.accent} />
            <Text style={styles.sectionTitle}>{t('vehicles.tankSettings')}</Text>
          </View>
          <Text style={styles.sectionHint}>{t('vehicles.tankSettingsHint')}</Text>
          <View style={styles.row}>
            <TextInputField
              label={t('vehicles.tankCapacity')}
              value={tankCapacityLiters}
              onChangeText={setTankCapacityLiters}
              keyboardType="decimal-pad"
              placeholder={t('vehicles.placeholderTankCapacity')}
              suffix="L"
              containerStyle={{ flex: 1 }}
              error={errors.tankCapacity}
            />
            <TextInputField
              label={t('vehicles.defaultPrice')}
              value={defaultFuelPrice}
              onChangeText={setDefaultFuelPrice}
              keyboardType="decimal-pad"
              placeholder={t('vehicles.placeholderDefaultPrice')}
              suffix="CHF/L"
              containerStyle={{ flex: 1 }}
            />
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <PrimaryButton
            label={isEditing ? t('common.saveChanges') : t('vehicles.addType', { type: vehicleTypeLabel })}
            onPress={handleSave}
            loading={saving}
          />
        </View>
      </View>

      <AlertModal
        visible={deleteAlert}
        onClose={() => setDeleteAlert(false)}
        icon="trash-alt"
        iconColor={colors.dangerText}
        title={t('vehicles.deleteType', { type: vehicleTypeLabel })}
        message={t('vehicles.deleteVehicleMessage')}
        actions={[
          {
            label: t('common.cancel'),
            variant: 'secondary',
            onPress: () => {}
          },
          {
            label: t('common.delete'),
            variant: 'danger',
            onPress: async () => {
              haptic.error();
              await deleteVehicle(editId!);
              showToast({ titleKey: 'toast.vehicleDeleted', variant: 'info' });
              navigation.goBack();
            }
          }
        ]}
      />
      <AlertModal
        visible={!!errorAlert}
        onClose={() => setErrorAlert(null)}
        icon="exclamation-triangle"
        iconColor={colors.dangerText}
        title={t('common.error')}
        message={errorAlert ?? ''}
        actions={[{ label: t('common.ok'), variant: 'secondary', onPress: () => {} }]}
      />
    </KeyboardAvoidingView>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg0 },
  scroll: { padding: spacing.lg, gap: spacing.xl, paddingBottom: 40 },
  row: { flexDirection: 'row', gap: spacing.md },
  footer: {
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border0,
    backgroundColor: colors.bg0
  },
  deleteBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18
  },
  photoCard: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignSelf: 'center',
    marginBottom: spacing.lg,
    backgroundColor: colors.bg1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    elevation: 4
  },
  photo: { width: '100%', height: '100%', borderRadius: 60 },
  placeholder: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  placeholderText: { color: colors.text2, fontSize: typeScale.captionLarge },
  badge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: -spacing.sm
  },
  sectionTitle: {
    ...typography.bodySmall,
    fontWeight: '600',
    color: colors.text0
  },
  sectionHint: {
    fontSize: typeScale.captionLarge,
    color: colors.text2,
    marginBottom: -spacing.sm
  },
  typeSelector: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm
  },
  typeOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    borderRadius: 10,
    backgroundColor: colors.bg1,
    borderWidth: 1.5,
    borderColor: 'transparent'
  },
  typeOptionActive: {
    borderColor: colors.accent,
    backgroundColor: colors.bg2 ?? colors.bg1
  },
  typeLabel: {
    fontSize: typeScale.captionLarge,
    color: colors.text2,
    fontWeight: '500'
  },
  typeLabelActive: { color: colors.accent, fontWeight: '600' }
});
