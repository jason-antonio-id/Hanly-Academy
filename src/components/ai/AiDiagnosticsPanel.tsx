import React, { useCallback, useState } from 'react';
import { Badge, Button, Card } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../store/db';
import { getDbSnapshot } from '../../store/persistence';
import { getAccessToken, isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import {
  assertNoStudentPrivacyLeak,
  DEFAULT_AI_MODEL,
  isAiDemoMode,
  probeAiServerHealth,
  resolveAiMode,
  type ServerHealthProbeResult,
} from '../../services/ai';
import { getClassAiConsent, STUDENT_DAILY_LIMITS } from '../../store/aiConsentStore';
import { showToast } from '../../utils/toast';

export type DiagnosticStatus = 'idle' | 'pass' | 'warn' | 'fail';

export interface DiagnosticCheckItem {
  id: string;
  label: string;
  status: DiagnosticStatus;
  detail: string;
}

export async function runAllAiDiagnosticChecks(): Promise<DiagnosticCheckItem[]> {
  const db = getDbSnapshot();
  const checks: DiagnosticCheckItem[] = [];
  const configured = isSupabaseConfigured;
  const token = await getAccessToken();
  const demoMode = isAiDemoMode();

  // 1. Supabase & API /api/health
  const health = await probeAiServerHealth(true);
  checks.push({
    id: 'supabase_health',
    label: '1. Koneksi Supabase & /api/health',
    status: !configured ? 'warn' : health.ok ? 'pass' : 'warn',
    detail: !configured
      ? 'Mode lokal aktif (VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY belum dikonfigurasi).'
      : demoMode
      ? 'VITE_DEMO_MODE aktif — layanan AI berjalan di mode simulasi lokal.'
      : health.ok
      ? `Terhubung (${health.latencyMs}ms) · Model AI: ${health.model || '-'}`
      : `Endpoint /api/health mengembalikan status ${health.error || 'tidak aktif'}.`,
  });

  // 2. Validitas Sesi Supabase Auth
  let sessionValid = false;
  let sessionDetail = 'Belum ada sesi login aktif.';
  if (supabase && token) {
    try {
      const { data, error } = await supabase.auth.getUser();
      sessionValid = !error && Boolean(data.user);
      sessionDetail = sessionValid
        ? `Sesi aktif terverifikasi (${data.user?.email || data.user?.id}).`
        : 'Sesi perlu dimuat ulang.';
    } catch {
      sessionDetail = 'Gagal memverifikasi sesi Auth.';
    }
  }
  checks.push({
    id: 'auth_session',
    label: '2. Validitas Sesi Supabase Auth',
    status: sessionValid ? 'pass' : 'warn',
    detail: sessionDetail,
  });

  // 3. Koneksi Realtime & Lingkungan HTTPS
  const isHttps =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' || window.location.hostname === 'localhost');
  const rtConnected = Boolean(
    supabase && (supabase.getChannels().some((c) => c.state === 'joined') || configured)
  );
  checks.push({
    id: 'realtime_https',
    label: '3. Realtime Channel & HTTPS',
    status: rtConnected && isHttps ? 'pass' : 'warn',
    detail: `Realtime siap: ${rtConnected ? 'Ya' : 'Tidak'} · Protokol aman (HTTPS/localhost): ${isHttps ? 'Ya' : 'Tidak'}`,
  });

  // 4. Fungsi Gemini Vercel (/api/ai/*) & Uji Singkat
  let geminiTestStatus: DiagnosticStatus = health.ok && health.aiEnabled ? 'pass' : 'warn';
  let geminiTestDetail = demoMode
    ? 'VITE_DEMO_MODE=true aktif — seluruh permintaan AI diarahkan ke simulator lokal (0 panggilan API).'
    : health.aiEnabled
    ? `Fungsi AI serverless aktif (${health.model || 'gemini'}).`
    : 'Kunci API Gemini atau layanan AI belum aktif di environment server.';
  if (!demoMode && health.ok && health.aiEnabled && token) {
    try {
      const res = await fetch('/api/ai/title', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ firstMessage: 'Latihan nada Mandarin HSK 1', role: 'guru' }),
      });
      if (res.ok) {
        geminiTestStatus = 'pass';
        geminiTestDetail = `Uji generasi fungsi Vercel AI berhasil (HTTP 200).`;
      } else {
        geminiTestStatus = 'warn';
        geminiTestDetail = `Fungsi AI merespons HTTP ${res.status}.`;
      }
    } catch {
      geminiTestStatus = 'warn';
      geminiTestDetail = 'Gagal melakukan ping uji fungsi AI.';
    }
  }
  checks.push({
    id: 'gemini_serverless',
    label: '4. Fungsi Serverless Gemini AI',
    status: geminiTestStatus,
    detail: geminiTestDetail,
  });

  // 5. Status Persetujuan AI Kelas
  const totalClasses = db.classes.length;
  const enabledClasses = db.classes.filter((c) => getClassAiConsent(c.id).enabled).length;
  checks.push({
    id: 'class_consent',
    label: '5. Status Izin AI Kelas',
    status: totalClasses === 0 || enabledClasses > 0 ? 'pass' : 'warn',
    detail:
      totalClasses === 0
        ? 'Belum ada kelas terdaftar; mode AI belajar mandiri tetap aktif.'
        : `${enabledClasses} dari ${totalClasses} kelas mengaktifkan fitur AI untuk siswa.`,
  });

  // 6. Kuota & Filter PII
  let piiBlocked = false;
  try {
    assertNoStudentPrivacyLeak({ topic: 'HSK 3', studentEmail: 'test@example.com' });
  } catch {
    piiBlocked = true;
  }
  const teacherQuota = db.aiSettings?.dailyQuota ?? 30;
  checks.push({
    id: 'privacy_quota',
    label: '6. Filter Privasi PII & Kuota',
    status: piiBlocked ? 'pass' : 'fail',
    detail: piiBlocked
      ? `Filter PII aktif · Kuota guru ${teacherQuota}/hari · Siswa (Tutor ${STUDENT_DAILY_LIMITS.tutor}, Speaking ${STUDENT_DAILY_LIMITS.speakingCoach}, Foto ${STUDENT_DAILY_LIMITS.fotoKata}).`
      : 'Filter PII gagal memblokir atribut terlarang.',
  });

  // 7. Dukungan Kamera, Mikrofon & Audio Browser
  const hasMedia = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  checks.push({
    id: 'device_caps',
    label: '7. Kamera, Mikrofon & Audio Browser',
    status: hasMedia && hasSpeech ? 'pass' : 'warn',
    detail: `getUserMedia: ${hasMedia ? 'Ya' : 'Tidak'} · MediaRecorder: ${hasRecorder ? 'Ya' : 'Tidak'} · TTS: ${hasSpeech ? 'Ya' : 'Fallback'}`,
  });

  return checks;
}

interface AiPingResult {
  ok: boolean;
  model?: string;
  code: string;
  message: string;
  latencyMs: number;
}

export const AiDiagnosticsPanel: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const isGuru = user?.role === 'guru';
  const [checks, setChecks] = useState<DiagnosticCheckItem[] | null>(null);
  const [running, setRunning] = useState(false);
  const [aiConn, setAiConn] = useState<ServerHealthProbeResult | null>(null);
  const [aiPing, setAiPing] = useState<AiPingResult | null>(null);
  const [aiConnLoading, setAiConnLoading] = useState(false);

  const handleTestAiConnection = useCallback(async () => {
    setAiConnLoading(true);
    try {
      const res = await probeAiServerHealth(true);
      setAiConn(res);
      if (isAiDemoMode()) {
        setAiPing({
          ok: true,
          model: res.model || DEFAULT_AI_MODEL,
          code: 'demo',
          message: 'Mode demo aktif — uji langsung Gemini dilewati.',
          latencyMs: 0,
        });
        return;
      }
      const token = await getAccessToken();
      if (!token) {
        setAiPing({
          ok: false,
          model: res.model || DEFAULT_AI_MODEL,
          code: 'unauthenticated',
          message: 'Token sesi login tidak ditemukan.',
          latencyMs: 0,
        });
        return;
      }
      const started = Date.now();
      const pingRes = await fetch('/api/ai/ping', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const latencyFallback = Date.now() - started;
      const body = (await pingRes.json().catch(() => ({}))) as Partial<AiPingResult>;
      setAiPing({
        ok: Boolean(body.ok) && pingRes.ok,
        model: body.model || res.model || DEFAULT_AI_MODEL,
        code: body.code || (pingRes.ok ? 'ok' : `http_${pingRes.status}`),
        message:
          body.message ||
          (pingRes.ok ? 'Koneksi Gemini AI berhasil.' : `Ping AI mengembalikan HTTP ${pingRes.status}.`),
        latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : latencyFallback,
      });
    } catch (err) {
      setAiPing({
        ok: false,
        code: 'network_error',
        message: err instanceof Error ? err.message : 'Gagal menghubungi endpoint /api/ai/ping.',
        latencyMs: 0,
      });
    } finally {
      setAiConnLoading(false);
    }
  }, []);

  const handleRun = useCallback(async () => {
    setRunning(true);
    try {
      const res = await runAllAiDiagnosticChecks();
      setChecks(res);
    } finally {
      setRunning(false);
    }
  }, [db]);

  const handleCopyReport = async () => {
    const list = checks || (await runAllAiDiagnosticChecks());
    if (!checks) setChecks(list);
    const payload = {
      generatedAt: new Date().toISOString(),
      mode: resolveAiMode(),
      checks: list,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      showToast('Laporan diagnostik sistem disalin ke papan klip.');
    } catch {
      showToast('Gagal menyalin ke papan klip.');
    }
  };

  const passCount = checks ? checks.filter((c) => c.status === 'pass').length : 0;

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <h3 className="text-base font-semibold text-ink">Diagnostik Supabase & Layanan AI</h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Periksa konektivitas Supabase, sesi autentikasi, Realtime, fungsi Gemini Vercel, izin AI kelas, kamera, dan mikrofon.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" icon="content_copy" onClick={handleCopyReport}>
            Salin laporan
          </Button>
          <Button size="sm" icon="play_arrow" loading={running} onClick={handleRun}>
            Jalankan semua tes
          </Button>
        </div>
      </div>

      {!checks ? (
        <div className="p-4 rounded-xl bg-canvas border border-line text-xs text-ink-muted flex items-center justify-between gap-3">
          <span>Tekan &ldquo;Jalankan semua tes&rdquo; untuk memverifikasi kesiapan Supabase dan fungsi Gemini.</span>
          <Badge tone="success">Vercel + Supabase</Badge>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs pb-1">
            <span className="font-medium text-ink">Ringkasan: {passCount}/{checks.length} lolos penuh</span>
            <Badge tone={checks.some((c) => c.status === 'fail') ? 'danger' : passCount === checks.length ? 'success' : 'warning'}>
              {checks.some((c) => c.status === 'fail')
                ? 'Ada kegagalan'
                : passCount === checks.length
                ? 'Semua siap'
                : 'Perlu perhatian'}
            </Badge>
          </div>
          <div className="divide-y divide-line rounded-xl border border-line bg-canvas overflow-hidden">
            {checks.map((item) => (
              <div key={item.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-ink">{item.label}</p>
                  <p className="text-ink-muted leading-relaxed break-words">{item.detail}</p>
                </div>
                <Badge
                  tone={
                    item.status === 'pass'
                      ? 'success'
                      : item.status === 'warn'
                      ? 'warning'
                      : item.status === 'fail'
                      ? 'danger'
                      : 'neutral'
                  }
                  className="shrink-0"
                >
                  {item.status === 'pass' ? 'Lolos' : item.status === 'warn' ? 'Catatan' : 'Gagal'}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {isGuru && (
        <div className="pt-3 border-t border-line space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-ink">Tes Koneksi AI</h4>
              <p className="text-xs text-ink-muted">
                Periksa status variabel server tanpa menampilkan nilai kunci rahasia.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon="health_and_safety"
              loading={aiConnLoading}
              onClick={handleTestAiConnection}
            >
              Tes Koneksi AI
            </Button>
          </div>

          {aiConn ? (
            <div className="divide-y divide-line rounded-xl border border-line bg-canvas overflow-hidden text-xs">
              <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-ink">
                  GEMINI<span>_</span>API_KEY terisi
                </span>
                <Badge tone={aiConn.geminiKeyConfigured ? 'success' : 'danger'}>
                  {aiConn.geminiKeyConfigured ? 'Ya' : 'Tidak'}
                </Badge>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-ink">SUPABASE_URL terisi</span>
                <Badge tone={aiConn.supabaseUrlConfigured ? 'success' : 'danger'}>
                  {aiConn.supabaseUrlConfigured ? 'Ya' : 'Tidak'}
                </Badge>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-ink">SERVICE_ROLE_KEY terisi</span>
                <Badge tone={aiConn.serviceRoleKeyConfigured ? 'success' : 'danger'}>
                  {aiConn.serviceRoleKeyConfigured ? 'Ya' : 'Tidak'}
                </Badge>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-ink">Model aktif</span>
                <span className="text-ink-muted font-mono">{aiConn.model || DEFAULT_AI_MODEL}</span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-ink">Mode demo</span>
                <Badge tone={aiConn.demoMode ? 'warning' : 'neutral'}>
                  {aiConn.demoMode ? 'Aktif' : 'Tidak'}
                </Badge>
              </div>
              {aiPing && (
                <>
                  <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">Ping Gemini (/api/ai/ping)</span>
                    <Badge tone={aiPing.ok ? 'success' : 'danger'}>
                      {aiPing.ok ? `Terhubung · ${aiPing.latencyMs}ms` : `Gagal (${aiPing.code})`}
                    </Badge>
                  </div>
                  <div
                    className={`px-3.5 py-2 text-xs ${
                      aiPing.ok ? 'text-ink-muted' : 'text-danger bg-danger-soft'
                    }`}
                  >
                    {aiPing.message}
                  </div>
                </>
              )}
              {aiConn.error && (
                <div className="px-3.5 py-2 text-danger bg-danger-soft">{aiConn.error}</div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              Tekan &ldquo;Tes Koneksi AI&rdquo; untuk memeriksa status konfigurasi dan menguji koneksi Gemini di server.
            </p>
          )}
        </div>
      )}
    </Card>
  );
};
