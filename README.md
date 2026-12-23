# স্মার্ট ব্যাচেলর হোম

পরিচালিত ব্যাচেলর আবাসনের অফিসিয়াল ওয়েবসাইট ও মাসিক হিসাব ব্যবস্থা।

- **ওয়েবসাইট:** https://smart-bachelor-home.github.io/
- **প্রজেক্ট:** GitHub Organization **Smart Bachelor Home** (`smart-bachelor-home`),
  repo `smart-bachelor-home.github.io`

## যা যা আছে

- **পাবলিক পেজ** — সুবিধাসমূহ, খালি সিট, যোগাযোগের তথ্য
- **অ্যাডমিন প্যানেল** — ভূমিকা মাত্র দুইটা: **Admin** ও **Moderator** (সংখ্যা নির্দিষ্ট নয়)।
  দুজনেই হিসাবের সব কাজ পারবেন; শুধু Admin নতুন Admin/Moderator নিয়োগ, ভূমিকা বদল
  ও কাউকে বন্ধ/চালু করতে পারবেন। কে কী বদলালেন তার খাতা (audit log) থাকে
- **মেইন পেজ: বর্ডার তালিকা** — ফ্ল্যাট নম্বর → রুম (A/B/C) → নাম অনুযায়ী সিরিয়ালি,
  ক্রমিক নং ও চলতি মাসের হিসাবসহ (ভাড়া, ওয়াইফাই, ডাইনিং, আদায়, বকেয়া);
  বর্ডারে চাপ দিলে তাঁর সব মাসের সম্পূর্ণ হিসাব ও আদায়ের ইতিহাস খোলে
- **ফ্ল্যাট/রুম অনুযায়ী পেজ** — তলা (ওপর থেকে নিচে) → ফ্ল্যাট → রুম অনুযায়ী সাজানো ভিউ
- **বর্ডার-কেন্দ্রিক ব্যবস্থা** — আলাদা রুম/সিট যোগ করার ধাপ নেই; মূল অপশন একটাই:
  **বর্ডার যোগ করুন**। ফর্মেই ফ্ল্যাট নম্বর (603) ও রুম (A/B/C) বসে, আর সিস্টেম নিজে
  তলা (ওপর থেকে নিচে) → ফ্ল্যাট → রুম → বর্ডার অনুযায়ী সাজিয়ে দেয়।
  ফ্ল্যাট নম্বরের প্রথম সংখ্যা থেকেই তলা (603 = ৬ষ্ঠ তলা); প্রত্যেক বর্ডারের ভাড়া আলাদা
- **মাসিক হিসাব** — পূর্বের বকেয়া, রানিং মাস, ওয়াইফাই বিল, মিল সংখ্যা × মিল রেট = ডাইনিং চার্জ,
  কিস্তিতে আদায় ও রশিদ, বর্তমান বকেয়া/অগ্রিম, টাইপ করা স্বাক্ষর, মাস লক, নতুন মাসে হিসাব টেনে আনা
- **ডাউনলোড ও শেয়ার** — A4 PDF (প্রিন্ট), Excel/CSV, সরাসরি শেয়ার
- **বর্ডার পোর্টাল** — নাম বেছে সবার একই PIN দিয়ে শুধু নিজের সম্পূর্ণ হিসাব
- **নোটিশ ও অভিযোগ** — নোটিশ বোর্ড, বর্ডারের অভিযোগ/অনুরোধ ও অবস্থা

হিসাবের নিয়ম:
`বর্তমান বকেয়া = পূর্বের বকেয়া + রানিং মাস + ওয়াইফাই বিল + ডাইনিং চার্জ − আদায় পরিমাণ`

## প্রথমবার চালু করা (হস্তান্তর নির্দেশনা)

1. ওয়েবসাইট খুলে **অ্যাডমিন লগইন** → **Admin** বেছে নিন।
2. **সেটিংস**-এ গিয়ে ঠিকানা, ফোন, WhatsApp বসান এবং **বর্ডার পোর্টালের PIN** সেট করুন।
   PIN সেট না করলে বর্ডাররা পোর্টালে ঢুকতে পারবেন না।
3. **বর্ডার যোগ করুন** — নাম, মোবাইল, ফ্ল্যাট নম্বর (যেমন 603), রুম (A/B/C),
   ওই বর্ডারের নিজের মাসিক ভাড়া। তলা, ফ্ল্যাট, রুম অনুযায়ী নিজে থেকে সাজিয়ে যাবে।
4. **মাসিক হিসাব**-এ মিল রেট ও ওয়াইফাই বিল বসিয়ে সংরক্ষণ করুন। হিসাব শূন্য থেকে শুরু হবে।
5. খালি সিট থাকলে **সেটিংস**-এ "খালি সিটের তথ্য" লিখে দিলে পাবলিক পেজে দেখা যাবে।

> তথ্য কোথায় থাকে: বর্তমান সংস্করণে সব তথ্য **যে ব্রাউজারে ব্যবহার করা হচ্ছে সেখানেই**
> সংরক্ষিত থাকে। তাই হিসাবের কাজ একই কম্পিউটার/ব্রাউজার থেকে করুন এবং
> **সেটিংস → ব্যাকআপ ডাউনলোড** করে নিয়মিত ব্যাকআপ ফাইল সংরক্ষণ করুন।
> অন্য ডিভাইসে নিতে ওই ফাইল **ব্যাকআপ ফিরিয়ে আনুন** দিয়ে তুলুন।
> সব ডিভাইসে একই হিসাব চাইলে নিচের Supabase ধাপটি করুন।

## লোকালে চালানো

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # static export → out/
```

## GitHub Pages-এ deploy

Repo-র নাম `smart-bachelor-home.github.io` হওয়ায় সাইট root ঠিকানায় চলে
(https://smart-bachelor-home.github.io/), base path লাগে না।

1. এই প্রজেক্ট ওই repo-র `main` branch-এ push করুন।
2. GitHub repo → **Settings → Pages → Build and deployment → Source: GitHub Actions** বেছে নিন।
3. `.github/workflows/deploy.yml` নিজে থেকেই build করে deploy করবে।
   পরের প্রতিটা push-এ সাইট হালনাগাদ হবে।

অন্য নামের repo হলে workflow-তে `NEXT_PUBLIC_BASE_PATH=/repo-name` বসান
(সাইট হবে `https://<account>.github.io/repo-name/`)।

## Vercel-এ deploy (বিকল্প)

1. vercel.com-এ GitHub দিয়ে login করে এই repo import করুন।
2. Framework: Next.js (নিজে থেকেই ধরা পড়বে), কোনো env ছাড়াই deploy হবে।

## Supabase দিয়ে multi-device (সব admin একই হিসাব)

বর্তমান code-এ Supabase যোগ করা আছে: Admin/Moderator-রা email/password দিয়ে login
করেন, হিসাব online database-এ থাকে, সবাই একই হিসাব দেখেন/বদলান।
বর্ডাররা নিজের ফোন থেকে নাম/ID + common PIN দিয়ে শুধু নিজের হিসাব দেখেন
(PIN যাচাই database-এর ভিতরে হয়, PIN bcrypt hash-এ থাকে)।

Project: `https://ubvwityojujelyjovmpc.supabase.co` (Singapore, free tier)।
URL ও publishable/anon key code-এর default হিসেবে `lib/supabase.ts`-এ আছে
(anon key public client key — আসল সুরক্ষা RLS + Admin/Moderator allowlist)।
`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` env দিয়ে
override করা যায়; GitHub Actions-এ repo **Settings → Secrets and variables
→ Actions → Variables**-এ একই নামে বসালে workflow সেগুলো ব্যবহার করবে।
**service_role / secret key কখনো frontend-এ বসাবেন না।**
Local-only mode চাইলে `NEXT_PUBLIC_SUPABASE_URL=off` বসিয়ে build করুন।

### Setup ধাপ (একবারই)

1. **SQL চালান:** Supabase Dashboard → **SQL Editor** → `supabase/schema.sql`
   পুরো ফাইলটি paste করে **Run**। Table, RLS ও RPC তৈরি হবে।
2. **প্রথম Admin:** একই SQL Editor-এ প্রথম Admin-এর আসল email বসিয়ে চালান
   (পরে বাকি Admin/Moderator website থেকেই নিয়োগ দেওয়া যাবে):
   ```sql
   insert into public.editors (email, name, role_label) values
     ('admin@example.com', 'Admin', 'Admin')
   on conflict (email) do update
     set name = excluded.name, role_label = excluded.role_label, is_active = true;
   ```
3. **Account তৈরি:** প্রত্যেকে website-এর **অ্যাডমিন লগইন** পেজে
   **"নতুন অ্যাকাউন্ট"** থেকে ওই email দিয়ে নিজের password বসিয়ে
   account খুলবেন (email-এ confirmation link এলে তা চাপতে হবে)।
   Dashboard থেকে Add user/invite করলেও হবে, বাধ্যতামূলক নয়।
4. **Public sign-up চালু রাখুন:** **Authentication → Providers → Email**-এ
   "Allow new users to sign up" **চালু** থাকতে হবে, নইলে নতুন Admin/Moderator নিজে
   account খুলতে পারবেন না। নিরাপত্তা allowlist-এই: তালিকার বাইরের কেউ
   account খুললেও কোনো হিসাব দেখতে পারবে না (প্রতিটা RPC যাচাই করে)।
5. **Site URL:** **Authentication → URL Configuration**-এ Site URL
   `https://smart-bachelor-home.github.io/` বসান (password reset link-এর জন্য)।
6. **Deploy:** code push করলেই GitHub Actions build করে deploy করবে।
7. **হিসাব online-এ তোলা:** যে browser-এ বর্তমান হিসাব আছে, সেখান থেকে
   login করলে "এই ব্রাউজারের হিসাব অনলাইনে তুলুন" ধাপ আসবে —
   confirm করলেই বর্ডার/হিসাব/PIN online-এ উঠে যাবে। তারপর বাকি
   Admin/Moderator-রা নিজের ফোন থেকে login করলেই একই হিসাব দেখবেন।

### Admin/Moderator নিয়োগ ও বাদ (website থেকেই)

ভূমিকা মাত্র দুইটা — **Admin** ও **Moderator** — আর সংখ্যা নির্দিষ্ট নয়:
প্রয়োজনমতো এক-দুইজন বা তার বেশি Admin ও Moderator থাকতে পারবেন।
হিসাবের সব কাজ (বর্ডার, আদায়, মুছে ফেলা, মাস আনলক, PIN, ব্যাকআপ)
দুই ভূমিকাই পারবেন; শুধু নিয়োগ/ভূমিকা বদল/বন্ধ-চালু Admin-এর ক্ষমতা।
Admin **সেটিংস → অ্যাডমিন ব্যবস্থাপনা** থেকে SQL/dashboard ছোঁয়া ছাড়াই
এসব করতে পারবেন। প্রতিটা পরিবর্তন **পরিবর্তনের খাতা**য় লেখা থাকে।

- **নতুন নিয়োগ:** নাম, email, ভূমিকা (Admin/Moderator) বসিয়ে যোগ করুন।
  তারপর তিনি **অ্যাডমিন লগইন → নতুন অ্যাকাউন্ট** থেকে একই email দিয়ে নিজের
  password বসিয়ে account খুলবেন (confirmation link এলে চাপতে হবে),
  তারপর login করলেই হিসাব দেখতে পাবেন। Password reset link দিয়ে
  নতুন account হয় না — reset শুধু আগের account-এর জন্য।
- **ভূমিকা বদল:** তালিকায় ভূমিকা বেছে সংরক্ষণ করুন; পরের login থেকে
  (বা পেজ reload করলে) নতুন ভূমিকা কার্যকর হবে।
- **বন্ধ করা:** বন্ধ Admin/Moderator login করলেও হিসাব দেখতে পাবেন না;
  আবার চালু করলেই আগের মতো ঢুকতে পারবেন। Account মুছে যায় না।
- **Lockout সুরক্ষা:** শেষ সক্রিয় Admin-কে বন্ধ করা বা Moderator করা
  যায় না — আগে আরেকজনকে Admin করতে হবে।

### Client-কে transfer

1. Developer প্রথম Admin হিসেবে login করে **সেটিংস → অ্যাডমিন
   ব্যবস্থাপনা** থেকে client-এর email দিয়ে তাঁকে **Admin** নিয়োগ দিন।
2. Client **অ্যাডমিন লগইন → নতুন অ্যাকাউন্ট** থেকে নিজের password
   বসিয়ে login করে হিসাব দেখে নিন — এখন তিনিও নিয়োগ/বাদ দিতে পারবেন।
3. তারপর developer চাইলে নিজে **Admin**-ই থেকে যেতে পারেন, অথবা
   নিজের ভূমিকা **Moderator** করে নিতে পারেন (হিসাবের সব কাজ তখনও
   পারবেন, শুধু নিয়োগ/বাদ পারবেন না), কিংবা নিজেকে বন্ধও করে দিতে
   পারেন। শেষ সক্রিয় Admin সুরক্ষা থাকায় client Admin হওয়ার আগে
   developer নিজেকে নামাতে/বন্ধ করতে পারবেন না — তাই কেউ lockout হবেন না।

### নিরাপত্তা ও আচরণ

- দুজন একসঙ্গে বদলালে দ্বিতীয়জন conflict সতর্কতা পাবেন; কারো হিসাব
  নীরবে overwrite হবে না। নতুন হিসাব load করে আবার বদল করতে হবে।
- Online হিসাব load না হলে খালি হিসাব দেখানো হয় না — error ও আবার
  চেষ্টার বাটন আসে, যাতে আসল হিসাব মুছে না যায়।
- Portal PIN ৫ বার ভুল হলে ওই বর্ডারের জন্য ১৫ মিনিট বন্ধ থাকে।
- Backup export/import আগের মতোই আছে; cloud mode-এ import করলে online
  হিসাব বদলে যাবে (Admin/Moderator দুজনেই পারবেন)। তবু নিয়মিত backup রাখুন।

## প্রযুক্তি

Next.js (App Router) · TypeScript · Tailwind CSS · Lucide icons ·
Hind Siliguri ফন্ট · static export (GitHub Pages) · Supabase (Auth + Postgres + RLS)
