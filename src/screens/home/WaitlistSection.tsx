import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SectionReveal } from '../../lib/motion';
import { showToast } from '../../utils/toast';
import { CONTACT, StudentCareActions } from '../../config/contact';
import { enqueueWaitlistOutbox, flushWaitlistOutbox } from '../../lib/waitlistOutbox';

const INDONESIAN_UNIVERSITIES = [
  'Universitas Indonesia (UI)',
  'Institut Teknologi Bandung (ITB)',
  'Universitas Gadjah Mada (UGM)',
  'BINUS University',
  'Institut Teknologi Sepuluh Nopember (ITS)',
  'Universitas Airlangga (UNAIR)',
  'Universitas Padjadjaran (UNPAD)',
  'Universitas Diponegoro (UNDIP)',
  'Universitas Brawijaya (UB)',
  'Universitas Sumatera Utara (USU)',
  'Universitas Sebelas Maret (UNS)',
  'Telkom University',
  'Universitas Pelita Harapan (UPH)',
  'Unika Atma Jaya',
  'Universitas Kristen Petra',
  'Universitas Kristen Maranatha',
  'Universitas Tarumanagara (UNTAR)',
  'Universitas Trisakti',
  'Universitas Ciputra',
  'Lainnya',
];

export const WaitlistSection: React.FC = () => {
  const mountedAtRef = useRef<number>(Date.now());
  const [waitlist, setWaitlist] = useState({
    name: '',
    email: '',
    whatsapp: '',
    university: '',
    customUniversity: '',
    level: '',
    consent: false,
    website: '', // honeypot
  });
  const [waitlistErrors, setWaitlistErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isDuplicate, setIsDuplicate] = useState(false);

  const utmParams = useMemo(() => {
    if (typeof window === 'undefined') return {};
    const params = new URLSearchParams(window.location.search);
    return {
      utm_source: params.get('utm_source') || undefined,
      utm_medium: params.get('utm_medium') || undefined,
      utm_campaign: params.get('utm_campaign') || undefined,
      ref: params.get('ref') || undefined,
    };
  }, []);

  useEffect(() => {
    void flushWaitlistOutbox();
    const onOnline = () => {
      void flushWaitlistOutbox().then(({ sent }) => {
        if (sent > 0) {
          showToast(`${sent} pendaftaran waitlist offline berhasil dikirim.`);
        }
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const clearError = (key: string) => {
    setWaitlistErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const resolvedUniversity =
    waitlist.university === 'Lainnya'
      ? waitlist.customUniversity.trim()
      : waitlist.university;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!waitlist.name.trim()) errors.name = 'Harap isi nama lengkapmu.';
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!waitlist.email.trim() || !emailPattern.test(waitlist.email.trim())) {
      errors.email = 'Harap isi alamat email yang valid.';
    }
    const cleanWa = waitlist.whatsapp.replace(/[\s-]/g, '');
    if (cleanWa && !/^(\+62|62|0)8\d{7,12}$/.test(cleanWa)) {
      errors.whatsapp = 'Format nomor WhatsApp kurang tepat (contoh: 081234567890).';
    }
    if (!waitlist.university) {
      errors.university = 'Harap pilih asal universitas atau institusi.';
    } else if (waitlist.university === 'Lainnya' && !waitlist.customUniversity.trim()) {
      errors.customUniversity = 'Harap tuliskan nama universitas atau institusimu.';
    }
    if (!waitlist.level) errors.level = 'Harap pilih level HSK saat ini.';
    if (!waitlist.consent) {
      errors.consent = 'Harap centang persetujuan untuk menerima kabar rilis awal.';
    }

    if (Object.keys(errors).length > 0) {
      setWaitlistErrors(errors);
      return;
    }

    setWaitlistErrors({});
    setIsSubmitting(true);

    const payload = {
      name: waitlist.name.trim(),
      email: waitlist.email.trim().toLowerCase(),
      whatsapp: waitlist.whatsapp.trim() || undefined,
      university: resolvedUniversity,
      hsk_level: waitlist.level,
      consent: waitlist.consent,
      website: waitlist.website,
      fillDurationMs: Date.now() - mountedAtRef.current,
      ...utmParams,
    };

    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        duplicate?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Gagal mengirim pendaftaran waitlist.');
      }
      setIsDuplicate(Boolean(json.duplicate));
      setIsSuccess(true);
      showToast(
        json.duplicate
          ? 'Email ini sudah terdaftar di waitlist kami.'
          : 'Pendaftaran waitlist berhasil dikirim!'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Koneksi gagal. Silakan coba lagi.';
      // Queue in localStorage retry outbox only for network failure
      try {
        if (!navigator.onLine) {
          enqueueWaitlistOutbox(payload);
          showToast('Anda sedang offline. Pendaftaran waitlist disimpan sementara dan akan dikirim ulang saat online.');
          setIsSubmitting(false);
          return;
        }
      } catch {}
      setWaitlistErrors({ submit: msg });
      showToast(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const errorCount = Object.keys(waitlistErrors).length;

  return (
    <section id="waitlist" className="py-10 sm:py-14 bg-surface border-y border-line">
      <SectionReveal className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-left sm:text-center mb-6 sm:mb-8">
          <div className="chinese-seal text-[12px] font-chinese mb-2">加入候补名单</div>
          <h2 className="text-[20px] leading-[1.3] sm:text-2xl lg:text-3xl font-semibold text-ink">
            Gabung Waitlist Early Access
          </h2>
          <p className="mt-2 text-[14px] leading-[1.65] sm:text-[15px] text-ink-muted">
            Dapatkan akses pertama saat modul latihan HSK 1–6 dirilis. Gratis dan tanpa spam.
          </p>
        </div>

        <div className="bg-canvas rounded-xl p-4 sm:p-6 border border-line">
          <div aria-live="polite" className="sr-only">
            {isSuccess
              ? 'Pendaftaran waitlist berhasil dikirim.'
              : errorCount > 0
              ? `Terdapat ${errorCount} isian yang perlu diperbaiki pada formulir waitlist.`
              : ''}
          </div>

          {!isSuccess ? (
            <form onSubmit={handleSubmit} className="space-y-3.5 sm:space-y-4" noValidate>
              {/* Hidden honeypot field */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="w-website">Website</label>
                <input
                  id="w-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={waitlist.website}
                  onChange={(e) => setWaitlist({ ...waitlist, website: e.target.value })}
                />
              </div>

              {waitlistErrors.submit && (
                <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-[13px] font-medium">
                  {waitlistErrors.submit}
                </div>
              )}

              {/* 1. Nama */}
              <div>
                <label htmlFor="w-name" className="block text-[13px] font-semibold text-ink mb-1">
                  Nama lengkap *
                </label>
                <input
                  type="text"
                  id="w-name"
                  required
                  autoComplete="name"
                  value={waitlist.name}
                  onChange={(e) => {
                    setWaitlist({ ...waitlist, name: e.target.value });
                    clearError('name');
                  }}
                  placeholder="Masukkan nama lengkapmu"
                  aria-invalid={Boolean(waitlistErrors.name)}
                  aria-describedby={waitlistErrors.name ? 'w-name-error' : 'w-name-help'}
                  className="w-full h-[44px] min-h-[44px] px-3.5 rounded-[10px] bg-surface border border-line text-ink text-[16px] sm:text-[14px] placeholder:text-ink-muted/70 focus:border-primary focus:outline-none"
                />
                {waitlistErrors.name ? (
                  <p id="w-name-error" role="alert" className="text-[12px] text-danger font-medium mt-1">
                    {waitlistErrors.name}
                  </p>
                ) : (
                  <p id="w-name-help" className="text-[12px] text-ink-muted mt-1">
                    Nama panggilan atau nama lengkap mahasiswa.
                  </p>
                )}
              </div>

              {/* 2. Email */}
              <div>
                <label htmlFor="w-email" className="block text-[13px] font-semibold text-ink mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  id="w-email"
                  required
                  autoComplete="email"
                  value={waitlist.email}
                  onChange={(e) => {
                    setWaitlist({ ...waitlist, email: e.target.value });
                    clearError('email');
                  }}
                  placeholder="Masukkan alamat email aktif"
                  aria-invalid={Boolean(waitlistErrors.email)}
                  aria-describedby={waitlistErrors.email ? 'w-email-error' : 'w-email-help'}
                  className="w-full h-[44px] min-h-[44px] px-3.5 rounded-[10px] bg-surface border border-line text-ink text-[16px] sm:text-[14px] placeholder:text-ink-muted/70 focus:border-primary focus:outline-none"
                />
                {waitlistErrors.email ? (
                  <p id="w-email-error" role="alert" className="text-[12px] text-danger font-medium mt-1">
                    {waitlistErrors.email}
                  </p>
                ) : (
                  <p id="w-email-help" className="text-[12px] text-ink-muted mt-1">
                    Undangan akses awal akan dikirim ke alamat ini.
                  </p>
                )}
              </div>

              {/* 3. WhatsApp */}
              <div>
                <label htmlFor="w-whatsapp" className="block text-[13px] font-semibold text-ink mb-1">
                  Nomor WhatsApp (opsional)
                </label>
                <input
                  type="tel"
                  id="w-whatsapp"
                  inputMode="tel"
                  autoComplete="tel"
                  value={waitlist.whatsapp}
                  onChange={(e) => {
                    setWaitlist({ ...waitlist, whatsapp: e.target.value });
                    clearError('whatsapp');
                  }}
                  placeholder="081234567890"
                  aria-invalid={Boolean(waitlistErrors.whatsapp)}
                  aria-describedby={waitlistErrors.whatsapp ? 'w-whatsapp-error' : 'w-whatsapp-help'}
                  className="w-full h-[44px] min-h-[44px] px-3.5 rounded-[10px] bg-surface border border-line text-ink text-[16px] sm:text-[14px] placeholder:text-ink-muted/70 focus:border-primary focus:outline-none"
                />
                {waitlistErrors.whatsapp ? (
                  <p id="w-whatsapp-error" role="alert" className="text-[12px] text-danger font-medium mt-1">
                    {waitlistErrors.whatsapp}
                  </p>
                ) : (
                  <p id="w-whatsapp-help" className="text-[12px] text-ink-muted mt-1">
                    Untuk undangan grup uji coba modul perdana.
                  </p>
                )}
              </div>

              {/* 4. Universitas */}
              <div>
                <label htmlFor="w-university" className="block text-[13px] font-semibold text-ink mb-1">
                  Asal universitas / institusi *
                </label>
                <select
                  id="w-university"
                  value={waitlist.university}
                  onChange={(e) => {
                    const val = e.target.value;
                    setWaitlist({
                      ...waitlist,
                      university: val,
                      customUniversity: val === 'Lainnya' ? waitlist.customUniversity : '',
                    });
                    clearError('university');
                    clearError('customUniversity');
                  }}
                  required
                  aria-invalid={Boolean(waitlistErrors.university)}
                  aria-describedby={waitlistErrors.university ? 'w-university-error' : 'w-university-help'}
                  className="w-full h-[44px] min-h-[44px] px-3.5 rounded-[10px] bg-surface border border-line text-ink text-[16px] sm:text-[14px] focus:border-primary focus:outline-none"
                >
                  <option value="" disabled>
                    Pilih asal universitas
                  </option>
                  {INDONESIAN_UNIVERSITIES.map((univ) => (
                    <option key={univ} value={univ}>
                      {univ === 'Lainnya' ? 'Lainnya (isi manual)' : univ}
                    </option>
                  ))}
                </select>
                {waitlistErrors.university ? (
                  <p id="w-university-error" role="alert" className="text-[12px] text-danger font-medium mt-1">
                    {waitlistErrors.university}
                  </p>
                ) : (
                  <p id="w-university-help" className="text-[12px] text-ink-muted mt-1">
                    Jika kampusmu belum tercantum, pilih Lainnya lalu ketik nama kampus.
                  </p>
                )}
              </div>

              {/* Conditional custom university input directly below Lainnya */}
              {waitlist.university === 'Lainnya' && (
                <div>
                  <label htmlFor="w-custom-university" className="block text-[13px] font-semibold text-ink mb-1">
                    Nama universitas / institusi *
                  </label>
                  <input
                    type="text"
                    id="w-custom-university"
                    required
                    value={waitlist.customUniversity}
                    onChange={(e) => {
                      setWaitlist({ ...waitlist, customUniversity: e.target.value });
                      clearError('customUniversity');
                    }}
                    placeholder="Ketik nama universitas atau sekolahmu"
                    aria-invalid={Boolean(waitlistErrors.customUniversity)}
                    aria-describedby={waitlistErrors.customUniversity ? 'w-custom-university-error' : undefined}
                    className="w-full h-[44px] min-h-[44px] px-3.5 rounded-[10px] bg-surface border border-line text-ink text-[16px] sm:text-[14px] placeholder:text-ink-muted/70 focus:border-primary focus:outline-none"
                  />
                  {waitlistErrors.customUniversity && (
                    <p id="w-custom-university-error" role="alert" className="text-[12px] text-danger font-medium mt-1">
                      {waitlistErrors.customUniversity}
                    </p>
                  )}
                </div>
              )}

              {/* 5. Level HSK saat ini */}
              <div>
                <label htmlFor="w-level" className="block text-[13px] font-semibold text-ink mb-1">
                  Level HSK saat ini *
                </label>
                <select
                  id="w-level"
                  value={waitlist.level}
                  onChange={(e) => {
                    setWaitlist({ ...waitlist, level: e.target.value });
                    clearError('level');
                  }}
                  required
                  aria-invalid={Boolean(waitlistErrors.level)}
                  aria-describedby={waitlistErrors.level ? 'w-level-error' : 'w-level-help'}
                  className="w-full h-[44px] min-h-[44px] px-3.5 rounded-[10px] bg-surface border border-line text-ink text-[16px] sm:text-[14px] focus:border-primary focus:outline-none"
                >
                  <option value="" disabled>
                    Pilih level saat ini
                  </option>
                  <option value="0">Level 0 (Belum pernah belajar)</option>
                  <option value="1-2">HSK 1 – 2 (Pemula)</option>
                  <option value="3-4">HSK 3 – 4 (Menengah)</option>
                  <option value="5-6">HSK 5 – 6 (Lanjutan)</option>
                </select>
                {waitlistErrors.level ? (
                  <p id="w-level-error" role="alert" className="text-[12px] text-danger font-medium mt-1">
                    {waitlistErrors.level}
                  </p>
                ) : (
                  <p id="w-level-help" className="text-[12px] text-ink-muted mt-1">
                    Menentukan prioritas rilis latihan.
                  </p>
                )}
              </div>

              {/* 6. Consent Checkbox */}
              <div>
                <label
                  htmlFor="w-consent"
                  className="min-h-[44px] flex items-start gap-3 py-1 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    id="w-consent"
                    checked={waitlist.consent}
                    onChange={(e) => {
                      setWaitlist({ ...waitlist, consent: e.target.checked });
                      clearError('consent');
                    }}
                    aria-invalid={Boolean(waitlistErrors.consent)}
                    aria-describedby={waitlistErrors.consent ? 'w-consent-error' : undefined}
                    className="w-5 h-5 mt-0.5 rounded accent-primary shrink-0 cursor-pointer"
                  />
                  <span className="text-[13px] text-ink-muted leading-snug">
                    Saya bersedia menerima kabar rilis awal dan survei singkat dari Hanly Academy. Kamu dapat meminta penghapusan data kapan saja melalui{' '}
                    <a href={`mailto:${CONTACT.email}`} className="text-primary underline">
                      {CONTACT.email}
                    </a>
                    . *
                  </span>
                </label>
                {waitlistErrors.consent && (
                  <p id="w-consent-error" role="alert" className="text-[12px] text-danger font-medium mt-0.5">
                    {waitlistErrors.consent}
                  </p>
                )}
              </div>

              <div className="pt-1 space-y-2.5">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-[44px] min-h-[44px] px-4 rounded-[10px] font-semibold text-[14px] bg-primary text-surface hover:bg-primary-dark disabled:opacity-60 transition-colors cursor-pointer tap-press"
                >
                  {isSubmitting ? 'Mengirim...' : 'Gabung Waitlist'}
                </button>
                <div className="pt-1 flex flex-col items-center gap-1.5 text-[12px] text-ink-muted text-center">
                  <p>Data hanya untuk kabar rilis awal dan bebas berhenti kapan saja.</p>
                  <StudentCareActions compact />
                </div>
              </div>
            </form>
          ) : (
            <div className="py-2 space-y-3 text-left sm:text-center">
              <div className="inline-flex items-center gap-2 text-success font-semibold text-[15px]">
                <span className="material-symbols-outlined text-[20px]">check_circle</span>
                <span>
                  {isDuplicate ? 'Email kamu sudah masuk daftar waitlist' : 'Kamu sudah masuk daftar waitlist'}
                </span>
              </div>
              <p className="text-[13px] sm:text-[14px] text-ink-muted leading-[1.6] max-w-md sm:mx-auto">
                Data <span className="font-semibold text-ink">{waitlist.email}</span> ({resolvedUniversity} ·{' '}
                {waitlist.level === '0' ? 'Pemula 0' : `HSK ${waitlist.level}`}) telah tercatat. Kami akan mengirim undangan saat modul perdana siap dicoba.
              </p>
              <div className="pt-1 flex flex-col sm:flex-row sm:justify-center gap-2">
                <a
                  href="#latihan"
                  className="w-full sm:w-auto h-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-[10px] border border-line text-[14px] font-semibold text-ink hover:border-primary hover:text-primary transition-colors tap-press"
                >
                  <span>Coba latihan gratis</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </SectionReveal>
    </section>
  );
};
