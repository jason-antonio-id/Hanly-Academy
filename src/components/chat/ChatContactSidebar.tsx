import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChatMessage,
  ChatThread,
  ClassEntity,
  StudentEntity,
  dbActions,
  isUserOnline,
} from '../../store/db';
import { Avatar } from '../Branding';
import { BottomSheet } from '../mobile/BottomSheet';

export type ChatContactFilter = 'all' | 'unread' | 'followup' | string;

interface ChatContactSidebarProps {
  students: StudentEntity[];
  classes: ClassEntity[];
  threads: ChatThread[];
  messages: ChatMessage[];
  activeStudentId: string | null;
  searchQuery: string;
  filter: ChatContactFilter;
  onSearchChange: (q: string) => void;
  onFilterChange: (f: ChatContactFilter) => void;
  onSelectStudent: (studentId: string) => void;
}

function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export const ChatContactSidebar: React.FC<ChatContactSidebarProps> = ({
  students,
  classes,
  threads,
  messages,
  activeStudentId,
  searchQuery,
  filter,
  onSearchChange,
  onFilterChange,
  onSelectStudent,
}) => {
  const navigate = useNavigate();
  const [actionStudentId, setActionStudentId] = useState<string | null>(null);

  const rows = students
    .map((student) => {
      const thread = threads.find((t) => t.id === student.id);
      const threadMsgs = messages.filter((m) => m.threadId === student.id);
      const lastMsg = threadMsgs[threadMsgs.length - 1];
      const studentClasses = classes.filter((c) => c.studentIds.includes(student.id));
      const online = isUserOnline(student.id);
      const lastIso = thread?.lastMessageAt || lastMsg?.createdAt || '';
      const lastMs = lastIso ? new Date(lastIso).getTime() : 0;

      let preview = 'Belum ada pesan';
      if (lastMsg) {
        if (lastMsg.deletedAt) preview = 'Pesan ini dihapus';
        else if (lastMsg.text) preview = `${lastMsg.senderRole === 'guru' ? 'Anda: ' : ''}${lastMsg.text}`;
        else if (lastMsg.attachments?.length) preview = 'Mengirim lampiran berkas';
      }

      return {
        student,
        thread,
        studentClasses,
        online,
        lastMsg,
        lastIso,
        lastMs,
        preview,
        unread: thread?.unreadForTeacher || 0,
        pinned: Boolean(thread?.pinned),
        muted: Boolean(thread?.muted),
        flagged: Boolean(thread?.labels?.includes('perlu-tindak-lanjut')),
      };
    })
    .filter((row) => {
      if (filter === 'unread' && row.unread === 0) return false;
      if (filter === 'followup' && !row.flagged) return false;
      if (
        filter !== 'all' &&
        filter !== 'unread' &&
        filter !== 'followup' &&
        !row.studentClasses.some((c) => c.id === filter)
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.student.name.toLowerCase().includes(q) ||
          row.student.hanzi.includes(q) ||
          row.studentClasses.some((c) => c.code.toLowerCase().includes(q))
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.lastMs - a.lastMs;
    });

  const actionRow = actionStudentId ? rows.find((r) => r.student.id === actionStudentId) : null;

  return (
    <aside className="w-full md:w-[340px] md:border-r md:border-line flex flex-col bg-canvas shrink-0 h-full overflow-hidden">
      {/* Mobile Minimalist Terracotta Header (< md) */}
      <div className="md:hidden bg-primary text-white px-4 pt-safe pt-3 pb-4 shrink-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/guru')}
              aria-label="Kembali ke beranda"
              className="w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer tap-press shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>
            <h1 className="font-semibold text-[20px] text-white truncate">Pesan Siswa</h1>
          </div>
          <span className="text-xs font-medium text-white/90 shrink-0 tabular-nums">
            {rows.length} kontak
          </span>
        </div>

        <div className="relative">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted text-[18px] pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari siswa atau kode kelas..."
            className="w-full h-11 pl-10 pr-10 rounded-full bg-surface text-base md:text-sm text-ink placeholder:text-ink-subtle outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Bersihkan pencarian"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-ink-muted cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-xs font-medium">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'unread', label: 'Belum dibaca' },
            { id: 'followup', label: 'Tindak lanjut' },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => onFilterChange(chip.id)}
              className={`min-h-[36px] px-3.5 rounded-full whitespace-nowrap cursor-pointer transition-colors tap-press shrink-0 ${
                filter === chip.id
                  ? 'bg-surface text-primary font-semibold'
                  : 'bg-surface/15 text-white hover:bg-surface/25'
              }`}
            >
              {chip.label}
            </button>
          ))}
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => onFilterChange(cls.id)}
              className={`min-h-[36px] px-3.5 rounded-full whitespace-nowrap cursor-pointer transition-colors tap-press shrink-0 ${
                filter === cls.id
                  ? 'bg-surface text-primary font-semibold'
                  : 'bg-surface/15 text-white hover:bg-surface/25'
              }`}
            >
              {cls.code}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Header (>= md) */}
      <div className="hidden md:block p-3.5 border-b border-line bg-surface space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm text-ink flex items-center gap-1.5">
            <span className="material-symbols-outlined text-primary text-[18px]">chat</span>
            <span>Pesan Siswa</span>
          </h2>
          <span className="text-xs font-medium text-primary tabular-nums">{rows.length} kontak</span>
        </div>

        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-2.5 text-ink-subtle text-[16px] pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari nama siswa atau kode kelas..."
            className="w-full h-9 pl-9 pr-3 text-xs rounded-lg bg-canvas border border-line focus:bg-surface focus:border-primary outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs font-medium no-scrollbar">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'unread', label: 'Belum dibaca' },
            { id: 'followup', label: 'Perlu tindak lanjut' },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => onFilterChange(chip.id)}
              className={`px-2.5 py-1 rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                filter === chip.id
                  ? 'bg-primary text-white font-semibold'
                  : 'bg-canvas border border-line text-ink-muted hover:text-ink'
              }`}
            >
              {chip.label}
            </button>
          ))}
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => onFilterChange(cls.id)}
              className={`px-2.5 py-1 rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                filter === cls.id
                  ? 'bg-primary text-white font-semibold'
                  : 'bg-canvas border border-line text-ink-muted hover:text-ink'
              }`}
            >
              {cls.code}
            </button>
          ))}
        </div>
      </div>

      {/* Contact Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-line custom-scrollbar bg-surface md:bg-transparent">
        {rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted space-y-2">
            <span className="material-symbols-outlined text-[24px] text-line-strong">
              chat_bubble_outline
            </span>
            <p className="font-medium text-ink-muted">
              Tidak ada percakapan yang cocok dengan filter ini.
            </p>
          </div>
        ) : (
          rows.map((row) => {
            const isSelected = activeStudentId === row.student.id;
            return (
              <div
                key={row.student.id}
                onClick={() => onSelectStudent(row.student.id)}
                className={`px-4 py-3.5 min-h-[64px] flex items-center gap-3 cursor-pointer transition-colors group ${
                  isSelected ? 'bg-primary-soft' : 'hover:bg-surface active:bg-canvas'
                }`}
              >
                <div className="relative shrink-0">
                  <Avatar name={row.student.name} size="sm" />
                  {row.online && (
                    <span
                      title="Online"
                      className="w-2.5 h-2.5 rounded-full bg-success ring-2 ring-surface absolute bottom-0 right-0"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm md:text-xs font-semibold text-ink truncate">
                      {row.student.name}
                    </h4>
                    <span className="text-xs text-ink-muted tabular-nums shrink-0">
                      {formatShortTime(row.lastIso)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1.5">
                    <p className="text-xs text-ink-muted truncate flex-1">{row.preview}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      {row.flagged && (
                        <span
                          className="material-symbols-outlined text-[15px] text-primary"
                          title="Perlu tindak lanjut"
                        >
                          flag
                        </span>
                      )}
                      {row.muted && (
                        <span
                          className="material-symbols-outlined text-[15px] text-ink-muted"
                          title="Bisukan notifikasi"
                        >
                          volume_off
                        </span>
                      )}
                      {row.pinned && (
                        <span
                          className="material-symbols-outlined text-[15px] text-primary"
                          title="Disematkan"
                        >
                          push_pin
                        </span>
                      )}
                      {row.unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center tabular-nums">
                          {row.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActionStudentId(row.student.id);
                  }}
                  aria-label={`Opsi percakapan ${row.student.name}`}
                  className="w-9 h-9 md:w-8 md:h-8 rounded-full text-ink-muted hover:text-primary hover:bg-canvas flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]">more_vert</span>
                </button>
              </div>
            );
          })
        )}
      </div>

      <BottomSheet
        isOpen={Boolean(actionRow)}
        onClose={() => setActionStudentId(null)}
        title={actionRow ? actionRow.student.name : 'Opsi Percakapan'}
      >
        {actionRow && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                dbActions.toggleThreadPin(actionRow.student.id);
                setActionStudentId(null);
              }}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-canvas hover:bg-primary-soft border border-line text-xs font-medium text-ink flex items-center gap-3 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] text-primary">push_pin</span>
              <span>{actionRow.pinned ? 'Lepas sematan percakapan' : 'Sematkan percakapan di atas'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                dbActions.toggleThreadMute(actionRow.student.id);
                setActionStudentId(null);
              }}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-canvas hover:bg-primary-soft border border-line text-xs font-medium text-ink flex items-center gap-3 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] text-primary">
                {actionRow.muted ? 'volume_up' : 'volume_off'}
              </span>
              <span>{actionRow.muted ? 'Bunyikan notifikasi pesan' : 'Bisukan notifikasi pesan'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                dbActions.toggleThreadLabel(actionRow.student.id, 'perlu-tindak-lanjut');
                setActionStudentId(null);
              }}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-canvas hover:bg-primary-soft border border-line text-xs font-medium text-ink flex items-center gap-3 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] text-primary">flag</span>
              <span>{actionRow.flagged ? 'Hapus tanda tindak lanjut' : 'Tandai perlu tindak lanjut'}</span>
            </button>
          </div>
        )}
      </BottomSheet>
    </aside>
  );
};
