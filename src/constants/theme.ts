import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0F172A',
    background: '#F4F6F5',
    backgroundElement: '#FFFFFF',
    backgroundMuted: '#EAEFED',
    backgroundSelected: '#E6F7F0',
    textSecondary: '#64748B',
    textTertiary: '#94A3B8',
    primary: '#059669',
    primaryText: '#FFFFFF',
    accent: '#2563EB',
    warning: '#D97706',
    danger: '#DC2626',
    border: 'rgba(15, 23, 42, 0.06)',
    dockBg: 'rgba(255, 255, 255, 0.92)',
    dockBorder: 'rgba(15, 23, 42, 0.08)',
  },
  dark: {
    text: '#F8FAFC',
    background: '#090D16',
    backgroundElement: '#121826',
    backgroundMuted: '#1B2336',
    backgroundSelected: 'rgba(16, 185, 129, 0.14)',
    textSecondary: '#94A3B8',
    textTertiary: '#64748B',
    primary: '#10B981',
    primaryText: '#042519',
    accent: '#60A5FA',
    warning: '#FBBF24',
    danger: '#F87171',
    border: 'rgba(248, 250, 252, 0.07)',
    dockBg: 'rgba(18, 24, 38, 0.92)',
    dockBorder: 'rgba(248, 250, 252, 0.09)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Elevation = {
  card: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.045,
      shadowRadius: 16,
    },
    android: { elevation: 2 },
    web: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.045,
      shadowRadius: 16,
    },
    default: {},
  }),
  dock: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.12,
      shadowRadius: 28,
    },
    android: { elevation: 10 },
    web: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.12,
      shadowRadius: 28,
    },
    default: {},
  }),
} as const;

export const BottomTabInset = Platform.select({ ios: 92, android: 96, default: 96 });
export const MaxContentWidth = 820;
