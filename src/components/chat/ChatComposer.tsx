import React, { useEffect, useRef, useState } from 'react';
import {
  CHAT_MAX_TEXT_LENGTH,
  ChatMessage,
  FileAttachment,
  MessageQuestionContext,
  QuickReplyTemplate,
  isAllowedChatMime,
} from '../../store/db';
import { MAX_FILE_SIZE_BYTES } from '../../utils/idb';
import { uploadPrivateFile } from '../../lib/supabase/repos/storageRepo';
import { sanitizeFilename } from '../../lib/sanitize';
import { showToast } from '../../utils/toast';
import { pickSupportedRecorderMimeType } from '../../utils/chineseAudio';
import { createUniqueId } from '../../lib/id';
import { useAuth } from '../../context/AuthContext';

interface ChatComposerProps {
  threadId: string;
  userRole: 'siswa' | 'guru';
  teacherName?: string;
  initialDraft: string;
  replyTo: ChatMessage | null;
  questionContext: MessageQuestionContext | null;
  quickReplies?: QuickReplyTemplate[];
  disabled?: boolean;
  placeholder?: string;
  onDraftChange: (draft: string) => void;
  onTyping: () => void;
  onClearReply: () => void;
  onClearQuestionContext: () => void;
  onSend: (payload: {
    text: string;
    attachments: FileAttachment[];
    replyToId?: string;
    questionContext?: MessageQuestionContext;
  }) => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  threadId,
  userRole,
  teacherName = 'Pengajar',
  initialDraft,
  replyTo,
  questionContext,
  quickReplies = [],
  disabled = false,
  placeholder = 'Ketik pesan...',
  onDraftChange,
  onTyping,
  onClearReply,
  onClearQuestionContext,
  onSend,
}) => {
  const { user } = useAuth();
  const [text, setText] = useState(initialDraft);
  const [stagedAttachments, setStagedAttachments] = useState<FileAttachment[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const canRecordAudio =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  useEffect(() => {
    setText(initialDraft || '');
  }, [threadId, initialDraft]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  const showSlashPopup = userRole === 'guru' && text.startsWith('/') && quickReplies.length > 0;
  const slashQuery = text.slice(1).toLowerCase();
  const matchingTemplates = showSlashPopup
    ? quickReplies.filter(
        (qr) => qr.shortcut.includes(slashQuery) || qr.title.toLowerCase().includes(slashQuery)
      )
    : [];

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    for (const file of files) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showToast(`"${file.name}" melebihi batas 20 MB.`);
        continue;
      }
      if (!isAllowedChatMime(file.type, file.name)) {
        showToast(`Format berkas "${file.name}" tidak diizinkan.`);
        continue;
      }
      try {
        const cleanName = sanitizeFilename(file.name);
        const { blobKey, uploaded } = await uploadPrivateFile({
          bucket: 'chat-media',
          blob: file,
          fileName: cleanName,
          ownerId: user?.id || threadId,
        });
        if (!uploaded) {
          showToast(`"${file.name}" disimpan lokal dan akan disinkronkan.`);
        }
        setStagedAttachments((prev) => [
          ...prev,
          {
            id: createUniqueId('att'),
            name: cleanName,
            size: file.size,
            mime: file.type || 'application/octet-stream',
            blobKey,
          },
        ]);
      } catch {
        showToast(`Gagal mengunggah ${file.name}.`);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      handleFiles(files);
    }
  };

  const startRecording = async () => {
    if (!canRecordAudio || disabled) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supportedMime = pickSupportedRecorderMimeType();
      const mr = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, {
          type: mr.mimeType || supportedMime || 'audio/webm',
        });
        const { blobKey: key } = await uploadPrivateFile({
          bucket: 'chat-media',
          blob,
          fileName: `voice-note-${Date.now()}.webm`,
          ownerId: user?.id || threadId,
        });
        onSend({
          text: '',
          attachments: [
            {
              id: createUniqueId('v'),
              name: 'Pesan Suara.webm',
              size: blob.size,
              mime: blob.type || 'audio/webm',
              blobKey: key,
              durationSec: Math.max(1, recSeconds),
            },
          ],
          replyToId: replyTo?.id,
        });
        onClearReply();
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setIsRecording(true);
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      showToast('Izin mikrofon ditolak atau perangkat audio tidak tersedia.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    setRecSeconds(0);
  };

  const submitSend = () => {
    if (disabled) return;
    const trimmed = text.trim();
    if (!trimmed && stagedAttachments.length === 0 && !questionContext) return;
    if (trimmed.length > CHAT_MAX_TEXT_LENGTH) {
      showToast(`Pesan maksimal ${CHAT_MAX_TEXT_LENGTH} karakter.`);
      return;
    }

    onSend({
      text: trimmed,
      attachments: stagedAttachments,
      replyToId: replyTo?.id,
      questionContext: questionContext || undefined,
    });
    setText('');
    setStagedAttachments([]);
    onDraftChange('');
    onClearReply();
    onClearQuestionContext();
  };

  return (
    <div className="bg-surface border-t border-line px-3 py-2.5 sm:p-4 pb-safe space-y-2 relative shrink-0">
      {matchingTemplates.length > 0 && (
        <div className="absolute bottom-full left-3 right-3 mb-2 bg-surface rounded-xl border border-line shadow-float max-h-52 overflow-y-auto z-30 divide-y divide-line">
          {matchingTemplates.map((qr) => (
            <button
              key={qr.id}
              type="button"
              onClick={() => {
                setText(qr.body);
                onDraftChange(qr.body);
                textareaRef.current?.focus();
              }}
              className="w-full min-h-[48px] p-3 text-left hover:bg-primary-soft transition-colors flex items-start justify-between gap-2 cursor-pointer"
            >
              <div>
                <p className="text-xs font-semibold text-ink">
                  <code className="text-primary mr-1.5">/{qr.shortcut}</code>
                  {qr.title}
                </p>
                <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">{qr.body}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {questionContext && (
        <div className="p-2.5 rounded-xl bg-primary-soft border border-primary-border flex items-start justify-between gap-2 text-xs">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-primary">
              Melampirkan Soal #{questionContext.questionNumber || 1} · {questionContext.quizTitle}
            </p>
            <p className="font-chinese font-semibold text-ink truncate mt-0.5">
              {questionContext.sentenceChinese}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearQuestionContext}
            aria-label="Hapus lampiran soal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {replyTo && (
        <div className="p-2.5 rounded-xl bg-primary-soft border border-primary-border flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-primary">
              Membalas {replyTo.senderRole === 'guru' ? teacherName : 'Siswa'}
            </p>
            <p className="text-xs text-ink-muted truncate">{replyTo.text || 'Lampiran berkas'}</p>
          </div>
          <button
            type="button"
            onClick={onClearReply}
            aria-label="Batal balas"
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {stagedAttachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {stagedAttachments.map((att) => (
            <div
              key={att.id}
              className="px-2.5 py-1 rounded-lg bg-primary-soft border border-primary-border text-xs font-medium text-primary flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">attach_file</span>
              <span className="max-w-[160px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => setStagedAttachments((p) => p.filter((x) => x.id !== att.id))}
                className="hover:text-ink cursor-pointer"
                aria-label={`Hapus ${att.name}`}
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Lampirkan berkas"
          className="w-11 h-11 rounded-full sm:rounded-lg bg-canvas border border-line text-ink-muted hover:text-primary hover:border-primary/40 disabled:opacity-40 cursor-pointer shrink-0 flex items-center justify-center tap-press"
          title="Lampirkan Gambar, PDF, atau Audio (Maks 20 MB)"
        >
          <span className="material-symbols-outlined text-[20px]">attach_file</span>
        </button>

        <div className="flex-1 relative min-w-0">
          <textarea
            ref={textareaRef}
            rows={1}
            disabled={disabled || isRecording}
            value={isRecording ? `Merekam pesan suara... ${recSeconds}s` : text}
            onChange={(e) => {
              const val = e.target.value;
              setText(val);
              onDraftChange(val);
              onTyping();
            }}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submitSend();
              }
            }}
            placeholder={placeholder}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-canvas border border-line text-base sm:text-xs text-ink placeholder:text-ink-subtle focus:bg-surface focus:border-primary outline-none resize-none max-h-32 leading-relaxed disabled:opacity-50"
          />
          {text.length > 3500 && (
            <span className="absolute right-3 bottom-1.5 text-xs font-medium text-ink-muted">
              {text.length}/{CHAT_MAX_TEXT_LENGTH}
            </span>
          )}
        </div>

        {canRecordAudio && !text.trim() && stagedAttachments.length === 0 && !questionContext ? (
          isRecording ? (
            <button
              type="button"
              onClick={stopRecording}
              aria-label="Kirim pesan suara"
              className="w-11 h-11 rounded-full sm:rounded-lg bg-danger text-white hover:bg-danger/90 cursor-pointer shrink-0 flex items-center justify-center tap-press"
              title="Hentikan & Kirim Suara"
            >
              <span className="material-symbols-outlined text-[20px]">stop</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={startRecording}
              aria-label="Rekam pesan suara"
              className="w-11 h-11 rounded-full sm:rounded-lg bg-canvas border border-line text-ink-muted hover:text-primary disabled:opacity-40 cursor-pointer shrink-0 flex items-center justify-center tap-press"
              title="Rekam Pesan Suara"
            >
              <span className="material-symbols-outlined text-[20px]">mic</span>
            </button>
          )
        ) : (
          <button
            type="button"
            disabled={disabled || (!text.trim() && stagedAttachments.length === 0 && !questionContext)}
            onClick={submitSend}
            aria-label="Kirim pesan"
            className="w-11 h-11 rounded-full sm:rounded-lg bg-primary hover:bg-primary-dark text-white disabled:opacity-40 cursor-pointer shrink-0 flex items-center justify-center tap-press"
            title="Kirim Pesan"
          >
            <span className="material-symbols-outlined text-[20px]">send</span>
          </button>
        )}
      </div>
    </div>
  );
};
