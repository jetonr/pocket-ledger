export type Category = { id: string; name: string; hint: string; light: string; dark: string };

// Expense categories, merged from the Household Budget sheet's ~70 line items.
export const EXPENSE_CATEGORIES: Category[] = [
  { id: 'home', name: 'Home & Utilities', hint: 'Rent, power, heating, water, phone, cleaning', light: '#3b6fb6', dark: '#6f9ee0' },
  { id: 'groceries', name: 'Groceries', hint: 'Food and home supplies', light: '#2f8f5b', dark: '#5cc28a' },
  { id: 'dining', name: 'Dining out', hint: 'Restaurants, cafés, delivery', light: '#d9822b', dark: '#f0a057' },
  { id: 'personal', name: 'Personal & Shopping', hint: 'Clothes, salon, personal money', light: '#b0507d', dark: '#e07fae' },
  { id: 'transport', name: 'Transport', hint: 'Fuel, parking, car wash, repairs', light: '#6d5fc9', dark: '#9b8ff0' },
  { id: 'subs', name: 'Subscriptions', hint: 'Internet, Netflix, ChatGPT', light: '#1f9aa8', dark: '#4cc3d0' },
  { id: 'fitness', name: 'Health & Fitness', hint: 'Gym, Zumba, doctor, pharmacy', light: '#c94f4f', dark: '#ee7b7b' },
  { id: 'insurance', name: 'Insurance', hint: 'Car, health, home', light: '#7a7f3a', dark: '#b8bd66' },
  { id: 'travel', name: 'Travel', hint: 'Flights, hotels, trips', light: '#2c86c9', dark: '#5fb0ee' },
  { id: 'other', name: 'Other', hint: 'Gifts, kids, pets, education', light: '#7c8781', dark: '#a3ada7' },
];

export const INCOME_CATEGORIES: Category[] = [
  { id: 'salary', name: 'Salary', hint: 'Monthly pay', light: '#2d7a4f', dark: '#6fcf97' },
  { id: 'extra', name: 'Other income', hint: 'Side work, refunds, gifts', light: '#3f9a73', dark: '#7fd3a8' },
];

const ALL = Object.fromEntries([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].map((c) => [c.id, c]));

export const categoryOf = (id: string): Category => ALL[id] ?? ALL.other;

export const initials = (id: string) =>
  categoryOf(id).name.replace(/&/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// Starting budgets from the Household Budget sheet (monthly).
export const DEFAULT_BUDGETS: Record<string, number> = {
  home: 171, groceries: 415, dining: 250, personal: 470, transport: 110, subs: 65, fitness: 80, insurance: 55,
};
export const DEFAULT_INCOME = 5049;
