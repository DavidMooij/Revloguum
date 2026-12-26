import { StyleSheet, Platform, type TextStyle } from 'react-native';
import { colorForMode } from './colors';
import { fontSizeForMode, readableLineHeight } from './readability';
import { useAppStore } from '../store/appStore';

const fontFamily = Platform.select({
  ios: 'System',
  android: 'Roboto',
  default: 'System'
});

export const typeScale = {
  micro: 9,
  overline: 11,
  caption: 11,
  captionLarge: 12,
  bodySmall: 13,
  bodyMedium: 14,
  body: 15,
  bodyLarge: 16,
  subtitle: 17,
  titleSmall: 18,
  titleCard: 19,
  titleMedium: 20,
  titleLarge: 22,
  titleXL: 24,
  hero: 26,
  display: 28,
  numericLarge: 32,
  showcase: 44
} as const;

function createTypography(readabilityMode: boolean) {
  const text0 = colorForMode('text0', readabilityMode);
  const text1 = colorForMode('text1', readabilityMode);
  const size = (value: number) => fontSizeForMode(value, readabilityMode);

  return StyleSheet.create({
    h1: {
      fontFamily,
      fontSize: size(typeScale.display),
      fontWeight: '700',
      letterSpacing: -0.5,
      color: text0
    },
    h2: {
      fontFamily,
      fontSize: size(typeScale.titleLarge),
      fontWeight: '700',
      letterSpacing: -0.3,
      color: text0
    },
    h3: {
      fontFamily,
      fontSize: size(typeScale.titleSmall),
      fontWeight: '600',
      letterSpacing: -0.2,
      color: text0
    },
    h4: {
      fontFamily,
      fontSize: size(typeScale.body),
      fontWeight: '600',
      color: text0
    },
    body: {
      fontFamily,
      fontSize: size(typeScale.body),
      fontWeight: '400',
      lineHeight: readableLineHeight(22, readabilityMode, 2),
      color: text0
    },
    bodySmall: {
      fontFamily,
      fontSize: size(typeScale.bodySmall),
      fontWeight: '400',
      lineHeight: readableLineHeight(18, readabilityMode, 2),
      color: text1
    },
    caption: {
      fontFamily,
      fontSize: size(typeScale.caption),
      fontWeight: '500',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: text1
    },
    overline: {
      fontFamily,
      fontSize: size(typeScale.overline),
      fontWeight: '700',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: text1
    },
    mono: {
      fontFamily: Platform.select({ ios: 'Courier New', android: 'monospace' }),
      fontSize: size(typeScale.bodyMedium),
      color: text0
    },
    label: {
      fontFamily,
      fontSize: size(typeScale.bodySmall),
      fontWeight: '500',
      color: text1
    },
    labelSmall: {
      fontFamily,
      fontSize: size(typeScale.captionLarge),
      fontWeight: '500',
      color: text1
    },
    bodyMedium: {
      fontFamily,
      fontSize: size(typeScale.bodyMedium),
      fontWeight: '400',
      color: text0
    },
    bodyMediumStrong: {
      fontFamily,
      fontSize: size(typeScale.bodyMedium),
      fontWeight: '600',
      color: text0
    },
    bodyStrong: {
      fontFamily,
      fontSize: size(typeScale.body),
      fontWeight: '600',
      color: text0
    },
    button: {
      fontFamily,
      fontSize: size(typeScale.body),
      fontWeight: '600',
      letterSpacing: -0.1,
      color: text0
    },
    buttonLarge: {
      fontFamily,
      fontSize: size(typeScale.bodyLarge),
      fontWeight: '600',
      letterSpacing: -0.1,
      color: text0
    },
    heroTitle: {
      fontFamily,
      fontSize: size(typeScale.hero),
      fontWeight: '700',
      letterSpacing: -0.6,
      color: text0
    },
    titleXL: {
      fontFamily,
      fontSize: size(typeScale.titleXL),
      fontWeight: '700',
      letterSpacing: -0.5,
      color: text0
    },
    titleMedium: {
      fontFamily,
      fontSize: size(typeScale.titleMedium),
      fontWeight: '700',
      letterSpacing: -0.3,
      color: text0
    },
    titleCard: {
      fontFamily,
      fontSize: size(typeScale.titleCard),
      fontWeight: '800',
      letterSpacing: -0.4,
      color: text0
    },
    numeric: {
      fontFamily,
      fontSize: size(typeScale.titleSmall),
      fontWeight: '800',
      letterSpacing: -0.3,
      color: text0
    },
    numericLarge: {
      fontFamily,
      fontSize: size(typeScale.numericLarge),
      fontWeight: '700',
      letterSpacing: -1,
      color: text0
    },
    showcase: {
      fontFamily,
      fontSize: size(typeScale.showcase),
      fontWeight: '800',
      letterSpacing: -1.5,
      color: text0
    }
  });
}

const baseTypography = createTypography(false);
const readableTypography = createTypography(true);

/** Static defaults at module load; active Clear View style when read during render. */
export const typography = new Proxy(baseTypography, {
  get(target, property, receiver) {
    if (
      typeof property === 'string' &&
      Object.prototype.hasOwnProperty.call(readableTypography, property) &&
      useAppStore.getState().readabilityMode
    ) {
      return (readableTypography as Record<string, TextStyle>)[property];
    }
    return Reflect.get(target, property, receiver);
  }
}) as typeof baseTypography;
