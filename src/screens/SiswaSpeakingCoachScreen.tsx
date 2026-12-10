import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { StickyActionBar } from '../components/mobile/ActionBars';
import { BottomSheet } from '../components/mobile/BottomSheet';
import { Button, Card, PageHeader } from '../components/ui';
import { StudentAiGate, type StudentAiContextValue } from '../components/ai/StudentAiGate';
import { AiBadge } from '../components/ai/AiTransparencySheet';
import { SpeakingResultCard } from '../components/speaking/SpeakingResultCard';
import {
  blobToBase64,
  buildSpeakingRecordPayload,
  SpeakingHistoryCard,
  SpeakingPermissionSheet,
  SpeakingTargetPickerFields,
} from '../components/speaking/SpeakingCoachExtras';
import { aiGateway, runSimulatedSpeechAnalysis, type AiSpeechOutput } from '../services/ai';
import { createUniqueId } from '../lib/id';
import { useConnectivity } from '../lib/sync/connectivity';
import { queueOfflineSpeaking, useOfflineAiQueue } from '../lib/sync/offlineAiQueue';
import { dbActions, useDb } from '../store/db';
import { useMedia } from '../store/live';
import { pickSupportedRecorderMimeType, speakChineseText, stopChineseAudio } from '../utils/chineseAudio';
import { showToast } from '../utils/toast';
import { usePersistentDraft } from '../hooks/usePersistentDraft';

interface SpeakingCoachDraft {
  targetText: string;
  targetPinyin: string;
  result: AiSpeechOutput | null;
}

const SpeakingCoachInner: React.FC<{ ctx: StudentAiContextValue }> = ({ ctx }) => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const media = useMedia();
  const { db } = useDb();

  const [draft, setDraft, { restored: draftRestored, clearDraft }] =
    usePersistentDraft<SpeakingCoachDraft>(
      'speaking-coach',
      {
        targetText: searchParams.get('text') || '',
        targetPinyin: searchParams.get('pinyin') || '',
        result: null,
      },
      { userId: ctx.studentId }
    );
  const { targetText, targetPinyin, result } = draft;
  const setTargetText = (v: string) => setDraft((d) => ({ ...d, targetText: v }));
  const setTargetPinyin = (v: string) => setDraft((d) => ({ ...d, targetPinyin: v }));
  const setResult = (v: AiSpeechOutput | null) => setDraft((d) => ({ ...d, result: v }));

  const [saveAudioForTeacher, setSaveAudioForTeacher] = useState(false);
  const [permissionSheetOpen, setPermissionSheetOpen] = useState(false);
  const [micAllowed, setMicAllowed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(20);
  const [waveBars, setWaveBars] = useState<number[]>(() => Array(18).fill(14));
  const [analyzing, setAnalyzing] = useState(false);
  const [mobileResultOpen, setMobileResultOpen] = useState(false);
  const [requestedReview, setRequestedReview] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string>('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const connectivity = useConnectivity();
  const offlineQueue = useOfflineAiQueue();
  const pendingSpeakingCount = offlineQueue.filter((q) => q.type === 'speaking').length;

  const lessonPrompts = useMemo(() => {
    const list: Array<{ id: string; label: string; text: string; pinyin: string }> = [];
    (db.lessonPlans || [])
      .filter((lp) => lp.status === 'approved' && (!lp.classId || lp.classId === ctx.classId))
      .slice(0, 6)
      .forEach((lp) => {
        (lp.vocabulary || []).slice(0, 3).forEach((v, idx) => {
          if (v.hanzi) {
            list.push({
              id: `${lp.id}-v-${idx}`,
              label: `${lp.title}: ${v.hanzi}`,
              text: v.hanzi,
              pinyin: v.pinyin || '',
            });
          }
        });
      });
    return list;
  }, [db.lessonPlans, ctx.classId]);

  useEffect(() => {
    const qText = searchParams.get('text');
    const qPin = searchParams.get('pinyin');
    if (qText || qPin) {
      setDraft((d) => ({
        ...d,
        ...(qText ? { targetText: qText, result: null } : {}),
        ...(qPin ? { targetPinyin: qPin } : {}),
      }));
    }
  }, [searchParams, setDraft]);

  useEffect(() => {
    return () => {
      stopChineseAudio();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  const recentHistory = useMemo(
    () => (db.speakingRecords || []).filter((r) => r.studentId === ctx.studentId).slice(0, 6),
    [db.speakingRecords, ctx.studentId]
  );

  const speakModel = () => {
    if (!targetText.trim()) return;
    void speakChineseText(targetText, { rate: 0.85 });
  };

  const cleanupVisualizer = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setWaveBars(Array(18).fill(14));
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    cleanupVisualizer();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startVisualizer = (stream: MediaStream) => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const audioCtx = new Ctx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      const tickWave = () => {
        analyser.getByteFrequencyData(buffer);
        const bars = Array.from({ length: 18 }, (_, i) => {
          const val = buffer[i % buffer.length] || 0;
          return Math.max(12, Math.min(100, Math.round((val / 255) * 100)));
        });
        setWaveBars(bars);
        rafRef.current = requestAnimationFrame(tickWave);
      };
      rafRef.current = requestAnimationFrame(tickWave);
    } catch {}
  };

  const beginRecording = async () => {
    setErrorMsg(null);
    setResult(null);
    setRequestedReview(false);
    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
      setAudioPreviewUrl('');
    }
    setAudioBlob(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicAllowed(true);
      const supportedMime = pickSupportedRecorderMimeType();
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        cleanupVisualizer();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || supportedMime || 'audio/webm',
        });
        setAudioBlob(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
      };
      recorderRef.current = recorder;
      recorder.start();
      startVisualizer(stream);
      setRecording(true);
      setSecondsLeft(20);
      timerRef.current = window.setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            stopRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('Izin mikrofon ditolak atau tidak tersedia. Gunakan mode teks di bawah.');
    }
  };

  const handleRecordTrigger = () => {
    if (!micAllowed) {
      setPermissionSheetOpen(true);
      return;
    }
    void beginRecording();
  };

  const analyzeRecordedBlob = async (blob: Blob) => {
    const isDeviceOffline =
      connectivity !== 'online' || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (isDeviceOffline) {
      setErrorMsg(null);
      try {
        await queueOfflineSpeaking({
          studentId: ctx.studentId,
          pseudonymId: ctx.pseudonymId,
          classId: ctx.classId,
          hskLevel: ctx.hskLevel,
          targetText,
          targetPinyin,
          audioBlob: blob,
        });
        showToast('Offline: rekaman (< 1 MB) diantrekan untuk dinilai saat online.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal mengantrekan rekaman.');
      }
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);
    setRequestedReview(false);
    try {
      const base64 = await blobToBase64(blob);
      const res = await aiGateway.analyzeSpeech(
        {
          classId: ctx.classId,
          pseudonymId: ctx.pseudonymId,
          hskLevel: ctx.hskLevel,
          targetText,
          targetPinyin,
          mimeType: blob.type || 'audio/webm',
          audioBase64: base64,
        },
        { studentId: ctx.studentId }
      );

      let audioMediaKey: string | undefined;
      let audioExpiresAtMs: number | undefined;
      if (saveAudioForTeacher) {
        audioExpiresAtMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
        audioMediaKey = `speaking/${ctx.classId}/${createUniqueId('spk')}.webm`;
        await media.put(audioMediaKey, blob, {
          contentType: blob.type || 'audio/webm',
          size: blob.size,
          ownerId: ctx.studentId,
          createdAtMs: Date.now(),
          expiresAtMs: audioExpiresAtMs,
          recordType: 'speaking',
        });
      }

      dbActions.saveSpeakingPracticeRecord(
        buildSpeakingRecordPayload({
          studentId: ctx.studentId,
          pseudonymId: ctx.pseudonymId,
          classId: ctx.classId,
          targetText,
          targetPinyin,
          speech: res.data,
          audioMediaKey,
          audioExpiresAtMs,
          requestedTeacherReview: saveAudioForTeacher,
        })
      );

      setResult(res.data);
      setMobileResultOpen(true);
      if (res.data.fallbackUsed) {
        showToast('Analisis memakan waktu lebih lama; menampilkan hasil panduan cepat.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menganalisis pelafalan.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeSimulation = async () => {
    if (!targetText.trim()) {
      setErrorMsg('Isi kalimat atau kata Mandarin terlebih dahulu.');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    setRequestedReview(false);
    try {
      const res = await runSimulatedSpeechAnalysis(
        {
          classId: ctx.classId,
          pseudonymId: ctx.pseudonymId,
          hskLevel: ctx.hskLevel,
          targetText,
          targetPinyin,
          mimeType: 'audio/webm',
          audioBase64: '',
        },
        { teacherId: ctx.studentId }
      );
      dbActions.saveSpeakingPracticeRecord(
        buildSpeakingRecordPayload({
          studentId: ctx.studentId,
          pseudonymId: ctx.pseudonymId,
          classId: ctx.classId,
          targetText,
          targetPinyin,
          speech: res.data,
          requestedTeacherReview: saveAudioForTeacher,
        })
      );
      setResult(res.data);
      setMobileResultOpen(true);
      showToast('Hasil simulasi pelafalan siap dipresentasikan (tanpa kuota Gemini).');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleListenPractice = () => {
    if (!targetText.trim()) {
      showToast('Isi kalimat atau kata Mandarin terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    speakModel();
    showToast('Memutar pelafalan contoh untuk latihan mandiri.');
  };

  const handleRequestTeacherListen = async () => {
    let audioMediaKey: string | undefined;
    let audioExpiresAtMs: number | undefined;
    if (audioBlob) {
      audioExpiresAtMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
      audioMediaKey = `speaking/${ctx.classId}/${createUniqueId('spk')}.webm`;
      await media.put(audioMediaKey, audioBlob, {
        contentType: audioBlob.type || 'audio/webm',
        size: audioBlob.size,
        ownerId: ctx.studentId,
        createdAtMs: Date.now(),
        expiresAtMs: audioExpiresAtMs,
        recordType: 'speaking',
      }).catch(() => {});
    }

    if (result) {
      dbActions.saveSpeakingPracticeRecord(
        buildSpeakingRecordPayload({
          studentId: ctx.studentId,
          pseudonymId: ctx.pseudonymId,
          classId: ctx.classId,
          targetText,
          targetPinyin,
          speech: result,
          audioMediaKey,
          audioExpiresAtMs,
          requestedTeacherReview: true,
        })
      );
    }

    dbActions.sendChatMessage({
      threadId: ctx.studentId,
      senderRole: 'siswa',
      senderId: ctx.studentId,
      type: 'text',
      text: `Laoshi, boleh bantu dengarkan pelafalan saya untuk kalimat "${targetText}" (${targetPinyin})? Perkiraan AI masih belum pasti.`,
    });
    setRequestedReview(true);
    showToast('Permintaan tinjauan Laoshi dikirim.');
    navigate('/siswa/chat');
  };

  const handleResetDraft = () => {
    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
      setAudioPreviewUrl('');
    }
    setAudioBlob(null);
    setErrorMsg(null);
    setRequestedReview(false);
    clearDraft();
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AiBadge label="AI Speaking Coach · Latihan" variant="subtle" />
            {draftRestored && (targetText || result) && (
              <span className="text-xs text-ink-muted">Tersimpan otomatis</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(targetText || result) && (
              <Button size="sm" variant="ghost" icon="refresh" onClick={handleResetDraft}>
                Mulai Baru
              </Button>
            )}
            <Button size="sm" variant="secondary" icon="volume_up" onClick={speakModel}>
              Dengar Contoh
            </Button>
          </div>
        </div>

        <SpeakingTargetPickerFields
          targetText={targetText}
          setTargetText={setTargetText}
          targetPinyin={targetPinyin}
          setTargetPinyin={setTargetPinyin}
          lessonPrompts={lessonPrompts}
        />

        {recording && (
          <div className="p-3 rounded-xl bg-canvas border border-primary-border space-y-2" aria-live="polite">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-primary">Merekam suara...</span>
              <span className="font-semibold tabular-nums text-ink">{secondsLeft} dtk tersisa</span>
            </div>
            <div className="h-10 flex items-center justify-between gap-1 px-1">
              {waveBars.map((level, idx) => (
                <span
                  key={idx}
                  className="flex-1 rounded-sm bg-primary transition-all duration-75"
                  style={{ height: `${level}%` }}
                />
              ))}
            </div>
          </div>
        )}

        {audioPreviewUrl && !recording && (
          <div className="p-3 rounded-xl bg-canvas border border-line space-y-2.5">
            <p className="text-xs font-medium text-ink">Pratinjau Rekaman Anda:</p>
            <audio controls src={audioPreviewUrl} className="w-full h-10" />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                icon="auto_awesome"
                disabled={analyzing || !audioBlob}
                onClick={() => audioBlob && void analyzeRecordedBlob(audioBlob)}
              >
                {analyzing
                  ? 'Menganalisis...'
                  : connectivity !== 'online'
                  ? 'Antrekan untuk dinilai saat online'
                  : 'Kirim Gemini AI'}
              </Button>
              <Button size="sm" variant="secondary" icon="refresh" onClick={handleRecordTrigger}>
                Rekam Ulang
              </Button>
            </div>
            {pendingSpeakingCount > 0 && (
              <p className="text-xs text-warning font-medium">
                {pendingSpeakingCount} rekaman menunggu koneksi untuk dinilai otomatis.
              </p>
            )}
          </div>
        )}

        <label className="inline-flex items-start gap-2 text-xs text-ink-muted cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={saveAudioForTeacher}
            onChange={(e) => setSaveAudioForTeacher(e.target.checked)}
            className="w-4 h-4 mt-0.5 accent-primary"
          />
          <span>
            Simpan rekaman untuk review Laoshi (bawaan mati; otomatis terhapus setelah 30 hari).
          </span>
        </label>

        <div className="hidden lg:flex flex-wrap items-center gap-2.5 pt-1">
          {!recording ? (
            <Button icon="mic" disabled={analyzing || !targetText.trim()} onClick={handleRecordTrigger}>
              {analyzing ? 'Menganalisis...' : 'Rekam & Cek Gemini AI'}
            </Button>
          ) : (
            <Button variant="secondary" icon="stop" onClick={stopRecording}>
              Hentikan Rekaman ({secondsLeft} dtk)
            </Button>
          )}
          <Button
            variant="secondary"
            icon="science"
            disabled={analyzing || recording || !targetText.trim()}
            onClick={() => void handleAnalyzeSimulation()}
          >
            Simulasi Analisis AI
          </Button>
        </div>
      </Card>

      {errorMsg && (
        <Card padding="md" className="bg-danger-soft border-danger-border flex flex-wrap items-center justify-between gap-2 text-danger text-xs font-medium">
          <span>{errorMsg}</span>
          <Button size="sm" variant="secondary" onClick={handleListenPractice}>
            Putar Contoh Audio
          </Button>
        </Card>
      )}

      {result && (
        <div className="hidden lg:block">
          <SpeakingResultCard
            result={result}
            requestedReview={requestedReview}
            onRequestTeacherReview={() => void handleRequestTeacherListen()}
          />
        </div>
      )}

      {result && (
        <div className="lg:hidden">
          <Button
            variant="secondary"
            fullWidth
            icon="analytics"
            onClick={() => setMobileResultOpen(true)}
          >
            Lihat Hasil Penilaian AI
          </Button>
        </div>
      )}

      <SpeakingHistoryCard records={recentHistory} />

      <StickyActionBar className="lg:hidden justify-between gap-2">
        {!recording ? (
          <Button
            className="flex-1"
            icon="mic"
            disabled={analyzing || !targetText.trim()}
            onClick={handleRecordTrigger}
          >
            {analyzing ? 'Proses...' : audioBlob ? 'Rekam Ulang' : 'Rekam Gemini'}
          </Button>
        ) : (
          <Button className="flex-1" variant="secondary" icon="stop" onClick={stopRecording}>
            Stop ({secondsLeft} dtk)
          </Button>
        )}
        {audioBlob && !recording ? (
          <Button
            icon="auto_awesome"
            disabled={analyzing}
            onClick={() => void analyzeRecordedBlob(audioBlob)}
          >
            Gemini AI
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            icon="science"
            disabled={analyzing || recording || !targetText.trim()}
            onClick={() => void handleAnalyzeSimulation()}
          >
            Simulasi
          </Button>
        )}
      </StickyActionBar>

      <SpeakingPermissionSheet
        isOpen={permissionSheetOpen}
        onClose={() => setPermissionSheetOpen(false)}
        onUseTextMode={() => {
          setPermissionSheetOpen(false);
          handleListenPractice();
        }}
        onAllowAndRecord={() => {
          setPermissionSheetOpen(false);
          void beginRecording();
        }}
      />

      <BottomSheet isOpen={mobileResultOpen && Boolean(result)} onClose={() => setMobileResultOpen(false)} title="Hasil Analisis Pelafalan">
        {result && (
          <SpeakingResultCard result={result} requestedReview={requestedReview} onRequestTeacherReview={() => void handleRequestTeacherListen()} />
        )}
      </BottomSheet>
    </div>
  );
};

export const SiswaSpeakingCoachScreen: React.FC = () => (
  <div className="max-w-2xl mx-auto space-y-4 pb-10">
    <PageHeader
      title="AI Speaking Coach"
      subtitle="Latih nada dan pelafalan bahasa Mandarin secara mandiri dengan umpan balik perkiraan."
    />
    <StudentAiGate feature="speakingCoach" featureTitle="AI Speaking Coach">
      {(ctx) => <SpeakingCoachInner ctx={ctx} />}
    </StudentAiGate>
  </div>
);
