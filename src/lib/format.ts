const pad = (n: number) => String(n).padStart(2, '0');

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const monthOf = (iso: string) => iso.slice(0, 7);
export const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
export const shiftMonth = (month: string, k: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + k, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
export const monthLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};
export const dayLabel = (iso: string) => {
  if (iso === todayISO()) return 'Today';
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

export function money(value: number, currency = 'EUR', decimals?: number) {
  const d = decimals ?? (Math.abs(value) >= 1000 || Number.isInteger(value) ? 0 : 2);
  try {
    return new Intl.NumberFormat('en-IE', {
      style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d,
    }).format(value);
  } catch {
    return `${value.toFixed(d)} ${currency}`;
  }
}

export function currencySymbol(currency = 'EUR') {
  try {
    return new Intl.NumberFormat('en-IE', { style: 'currency', currency }).formatToParts(0)
      .find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

export const shortMoney = (v: number, currency = 'EUR') => {
  const s = currencySymbol(currency);
  return v >= 1000 ? `${s}${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : v < 10 && v % 1 ? `${s}${v.toFixed(2)}` : `${s}${Math.round(v)}`;
};

/** Accepts "12,50" or "12.50". Returns NaN when it isn't a number. */
export const parseAmount = (s: string) => {
  const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
