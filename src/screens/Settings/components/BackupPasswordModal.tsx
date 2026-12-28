import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import PrimaryButton from '@/screens/components/PrimaryButton';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography, typeScale } from '@/theme/typography';
import { useThemedStyles } from '@/theme/readability';

const MIN_PASSWORD_LENGTH = 8;

interface Props {
  visible: boolean;
  mode: 'create' | 'verify';
  busy?: boolean;
  error?: string | null;
  warning?: string | null;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}

function passwordScore(password: string): number {
  if (!password) return 0;
  let score = 0;
  if (password.length >= MIN_PASSWORD_LENGTH) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;
  return Math.min(4, score);
}

export default function BackupPasswordModal({ visible, mode, busy = false, error, warning, onCancel, onSubmit }: Props) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const keyboardOffset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', (event) => {
      Animated.timing(keyboardOffset, {
        toValue: event.endCoordinates.height,
        duration: event.duration ?? 250,
        useNativeDriver: false
      }).start();
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', (event) => {
      Animated.timing(keyboardOffset, {
        toValue: 0,
        duration: event.duration ?? 250,
        useNativeDriver: false
      }).start();
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [keyboardOffset]);

  useEffect(() => {
    if (visible) {
      setPassword('');
      setRepeat('');
      setShowPassword(false);
    }
  }, [visible, mode]);

  const isCreate = mode === 'create';
  const matches = repeat.length > 0 && password === repeat;
  const score = useMemo(() => passwordScore(password), [password]);
  const canSubmit = isCreate ? password.length >= MIN_PASSWORD_LENGTH && matches : password.length > 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Animated.View
        style={[
          styles.overlay,
          {
            paddingBottom: Animated.add(keyboardOffset, insets.bottom),
            paddingTop: insets.top
          }
        ]}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onCancel} activeOpacity={1} disabled={busy} />
        <View style={styles.card}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <Text style={styles.title}>{isCreate ? t('backup.passwordCreateTitle') : t('backup.passwordEnterTitle')}</Text>
            <Text style={styles.message}>{isCreate ? t('backup.passwordCreateMessage') : t('backup.passwordEnterMessage')}</Text>

            <View style={styles.inputWrap}>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder={t('backup.passwordPlaceholder')}
                placeholderTextColor={colors.text2}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={isCreate ? 'new-password' : 'current-password'}
                textContentType={isCreate ? 'newPassword' : 'password'}
                importantForAutofill="yes"
                editable={!busy}
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword((value) => !value)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? t('backup.hidePassword') : t('backup.showPassword')}
              >
                <Icon name={showPassword ? 'eye-slash' : 'eye'} size={16} color={colors.text2} />
              </TouchableOpacity>
            </View>

            {isCreate ? (
              <>
                <TextInput
                  style={styles.input}
                  value={repeat}
                  onChangeText={setRepeat}
                  placeholder={t('backup.passwordRepeat')}
                  placeholderTextColor={colors.text2}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  importantForAutofill="yes"
                  editable={!busy}
                />
                {repeat.length > 0 ? (
                  <Text style={[styles.hint, matches ? styles.hintGood : styles.hintBad]}>
                    {matches ? t('backup.passwordMatch') : t('backup.passwordMismatch')}
                  </Text>
                ) : password.length > 0 && password.length < MIN_PASSWORD_LENGTH ? (
                  <Text style={styles.hint}>{t('backup.passwordMinLength')}</Text>
                ) : null}

                <View style={styles.strengthRow}>
                  <Text style={styles.strengthLabel}>{t('backup.passwordStrength')}</Text>
                  <View style={styles.strengthBar}>
                    {[0, 1, 2, 3].map((index) => (
                      <View
                        key={index}
                        style={[
                          styles.strengthSegment,
                          index < score && {
                            backgroundColor: score <= 1 ? colors.danger : score <= 2 ? colors.warningText : colors.success
                          }
                        ]}
                      />
                    ))}
                  </View>
                </View>

                {warning ? (
                  <View style={styles.warningBox}>
                    <Icon name="key" size={14} color={colors.warningText} />
                    <Text style={styles.warningText}>{warning}</Text>
                  </View>
                ) : null}
              </>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <PrimaryButton label={t('common.cancel')} variant="secondary" onPress={onCancel} disabled={busy} style={styles.action} />
              <PrimaryButton
                label={t('common.confirm')}
                onPress={() => onSubmit(password.trim())}
                disabled={!canSubmit}
                loading={busy}
                style={styles.action}
              />
            </View>
          </ScrollView>
        </View>
      </Animated.View>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    backgroundColor: 'rgba(0,0,0,0.65)'
  },
  card: {
    width: '100%',
    maxHeight: '85%',
    backgroundColor: colors.bg1,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border1,
    overflow: 'hidden'
  },
  content: { padding: spacing.xxl, gap: spacing.md },
  title: { ...typography.h3, textAlign: 'center' },
  message: { ...typography.bodySmall, color: colors.text1, lineHeight: 19, textAlign: 'center' },
  inputWrap: { position: 'relative', justifyContent: 'center' },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    backgroundColor: colors.bg2,
    color: colors.text0,
    fontSize: typeScale.bodyMedium,
    paddingHorizontal: spacing.md,
    paddingRight: 48
  },
  eyeButton: { position: 'absolute', right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: typeScale.captionLarge, color: colors.text2 },
  hintGood: { color: colors.successText },
  hintBad: { color: colors.dangerText },
  strengthRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  strengthLabel: { fontSize: typeScale.caption, color: colors.text2, textTransform: 'uppercase', letterSpacing: 0.5 },
  strengthBar: { flex: 1, flexDirection: 'row', gap: 4 },
  strengthSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.bg3 },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warningMuted,
    backgroundColor: colors.warningMuted
  },
  warningText: { flex: 1, fontSize: typeScale.captionLarge, color: colors.warningText, lineHeight: 17 },
  error: { fontSize: typeScale.captionLarge, color: colors.dangerText, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.xs },
  action: { flex: 1 }
});
