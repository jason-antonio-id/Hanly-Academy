import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AgendaEntity, ChatMessage, FileAttachment } from '../../store/db';
import { downloadPrivateFileBlob } from '../../lib/supabase/repos/storageRepo';
import { splitSafeLinks } from '../../lib/sanitize';

interface ChatBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  userRole: 'siswa' | 'guru';
  teacherName?: string;
  repliedMessage?: ChatMessage;
  linkedAgenda?: AgendaEntity;
  isThreadFlagged?: boolean;
  onReply: (msg: ChatMessage) => void;
  onCopy: (text: string) => void;
  onDeleteForAll: (messageId: string) => void;
  onForwardToNote: (messageId: string) => void;
  onToggleFollowUp?: () => void;
  onPreviewFile: (att: FileAttachment) => void;
  onOpenLightbox: (src: string, name: string) => void;
}

function formatBubbleTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  message,
  isOwn,
  userRole,
  teacherName = 'Pengajar',
  repliedMessage,
  linkedAgenda,
  isThreadFlagged,
  onReply,
  onCopy,
  onDeleteForAll,
  onForwardToNote,
  onToggleFollowUp,
  onPreviewFile,
  onOpenLightbox,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 16, left: 16 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});

  const computeMenuPosition = () => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const scrollEl = triggerRef.current.closest('.overflow-y-auto');
    const scrollRect = scrollEl ? scrollEl.getBoundingClientRect() : null;

    const menuWidth = 176; // w-44 (11rem)
    const itemCount =
      2 + (message.text ? 1 : 0) + (userRole === 'guru' && onToggleFollowUp ? 1 : 0) + (isOwn ? 1 : 0);
    const estimatedHeight = itemCount * 34 + 16;

    const safeTop = Math.max(12, scrollRect ? scrollRect.top + 4 : 12);
    const safeBottom = Math.min(window.innerHeight - 12, scrollRect ? scrollRect.bottom - 4 : window.innerHeight - 12);

    const spaceAbove = rect.top - safeTop;
    const spaceBelow = safeBottom - rect.bottom;
    const openDown = spaceAbove < estimatedHeight && spaceBelow >= spaceAbove;

    const rawTop = openDown ? rect.bottom + 6 : rect.top - estimatedHeight - 6;
    const clampedTop = Math.max(
      12,
      Math.min(window.innerHeight - estimatedHeight - 12, rawTop)
    );

    const rawLeft = isOwn ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - menuWidth - 12, rawLeft)
    );

    setMenuPos({ top: Math.round(clampedTop), left: Math.round(clampedLeft) });
  };

  const handleToggleMenu = () => {
    if (!menuOpen) {
      computeMenuPosition();
    }
    setMenuOpen((o) => !o);
  };

  useEffect(() => {
    if (!menuOpen || typeof window === 'undefined') return;
    const closeOnMove = () => setMenuOpen(false);
    const scrollEl = triggerRef.current?.closest('.overflow-y-auto');
    window.addEventListener('resize', closeOnMove);
    scrollEl?.addEventListener('scroll', closeOnMove, { passive: true });
    return () => {
      window.removeEventListener('resize', closeOnMove);
      scrollEl?.removeEventListener('scroll', closeOnMove);
    };
  }, [menuOpen]);

  useEffect(() => {
    let active = true;
    const created: string[] = [];

    const mediaAtts = (message.attachments || []).filter(
      (a) => a.mime.startsWith('image/') || a.mime.startsWith('audio/')
    );

    if (mediaAtts.length === 0) return;

    Promise.all(
      mediaAtts.map(async (att) => {
        try {
          const blob = await downloadPrivateFileBlob(att.blobKey, att.name, 'chat-media');
          if (blob && active) {
            const url = URL.createObjectURL(blob);
            created.push(url);
            return [att.id, url] as const;
          }
        } catch {}
        return null;
      })
    ).then((pairs) => {
      if (!active) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      const next: Record<string, string> = {};
      pairs.forEach((p) => {
        if (p) next[p[0]] = p[1];
      });
      setBlobUrls(next);
    });

    return () => {
      active = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [message.attachments]);

  if (message.senderRole === 'sistem') {
    return (
      <div className="flex justify-center my-2">
        <div className="max-w-md px-3.5 py-1.5 rounded-xl bg-surface border border-line text-xs text-ink-muted text-center">
          {message.text}
        </div>
      </div>
    );
  }

  const isDeleted = Boolean(message.deletedAt);
  const qCtx = message.questionContext;

  const renderStatusTick = () => {
    if (!isOwn) return null;
    if (message.status === 'sending') {
      return <span className="material-symbols-outlined text-[14px] text-ink-muted">schedule</span>;
    }
    if (message.status === 'sent') {
      return <span className="material-symbols-outlined text-[14px] text-ink-muted">done</span>;
    }
    if (message.status === 'delivered') {
      return <span className="material-symbols-outlined text-[14px] text-ink-muted">done_all</span>;
    }
    return <span className="material-symbols-outlined text-[14px] text-primary">done_all</span>;
  };

  return (
    <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} group relative`}>
      <div
        className={`relative max-w-[85%] sm:max-w-lg rounded-xl px-3.5 py-2.5 border text-sm sm:text-[13px] space-y-2 ${
          isOwn
            ? 'bg-primary-soft border-primary-border text-ink'
            : 'bg-surface border-line text-ink'
        }`}
      >
        {!isDeleted && repliedMessage && (
          <div className="px-2.5 py-1.5 rounded-lg bg-canvas border border-line text-xs space-y-0.5">
            <p className="font-semibold text-primary">
              {repliedMessage.senderRole === 'guru' ? teacherName : 'Siswa'}
            </p>
            <p className="text-ink-muted line-clamp-2">{repliedMessage.text || 'Lampiran berkas'}</p>
          </div>
        )}

        {!isDeleted && qCtx && (
          <div className="p-2.5 rounded-lg bg-surface border border-primary-border space-y-1.5">
            <div className="flex items-center justify-between text-xs border-b border-line pb-1">
              <span className="font-semibold text-primary">
                Soal #{qCtx.questionNumber || 1} · {qCtx.quizTitle || 'Kuis HSK'}
              </span>
            </div>
            <p className="font-chinese font-semibold text-sm text-ink">{qCtx.sentenceChinese}</p>
            {qCtx.sentencePinyin && <p className="text-xs text-primary">{qCtx.sentencePinyin}</p>}
            <div className="flex flex-wrap gap-2 text-xs pt-0.5">
              {qCtx.studentAnswer !== undefined && (
                <span className="px-1.5 py-0.5 rounded bg-canvas border border-line text-ink">
                  Jawaban: <span className="font-semibold">{String.fromCharCode(65 + Number(qCtx.studentAnswer))}</span>
                </span>
              )}
              <span className="px-1.5 py-0.5 rounded bg-success-soft text-success font-semibold">
                Kunci: {String.fromCharCode(65 + (qCtx.correctIndex ?? 0))}
              </span>
            </div>
          </div>
        )}

        {!isDeleted && linkedAgenda && (
          <Link
            to={`/${userRole}/ruang/${linkedAgenda.id}`}
            className="block p-2.5 rounded-lg bg-surface border border-line hover:border-primary transition-colors space-y-0.5"
          >
            <p className="text-xs font-semibold text-primary">Referensi Agenda Kelas</p>
            <p className="font-semibold text-ink text-xs">{linkedAgenda.title}</p>
            <p className="text-xs text-ink-muted">
              {linkedAgenda.date} · {linkedAgenda.start}–{linkedAgenda.end} WIB
            </p>
          </Link>
        )}

        {!isDeleted && message.attachments && message.attachments.length > 0 && (
          <div className="space-y-1.5">
            {message.attachments.map((att) => {
              const url = blobUrls[att.id];
              if (att.mime.startsWith('image/') && url) {
                return (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => onOpenLightbox(url, att.name)}
                    className="block rounded-lg overflow-hidden border border-line cursor-pointer hover:opacity-95"
                  >
                    <img src={url} alt={att.name} className="max-h-56 w-auto object-cover" />
                  </button>
                );
              }
              if (att.mime.startsWith('audio/')) {
                return (
                  <div key={att.id} className="p-2 rounded-lg bg-surface border border-line space-y-1">
                    <p className="text-xs font-medium text-ink-muted flex items-center gap-1">
                      <span className="material-symbols-outlined text-[16px] text-primary">mic</span>
                      <span>Pesan Suara ({att.durationSec ? `${att.durationSec} dtk` : att.name})</span>
                    </p>
                    {url ? (
                      <audio controls src={url} className="h-8 w-56 max-w-full" />
                    ) : (
                      <span className="text-xs text-ink-muted">Memuat audio...</span>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={att.id}
                  type="button"
                  onClick={() => onPreviewFile(att)}
                  className="w-full p-2.5 rounded-lg bg-surface border border-line hover:border-primary flex items-center gap-2 text-left cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px] text-primary">description</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-xs text-ink truncate">{att.name}</p>
                    <p className="text-xs text-ink-muted">
                      {(att.size / 1024).toFixed(0)} KB · Ketuk untuk membuka
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {isDeleted ? (
          <p className="italic text-ink-muted flex items-center gap-1 text-xs">
            <span className="material-symbols-outlined text-[16px]">block</span>
            <span>Pesan ini dihapus</span>
          </p>
        ) : (
          message.text && (
            <p className="leading-relaxed whitespace-pre-wrap break-words font-normal">
              {splitSafeLinks(message.text).map((seg, idx) =>
                seg.type === 'link' ? (
                  <a
                    key={idx}
                    href={seg.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline hover:text-primary-dark break-all"
                  >
                    {seg.value}
                  </a>
                ) : (
                  <React.Fragment key={idx}>{seg.value}</React.Fragment>
                )
              )}
            </p>
          )
        )}

        <div className="flex items-center justify-end gap-1.5 pt-0.5 text-xs text-ink-muted">
          <span>{formatBubbleTime(message.createdAt)}</span>
          {renderStatusTick()}

          {!isDeleted && (
            <button
              ref={triggerRef}
              type="button"
              onClick={handleToggleMenu}
              aria-label="Opsi pesan"
              className="ml-1 w-7 h-7 rounded-full hover:bg-canvas text-ink-muted cursor-pointer inline-flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
            >
              <span className="material-symbols-outlined text-[16px]">expand_more</span>
            </button>
          )}
        </div>
      </div>

      {menuOpen &&
        !isDeleted &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[100]"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              role="menu"
              style={{ top: menuPos.top, left: menuPos.left }}
              className="fixed z-[110] w-44 max-w-[calc(100vw-1.5rem)] bg-surface rounded-xl border border-line shadow-float py-1 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onReply(message);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-primary-soft hover:text-primary flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px] shrink-0">reply</span>
                <span className="truncate">Balas</span>
              </button>
              {message.text && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onCopy(message.text);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-primary-soft hover:text-primary flex items-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px] shrink-0">content_copy</span>
                  <span className="truncate">Salin teks</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onForwardToNote(message.id);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-primary-soft hover:text-primary flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px] shrink-0">note_add</span>
                <span className="truncate">Ke catatan</span>
              </button>
              {userRole === 'guru' && onToggleFollowUp && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleFollowUp();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-primary-soft hover:text-primary flex items-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px] shrink-0">flag</span>
                  <span className="truncate">{isThreadFlagged ? 'Hapus tindak lanjut' : 'Tindak lanjut'}</span>
                </button>
              )}
              {isOwn && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteForAll(message.id);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-danger-soft text-danger flex items-center gap-2 cursor-pointer border-t border-line mt-1 pt-1.5"
                >
                  <span className="material-symbols-outlined text-[15px] shrink-0">delete</span>
                  <span className="truncate">Hapus untuk semua</span>
                </button>
              )}
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
