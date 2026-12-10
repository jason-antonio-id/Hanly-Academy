import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, Input, PageHeader } from '../components/ui';
import { StudentAiGate, type StudentAiContextValue } from '../components/ai/StudentAiGate';
import { AiBadge } from '../components/ai/AiTransparencySheet';
import {
  AiGatewayError,
  aiGateway,
  isAiDemoMode,
  runSimulatedVisionAnalysis,
  type AiVisionOutput,
} from '../services/ai';
import { getStudentDailyUsage, STUDENT_DAILY_LIMITS } from '../store/aiConsentStore';
import { dbActions, useDb } from '../store/db';
import { speakChineseText } from '../utils/chineseAudio';
import { showToast } from '../utils/toast';
import { useConnectivity } from '../lib/sync/connectivity';
import {
  queueOfflineVision,
  readLastOfflineFotoKataResult,
  useOfflineAiQueue,
} from '../lib/sync/offlineAiQueue';
import { usePersistentDraft } from '../hooks/usePersistentDraft';

const MAX_IMAGE_EDGE = 1024;
const JPEG_QUALITY = 0.7;
const MAX_COMPRESSED_BASE64_LEN = 1_800_000;

const QUICK_SAMPLE_HINTS = [
  { label: 'Gelas & Air', hint: 'gelas' },
  { label: 'Buku', hint: 'buku' },
  { label: 'Apel', hint: 'apel' },
];

async function compressImageToJpegBase64(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  sizeKB: number;
}> {
  const dataUrlRaw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format gambar tidak dapat dimuat.'));
    image.src = dataUrlRaw;
  });

  const encodePass = (edge: number, quality: number) => {
    const ratio = Math.min(1, edge / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || edge) * ratio));
    const height = Math.max(1, Math.round((img.height || edge) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('Perangkat tidak mendukung pemrosesan gambar kanvas.');
    }
    ctx2d.drawImage(img, 0, 0, width, height);

    const compressedUrl = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = compressedUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? compressedUrl.slice(commaIdx + 1) : compressedUrl;
    const sizeKB = Math.max(1, Math.round((base64.length * 0.75) / 1024));
    return { dataUrl: compressedUrl, base64, mimeType: 'image/jpeg', sizeKB };
  };

  const passes = [
    { edge: MAX_IMAGE_EDGE, quality: JPEG_QUALITY },
    { edge: 896, quality: 0.55 },
    { edge: 768, quality: 0.42 },
  ];

  let out = encodePass(passes[0].edge, passes[0].quality);
  for (let i = 1; i < passes.length && out.base64.length > MAX_COMPRESSED_BASE64_LEN; i++) {
    out = encodePass(passes[i].edge, passes[i].quality);
  }

  return out;
}

interface FotoKataDraft {
  hintLabel: string;
  result: AiVisionOutput | null;
}

interface FotoKataInnerProps {
  ctx: StudentAiContextValue;
  cameraInputRef: React.RefObject<HTMLInputElement | null>;
  galleryInputRef: React.RefObject<HTMLInputElement | null>;
  previewUrl: string;
  setPreviewUrl: React.Dispatch<React.SetStateAction<string>>;
  onHasResultChange: (hasResult: boolean) => void;
  clearTriggerRef: React.MutableRefObject<(() => void) | null>;
}

const FotoKataInner: React.FC<FotoKataInnerProps> = ({
  ctx,
  cameraInputRef,
  galleryInputRef,
  previewUrl,
  setPreviewUrl,
  onHasResultChange,
  clearTriggerRef,
}) => {
  const { db } = useDb();
  const navigate = useNavigate();

  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [imageSizeKB, setImageSizeKB] = useState<number>(0);
  const [draft, setDraft, { restored: draftRestored, clearDraft }] =
    usePersistentDraft<FotoKataDraft>(
      'foto-kata',
      { hintLabel: '', result: null },
      { userId: ctx.studentId }
    );
  const { hintLabel, result } = draft;
  const setHintLabel = (v: string) => setDraft((d) => ({ ...d, hintLabel: v }));
  const setResult = React.useCallback(
    (next: AiVisionOutput | null) => setDraft((d) => ({ ...d, result: next })),
    [setDraft]
  );

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorNeedsConsentAction, setErrorNeedsConsentAction] = useState(false);
  const demoMode = isAiDemoMode();
  const connectivity = useConnectivity();
  const offlineQueue = useOfflineAiQueue();
  const pendingVisionCount = offlineQueue.filter((q) => q.type === 'vision').length;

  React.useEffect(() => {
    onHasResultChange(Boolean(result));
  }, [onHasResultChange, result]);

  React.useEffect(() => {
    const cached = readLastOfflineFotoKataResult();
    if (cached && !result) {
      setResult(cached);
    }
  }, [result, setResult]);

  const usage = getStudentDailyUsage(ctx.studentId);
  const remainingQuota = Math.max(0, STUDENT_DAILY_LIMITS.fotoKata - (usage.fotoKata ?? 0));

  const isSaved = useMemo(() => {
    if (!result || result.refused || !result.hanzi) return false;
    return (db.flashcards || []).some(
      (c) =>
        c.studentId === ctx.studentId &&
        (c.type || 'kosakata') === 'kosakata' &&
        c.hanzi.trim() === result.hanzi.trim()
    );
  }, [db.flashcards, ctx.studentId, result]);

  const handleFileSelected = async (file?: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setResult(null);
    try {
      const processed = await compressImageToJpegBase64(file);
      setPreviewUrl(processed.dataUrl);
      setImageBase64(processed.base64);
      setMimeType(processed.mimeType);
      setImageSizeKB(processed.sizeKB);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto yang dipilih.');
    }
  };

  const clearPhoto = React.useCallback(() => {
    setPreviewUrl('');
    setImageBase64('');
    setImageSizeKB(0);
    clearDraft();
    setErrorMsg(null);
    setErrorNeedsConsentAction(false);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }, [cameraInputRef, clearDraft, galleryInputRef, setPreviewUrl]);

  React.useEffect(() => {
    clearTriggerRef.current = clearPhoto;
    return () => {
      clearTriggerRef.current = null;
    };
  }, [clearPhoto, clearTriggerRef]);

  const handleAnalyze = async (overrideHint?: string) => {
    const effectiveHint = (overrideHint ?? hintLabel).trim();
    if (!imageBase64 && !effectiveHint) {
      setErrorMsg('Ambil foto benda terlebih dahulu atau pilih contoh benda.');
      return;
    }
    const isDeviceOffline =
      connectivity !== 'online' || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (isDeviceOffline) {
      try {
        await queueOfflineVision({
          studentId: ctx.studentId,
          pseudonymId: ctx.pseudonymId,
          classId: ctx.classId,
          hskLevel: ctx.hskLevel,
          imageBase64,
          mimeType,
          hintLabel: effectiveHint || undefined,
        });
        showToast('Offline: foto diantrekan (< 1 MB) dan akan dikenali saat tersambung.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal mengantrekan foto offline.');
      }
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);
    setErrorNeedsConsentAction(false);
    try {
      const res = await aiGateway.analyzePhoto(
        {
          classId: ctx.classId,
          pseudonymId: ctx.pseudonymId,
          hskLevel: ctx.hskLevel,
          imageBase64,
          mimeType,
          hintLabel: effectiveHint || undefined,
        },
        { studentId: ctx.studentId }
      );
      setResult(res.data);
      if (res.data.fallbackUsed) {
        showToast('Menampilkan pengenalan contoh cepat.');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mengenali benda pada foto.';
      const isConsentOrAccess =
        (err instanceof AiGatewayError &&
          (err.httpStatus === 403 ||
            (err.code === 'unapproved_mode' &&
              err.httpStatus !== 503 &&
              err.httpStatus !== 401 &&
              /kelas|aktif|persetujuan|izin|anggota/i.test(err.message)))) ||
        /belum diaktifkan oleh pengajar|bukan anggota aktif|persetujuan/i.test(message);
      setErrorMsg(message);
      setErrorNeedsConsentAction(isConsentOrAccess);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeSimulation = async (overrideHint?: string) => {
    const effectiveHint = (overrideHint ?? hintLabel).trim();
    if (!imageBase64 && !effectiveHint) {
      setErrorMsg('Ambil foto benda terlebih dahulu atau pilih contoh benda.');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await runSimulatedVisionAnalysis(
        {
          classId: ctx.classId,
          pseudonymId: ctx.pseudonymId,
          hskLevel: ctx.hskLevel,
          imageBase64,
          mimeType,
          hintLabel: effectiveHint || undefined,
        },
        { teacherId: ctx.studentId }
      );
      setResult(res.data);
      showToast('Hasil pengenalan simulasi ditampilkan (tanpa kuota Gemini).');
    } finally {
      setAnalyzing(false);
    }
  };

  const speakWordAndExample = (out: AiVisionOutput) => {
    const exText = out.exampleSentence?.hanzi?.trim();
    void speakChineseText(out.hanzi, {
      rate: 0.85,
      onEnd: () => {
        if (exText) {
          void speakChineseText(exText, { rate: 0.85, silent: true });
        }
      },
    });
  };

  const saveWordToFlashcard = (out: AiVisionOutput) => {
    const exampleStr = out.exampleSentence?.hanzi
      ? `${out.exampleSentence.hanzi}${out.exampleSentence.meaningId ? ` (${out.exampleSentence.meaningId})` : ''}`
      : undefined;
    dbActions.addFlashcard({
      studentId: ctx.studentId,
      type: 'kosakata',
      hanzi: out.hanzi,
      pinyin: out.pinyin,
      meaning: out.meaningId,
      example: exampleStr,
      sourceLabel: 'Foto Kata (AI)',
      tags: out.categoryTag ? [out.categoryTag] : undefined,
    });
    clearDraft({ keepValue: true });
    showToast(`"${out.hanzi}" disimpan ke Flashcard Kosakata.`);
  };

  return (
    <div className="space-y-4">
      {demoMode && (
        <div className="p-3 rounded-xl bg-warning-soft border border-warning-border text-xs text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px] text-warning shrink-0">science</span>
          <span>Mode demo: hasil contoh, bukan dari AI</span>
        </div>
      )}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AiBadge label="Foto Kata" variant="subtle" />
            {draftRestored && (hintLabel || result) && (
              <span className="text-xs text-ink-muted">Tersimpan otomatis</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(previewUrl || hintLabel || result) && (
              <Button size="sm" variant="ghost" icon="refresh" onClick={clearPhoto}>
                Mulai Baru
              </Button>
            )}
            <span className="text-xs text-ink-muted tabular-nums">
              {imageSizeKB > 0 ? `${imageSizeKB} KB · ` : ''}
              Sisa {remainingQuota}/{STUDENT_DAILY_LIMITS.fotoKata} hari ini
            </span>
          </div>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
        />

        {previewUrl ? (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden border border-line bg-canvas flex items-center justify-center max-h-72">
              <img
                src={previewUrl}
                alt="Pratinjau benda yang difoto"
                className="max-h-72 w-auto object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" icon="close" onClick={clearPhoto}>
                Hapus Foto
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line-strong bg-canvas p-5 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[24px]">photo_camera</span>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">Arahkan kamera ke satu benda utama</p>
              <p className="text-xs text-ink-muted">
                Contoh: gelas, botol minum, buku, buah, atau alat tulis untuk belajar kata Mandarinnya.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Button icon="photo_camera" onClick={() => cameraInputRef.current?.click()}>
                Ambil Foto
              </Button>
              <Button
                variant="secondary"
                icon="photo_library"
                onClick={() => galleryInputRef.current?.click()}
              >
                Pilih dari Galeri
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <label className="text-xs font-medium text-ink block" htmlFor="foto-hint-input">
            Petunjuk Benda (Opsional)
          </label>
          <Input
            id="foto-hint-input"
            value={hintLabel}
            onChange={(e) => setHintLabel(e.target.value)}
            placeholder="Misal: gelas kopi, buku catatan, atau apel"
          />
          {!previewUrl && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs text-ink-subtle mr-1">Contoh cepat:</span>
              {QUICK_SAMPLE_HINTS.map((sample) => (
                <button
                  key={sample.hint}
                  type="button"
                  onClick={() => setHintLabel(sample.hint)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-canvas border border-line text-xs text-ink hover:border-primary cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-canvas border border-line text-xs text-ink-muted flex items-start gap-2">
          <span className="material-symbols-outlined text-[16px] text-primary shrink-0 mt-0.5">shield_lock</span>
          <span>
            Foto dikompresi otomatis (maks. 1024px) hanya untuk analisis sesaat dan tidak disimpan di server. Hindari wajah atau kartu identitas.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            icon="science"
            disabled={analyzing || (!imageBase64 && !hintLabel.trim())}
            onClick={() => void handleAnalyzeSimulation()}
          >
            {analyzing ? 'Memproses...' : 'Identifikasi Simulasi'}
          </Button>
          <Button
            icon="auto_awesome"
            disabled={analyzing || (!imageBase64 && !hintLabel.trim())}
            onClick={() => void handleAnalyze()}
          >
            {analyzing
              ? 'Mengenali Benda...'
              : connectivity !== 'online'
              ? 'Antrekan Foto (Offline)'
              : 'Identifikasi Gemini AI'}
          </Button>
        </div>

        {pendingVisionCount > 0 && (
          <p className="text-xs text-warning font-medium">
            {pendingVisionCount} foto menunggu koneksi untuk dikenali otomatis saat online.
          </p>
        )}
      </Card>

      {errorMsg && (
        <Card padding="md" className="bg-danger-soft border-danger-border text-danger text-xs font-medium space-y-2">
          <p>{errorMsg}</p>
          {errorNeedsConsentAction && (
            <div>
              <Button
                size="sm"
                variant="secondary"
                icon="verified_user"
                onClick={() => navigate('/siswa/pengaturan')}
              >
                Periksa Persetujuan
              </Button>
            </div>
          )}
        </Card>
      )}

      {result && result.refused && (
        <Card padding="md" className="bg-warning-soft border-warning-border space-y-2.5">
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-warning shrink-0">gpp_maybe</span>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">Foto Tidak Diproses</h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Foto ini tidak bisa diproses. Coba foto benda lain.
              </p>
            </div>
          </div>
          <Button size="sm" variant="secondary" icon="photo_camera" onClick={clearPhoto}>
            Ambil Foto Benda Lain
          </Button>
        </Card>
      )}

      {result && !result.refused && (
        <Card padding="md" className="space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-chinese text-2xl font-semibold text-ink">{result.hanzi}</span>
                <span className="text-sm font-medium text-primary">{result.pinyin}</span>
              </div>
              <p className="text-sm font-semibold text-ink">{result.meaningId}</p>
              {(result.partOfSpeech || result.measureWord || result.categoryTag) && (
                <p className="text-xs text-ink-muted">
                  {[result.partOfSpeech, result.measureWord, result.categoryTag].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            {result.confidence < 0.5 ? (
              <Badge tone="warning">Perkiraan AI</Badge>
            ) : (
              <Badge tone="success">{Math.round(result.confidence * 100)}% cocok</Badge>
            )}
          </div>

          {result.exampleSentence?.hanzi && (
            <div className="p-3 rounded-xl bg-canvas border border-line space-y-0.5 text-xs">
              <p className="font-chinese text-sm text-ink">{result.exampleSentence.hanzi}</p>
              {result.exampleSentence.pinyin && <p className="text-ink-muted">{result.exampleSentence.pinyin}</p>}
              {result.exampleSentence.meaningId && <p className="text-ink-subtle">{result.exampleSentence.meaningId}</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              size="sm"
              variant="secondary"
              icon="volume_up"
              onClick={() => speakWordAndExample(result)}
            >
              Ucapkan
            </Button>
            <Button
              size="sm"
              variant={isSaved ? 'ghost' : 'primary'}
              icon={isSaved ? 'check' : 'style'}
              disabled={isSaved}
              onClick={() => saveWordToFlashcard(result)}
            >
              {isSaved ? 'Tersimpan di Flashcard' : 'Simpan ke Flashcard'}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};

export const SiswaFotoKataScreen: React.FC = () => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const clearTriggerRef = useRef<(() => void) | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [hasResult, setHasResult] = useState<boolean>(false);

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-10">
      <PageHeader
        title="Foto Kata (AI)"
        subtitle="Foto satu benda di sekitarmu untuk mengetahui kosakata Mandarin dan menyimpannya ke Flashcard Kosakata."
        actions={
          previewUrl || hasResult ? (
            <Button
              size="sm"
              variant="secondary"
              icon="photo_camera"
              onClick={() => {
                clearTriggerRef.current?.();
                cameraInputRef.current?.click();
              }}
            >
              Foto Ulang
            </Button>
          ) : undefined
        }
      />
      <StudentAiGate feature="fotoKata" featureTitle="Foto Kata (AI)">
        {(ctx) => (
          <FotoKataInner
            ctx={ctx}
            cameraInputRef={cameraInputRef}
            galleryInputRef={galleryInputRef}
            previewUrl={previewUrl}
            setPreviewUrl={setPreviewUrl}
            onHasResultChange={setHasResult}
            clearTriggerRef={clearTriggerRef}
          />
        )}
      </StudentAiGate>
    </div>
  );
};
