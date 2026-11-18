// Supabase Edge Function: reads a receipt photo with Google Gemini.
// The Gemini key lives only here, as the GEMINI_API_KEY secret.
//
// Request:  POST { image: <base64 JPEG/PNG>, mimeType?: "image/jpeg" }  (signed-in user's JWT required)
// Response: { merchant, date, total, vat, currency, category, items: [{ name, qty, price, total }],
//             check: { itemsSum, total, vat, vatIncluded, matches }, model }
//
// Every reading is checked: the item lines must add up to the receipt total (VAT included,
// as on Kosovo fiscal receipts) or to the total minus VAT. If they don't, a stronger model
// re-reads the photo with the mismatch pointed out.

import { createClient } from "npm:@supabase/supabase-js@2";

const CATEGORIES = [
  "home", "groceries", "dining", "personal", "transport",
  "subs", "fitness", "insurance", "travel", "other",
];

const envList = (name: string, fallback: string) =>
  (Deno.env.get(name) ?? fallback).split(",").map((m) => m.trim()).filter(Boolean);

// First reading: fast and cheap. Second reading (only when the numbers don't add up): stronger.
const MODELS = envList("GEMINI_MODELS", "gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-flash-latest");
const VERIFY_MODELS = envList("GEMINI_VERIFY_MODELS", "gemini-3.8-flash,gemini-flash-latest,gemini-3.5-flash");

const MAX_BASE64 = 10_000_000; // about 7.5 MB of image
const TOLERANCE = 0.02; // euro cents of rounding allowed

const PROMPT = `You read shop receipts from Kosovo. They are usually in Albanian, sometimes Serbian or English.
These are thermal-printer receipts: read every digit carefully. Common misreads are 0 vs 6 vs 8, 5 vs 6, 1 vs 7, and a missing or extra decimal digit.
Prices use a decimal comma (1,90 means 1.90). Many printers write the digit zero with a slash (Ø), which is 0, never 6 or 8.

Typical Kosovo fiscal receipt layout (KUPON FISKAL):
  3 x 1,90                          <- quantity x unit price, printed on the line ABOVE the item name
  VAJ LULEDIELLI FLOIL 900ML   5,70 D   <- item name, then the line total, then a VAT class letter (D = 8%, E = 18%)
  ...
  TOTALI NE EURO               6,36   <- total paid, VAT already included
  KARTELE / KESH / KUPON       6,36   <- payment method lines, not items
  TVSH D=8,00%                 0,42   <- VAT per rate; add them all up for vat
  TVSH E=18,00%                0,10
  TOT. PA TVSH                 5,84   <- total without VAT (net)
  ARTIKUJT: 2                          <- number of item lines
Dates are printed as DD-MM-YYYY or DD.MM.YYYY.

Extract:
- merchant: the shop name as printed.
- date: YYYY-MM-DD. Use "" if no date is visible.
- total: the final amount paid (TOTALI, Gjithsej, Për pagesë, UKUPNO) as a number.
- vat: total VAT (TVSH or PDV), the sum of all TVSH lines, 0 if none is printed. On Kosovo receipts VAT is normally already included in the prices.
- net: the total without VAT (TOT. PA TVSH) if printed, else 0.
- item_count: the number printed after ARTIKUJT if present, else 0.
- vat_included: true if the item prices already include VAT (the usual case), false if VAT is added on top of them.
- currency: ISO code, usually EUR.
- category: one of ${CATEGORIES.join(", ")}.
  Supermarkets and markets are groceries. Restaurants, cafés and fast food are dining.
  Fuel stations, parking and car wash are transport. Pharmacies, gyms and doctors are fitness.
  Clothing, cosmetics, salons and barbers are personal. Electricity (KEDS), water, heating and phone bills are home.
- items: every product line, in order, with:
  name, qty (pieces, or kg for weighed items such as 1.006), unit_price (price per piece or per kg),
  line_total (the amount printed at the end of the line, which is qty × unit_price rounded to cents).
  Include discounts as items with a negative line_total. Do not include the TOTAL, VAT or payment lines as items.

Check your work before answering: each line_total must equal qty × unit_price, the line totals must add up to the total
(or to the total minus VAT when vat_included is false), total minus vat must equal net, and the number of items must match ARTIKUJT.
If anything doesn't add up, re-read the digits.
If the image is not a receipt, set total to 0 and merchant to "".`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    merchant: { type: "STRING" },
    date: { type: "STRING" },
    total: { type: "NUMBER" },
    vat: { type: "NUMBER" },
    vat_included: { type: "BOOLEAN" },
    net: { type: "NUMBER" },
    item_count: { type: "NUMBER" },
    currency: { type: "STRING" },
    category: { type: "STRING", enum: CATEGORIES },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          qty: { type: "NUMBER" },
          unit_price: { type: "NUMBER" },
          line_total: { type: "NUMBER" },
        },
        required: ["name", "line_total"],
      },
    },
  },
  required: ["merchant", "date", "total", "category", "items"],
};

type RawItem = { name?: string; qty?: number; unit_price?: number; line_total?: number };
type Raw = {
  merchant?: string; date?: string; total?: number; vat?: number; vat_included?: boolean; net?: number; item_count?: number;
  currency?: string; category?: string; items?: RawItem[];
};
type Reading = { raw: Raw; model: string };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const r2 = (n: number) => Math.round(n * 100) / 100;

function normalize(raw: Raw) {
  const items = (Array.isArray(raw.items) ? raw.items : []).slice(0, 80).map((i) => {
    const qty = Number(i.qty) || 1;
    const unit = Number(i.unit_price);
    const line = Number(i.line_total);
    const total = Number.isFinite(line) ? r2(line) : r2(qty * (Number.isFinite(unit) ? unit : 0));
    const price = Number.isFinite(unit) && unit !== 0 ? r2(unit) : r2(total / qty);
    return { name: String(i.name ?? "").slice(0, 80), qty, price, total };
  });
  const total = r2(Number(raw.total) || 0);
  const vat = r2(Number(raw.vat) || 0);
  const itemsSum = r2(items.reduce((a, i) => a + i.total, 0));
  const includedOk = Math.abs(itemsSum - total) <= TOLERANCE;
  const addedOk = vat > 0 && Math.abs(itemsSum + vat - total) <= TOLERANCE;
  const net = r2(Number(raw.net) || 0);
  const netOk = !net || !vat || Math.abs(total - vat - net) <= TOLERANCE;
  const countOk = !(Number(raw.item_count) > 0) || Number(raw.item_count) === items.filter((i) => i.total > 0).length;
  const matches = items.length > 0 && (includedOk || addedOk) && netOk && countOk;
  const gap = (netOk ? 0 : 1) + (countOk ? 0 : 1) + (items.length ? Math.min(Math.abs(itemsSum - total), vat > 0 ? Math.abs(itemsSum + vat - total) : Infinity) : Infinity);
  return {
    merchant: String(raw.merchant ?? "").slice(0, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? "") ? raw.date! : "",
    total,
    vat,
    currency: String(raw.currency || "EUR").slice(0, 3).toUpperCase(),
    category: CATEGORIES.includes(raw.category ?? "") ? raw.category! : "other",
    items,
    check: { itemsSum, total, vat, vatIncluded: includedOk ? true : addedOk ? false : raw.vat_included !== false, matches },
    gap,
  };
}

async function ask(models: string[], apiKey: string, parts: unknown[]): Promise<Reading | { error: string; status: number }> {
  const payload = {
    contents: [{ parts }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
  };
  for (const model of models) {
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      continue;
    }
    // Busy, rate-limited or retired model: try the next one.
    if (res.status === 429 || res.status === 404 || res.status >= 500) continue;
    const data = await res.json();
    if (!res.ok) {
      console.error("Gemini error", model, res.status, data?.error?.message);
      return { error: "The receipt service refused the request.", status: 502 };
    }
    try {
      return { raw: JSON.parse(data.candidates[0].content.parts[0].text), model };
    } catch {
      continue;
    }
  }
  return { error: "The receipt service is busy. Try again in a minute.", status: 503 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  // Only signed-in users of this app may scan.
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
  if (userErr || !userData?.user) return json({ error: "Sign in to scan receipts." }, 401);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "Receipt scanning is not set up on the server (GEMINI_API_KEY missing)." }, 500);

  let image = "";
  let mimeType = "image/jpeg";
  try {
    const body = await req.json();
    image = String(body.image ?? "").replace(/^data:[^,]+,/, "");
    if (typeof body.mimeType === "string" && /^image\/(jpeg|png|webp|heic|heif)$/.test(body.mimeType)) mimeType = body.mimeType;
  } catch {
    return json({ error: "Send JSON with an image field." }, 400);
  }
  if (!image) return json({ error: "No image received." }, 400);
  if (image.length > MAX_BASE64) return json({ error: "The photo is too large. Try again with a smaller one." }, 413);

  const imagePart = { inline_data: { mime_type: mimeType, data: image } };

  // 1. First reading.
  const first = await ask(MODELS, apiKey, [{ text: PROMPT }, imagePart]);
  if ("error" in first) return json({ error: first.error }, first.status);
  let best = { ...normalize(first.raw), model: first.model };

  // 2. If the lines don't add up, a stronger model re-reads with the mismatch pointed out.
  if (!best.check.matches && best.total > 0) {
    const hint = `A first reading of this receipt did not add up: the item lines sum to ${best.check.itemsSum.toFixed(2)}, `
      + `the total read was ${best.total.toFixed(2)}, VAT ${best.vat.toFixed(2)}, total without VAT ${Number(first.raw.net || 0).toFixed(2)}, `
      + `${best.items.length} items read vs ARTIKUJT ${Number(first.raw.item_count || 0)}.\n`
      + `First reading: ${JSON.stringify(first.raw)}\n`
      + `Read the receipt again from the image, digit by digit, and correct whatever was misread (item prices, quantities, `
      + `missing or extra lines, or the total). Answer with the full corrected reading.`;
    const second = await ask(VERIFY_MODELS, apiKey, [{ text: PROMPT }, { text: hint }, imagePart]);
    if (!("error" in second)) {
      const again = { ...normalize(second.raw), model: second.model };
      if (again.total > 0 && (again.check.matches || again.gap < best.gap)) best = again;
    }
  }

  if (!(best.total > 0)) return json({ error: "That doesn't look like a receipt with a total. Try a clearer photo." }, 422);
  const { gap: _gap, ...result } = best;
  return json(result);
});
