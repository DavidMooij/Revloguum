import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Animated,
  Keyboard,
  ScrollView
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { colors } from '../../../../theme/colors';
import { spacing, radius } from '../../../../theme/spacing';
import { typography, typeScale } from '../../../../theme/typography';
import { type CostCategory, type VehicleCost } from '../../../../domain/entities/VehicleCost';
import type { PaymentType } from '@/domain/entities/PaymentType';
import { haptic } from '@/utils/haptics';
import DatePickerField from '../../../AddEntry/components/DatePickerField';
import { usePaymentTypeLabel } from '@/hooks/usePaymentTypeLabel';
import PhotoAttachmentsField from '../../../components/PhotoAttachmentsField';
import ModalDragHandle from '../../../components/ModalDragHandle';
import { useThemedStyles } from '@/theme/readability';

interface CostFormValue {
  category: CostCategory;
  amount: number;
  dateTs: number;
  notes: string | null;
  paymentIntervalId: string | null;
  imagePaths: string[];
}

interface Props {
  visible: boolean;
  editingCost: VehicleCost | null;
  paymentIntervals: VehicleCost[];
  paymentTypes: PaymentType[];
  insetsBottom: number;
  saving: boolean;
  onClose: () => void;
  onSubmit: (value: CostFormValue) => Promise<void>;
}

function intervalBadgeLabel(interval: VehicleCost, t: (key: string) => string): string {
  if (interval.intervalType === 'monthly') return t('costs.monthlyShort');
  if (interval.intervalType === 'yearly') return t('costs.yearlyShort');
  return `${interval.intervalDays ?? 0}d`;
}

export default function CostEditModal({
  visible,
  editingCost,
  paymentIntervals,
  paymentTypes,
  insetsBottom,
  saving,
  onClose,
  onSubmit
}: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const getPaymentTypeLabel = usePaymentTypeLabel();
  const paymentTypeById = new Map(paymentTypes.map((pt) => [pt.id, pt]));
  const defaultCategory = paymentTypes[0]?.id ?? 'insurance';
  const [category, setCategory] = useState<CostCategory>(defaultCategory);
  const [amount, setAmount] = useState('');
  const [dateTs, setDateTs] = useState(Date.now());
  const [notes, setNotes] = useState('');
  const [paymentIntervalId, setPaymentIntervalId] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const sheetBottomOffset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', (event) => {
      Animated.timing(sheetBottomOffset, {
        toValue: event.endCoordinates.height,
        duration: event.duration ?? 250,
        useNativeDriver: false
      }).start();
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', (event) => {
      Animated.timing(sheetBottomOffset, {
        toValue: 0,
        duration: event.duration ?? 250,
        useNativeDriver: false
      }).start();
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [sheetBottomOffset]);

  useEffect(() => {
    if (!visible) return;
    if (editingCost) {
      setCategory(editingCost.category);
      setAmount(String(editingCost.amount));
      setDateTs(editingCost.dateTs);
      setNotes(editingCost.notes ?? '');
      setPaymentIntervalId(editingCost.paymentIntervalId ?? null);
      setImages(editingCost.imagePaths ?? []);
      return;
    }
    setCategory(defaultCategory);
    setAmount('');
    setDateTs(Date.now());
    setNotes('');
    setPaymentIntervalId(null);
    setImages([]);
  }, [visible, editingCost, defaultCategory]);

  useEffect(() => {
    if (!paymentIntervalId) return;
    const selected = paymentIntervals.find((iv) => iv.id === paymentIntervalId);
    if (!selected) return;
    setCategory(selected.category);
    setAmount(String(selected.amount));
  }, [paymentIntervalId, paymentIntervals]);

  const submit = async () => {
    if (saving) return;
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      haptic.error();
      return;
    }

    haptic.light();
    await onSubmit({
      category,
      amount: amt,
      dateTs,
      notes: notes.trim() || null,
      paymentIntervalId,
      imagePaths: images
    });
  };

  const linkedInterval = paymentIntervals.find((iv) => iv.id === paymentIntervalId) ?? null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
        <View style={styles.keyboardArea} pointerEvents="box-none">
          <Animated.View style={[styles.sheet, { paddingBottom: insetsBottom + spacing.xl, marginBottom: sheetBottomOffset }]}>
            <ModalDragHandle onClose={onClose} style={styles.handle} />
            <Text style={styles.sheetTitle}>{editingCost ? t('costs.editCosts') : t('costs.addCosts')}</Text>

            <ScrollView
              style={styles.formScroll}
              contentContainerStyle={styles.formContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.fieldLabel}>{t('costs.categoryLabel')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                <View style={styles.chipRow}>
                  {paymentTypes.map((cat) => (
                    <TouchableOpacity
                      key={cat.id}
                      style={[styles.catChip, category === cat.id && styles.catChipActive, paymentIntervalId && styles.catChipDisabled]}
                      onPress={() => {
                        if (paymentIntervalId) return;
                        setCategory(cat.id);
                      }}
                      disabled={!!paymentIntervalId}
                    >
                      <Icon name={cat.icon} size={12} color={category === cat.id ? colors.white : colors.text2} />
                      <Text style={[styles.catChipText, category === cat.id && styles.catChipTextActive]}>{getPaymentTypeLabel(cat)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.fieldLabel}>{t('payments.linkToInterval')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                <View style={styles.chipRow}>
                  <TouchableOpacity
                    style={[styles.linkChip, paymentIntervalId === null && styles.linkChipActive]}
                    onPress={() => setPaymentIntervalId(null)}
                  >
                    <Text style={[styles.linkChipText, paymentIntervalId === null && styles.linkChipTextActive]}>{t('costs.once')}</Text>
                    <Text style={[styles.linkChipSub, paymentIntervalId === null && styles.linkChipSubActive]}>
                      {t('costs.onceHint')}
                    </Text>
                  </TouchableOpacity>

                  {paymentIntervals.map((interval) => {
                    const active = paymentIntervalId === interval.id;
                    const intervalType = paymentTypeById.get(interval.category);
                    const fallbackKey = `costs.categories.${interval.category}`;
                    const intervalLabel = intervalType
                      ? getPaymentTypeLabel(intervalType)
                      : (() => {
                          const translated = t(fallbackKey);
                          return translated === fallbackKey ? interval.category : translated;
                        })();
                    return (
                      <TouchableOpacity
                        key={interval.id}
                        style={[styles.linkChip, active && styles.linkChipActive]}
                        onPress={() => setPaymentIntervalId(interval.id)}
                      >
                        <Text style={[styles.linkChipText, active && styles.linkChipTextActive]}>{intervalLabel}</Text>
                        <Text style={[styles.linkChipSub, active && styles.linkChipSubActive]}>
                          {formatAmount(interval.amount)} · {intervalBadgeLabel(interval, t)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>

              <View style={styles.formRow}>
                <View style={styles.formCol}>
                  <Text style={styles.fieldLabel}>{t('costs.amountLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="decimal-pad"
                    placeholder={t('costs.placeholderCost')}
                    placeholderTextColor={colors.text2}
                    autoFocus={!editingCost}
                    editable={!linkedInterval}
                  />
                </View>
                <View style={styles.formCol}>
                  <Text style={styles.fieldLabel}>{t('costs.dateLabel')}</Text>
                  <DatePickerField value={dateTs} onChange={setDateTs} showLabel={false} />
                </View>
              </View>

              <PhotoAttachmentsField label={t('costs.photos')} images={images} onChange={setImages} />
              <Text style={styles.fieldLabel}>{t('costs.notesLabel')}</Text>
              <TextInput
                style={[styles.input, styles.notesInput]}
                value={notes}
                onChangeText={setNotes}
                placeholder={t('costs.placeholderNotes')}
                placeholderTextColor={colors.text2}
                multiline
                numberOfLines={2}
              />
            </ScrollView>

            <View style={styles.actions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={submit} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>{editingCost ? t('costs.save') : t('costs.addBtn')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

function formatAmount(amount: number): string {
  return `CHF ${amount.toFixed(2)}`;
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)'
  },
  keyboardArea: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    flexShrink: 1,
    backgroundColor: colors.bg1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing.lg,
    gap: spacing.sm
  },
  formScroll: { flexShrink: 1 },
  formContent: { gap: spacing.sm, paddingBottom: spacing.sm },
  handle: {
    backgroundColor: colors.border2,
    alignSelf: 'center',
    marginBottom: spacing.sm
  },
  sheetTitle: {
    ...typography.buttonLarge,
    fontWeight: '700',
    color: colors.text0,
    textAlign: 'center',
    marginBottom: spacing.sm
  },
  fieldLabel: {
    ...typography.overline,
    marginBottom: spacing.xs
  },
  chipScroll: { marginBottom: spacing.md },
  chipRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
    backgroundColor: colors.bg3,
    borderWidth: 1,
    borderColor: colors.border1
  },
  catChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentDark
  },
  catChipText: { fontSize: typeScale.captionLarge, fontWeight: '500', color: colors.text1 },
  catChipTextActive: { color: colors.white, fontWeight: '600' },
  catChipDisabled: {
    opacity: 0.45
  },
  linkChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.bg3,
    borderWidth: 1,
    borderColor: colors.border1,
    alignItems: 'flex-start',
    justifyContent: 'center',
    minHeight: 52
  },
  linkChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentDark
  },
  linkChipText: {
    fontSize: typeScale.bodySmall,
    fontWeight: '600',
    color: colors.text1
  },
  linkChipTextActive: { color: colors.white },
  linkChipSub: {
    marginTop: 2,
    fontSize: typeScale.overline,
    color: colors.text2
  },
  linkChipSubActive: {
    color: colors.white
  },
  formRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xs },
  formCol: { flex: 1 },
  input: {
    backgroundColor: colors.bg3,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border1,
    color: colors.text0,
    fontSize: typeScale.body,
    paddingHorizontal: spacing.md,
    height: 48
  },
  notesInput: {
    height: 72,
    textAlignVertical: 'top',
    paddingTop: spacing.sm,
    marginBottom: spacing.sm
  },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.bg3,
    borderWidth: 1,
    borderColor: colors.border1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelText: { ...typography.button, color: colors.text0 },
  saveBtn: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center'
  },
  saveBtnText: { ...typography.button, color: colors.white }
});
