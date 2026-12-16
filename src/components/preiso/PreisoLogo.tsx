import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

interface PreisoLogoProps {
  size?: number;
  showSubtitle?: boolean;
  compact?: boolean;
  isPro?: boolean;
}

export function PreisoLogo({
  size = 36,
  showSubtitle = false,
  compact = false,
  isPro = false,
}: PreisoLogoProps) {
  const theme = useTheme();

  return (
    <View style={[styles.row, compact ? styles.rowCompact : null]}>
      <View
        style={[
          styles.iconFrame,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            borderColor: 'rgba(16, 185, 129, 0.25)',
          },
        ]}>
        <Image
          source={require('@/assets/images/preiso-mark.png')}
          style={{ width: '100%', height: '100%', borderRadius: Math.round(size * 0.28) }}
          contentFit="cover"
        />
      </View>
      <View style={styles.textWrap}>
        <View style={styles.wordmarkRow}>
          <Text
            style={[
              styles.wordmark,
              compact ? styles.wordmarkCompact : null,
              { color: theme.text },
            ]}>
            Preiso
          </Text>
          {isPro ? (
            <View style={[styles.proPill, { backgroundColor: theme.primary }]}>
              <Text style={[styles.proPillText, { color: theme.primaryText }]}>PRO</Text>
            </View>
          ) : (
            <View style={[styles.pulseDot, { backgroundColor: theme.primary }]} />
          )}
        </View>
        {showSubtitle ? (
          <Text
            style={[
              styles.subtitle,
              compact ? styles.subtitleCompact : null,
              { color: theme.textSecondary },
            ]}
            numberOfLines={1}
            ellipsizeMode="tail">
            {compact ? 'Lokal & Online' : 'Lokal vor Ort & Online inkl. Versand'}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowCompact: {
    gap: 8,
  },
  iconFrame: {
    flexShrink: 0,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
  },
  textWrap: {
    minWidth: 0,
    gap: 1,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  wordmark: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  wordmarkCompact: {
    fontSize: 20,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 4,
  },
  proPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    marginTop: 1,
  },
  proPillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '500',
  },
  subtitleCompact: {
    fontSize: 10,
  },
});
