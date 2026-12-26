import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import { ZoomableImage } from '@/screens/History/components/ZoomableImage';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  photoPaths: string[];
  index: number | null;
  onChange: (index: number) => void;
  onClose: () => void;
}

export default function FuelPhotoViewerModal({ photoPaths, index, onChange, onClose }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const path = index === null ? null : (photoPaths[index] ?? null);

  return (
    <Modal visible={index !== null && path !== null} animationType="fade" onRequestClose={onClose}>
      {index !== null && path ? (
        <GestureHandlerRootView style={styles.screen}>
          <ZoomableImage key={path} uri={path} />
          <View style={[styles.header, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
            <TouchableOpacity
              style={styles.iconButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('fuelReceipts.closeViewer')}
            >
              <Icon name="times" size={21} color={colors.white} />
            </TouchableOpacity>
            <Text style={styles.counter}>{t('fuelReceipts.photoCounter', { current: index + 1, max: photoPaths.length })}</Text>
            <View style={styles.headerSpacer} />
          </View>
          {photoPaths.length > 1 ? (
            <View style={[styles.navigation, { bottom: Math.max(insets.bottom, spacing.md) }]} pointerEvents="box-none">
              <TouchableOpacity
                style={[styles.iconButton, index === 0 && styles.disabled]}
                disabled={index === 0}
                onPress={() => onChange(index - 1)}
                accessibilityRole="button"
                accessibilityLabel={t('fuelReceipts.previousPhoto')}
              >
                <Icon name="chevron-left" size={20} color={colors.white} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.iconButton, index === photoPaths.length - 1 && styles.disabled]}
                disabled={index === photoPaths.length - 1}
                onPress={() => onChange(index + 1)}
                accessibilityRole="button"
                accessibilityLabel={t('fuelReceipts.nextPhoto')}
              >
                <Icon name="chevron-right" size={20} color={colors.white} />
              </TouchableOpacity>
            </View>
          ) : null}
        </GestureHandlerRootView>
      ) : null}
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black, alignItems: 'center', justifyContent: 'center' },
  header: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2
  },
  headerSpacer: { width: 44 },
  counter: { ...typography.bodySmall, color: colors.white, fontWeight: '600' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)'
  },
  navigation: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 2
  },
  disabled: { opacity: 0.25 }
});
