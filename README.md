# Hanly Academy (汉力学院)

Platform pembelajaran Bahasa Mandarin dan persiapan HSK 1–6 untuk pengajar dan peserta didik Indonesia, berjalan di **Vercel** (frontend + serverless functions `/api/*`) dan **Supabase** (PostgreSQL + RLS, Auth, Realtime, Private Storage).

## Skrip Pengembangan & Verifikasi

- `npm run dev` — Menjalankan server pengembangan Vite di port `3000`. Gunakan `vercel dev` untuk menjalankan frontend sekaligus `/api/*` secara lokal.
- `npm run build` — Memverifikasi dan mempaketkan build produksi ke `dist/`.
- `npm run lint` — Pemeriksaan TypeScript (`tsc --noEmit`) serta kebersihan data rilis.
- `npm run test` — Menjalankan rangkaian pengujian Vitest.
- `npm run check:tokens` — Memastikan tidak ada warna hex hardcoded di `src/screens/` dan `src/components/`.
- `npm run check:dates` — Memastikan tidak ada pemotongan tanggal UTC (`toISOString().split`/`slice`).
- `npm run check:secrets` — Memastikan tidak ada kunci rahasia server di `dist/`.
- `npm run db:types` — Menghasilkan ulang tipe database Supabase ke `src/lib/supabase/database.types.ts`.

## Deploy ke Produksi (Supabase + Vercel)

### 1. Siapkan Proyek Supabase
1. Buat proyek baru di [Supabase](https://supabase.com).
2. Jalankan migrasi SQL secara berurutan di SQL Editor atau melalui Supabase CLI (`supabase db push`):
   - `supabase/migrations/20261128000001_initial_schema.sql`
   - `supabase/migrations/20261128000002_rls_and_rpcs.sql`
   - `supabase/migrations/20261128000003_live_quiz_schema.sql`
   - `supabase/migrations/20261128000004_live_quiz_fixes.sql`
   - `supabase/seed.sql` (hanya bucket Storage privat & policy — tanpa data palsu).
3. Verifikasi 4 bucket Storage privat sudah terbentuk: `materials`, `chat-media`, `class-files`, `avatars`.

### 2. Konfigurasi Supabase Auth & Google OAuth
1. Buka **Authentication → URL Configuration**:
   - **Site URL**: `https://domain-produksi-anda.com` (atau domain `.vercel.app` Anda).
   - **Redirect URLs**: tambahkan:
     - `https://domain-produksi-anda.com/auth/callback`
     - `https://domain-produksi-anda.com/auth/reset`
     - `https://*-nama-proyek.vercel.app/auth/callback`
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/auth/reset`
2. **Aktifkan Google Provider**:
   - Buat **OAuth 2.0 Client ID (Web application)** di Google Cloud Console.
   - Tambahkan Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
   - Salin Client ID & Client Secret ke **Supabase Authentication → Providers → Google**.
3. **Konfigurasi Custom SMTP & Template Email**:
   - Mailer bawaan Supabase memiliki batas pengiriman sangat rendah (~2–4 email/jam). Sebelum rilis publik, pasang Custom SMTP (Resend/Postmark/SES) di **Authentication → SMTP Settings**.
   - Sesuaikan template email **Confirm signup**, **Reset password**, dan **Magic link** ke Bahasa Indonesia.

### 3. Import & Deploy di Vercel
1. Hubungkan repositori ke Vercel dengan preset **Vite**:
   - Build Command: `npm run build`
   - Output Directory: `dist`
2. Isi Environment Variables untuk **Production** dan **Preview** (lihat `.env.example`):
   - Publik (klien): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, opsional `VITE_CONTACT_*`.
   - Rahasia (server only, **tanpa** prefix `VITE_`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MODEL_LITE`, `AI_ENABLED`, `TEACHER_INVITE_CODE`, `CRON_SECRET`, opsional `RESEND_API_KEY`.
3. Hubungkan custom domain jika ada, lalu redeploy agar `Site URL` dan `CSP` selaras.

### 4. Aktivasi Pengajar (Laoshi) Pertama
- **Jalur resmi aplikasi**: buka `/daftar-pengajar`, masuk/daftar akun baru, lalu masukkan `TEACHER_INVITE_CODE`. Endpoint `/api/auth/claim-teacher` memverifikasi kode secara timing-safe dan menaikkan `profiles.role = 'guru'`.
- **Fallback SQL** (jika kode belum diset atau darurat admin di Supabase SQL Editor):
  ```sql
  UPDATE public.profiles SET role = 'guru', onboarding_completed = true WHERE email = 'email-pengajar@contoh.com';
  ```

### 5. Checklist Pasca-Deploy
- [ ] Daftar siswa baru via email menerima email konfirmasi dari SMTP kustom.
- [ ] Masuk dengan Google mengarahkan ke `/auth/callback` lalu membuka onboarding singkat pada login pertama.
- [ ] Uji `/api/health` mengembalikan `ok: true`, `supabaseReachable: true`, `aiEnabled: true`.
- [ ] Jalankan `npm run build && npm run check:secrets` memastikan 0 kebocoran kunci rahasia di `dist/`.
- [ ] Uji pengajar membuat kelas, siswa bergabung via kode kelas, serta satu sesi Kuis Live lintas dua browser.
