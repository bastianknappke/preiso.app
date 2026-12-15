import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import type { PriceSource } from '@/types/preiso';

const SOURCE_CONFIG: Record<PriceSource, { label: string; bgLight: string; textLight: string; bgDark: string; textDark: string }> = {
  prospekt: {
    label: 'Prospekt',
    bgLight: '#FEF3C7',
    textLight: '#92400E',
    bgDark: '#451A03',
    textDark: '#FCD34D',
  },
  community_bon: {
    label: 'Kassenbon',
    bgLight: '#DCFCE7',
    textLight: '#166534',
    bgDark: '#052E16',
    textDark: '#4ADE80',
  },
  community_scan: {
    label: 'Regal-Scan',
    bgLight: '#E0F2FE',
    textLight: '#075985',
    bgDark: '#082F49',
    textDark: '#38BDF8',
  },
  online_feed: {
    label: 'Online',
    bgLight: '#EDE9FE',
    textLight: '#5B21B6',
    bgDark: '#2E1065',
    textDark: '#C4B5FD',
  },
};

export function OfferBadge({ source }: { source: PriceSource }) {
  const theme = useTheme();
  const isDark = theme.background === '#0B1220';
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
  },
});
