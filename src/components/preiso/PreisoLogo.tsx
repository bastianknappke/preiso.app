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
  size = 42,
  showSubtitle = true,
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
            borderRadius: size * 0.28,
            borderColor: 'rgba(16, 185, 129, 0.35)',
          },
        ]}>
        <Image
          source={require('@/assets/images/preiso-mark.png')}
          style={{ width: '100%', height: '100%', borderRadius: size * 0.26 }}
          contentFit="cover"
        />
      </View>
      <View style={styles.textWrap}>
        <View style={styles.wordmarkRow}>
          <Text style={[styles.wordmark, compact ? styles.wordmarkCompact : null, { color: theme.text }]}>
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
            style={[styles.subtitle, compact ? styles.subtitleCompact : null, { color: theme.textSecondary }]}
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
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  rowCompact: {
    gap: 8,
  },
  iconFrame: {
    flexShrink: 0,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
    shadowColor: '#0E9F6E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  wordmark: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.7,
  },
  wordmarkCompact: {
    fontSize: 21,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 5,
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
    fontSize: 12,
    fontWeight: '500',
  },
  subtitleCompact: {
    fontSize: 11,
  },
});
