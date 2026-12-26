import React from 'react';
import { View, ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  visible: boolean;
  label?: string;
  cancelLabel?: string;
  onCancel?: () => void;
}

export default function LoadingOverlay({ visible, label, cancelLabel, onCancel }: Props) {
  const styles = useThemedStyles(baseStyles);
  if (!visible) return null;
  return (
    <View style={styles.overlay}>
      <View style={styles.box}>
        <ActivityIndicator size="large" color={colors.accent} />
        {label ? <Text style={[typography.bodySmall, styles.label]}>{label}</Text> : null}
        {onCancel ? (
          <TouchableOpacity style={styles.cancelButton} onPress={onCancel} accessibilityRole="button">
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999
  },
  box: {
    backgroundColor: '#1C1C20',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 14,
    minWidth: 120
  },
  label: { textAlign: 'center' },
  cancelButton: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.bg3,
    minHeight: 44,
    justifyContent: 'center'
  },
  cancelText: {
    color: colors.text0,
    fontWeight: '600'
  }
});
