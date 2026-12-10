import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../store/db';
import { isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import { toPgUuid } from '../../lib/supabase/repos/shared';
import { isAppOnline } from '../../lib/sync/connectivity';
import { getLiveRepo } from '../../store/live';
import { Badge, Button } from '../ui';

interface ActiveLiveBannerSession {
  id: string;
  code: string;
  quizTitle: string;
  status: 'lobby' | 'running';
  classId?: string;
}

export const LiveQuizBanner: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeSession, setActiveSession] = useState<ActiveLiveBannerSession | null>(null);

  const student = useMemo(() => {
    if (!user || user.role !== 'siswa') return null;
    return (
      db.students.find(
        (s) =>
          (user.studentId && s.id === user.studentId) ||
          s.email.toLowerCase() === (user.email || '').toLowerCase()
      ) || null
    );
  }, [db.students, user]);

  const enrolledClassIds = useMemo(() => {
    if (!student) return [] as string[];
    return db.classes.filter((c) => c.studentIds.includes(student.id)).map((c) => c.id);
  }, [db.classes, student]);

  const enrolledClassLookup = useMemo(() => {
    const set = new Set<string>();
    for (const id of enrolledClassIds) {
      set.add(id);
      set.add(toPgUuid(id));
    }
    return set;
  }, [enrolledClassIds]);

  const hiddenRoute =
    location.pathname.startsWith('/siswa/live') || location.pathname.startsWith('/join');

  useEffect(() => {
    if (!user || user.role !== 'siswa' || hiddenRoute) {
      setActiveSession(null);
      return;
    }

    let cancelled = false;

    const loadActive = async () => {
      try {
        if (isSupabaseConfigured && supabase && isAppOnline()) {
          const { data } = await supabase
            .from('live_sessions')
            .select('id, join_code, quiz_title, status, class_id')
            .in('status', ['lobby', 'question', 'reveal', 'leaderboard'])
            .order('created_at', { ascending: false })
            .limit(5);

          if (cancelled) return;
          const match = (data || []).find(
            (row) => !row.class_id || enrolledClassLookup.has(row.class_id)
          );
          if (match) {
            setActiveSession({
              id: match.id,
              code: match.join_code,
              quizTitle: match.quiz_title,
              status: match.status === 'lobby' ? 'lobby' : 'running',
              classId: match.class_id || undefined,
            });
          } else {
            setActiveSession(null);
          }
          return;
        }

        const list = await getLiveRepo().listSessions();
        if (cancelled) return;
        const match = list.find(
          (s) =>
            (s.status === 'lobby' || s.status === 'running') &&
            (!s.classId ||
              enrolledClassLookup.has(s.classId) ||
              enrolledClassLookup.has(toPgUuid(s.classId)))
        );
        setActiveSession(
          match
            ? {
                id: match.id,
                code: match.code,
                quizTitle: match.quizTitle,
                status: match.status === 'lobby' ? 'lobby' : 'running',
                classId: match.classId,
              }
            : null
        );
      } catch {}
    };

    void loadActive();

    if (isSupabaseConfigured && supabase && isAppOnline()) {
      const ch = supabase
        .channel(`student-live-banner-${user.id || 'anon'}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'live_sessions' },
          () => void loadActive()
        )
        .subscribe();

      return () => {
        cancelled = true;
        void supabase?.removeChannel(ch);
      };
    }

    const interval = window.setInterval(() => void loadActive(), 5000);
    const onStorage = () => void loadActive();
    window.addEventListener('storage', onStorage);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('storage', onStorage);
    };
  }, [enrolledClassLookup, hiddenRoute, user]);

  if (!activeSession || hiddenRoute) return null;

  return (
    <div
      role="region"
      aria-label="Kuis Live Aktif"
      className="mb-3 p-3.5 rounded-xl bg-primary-soft border border-primary-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]">bolt</span>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="primary">{activeSession.code}</Badge>
            <Badge tone={activeSession.status === 'running' ? 'success' : 'neutral'}>
              {activeSession.status === 'running' ? 'Sedang Berlangsung' : 'Lobi Terbuka'}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm font-semibold text-ink truncate mt-1">
            Kuis Live: {activeSession.quizTitle}
          </p>
        </div>
      </div>

      <Button
        size="sm"
        icon="play_arrow"
        onClick={() => navigate(`/siswa/live/${activeSession.code}`)}
        className="shrink-0"
      >
        Gabung Sekarang
      </Button>
    </div>
  );
};
