import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QuizAudioAttachment } from '../../types';
import { downloadPrivateFileBlob } from '../../lib/supabase/repos/storageRepo';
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

  const isScrubbingRef = useRef<boolean>(false);
  const latestScrubRef = useRef<number>(0);
  const ttsTimerRef = useRef<number | null>(null);
  const ttsBaseTimeRef = useRef<number>(0);
  const ttsStartPerfRef = useRef<number>(0);
  const ttsPlayingRef = useRef<boolean>(false);
  const prevExternalSignalRef = useRef<number>(externalPlaySignal);

  const cleanTts = useMemo(() => ttsText.trim(), [ttsText]);
  const estimatedTtsDuration = useMemo(() => estimateTtsDurationSec(cleanTts), [cleanTts]);
  const isBlobMode = Boolean(blobUrl);
  const effectiveDuration = isBlobMode
    ? audioDuration > 0 && Number.isFinite(audioDuration)
      ? audioDuration
      : audioAttachment?.durationSec || estimatedTtsDuration
    : estimatedTtsDuration;

  const stopTtsEngine = useCallback(() => {
    if (ttsTimerRef.current !== null) {
      window.clearInterval(ttsTimerRef.current);
      ttsTimerRef.current = null;
    }
    ttsPlayingRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Reset state cleanly whenever switching questions
  useEffect(() => {
    stopTtsEngine();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setHasActiveSession(false);
    setCurrentTime(0);
    setScrubTime(0);
    setAudioDuration(audioAttachment?.durationSec || 0);
    isScrubbingRef.current = false;
    setIsScrubbing(false);
  }, [questionKey, audioAttachment?.blobKey, audioAttachment?.durationSec, stopTtsEngine]);

  // Load blob URL for uploaded audio
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setBlobUrl(null);

    if (audioAttachment?.blobKey) {
      downloadPrivateFileBlob(audioAttachment.blobKey, audioAttachment.name, 'materials')
        .then((blob) => {
          if (!active || !blob) return;
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [questionKey, audioAttachment?.blobKey]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopTtsEngine();
    };
  }, [stopTtsEngine]);

  // Sync HTMLAudioElement playbackRate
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

      if (typeof window !== 'undefined' && 'speechSynthesis' in window && cleanTts) {
        const startIdx = Math.min(cleanTts.length - 1, Math.floor(ratio * cleanTts.length));
        const sliceText = cleanTts.slice(Math.max(0, startIdx)) || cleanTts;
        const utterance = new SpeechSynthesisUtterance(sliceText);
        utterance.lang = 'zh-CN';
        utterance.rate = Math.max(0.5, Math.min(1.6, 0.88 * rate));
        utterance.onend = () => {
          if (!ttsPlayingRef.current) return;
          stopTtsEngine();
          setIsPlaying(false);
          setHasActiveSession(false);
          setCurrentTime(0);
        };
        utterance.onerror = () => {
          if (!ttsPlayingRef.current) return;
          stopTtsEngine();
          setIsPlaying(false);
        };
        window.speechSynthesis.speak(utterance);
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

    if (isBlobMode && audioRef.current) {
      try {
        audioRef.current.currentTime = startPos;
        audioRef.current.playbackRate = playbackRate;
        await audioRef.current.play();
        setIsPlaying(true);
      } catch {
        showToast('Gagal memutar berkas audio. Beralih ke suara sistem.');
        startTtsFrom(startPos, estimatedTtsDuration, playbackRate);
      }
      return;
    }

    if (!cleanTts) {
      showToast('Audio belum tersedia untuk soal ini.');
      return;
    }
    startTtsFrom(startPos, estimatedTtsDuration, playbackRate);
  }, [
    isPlaying,
    isBlobMode,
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

  // Trigger toggle from parent top-bar icon if requested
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
            className="min-h-[32px] px-2 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-primary/50 cursor-pointer tabular-nums tap-press"
          >
            {playbackRate}x
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          disabled={isLimitBlocked}
          aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer tap-press ${
            isLimitBlocked
              ? 'bg-surface-muted text-ink-subtle cursor-not-allowed'
              : 'bg-primary text-surface hover:bg-primary-dark'
          }`}
        >
          <span className="material-symbols-outlined text-[22px]">
            {isPlaying ? 'pause' : 'play_arrow'}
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

      <p className="text-xs text-ink-subtle">
        {isLimitBlocked
          ? 'Kesempatan putar untuk soal ini telah habis.'
          : 'Geser ke kiri atau kanan pada garis audio untuk melompat ke menit/detik tertentu.'}
      </p>
    </div>
  );
};
