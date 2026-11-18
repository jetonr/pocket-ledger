import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { daysInMonth, monthOf, todayISO } from './format';
import { supabase } from './supabase';

export type Item = { name: string; qty: number; price: number; total?: number };

export type Expense = {
  id: string;
  type: 'expense' | 'income';
  amount: number;
  category: string;
  note: string;
  spent_on: string;
  merchant: string | null;
  vat: number | null;
  items: Item[] | null;
  source: 'manual' | 'receipt';
  receipt_path: string | null;
  created_at: string;
};

export type ExpenseInput = Omit<Expense, 'id' | 'created_at'> & { id?: string };

export type Settings = { currency: string; monthly_income: number; budgets: Record<string, number>; coach_language?: 'en' | 'sq' };

const EMPTY_SETTINGS: Settings = { currency: 'EUR', monthly_income: 0, budgets: {}, coach_language: 'en' };

type DataState = {
  month: string;
  setMonth: (m: string) => void;
  expenses: Expense[];
  settings: Settings;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  saveExpense: (e: ExpenseInput) => Promise<Expense>;
  deleteExpense: (e: Expense) => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
};

const DataContext = createContext<DataState | null>(null);

const toNum = (v: unknown) => (v == null ? 0 : Number(v));
const normalize = (row: Record<string, unknown>): Expense => ({
  ...(row as unknown as Expense),
  amount: toNum(row.amount),
  vat: row.vat == null ? null : toNum(row.vat),
});

export function DataProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [month, setMonth] = useState(monthOf(todayISO()));
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settings, setSettings] = useState<Settings>(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    const from = `${month}-01`;
    const to = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
    const [exp, set] = await Promise.all([
      supabase.from('expenses').select('*').gte('spent_on', from).lte('spent_on', to)
        .order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settings').select('*').maybeSingle(),
    ]);
    if (exp.error || set.error) setError('Could not load your data. Check your connection and pull to refresh.');
    if (exp.data) setExpenses(exp.data.map(normalize));
    if (set.data) {
      setSettings({
        currency: set.data.currency,
        monthly_income: toNum(set.data.monthly_income),
        budgets: set.data.budgets ?? {},
        coach_language: set.data.coach_language === 'sq' ? 'sq' : 'en',
      });
    }
    setLoading(false);
  }, [session, month]);

  useEffect(() => {
    if (session) refresh();
    else {
      setExpenses([]);
      setSettings(EMPTY_SETTINGS);
    }
  }, [session, refresh]);

  const saveExpense = useCallback(async (input: ExpenseInput) => {
    const { id, ...fields } = input;
    const query = id
      ? supabase.from('expenses').update(fields).eq('id', id).select().single()
      : supabase.from('expenses').insert(fields).select().single();
    const { data, error: err } = await query;
    if (err || !data) throw new Error('Could not save. Check your connection and try again.');
    const saved = normalize(data);
    setExpenses((list) => {
      const rest = list.filter((e) => e.id !== saved.id);
      return monthOf(saved.spent_on) === month
        ? [saved, ...rest].sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at))
        : rest;
    });
    return saved;
  }, [month]);

  const deleteExpense = useCallback(async (e: Expense) => {
    const { error: err } = await supabase.from('expenses').delete().eq('id', e.id);
    if (err) throw new Error('Could not delete. Try again.');
    if (e.receipt_path) await supabase.storage.from('receipts').remove([e.receipt_path]);
    setExpenses((list) => list.filter((x) => x.id !== e.id));
  }, []);

  const saveSettings = useCallback(async (s: Settings) => {
    const { error: err } = await supabase.from('settings')
      .upsert({ ...s, user_id: session?.user.id, updated_at: new Date().toISOString() });
    if (err) throw new Error('Could not save your budgets. Try again.');
    setSettings(s);
  }, [session]);

  const value = useMemo(() => ({
    month, setMonth, expenses, settings, loading, error, refresh, saveExpense, deleteExpense, saveSettings,
  }), [month, expenses, settings, loading, error, refresh, saveExpense, deleteExpense, saveSettings]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}

/** Month summary used by the dashboard. */
export function useMonthSummary() {
  const { expenses, settings, month } = useData();
  return useMemo(() => {
    const spentList = expenses.filter((e) => e.type === 'expense');
    const spent = spentList.reduce((a, e) => a + e.amount, 0);
    const loggedIncome = expenses.filter((e) => e.type === 'income').reduce((a, e) => a + e.amount, 0);
    const income = loggedIncome || settings.monthly_income;
    const budgetTotal = Object.values(settings.budgets).reduce((a, v) => a + (Number(v) || 0), 0);
    const byCategory: Record<string, number> = {};
    spentList.forEach((e) => { byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount; });
    const days = daysInMonth(month);
    const today = todayISO();
    const current = monthOf(today);
    const state = month === current ? 'current' : month < current ? 'past' : 'future';
    const dayNow = state === 'current' ? Number(today.slice(8)) : state === 'past' ? days : 0;
    const daily = new Array(days + 1).fill(0) as number[];
    spentList.forEach((e) => { const d = Number(e.spent_on.slice(8)); if (d >= 1 && d <= days) daily[d] += e.amount; });
    return { spent, income, budgetTotal, byCategory, days, dayNow, state, daily };
  }, [expenses, settings, month]);
}
