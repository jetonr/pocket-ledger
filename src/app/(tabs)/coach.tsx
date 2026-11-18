import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';
import { Bar, Button, Card, CategoryDot, Notice, Screen } from '@/components/ui';
import { categoryOf } from '@/lib/categories';
import { fetchCoach, rememberReport, useChallenges, type CoachPoint, type CoachResponse } from '@/lib/coach';
import { useData } from '@/lib/data';
import { money } from '@/lib/format';
import { useTheme } from '@/lib/theme';

const L = {
  en: {
    title: 'Coach', reading: 'Your coach is reading your month…', wins: 'Going well', watch: 'Keep an eye on',
    tips: 'Try this', saves: 'saves about', perMonth: 'a month', challenge: 'Challenge for this week',
    accept: 'Accept challenge', yourChallenges: 'Your challenges', daysLeft: 'days left', dayLeft: 'day left',
    won: 'Won', lost: 'Missed', drop: 'Drop', updated: 'Updated', refresh: 'Refresh', vsLast: 'vs last month at this point',
    spentOf: 'spent of', boughtOf: 'bought', notYet: 'not bought yet. Keep going!', items: 'times',
    empty: 'Add a few expenses or scan receipts, and your coach will have more to work with.',
  },
  sq: {
    title: 'Trajneri', reading: 'Trajneri po e lexon muajin tënd…', wins: 'Po shkon mirë', watch: 'Kujdes me',
    tips: 'Provo këtë', saves: 'kursen rreth', perMonth: 'në muaj', challenge: 'Sfida e kësaj jave',
    accept: 'Prano sfidën', yourChallenges: 'Sfidat e tua', daysLeft: 'ditë mbetur', dayLeft: 'ditë mbetur',
    won: 'Fitove', lost: 'Nuk ia dole', drop: 'Hiqe', updated: 'Përditësuar', refresh: 'Rifresko', vsLast: 'krahasuar me muajin e kaluar deri sot',
    spentOf: 'shpenzuar nga', boughtOf: 'blerë', notYet: 'ende nuk e ke blerë. Vazhdo kështu!', items: 'herë',
    empty: 'Shto disa shpenzime ose skano kupona, dhe trajneri do të ketë më shumë për të analizuar.',
  },
};

export default function Coach() {
  const t = useTheme();
  const { settings, saveSettings, expenses } = useData();
  const [lang, setLang] = useState<'en' | 'sq'>(settings.coach_language ?? 'en');
  const [data, setData] = useState<CoachResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);
  const ch = useChallenges();
  const s = L[lang];
  const cur = settings.currency;

  useEffect(() => { setLang(settings.coach_language ?? 'en'); }, [settings.coach_language]);

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    setError('');
    try {
      const r = await fetchCoach(lang, refresh);
      setData(r);
      rememberReport(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => { load(); }, [load]);

  function switchLang(l: 'en' | 'sq') {
    if (l === lang) return;
    setLang(l);
    saveSettings({ ...settings, coach_language: l }).catch(() => {});
  }

  async function accept() {
    if (!data?.report.challenge) return;
    setAccepting(true);
    try {
      await ch.accept(data.report.challenge);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAccepting(false);
    }
  }

  const r = data?.report;
  const alreadyAccepted = !!r?.challenge && ch.list.some((c) => c.status === 'active' && c.title === r.challenge!.title);
  const movers = (data?.facts.categories ?? [])
    .filter((c) => c.change_vs_last_month_pct != null && c.spent > 0)
    .sort((a, b) => Math.abs(b.change_vs_last_month_pct!) - Math.abs(a.change_vs_last_month_pct!))
    .slice(0, 4);

  const section = (title: string, points: CoachPoint[], icon: 'checkmark-circle' | 'alert-circle' | 'bulb', color: string) =>
    points.length > 0 && (
      <Card>
        <Text style={{ color: t.fg, fontSize: 17, fontWeight: '700' }}>{title}</Text>
        {points.map((p, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
            <Ionicons name={icon} size={20} color={color} style={{ marginTop: 1 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: t.fg, fontWeight: '600' }}>{p.title}</Text>
              <Text style={{ color: t.muted, lineHeight: 20 }}>{p.detail}</Text>
              {!!p.monthly_saving && (
                <Text style={{ color: t.good, fontWeight: '600', fontSize: 13 }}>
                  {s.saves} {money(p.monthly_saving, cur, 0)} {s.perMonth}
                </Text>
              )}
            </View>
          </View>
        ))}
      </Card>
    );

  return (
    <Screen refreshControl={<RefreshControl refreshing={false} onRefresh={() => { load(true); ch.reload(); }} tintColor={t.accent} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: t.fg, fontSize: 24, fontWeight: '800' }}>{s.title}</Text>
        <View style={{ flexDirection: 'row', backgroundColor: t.surface2, borderRadius: 999, padding: 3 }}>
          {(['sq', 'en'] as const).map((l) => (
            <Pressable key={l} onPress={() => switchLang(l)} accessibilityLabel={l === 'sq' ? 'Shqip' : 'English'}
              style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: lang === l ? t.surface : 'transparent' }}>
              <Text style={{ color: lang === l ? t.fg : t.muted, fontWeight: '700' }}>{l === 'sq' ? 'SQ' : 'EN'}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {!!error && <Notice>{error}</Notice>}

      {loading && !r && (
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <ActivityIndicator color={t.accent} />
          <Text style={{ color: t.muted }}>{s.reading}</Text>
        </Card>
      )}

      {r && (
        <>
          <View style={{ backgroundColor: t.accent, borderRadius: 16, padding: 18, gap: 8 }}>
            <Text style={{ color: t.accentFg, fontSize: 22, fontWeight: '800', lineHeight: 28 }}>{r.headline}</Text>
            <Text style={{ color: t.accentFg, opacity: 0.92, lineHeight: 21 }}>{r.summary}</Text>
          </View>

          {movers.length > 0 && (
            <Card style={{ gap: 8 }}>
              <Text style={{ color: t.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>{s.vsLast.toUpperCase()}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {movers.map((c) => {
                  const up = c.change_vs_last_month_pct! > 0;
                  return (
                    <View key={c.category} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.surface2, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 }}>
                      <CategoryDot id={c.category} size={18} />
                      <Text style={{ color: t.fg, fontSize: 13 }}>{categoryOf(c.category).name}</Text>
                      <Text style={{ color: up ? t.bad : t.good, fontWeight: '700', fontSize: 13 }}>
                        {up ? '▲' : '▼'} {Math.abs(c.change_vs_last_month_pct!)}%
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Card>
          )}

          {section(s.wins, r.wins, 'checkmark-circle', t.good)}
          {section(s.watch, r.watch, 'alert-circle', t.warn)}
          {section(s.tips, r.tips, 'bulb', t.accent)}

          {r.challenge && !alreadyAccepted && (
            <Card style={{ borderColor: t.accent, borderStyle: 'dashed', backgroundColor: t.accentSoft }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="trophy-outline" size={20} color={t.accent} />
                <Text style={{ color: t.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>{s.challenge.toUpperCase()}</Text>
              </View>
              <Text style={{ color: t.fg, fontSize: 17, fontWeight: '700' }}>{r.challenge.title}</Text>
              <Text style={{ color: t.muted, lineHeight: 20 }}>{r.challenge.detail}</Text>
              <Button title={s.accept} onPress={accept} loading={accepting} />
            </Card>
          )}
        </>
      )}

      {ch.list.length > 0 && (
        <Card>
          <Text style={{ color: t.fg, fontSize: 17, fontWeight: '700' }}>{s.yourChallenges}</Text>
          {ch.list.filter((c) => c.status !== 'dropped').slice(0, 6).map((c) => {
            const pct = c.kind === 'category_cap' ? (c.cap ? (c.used / c.cap) * 100 : 0) : c.used ? 100 : 0;
            const color = c.breached ? t.bad : pct > 80 ? t.warn : t.good;
            return (
              <View key={c.id} style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: t.line }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ color: t.fg, fontWeight: '600', flex: 1 }}>{c.title}</Text>
                  {c.status === 'active' ? (
                    <Text style={{ color: t.muted, fontSize: 13 }}>{c.daysLeft} {c.daysLeft === 1 ? s.dayLeft : s.daysLeft}</Text>
                  ) : (
                    <Text style={{ color: c.status === 'won' ? t.good : t.bad, fontWeight: '700', fontSize: 13 }}>
                      {c.status === 'won' ? `🏆 ${s.won}` : s.lost}
                    </Text>
                  )}
                </View>
                {c.kind === 'category_cap' ? (
                  <>
                    <Bar pct={pct} color={color} />
                    <Text style={{ color: t.muted, fontSize: 13 }}>{money(c.used, cur, 2)} {s.spentOf} {money(c.cap, cur, 0)}</Text>
                  </>
                ) : (
                  <Text style={{ color: c.breached ? t.bad : t.good, fontSize: 13, fontWeight: '600' }}>
                    {c.breached ? `"${c.keyword}" ${s.boughtOf} ${c.used} ${s.items}` : `"${c.keyword}" ${s.notYet}`}
                  </Text>
                )}
                {c.status === 'active' && (
                  <Pressable onPress={() => ch.drop(c.id)} style={{ alignSelf: 'flex-start' }}>
                    <Text style={{ color: t.muted, fontSize: 13 }}>{s.drop}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </Card>
      )}

      {r && expenses.length < 3 && <Text style={{ color: t.muted, textAlign: 'center' }}>{s.empty}</Text>}

      {data && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, alignItems: 'center' }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>
            {s.updated} {new Date(data.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </Text>
          <Pressable onPress={() => load(true)} disabled={loading}>
            <Text style={{ color: t.accent, fontWeight: '600', fontSize: 13 }}>{loading ? '…' : s.refresh}</Text>
          </Pressable>
        </View>
      )}
    </Screen>
  );
}
