import { useMemo } from 'react';
import { BASE_COLORS, READABLE_COLORS, colorForMode, type ColorKey } from './colors';
import { useAppStore } from '../store/appStore';

export interface AppTheme {
  readabilityMode: boolean;
  colors: typeof BASE_COLORS;
  color: <K extends ColorKey>(key: K) => string;
  size: (base: number, bump?: number) => number;
  lineHeight: (base: number, bump?: number) => number;
  touchSize: (base: number, bump?: number) => number;
}

export function readableColor<K extends ColorKey>(key: K, enabled: boolean): string {
  return colorForMode(key, enabled);
}

export function readableSize(base: number, enabled: boolean, bump = 1): number {
  return enabled ? base + bump : base;
}

export function readableLineHeight(base: number, enabled: boolean, bump = 2): number {
  return enabled ? base + bump : base;
}

export function readableTouchSize(base: number, enabled: boolean, bump = 4): number {
  return enabled ? base + bump : base;
}

export function fontSizeForMode(base: number, enabled: boolean): number {
  return readableSize(base, enabled, base >= 17 ? 2 : 1);
}

export function createTheme(readabilityMode: boolean): AppTheme {
  const themedColors = Object.fromEntries(
    (Object.keys(BASE_COLORS) as ColorKey[]).map((key) => [key, colorForMode(key, readabilityMode)])
  ) as typeof BASE_COLORS;

  return {
    readabilityMode,
    colors: themedColors,
    color: (key) => colorForMode(key, readabilityMode),
    size: (base, bump = 1) => readableSize(base, readabilityMode, bump),
    lineHeight: (base, bump = 2) => readableLineHeight(base, readabilityMode, bump),
    touchSize: (base, bump = 4) => readableTouchSize(base, readabilityMode, bump)
  };
}

export function useTheme(): AppTheme {
  const readabilityMode = useAppStore((state) => state.readabilityMode);
  return useMemo(() => createTheme(readabilityMode), [readabilityMode]);
}

const BASE_COLOR_TO_READABLE = new Map<string, string>(
  (Object.keys(READABLE_COLORS) as Array<keyof typeof READABLE_COLORS>).map((key) => [
    BASE_COLORS[key],
    READABLE_COLORS[key]
  ])
);

function transformStyleValue(key: string, value: unknown): unknown {
  if (typeof value === 'string') {
    return BASE_COLOR_TO_READABLE.get(value) ?? value;
  }
  if (key === 'fontSize' && typeof value === 'number') {
    return fontSizeForMode(value, true);
  }
  if (key === 'lineHeight' && typeof value === 'number') {
    return readableLineHeight(value, true, 2);
  }
  if ((key === 'minHeight' || key === 'minWidth') && typeof value === 'number' && value >= 32 && value <= 64) {
    return readableTouchSize(value, true, 4);
  }
  return value;
}

function transformStyles<T extends Record<string, any>>(styles: T): T {
  const transformed: Record<string, any> = {};
  for (const [name, style] of Object.entries(styles)) {
    if (style && typeof style === 'object' && !Array.isArray(style)) {
      const next: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(style as Record<string, unknown>)) {
        next[key] = transformStyleValue(key, value);
      }
      transformed[name] = next;
    } else {
      transformed[name] = style;
    }
  }
  return transformed as T;
}

const themedStylesCache = new WeakMap<object, Record<string, any>>();

export function getThemedStyles<T extends Record<string, any>>(styles: T, readabilityMode: boolean): T {
  if (!readabilityMode) return styles;
  const cached = themedStylesCache.get(styles);
  if (cached) return cached as T;
  const transformed = transformStyles(styles);
  themedStylesCache.set(styles, transformed);
  return transformed;
}

/** Returns a Clear-View-adjusted copy of a module-level StyleSheet object. */
export function useThemedStyles<T extends Record<string, any>>(styles: T): T {
  const readabilityMode = useAppStore((state) => state.readabilityMode);
  return getThemedStyles(styles, readabilityMode);
}
