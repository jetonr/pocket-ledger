import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { Button, Card, CategoryDot, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { categoryOf } from '@/lib/categories';
import { useData } from '@/lib/data';
import { addPhotos, clearSaved, removeDraft, retryDraft, updateDraft, useDrafts, type Draft } from '@/lib/drafts';
import { dayLabel, money, todayISO } from '@/lib/format';
import { MAX_BATCH, pickReceipts, uploadReceipt } from '@/lib/scan';
import { useTheme } from '@/lib/theme';

export default function Batch() {
  const t = useTheme();
  const drafts = useDrafts();
  const { session } = useAuth();
  const { settings, saveExpense } = useData();
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const cur = settings.currency;

  const ready = drafts.filter((d) => d.status === 'done' && d.result?.check?.matches !== false);
  const needsCheck = drafts.filter((d) => d.status === 'done' && d.result?.check?.matches === false);
  const reading = drafts.filter((d) => d.status === 'waiting' || d.status === 'reading').length;
  const saved = drafts.filter((d) => d.status === 'saved').length;

  async function pick() {
    setError('');
    setPicking(true);
    try {
      const photos = await pickReceipts();
      if (photos.length) addPhotos(photos);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPicking(false);
    }
  }

  async function saveOne(d: Draft) {
    const r = d.result!;
    const exp = await saveExpense({
      type: 'expense', amount: r.total, category: r.category, note: r.merchant, spent_on: r.date || todayISO(),
      merchant: r.merchant, vat: r.vat, items: r.items, source: 'receipt', receipt_path: null,
    });
    if (session) {
      try {
        const path = await uploadReceipt(session.user.id, exp.id, d.photo.base64);
        await saveExpense({ ...exp, receipt_path: path });
      } catch { /* expense saved; photo copy failed */ }
    }
    updateDraft(d.key, { status: 'saved' });
  }

  async function saveAll() {
    setError('');
    setSaving(true);
    try {
      for (const d of ready) await saveOne(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: t.fg, fontSize: 22, fontWeight: '800' }}>Scan several receipts</Text>
        <Pressable accessibilityLabel="Close" onPress={() => { clearSaved(); router.back(); }} hitSlop={12}>
          <Ionicons name="close" size={26} color={t.fg} />
        </Pressable>
      </View>

      <Card style={{ borderStyle: 'dashed', borderColor: t.accent, backgroundColor: t.accentSoft }}>
        <Text style={{ color: t.muted, fontSize: 13 }}>
          Choose up to {MAX_BATCH} receipt photos. They're read one after another. Receipts whose items add up
          can be saved together; the others wait for you to check them.
        </Text>
        <Button title={drafts.length ? 'Add more photos' : 'Choose receipt photos'} onPress={pick} loading={picking} />
      </Card>

      {!!error && <Text style={{ color: t.bad }}>{error}</Text>}

      {drafts.length > 0 && (
        <Card style={{ gap: 0 }}>
          <Text style={{ color: t.muted, fontSize: 13, marginBottom: 6 }}>
            {[
              reading && `${reading} reading`,
              ready.length && `${ready.length} ready`,
              needsCheck.length && `${needsCheck.length} to check`,
              saved && `${saved} saved`,
            ].filter(Boolean).join(' · ')}
          </Text>
          {drafts.map((d, i) => {
            const r = d.result;
            const ok = r?.check?.matches !== false;
            const canOpen = d.status === 'done';
            return (
              <Pressable key={d.key} disabled={!canOpen}
                onPress={() => router.push({ pathname: '/entry', params: { draft: d.key } })}
                style={({ pressed }) => ({
                  flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, opacity: pressed ? 0.7 : 1,
                  borderTopWidth: i ? 1 : 0, borderTopColor: t.line,
                })}>
                <Image source={{ uri: d.photo.uri }} style={{ width: 44, height: 58, borderRadius: 6, backgroundColor: t.surface2 }} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  {(d.status === 'waiting' || d.status === 'reading') && (
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      {d.status === 'reading' && <ActivityIndicator color={t.accent} />}
                      <Text style={{ color: t.muted }}>{d.status === 'reading' ? 'Reading…' : 'Waiting'}</Text>
                    </View>
                  )}
                  {d.status === 'error' && (
                    <>
                      <Text style={{ color: t.bad }} numberOfLines={2}>{d.error}</Text>
                      <View style={{ flexDirection: 'row', gap: 16 }}>
                        <Pressable onPress={() => retryDraft(d.key)}><Text style={{ color: t.accent, fontWeight: '600' }}>Try again</Text></Pressable>
                        <Pressable onPress={() => removeDraft(d.key)}><Text style={{ color: t.muted, fontWeight: '600' }}>Remove</Text></Pressable>
                      </View>
                    </>
                  )}
                  {r && (d.status === 'done' || d.status === 'saved') && (
                    <>
                      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                        <CategoryDot id={r.category} size={18} />
                        <Text style={{ color: t.fg, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{r.merchant || categoryOf(r.category).name}</Text>
                      </View>
                      <Text style={{ color: t.muted, fontSize: 13 }}>
                        {r.date ? dayLabel(r.date) : 'No date'} · {r.items.length} item{r.items.length === 1 ? '' : 's'}
                      </Text>
                      {d.status === 'saved'
                        ? <Text style={{ color: t.good, fontSize: 13, fontWeight: '600' }}>Saved</Text>
                        : ok
                          ? <Text style={{ color: t.good, fontSize: 13, fontWeight: '600' }}>✓ Items add up</Text>
                          : <Text style={{ color: t.warn, fontSize: 13, fontWeight: '600' }}>⚠ Items don't add up. Tap to check</Text>}
                    </>
                  )}
                </View>
                {r && <Text style={{ color: t.fg, fontWeight: '700' }}>{money(r.total, cur, 2)}</Text>}
                {canOpen && <Ionicons name="chevron-forward" size={18} color={t.muted} />}
              </Pressable>
            );
          })}
        </Card>
      )}

      {ready.length > 0 && (
        <Button title={`Save ${ready.length} receipt${ready.length === 1 ? '' : 's'} that add up`} onPress={saveAll} loading={saving} />
      )}
      {needsCheck.length > 0 && (
        <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center' }}>
          Receipts marked ⚠ aren't saved until you open and check them.
        </Text>
      )}
    </Screen>
  );
}
