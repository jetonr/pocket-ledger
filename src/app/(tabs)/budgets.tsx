import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, CategoryDot, Field, H2, Label, Screen } from '@/components/ui';
import { DEFAULT_BUDGETS, DEFAULT_INCOME, EXPENSE_CATEGORIES } from '@/lib/categories';
import { useAuth } from '@/lib/auth';
import { useData } from '@/lib/data';
import { money, parseAmount } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'ALL'];

export default function Budgets() {
  const t = useTheme();
  const { session } = useAuth();
  const { settings, saveSettings } = useData();
  const [income, setIncome] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

  useEffect(() => {
    setIncome(settings.monthly_income ? String(settings.monthly_income) : '');
    setCurrency(settings.currency);
    setValues(Object.fromEntries(Object.entries(settings.budgets).map(([k, v]) => [k, String(v)])));
  }, [settings]);

  const total = EXPENSE_CATEGORIES.reduce((a, c) => a + (parseAmount(values[c.id] ?? '') || 0), 0);

  async function save() {
    setMsg(null);
    const budgets: Record<string, number> = {};
    EXPENSE_CATEGORIES.forEach((c) => { const v = parseAmount(values[c.id] ?? ''); if (v > 0) budgets[c.id] = v; });
    setBusy(true);
    try {
      await saveSettings({ ...settings, currency, monthly_income: parseAmount(income) || 0, budgets });
      setMsg({ text: 'Budgets saved.', bad: false });
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  }

  function fillStarter() {
    setIncome(String(DEFAULT_INCOME));
    setValues(Object.fromEntries(Object.entries(DEFAULT_BUDGETS).map(([k, v]) => [k, String(v)])));
    setMsg({ text: 'Starter budget filled in from the Household Budget sheet. Tap Save to keep it.', bad: false });
  }

  return (
    <Screen>
      <Text style={{ color: t.fg, fontSize: 24, fontWeight: '800' }}>Budgets</Text>
      <Card>
        <H2>Income and currency</H2>
        <Field label="Monthly income" value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
        <Label>Currency</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CURRENCIES.map((c) => (
            <Pressable key={c} onPress={() => setCurrency(c)} style={{
              paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
              borderColor: currency === c ? t.accent : t.line, backgroundColor: currency === c ? t.accentSoft : t.surface,
            }}>
              <Text style={{ color: t.fg, fontWeight: '600' }}>{c}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <H2 right={`Total ${money(total, currency)}`}>Monthly budget per category</H2>
        {EXPENSE_CATEGORIES.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <CategoryDot id={c.id} size={28} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: t.fg, fontWeight: '600' }} numberOfLines={1}>{c.name}</Text>
              <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>{c.hint}</Text>
            </View>
            <View style={{ width: 110 }}>
              <Field label="" value={values[c.id] ?? ''} keyboardType="decimal-pad" placeholder="0"
                accessibilityLabel={`${c.name} budget`} style={{ textAlign: 'right' }}
                onChangeText={(v) => setValues((s) => ({ ...s, [c.id]: v }))} />
            </View>
          </View>
        ))}
        {msg && <Text style={{ color: msg.bad ? t.bad : t.good }}>{msg.text}</Text>}
        <Button title="Save budgets" onPress={save} loading={busy} />
        {!Object.keys(settings.budgets).length && (
          <Button kind="plain" title="Use starter budget from my sheet" onPress={fillStarter} />
        )}
      </Card>

      <Card>
        <H2>Account</H2>
        <Text style={{ color: t.muted }}>Signed in as {session?.user.email}</Text>
        <Button kind="plain" title="Sign out" onPress={() => supabase.auth.signOut()} />
      </Card>
    </Screen>
  );
}
