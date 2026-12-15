import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

interface PreisoLogoProps {
  size?: number;
  showSubtitle?: boolean;
}

export function PreisoLogo({ size = 42, showSubtitle = true }: PreisoLogoProps) {
  const theme = useTheme();

  return (
    <View style={styles.row}>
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
          <Text style={[styles.wordmark, { color: theme.text }]}>Preiso</Text>
          <View style={[styles.pulseDot, { backgroundColor: theme.primary }]} />
        </View>
        {showSubtitle ? (
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Lokal vor Ort & Online inkl. Versand
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  iconFrame: {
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
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 5,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
});
