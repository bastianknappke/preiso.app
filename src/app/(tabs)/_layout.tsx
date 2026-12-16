import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Elevation } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';

const TAB_CONFIG: Record<
  string,
  {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    activeIcon: keyof typeof Ionicons.glyphMap;
  }
> = {
  index: {
    label: 'Preise',
    icon: 'search-outline',
    activeIcon: 'search',
  },
  scan: {
    label: 'Scannen',
    icon: 'scan-outline',
    activeIcon: 'scan',
  },
  korb: {
    label: 'Zettel',
    icon: 'checkbox-outline',
    activeIcon: 'checkbox',
  },
  alarme: {
    label: 'Alarme',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
  },
};

type FloatingDockProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function FloatingDockTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: FloatingDockProps) {
  const theme = useTheme();
  const { totalBasketItemsCount } = usePreiso();

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.dockOuter,
        {
          bottom: Math.max(insets.bottom, 12),
        },
      ]}>
      <View
        style={[
          styles.dockPill,
          Elevation.dock,
          {
            backgroundColor: theme.dockBg,
            borderColor: theme.dockBorder,
          },
          Platform.OS === 'web'
            ? ({ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' } as Record<
                string,
                string
              >)
            : null,
        ]}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;
          const cfg = TAB_CONFIG[route.name] ?? {
            label: options.title ?? route.name,
            icon: 'ellipse-outline' as const,
            activeIcon: 'ellipse' as const,
          };
          const isScan = route.name === 'scan';
          const showBadge = route.name === 'korb' && totalBasketItemsCount > 0;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? cfg.label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                styles.dockItem,
                isFocused && !isScan
                  ? { backgroundColor: theme.backgroundSelected }
                  : null,
                isScan
                  ? {
                      backgroundColor: isFocused ? theme.primary : theme.backgroundMuted,
                    }
                  : null,
                { opacity: pressed ? 0.78 : 1 },
              ]}>
              <View style={styles.iconWrap}>
                <Ionicons
                  name={isFocused ? cfg.activeIcon : cfg.icon}
                  size={20}
                  color={
                    isScan
                      ? isFocused
                        ? theme.primaryText
                        : theme.primary
                      : isFocused
                        ? theme.primary
                        : theme.textSecondary
                  }
                />
                {showBadge ? (
                  <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                    <Text style={[styles.badgeText, { color: theme.primaryText }]}>
                      {totalBasketItemsCount > 99 ? '99+' : totalBasketItemsCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.dockLabel,
                  {
                    color: isScan
                      ? isFocused
                        ? theme.primaryText
                        : theme.primary
                      : isFocused
                        ? theme.primary
                        : theme.textSecondary,
                  },
                ]}>
                {cfg.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  const theme = useTheme();

  return (
    <Tabs
      tabBar={(props) => <FloatingDockTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: theme.background,
        },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Preise' }} />
      <Tabs.Screen name="scan" options={{ title: 'Scannen' }} />
      <Tabs.Screen name="korb" options={{ title: 'Einkaufszettel' }} />
      <Tabs.Screen name="alarme" options={{ title: 'Bons & Alarme' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dockOuter: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 50,
  },
  dockPill: {
    width: '100%',
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 28,
    borderWidth: 1,
    padding: 6,
    gap: 4,
  },
  dockItem: {
    flex: 1,
    minWidth: 0,
    height: 50,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -13,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  dockLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
});
