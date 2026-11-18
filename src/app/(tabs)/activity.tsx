import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { Card, CategoryDot, Notice, Screen } from '@/components/ui';
import { categoryOf } from '@/lib/categories';
import { useData, type Expense } from '@/lib/data';
import { dayLabel, money } from '@/lib/format';
import { useTheme } from '@/lib/theme';

export default function Activity() {
  const t = useTheme();
  const { category } = useLocalSearchParams<{ category?: string }>();
  const { expenses, settings, loading, error, refresh } = useData();
  const cur = settings.currency;
  const list = category ? expenses.filter((e) => e.category === category) : expenses;

  const groups: { day: string; total: number; rows: Expense[] }[] = [];
  list.forEach((e) => {
    let g = groups[groups.length - 1];
    if (!g || g.day !== e.spent_on) { g = { day: e.spent_on, total: 0, rows: [] }; groups.push(g); }
    g.rows.push(e);
    if (e.type === 'expense') g.total += e.amount;
  });

  return (
    <Screen refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={t.accent} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <Text style={{ color: t.fg, fontSize: 24, fontWeight: '800' }}>Activity</Text>
        <MonthSwitcher />
      </View>
      {error && <Notice>{error}</Notice>}
      {category && (
        <Pressable onPress={() => router.setParams({ category: undefined })}
          style={{ flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, backgroundColor: t.accentSoft, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
          <Text style={{ color: t.fg, fontWeight: '600' }}>{categoryOf(category).name}</Text>
          <Ionicons name="close" size={16} color={t.fg} />
        </Pressable>
      )}
      <Card style={{ gap: 0 }}>
        {groups.length === 0 && (
          <Text style={{ color: t.muted, textAlign: 'center', paddingVertical: 20 }}>
            {loading ? 'Loading…' : 'No entries for this month yet. Tap “Add expense” to log one.'}
          </Text>
        )}
        {groups.map((g, gi) => (
          <View key={g.day} style={{ borderTopWidth: gi ? 1 : 0, borderTopColor: t.line, paddingTop: gi ? 10 : 0, marginTop: gi ? 6 : 0 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={{ color: t.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>{dayLabel(g.day).toUpperCase()}</Text>
              {g.total > 0 && <Text style={{ color: t.muted, fontSize: 12, fontWeight: '700' }}>{money(g.total, cur)}</Text>}
            </View>
            {g.rows.map((e) => (
              <Pressable key={e.id} onPress={() => router.push({ pathname: '/entry', params: { id: e.id } })}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
                <CategoryDot id={e.category} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: t.fg, fontWeight: '600' }} numberOfLines={1}>{e.note || e.merchant || categoryOf(e.category).name}</Text>
                  <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>
                    {categoryOf(e.category).name}{e.source === 'receipt' ? ' · from receipt' : ''}
                  </Text>
                </View>
                <Text style={{ color: e.type === 'income' ? t.good : t.fg, fontWeight: '700' }}>
                  {e.type === 'income' ? '+' : '−'}{money(e.amount, cur, 2)}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
      </Card>
    </Screen>
  );
}
