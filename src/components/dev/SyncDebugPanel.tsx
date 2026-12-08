import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isVisibleTo, normalizeTargetSpec, useDb } from '../../store/db';
import { readOutboxMirrorSync, useOfflineSyncStats } from '../../lib/sync/outboxIdb';
import { isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import { toPgUuid, useInitialSyncLoading } from '../../lib/supabase/repos/shared';
import { getUpdatedAtByKeySnapshot, isRealtimeSyncConnected } from '../../lib/supabase/repos/syncBridge';
import { Button, Select } from '../ui';

type InspectItem =
  | {
      kind: 'material';
      id: string;
      title: string;
      status: string;
      target: ReturnType<typeof normalizeTargetSpec>;
    }
  | {
      kind: 'quiz';
      id: string;
      title: string;
      status: string;
      target: ReturnType<typeof normalizeTargetSpec>;
    };

export const SyncDebugPanel: React.FC = () => {
  const location = useLocation();
  const { user } = useAuth();
  const { db } = useDb();
  const syncStats = useOfflineSyncStats();
  const initialSyncLoading = useInitialSyncLoading();

  const isDebugActive =
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    new URLSearchParams(location.search).get('debug') === '1';

  const [collapsed, setCollapsed] = useState(false);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [serverProbe, setServerProbe] = useState<string | null>(null);
  const [probingServer, setProbingServer] = useState(false);

  const items: InspectItem[] = useMemo(() => {
    const mats: InspectItem[] = db.materials.map((m) => ({
      kind: 'material',
      id: m.id,
      title: m.title,
      status: m.status,
      target: normalizeTargetSpec(m.target, m.classIds, m.studentIds),
    }));
    const quizzes: InspectItem[] = db.quizzes.map((q) => ({
      kind: 'quiz',
      id: q.id,
      title: q.title,
      status: q.status,
      target: normalizeTargetSpec(q.target, q.classIds, q.studentIds),
    }));
    return [...mats, ...quizzes];
  }, [db.materials, db.quizzes]);

  const activeItem =
    items.find((i) => `${i.kind}:${i.id}` === selectedKey) || items[0] || null;

  const targetStudent = useMemo(() => {
    if (selectedStudentId) {
      return db.students.find((s) => s.id === selectedStudentId) || { id: selectedStudentId };
    }
    if (user?.role === 'siswa' && user.id) {
      return (
        db.students.find((s) => s.id === user.id || s.id === user.studentId) || {
          id: user.studentId || user.id,
        }
      );
    }
    return db.students[0] || null;
  }, [db.students, selectedStudentId, user]);

  if (!isDebugActive) return null;

  const outboxItems = readOutboxMirrorSync();
  const updatedAtMap = getUpdatedAtByKeySnapshot();
  const outboxEntry = activeItem
    ? outboxItems.find((o) => o.collection === activeItem.kind && o.id === activeItem.id)
    : undefined;
  const serverAckTime = activeItem ? updatedAtMap[`${activeItem.kind}:${activeItem.id}`] : undefined;

  const inLocalState = Boolean(activeItem);
  const isInOutbox = Boolean(outboxEntry);
  const isSentToServer = !isSupabaseConfigured
    ? false
    : Boolean(serverAckTime) || (!isInOutbox && inLocalState);

  let visibleToStudent = false;
  let missingReason = '-';

  if (!activeItem) {
    missingReason = initialSyncLoading ? 'belum ter-hydrate' : 'tidak ada item';
  } else if (activeItem.status !== 'published') {
    missingReason = 'status draft';
  } else if (initialSyncLoading || isInOutbox) {
    missingReason = 'belum ter-hydrate';
  } else if (!targetStudent) {
    missingReason = 'belum ter-hydrate';
  } else {
    visibleToStudent = isVisibleTo(activeItem.target, targetStudent, db);
    if (!visibleToStudent) {
      if (activeItem.target.mode === 'classes') {
        const targetClassIds = activeItem.target.classIds || [];
        const hasTargetClasses = db.classes.some((c) => targetClassIds.includes(c.id));
        if (!hasTargetClasses || targetClassIds.length === 0) {
          missingReason = 'target tidak cocok';
        } else {
          missingReason = 'siswa bukan anggota kelas';
        }
      } else {
        missingReason = 'target tidak cocok';
      }
    }
  }

  const probeServer = async () => {
    if (!activeItem || !isSupabaseConfigured || !supabase) {
      setServerProbe('Supabase tidak aktif (mode lokal).');
      return;
    }
    setProbingServer(true);
    try {
      const pgId = toPgUuid(activeItem.id);
      if (activeItem.kind === 'material') {
        const { data, error } = await supabase
          .from('shared_docs')
          .select('id, status, updated_at, target_mode')
          .eq('id', pgId)
          .maybeSingle();
        if (error) setServerProbe(`Error server: ${error.message}`);
        else if (!data) setServerProbe('Belum ditemukan di tabel shared_docs.');
        else setServerProbe(`Ada di server (${data.status}, target: ${data.target_mode})`);
      } else {
        const { data, error } = await supabase
          .from('quizzes')
          .select('id, status, updated_at, target_mode')
          .eq('id', pgId)
          .maybeSingle();
        if (error) setServerProbe(`Error server: ${error.message}`);
        else if (!data) setServerProbe('Belum ditemukan di tabel quizzes.');
        else setServerProbe(`Ada di server (${data.status}, target: ${data.target_mode})`);
      }
    } finally {
      setProbingServer(false);
    }
  };

  return (
    <aside
      aria-label="Panel Diagnostik Sinkronisasi Dev"
      className="fixed bottom-16 sm:bottom-4 left-4 z-[90] w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-line bg-surface shadow-float text-xs text-ink"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-line bg-canvas rounded-t-xl">
        <div className="flex items-center gap-1.5 font-semibold">
          <span className="material-symbols-outlined text-[16px] text-primary">bug_report</span>
          <span>Diagnostik Sinkron (?debug=1)</span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="px-2 py-0.5 rounded border border-line bg-surface text-ink-muted hover:text-ink cursor-pointer"
        >
          {collapsed ? 'Buka' : 'Tutup'}
        </button>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2.5 max-h-72 overflow-y-auto">
          {items.length > 0 && (
            <Select
              value={activeItem ? `${activeItem.kind}:${activeItem.id}` : ''}
              onChange={(e) => {
                setSelectedKey(e.target.value);
                setServerProbe(null);
              }}
              aria-label="Pilih item untuk diperiksa"
            >
              {items.map((it) => (
                <option key={`${it.kind}:${it.id}`} value={`${it.kind}:${it.id}`}>
                  [{it.kind === 'material' ? 'Materi' : 'Kuis'}] {it.title} ({it.status})
                </option>
              ))}
            </Select>
          )}

          {db.students.length > 0 && (
            <Select
              value={targetStudent?.id || ''}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              aria-label="Pilih siswa uji"
            >
              {db.students.map((st) => (
                <option key={st.id} value={st.id}>
                  Siswa: {st.name || st.email}
                </option>
              ))}
            </Select>
          )}

          <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 bg-canvas p-2.5 rounded-lg border border-line">
            <dt className="text-ink-muted">State {user?.role === 'guru' ? 'guru' : 'lokal'}</dt>
            <dd className="font-semibold text-right">{inLocalState ? 'Ya' : 'Tidak'}</dd>

            <dt className="text-ink-muted">Masuk outbox</dt>
            <dd className="font-semibold text-right">
              {isInOutbox ? `Ya (${syncStats.pendingOutboxCount} antrean)` : 'Tidak'}
            </dd>

            <dt className="text-ink-muted">Terkirim ke server</dt>
            <dd className="font-semibold text-right">
              {!isSupabaseConfigured ? 'Mode lokal' : isSentToServer ? 'Ya' : 'Belum'}
            </dd>

            <dt className="text-ink-muted">Ada di state siswa</dt>
            <dd className="font-semibold text-right">{visibleToStudent ? 'Ya' : 'Tidak'}</dd>

            <dt className="text-ink-muted">Realtime channel</dt>
            <dd className="font-semibold text-right">
              {isRealtimeSyncConnected() ? 'Tersambung' : 'Terputus'}
            </dd>

            {!visibleToStudent && (
              <>
                <dt className="text-ink-muted">Alasan tidak muncul</dt>
                <dd className="font-semibold text-right text-danger">{missingReason}</dd>
              </>
            )}
          </dl>

          {serverProbe && (
            <p className="text-ink-muted bg-canvas px-2.5 py-1.5 rounded border border-line">
              {serverProbe}
            </p>
          )}

          <div className="flex items-center justify-end">
            <Button
              size="sm"
              variant="secondary"
              disabled={!activeItem || probingServer}
              onClick={() => void probeServer()}
            >
              {probingServer ? 'Memeriksa...' : 'Cek Server'}
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
};
