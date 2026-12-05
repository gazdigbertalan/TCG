import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/tabs';
import type { ComponentProps } from 'react';
import { useAlerts } from '../../lib/api';
import { useColors } from '../../lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
const icon = (active: IconName, inactive: IconName) => ({ color, size, focused }: { color: unknown; size: number; focused: boolean }) =>
  <Ionicons name={focused ? active : inactive} size={size} color={color as string} />;

export default function TabsLayout() {
  const c = useColors();
  const unread = useAlerts().data?.unread ?? 0;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: c.brass,
      tabBarInactiveTintColor: c.chromeMuted,
      tabBarStyle: { backgroundColor: c.chrome, borderTopColor: c.chromeBorder },
      sceneStyle: { backgroundColor: c.bg },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Search', tabBarIcon: icon('search', 'search-outline') }} />
      <Tabs.Screen name="watchlist" options={{ title: 'Watchlist', tabBarIcon: icon('heart', 'heart-outline') }} />
      <Tabs.Screen name="alerts" options={{ title: 'Alerts', tabBarIcon: icon('notifications', 'notifications-outline'), tabBarBadge: unread ? (unread > 99 ? '99+' : unread) : undefined, tabBarBadgeStyle: { backgroundColor: c.brass, color: c.onBrass, fontWeight: '800' } }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}
