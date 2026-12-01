import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChatMessage,
  ChatThread,
  FileAttachment,
  HanlyDatabase,
  MessageQuestionContext,
  dbActions,
  sendTypingIndicator,
  usePresenceMap,
} from '../../store/db';
import { formatDateID, todayStr, addDays, toLocalDateStr } from '../../lib/date';
import { showToast } from '../../utils/toast';
import { FilePreviewModal } from '../FilePreviewModal';
import { ChatBubble } from './ChatBubble';
import { ChatComposer } from './ChatComposer';
import { ChatImageLightbox } from './ChatImageLightbox';

interface ChatConversationPaneProps {
  db: HanlyDatabase;
  threadId: string;
  userRole: 'siswa' | 'guru';
  userId: string;
  thread?: ChatThread;
  disabledComposer?: boolean;
  disabledEmptyNotice?: string;
  initialQuestionContext?: MessageQuestionContext | null;
}

function getDayLabel(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Riwayat Pesan';
  const localDay = toLocalDateStr(d);
  const today = todayStr();
  const yesterday = toLocalDateStr(addDays(today, -1));
  if (localDay === today) return 'Hari ini';
  if (localDay === yesterday) return 'Kemarin';
  return formatDateID(localDay, { withDayName: true, shortMonth: true });
}

export const ChatConversationPane: React.FC<ChatConversationPaneProps> = ({
  db,
  threadId,
  userRole,
  userId,
  thread,
  disabledComposer = false,
  disabledEmptyNotice,
  initialQuestionContext = null,
}) => {
  const presenceMap = usePresenceMap();
  const scrollRef = useRef<HTMLDivElement>(null);
  const unreadDividerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);

  const [limit, setLimit] = useState(50);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [questionContext, setQuestionContext] = useState<MessageQuestionContext | null>(
    initialQuestionContext
  );
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; name: string } | null>(null);
  const [initialUnreadCount, setInitialUnreadCount] = useState(0);
  const [newBelowCount, setNewBelowCount] = useState(0);

  useEffect(() => {
    setQuestionContext(initialQuestionContext || null);
  }, [initialQuestionContext]);

  const allThreadMessages = useMemo(
    () =>
      db.chatMessages
        .filter((m) => m.threadId === threadId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [db.chatMessages, threadId]
  );

  useEffect(() => {
    const count =
      userRole === 'siswa' ? thread?.unreadForStudent || 0 : thread?.unreadForTeacher || 0;
    setInitialUnreadCount(count);
    setLimit(50);
    setNewBelowCount(0);
  }, [threadId]);

  const visibleMessages = useMemo(() => {
    if (allThreadMessages.length <= limit) return allThreadMessages;
    return allThreadMessages.slice(allThreadMessages.length - limit);
  }, [allThreadMessages, limit]);

  const hasOlder = allThreadMessages.length > visibleMessages.length;

  const unreadDividerIndex = useMemo(() => {
    if (initialUnreadCount <= 0) return -1;
    const otherRole = userRole === 'siswa' ? 'guru' : 'siswa';
    let remaining = initialUnreadCount;
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      if (visibleMessages[i].senderRole === otherRole) {
        remaining--;
        if (remaining === 0) return i;
      }
    }
    return -1;
  }, [visibleMessages, initialUnreadCount, userRole]);

  useEffect(() => {
    if (!threadId) return;
    const tryMarkRead = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        document.hasFocus()
      ) {
        dbActions.markThreadRead(threadId, userRole);
      }
    };
    tryMarkRead();
    window.addEventListener('focus', tryMarkRead);
    document.addEventListener('visibilitychange', tryMarkRead);
    return () => {
      window.removeEventListener('focus', tryMarkRead);
      document.removeEventListener('visibilitychange', tryMarkRead);
    };
  }, [threadId, userRole, allThreadMessages.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (unreadDividerRef.current) {
      unreadDividerRef.current.scrollIntoView({ block: 'center' });
      return;
    }
    if (isAtBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      setNewBelowCount(0);
    } else {
      setNewBelowCount((c) => c + 1);
    }
  }, [threadId, visibleMessages.length]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = dist < 80;
    isAtBottomRef.current = atBottom;
    if (atBottom) setNewBelowCount(0);
  };

  const isOtherTyping = useMemo(() => {
    const now = Date.now();
    for (const st of presenceMap.values()) {
      const expectedRole = userRole === 'siswa' ? 'guru' : 'siswa';
      if (
        st.role === expectedRole &&
        st.typingInThreadId === threadId &&
        st.typingAt &&
        now - st.typingAt < 4000
      ) {
        return true;
      }
    }
    return false;
  }, [presenceMap, threadId, userRole]);

  const handleSend = (payload: {
    text: string;
    attachments: FileAttachment[];
    replyToId?: string;
    questionContext?: MessageQuestionContext;
  }) => {
    try {
      dbActions.sendChatMessage({
        threadId,
        senderRole: userRole,
        senderId: userId,
        text: payload.text,
        attachments: payload.attachments,
        replyToId: payload.replyToId,
        questionContext: payload.questionContext,
      });
      setInitialUnreadCount(0);
      isAtBottomRef.current = true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim pesan.');
    }
  };

  const draftValue =
    userRole === 'siswa' ? thread?.studentDraft || '' : thread?.teacherDraft || '';

  return (
    <div className="flex-1 flex flex-col bg-canvas min-h-0 relative">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-2.5 custom-scrollbar"
      >
        {hasOlder && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={() => setLimit((l) => l + 50)}
              className="px-4 py-1.5 rounded-full bg-surface border border-line text-xs font-medium text-primary hover:bg-primary-soft cursor-pointer"
            >
              Muat pesan lebih lama ({allThreadMessages.length - visibleMessages.length})
            </button>
          </div>
        )}

        {disabledEmptyNotice ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center p-6 space-y-2 text-ink-muted">
            <span className="material-symbols-outlined text-[24px] text-line-strong">
              chat_bubble_outline
            </span>
            <p className="text-sm font-semibold text-ink">{disabledEmptyNotice}</p>
            <p className="text-xs max-w-sm">
              Silakan hubungi admin atau tunggu penempatan kelas agar fitur konsultasi langsung dengan {db.teacherProfile?.name || 'Pengajar'} aktif.
            </p>
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center p-6 space-y-2 text-ink-muted">
            <span className="material-symbols-outlined text-[24px] text-line-strong">forum</span>
            <p className="text-sm font-semibold text-ink">Belum ada percakapan di ruang ini</p>
            <p className="text-xs max-w-sm">
              Mulai kirim pesan teks, lampiran materi, atau pertanyaan soal HSK secara langsung.
            </p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const prev = visibleMessages[idx - 1];
            const showDateSep = !prev || getDayLabel(prev.createdAt) !== getDayLabel(msg.createdAt);
            const showUnreadSep = idx === unreadDividerIndex;
            const repliedMsg = msg.replyToId
              ? allThreadMessages.find((m) => m.id === msg.replyToId)
              : undefined;
            const linkedAgenda = msg.refAgendaId
              ? db.agendas.find((a) => a.id === msg.refAgendaId)
              : undefined;

            return (
              <React.Fragment key={msg.id}>
                {showDateSep && (
                  <div className="sticky top-1 z-10 flex justify-center py-1">
                    <span className="px-3 py-1 rounded-full bg-surface border border-line text-xs font-medium text-ink-muted">
                      {getDayLabel(msg.createdAt)}
                    </span>
                  </div>
                )}

                {showUnreadSep && (
                  <div ref={unreadDividerRef} className="flex items-center gap-3 py-2">
                    <div className="flex-1 h-px bg-primary-border" />
                    <span className="px-3 py-0.5 rounded-full bg-primary-soft border border-primary-border text-xs font-semibold text-primary">
                      {initialUnreadCount} pesan belum dibaca
                    </span>
                    <div className="flex-1 h-px bg-primary-border" />
                  </div>
                )}

                <ChatBubble
                  message={msg}
                  isOwn={msg.senderRole === userRole}
                  userRole={userRole}
                  teacherName={db.teacherProfile?.name || 'Pengajar'}
                  repliedMessage={repliedMsg}
                  linkedAgenda={linkedAgenda}
                  isThreadFlagged={Boolean(thread?.labels?.includes('perlu-tindak-lanjut'))}
                  onReply={(m) => setReplyTo(m)}
                  onCopy={(txt) => {
                    navigator.clipboard?.writeText(txt);
                    showToast('Teks pesan disalin ke clipboard.');
                  }}
                  onDeleteForAll={(id) => {
                    dbActions.deleteChatMessageForAll(id);
                    showToast('Pesan dihapus untuk semua peserta.');
                  }}
                  onForwardToNote={(id) => {
                    const note = dbActions.forwardMessageToStudentNote(id, threadId);
                    if (note) showToast('Penjelasan berhasil diteruskan ke Catatan Saya.');
                  }}
                  onToggleFollowUp={
                    userRole === 'guru'
                      ? () => {
                          dbActions.toggleThreadLabel(threadId, 'perlu-tindak-lanjut');
                          showToast('Label tindak lanjut diperbarui.');
                        }
                      : undefined
                  }
                  onPreviewFile={(att) => setPreviewFile(att)}
                  onOpenLightbox={(src, name) => setLightbox({ src, name })}
                />
              </React.Fragment>
            );
          })
        )}

        {isOtherTyping && (
          <div className="flex items-center gap-2 text-xs font-medium text-ink-muted pl-1 pt-1">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span>{userRole === 'siswa' ? `${db.teacherProfile?.name || 'Pengajar'} sedang mengetik...` : 'Siswa sedang mengetik...'}</span>
          </div>
        )}
      </div>

      {newBelowCount > 0 && (
        <button
          type="button"
          onClick={() => {
            if (scrollRef.current) {
              scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
            }
            setNewBelowCount(0);
          }}
          className="absolute bottom-20 right-5 z-20 px-3 py-1.5 rounded-full bg-primary text-white text-xs font-semibold shadow-float flex items-center gap-1 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
          <span>{newBelowCount} pesan baru</span>
        </button>
      )}

      <ChatComposer
        threadId={threadId}
        userRole={userRole}
        teacherName={db.teacherProfile?.name || 'Pengajar'}
        initialDraft={draftValue}
        replyTo={replyTo}
        questionContext={questionContext}
        quickReplies={userRole === 'guru' ? db.teacherProfile?.quickReplies || [] : []}
        disabled={disabledComposer}
        placeholder={
          disabledComposer
            ? 'Chat tidak aktif sebelum terdaftar di kelas'
            : userRole === 'guru'
            ? 'Ketik balasan atau "/" untuk template cepat...'
            : `Ketik pertanyaan Anda untuk ${db.teacherProfile?.name || 'Pengajar'}...`
        }
        onDraftChange={(d) => dbActions.saveThreadDraft(threadId, userRole, d)}
        onTyping={() => sendTypingIndicator(userId, userRole, threadId)}
        onClearReply={() => setReplyTo(null)}
        onClearQuestionContext={() => setQuestionContext(null)}
        onSend={handleSend}
      />

      <FilePreviewModal isOpen={!!previewFile} file={previewFile} fallbackBucket="chat-media" onClose={() => setPreviewFile(null)} />
      <ChatImageLightbox
        src={lightbox?.src || null}
        name={lightbox?.name}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
};
