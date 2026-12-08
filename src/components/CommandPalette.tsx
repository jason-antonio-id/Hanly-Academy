import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useMotionSafe } from '../lib/motion';
import { useDb, isVisibleTo, isAgendaVisibleToStudent } from '../store/db';
import { STUDENT_NAV, TEACHER_NAV } from '../config/nav';
import { formatDateID } from '../lib/date';
import { ScrollArea } from './ui';

export interface CommandPaletteItem {
  id: string;
  category: string;
  title: string;
  subtitle?: string;
  icon: string;
  path: string;
}

interface CommandPaletteProps {
  isOpen: boolean;
  role: 'siswa' | 'guru';
  userEmail?: string;
  onClose: () => void;
}

const RECENT_KEY = 'hanly_cmd_recent_v1';

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  role,
  userEmail = '',
  onClose,
}) => {
  const { db } = useDb();
  const navigate = useNavigate();
  const reduced = useMotionSafe();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`${RECENT_KEY}_${role}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const currentStudent = useMemo(
    () =>
      role === 'siswa'
        ? db.students.find((s) => s.email.toLowerCase() === userEmail.toLowerCase()) || db.students[0]
        : null,
    [role, db.students, userEmail]
  );

  const allItems = useMemo<CommandPaletteItem[]>(() => {
    const list: CommandPaletteItem[] = [];
    const navSections = role === 'guru' ? TEACHER_NAV : STUDENT_NAV;

    navSections.forEach((sec) => {
      sec.items.forEach((item) => {
        list.push({
          id: `nav-${item.path}`,
          category: 'Halaman',
          title: item.title,
          subtitle: sec.sectionTitle,
          icon: item.icon,
          path: item.path,
        });
      });
    });

    const visibleClasses =
      role === 'guru'
        ? db.classes
        : db.classes.filter((c) => currentStudent && c.studentIds.includes(currentStudent.id));
    visibleClasses.forEach((c) => {
      list.push({
        id: `cls-${c.id}`,
        category: 'Kelas',
        title: `${c.code} · ${c.name}`,
        subtitle: `${c.level} · ${c.scheduleText}`,
        icon: 'groups',
        path: role === 'guru' ? '/guru/kelas' : '/siswa/kelas',
      });
    });

    if (role === 'guru') {
      db.students.forEach((s) => {
        list.push({
          id: `stu-${s.id}`,
          category: 'Siswa',
          title: `${s.name} (${s.hanzi})`,
          subtitle: `${s.univ || 'Siswa'} · Buka Chat`,
          icon: 'person',
          path: `/guru/chat/${s.id}`,
        });
      });
    }

    const visibleAgendas = db.agendas.filter(
      (a) => !a.cancelled && (role === 'guru' || isAgendaVisibleToStudent(a, currentStudent, db))
    );
    visibleAgendas.slice(0, 15).forEach((a) => {
      list.push({
        id: `agd-${a.id}`,
        category: 'Jadwal',
        title: a.title,
        subtitle: `${formatDateID(a.date)} · ${a.start}-${a.end}`,
        icon: 'event',
        path: role === 'guru' ? '/guru/jadwal' : '/siswa/jadwal',
      });
    });

    const visibleMaterials = db.materials.filter(
      (m) =>
        m.status === 'published' &&
        (role === 'guru' ||
          isVisibleTo(
            m.target || {
              mode: m.classIds.length ? 'classes' : 'all',
              classIds: m.classIds,
              studentIds: m.studentIds || [],
            },
            currentStudent,
            db
          ))
    );
    visibleMaterials.forEach((m) => {
      list.push({
        id: `mat-${m.id}`,
        category: 'Materi',
        title: m.title,
        subtitle: `${m.level} · ${m.category}`,
        icon: 'auto_stories',
        path: `${role === 'guru' ? '/guru/materi' : '/siswa/materi'}?buka=${encodeURIComponent(m.id)}`,
      });
    });

    const visibleQuizzes = db.quizzes.filter(
      (q) =>
        role === 'guru' ||
        (q.status === 'published' &&
          isVisibleTo(
            q.target || {
              mode: q.classIds.length ? 'classes' : 'all',
              classIds: q.classIds,
              studentIds: q.studentIds || [],
            },
            currentStudent,
            db
          ))
    );
    visibleQuizzes.forEach((q) => {
      list.push({
        id: `quiz-${q.id}`,
        category: 'Kuis & Latihan',
        title: q.title,
        subtitle: `${q.hskLevel} · ${q.questions.length} soal`,
        icon: 'quiz',
        path: role === 'guru' ? `/guru/latihan/${q.id}` : '/siswa/latihan',
      });
    });

    if (role === 'siswa' && currentStudent) {
      db.studentNotes
        .filter((n) => n.studentId === currentStudent.id)
        .forEach((n) => {
          list.push({
            id: `note-${n.id}`,
            category: 'Catatan',
            title: n.title,
            subtitle: n.tags.join(' · '),
            icon: 'edit_note',
            path: `/siswa/catatan?buka=${encodeURIComponent(n.id)}`,
          });
        });

      db.flashcards
        .filter((f) => f.studentId === currentStudent.id)
        .forEach((f) => {
          list.push({
            id: `fc-${f.id}`,
            category: 'Flashcard',
            title: `${f.hanzi} (${f.pinyin})`,
            subtitle: f.meaning,
            icon: 'style',
            path: '/siswa/flashcard',
          });
        });
    } else if (role === 'guru') {
      db.teacherNotes.slice(0, 10).forEach((tn) => {
        const st = db.students.find((s) => s.id === tn.studentId);
        list.push({
          id: `tnote-${tn.id}`,
          category: 'Catatan Siswa',
          title: st ? `${st.name} · ${tn.category}` : tn.category,
          subtitle: tn.body.replace(/<[^>]+>/g, ' ').slice(0, 60),
          icon: 'rate_review',
          path: `/guru/catatan?buka=${encodeURIComponent(tn.id)}`,
        });
      });
    }

    return list;
  }, [role, db, currentStudent]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const recentSet = new Set(recentIds);
      const recentItems = recentIds
        .map((id) => allItems.find((i) => i.id === id))
        .filter((x): x is CommandPaletteItem => Boolean(x));
      const defaults = allItems.filter((i) => i.category === 'Halaman' && !recentSet.has(i.id));
      return [...recentItems, ...defaults].slice(0, 12);
    }
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.subtitle || '').toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [allItems, query, recentIds]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleSelect = (item: CommandPaletteItem) => {
    const updated = [item.id, ...recentIds.filter((id) => id !== item.id)].slice(0, 5);
    setRecentIds(updated);
    try {
      localStorage.setItem(`${RECENT_KEY}_${role}`, JSON.stringify(updated));
    } catch {
      // ignore storage quota errors
    }
    onClose();
    navigate(item.path);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length > 0 ? (prev - 1 + results.length) % results.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          key="command-palette"
          className="fixed inset-0 z-[115] flex items-stretch sm:items-start justify-center p-0 sm:pt-[10dvh] sm:p-6"
          onKeyDown={handleKeyDown}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-ink/45"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Pencarian Cepat"
            initial={{ opacity: 0, y: reduced ? 0 : -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -8 }}
            transition={{ duration: reduced ? 0.01 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full sm:max-w-2xl bg-primary sm:bg-surface sm:rounded-sheet sm:border sm:border-line shadow-float overflow-hidden flex flex-col h-dvh sm:h-auto sm:max-h-[75dvh]"
          >
            <div className="pt-safe px-4 pt-3 pb-6 sm:p-0 shrink-0">
              <div className="flex sm:hidden items-center justify-between mb-3 text-white">
                <h3 className="text-base font-semibold">Cari di Hanly</h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pencarian"
                  className="w-11 h-11 -mr-1 rounded-full bg-surface/15 text-white flex items-center justify-center cursor-pointer tap-press"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
              <div className="flex items-center gap-2.5 px-4 sm:px-5 py-2 sm:py-3 rounded-full sm:rounded-none bg-surface sm:bg-canvas sm:border-b sm:border-line min-h-[44px]">
                <span className="material-symbols-outlined text-ink-subtle text-[18px] shrink-0">search</span>
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    role === 'guru'
                      ? 'Cari siswa, kelas, materi, kuis...'
                      : 'Cari kelas, materi, kuis, catatan...'
                  }
                  className="flex-1 bg-transparent text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Hapus kata kunci"
                    className="sm:hidden w-9 h-9 rounded-full bg-canvas text-ink-subtle flex items-center justify-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pencarian"
                  className="hidden sm:inline-flex px-2.5 py-1 text-xs font-medium text-ink-muted bg-surface border border-line rounded-lg hover:text-ink cursor-pointer"
                >
                  ESC
                </button>
              </div>
            </div>

            <ScrollArea
              maxHeight="360px"
              className="flex-1 min-h-0 bg-surface rounded-t-sheet sm:rounded-none -mt-3 sm:mt-0"
              innerClassName="divide-y divide-line p-2 pb-safe max-sm:!max-h-full"
              ariaLabel="Hasil pencarian cepat"
            >
              {!query.trim() && recentIds.length > 0 && (
                <p className="px-3.5 py-2 text-xs font-medium text-ink-subtle">
                  Terakhir dibuka &amp; pintasan
                </p>
              )}

              {results.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <span className="material-symbols-outlined text-[24px] text-ink-subtle">search_off</span>
                  <p className="text-sm font-medium text-ink">Tidak ditemukan hasil yang cocok</p>
                  <p className="text-xs text-ink-muted">
                    Coba kata kunci lain seperti nama kelas, materi HSK, atau judul kuis.
                  </p>
                </div>
              ) : (
                results.map((item, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(item)}
                      className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isActive ? 'bg-primary-soft text-ink' : 'hover:bg-canvas text-ink'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive ? 'bg-primary text-white' : 'bg-canvas text-ink-muted'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{item.title}</p>
                          {item.subtitle && (
                            <p className="text-xs text-ink-muted truncate">{item.subtitle}</p>
                          )}
                        </div>
                      </div>

                      <span className="text-xs font-medium text-ink-subtle shrink-0">
                        {item.category}
                      </span>
                    </button>
                  );
                })
              )}
            </ScrollArea>

            <div className="hidden sm:flex px-4 py-2.5 border-t border-line bg-canvas items-center justify-between text-xs text-ink-subtle">
              <span>Gunakan panah atas/bawah untuk memilih</span>
              <span className="font-medium text-ink-muted">Enter untuk buka</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
