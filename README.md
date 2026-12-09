# Hanly Academy

Platform pembelajaran Bahasa Mandarin (React + Vite + Tailwind CSS + Supabase + Gemini AI).

## Deploy ke Vercel

Agar seluruh fitur AI (Tutor Xiao Bao, Foto Kata, Pelafalan, Penyusun Pelajaran, dan Generator Soal) serta autentikasi dan sinkronisasi Supabase berjalan penuh di Vercel Hobby:

### 1. Environment Variables Wajib di Vercel

Atur variabel berikut pada **Vercel Project Settings -> Environment Variables**:

#### Server-only (Secret — jangan pakai awalan `VITE_`)
- `GEMINI_API_KEY`: Kunci API Gemini dari Google AI Studio. Wajib agar endpoint `/api/ai/*` aktif.
- `SUPABASE_URL`: URL proyek Supabase Anda (`https://<project-ref>.supabase.co`).
- `SUPABASE_SERVICE_ROLE_KEY`: Kunci rahasia **`service_role` / `sb_secret_...`** dari Supabase Dashboard (*Settings -> API*).
  - **PENTING:** Jangan isi dengan `anon` key atau `sb_publishable_...`. Handler server akan menolak kunci publik.
- `TEACHER_INVITE_CODE` *(opsional)*: Kode undangan untuk klaim peran pengajar (`/api/auth/claim-teacher`).
- `CRON_SECRET` *(opsional)*: Token otorisasi untuk cron harian `/api/cron/cleanup`.

#### Client-side (Awalan `VITE_`)
- `VITE_SUPABASE_URL`: URL proyek Supabase yang sama.
- `VITE_SUPABASE_ANON_KEY`: Kunci publik `anon` / `sb_publishable_...` Supabase.
- `VITE_DEMO_MODE`: Set `false` di production agar AI memanggil Gemini asli (set `true` hanya untuk mode simulasi tanpa API).

> **Catatan Penting `VITE_*`:** Setiap kali Anda mengubah variabel berawalan `VITE_` di Vercel Dashboard, Anda **wajib melakukan Redeploy** karena nilai variabel tersebut disematkan saat proses `vite build`.

### 2. Arsitektur Serverless & Batas Vercel Hobby

- Seluruh 8 handler AI ditempatkan di `api/_handlers/ai/*.ts` (folder berawalan `_` tidak dihitung sebagai Serverless Function oleh Vercel) dan diarahkan oleh satu dispatcher tunggal `api/ai/[action].ts`.
- Total Vercel Serverless Function aktif dijaga tetap **6 file** (batas aman `<= 10`, di bawah limit Hobby 12):
  1. `api/ai/[action].ts` (`maxDuration: 30`)
  2. `api/account/delete.ts`
  3. `api/auth/claim-teacher.ts`
  4. `api/cron/cleanup.ts` (Cron harian `0 3 * * *`)
  5. `api/health.ts`
  6. `api/waitlist.ts`
- Jalankan `node scripts/check-functions.mjs` (juga otomatis dijalankan di `npm run lint`) untuk memastikan jumlah function tidak melebihi batas.

### 3. Pengujian Lokal

```bash
npm install
npm run dev      # Menjalankan Express + Vite + handler /api/* di http://localhost:3000
npm run lint     # Typecheck, check:demo, dan check:functions
npm test         # Menjalankan seluruh unit & integration test (Vitest)
```
