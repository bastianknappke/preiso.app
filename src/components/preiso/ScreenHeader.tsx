import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface ScreenHeaderProps {
  title: string;
}

/**
 * Quiet SafeArea top navigation bar for stack detail screens across iOS, Android, and Web.
 */
export function ScreenHeader({ title }: ScreenHeaderProps) {
  const theme = useTheme();
  const router = useRouter();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[
        styles.safe,
        { backgroundColor: theme.background, borderBottomColor: theme.border },
      ]}>
      <View style={styles.bar}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Zurück"
          hitSlop={8}
          style={({ pressed }) => [
            styles.backBtn,
            { backgroundColor: theme.backgroundMuted, opacity: pressed ? 0.7 : 1 },
          ]}>
          <Ionicons name="chevron-back" size={18} color={theme.text} />
          <Text style={[styles.backText, { color: theme.text }]}>Zurück</Text>
        </Pressable>

        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>

        <Pressable
          onPress={() => router.replace('/')}
          accessibilityRole="button"
          accessibilityLabel="Zur Startseite"
          hitSlop={8}
          style={({ pressed }) => [
            styles.homeBtn,
            { backgroundColor: theme.backgroundMuted, opacity: pressed ? 0.7 : 1 },
          ]}>
          <Ionicons name="home-outline" size={18} color={theme.primary} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: MaxContentWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: 999,
    flexShrink: 0,
  },
  backText: {
    fontSize: 13,
    fontWeight: '700',
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  homeBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
