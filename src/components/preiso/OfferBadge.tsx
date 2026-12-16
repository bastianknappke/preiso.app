import { StyleSheet, Text, View } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import type { PriceSource } from '@/types/preiso';

const SOURCE_CONFIG: Record<
  PriceSource,
  { label: string; bgLight: string; textLight: string; bgDark: string; textDark: string }
> = {
  prospekt: {
    label: 'Prospekt',
    bgLight: 'rgba(217, 119, 6, 0.10)',
    textLight: '#B45309',
    bgDark: 'rgba(251, 191, 36, 0.15)',
    textDark: '#FCD34D',
  },
  community_bon: {
    label: 'Kassenbon',
    bgLight: 'rgba(5, 150, 105, 0.10)',
    textLight: '#047857',
    bgDark: 'rgba(16, 185, 129, 0.16)',
    textDark: '#34D399',
  },
  community_scan: {
    label: 'Regal-Scan',
    bgLight: 'rgba(37, 99, 235, 0.10)',
    textLight: '#1D4ED8',
    bgDark: 'rgba(96, 165, 250, 0.16)',
    textDark: '#93C5FD',
  },
  online_feed: {
    label: 'Online',
    bgLight: 'rgba(124, 58, 237, 0.10)',
    textLight: '#6D28D9',
    bgDark: 'rgba(167, 139, 250, 0.16)',
    textDark: '#C4B5FD',
  },
};

export function OfferBadge({ source }: { source: PriceSource }) {
  const isDark = useColorScheme() === 'dark';
  const cfg = SOURCE_CONFIG[source];

  return (
    <View style={[styles.badge, { backgroundColor: isDark ? cfg.bgDark : cfg.bgLight }]}>
      <Text style={[styles.label, { color: isDark ? cfg.textDark : cfg.textLight }]}>
        {cfg.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});
