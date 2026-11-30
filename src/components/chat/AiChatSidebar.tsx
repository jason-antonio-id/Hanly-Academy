import React, { useMemo, useState } from 'react';
import type { TutorChatSession } from '../../store/types';
import { ConfirmModal } from '../ConfirmModal';
import { Button } from '../ui';
import { groupSessionsByDate } from './aiChatUtils';

interface AiChatSidebarProps {
  sessions: TutorChatSession[];
  activeSessionId?: string;
  titleLabel: string;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onRenameSession: (sessionId: string, nextTitle: string) => void;
  onTogglePin: (sessionId: string, pinned: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onDeleteAllSessions: () => void;
}

export const AiChatSidebar: React.FC<AiChatSidebarProps> = ({
  sessions,
  activeSessionId,
  titleLabel,
  onSelectSession,
  onNewChat,
  onRenameSession,
  onTogglePin,
  onDeleteSession,
  onDeleteAllSessions,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q));
  }, [sessions, search]);

  const pinnedSessions = useMemo(
    () =>
      filtered
        .filter((s) => Boolean(s.pinned))
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)),
    [filtered]
  );

  const groupedUnpinned = useMemo(
    () => groupSessionsByDate(filtered.filter((s) => !s.pinned)),
    [filtered]
  );

  const commitRename = (sessionId: string) => {
    const clean = editingTitle.trim();
    if (clean) {
      onRenameSession(sessionId, clean);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const renderSessionRow = (s: TutorChatSession) => {
    const isActive = s.id === activeSessionId;
    const isEditing = editingId === s.id;

    return (
      <div
        key={s.id}
        className={`group rounded-lg border px-2.5 py-2 transition-colors ${
          isActive
            ? 'bg-primary-soft border-primary-border text-ink'
            : 'bg-surface border-transparent hover:bg-canvas hover:border-line text-ink-muted'
        }`}
      >
        {isEditing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitRename(s.id);
            }}
            className="flex items-center gap-1"
          >
            <input
              autoFocus
              value={editingTitle}
              onChange={(e) => setEditingTitle(e.target.value)}
              onBlur={() => commitRename(s.id)}
              maxLength={60}
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-primary bg-surface text-ink focus:outline-none"
            />
          </form>
        ) : (
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => onSelectSession(s.id)}
              className="flex-1 min-w-0 text-left text-xs font-medium truncate cursor-pointer py-0.5"
              title={s.title}
            >
              {s.title}
            </button>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onTogglePin(s.id, !s.pinned)}
                aria-label={s.pinned ? 'Lepas sematan' : 'Sematkan obrolan'}
                className={`p-1 rounded hover:bg-surface cursor-pointer ${
                  s.pinned ? 'text-primary' : 'text-ink-subtle hover:text-ink'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">push_pin</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(s.id);
                  setEditingTitle(s.title);
                }}
                aria-label="Ubah judul"
                className="p-1 rounded text-ink-subtle hover:text-ink hover:bg-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">edit</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteSession(s.id)}
                aria-label="Hapus obrolan"
                className="p-1 rounded text-ink-subtle hover:text-danger hover:bg-danger-soft cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">delete</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-surface">
      <div className="shrink-0 p-3 border-b border-line space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink truncate">{titleLabel}</span>
          <Button size="sm" icon="add" onClick={onNewChat}>
            Obrolan Baru
          </Button>
        </div>
        <div className="relative flex items-center">
          <span className="material-symbols-outlined text-[16px] text-ink-subtle absolute left-2.5 pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari riwayat obrolan..."
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-canvas border border-line text-xs text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-4 custom-scrollbar">
        {filtered.length === 0 ? (
          <p className="text-xs text-ink-subtle text-center py-8 px-3">
            {sessions.length === 0 ? 'Belum ada riwayat percakapan.' : 'Tidak ada obrolan yang cocok.'}
          </p>
        ) : (
          <>
            {pinnedSessions.length > 0 && (
              <div className="space-y-1">
                <p className="px-2 text-xs font-medium text-ink-subtle">Disematkan</p>
                <div className="space-y-1">{pinnedSessions.map(renderSessionRow)}</div>
              </div>
            )}

            {groupedUnpinned.map((grp) => (
              <div key={grp.group} className="space-y-1">
                <p className="px-2 text-xs font-medium text-ink-subtle">{grp.group}</p>
                <div className="space-y-1">{grp.items.map(renderSessionRow)}</div>
              </div>
            ))}
          </>
        )}
      </div>

      {sessions.length > 0 && (
        <div className="shrink-0 p-2.5 border-t border-line">
          <button
            type="button"
            onClick={() => setConfirmClearAll(true)}
            className="w-full min-h-[38px] px-3 rounded-lg border border-line text-xs font-medium text-danger hover:bg-danger-soft flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
            <span>Hapus semua riwayat</span>
          </button>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmClearAll}
        title="Hapus Semua Riwayat Obrolan?"
        message="Seluruh sesi percakapan dan pesannya pada asisten ini akan dihapus permanen."
        confirmLabel="Ya, Hapus Semua"
        variant="danger"
        onConfirm={() => {
          setConfirmClearAll(false);
          onDeleteAllSessions();
        }}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
};
