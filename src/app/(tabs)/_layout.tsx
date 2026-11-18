import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <>
      <Tabs screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.line },
      }}>
        <Tabs.Screen name="index" options={{
          title: 'Overview', tabBarIcon: ({ color, size }) => <Ionicons name="pie-chart-outline" color={color as string} size={size} />,
        }} />
        <Tabs.Screen name="coach" options={{
          title: 'Coach', tabBarIcon: ({ color, size }) => <Ionicons name="sparkles-outline" color={color as string} size={size} />,
        }} />
        <Tabs.Screen name="activity" options={{
          title: 'Activity', tabBarIcon: ({ color, size }) => <Ionicons name="list-outline" color={color as string} size={size} />,
        }} />
        <Tabs.Screen name="budgets" options={{
          title: 'Budgets', tabBarIcon: ({ color, size }) => <Ionicons name="wallet-outline" color={color as string} size={size} />,
        }} />
      </Tabs>
      {/* Scan-several and Add buttons float above the tab bar on every tab. */}
      <Pressable accessibilityRole="button" accessibilityLabel="Scan several receipts" onPress={() => router.push('/batch')}
        style={({ pressed }) => ({
          position: 'absolute', right: 178 + insets.right, bottom: 66 + insets.bottom,
          backgroundColor: t.surface, borderColor: t.line, borderWidth: 1, borderRadius: 999, width: 50, height: 50,
          alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1,
          shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
        })}>
        <Ionicons name="documents-outline" size={22} color={t.fg} />
      </Pressable>
      {/* Add button */}
      <Pressable accessibilityRole="button" accessibilityLabel="Add expense" onPress={() => router.push('/entry')}
        style={({ pressed }) => ({
          position: 'absolute', right: 18 + insets.right, bottom: 66 + insets.bottom,
          backgroundColor: t.accent, borderRadius: 999, paddingVertical: 14, paddingHorizontal: 20,
          flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.85 : 1,
          shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
        })}>
        <Ionicons name="add" size={22} color={t.accentFg} />
        <Text style={{ color: t.accentFg, fontWeight: '700', fontSize: 15 }}>Add expense</Text>
      </Pressable>
    </>
  );
}
