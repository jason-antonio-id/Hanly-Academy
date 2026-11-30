import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  isUserOnline,
  useDb,
  usePresenceMap,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/Branding';
import { ChatContactSidebar, ChatContactFilter } from '../components/chat/ChatContactSidebar';
import { ChatConversationPane } from '../components/chat/ChatConversationPane';
import { ChatStudentInfoPanel } from '../components/chat/ChatStudentInfoPanel';
import { BottomSheet } from '../components/mobile/BottomSheet';
import { useVisualViewport } from '../hooks/useVisualViewport';

export const GuruChatScreen: React.FC = () => {
  const { studentId: paramStudentId } = useParams<{ studentId?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { db } = useDb();
  const { keyboardOffset } = useVisualViewport();
  usePresenceMap();

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    paramStudentId || db.students[0]?.id || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ChatContactFilter>('all');
  const [showInfoPanel, setShowInfoPanel] = useState(true);
  const [mobileInfoOpen, setMobileInfoOpen] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(paramStudentId));

  useEffect(() => {
    if (paramStudentId && db.students.some((s) => s.id === paramStudentId)) {
      setSelectedStudentId(paramStudentId);
      setMobileShowThread(true);
    } else if (!paramStudentId) {
      setMobileShowThread(false);
    }
  }, [paramStudentId, db.students]);

  const activeStudent = useMemo(
    () => db.students.find((s) => s.id === selectedStudentId) || db.students[0] || null,
    [db.students, selectedStudentId]
  );

  const activeThread = activeStudent
    ? db.chatThreads.find((t) => t.id === activeStudent.id)
    : undefined;

  const isOnline = activeStudent ? isUserOnline(activeStudent.id) : false;

  const handleSelectStudent = (sid: string) => {
    setSelectedStudentId(sid);
    setMobileShowThread(true);
    navigate(`/guru/chat/${sid}`);
  };

  const handleMobileBack = () => {
    setMobileShowThread(false);
    navigate('/guru/chat', { replace: true });
  };

  const needsBottomClearance = keyboardOffset === 0 && !paramStudentId;

  return (
    <div
      className={`bg-surface flex overflow-hidden flex-1 min-h-0 h-full rounded-none border-0 lg:rounded-xl lg:border lg:border-line lg:h-[calc(100dvh-7rem)] lg:min-h-[500px] ${
        needsBottomClearance ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0' : ''
      }`}
    >
      <div className={`${mobileShowThread ? 'hidden md:flex' : 'flex w-full'} md:w-auto h-full`}>
        <ChatContactSidebar
          students={db.students}
          classes={db.classes}
          threads={db.chatThreads}
          messages={db.chatMessages}
          activeStudentId={activeStudent?.id || null}
          searchQuery={searchQuery}
          filter={filter}
          onSearchChange={setSearchQuery}
          onFilterChange={setFilter}
          onSelectStudent={handleSelectStudent}
        />
      </div>

      <div
        className={`flex-1 flex flex-col min-w-0 h-full ${
          !mobileShowThread ? 'hidden md:flex' : 'flex'
        }`}
      >
        {activeStudent ? (
          <>
            <div className="bg-primary text-white px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 md:px-4 md:py-4 lg:bg-surface lg:text-ink lg:px-5 lg:pt-6 lg:pb-4 lg:border-b lg:border-line flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleMobileBack}
                  aria-label="Kembali ke daftar kontak"
                  className="md:hidden w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center cursor-pointer tap-press shrink-0"
                >
                  <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                </button>
                <div className="relative shrink-0">
                  <Avatar name={activeStudent.name} size="sm" />
                  {isOnline && (
                    <span className="w-2.5 h-2.5 rounded-full bg-success ring-2 ring-surface absolute bottom-0 right-0" />
                  )}
                </div>
                <div className="min-w-0 pt-0.5">
                  <h2 className="font-semibold text-sm text-white lg:text-ink truncate leading-snug">
                    {activeStudent.name}
                    {activeStudent.hanzi && (
                      <>
                        {' '}
                        <span className="font-chinese font-normal text-white/85 lg:text-primary">
                          ({activeStudent.hanzi})
                        </span>
                      </>
                    )}
                  </h2>
                  <p className="text-xs text-white/85 lg:text-ink-muted truncate mt-0.5">
                    {[
                      isOnline ? 'online' : activeStudent.univ || 'Siswa',
                      activeStudent.hskLevel,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 1280) {
                    setMobileInfoOpen(true);
                  } else {
                    setShowInfoPanel((v) => !v);
                  }
                }}
                aria-label="Info mahasiswa"
                className={`w-11 h-11 lg:w-auto lg:h-auto lg:px-3 lg:py-1.5 rounded-full lg:rounded-lg lg:border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors shrink-0 tap-press ${
                  showInfoPanel
                    ? 'bg-surface/15 text-white lg:bg-primary-soft lg:border-primary-border lg:text-primary'
                    : 'bg-surface/15 text-white lg:bg-canvas lg:border-line lg:text-ink-muted lg:hover:text-ink'
                }`}
              >
                <span className="material-symbols-outlined text-[20px] lg:text-[18px]">dock_to_left</span>
                <span className="hidden lg:inline">Info Siswa</span>
              </button>
            </div>

            <ChatConversationPane
              db={db}
              threadId={activeStudent.id}
              userRole="guru"
              userId={user?.id || db.teacherProfile?.id || 'guru'}
              thread={activeThread}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-xs text-ink-muted">
            Pilih siswa untuk membuka percakapan bimbingan dengan {db.teacherProfile?.name || 'Pengajar'}.
          </div>
        )}
      </div>

      {showInfoPanel && activeStudent && (
        <div className="hidden xl:flex h-full">
          <ChatStudentInfoPanel
            student={activeStudent}
            db={db}
            onClose={() => setShowInfoPanel(false)}
          />
        </div>
      )}

      {activeStudent && (
        <BottomSheet
          isOpen={mobileInfoOpen}
          onClose={() => setMobileInfoOpen(false)}
          title={`Info · ${activeStudent.name}`}
        >
          <ChatStudentInfoPanel student={activeStudent} db={db} embedded />
        </BottomSheet>
      )}
    </div>
  );
};
