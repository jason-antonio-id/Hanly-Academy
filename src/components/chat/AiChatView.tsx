import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ACTIVE_EXAM_REFUSAL } from '../../lib/xiaoBaoGuard';
import { useConnectivity } from '../../lib/sync/connectivity';
import { queueOfflineTutorPrompt, useOfflineAiQueue } from '../../lib/sync/offlineAiQueue';
import {
  buildLocalSessionTitle,
  extractClassDocuments,
  isAiDemoMode,
  loadAiPresentationPackage,
  requestSessionTitle,
  retrieveTopBm25Chunks,
  streamServerAiChat,
  streamSimulatedAiChat,
} from '../../services/ai';
import { checkAndIncrementStudentQuota } from '../../store/aiConsentStore';
import { dbActions, useDb } from '../../store/db';
import type { TutorChatMessage, TutorChatSession } from '../../store/types';
import { showToast } from '../../utils/toast';
import { SyncStatusBadge } from '../SyncStatusBadge';
import { BottomSheet } from '../mobile/BottomSheet';
import { AiBadge } from '../ai/AiTransparencySheet';
import { SaveFlashcardModal } from '../quiz/SaveFlashcardModal';
import { AiChatComposer, type AiChatSource } from './AiChatComposer';
import { AiChatMessageList } from './AiChatMessageList';
import { AiChatSidebar } from './AiChatSidebar';
import { buildDraftLessonSnapshotFromChat } from './aiChatUtils';

interface AiChatViewProps {
  role: 'siswa' | 'guru';
  ownerId: string;
  pseudonymId: string;
  defaultClassId?: string;
  defaultHskLevel?: string;
}

export const AiChatView: React.FC<AiChatViewProps> = ({
  role,
  ownerId,
  pseudonymId,
  defaultClassId = '',
  defaultHskLevel = 'HSK 4',
}) => {
  const { sessionId: routeSessionId } = useParams<{ sessionId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { db } = useDb();

  const baseRoute = role === 'siswa' ? '/siswa/xiaobao' : '/guru/asisten';
  const assistantTitle = role === 'siswa' ? 'Tutor Xiao Bao' : 'Asisten Guru';

  const [input, setInput] = useState(() => searchParams.get('q') || '');
  const [selectedClassId, setSelectedClassId] = useState(defaultClassId);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sharedMsgIds, setSharedMsgIds] = useState<Set<string>>(new Set());
  const [flashcardDraft, setFlashcardDraft] = useState<{
    type: 'kosakata' | 'kalimat';
    hanzi: string;
    meaning: string;
    example: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const connectivity = useConnectivity();
  const offlineQueue = useOfflineAiQueue();
  const pendingTutorCount = offlineQueue.filter((q) => q.type === 'tutor').length;

  const mySessions = useMemo(
    () =>
      (db.tutorSessions || [])
        .filter((s) => s.ownerId === ownerId && s.role === role)
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)),
    [db.tutorSessions, ownerId, role]
  );

  const activeSession: TutorChatSession | undefined = useMemo(() => {
    if (routeSessionId) {
      return mySessions.find((s) => s.id === routeSessionId);
    }
    return mySessions[0];
  }, [mySessions, routeSessionId]);

  const activeMessages = useMemo(() => {
    if (!activeSession) return [];
    return (db.tutorMessages || [])
      .filter((m) => m.sessionId === activeSession.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [db.tutorMessages, activeSession]);

  const classOptions = useMemo(() => {
    if (role === 'siswa') {
      return db.classes
        .filter((c) => c.studentIds.includes(ownerId))
        .map((c) => ({ id: c.id, label: `${c.code} · ${c.level}` }));
    }
    return db.classes.map((c) => ({ id: c.id, label: `${c.code} · ${c.level}` }));
  }, [db.classes, ownerId, role]);

  useEffect(() => {
    if (searchParams.get('q')) {
      setInput(searchParams.get('q') || '');
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('q');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const hasActiveExam = useMemo(
    () =>
      role === 'siswa' &&
      (db.attempts || []).some((a) => a.studentId === ownerId && a.status === 'berjalan'),
    [db.attempts, ownerId, role]
  );

  const classDocs = useMemo(
    () =>
      extractClassDocuments({
        lessons: db.lessonPlans || [],
        materials: db.materials || [],
        classId: selectedClassId || undefined,
      }),
    [db.lessonPlans, db.materials, selectedClassId]
  );

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setStreamingText('');
  };

  const handleNewChat = () => {
    handleStop();
    const created = dbActions.createTutorSession({
      ownerId,
      role,
      classId: selectedClassId || undefined,
      title: 'Obrolan Baru',
    });
    setHistoryOpen(false);
    navigate(`${baseRoute}/${created.id}`);
  };

  const sendMessageFlow = async (
    rawPrompt?: string,
    mode: 'chat' | 'quiz_me' = 'chat',
    source: AiChatSource = 'gemini'
  ) => {
    const clean = (rawPrompt ?? input).trim();
    if (!clean || isStreaming) return;

    let targetSession = activeSession;
    if (!targetSession) {
      targetSession = dbActions.createTutorSession({
        ownerId,
        role,
        classId: selectedClassId || undefined,
        title: hasActiveExam ? 'Ujian sedang berlangsung' : buildLocalSessionTitle(clean),
      });
      navigate(`${baseRoute}/${targetSession.id}`, { replace: true });
    }

    const isFirstTurn =
      activeMessages.length === 0 &&
      (targetSession.title === 'Obrolan Baru' || !targetSession.title);

    if (rawPrompt === undefined || rawPrompt === input) {
      setInput('');
    }

    if (hasActiveExam) {
      dbActions.saveTutorMessage({
        sessionId: targetSession.id,
        ownerId,
        role: 'user',
        text: clean,
      });
      dbActions.saveTutorMessage({
        sessionId: targetSession.id,
        ownerId,
        role: 'assistant',
        text: ACTIVE_EXAM_REFUSAL,
        socraticHint: '',
        grounded: false,
        isOffTopic: true,
        topicTag: 'ujian_aktif',
      });
      showToast(ACTIVE_EXAM_REFUSAL);
      return;
    }

    dbActions.saveTutorMessage({
      sessionId: targetSession.id,
      ownerId,
      role: 'user',
      text: clean,
    });

    if (isFirstTurn) {
      dbActions.updateTutorSession(targetSession.id, {
        title: buildLocalSessionTitle(clean),
      });
      if (source === 'gemini') {
        void requestSessionTitle(clean, role).then((smartTitle) => {
          if (smartTitle) {
            dbActions.updateTutorSession(targetSession!.id, { title: smartTitle });
          }
        });
      }
    }

    const activeCls = db.classes.find((c) => c.id === selectedClassId);
    const hskLevel = activeCls?.level || defaultHskLevel;

    const { chunks: contextChunks, grounded } = retrieveTopBm25Chunks(clean, classDocs, 6);
    const recentTurns = activeMessages.slice(-6).map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
      text: m.text,
    }));

    const isDeviceOffline =
      connectivity !== 'online' || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (isDeviceOffline && source === 'gemini') {
      try {
        await queueOfflineTutorPrompt({
          sessionId: targetSession.id,
          ownerId,
          role,
          pseudonymId,
          classId: selectedClassId || undefined,
          hskLevel,
          message: clean,
          mode,
          turns: recentTurns,
          contextChunks,
        });
        showToast('Offline: pertanyaan diantrekan dan akan dijawab otomatis saat tersambung.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Antrean offline penuh.');
      }
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    setStreamingText('');

    try {
      if (role === 'siswa' && source === 'gemini') {
        const quota = checkAndIncrementStudentQuota(ownerId, 'tutor', selectedClassId || undefined);
        if (!quota.allowed) {
          throw new Error(quota.reason || 'Kuota harian Tutor Xiao Bao (40 pesan/hari) tercapai.');
        }
      }

      const chatInput = {
        pseudonymId,
        role,
        classId: selectedClassId || undefined,
        hskLevel,
        message: clean,
        mode,
        turns: recentTurns,
        contextChunks,
      };
      const out =
        source === 'simulation'
          ? await streamSimulatedAiChat({
              input: chatInput,
              signal: controller.signal,
              onToken: (acc) => setStreamingText(acc),
            })
          : await streamServerAiChat({
              input: chatInput,
              signal: controller.signal,
              onToken: (acc) => setStreamingText(acc),
            });

      dbActions.saveTutorMessage({
        sessionId: targetSession.id,
        ownerId,
        role: 'assistant',
        text: out.answer,
        socraticHint: out.isOffTopic ? '' : out.socraticHint,
        grounded: out.isOffTopic ? false : out.grounded || grounded,
        isOffTopic: out.isOffTopic,
        topicTag: out.topicTag,
        sources: out.isOffTopic
          ? undefined
          : contextChunks.slice(0, 4).map((c) => ({
              id: c.id,
              title: c.title,
              sourceType: c.sourceType,
            })),
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Layanan AI tidak merespons saat ini.';
        showToast(msg);
      } else if (streamingText.trim()) {
        dbActions.saveTutorMessage({
          sessionId: targetSession.id,
          ownerId,
          role: 'assistant',
          text: `${streamingText.trim()}\n\n(Dihentikan pengguna)`,
          grounded,
        });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      setStreamingText('');
    }
  };

  const handleRegenerate = (assistantMsg: TutorChatMessage) => {
    const idx = activeMessages.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;
    const prevUser = [...activeMessages.slice(0, idx)].reverse().find((m) => m.role === 'user');
    if (prevUser) {
      void sendMessageFlow(prevUser.text, 'chat');
    }
  };

  const handleFeedback = (msg: TutorChatMessage, vote: 'up' | 'down') => {
    const nextVote = msg.feedback === vote ? undefined : vote;
    dbActions.updateTutorMessageFeedback(msg.id, nextVote);
    if (nextVote === 'down') {
      dbActions.submitAiReport({
        targetType: 'tutor',
        targetId: msg.id,
        targetTitle: role === 'siswa' ? 'Respons Tutor Xiao Bao' : 'Respons Asisten Guru',
        reason: 'inaccurate_mandarin',
        notes: `Feedback negatif dari ${pseudonymId}: ${msg.text.slice(0, 140)}`,
        reportedBy: pseudonymId,
      });
      showToast('Masukan tercatat untuk peninjauan pengajar.');
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Teks disalin ke papan klip.');
    } catch {
      showToast('Gagal menyalin teks.');
    }
  };

  const handleAskTeacher = (msg: TutorChatMessage) => {
    const idx = activeMessages.findIndex((m) => m.id === msg.id);
    const prevUser = idx > 0 ? activeMessages[idx - 1]?.text : '';
    dbActions.sendChatMessage({
      threadId: ownerId,
      senderRole: 'siswa',
      senderId: ownerId,
      type: 'text',
      text: `Laoshi, saya ingin menanyakan lanjutan dari Xiao Bao: "${prevUser || 'Materi HSK'}" — Ringkasan: ${msg.text.slice(0, 140)}`,
    });
    showToast('Diteruskan ke Chat Laoshi.');
    navigate('/siswa/chat');
  };

  const handleShareWithTeacher = (msg: TutorChatMessage) => {
    const idx = activeMessages.findIndex((m) => m.id === msg.id);
    const prevUser = idx > 0 ? activeMessages[idx - 1]?.text : 'Pertanyaan Siswa';
    dbActions.saveTutorShare({
      studentId: ownerId,
      classId: selectedClassId || undefined,
      question: prevUser,
      aiSummary: msg.text,
      citations: (msg.sources || []).map((s) => s.title),
      topicTag: msg.topicTag || 'umum_hsk',
    });
    setSharedMsgIds((prev) => new Set(prev).add(msg.id));
    showToast('Ringkasan dibagikan ke Laoshi.');
  };

  const handleSendToLessonDesigner = (msg: TutorChatMessage) => {
    const idx = activeMessages.findIndex((m) => m.id === msg.id);
    const prevUser = idx > 0 ? activeMessages[idx - 1]?.text : undefined;
    const activeCls = db.classes.find((c) => c.id === selectedClassId);
    const snapshot = buildDraftLessonSnapshotFromChat({
      answerText: msg.text,
      promptText: prevUser,
      hskLevel: activeCls?.level || defaultHskLevel,
    });
    const created = dbActions.saveLessonPlan({
      ...snapshot,
      classId: selectedClassId || undefined,
      source: 'ai',
      status: 'draft_ai',
      aiInitialSnapshot: snapshot,
    });
    showToast('Draf Rencana Pelajaran dibuat dari percakapan.');
    navigate(`/guru/ai/pelajaran/${created.id}`);
  };

  const handleSaveFlashcard = (msg: TutorChatMessage, type: 'kosakata' | 'kalimat') => {
    const hanziMatch = msg.text.match(/[\u4e00-\u9fff][^\n—(]{0,28}/);
    const hanzi = hanziMatch ? hanziMatch[0].trim() : '';
    setFlashcardDraft({
      type,
      hanzi,
      meaning: msg.socraticHint || '',
      example: msg.text.slice(0, 180),
    });
  };

  const sidebarNode = (
    <AiChatSidebar
      sessions={mySessions}
      activeSessionId={activeSession?.id}
      titleLabel={assistantTitle}
      onSelectSession={(sid) => {
        handleStop();
        setHistoryOpen(false);
        navigate(`${baseRoute}/${sid}`);
      }}
      onNewChat={handleNewChat}
      onRenameSession={(sid, nextTitle) => dbActions.updateTutorSession(sid, { title: nextTitle })}
      onTogglePin={(sid, pinned) => dbActions.updateTutorSession(sid, { pinned })}
      onDeleteSession={(sid) => {
        dbActions.deleteTutorSession(sid);
        if (activeSession?.id === sid) {
          navigate(baseRoute, { replace: true });
        }
      }}
      onDeleteAllSessions={() => {
        dbActions.deleteAllTutorSessions(ownerId, role);
        navigate(baseRoute, { replace: true });
        showToast('Seluruh riwayat obrolan dihapus.');
      }}
    />
  );

  return (
    <div className="flex-1 min-h-0 h-full w-full flex overflow-hidden bg-canvas">
      <aside className="hidden md:flex w-[280px] shrink-0 border-r border-line flex-col min-h-0">
        {sidebarNode}
      </aside>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-canvas">
        <header className="shrink-0 h-14 px-3 sm:px-5 bg-surface border-b border-line flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate(role === 'siswa' ? '/siswa' : '/guru')}
              className="md:hidden w-10 h-10 rounded-lg text-ink hover:bg-canvas flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Kembali"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-ink truncate">
                  {activeSession?.title || assistantTitle}
                </h1>
                <AiBadge label="Dibantu AI" variant="subtle" />
              </div>
              <p className="text-xs text-ink-muted truncate">
                {role === 'siswa'
                  ? `Materi kelas tersedia (${classDocs.length})`
                  : 'Asisten draf pedagogi pengajar'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusBadge compact />
            <button
              type="button"
              onClick={() => {
                loadAiPresentationPackage({ role, userId: ownerId });
                showToast(
                  role === 'guru'
                    ? 'Data simulasi Guru & materi kelas siswa dimuat.'
                    : 'Contoh obrolan & latihan simulasi Siswa dimuat.'
                );
              }}
              className="min-h-[40px] px-2.5 rounded-lg border border-line bg-canvas hover:border-primary text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
              title="Muat data simulasi presentasi tanpa memakai kuota Gemini API"
            >
              <span className="material-symbols-outlined text-[16px] text-primary">science</span>
              <span className="hidden sm:inline">Muat Simulasi</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="md:hidden min-h-[40px] px-2.5 rounded-lg border border-line bg-canvas text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
              aria-label="Riwayat Obrolan"
            >
              <span className="material-symbols-outlined text-[18px]">history</span>
              <span>Riwayat</span>
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              className="min-h-[40px] px-2.5 rounded-lg bg-primary text-surface text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              aria-label="Obrolan Baru"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span className="hidden sm:inline">Baru</span>
            </button>
          </div>
        </header>

        {isAiDemoMode() && (
          <div className="shrink-0 px-4 py-2 bg-warning-soft border-b border-warning-border text-xs text-ink flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-warning shrink-0">science</span>
            <span>Mode demo: hasil contoh, bukan dari AI</span>
          </div>
        )}

        {hasActiveExam && (
          <div className="shrink-0 px-4 py-2.5 bg-warning-soft border-b border-warning-border text-xs text-ink flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-warning shrink-0">lock</span>
            <span>{ACTIVE_EXAM_REFUSAL}</span>
          </div>
        )}

        {pendingTutorCount > 0 && (
          <div className="shrink-0 px-4 py-2 bg-warning-soft border-b border-warning-border text-xs text-ink flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-warning shrink-0">schedule_send</span>
            <span>
              {pendingTutorCount} pesan menunggu koneksi untuk diproses otomatis saat online.
            </span>
          </div>
        )}

        <AiChatMessageList
          sessionId={activeSession?.id}
          role={role}
          messages={activeMessages}
          isStreaming={isStreaming}
          streamingText={streamingText}
          sharedMessageIds={sharedMsgIds}
          onCopy={handleCopy}
          onRegenerate={handleRegenerate}
          onStopStreaming={handleStop}
          onFeedback={handleFeedback}
          onAskTeacher={role === 'siswa' ? handleAskTeacher : undefined}
          onShareWithTeacher={role === 'siswa' ? handleShareWithTeacher : undefined}
          onSaveFlashcard={role === 'siswa' ? handleSaveFlashcard : undefined}
          onSendToLessonDesigner={role === 'guru' ? handleSendToLessonDesigner : undefined}
          onStarterSelect={
            hasActiveExam ? undefined : (prompt) => void sendMessageFlow(prompt, 'chat')
          }
        />

        <AiChatComposer
          role={role}
          value={input}
          onChange={setInput}
          onSend={(txt, mode, src) => void sendMessageFlow(txt, mode, src)}
          onStop={handleStop}
          isStreaming={isStreaming}
          classOptions={classOptions}
          selectedClassId={selectedClassId}
          onClassChange={setSelectedClassId}
          disabled={hasActiveExam}
        />
      </div>

      <BottomSheet
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Riwayat ${assistantTitle}`}
      >
        <div className="h-[65dvh] -mx-4 -mb-4 flex flex-col min-h-0">{sidebarNode}</div>
      </BottomSheet>

      <SaveFlashcardModal
        isOpen={Boolean(flashcardDraft)}
        studentId={role === 'siswa' ? ownerId : undefined}
        initialType={flashcardDraft?.type || 'kosakata'}
        initialHanzi={flashcardDraft?.hanzi || ''}
        initialMeaning={flashcardDraft?.meaning || ''}
        initialExample={flashcardDraft?.example || ''}
        onClose={() => setFlashcardDraft(null)}
      />
    </div>
  );
};
