import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';

export default function TabLayout() {
  const theme = useTheme();
  const { totalBasketItemsCount } = usePreiso();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textSecondary,
        tabBarStyle: {
          backgroundColor: theme.backgroundElement,
          borderTopColor: theme.border,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Preise',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="search-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.text}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scannen',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="scan-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.text}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="korb"
        options={{
          title: 'Einkaufszettel',
          tabBarBadge: totalBasketItemsCount > 0 ? totalBasketItemsCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: theme.primary,
            color: theme.primaryText,
          },
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="checkbox-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.text}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="alarme"
        options={{
          title: 'Bons & Alarme',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="receipt-outline"
              size={size}
              color={typeof color === 'string' ? color : theme.text}
            />
          ),
        }}
      />
    </Tabs>
  );
}
