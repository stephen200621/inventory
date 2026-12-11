# StockPulse — Inventory & Barcode Management System

A full-stack Inventory Management Web Application built with **Next.js (App Router, TypeScript, Tailwind CSS)** and **Supabase (PostgreSQL, Auth, Storage)**, ready for global deployment on **Vercel**.

## Key Features

- **PostgreSQL Schema & Row Level Security (`supabase/schema.sql`)**:
  - `profiles`, `products`, `inventory_transactions`, and `barcode_logs` with strict RLS policies.
  - Auto-profile creation trigger on user sign-up (`role = 'staff'`, `is_active = true`).
  - Atomic ACID stock updates via PostgreSQL RPC `adjust_inventory_stock(p_barcode, p_change, p_type, p_note)` with `FOR UPDATE` row locking and non-negative stock enforcement.
  - `product-images` Supabase Storage bucket (public, automatically initialized on first admin image upload or created manually in Supabase Storage).
- **Two-Tier Role-Based Access Control (Admin vs. Staff)**:
  - **Admin Portal (`/admin`)**: KPI Dashboard, Product CRUD + photo upload, Staff User Management (create/activate/deactivate/promote), Audit Logs with CSV export, plus Scanner & Barcode Generator.
  - **Staff Portal**: Inventory View, Dual-Mode Stock Scanner (Stock-In / Stock-Out / Lookup), and Barcode Generator & Label Printer. All `/admin/*` routes and admin APIs are blocked for non-admins on both client and server (`src/proxy.ts` + server helpers).
- **Dual-Mode Barcode Scanner (`/scan`)**:
  - Live phone/laptop camera scanning via `html5-qrcode`.
  - Auto-focused keyboard-wedge listener for USB/Bluetooth handheld scanners.
  - Scan-to-Auto-Fill for unknown barcodes via `/api/barcode-lookup` (Open Food Facts + UPCitemdb) with automatic Supabase Storage image upload on save.
- **Barcode Generator & Label Printer (`/barcodes`)**:
  - Crisp `CODE128` and `EAN13` SVG generation with `jsbarcode`.
  - Print-ready `@media print` templates for **50×25mm thermal stickers** and **A4 3-column sticker sheets**, logging prints in `barcode_logs`.

---

## 1. Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the entire contents of [`supabase/schema.sql`](supabase/schema.sql).
3. In **Authentication → Providers**, ensure **Email** is enabled (disable "Confirm email" for faster internal team onboarding if desired, or configure SMTP).
4. Copy your project credentials from **Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (keep secret — server-only)

### Promoting Your First Admin Account

New sign-ups default to the `staff` role for security. After signing up your first user on `/login`, promote them to `admin` in the Supabase SQL Editor:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'your-admin-email@example.com';
```

Once promoted, sign out and back in to access `/admin`, where you can create and manage all additional Staff and Admin accounts directly from the UI.

---

## 2. Local Development

```bash
cp .env.local.example .env.local
# Fill in your Supabase URL, Anon Key, and Service Role Key in .env.local

npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## 3. Free Global Deployment on Vercel

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Add the environment variables from `.env.local.example` in **Vercel Project Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `UPCITEMDB_API_KEY` *(optional)*
4. Click **Deploy**.
5. In Supabase **Authentication → URL Configuration**, add your production Vercel URL (`https://your-app.vercel.app/**`) to **Redirect URLs**.
