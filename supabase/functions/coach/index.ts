// Supabase Edge Function: the spending coach.
// 1. Works out facts from the signed-in user's own entries and receipt items (this month vs last month,
//    most-bought items, frequent shops, budget pace, active challenges).
// 2. Gemini turns those facts into short, friendly coaching in English or Albanian, plus one challenge.
// Numbers always come from the facts, never from the model. Reports are reused for a few hours.
//
// Request:  POST { language?: "en" | "sq", today?: "YYYY-MM-DD", refresh?: boolean }
// Response: { report, facts, created_at, cached }

import { createClient } from "npm:@supabase/supabase-js@2";

const CATEGORIES = ["home", "groceries", "dining", "personal", "transport", "subs", "fitness", "insurance", "travel", "other"];
const CATEGORY_NAMES: Record<string, string> = {
  home: "Home & Utilities", groceries: "Groceries", dining: "Dining out", personal: "Personal & Shopping",
  transport: "Transport", subs: "Subscriptions", fitness: "Health & Fitness", insurance: "Insurance", travel: "Travel", other: "Other",
};
const MODELS = (Deno.env.get("COACH_MODELS") ?? "gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-flash-latest")
  .split(",").map((m) => m.trim()).filter(Boolean);
const CACHE_HOURS = 6;
const MIN_REFRESH_MINUTES = 10;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

type Row = {
  type: string; amount: number; category: string; note: string; merchant: string | null; spent_on: string;
  items: { name: string; qty?: number; price?: number; total?: number }[] | null;
};
type Challenge = {
  id: string; title: string; kind: string; category: string | null; keyword: string | null; cap: number;
  starts_on: string; ends_on: string; status: string;
};

function buildFacts(rows: Row[], settings: { budgets?: Record<string, number>; monthly_income?: number; currency?: string },
  challenges: Challenge[], today: string) {
  const [y, m, d] = today.split("-").map(Number);
  const thisMonth = today.slice(0, 7);
  const prevY = m === 1 ? y - 1 : y, prevM = m === 1 ? 12 : m - 1;
  const lastMonth = `${prevY}-${pad(prevM)}`;
  const days = daysIn(y, m);
  const lastSamePoint = iso(prevY, prevM, Math.min(d, daysIn(prevY, prevM)));

  const exp = rows.filter((r) => r.type === "expense").map((r) => ({ ...r, amount: Number(r.amount) }));
  const inMonth = exp.filter((r) => r.spent_on.startsWith(thisMonth) && r.spent_on <= today);
  const inLast = exp.filter((r) => r.spent_on.startsWith(lastMonth));
  const inLastToPoint = inLast.filter((r) => r.spent_on <= lastSamePoint);
  const sum = (list: { amount: number }[]) => r2(list.reduce((a, r) => a + r.amount, 0));
  const budgets = settings.budgets ?? {};

  const byCategory = CATEGORIES.map((c) => {
    const spent = sum(inMonth.filter((r) => r.category === c));
    const lastToPoint = sum(inLastToPoint.filter((r) => r.category === c));
    const lastTotal = sum(inLast.filter((r) => r.category === c));
    const budget = Number(budgets[c]) || 0;
    return {
      category: c, name: CATEGORY_NAMES[c], spent, budget,
      projected: d ? r2((spent / d) * days) : 0,
      last_month_same_point: lastToPoint, last_month_total: lastTotal,
      change_vs_last_month_pct: lastToPoint ? Math.round(((spent - lastToPoint) / lastToPoint) * 100) : null,
    };
  }).filter((c) => c.spent || c.budget || c.last_month_total);

  // Items from scanned receipts over the last 30 days.
  const since30 = new Date(Date.UTC(y, m - 1, d - 30)).toISOString().slice(0, 10);
  const itemMap = new Map<string, { name: string; count: number; qty: number; spent: number; shops: Set<string>; prices: number[] }>();
  for (const r of exp.filter((r) => r.spent_on > since30 && r.spent_on <= today)) {
    for (const it of r.items ?? []) {
      const key = String(it.name ?? "").toLowerCase().replace(/\s+/g, " ").trim();
      if (!key) continue;
      const total = Number(it.total ?? (Number(it.qty) || 1) * (Number(it.price) || 0));
      const e = itemMap.get(key) ?? { name: it.name, count: 0, qty: 0, spent: 0, shops: new Set(), prices: [] };
      e.count++; e.qty += Number(it.qty) || 1; e.spent += total;
      if (r.merchant) e.shops.add(r.merchant);
      if (Number(it.price) > 0) e.prices.push(Number(it.price));
      itemMap.set(key, e);
    }
  }
  const items = [...itemMap.values()].map((e) => ({
    name: e.name, times_bought: e.count, quantity: r2(e.qty), spent: r2(e.spent),
    lowest_price: e.prices.length ? Math.min(...e.prices) : null, highest_price: e.prices.length ? Math.max(...e.prices) : null,
    shops: [...e.shops].slice(0, 4),
  }));
  const topItems = [...items].sort((a, b) => b.spent - a.spent).slice(0, 12);
  const frequentItems = items.filter((i) => i.times_bought >= 3).sort((a, b) => b.times_bought - a.times_bought).slice(0, 8);

  // Shops over the last 30 days.
  const shopMap = new Map<string, { visits: number; spent: number }>();
  for (const r of exp.filter((r) => r.spent_on > since30 && r.spent_on <= today)) {
    const k = (r.merchant || r.note || "").trim();
    if (!k) continue;
    const e = shopMap.get(k) ?? { visits: 0, spent: 0 };
    e.visits++; e.spent += r.amount;
    shopMap.set(k, e);
  }
  const topShops = [...shopMap.entries()].map(([shop, v]) => ({ shop, visits: v.visits, spent: r2(v.spent) }))
    .sort((a, b) => b.spent - a.spent).slice(0, 6);

  // Small, frequent purchases (under €5) this month: where money leaks quietly.
  const small = inMonth.filter((r) => r.amount < 5);

  const spent = sum(inMonth);
  const budgetTotal = r2(Object.values(budgets).reduce((a: number, v) => a + (Number(v) || 0), 0));
  const challengeFacts = challenges.filter((c) => c.status === "active").map((c) => {
    const window = exp.filter((r) => r.spent_on >= c.starts_on && r.spent_on <= c.ends_on);
    const used = c.kind === "category_cap"
      ? sum(window.filter((r) => r.category === c.category))
      : window.reduce((a, r) => a + (r.items ?? []).filter((i) => String(i.name).toLowerCase().includes(String(c.keyword).toLowerCase())).length, 0);
    return { title: c.title, kind: c.kind, cap: Number(c.cap), used: r2(used), ends_on: c.ends_on };
  });

  return {
    today, currency: settings.currency || "EUR",
    month: {
      month: thisMonth, day: d, days_in_month: days, days_left: days - d,
      spent, last_month_same_point: sum(inLastToPoint), last_month_total: sum(inLast),
      budget_total: budgetTotal, projected_month_total: d ? r2((spent / d) * days) : 0,
      income: Number(settings.monthly_income) || 0,
      entries: inMonth.length, scanned_receipts: inMonth.filter((r) => (r.items ?? []).length).length,
      small_purchases_under_5: { count: small.length, total: sum(small) },
    },
    categories: byCategory,
    top_items_30_days: topItems,
    frequent_items_30_days: frequentItems,
    top_shops_30_days: topShops,
    active_challenges: challengeFacts,
  };
}

const REPORT_SCHEMA = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    summary: { type: "STRING" },
    wins: { type: "ARRAY", items: { type: "OBJECT", properties: { title: { type: "STRING" }, detail: { type: "STRING" } }, required: ["title", "detail"] } },
    watch: { type: "ARRAY", items: { type: "OBJECT", properties: { title: { type: "STRING" }, detail: { type: "STRING" } }, required: ["title", "detail"] } },
    tips: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { title: { type: "STRING" }, detail: { type: "STRING" }, monthly_saving: { type: "NUMBER" } },
        required: ["title", "detail"],
      },
    },
    challenge: {
      type: "OBJECT",
      properties: {
        title: { type: "STRING" }, detail: { type: "STRING" },
        kind: { type: "STRING", enum: ["category_cap", "item_avoid"] },
        category: { type: "STRING", enum: CATEGORIES },
        keyword: { type: "STRING" }, cap: { type: "NUMBER" }, days: { type: "NUMBER" },
      },
      required: ["title", "detail", "kind", "days"],
    },
  },
  required: ["headline", "summary", "wins", "watch", "tips", "challenge"],
};

function prompt(facts: unknown, language: string) {
  const lang = language === "sq"
    ? "Write everything in Albanian (shqip, standard Kosovo usage), warm and natural, not a word-for-word translation."
    : "Write everything in clear, simple English.";
  return `You are a friendly, practical money coach inside Pocket Ledger, an expense app for people in Kosovo.
${lang}

Rules:
- Use ONLY the numbers in the facts below. Never invent amounts, shops or items. Currency is ${"€"} unless facts say otherwise.
- Be specific: name the category, item or shop and the amount. Compare with last month at the same point in the month (not the full month).
- Be encouraging and never shaming. Short sentences. Each detail is 1-2 sentences.
- headline: one short line (under 70 characters) about the most important thing right now.
- summary: 2 sentences on how the month is going against budget and last month.
- wins: 1-3 genuine positives (spending down, under budget, cheaper shop used). If there are none, give one small honest positive.
- watch: 1-3 things to keep an eye on (over budget, rising category, frequent small purchases, an item bought often).
- tips: 2-3 concrete actions. Base them on the items and shops in the facts (for example buying a frequent item in a bigger pack,
  using the shop where an item was cheapest, cutting a frequent small purchase). monthly_saving is a realistic estimate in euros
  worked out from the facts, or 0 if you can't estimate it.
- challenge: one achievable challenge for the next 7 days (days between 5 and 14) aimed at the biggest problem.
  kind "category_cap": keep a category under cap euros (set category and cap, cap below the recent weekly average).
  kind "item_avoid": don't buy items containing keyword (one short word as printed on receipts, lowercase), cap 0.
- If there is very little data, say so kindly and give general starter tips and an easy challenge.

Facts (JSON):
${JSON.stringify(facts)}`;
}

async function askGemini(apiKey: string, text: string) {
  for (const model of MODELS) {
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: { responseMimeType: "application/json", responseSchema: REPORT_SCHEMA, temperature: 0.4 },
        }),
      });
    } catch {
      continue;
    }
    if (res.status === 429 || res.status === 404 || res.status >= 500) continue;
    const data = await res.json();
    if (!res.ok) {
      console.error("Gemini error", model, res.status, data?.error?.message);
      return null;
    }
    try {
      return { report: JSON.parse(data.candidates[0].content.parts[0].text), model };
    } catch {
      continue;
    }
  }
  return null;
}

function clean(report: Record<string, any>) {
  const list = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n)
    .map((x: any) => ({ title: String(x?.title ?? "").slice(0, 90), detail: String(x?.detail ?? "").slice(0, 300), ...(x?.monthly_saving != null ? { monthly_saving: Math.max(0, Math.round(Number(x.monthly_saving) || 0)) } : {}) }))
    .filter((x) => x.title);
  const c = report.challenge ?? {};
  const kind = c.kind === "item_avoid" ? "item_avoid" : "category_cap";
  const challenge = {
    title: String(c.title ?? "").slice(0, 90),
    detail: String(c.detail ?? "").slice(0, 300),
    kind,
    category: kind === "category_cap" && CATEGORIES.includes(c.category) ? c.category : null,
    keyword: kind === "item_avoid" ? String(c.keyword ?? "").toLowerCase().trim().slice(0, 30) || null : null,
    cap: kind === "item_avoid" ? 0 : Math.max(0, r2(Number(c.cap) || 0)),
    days: Math.min(14, Math.max(5, Math.round(Number(c.days) || 7))),
  };
  const valid = challenge.title && (kind === "item_avoid" ? !!challenge.keyword : !!challenge.category && challenge.cap > 0);
  return {
    headline: String(report.headline ?? "").slice(0, 120),
    summary: String(report.summary ?? "").slice(0, 400),
    wins: list(report.wins, 3), watch: list(report.watch, 3), tips: list(report.tips, 3),
    challenge: valid ? challenge : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth = createClient(Deno.env.get("SUPABASE_URL")!, anon);
  const { data: userData, error: userErr } = await auth.auth.getUser(jwt);
  if (userErr || !userData?.user) return json({ error: "Sign in to use the coach." }, 401);

  // Queries run as the user, so row-level security keeps them to their own data.
  const db = createClient(Deno.env.get("SUPABASE_URL")!, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } } });

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "The coach is not set up on the server (GEMINI_API_KEY missing)." }, 500);

  let body: { language?: string; today?: string; refresh?: boolean } = {};
  try { body = await req.json(); } catch { /* empty body is fine */ }
  const language = body.language === "sq" ? "sq" : "en";
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today! : new Date().toISOString().slice(0, 10);

  const { data: last } = await db.from("coach_reports").select("report, facts, created_at, language")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last && last.language === language) {
    const ageMin = (Date.now() - Date.parse(last.created_at)) / 60000;
    const sameDay = String(last.facts?.today) === today;
    if ((!body.refresh && ageMin < CACHE_HOURS * 60 && sameDay) || ageMin < MIN_REFRESH_MINUTES) {
      return json({ report: last.report, facts: last.facts, created_at: last.created_at, cached: true });
    }
  }

  const [y, m] = today.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 10);
  const [{ data: rows, error: rowsErr }, { data: settings }, { data: challenges }] = await Promise.all([
    db.from("expenses").select("type, amount, category, note, merchant, spent_on, items").gte("spent_on", from).limit(3000),
    db.from("settings").select("budgets, monthly_income, currency").maybeSingle(),
    db.from("challenges").select("*").eq("status", "active"),
  ]);
  if (rowsErr) return json({ error: "Could not read your entries. Try again." }, 500);

  const facts = buildFacts((rows ?? []) as Row[], settings ?? {}, (challenges ?? []) as Challenge[], today);
  const answer = await askGemini(apiKey, prompt(facts, language));
  if (!answer) return json({ error: "The coach is busy. Try again in a minute." }, 503);

  const report = { ...clean(answer.report), model: answer.model };
  const { data: saved } = await db.from("coach_reports").insert({ language, facts, report }).select("created_at").single();
  return json({ report, facts, created_at: saved?.created_at ?? new Date().toISOString(), cached: false });
});
