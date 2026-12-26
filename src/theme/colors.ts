import { useAppStore } from '../store/appStore';

export const BASE_COLORS = {
  bg0: '#0D0D0F',
  bg1: '#141416',
  bg2: '#1C1C20',
  bg3: '#242428',
  bg4: '#2C2C32',

  border0: '#1E1E24',
  border1: '#2A2A30',
  border2: '#3A3A42',
  border3: '#505060',

  text0: '#F2F2F5',
  text1: '#9898A8',
  text2: '#7A7A8D',
  text3: '#38383F',

  accent: '#8B5CF6',
  accentDark: '#6D3FD8',
  accentMuted: '#1A1035',
  accentText: '#C4A8FF',
  accentBright: '#A78BFA',

  success: '#34C97A',
  successMuted: '#0E2A1A',
  successText: '#5FE09A',

  warning: '#E8A228',
  warningMuted: '#2A1E08',
  warningText: '#F0BC5A',

  danger: '#E84040',
  dangerMuted: '#2A0E0E',
  dangerText: '#F07070',

  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',

  cardBg: '#141416',

  cardBorder: 'rgba(130, 62, 198, 0.44)',
  cardBorderStrong: 'rgba(167, 139, 250, 0.35)',

  cardGlow: 'rgba(139, 92, 246, 0.25)',
  cardGlowStrong: 'rgba(139, 92, 246, 0.45)'
} as const;

export const READABLE_COLORS = {
  text0: '#FFFFFF',
  text1: '#E3E3EC',
  text2: '#C3C3D2',
  text3: '#9C9CAC',
  bg1: '#17171A',
  bg2: '#212129',
  bg3: '#2A2A34',
  bg4: '#343440',
  border0: '#30303A',
  border1: '#4A4A58',
  border2: '#626272',
  accentText: '#E8D9FF',
  successText: '#83EEB7',
  warningText: '#FFD27A',
  dangerText: '#FFA4A4'
} as const;

export type ColorKey = keyof typeof BASE_COLORS;
export type ReadableColorKey = keyof typeof READABLE_COLORS;

export function colorForMode<K extends ColorKey>(key: K, readabilityMode: boolean): string {
  if (!readabilityMode) return BASE_COLORS[key];
  return key in READABLE_COLORS ? READABLE_COLORS[key as ReadableColorKey] : BASE_COLORS[key];
}

/**
 * Theme-aware color object. Module-level StyleSheet definitions read the base
 * palette when they are created; inline props read the active mode at render time.
 * Dynamic StyleSheet values are handled by useThemedStyles.
 */
export const colors = new Proxy(BASE_COLORS, {
  get(target, property, receiver) {
    if (typeof property === 'string' && Object.prototype.hasOwnProperty.call(target, property)) {
      return colorForMode(property as ColorKey, useAppStore.getState().readabilityMode);
    }
    return Reflect.get(target, property, receiver);
  }
}) as typeof BASE_COLORS;
