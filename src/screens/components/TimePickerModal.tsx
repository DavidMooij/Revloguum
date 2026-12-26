import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import PrimaryButton from './PrimaryButton';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  visible: boolean;
  value: string;
  onSave: (value: string) => void;
  onClose: () => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

export default function TimePickerModal({ visible, value, onSave, onClose }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const [hours, setHours] = useState(18);
  const [minutes, setMinutes] = useState(0);
  const [editing, setEditing] = useState<'hours' | 'minutes' | null>(null);
  const [editText, setEditText] = useState('');

  useEffect(() => {
    if (!visible) return;
    const [h, m] = value.split(':').map(Number);
    setHours(Number.isFinite(h) ? h : 18);
    setMinutes(Number.isFinite(m) ? m : 0);
    setEditing(null);
  }, [visible, value]);

  const adjust = (unit: 'hours' | 'minutes', delta: number) => {
    if (unit === 'hours') setHours((prev) => (prev + delta + 24) % 24);
    else setMinutes((prev) => (prev + delta + 60) % 60);
  };

  const startEdit = (unit: 'hours' | 'minutes') => {
    setEditText(pad(unit === 'hours' ? hours : minutes));
    setEditing(unit);
  };

  const commitEdit = (unit: 'hours' | 'minutes', text: string) => {
    const parsed = Number.parseInt(text, 10);
    if (Number.isFinite(parsed)) {
      if (unit === 'hours') setHours(Math.min(23, Math.max(0, parsed)));
      else setMinutes(Math.min(59, Math.max(0, parsed)));
    }
    setEditing(null);
  };

  const confirm = () => {
    let nextHours = hours;
    let nextMinutes = minutes;

    if (editing) {
      const parsed = Number.parseInt(editText, 10);
      if (Number.isFinite(parsed)) {
        if (editing === 'hours') nextHours = Math.min(23, Math.max(0, parsed));
        else nextMinutes = Math.min(59, Math.max(0, parsed));
      }
    }

    onSave(`${pad(nextHours)}:${pad(nextMinutes)}`);
  };

  const columns = [
    { key: 'hours' as const, label: t('fuelSettings.hoursLabel'), value: hours },
    { key: 'minutes' as const, label: t('fuelSettings.minutesLabel'), value: minutes }
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
        <View style={styles.sheet}>
          <Text style={[typography.h3, styles.title]}>{t('fuelSettings.pickTime')}</Text>

          <View style={styles.pickerRow}>
            {columns.map((column) => (
              <View key={column.key} style={styles.col}>
                <Text style={styles.fieldLabel}>{column.label}</Text>
                <TouchableOpacity
                  onPress={() => adjust(column.key, 1)}
                  style={styles.arrowBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`${column.label} ${t('fuelSettings.increase')}`}
                >
                  <Text style={styles.arrow}>▲</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={() => startEdit(column.key)} activeOpacity={0.7} style={styles.valueWrap}>
                  {editing === column.key ? (
                    <TextInput
                      autoFocus
                      style={styles.textInput}
                      value={editText}
                      onChangeText={setEditText}
                      keyboardType="number-pad"
                      maxLength={2}
                      selectTextOnFocus
                      onBlur={() => commitEdit(column.key, editText)}
                      onSubmitEditing={() => commitEdit(column.key, editText)}
                    />
                  ) : (
                    <Text style={styles.value}>{pad(column.value)}</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => adjust(column.key, -1)}
                  style={styles.arrowBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`${column.label} ${t('fuelSettings.decrease')}`}
                >
                  <Text style={styles.arrow}>▼</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>

          <View style={styles.actions}>
            <PrimaryButton label={t('common.cancel')} variant="secondary" onPress={onClose} style={styles.action} />
            <PrimaryButton label={t('common.save')} onPress={confirm} style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl
  },
  sheet: {
    backgroundColor: colors.bg2,
    borderRadius: 20,
    padding: spacing.xxl,
    width: '100%',
    gap: spacing.xl
  },
  title: { textAlign: 'center' },
  pickerRow: { flexDirection: 'row', justifyContent: 'space-around', gap: spacing.lg },
  col: { alignItems: 'center', gap: spacing.sm, flex: 1 },
  fieldLabel: { ...typography.overline, letterSpacing: 1 },
  arrowBtn: { padding: spacing.sm },
  arrow: { color: colors.accent, fontSize: typeScale.titleSmall, fontWeight: '700' },
  valueWrap: { minHeight: 44, alignItems: 'center', justifyContent: 'center', width: '100%' },
  value: { fontSize: typeScale.numericLarge, fontWeight: '700', color: colors.text0, textAlign: 'center' },
  textInput: {
    fontSize: typeScale.numericLarge,
    fontWeight: '700',
    color: colors.text0,
    textAlign: 'center',
    backgroundColor: colors.bg3,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: spacing.xs,
    width: '100%'
  },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 }
});
