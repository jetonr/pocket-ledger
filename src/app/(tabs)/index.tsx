import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { Donut, PaceChart } from '@/components/charts';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { Bar, Button, Card, CategoryDot, H2, Notice, Screen } from '@/components/ui';
import { EXPENSE_CATEGORIES } from '@/lib/categories';
import { useLastReport } from '@/lib/coach';
import { useData, useMonthSummary } from '@/lib/data';
import { monthLabel, money } from '@/lib/format';
import { useTheme } from '@/lib/theme';

export default function Overview() {
  const t = useTheme();
  const { month, settings, loading, error, refresh, expenses } = useData();
  const s = useMonthSummary();
  const coach = useLastReport();
  const cur = settings.currency;

  const left = s.budgetTotal - s.spent;
  const pct = s.budgetTotal ? Math.min(100, (s.spent / s.budgetTotal) * 100) : 0;
  const daysLeft = s.state === 'current' ? s.days - s.dayNow + 1 : s.state === 'future' ? s.days : 0;
  let label = 'Left to spend', big = money(left, cur), sub = '';
  if (!s.budgetTotal) {
    label = 'Spent this month'; big = money(s.spent, cur); sub = 'Set budgets to see what is left to spend.';
  } else if (left >= 0) {
    sub = s.state === 'past'
      ? `You stayed ${money(left, cur)} under budget.`
      : `About ${money(left / Math.max(1, daysLeft), cur, 0)} a day for the next ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`;
  } else {
    label = 'Over budget'; big = money(-left, cur); sub = 'Spending is above this month’s plan.';
  }
  const net = s.income - s.spent;

  const rows = EXPENSE_CATEGORIES
    .map((c) => ({ c, spent: s.byCategory[c.id] ?? 0, budget: Number(settings.budgets[c.id]) || 0 }))
    .filter((r) => r.budget || r.spent)
    .sort((a, b) => (b.budget ? b.spent / b.budget : 9) - (a.budget ? a.spent / a.budget : 9));

  let paceNote = '';
  if (s.budgetTotal && s.dayNow > 0) {
    let cum = 0;
    for (let d = 1; d <= s.dayNow; d++) cum += s.daily[d];
    const diff = cum - (s.budgetTotal * s.dayNow) / s.days;
    paceNote = s.state === 'past' ? `Month closed at ${money(cum, cur)} of ${money(s.budgetTotal, cur)}.`
      : Math.abs(diff) < 1 ? 'Right on pace.'
      : diff > 0 ? `${money(diff, cur)} ahead of pace. Slow down a little.` : `${money(-diff, cur)} under pace.`;
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={t.accent} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <Text style={{ color: t.fg, fontSize: 24, fontWeight: '800' }}>Pocket Ledger</Text>
        <MonthSwitcher />
      </View>
      {error && <Notice>{error}</Notice>}

      <View style={{ backgroundColor: t.accent, borderRadius: 16, padding: 18, gap: 4 }}>
        <Text style={{ color: t.accentFg, opacity: 0.8, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 }}>
          {label.toUpperCase()} · {monthLabel(month).toUpperCase()}
        </Text>
        <Text style={{ color: t.accentFg, fontSize: 40, fontWeight: '800' }}>{big}</Text>
        {!!sub && <Text style={{ color: t.accentFg, opacity: 0.9 }}>{sub}</Text>}
        <View style={{ height: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 12, overflow: 'hidden' }}>
          <View style={{ height: '100%', width: `${pct}%`, backgroundColor: left < 0 ? t.warn : t.accentFg, borderRadius: 10 }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
          <Text style={{ color: t.accentFg, opacity: 0.9, fontSize: 13 }}>{money(s.spent, cur)} spent</Text>
          <Text style={{ color: t.accentFg, opacity: 0.9, fontSize: 13 }}>
            {s.budgetTotal ? `${money(s.budgetTotal, cur)} budgeted` : 'No budget set'}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[
          ['Income', money(s.income, cur), t.fg],
          ['Net', `${net >= 0 ? '+' : '−'}${money(Math.abs(net), cur)}`, net >= 0 ? t.good : t.bad],
          ['Savings rate', s.income ? `${Math.round((net / s.income) * 100)}%` : '—', t.fg],
        ].map(([k, v, c]) => (
          <Card key={k} style={{ flex: 1, padding: 12, gap: 2 }}>
            <Text style={{ color: t.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.6 }}>{k.toUpperCase()}</Text>
            <Text style={{ color: c, fontSize: 17, fontWeight: '700' }} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
          </Card>
        ))}
      </View>

      <Pressable onPress={() => router.push('/coach')} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={20} color={t.accent} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>YOUR COACH</Text>
            <Text style={{ color: t.fg, fontWeight: '600' }} numberOfLines={2}>
              {coach?.report.headline ?? 'Tips from your own receipts: where money leaks and how to save it.'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Card>
      </Pressable>

      {!loading && expenses.length === 0 && (
        <Card>
          <H2>No entries this month</H2>
          <Text style={{ color: t.muted }}>Add your first expense by hand, or snap a receipt and let it fill in.</Text>
          <Button title="Add expense" onPress={() => router.push('/entry')} />
        </Card>
      )}

      <Card>
        <H2 right={s.budgetTotal ? 'Solid: spent · Dashed: budget pace' : undefined}>Spending pace</H2>
        <PaceChart daily={s.daily} days={s.days} dayNow={s.dayNow} budget={s.budgetTotal} currency={cur} />
        {!!paceNote && <Text style={{ color: t.muted, fontSize: 13 }}>{paceNote}</Text>}
      </Card>

      {s.spent > 0 && (
        <Card>
          <H2>Where it went</H2>
          <Donut byCategory={s.byCategory} currency={cur} />
        </Card>
      )}

      <Card>
        <H2 right="Tap to see entries">Budgets</H2>
        {rows.length === 0 && (
          <Text style={{ color: t.muted }}>No budgets yet. Set them in the Budgets tab.</Text>
        )}
        {rows.map(({ c, spent, budget }) => {
          const p = budget ? spent / budget : spent ? 1.01 : 0;
          const color = p > 1 ? t.bad : p > 0.85 ? t.warn : t.dark ? c.dark : c.light;
          const rem = budget - spent;
          return (
            <Pressable key={c.id} onPress={() => router.push({ pathname: '/activity', params: { category: c.id } })}
              style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 6, opacity: pressed ? 0.7 : 1 })}>
              <CategoryDot id={c.id} />
              <View style={{ flex: 1, gap: 5 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ color: t.fg, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{c.name}</Text>
                  <Text style={{ color: rem < 0 ? t.bad : t.fg, fontWeight: '600', fontSize: 13 }}>
                    {!budget ? 'No budget' : rem < 0 ? `${money(-rem, cur)} over` : `${money(rem, cur)} left`}
                  </Text>
                </View>
                <Bar pct={p * 100} color={color} />
                <Text style={{ color: t.muted, fontSize: 12 }}>{money(spent, cur)} of {money(budget, cur)}</Text>
              </View>
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}
