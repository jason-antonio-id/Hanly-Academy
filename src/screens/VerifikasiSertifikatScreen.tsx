import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useDb } from '../store/db';
import { isSupabaseConfigured, supabase } from '../lib/supabase/client';
import { Logo } from '../components/Branding';
import { Button, Card, Input } from '../components/ui';
import { formatDateID } from '../lib/date';
import { BRAND } from '../config/brand';

interface VerifiedCertResult {
  serial: string;
  studentName: string;
  className: string;
  averageScore: number;
  grade: string;
  issuedBy: string;
  issuedAt: string;
  hanzi?: string;
  univ?: string;
}

export const VerifikasiSertifikatScreen: React.FC = () => {
  const { serial } = useParams<{ serial: string }>();
  const navigate = useNavigate();
  const { db } = useDb();

  const [inputSerial, setInputSerial] = useState(serial || '');
  const [remoteCert, setRemoteCert] = useState<VerifiedCertResult | null>(null);
  const [loading, setLoading] = useState(false);

  const localCert = db.certificates.find((c) => c.serial.toUpperCase() === (serial || '').toUpperCase());
  const localStudent = localCert ? db.students.find((s) => s.id === localCert.studentId) : null;
  const localClass = localCert ? db.classes.find((c) => c.id === localCert.classId) : null;

  useEffect(() => {
    setInputSerial(serial || '');
    if (!serial || !isSupabaseConfigured || !supabase) {
      setRemoteCert(null);
      return;
    }

    let active = true;
    const client = supabase;
    setLoading(true);
    void (async () => {
      try {
        const { data } = await client.rpc('verify_certificate', { p_serial: serial.trim() });
        if (!active) return;
        if (data && typeof data === 'object' && 'serial' in data) {
          const row = data as {
            serial: string;
            student_name: string;
            class_name: string;
            average_score: number;
            grade: string;
            issued_by: string;
            issued_at: string;
          };
          setRemoteCert({
            serial: row.serial,
            studentName: row.student_name,
            className: row.class_name,
            averageScore: row.average_score,
            grade: row.grade,
            issuedBy: row.issued_by,
            issuedAt: row.issued_at,
          });
        } else {
          setRemoteCert(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [serial]);

  const resolvedCert: VerifiedCertResult | null =
    remoteCert ||
    (localCert && localStudent
      ? {
          serial: localCert.serial,
          studentName: localStudent.name,
          className: localClass ? `${localClass.name} (${localClass.level})` : 'Kelas Bahasa Mandarin',
          averageScore: localCert.averageScore,
          grade: localCert.grade,
          issuedBy: localCert.issuedBy || 'Pengajar Kelas',
          issuedAt: localCert.issuedAt,
          hanzi: localStudent.hanzi,
          univ: localStudent.univ,
        }
      : null);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputSerial.trim()) {
      navigate(`/verifikasi/${inputSerial.trim().toUpperCase()}`);
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink font-sans flex flex-col">
      <header className="bg-surface border-b border-line pt-safe px-4 sm:px-8 py-3 flex items-center justify-between gap-3 sticky top-0 z-30">
        <Link to="/" className="flex items-center gap-2.5 min-h-[44px]">
          <Logo size="md" />
        </Link>
        <Link
          to="/"
          className="min-h-[44px] px-3 text-xs font-semibold text-primary hover:text-primary-dark inline-flex items-center gap-1 shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          <span className="hidden sm:inline">Kembali ke Beranda</span>
          <span className="sm:hidden">Beranda</span>
        </Link>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 lg:p-10 space-y-6">
        <div className="text-center space-y-2">
          <span className="text-xs font-semibold text-primary">
            Layanan Verifikasi Publik
          </span>
          <h1 className="text-[20px] sm:text-[22px] font-semibold text-ink">
            Verifikasi Sertifikat Penyelesaian Kelas
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted max-w-lg mx-auto">
            Periksa keabsahan nomor seri sertifikat penyelesaian kelas yang diterbitkan melalui {BRAND.en} (<span className="font-chinese">{BRAND.zh}</span>).
          </p>
        </div>

        {loading ? (
          <Card padding="lg" className="text-center text-xs text-ink-muted py-10">
            Memeriksa keabsahan nomor seri sertifikat...
          </Card>
        ) : resolvedCert ? (
          <Card padding="lg" className="space-y-6">
            <div className="p-4 rounded-xl bg-success-soft border border-success-border flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-success text-surface flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">verified</span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-success">Sertifikat Tercatat &amp; Terverifikasi</h3>
                <p className="text-xs text-ink-muted">
                  Nomor seri ini cocok dengan catatan sertifikat penyelesaian kelas di {BRAND.en}.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">Nama Peserta</p>
                  <p className="text-lg font-semibold text-ink mt-0.5">{resolvedCert.studentName}</p>
                  {resolvedCert.hanzi && (
                    <p className="text-sm font-chinese text-primary font-semibold">{resolvedCert.hanzi}</p>
                  )}
                </div>

                {resolvedCert.univ && (
                  <div>
                    <p className="text-xs font-medium text-ink-muted">Asal Institusi / Universitas</p>
                    <p className="text-xs font-semibold text-ink mt-0.5">{resolvedCert.univ}</p>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">Kelas</p>
                  <p className="text-base font-semibold text-ink mt-0.5">
                    {resolvedCert.className}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-ink-muted">Predikat &amp; Nilai Rata-rata</p>
                  <div className="flex items-center gap-2 mt-0.5 text-xs">
                    <span className="font-semibold text-primary">Predikat {resolvedCert.grade}</span>
                    <span className="text-line">·</span>
                    <span className="font-semibold text-ink tabular-nums">Skor {resolvedCert.averageScore} / 100</span>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-ink-muted">Nomor Seri Sertifikat</p>
                  <p className="text-sm font-mono font-semibold text-primary mt-0.5 break-all">{resolvedCert.serial}</p>
                </div>

                <div>
                  <p className="text-xs font-medium text-ink-muted">Diterbitkan Oleh &amp; Tanggal Terbit</p>
                  <p className="text-xs text-ink mt-0.5">
                    Diterbitkan oleh <strong className="font-semibold">{resolvedCert.issuedBy}</strong> pada{' '}
                    <strong className="font-semibold">{formatDateID(resolvedCert.issuedAt, { withDayName: false })}</strong>
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <Button icon="print" onClick={() => window.print()}>
                Cetak Lembar Verifikasi
              </Button>

              <Link
                to="/login"
                className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 bg-canvas border border-line hover:border-primary text-xs font-semibold rounded-lg inline-flex items-center justify-center transition-colors"
              >
                Masuk ke Portal
              </Link>
            </div>
          </Card>
        ) : (
          <Card padding="lg" className="space-y-6 text-center">
            <div className="w-12 h-12 rounded-full bg-danger-soft text-danger border border-danger-border flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[22px]">error_outline</span>
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-ink">Sertifikat Tidak Ditemukan</h2>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Nomor seri sertifikat <strong className="font-semibold">&ldquo;{serial}&rdquo;</strong> tidak valid atau belum terdaftar dalam sistem {BRAND.en}.
              </p>
            </div>

            <form onSubmit={handleSearch} className="max-w-md mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1">
                <Input
                  type="text"
                  placeholder="Masukkan Nomor Seri Sertifikat"
                  value={inputSerial}
                  onChange={(e) => setInputSerial(e.target.value)}
                />
              </div>
              <Button type="submit">Cari</Button>
            </form>
          </Card>
        )}
      </main>

      <footer className="border-t border-line py-6 px-4 text-center text-xs text-ink-subtle bg-surface">
        &copy; 2026 {BRAND.en} (<span className="font-chinese">{BRAND.zh}</span>). Verifikasi Sertifikat Penyelesaian Kelas.
      </footer>
    </div>
  );
};
