import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TutorChatMessage } from '../../store/types';
import { Badge, Button } from '../ui';
import { XiaoBaoAvatar } from '../ai/XiaoBaoAvatar';
import {
  CHAT_PAGE_SIZE,
  formatDayDividerLabel,
  isNearBottom,
  parseMarkdownLiteBlocks,
  sliceVisibleMessages,
  toLocalCalendarKey,
} from './aiChatUtils';

export interface ChatErrorState {
  message: string;
}

interface AiChatMessageListProps {
  sessionId?: string;
  role: 'siswa' | 'guru';
  messages: TutorChatMessage[];
  isStreaming: boolean;
  streamingText: string;
  chatError?: ChatErrorState | null;
  sharedMessageIds: Set<string>;
  onCopy: (text: string) => void;
  onRegenerate: (assistantMsg: TutorChatMessage) => void;
  onStopStreaming: () => void;
  onRetryError?: () => void;
  onFeedback: (msg: TutorChatMessage, vote: 'up' | 'down') => void;
  onAskTeacher?: (msg: TutorChatMessage) => void;
  onShareWithTeacher?: (msg: TutorChatMessage) => void;
  onSendToLessonDesigner?: (msg: TutorChatMessage) => void;
  onSaveFlashcard?: (msg: TutorChatMessage, type: 'kosakata' | 'kalimat') => void;
  onStarterSelect?: (prompt: string) => void;
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {p.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{p}</React.Fragment>;
  });
}

const SafeRichMessageBody: React.FC<{ text: string; showCursor?: boolean }> = ({
  text,
  showCursor = false,
}) => {
  const blocks = useMemo(() => parseMarkdownLiteBlocks(text), [text]);
  const cursorNode = showCursor ? (
    <span className="typing-cursor" data-testid="typing-cursor" aria-hidden="true" />
  ) : null;

  return (
    <div className="space-y-2 text-sm text-ink leading-relaxed break-words">
      {blocks.length === 0 && cursorNode && <p>{cursorNode}</p>}
      {blocks.map((b, idx) => {
        const isLast = idx === blocks.length - 1;
        if (b.type === 'heading') {
          return (
            <h4 key={idx} className="text-sm font-semibold text-ink pt-1">
              {renderInlineBold(b.text)}
              {isLast && cursorNode}
            </h4>
          );
        }
        if (b.type === 'hanzi_card') {
          return (
            <div key={idx} className="p-2.5 rounded-lg bg-canvas border border-line space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-chinese text-base font-semibold text-ink">{b.hanzi}</span>
                <span className="text-xs font-medium text-primary">{b.pinyin}</span>
              </div>
              <p className="text-xs text-ink-muted">
                {b.meaning}
                {isLast && cursorNode}
              </p>
            </div>
          );
        }
        if (b.type === 'list_item') {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-primary font-semibold text-xs mt-1">•</span>
              <p className="flex-1 min-w-0">
                {renderInlineBold(b.text)}
                {isLast && cursorNode}
              </p>
            </div>
          );
        }
        return (
          <p key={idx}>
            {renderInlineBold(b.text)}
            {isLast && cursorNode}
          </p>
        );
      })}
    </div>
  );
};

export const AiChatMessageList: React.FC<AiChatMessageListProps> = ({
  sessionId,
  role,
  messages,
  isStreaming,
  streamingText,
  chatError = null,
  sharedMessageIds,
  onCopy,
  onRegenerate,
  onStopStreaming,
  onRetryError,
  onFeedback,
  onAskTeacher,
  onShareWithTeacher,
  onSendToLessonDesigner,
  onSaveFlashcard,
  onStarterSelect,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const prevScrollSnapshotRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
  const prevCountRef = useRef(0);

  const [visibleCount, setVisibleCount] = useState(CHAT_PAGE_SIZE);
  const [unreadNewCount, setUnreadNewCount] = useState(0);

  useEffect(() => {
    setVisibleCount(CHAT_PAGE_SIZE);
    setUnreadNewCount(0);
    nearBottomRef.current = true;
    prevCountRef.current = messages.length;
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, [sessionId]);

  const { visible, hasOlder, olderCount } = useMemo(
    () => sliceVisibleMessages(messages, visibleCount),
    [messages, visibleCount]
  );

  // Preserve scroll position when prepending older messages
  useLayoutEffect(() => {
    const snap = prevScrollSnapshotRef.current;
    const el = scrollRef.current;
    if (snap && el) {
      el.scrollTop = el.scrollHeight - snap.scrollHeight + snap.scrollTop;
      prevScrollSnapshotRef.current = null;
    }
  }, [visible.length]);

  // Smart auto-scroll when new messages arrive or streaming grows
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const delta = messages.length - prevCountRef.current;
    const lastMsg = messages[messages.length - 1];
    prevCountRef.current = messages.length;

    if (delta > 0) {
      if (lastMsg?.role === 'user' || nearBottomRef.current) {
        el.scrollTop = el.scrollHeight;
        setUnreadNewCount(0);
      } else {
        setUnreadNewCount((c) => c + delta);
      }
      return;
    }

    if ((isStreaming || chatError) && nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isStreaming, streamingText, chatError]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = isNearBottom(el, 80);
    nearBottomRef.current = near;
    if (near && unreadNewCount > 0) {
      setUnreadNewCount(0);
    }
  };

  const handleLoadOlder = () => {
    const el = scrollRef.current;
    if (el) {
      prevScrollSnapshotRef.current = {
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
      };
    }
    setVisibleCount((prev) => prev + CHAT_PAGE_SIZE);
  };

  const scrollToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setUnreadNewCount(0);
    nearBottomRef.current = true;
  };

  const lastAssistantId = useMemo(() => {
    for (let i = visible.length - 1; i >= 0; i--) {
      if (visible[i].role === 'assistant') return visible[i].id;
    }
    return null;
  }, [visible]);

  const starters =
    role === 'guru'
      ? [
          'Susun aktivitas roleplay 15 menit untuk HSK 4 topik wawancara kerja',
          'Jelaskan perbedaan pola 把字句 dan 被字句 dengan contoh ringkas',
          'Buat 5 kalimat latihan nada ke-3 berurutan untuk pemanasan kelas',
        ]
      : [
          'Jelaskan pola kalimat 把字句 dari materi kelas minggu ini',
          'Bagaimana membedakan pemakaian 就 dan 才 dalam kalimat?',
          'Buatkan 3 contoh dialog pendek HSK 4 dengan pinyin lengkap',
        ];

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 sm:px-6 py-4 space-y-4 custom-scrollbar"
      >
        {hasOlder && (
          <div className="flex justify-center">
            <Button size="sm" variant="secondary" icon="expand_less" onClick={handleLoadOlder}>
              Muat {Math.min(CHAT_PAGE_SIZE, olderCount)} pesan sebelumnya ({olderCount} tersisa)
            </Button>
          </div>
        )}

        {visible.length === 0 && !isStreaming && !chatError && (
          <div className="max-w-xl mx-auto my-6 p-5 rounded-xl bg-surface border border-line space-y-3 text-center">
            <div className="flex justify-center">
              {role === 'siswa' ? (
                <XiaoBaoAvatar size={48} />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-primary-soft border border-primary-border flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-[24px]">auto_awesome</span>
                </div>
              )}
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-ink">
                {role === 'siswa' ? 'Halo, saya Tutor Xiao Bao (小宝)' : 'Asisten Persiapan Mengajar'}
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                {role === 'siswa'
                  ? 'Tanyakan kosakata, tata bahasa HSK, atau latihan soal berdasarkan materi kelas yang disetujui Laoshi.'
                  : 'Diskusikan ide aktivitas kelas, contoh kalimat Hanzi, atau kerangka pelajaran yang bisa langsung dikirim ke Rancang Pelajaran.'}
              </p>
            </div>
            {onStarterSelect && (
              <div className="grid grid-cols-1 gap-2 pt-2 text-left">
                {starters.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onStarterSelect(s)}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-lg bg-canvas border border-line hover:border-primary text-xs font-medium text-ink transition-colors cursor-pointer text-left"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {visible.map((msg, index) => {
          const dayKey = toLocalCalendarKey(msg.createdAt);
          const prevDayKey = index > 0 ? toLocalCalendarKey(visible[index - 1].createdAt) : null;
          const showDayDivider = dayKey !== prevDayKey;
          const isUser = msg.role === 'user';
          const isShared = sharedMessageIds.has(msg.id);

          return (
            <React.Fragment key={msg.id}>
              {showDayDivider && (
                <div className="sticky top-1 z-10 flex justify-center pointer-events-none">
                  <span className="px-2.5 py-0.5 rounded-md bg-canvas border border-line text-xs text-ink-muted">
                    {formatDayDividerLabel(msg.createdAt)}
                  </span>
                </div>
              )}

              {isUser ? (
                <div className="flex justify-end">
                  <div className="max-w-[88%] sm:max-w-[75%] px-4 py-2.5 rounded-xl bg-primary-soft border border-primary-border text-sm text-ink break-words whitespace-pre-wrap">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div className="max-w-[96%] sm:max-w-[85%] p-4 rounded-xl bg-surface border border-line space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {role === 'siswa' ? (
                        <XiaoBaoAvatar size={22} />
                      ) : (
                        <span className="material-symbols-outlined text-[18px] text-primary">auto_awesome</span>
                      )}
                      <span className="text-xs font-semibold text-ink">
                        {role === 'siswa' ? 'Xiao Bao' : 'Asisten Guru'}
                      </span>
                      {msg.isOffTopic ? (
                        <Badge tone="neutral">
                          {msg.topicTag === 'ujian_aktif' ? 'Ujian aktif' : 'Di luar topik'}
                        </Badge>
                      ) : (
                        <>
                          <Badge tone="neutral">Dibantu AI</Badge>
                          <Badge tone={msg.grounded ? 'success' : 'neutral'}>
                            {msg.grounded ? 'Dari materi kelas' : 'Pengetahuan umum'}
                          </Badge>
                        </>
                      )}
                    </div>
                  </div>

                  {!msg.isOffTopic && msg.socraticHint && (
                    <div className="p-2.5 rounded-lg bg-primary-soft/60 border border-primary-border text-xs text-ink">
                      <span className="font-semibold text-primary">Petunjuk: </span>
                      {msg.socraticHint}
                    </div>
                  )}

                  <SafeRichMessageBody text={msg.text} />

                  {!msg.isOffTopic && msg.sources && msg.sources.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-ink-muted">
                      <span className="font-medium">Sumber:</span>
                      {msg.sources.map((src) => (
                        <Badge key={src.id} tone="neutral">
                          {src.title}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {!msg.isOffTopic && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onCopy(msg.text)}
                          className="min-h-[34px] px-2 rounded-lg text-xs text-ink-muted hover:text-ink hover:bg-canvas inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[15px]">content_copy</span>
                          <span>Salin</span>
                        </button>

                        {msg.id === lastAssistantId && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => onRegenerate(msg)}
                            className="min-h-[34px] px-2 rounded-lg text-xs text-ink-muted hover:text-ink hover:bg-canvas inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">refresh</span>
                            <span>Ulangi</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onFeedback(msg, 'up')}
                          aria-label="Respons membantu"
                          className={`min-h-[34px] px-2 rounded-lg text-xs inline-flex items-center cursor-pointer ${
                            msg.feedback === 'up' ? 'bg-success-soft text-success' : 'text-ink-subtle hover:bg-canvas'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">thumb_up</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onFeedback(msg, 'down')}
                          aria-label="Laporkan respons kurang tepat"
                          className={`min-h-[34px] px-2 rounded-lg text-xs inline-flex items-center cursor-pointer ${
                            msg.feedback === 'down' ? 'bg-danger-soft text-danger' : 'text-ink-subtle hover:bg-canvas'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">thumb_down</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {role === 'siswa' && onSaveFlashcard && /[\u4e00-\u9fff]/.test(msg.text) && (
                          <>
                            <button
                              type="button"
                              onClick={() => onSaveFlashcard(msg, 'kosakata')}
                              className="min-h-[34px] px-2.5 rounded-lg border border-line text-xs font-medium text-ink-muted hover:text-primary hover:border-primary cursor-pointer"
                            >
                              + Flashcard Kata
                            </button>
                            <button
                              type="button"
                              onClick={() => onSaveFlashcard(msg, 'kalimat')}
                              className="min-h-[34px] px-2.5 rounded-lg border border-line text-xs font-medium text-ink-muted hover:text-primary hover:border-primary cursor-pointer"
                            >
                              + Flashcard Kalimat
                            </button>
                          </>
                        )}
                        {role === 'siswa' && onShareWithTeacher && (
                          <button
                            type="button"
                            disabled={isShared}
                            onClick={() => onShareWithTeacher(msg)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-line text-xs font-medium text-ink-muted hover:text-primary hover:border-primary disabled:text-success cursor-pointer"
                          >
                            {isShared ? 'Dibagikan ke Laoshi' : 'Bagikan ke Laoshi'}
                          </button>
                        )}
                        {role === 'siswa' && onAskTeacher && (
                          <button
                            type="button"
                            onClick={() => onAskTeacher(msg)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-primary-soft border border-primary-border text-xs font-medium text-primary hover:bg-primary hover:text-surface cursor-pointer"
                          >
                            Tanya Laoshi
                          </button>
                        )}
                        {role === 'guru' && onSendToLessonDesigner && (
                          <button
                            type="button"
                            onClick={() => onSendToLessonDesigner(msg)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-primary-soft border border-primary-border text-xs font-medium text-primary hover:bg-primary hover:text-surface cursor-pointer inline-flex items-center gap-1"
                          >
                            <span className="material-symbols-outlined text-[15px]">edit_note</span>
                            <span>Kirim ke Rancang Pelajaran</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}

        {isStreaming && (
          <div
            data-testid="ai-streaming-bubble"
            className="max-w-[96%] sm:max-w-[85%] p-4 rounded-xl bg-surface border border-primary-border space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {role === 'siswa' ? (
                  <XiaoBaoAvatar size={22} />
                ) : (
                  <span className="material-symbols-outlined text-[18px] text-primary">auto_awesome</span>
                )}
                <span className="text-xs font-semibold text-ink">
                  {role === 'siswa' ? 'Xiao Bao' : 'Asisten Guru'}
                </span>
                <Badge tone="neutral">Dibantu AI</Badge>
              </div>
              <Button size="sm" variant="secondary" icon="stop_circle" onClick={onStopStreaming}>
                Hentikan
              </Button>
            </div>
            {streamingText ? (
              <SafeRichMessageBody text={streamingText} showCursor />
            ) : (
              <div className="flex items-center gap-2.5 py-1" data-testid="ai-typing-indicator">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary typing-dot typing-dot-1" />
                  <span className="w-1.5 h-1.5 rounded-full bg-primary typing-dot typing-dot-2" />
                  <span className="w-1.5 h-1.5 rounded-full bg-primary typing-dot typing-dot-3" />
                </span>
                <span className="text-xs text-ink-muted">
                  {role === 'siswa' ? 'Xiao Bao sedang mengetik...' : 'Asisten sedang mengetik...'}
                </span>
              </div>
            )}
          </div>
        )}

        {chatError && !isStreaming && (
          <div
            role="alert"
            data-testid="ai-chat-error-bubble"
            className="max-w-[96%] sm:max-w-[85%] p-4 rounded-xl bg-danger-soft border border-danger-border space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              {role === 'siswa' ? (
                <XiaoBaoAvatar size={22} />
              ) : (
                <span className="material-symbols-outlined text-[18px] text-danger shrink-0 mt-0.5">
                  error
                </span>
              )}
              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-sm text-ink leading-relaxed">
                  {role === 'siswa' ? 'Xiao Bao' : 'Asisten'} belum bisa menjawab: {chatError.message}
                </p>
                {onRetryError && (
                  <Button size="sm" variant="secondary" icon="refresh" onClick={onRetryError}>
                    Coba lagi
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {unreadNewCount > 0 && (
        <div className="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none z-20">
          <button
            type="button"
            onClick={scrollToLatest}
            className="pointer-events-auto min-h-[40px] px-4 py-2 rounded-lg bg-primary text-surface text-xs font-semibold border border-primary-dark flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
            <span>Pesan baru ({unreadNewCount})</span>
          </button>
        </div>
      )}
    </div>
  );
};
