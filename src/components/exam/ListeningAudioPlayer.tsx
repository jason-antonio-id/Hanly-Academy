import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QuizAudioAttachment } from '../../types';
import { downloadPrivateFileBlob } from '../../lib/supabase/repos/storageRepo';
import { isUseServerTtsEnabled } from '../../services/ai/health';
import {
  connectElementToBoostedAudio,
  fetchChineseTtsBlobUrl,
  getAudioGain,
  hasMandarinVoiceAvailable,
  setAudioGain,
  speakChineseText,
  stopChineseAudio,
  subscribeAudioGain,
  subscribeVoicesChanged,
} from '../../utils/chineseAudio';
import { showToast } from '../../utils/toast';

interface ListeningAudioPlayerProps {
  questionKey: string | number;
  audioAttachment?: QuizAudioAttachment;
  ttsText?: string;
  maxReplay?: number;
  usedReplay?: number;
  onConsumeReplay?: () => void;
  title?: string;
  externalPlaySignal?: number;
  onPlaybackStateChange?: (state: 'idle' | 'loading' | 'playing') => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25] as const;

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function estimateTtsDurationSec(text: string): number {
  const clean = text.trim();
  if (!clean) return 4;
  const cjkCount = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  const pauseCount = (clean.match(/[，。！？,.!?;；、]/g) || []).length;
  const nonCjkLen = clean.replace(/[\u4e00-\u9fff\s，。！？,.!?;；、]/g, '').length;
  const est = cjkCount * 0.34 + (nonCjkLen / 5) * 0.4 + pauseCount * 0.25;
  return Math.max(4, Math.round(est * 10) / 10);
}

export const ListeningAudioPlayer: React.FC<ListeningAudioPlayerProps> = ({
  questionKey,
  audioAttachment,
  ttsText = '',
  maxReplay = 0,
  usedReplay = 0,
  onConsumeReplay,
  title,
  externalPlaySignal = 0,
  onPlaybackStateChange,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [hasActiveSession, setHasActiveSession] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number>(0);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [audioGain, setAudioGainState] = useState<number>(() => getAudioGain());
  const [hasMandarinVoice, setHasMandarinVoice] = useState<boolean>(() => hasMandarinVoiceAvailable());

  const isScrubbingRef = useRef<boolean>(false);
  const latestScrubRef = useRef<number>(0);
  const ttsTimerRef = useRef<number | null>(null);
  const ttsBaseTimeRef = useRef<number>(0);
  const ttsStartPerfRef = useRef<number>(0);
  const ttsPlayingRef = useRef<boolean>(false);
  const prevExternalSignalRef = useRef<number>(externalPlaySignal);
  const pendingTtsFetchRef = useRef<Promise<string | null> | null>(null);

  const cleanTts = useMemo(() => ttsText.trim(), [ttsText]);
  const estimatedTtsDuration = useMemo(() => estimateTtsDurationSec(cleanTts), [cleanTts]);
  const isBlobMode = Boolean(blobUrl);
  const effectiveDuration = isBlobMode
    ? audioDuration > 0 && Number.isFinite(audioDuration)
      ? audioDuration
      : audioAttachment?.durationSec || estimatedTtsDuration
    : estimatedTtsDuration;

  useEffect(() => {
    const unsubGain = subscribeAudioGain(setAudioGainState);
    const unsubVoices = subscribeVoicesChanged(() => {
      setHasMandarinVoice(hasMandarinVoiceAvailable());
    });
    return () => {
      unsubGain();
      unsubVoices();
    };
  }, []);

  useEffect(() => {
    onPlaybackStateChange?.(isLoadingAudio ? 'loading' : isPlaying ? 'playing' : 'idle');
  }, [isLoadingAudio, isPlaying, onPlaybackStateChange]);

  const stopTtsEngine = useCallback(() => {
    if (ttsTimerRef.current !== null) {
      window.clearInterval(ttsTimerRef.current);
      ttsTimerRef.current = null;
    }
    ttsPlayingRef.current = false;
    stopChineseAudio();
  }, []);

  // Reset state cleanly whenever switching questions
  useEffect(() => {
    stopTtsEngine();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setIsLoadingAudio(false);
    setHasActiveSession(false);
    setCurrentTime(0);
    setScrubTime(0);
    setAudioDuration(audioAttachment?.durationSec || 0);
    isScrubbingRef.current = false;
    setIsScrubbing(false);
  }, [questionKey, audioAttachment?.blobKey, audioAttachment?.durationSec, stopTtsEngine]);

  // Load blob URL for uploaded audio; only preload server TTS when VITE_USE_SERVER_TTS=true
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setBlobUrl(null);

    if (audioAttachment?.blobKey) {
      setIsLoadingAudio(true);
      pendingTtsFetchRef.current = null;
      downloadPrivateFileBlob(audioAttachment.blobKey, audioAttachment.name, 'materials')
        .then((blob) => {
          if (!active || !blob) return;
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsLoadingAudio(false);
        });
    } else if (cleanTts && isUseServerTtsEnabled()) {
      const fetchPromise = fetchChineseTtsBlobUrl(cleanTts);
      pendingTtsFetchRef.current = fetchPromise;
      void fetchPromise.then((ttsUrl) => {
        if (!active || !ttsUrl) return;
        setBlobUrl(ttsUrl);
      });
    } else {
      pendingTtsFetchRef.current = null;
    }

    return () => {
      active = false;
      pendingTtsFetchRef.current = null;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [questionKey, audioAttachment?.blobKey, audioAttachment?.name, cleanTts]);

  useEffect(() => {
    return () => {
      stopTtsEngine();
    };
  }, [stopTtsEngine]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, blobUrl]);

  const startTtsFrom = useCallback(
    (startSec: number, durSec: number, rate: number) => {
      stopTtsEngine();
      const clampedStart = Math.max(0, Math.min(durSec, startSec));
      const ratio = durSec > 0 ? Math.min(0.95, clampedStart / durSec) : 0;

      setCurrentTime(clampedStart);
      ttsBaseTimeRef.current = clampedStart;
      ttsStartPerfRef.current = performance.now();
      ttsPlayingRef.current = true;
      setIsPlaying(true);

      if (cleanTts) {
        const startIdx = Math.min(cleanTts.length - 1, Math.floor(ratio * cleanTts.length));
        const sliceText = cleanTts.slice(Math.max(0, startIdx)) || cleanTts;
        void speakChineseText(sliceText, {
          rate: Math.max(0.75, Math.min(1.25, 0.9 * rate)),
          onEnd: () => {
            if (!ttsPlayingRef.current) return;
            stopTtsEngine();
            setIsPlaying(false);
            setHasActiveSession(false);
            setCurrentTime(0);
          },
          onError: () => {
            if (!ttsPlayingRef.current) return;
            stopTtsEngine();
            setIsPlaying(false);
          },
        });
      }

      ttsTimerRef.current = window.setInterval(() => {
        if (!ttsPlayingRef.current) return;
        const elapsed = ((performance.now() - ttsStartPerfRef.current) / 1000) * rate;
        const nextPos = ttsBaseTimeRef.current + elapsed;
        if (nextPos >= durSec) {
          stopTtsEngine();
          setIsPlaying(false);
          setHasActiveSession(false);
          setCurrentTime(0);
          return;
        }
        if (!isScrubbingRef.current) {
          setCurrentTime(nextPos);
        }
      }, 50);
    },
    [cleanTts, stopTtsEngine]
  );

  const isLimitBlocked = maxReplay > 0 && usedReplay >= maxReplay && !hasActiveSession && !isPlaying;

  const handleTogglePlay = useCallback(async () => {
    if (isPlaying) {
      if (isBlobMode && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        const elapsed = ((performance.now() - ttsStartPerfRef.current) / 1000) * playbackRate;
        const pausedPos = Math.min(effectiveDuration, ttsBaseTimeRef.current + elapsed);
        stopTtsEngine();
        setCurrentTime(pausedPos);
        setIsPlaying(false);
      }
      return;
    }

    if (isLimitBlocked) {
      showToast(`Batas putar audio (${maxReplay}x) untuk soal ini sudah habis.`);
      return;
    }

    if (!hasActiveSession) {
      onConsumeReplay?.();
      setHasActiveSession(true);
    }

    const startPos = currentTime >= effectiveDuration - 0.15 ? 0 : currentTime;

    // Fast synchronous path for built-in Web Speech API when no uploaded audio blob & no server TTS opt-in
    if (!blobUrl && (!isUseServerTtsEnabled() || audioAttachment?.blobKey)) {
      if (!audioAttachment?.blobKey) {
        if (!cleanTts) {
          showToast('Audio belum tersedia untuk soal ini.');
          return;
        }
        startTtsFrom(startPos, estimatedTtsDuration, playbackRate);
        return;
      }
    }

    let resolvedBlobUrl = blobUrl;
    if (!resolvedBlobUrl && cleanTts && !audioAttachment?.blobKey && isUseServerTtsEnabled()) {
      setIsLoadingAudio(true);
      try {
        resolvedBlobUrl = await (pendingTtsFetchRef.current || fetchChineseTtsBlobUrl(cleanTts));
        if (resolvedBlobUrl) {
          setBlobUrl(resolvedBlobUrl);
        }
      } finally {
        setIsLoadingAudio(false);
      }
    }

    if (resolvedBlobUrl && audioRef.current) {
      try {
        connectElementToBoostedAudio(audioRef.current);
        audioRef.current.currentTime = startPos;
        audioRef.current.playbackRate = playbackRate;
        await audioRef.current.play();
        setIsPlaying(true);
        return;
      } catch {
        showToast('Gagal memutar berkas audio. Beralih ke suara sistem.');
      }
    }

    if (!cleanTts) {
      showToast('Audio belum tersedia untuk soal ini.');
      return;
    }
    startTtsFrom(startPos, estimatedTtsDuration, playbackRate);
  }, [
    isPlaying,
    isBlobMode,
    blobUrl,
    audioAttachment?.blobKey,
    isLimitBlocked,
    maxReplay,
    hasActiveSession,
    onConsumeReplay,
    currentTime,
    effectiveDuration,
    playbackRate,
    stopTtsEngine,
    startTtsFrom,
    estimatedTtsDuration,
    cleanTts,
  ]);

  useEffect(() => {
    if (externalPlaySignal !== prevExternalSignalRef.current) {
      prevExternalSignalRef.current = externalPlaySignal;
      void handleTogglePlay();
    }
  }, [externalPlaySignal, handleTogglePlay]);

  const commitSeek = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(effectiveDuration, targetSec));
      isScrubbingRef.current = false;
      setIsScrubbing(false);
      setCurrentTime(clamped);
      setScrubTime(clamped);

      if (isBlobMode && audioRef.current) {
        audioRef.current.currentTime = clamped;
      } else if (isPlaying) {
        startTtsFrom(clamped, effectiveDuration, playbackRate);
      } else {
        ttsBaseTimeRef.current = clamped;
      }
    },
    [effectiveDuration, isBlobMode, isPlaying, playbackRate, startTtsFrom]
  );

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(nextRate);
    if (!isBlobMode && isPlaying) {
      const elapsed = ((performance.now() - ttsStartPerfRef.current) / 1000) * playbackRate;
      const pos = Math.min(effectiveDuration, ttsBaseTimeRef.current + elapsed);
      startTtsFrom(pos, effectiveDuration, nextRate);
    }
  };

  const displayTime = isScrubbing ? scrubTime : currentTime;
  const progressPct =
    effectiveDuration > 0 ? Math.max(0, Math.min(100, (displayTime / effectiveDuration) * 100)) : 0;

  return (
    <div className="p-3.5 sm:p-4 rounded-xl bg-canvas border border-line space-y-2.5">
      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setAudioDuration(d);
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setAudioDuration(d);
          }}
          onTimeUpdate={(e) => {
            if (!isScrubbingRef.current) {
              setCurrentTime(e.currentTarget.currentTime);
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setHasActiveSession(false);
            setCurrentTime(0);
          }}
        />
      )}

      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
            volume_up
          </span>
          <span className="font-medium text-ink truncate">
            {title || audioAttachment?.name || 'Audio Soal Menyimak'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-ink-muted tabular-nums">
            {maxReplay > 0
              ? `Putar ${Math.min(usedReplay, maxReplay)}/${maxReplay}`
              : 'Bebas putar'}
          </span>
          <button
            type="button"
            onClick={handleCycleSpeed}
            aria-label="Kecepatan putar audio"
            className="min-h-[36px] px-2.5 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-primary/50 cursor-pointer tabular-nums tap-press"
          >
            {playbackRate}x
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          disabled={isLimitBlocked || isLoadingAudio}
          aria-label={isPlaying ? 'Berhenti memutar audio' : isLoadingAudio ? 'Memuat audio' : 'Putar audio'}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer tap-press ${
            isLimitBlocked || isLoadingAudio
              ? 'bg-surface-muted text-ink-subtle cursor-not-allowed'
              : 'bg-primary text-surface hover:bg-primary-dark'
          }`}
        >
          <span className={`material-symbols-outlined text-[22px] ${isLoadingAudio ? 'animate-spin' : ''}`}>
            {isLoadingAudio ? 'progress_activity' : isPlaying ? 'stop' : 'play_arrow'}
          </span>
        </button>

        <div className="relative flex-1 min-h-[44px] flex items-center touch-none select-none">
          <div className="w-full h-2 rounded-full bg-surface-muted overflow-hidden relative">
            <div
              className="h-full bg-primary rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-primary border-2 border-surface pointer-events-none transition-transform ${
              isScrubbing ? 'w-5 h-5 scale-110' : 'w-4 h-4'
            }`}
            style={{ left: `${progressPct}%` }}
          />
          <input
            type="range"
            min={0}
            max={Math.max(effectiveDuration, 0.1)}
            step={0.05}
            value={Math.min(displayTime, Math.max(effectiveDuration, 0.1))}
            disabled={isLimitBlocked}
            aria-label="Geser posisi waktu audio"
            onPointerDown={() => {
              if (isLimitBlocked) return;
              isScrubbingRef.current = true;
              setIsScrubbing(true);
              latestScrubRef.current = displayTime;
              setScrubTime(displayTime);
            }}
            onChange={(e) => {
              const next = parseFloat(e.target.value);
              latestScrubRef.current = next;
              setScrubTime(next);
              if (!isScrubbingRef.current) {
                commitSeek(next);
              }
            }}
            onPointerUp={() => {
              if (isScrubbingRef.current) commitSeek(latestScrubRef.current);
            }}
            onPointerCancel={() => {
              if (isScrubbingRef.current) commitSeek(latestScrubRef.current);
            }}
            onKeyUp={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
                commitSeek(parseFloat(e.currentTarget.value));
              }
            }}
            onBlur={() => {
              if (isScrubbingRef.current) commitSeek(latestScrubRef.current);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0"
          />
        </div>

        <span className="text-xs font-medium text-ink tabular-nums shrink-0 min-w-[82px] text-right">
          {formatAudioTime(displayTime)} / {formatAudioTime(effectiveDuration)}
        </span>
      </div>

      {isBlobMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/70">
          <label className="flex items-center gap-2 text-xs text-ink-muted flex-1 min-w-[200px]">
            <span className="material-symbols-outlined text-[16px] text-primary shrink-0">
              graphic_eq
            </span>
            <span className="shrink-0">Penguat suara</span>
            <input
              type="range"
              min={0}
              max={300}
              step={10}
              value={Math.round(audioGain * 100)}
              onChange={(e) => {
                const next = setAudioGain(Number(e.target.value) / 100);
                setAudioGainState(next);
              }}
              aria-label="Penguat volume audio"
              className="flex-1 accent-primary cursor-pointer"
            />
            <span className="font-semibold text-ink tabular-nums w-10 text-right">
              {Math.round(audioGain * 100)}%
            </span>
          </label>
        </div>
      ) : (
        <p className="text-xs text-ink-muted">
          {isLimitBlocked
            ? 'Kesempatan putar untuk soal ini telah habis.'
            : isLoadingAudio
            ? 'Memuat audio soal...'
            : isPlaying
            ? 'Memutar pelafalan Mandarin. Naikkan volume perangkat jika kurang terdengar.'
            : 'Naikkan volume perangkat bila suara sistem terasa pelan.'}
        </p>
      )}

      {!isBlobMode && !hasMandarinVoice && (
        <div className="p-2.5 rounded-lg bg-warning-soft border border-warning-border text-xs text-ink space-y-1">
          <p className="font-semibold text-ink">Suara Bahasa Mandarin (zh-CN) belum terpasang di perangkat</p>
          <p className="text-ink-muted leading-relaxed">
            Android: Setelan &rarr; Manajemen Umum / Aksesibilitas &rarr; Output Teks-ke-ucapan &rarr; Unduh data suara Chinese (Tiongkok). iOS/iPadOS: Pengaturan &rarr; Aksesibilitas &rarr; Konten Lisan &rarr; Suara &rarr; Tionghoa (Daratan).
          </p>
        </div>
      )}
    </div>
  );
};
