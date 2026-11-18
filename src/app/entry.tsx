import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { ItemsEditor, toItems, toRows, type Row } from '@/components/ItemsEditor';
import { Button, Card, CategoryDot, Field, Label, Screen } from '@/components/ui';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/categories';
import { useAuth } from '@/lib/auth';
import { useData } from '@/lib/data';
import { currencySymbol, money, parseAmount, todayISO } from '@/lib/format';
import { getDraft, updateDraft } from '@/lib/drafts';
import { pickReceipt, scanReceipt, uploadReceipt, type PickedPhoto } from '@/lib/scan';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

type ScanState =
  | { status: 'idle' }
  | { status: 'reading'; photo: PickedPhoto }
  | { status: 'done'; photo: PickedPhoto; merchant: string; matches: boolean }
  | { status: 'error'; photo?: PickedPhoto; message: string };

const yesterday = () => {
  const d = new Date(); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Entry() {
  const t = useTheme();
  const { id, draft: draftKey } = useLocalSearchParams<{ id?: string; draft?: string }>();
  const { session } = useAuth();
  const { expenses, settings, month, saveExpense, deleteExpense } = useData();
  const existing = useMemo(() => expenses.find((e) => e.id === id), [expenses, id]);
  // A receipt from "Scan several receipts", already read, waiting to be checked.
  const [draft] = useState(() => (draftKey ? getDraft(draftKey) : undefined));
  const dr = draft?.result;

  const [type, setType] = useState<'expense' | 'income'>(existing?.type ?? 'expense');
  const [amount, setAmount] = useState(dr ? String(dr.total) : existing ? String(existing.amount) : '');
  const [category, setCategory] = useState(dr?.category ?? existing?.category ?? 'groceries');
  const [note, setNote] = useState(dr?.merchant ?? existing?.note ?? '');
  const [date, setDate] = useState(dr?.date || existing?.spent_on || (month === todayISO().slice(0, 7) ? todayISO() : `${month}-01`));
  const [scan, setScan] = useState<ScanState>(draft && dr
    ? { status: 'done', photo: draft.photo, merchant: dr.merchant, matches: dr.check?.matches ?? true }
    : { status: 'idle' });
  const [rows, setRows] = useState<Row[]>(() => toRows(dr?.items ?? existing?.items));
  const [vat, setVat] = useState(dr?.vat ? String(dr.vat) : existing?.vat ? String(existing.vat) : '');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Show the stored receipt photo when editing a scanned expense.
  useEffect(() => {
    if (!existing?.receipt_path) return;
    supabase.storage.from('receipts').createSignedUrl(existing.receipt_path, 600)
      .then(({ data }) => setReceiptUrl(data?.signedUrl ?? null));
  }, [existing?.receipt_path]);

  const cats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  useEffect(() => {
    if (!cats.some((c) => c.id === category)) setCategory(cats[0].id);
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  async function startScan(from: 'camera' | 'library') {
    setError('');
    let photo: PickedPhoto | null = null;
    try {
      photo = await pickReceipt(from);
      if (!photo) return;
      setScan({ status: 'reading', photo });
      const r = await scanReceipt(photo);
      setType('expense');
      setAmount(String(r.total));
      setCategory(r.category);
      if (r.merchant) setNote(r.merchant);
      if (r.date) setDate(r.date);
      setRows(toRows(r.items));
      setVat(r.vat ? String(r.vat) : '');
      setScan({ status: 'done', photo, merchant: r.merchant, matches: r.check?.matches ?? true });
    } catch (e) {
      setScan({ status: 'error', photo: photo ?? undefined, message: (e as Error).message });
    }
  }

  async function save() {
    setError('');
    const value = parseAmount(amount);
    if (!(value > 0)) return setError('Enter an amount above zero, like 12.50.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return setError('Enter the date as YYYY-MM-DD.');
    setBusy(true);
    try {
      const scanned = scan.status === 'done' ? scan : null;
      const saved = await saveExpense({
        id: existing?.id,
        type, amount: value, category, note: note.trim(), spent_on: date,
        merchant: scanned ? scanned.merchant : existing?.merchant ?? null,
        vat: rows.length ? parseAmount(vat) || 0 : existing?.vat ?? null,
        items: rows.length ? toItems(rows) : null,
        source: scanned ? 'receipt' : existing?.source ?? 'manual',
        receipt_path: existing?.receipt_path ?? null,
      });
      // Keep the photo as a record: thermal receipts fade.
      if (scanned && session) {
        try {
          const path = await uploadReceipt(session.user.id, saved.id, scanned.photo.base64);
          await saveExpense({ ...saved, receipt_path: path });
        } catch {
          // The expense is saved; only the photo copy failed.
        }
      }
      if (draft) updateDraft(draft.key, { status: 'saved' });
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing) return;
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    try {
      await deleteExpense(existing);
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const photoUri = scan.status !== 'idle' ? scan.photo?.uri : receiptUrl;
  const [showItems, setShowItems] = useState(false);
  const fromReceipt = existing?.source === 'receipt' || !!draft || scan.status === 'done' || scan.status === 'reading';
  const itemsVisible = type === 'expense' && (rows.length > 0 || showItems);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: t.fg, fontSize: 22, fontWeight: '800' }}>{existing ? 'Edit entry' : draft ? 'Check receipt' : 'New entry'}</Text>
        <Pressable accessibilityLabel="Close" onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="close" size={26} color={t.fg} />
        </Pressable>
      </View>

      {/* A receipt is always an expense, so scanned entries don't offer the Income switch. */}
      {!fromReceipt && (
      <View style={{ flexDirection: 'row', backgroundColor: t.surface2, borderRadius: 12, padding: 4 }}>
        {(['expense', 'income'] as const).map((k) => (
          <Pressable key={k} onPress={() => setType(k)} style={{
            flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center',
            backgroundColor: type === k ? t.surface : 'transparent',
          }}>
            <Text style={{ color: type === k ? t.fg : t.muted, fontWeight: '700' }}>{k === 'expense' ? 'Expense' : 'Income'}</Text>
          </Pressable>
        ))}
      </View>
      )}

      {type === 'expense' && (
        <Card style={{ borderStyle: 'dashed', borderColor: t.accent, backgroundColor: t.accentSoft }}>
          <Text style={{ color: t.fg, fontWeight: '700', fontSize: 16 }}>Scan a receipt</Text>
          <Text style={{ color: t.muted, fontSize: 13 }}>The amount, shop, date and category fill in for you.</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {Platform.OS !== 'web' && (
              <Button style={{ flex: 1 }} title="Take photo" onPress={() => startScan('camera')} disabled={scan.status === 'reading'} />
            )}
            <Button style={{ flex: 1 }} kind={Platform.OS === 'web' ? 'primary' : 'plain'}
              title={Platform.OS === 'web' ? 'Choose receipt photo' : 'From photos'}
              onPress={() => startScan('library')} disabled={scan.status === 'reading'} />
          </View>
          {!existing && !draft && (
            <Pressable onPress={() => router.replace('/batch')} style={{ alignSelf: 'flex-start' }}>
              <Text style={{ color: t.accent, fontWeight: '600' }}>Several receipts? Scan them all at once</Text>
            </Pressable>
          )}
          {(photoUri || scan.status !== 'idle') && (
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              {photoUri && <Image source={{ uri: photoUri }} style={{ width: 48, height: 64, borderRadius: 6 }} />}
              <View style={{ flex: 1 }}>
                {scan.status === 'reading' && (
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <ActivityIndicator color={t.accent} /><Text style={{ color: t.muted }}>Reading receipt…</Text>
                  </View>
                )}
                {scan.status === 'done' && (scan.matches ? (
                  <Text style={{ color: t.good, fontWeight: '600' }}>Filled from receipt. The items add up. Check it, then save.</Text>
                ) : (
                  <Text style={{ color: t.warn, fontWeight: '600' }}>Filled from receipt, but the items don't add up. Check the items below.</Text>
                ))}
                {scan.status === 'error' && <Text style={{ color: t.bad }}>{scan.message}</Text>}
                {scan.status === 'idle' && receiptUrl && <Text style={{ color: t.muted }}>Saved receipt photo</Text>}
              </View>
            </View>
          )}
        </Card>
      )}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 2, borderBottomColor: t.line, paddingBottom: 4 }}>
          <Text style={{ color: t.muted, fontSize: 28, fontWeight: '700' }}>{currencySymbol(settings.currency)}</Text>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00"
            placeholderTextColor={t.muted} accessibilityLabel="Amount" autoFocus={!existing && !draft}
            style={{ flex: 1, minWidth: 0, color: t.fg, fontSize: 36, fontWeight: '800', paddingVertical: 4 }} />
        </View>

        <Label>Category</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {cats.map((c) => (
            <Pressable key={c.id} onPress={() => setCategory(c.id)} style={{
              flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingLeft: 7, paddingRight: 12,
              borderRadius: 12, borderWidth: 1, borderColor: category === c.id ? t.accent : t.line,
              backgroundColor: category === c.id ? t.accentSoft : t.surface,
            }}>
              <CategoryDot id={c.id} size={22} />
              <Text style={{ color: t.fg, fontSize: 13, fontWeight: '500' }}>{c.name}</Text>
            </Pressable>
          ))}
        </View>

        <Field label="Note" value={note} onChangeText={setNote} placeholder="e.g. Viva Fresh, fuel" maxLength={80} />
        <View style={{ gap: 6 }}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" maxLength={10} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[['Today', todayISO()], ['Yesterday', yesterday()]].map(([k, v]) => (
              <Pressable key={k} onPress={() => setDate(v)} style={{
                paddingVertical: 5, paddingHorizontal: 12, borderRadius: 999, backgroundColor: date === v ? t.accentSoft : t.surface2,
              }}>
                <Text style={{ color: t.fg, fontSize: 13, fontWeight: '600' }}>{k}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {itemsVisible ? (
          <ItemsEditor rows={rows} setRows={setRows} vat={vat} setVat={setVat}
            receiptTotal={parseAmount(amount) || 0} currency={settings.currency}
            onUseSum={(sum) => setAmount(String(sum))} />
        ) : type === 'expense' ? (
          <Pressable onPress={() => setShowItems(true)} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
            <Text style={{ color: t.accent, fontWeight: '600' }}>+ Add receipt items</Text>
          </Pressable>
        ) : null}

        {!!error && <Text style={{ color: t.bad }}>{error}</Text>}
        <Button title={existing ? 'Save changes' : 'Save'} onPress={save} loading={busy} disabled={scan.status === 'reading'} />
        {existing && (
          <Button kind="danger" title={confirmDelete ? 'Tap again to delete' : 'Delete entry'} onPress={remove} disabled={busy} />
        )}
      </Card>
    </Screen>
  );
}
