import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Item } from '@/lib/data';
import { money, parseAmount } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import { Label } from './ui';

/** One editable receipt line. Numbers stay as text while the person types. */
export type Row = { key: string; name: string; qty: string; price: string; total: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
let seq = 0;
const newKey = () => `row${Date.now()}-${seq++}`;

export const toRows = (items: Item[] | null | undefined): Row[] =>
  (items ?? []).map((i) => ({
    key: newKey(),
    name: i.name,
    qty: String(i.qty ?? 1),
    price: String(i.price ?? 0),
    total: r2(i.total ?? (i.qty || 1) * (i.price || 0)),
  }));

export const toItems = (rows: Row[]): Item[] =>
  rows
    .filter((r) => r.name.trim() || r.total)
    .map((r) => ({ name: r.name.trim(), qty: parseAmount(r.qty) || 1, price: parseAmount(r.price) || 0, total: r.total }));

export const itemsSum = (rows: Row[]) => r2(rows.reduce((a, r) => a + (r.total || 0), 0));

/**
 * Receipt lines: name, quantity and unit price per line (line total follows),
 * plus VAT and a check that the lines add up to the receipt total.
 */
export function ItemsEditor({ rows, setRows, vat, setVat, receiptTotal, currency, onUseSum }: {
  rows: Row[];
  setRows: (rows: Row[]) => void;
  vat: string;
  setVat: (v: string) => void;
  receiptTotal: number;
  currency: string;
  onUseSum: (sum: number) => void;
}) {
  const t = useTheme();
  const sum = itemsSum(rows);
  const vatNum = parseAmount(vat) || 0;
  const includedOk = Math.abs(sum - receiptTotal) <= 0.02;
  const addedOk = vatNum > 0 && Math.abs(sum + vatNum - receiptTotal) <= 0.02;
  const ok = rows.length > 0 && receiptTotal > 0 && (includedOk || addedOk);

  const update = (key: string, patch: Partial<Row>) =>
    setRows(rows.map((r) => {
      if (r.key !== key) return r;
      const next = { ...r, ...patch };
      if ('qty' in patch || 'price' in patch) {
        next.total = r2((parseAmount(next.qty) || 0) * (parseAmount(next.price) || 0));
      }
      return next;
    }));

  const input = {
    borderWidth: 1, borderColor: t.line, backgroundColor: t.bg, color: t.fg, borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 7, fontSize: 15,
  } as const;

  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: t.line, paddingTop: 10 }}>
      <Label>{rows.length ? `Receipt items · ${rows.length}` : 'Receipt items'}</Label>

      {rows.map((r) => (
        <View key={r.key} style={{ gap: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: t.line }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput value={r.name} onChangeText={(v) => update(r.key, { name: v })} placeholder="Item name"
              placeholderTextColor={t.muted} accessibilityLabel="Item name" style={[input, { flex: 1, minWidth: 0 }]} />
            <Pressable accessibilityLabel={`Remove ${r.name || 'item'}`} hitSlop={8}
              onPress={() => setRows(rows.filter((x) => x.key !== r.key))}>
              <Ionicons name="trash-outline" size={20} color={t.muted} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput value={r.qty} onChangeText={(v) => update(r.key, { qty: v })} keyboardType="decimal-pad"
              accessibilityLabel="Quantity" style={[input, { width: 72, textAlign: 'right' }]} />
            <Text style={{ color: t.muted }}>×</Text>
            <TextInput value={r.price} onChangeText={(v) => update(r.key, { price: v })} keyboardType="decimal-pad"
              accessibilityLabel="Unit price" style={[input, { width: 90, textAlign: 'right' }]} />
            <Text style={{ color: t.muted }}>=</Text>
            <Text style={{ color: t.fg, fontWeight: '700', flex: 1, textAlign: 'right' }}>{money(r.total, currency, 2)}</Text>
          </View>
        </View>
      ))}

      <Pressable onPress={() => setRows([...rows, { key: newKey(), name: '', qty: '1', price: '', total: 0 }])}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 }}>
        <Ionicons name="add-circle-outline" size={20} color={t.accent} />
        <Text style={{ color: t.accent, fontWeight: '600' }}>Add item</Text>
      </Pressable>

      {rows.length > 0 && (
        <View style={{ gap: 6, backgroundColor: t.surface2, borderRadius: 10, padding: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: t.muted }}>Items</Text>
            <Text style={{ color: t.fg, fontWeight: '600' }}>{money(sum, currency, 2)}</Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: t.muted }}>VAT (TVSH){includedOk || !addedOk ? ', included' : ', added'}</Text>
            <TextInput value={vat} onChangeText={setVat} keyboardType="decimal-pad" accessibilityLabel="VAT"
              placeholder="0.00" placeholderTextColor={t.muted} style={[input, { width: 90, textAlign: 'right', paddingVertical: 4 }]} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: t.muted }}>Receipt total</Text>
            <Text style={{ color: t.fg, fontWeight: '700' }}>{money(receiptTotal || 0, currency, 2)}</Text>
          </View>
          {ok ? (
            <Text style={{ color: t.good, fontWeight: '600' }}>✓ Items add up to the receipt total.</Text>
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={{ color: t.warn, fontWeight: '600' }}>
                Items add up to {money(sum, currency, 2)}, but the receipt total is {money(receiptTotal || 0, currency, 2)}.
                Fix the item that's wrong, or the total.
              </Text>
              <Pressable onPress={() => onUseSum(sum)} style={{ alignSelf: 'flex-start' }}>
                <Text style={{ color: t.accent, fontWeight: '600' }}>Use {money(sum, currency, 2)} as the total</Text>
              </Pressable>
            </View>
          )}
          {vatNum > 0 && (includedOk || !addedOk) && receiptTotal > 0 && (
            <Text style={{ color: t.muted, fontSize: 12 }}>Without VAT: {money(receiptTotal - vatNum, currency, 2)}</Text>
          )}
        </View>
      )}
    </View>
  );
}
