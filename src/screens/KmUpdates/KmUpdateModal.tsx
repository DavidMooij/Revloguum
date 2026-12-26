import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Animated,
  Keyboard,
  useWindowDimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { Vehicle } from '../../domain/entities/Vehicle';
import type { KmUpdate } from '../../domain/entities/KmUpdate';
import { colors } from '../../theme/colors';
import { spacing, radius } from '../../theme/spacing';
import { typography, typeScale } from '../../theme/typography';
import { haptic } from '@/utils/haptics';
import DatePickerField from '../AddEntry/components/DatePickerField';
import ModalDragHandle from '../components/ModalDragHandle';
import AlertModal from '../components/AlertModal';
import { useThemedStyles } from '@/theme/readability';

export interface KmUpdateFormData {
  dateTs: number;
  odometerKm: number;
  notes: string | null;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onSave: (data: KmUpdateFormData) => Promise<void>;
  vehicle: Vehicle;
  editEntry?: KmUpdate | null;
  /** Opens the screen that lists all manual readings. */
  onManage?: () => void;
  /** Current stand derived from all sources, ignoring the entry being edited. */
  getReferenceOdometer: (excludeKmUpdateId?: string) => Promise<number>;
}

function FormField({ label, children, error }: { label: string; children: React.ReactNode; error?: string }) {
  const styles = useThemedStyles(baseStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export default function KmUpdateModal({ visible, onClose, onSave, vehicle, editEntry, onManage, getReferenceOdometer }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const sheetBottomOffset = useRef(new Animated.Value(0)).current;
  const [dateTs, setDateTs] = useState(Date.now());
  const [odometer, setOdometer] = useState('');
  const [notes, setNotes] = useState('');
  const [notesHeight, setNotesHeight] = useState(48);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmReferenceKm, setConfirmReferenceKm] = useState<number | null>(null);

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
    if (visible) {
      setNotesHeight(48);
      if (editEntry) {
        setDateTs(editEntry.dateTs);
        setOdometer(String(editEntry.odometerKm));
        setNotes(editEntry.notes ?? '');
      } else {
        setDateTs(Date.now());
        setOdometer(String(vehicle.currentOdometer));
        setNotes('');
      }
      setSaving(false);
      setSubmitted(false);
      setConfirmReferenceKm(null);
    }
  }, [visible, editEntry, vehicle.currentOdometer]);

  const enteredOdometer = Number.parseInt(odometer || '0', 10);
  const odometerInvalid = odometer !== '' && !Number.isFinite(enteredOdometer);
  const belowBase = odometer !== '' && !odometerInvalid && enteredOdometer < vehicle.baseOdometer;
  const canSave = odometer !== '' && !odometerInvalid && !belowBase;

  const persist = useCallback(async () => {
    setSaving(true);
    try {
      await onSave({
        dateTs,
        odometerKm: enteredOdometer,
        notes: notes.trim() || null
      });
      haptic.success();
      onClose();
    } finally {
      setSaving(false);
      setConfirmReferenceKm(null);
    }
  }, [dateTs, enteredOdometer, notes, onSave, onClose]);

  const handleSave = useCallback(async () => {
    setSubmitted(true);
    if (!canSave) {
      haptic.error();
      return;
    }

    // An entry below the current stand never lowers it (the stand is derived
    // from all sources), but it may be a typo or an odometer swap.
    const referenceOdometer = await getReferenceOdometer(editEntry?.id);
    if (enteredOdometer < referenceOdometer) {
      setConfirmReferenceKm(referenceOdometer);
      haptic.warning();
      return;
    }

    await persist();
  }, [canSave, getReferenceOdometer, editEntry, enteredOdometer, persist]);

  const vehicleName = vehicle.nickname ?? `${vehicle.make} ${vehicle.model}`;
  const odometerError =
    submitted && odometer === ''
      ? t('kmUpdate.requiredField')
      : odometerInvalid
        ? t('kmUpdate.requiredField')
        : belowBase
          ? t('kmUpdate.belowBase', { km: vehicle.baseOdometer.toLocaleString() })
          : undefined;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
        <View style={styles.keyboardArea}>
          <Animated.View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md), marginBottom: sheetBottomOffset }]}>
            <ModalDragHandle onClose={onClose} disabled={saving} style={styles.handle} />
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <Text style={styles.formTitle}>{editEntry ? t('kmUpdate.editTitle') : t('kmUpdate.newTitle')}</Text>
                <Text style={styles.vehicleName} numberOfLines={1}>
                  {vehicleName}
                </Text>
              </View>
              {onManage ? (
                <TouchableOpacity
                  style={styles.manageButton}
                  onPress={() => {
                    haptic.light();
                    onClose();
                    onManage();
                  }}
                  disabled={saving}
                  hitSlop={10}
                  activeOpacity={0.75}
                >
                  <Icon name="clipboard-list" size={13} color={colors.accent} />
                  <Text style={styles.manageText} numberOfLines={1}>
                    {t('kmUpdate.manage')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <ScrollView
              style={[styles.formScroll, { maxHeight: Math.max(160, windowHeight * 0.6) }]}
              contentContainerStyle={styles.formContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <FormField label={t('common.date')}>
                <DatePickerField value={dateTs} onChange={setDateTs} showLabel={false} />
              </FormField>
              <FormField label={t('kmUpdate.kmLabel')} error={odometerError}>
                <TextInput
                  style={styles.input}
                  value={odometer}
                  onChangeText={(value) => {
                    setOdometer(value.replace(/[^0-9]/g, ''));
                    setConfirmReferenceKm(null);
                  }}
                  placeholder={t('kmUpdate.kmPlaceholder')}
                  placeholderTextColor={colors.text2}
                  keyboardType="number-pad"
                  returnKeyType="next"
                />
              </FormField>
              <FormField label={t('kmUpdate.notes')}>
                <TextInput
                  style={[styles.input, styles.notesInput, { height: notesHeight }]}
                  value={notes}
                  onChangeText={setNotes}
                  onContentSizeChange={(event) => setNotesHeight(Math.max(48, event.nativeEvent.contentSize.height))}
                  placeholder={t('kmUpdate.notesPlaceholder')}
                  placeholderTextColor={colors.text2}
                  multiline
                  maxLength={500}
                  textAlignVertical="top"
                />
              </FormField>
            </ScrollView>

            <View style={styles.actionRow}>
              <TouchableOpacity style={[styles.actionButton, styles.cancelButton]} onPress={onClose} disabled={saving}>
                <Text style={styles.cancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionButton, styles.saveButton, saving && styles.saveDisabled]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.saveText}>{t('common.save')}</Text>}
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </View>

      <AlertModal
        visible={confirmReferenceKm !== null && !saving}
        onClose={() => setConfirmReferenceKm(null)}
        icon="exclamation-triangle"
        iconColor={colors.warningText}
        title={t('kmUpdate.belowCurrentTitle')}
        message={t('kmUpdate.belowCurrentMessage', { km: (confirmReferenceKm ?? 0).toLocaleString() })}
        actions={[
          {
            label: t('common.cancel'),
            variant: 'secondary',
            onPress: () => setConfirmReferenceKm(null)
          },
          {
            label: t('kmUpdate.confirmBelowCurrent'),
            variant: 'primary',
            onPress: async () => {
              await persist();
            }
          }
        ]}
      />
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)'
  },
  keyboardArea: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    flexShrink: 1,
    maxHeight: '98%',
    backgroundColor: colors.bg1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    gap: spacing.md,
    overflow: 'hidden'
  },
  handle: {
    backgroundColor: colors.border2,
    alignSelf: 'center'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md
  },
  headerLeft: { flex: 1, minWidth: 0, gap: 2 },
  formTitle: { ...typography.overline, color: colors.text2 },
  vehicleName: {
    fontSize: typeScale.subtitle,
    fontWeight: '700',
    color: colors.text0
  },
  formScroll: { flexGrow: 0, flexShrink: 1 },
  formContent: { gap: spacing.md },
  field: { gap: spacing.xs },
  fieldLabel: { ...typography.overline },
  fieldError: { fontSize: typeScale.captionLarge, color: colors.danger },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    backgroundColor: colors.bg2,
    color: colors.text0,
    fontSize: typeScale.bodyMedium,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  notesInput: { minHeight: 48 },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    backgroundColor: colors.bg2,
    flexShrink: 1
  },
  manageText: {
    fontSize: typeScale.captionLarge,
    color: colors.accent,
    fontWeight: '600'
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingTop: 0
  },
  actionButton: {
    flex: 1,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelButton: {
    backgroundColor: colors.bg2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1
  },
  cancelText: { ...typography.button, color: colors.text1 },
  saveButton: { backgroundColor: colors.accent },
  saveText: {
    ...typography.button,
    fontWeight: '700',
    color: colors.white
  },
  saveDisabled: { opacity: 0.5 }
});
