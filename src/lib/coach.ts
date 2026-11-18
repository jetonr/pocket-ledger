import { FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { todayISO } from './format';
import { supabase } from './supabase';

export type CoachPoint = { title: string; detail: string; monthly_saving?: number };
export type SuggestedChallenge = {
  title: string; detail: string; kind: 'category_cap' | 'item_avoid';
  category: string | null; keyword: string | null; cap: number; days: number;
};
export type CoachReport = {
  headline: string; summary: string; wins: CoachPoint[]; watch: CoachPoint[]; tips: CoachPoint[];
  challenge: SuggestedChallenge | null; model?: string;
};
export type CoachFacts = {
  today: string;
  month: { spent: number; last_month_same_point: number; budget_total: number; projected_month_total: number; days_left: number };
  categories: { category: string; name: string; spent: number; budget: number; change_vs_last_month_pct: number | null }[];
};
export type CoachResponse = { report: CoachReport; facts: CoachFacts; created_at: string; cached: boolean };

export type Challenge = {
  id: string; title: string; detail: string; kind: 'category_cap' | 'item_avoid';
  category: string | null; keyword: string | null; cap: number;
  starts_on: string; ends_on: string; status: 'active' | 'won' | 'lost' | 'dropped';
};
export type ChallengeProgress = Challenge & { used: number; daysLeft: number; breached: boolean };

async function functionError(error: unknown, fallback: string) {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body?.error) return body.error as string;
    } catch { /* keep fallback */ }
  }
  return fallback;
}

export async function fetchCoach(language: 'en' | 'sq', refresh = false): Promise<CoachResponse> {
  const { data, error } = await supabase.functions.invoke('coach', { body: { language, today: todayISO(), refresh } });
  if (error) throw new Error(await functionError(error, 'The coach could not be reached. Try again.'));
  return data as CoachResponse;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 86400000);

/** Accepted challenges with live progress from the user's entries. Finished ones are marked won or lost. */
export function useChallenges() {
  const [list, setList] = useState<ChallengeProgress[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: rows } = await supabase.from('challenges').select('*')
      .order('created_at', { ascending: false }).limit(20);
    const challenges = (rows ?? []).map((c) => ({ ...c, cap: Number(c.cap) })) as Challenge[];
    const active = challenges.filter((c) => c.status === 'active');
    const from = active.reduce((m, c) => (c.starts_on < m ? c.starts_on : m), todayISO());
    const { data: exps } = active.length
      ? await supabase.from('expenses').select('amount, category, spent_on, items, type').gte('spent_on', from)
      : { data: [] as any[] };
    const today = todayISO();

    const withProgress: ChallengeProgress[] = [];
    for (const c of challenges) {
      const win = (exps ?? []).filter((e: any) => e.type === 'expense' && e.spent_on >= c.starts_on && e.spent_on <= c.ends_on);
      const used = c.kind === 'category_cap'
        ? Math.round(win.filter((e: any) => e.category === c.category).reduce((a: number, e: any) => a + Number(e.amount), 0) * 100) / 100
        : win.reduce((a: number, e: any) => a + (e.items ?? [])
          .filter((i: any) => String(i.name).toLowerCase().includes(String(c.keyword).toLowerCase())).length, 0);
      const breached = c.kind === 'category_cap' ? used > c.cap : used > 0;
      let status = c.status;
      if (status === 'active' && today > c.ends_on) {
        status = breached ? 'lost' : 'won';
        await supabase.from('challenges').update({ status }).eq('id', c.id);
      }
      withProgress.push({ ...c, status, used, breached, daysLeft: Math.max(0, daysBetween(today, c.ends_on) + 1) });
    }
    setList(withProgress);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const accept = useCallback(async (s: SuggestedChallenge) => {
    const start = todayISO();
    const { error } = await supabase.from('challenges').insert({
      title: s.title, detail: s.detail, kind: s.kind, category: s.category, keyword: s.keyword, cap: s.cap,
      starts_on: start, ends_on: addDays(start, s.days - 1),
    });
    if (error) throw new Error('Could not start the challenge. Try again.');
    await load();
  }, [load]);

  const drop = useCallback(async (id: string) => {
    await supabase.from('challenges').update({ status: 'dropped' }).eq('id', id);
    await load();
  }, [load]);

  return { list, loading, reload: load, accept, drop };
}

// The last report fetched in this session, so other screens can show its headline without asking again.
let lastReport: CoachResponse | null = null;
const reportListeners = new Set<(r: CoachResponse | null) => void>();
export const rememberReport = (r: CoachResponse) => { lastReport = r; reportListeners.forEach((l) => l(r)); };
export function useLastReport() {
  const [r, setR] = useState<CoachResponse | null>(lastReport);
  useEffect(() => { reportListeners.add(setR); return () => { reportListeners.delete(setR); }; }, []);
  return r;
}
