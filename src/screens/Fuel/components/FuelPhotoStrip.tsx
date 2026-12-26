import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import EncryptedImage from '@/screens/components/EncryptedImage';
import { MAX_FUEL_RECEIPT_PHOTOS } from '@/domain/entities/OpenFuelReceipt';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  photoPaths: string[];
  adding?: boolean;
  allowAdd?: boolean;
  onAdd: () => void;
  onPressPhoto: (index: number) => void;
}

export default function FuelPhotoStrip({ photoPaths, adding = false, allowAdd = true, onAdd, onPressPhoto }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const canAdd = allowAdd && photoPaths.length < MAX_FUEL_RECEIPT_PHOTOS && !adding;

  return (
    <View style={styles.section}>
      <Text style={styles.label}>{t('fuelReceipts.photosOptional')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        {canAdd || adding ? (
          <TouchableOpacity
            style={[styles.addButton, !canAdd && styles.disabled]}
            onPress={onAdd}
            disabled={!canAdd}
            accessibilityRole="button"
            accessibilityLabel={t('fuelReceipts.addPhoto')}
          >
            {adding ? <ActivityIndicator size="small" color={colors.accent} /> : <Icon name="camera" size={24} color={colors.accentText} />}
            <Text style={styles.addText}>{t('fuelReceipts.addPhoto')}</Text>
          </TouchableOpacity>
        ) : null}
        {photoPaths.map((path, index) => (
          <TouchableOpacity
            key={`${path}-${index}`}
            style={styles.thumbnail}
            onPress={() => onPressPhoto(index)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${t('fuelReceipts.open')} ${index + 1}`}
          >
            <EncryptedImage path={path} style={styles.image} />
          </TouchableOpacity>
        ))}
      </ScrollView>
      {photoPaths.length > 0 ? <Text style={styles.hint}>{t('fuelReceipts.closeCreatesReceipt')}</Text> : null}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  section: { gap: spacing.xs },
  label: { ...typography.overline },
  row: { gap: spacing.sm, paddingVertical: spacing.xs },
  addButton: {
    width: 132,
    height: 106,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.xs
  },
  addText: { fontSize: typeScale.caption, color: colors.accentText, textAlign: 'center', fontWeight: '600' },
  disabled: { opacity: 0.5 },
  thumbnail: { width: 106, height: 106, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.bg2 },
  image: { width: '100%', height: '100%' },
  hint: { ...typography.bodySmall, color: colors.text2, lineHeight: 17 }
});
