import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { colors } from '@/theme/colors';
import { haptic } from '@/utils/haptics';
import { useThemedStyles } from '@/theme/readability';

const HOLD_DURATION_MS = 450;
const BUTTON_SIZE = 54;
const RING_SIZE = 66;
const STROKE_WIDTH = 3;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  onTap: () => void;
  onHold: () => void;
  accessibilityLabel: string;
  style?: ViewStyle;
}

export default function FuelActionButton({ onTap, onHold, accessibilityLabel, style }: Props) {
  const styles = useThemedStyles(baseStyles);
  const progress = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const pressing = useRef(false);

  const clearHoldTimer = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  useEffect(() => clearHoldTimer, []);

  const dashOffset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [CIRCUMFERENCE, 0]
  });

  return (
    <View style={[styles.container, style]} pointerEvents="box-none">
      <Svg width={RING_SIZE} height={RING_SIZE} style={styles.ring} pointerEvents="none">
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          stroke={colors.border2}
          strokeWidth={STROKE_WIDTH}
          fill="none"
          opacity={0.35}
        />
        <AnimatedCircle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          stroke={colors.accentBright}
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          strokeDashoffset={dashOffset}
          rotation="-90"
          origin={`${RING_SIZE / 2}, ${RING_SIZE / 2}`}
        />
      </Svg>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPressIn={() => {
            pressing.current = true;
            held.current = false;
            haptic.light();
            progress.setValue(0);
            Animated.spring(scale, { toValue: 0.94, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
            Animated.timing(progress, { toValue: 1, duration: HOLD_DURATION_MS, useNativeDriver: false }).start();
            clearHoldTimer();
            holdTimer.current = setTimeout(() => {
              if (!pressing.current) return;
              held.current = true;
              haptic.medium();
              onHold();
            }, HOLD_DURATION_MS);
          }}
          onPressOut={() => {
            pressing.current = false;
            clearHoldTimer();
            Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
            Animated.timing(progress, { toValue: 0, duration: 140, useNativeDriver: false }).start();
          }}
          onPress={() => {
            if (held.current) {
              held.current = false;
              return;
            }
            onTap();
          }}
        >
          <Icon name="gas-pump" size={18} color={colors.white} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  container: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ring: { position: 'absolute' },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accent,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8
  }
});
