# Pocket Ledger

Expense tracker for Kosovo. Enter expenses by hand or snap a receipt: Google Gemini reads it and fills in the amount, shop, date, category, VAT and items.

- **App:** Expo (React Native + TypeScript). One codebase for web, Android and iPhone.
- **Backend:** Supabase. Logins, Postgres database, private storage for receipt photos.
- **Receipt reading:** the Supabase Edge Function `scan-receipt` calls Gemini. The Gemini key is stored only as a Supabase secret and never ships inside the app.

```
src/app/            screens (Expo Router)
  sign-in.tsx       email + password sign-in and sign-up
  (tabs)/index.tsx  overview: left to spend, pace chart, category split, budgets
  (tabs)/activity   entries for the month, grouped by day
  (tabs)/budgets    income, currency, budget per category, sign out
  entry.tsx         add or edit an entry, scan a receipt
src/lib/            Supabase client, data, receipt scan, formatting, theme
supabase/migrations/0001_init.sql        tables, security rules, receipts bucket
supabase/functions/scan-receipt/index.ts Gemini receipt reader
```

## 1. Set up Supabase (about 10 minutes)

1. Create a project at [supabase.com](https://supabase.com). Pick the **Frankfurt (eu-central-1)** region, which is closest to Kosovo.
2. Open **SQL Editor**, paste the contents of `supabase/migrations/0001_init.sql` and click **Run**.
3. Open **Authentication → URL Configuration** and set **Site URL** to where the web app will live (for now `http://localhost:8081`). Email confirmation links use this.
4. Open **Project Settings → API** and copy the **Project URL** and the **anon / publishable key**.

## 2. Deploy the Gemini receipt reader

From this folder, in a terminal:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set GEMINI_API_KEY=paste-your-gemini-key-here
npx supabase functions deploy scan-receipt
```

`YOUR_PROJECT_REF` is the part of the Project URL before `.supabase.co`.
Optional: `npx supabase secrets set GEMINI_MODELS=gemini-3.5-flash-lite,gemini-flash-latest` changes which Gemini models are tried, in order.

## 3. Run the app

```bash
cp .env.example .env      # then paste the Project URL and anon key into .env
npm install
npx expo start
```

- Press **w** to open it in the browser.
- To try it on your phone, install **Expo Go** and scan the QR code in the terminal.

Create an account in the app. On the Budgets tab, tap **Use starter budget from my sheet** to load the budgets from the Household Budget sheet.

## 4. Publish the web version

```bash
npm run build:web         # creates the dist/ folder
```

Upload `dist/` to any static host:

- **Cloudflare Pages** or **Netlify:** drag the `dist` folder into a new site. `public/_redirects` is already included so page links work.
- **Vercel:** `npx vercel deploy dist --prod` (uses `vercel.json`).
- **Your own server (Nginx):** serve `dist/` with `try_files $uri /index.html;`.

After publishing, set the Supabase **Site URL** (step 1.3) to your real address, for example `https://ledger.yourdomain.com`.

## 5. Later: Google Play and the App Store

```bash
npx eas-cli@latest build -p android    # Play Store build (needs a free Expo account)
npx eas-cli@latest build -p ios        # App Store build (needs an Apple developer account)
```

The app IDs are set to `com.jsnextech.pocketledger` in `app.json`. Change them before the first store build if you want a different one.

## Notes

- **Privacy:** Gemini's free tier may use requests to improve Google's products. Before real users scan their receipts, turn on billing for the Gemini key in Google AI Studio (Paid tier). Reading a receipt costs well under a cent.
- **Security:** every table has row-level security, so each user only sees their own entries and receipt photos. Receipt photos sit in a private bucket under the user's own folder.
- **Limits:** the scan function only accepts signed-in users and photos under about 6 MB. The app resizes photos to 1600 px before sending them.
