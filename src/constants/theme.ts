import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#111827',
    background: '#F8FAFC',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E6F7F1',
    textSecondary: '#64748B',
    primary: '#0E9F6E',
    primaryText: '#FFFFFF',
    accent: '#2563EB',
    warning: '#D97706',
    danger: '#DC2626',
    border: '#E2E8F0',
  },
  dark: {
    text: '#F8FAFC',
    background: '#0B1220',
    backgroundElement: '#141E30',
    backgroundSelected: '#12362B',
    textSecondary: '#94A3B8',
    primary: '#10B981',
    primaryText: '#052E1E',
    accent: '#60A5FA',
    warning: '#FBBF24',
    danger: '#F87171',
    border: '#23314A',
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

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 860;
