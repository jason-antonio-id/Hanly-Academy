import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AttemptEntity,
  HanlyDatabase,
  dbActions,
  isUserOnline,
} from '../../store/db';
import { Avatar } from '../Branding';
import { showToast } from '../../utils/toast';
import { formatPostedAt } from '../../lib/date';
import { Badge, Button, Card, IconButton, Input } from '../ui';

interface PenilaianChatTabProps {
  db: HanlyDatabase;
  selectedStudentId: string;
  onSelectStudentId: (id: string) => void;
  onOpenStudentModal: (id: string) => void;
  onInspectAttempt: (att: AttemptEntity) => void;
}

export const PenilaianChatTab: React.FC<PenilaianChatTabProps> = ({
  db,
  selectedStudentId,
  onSelectStudentId,
  onOpenStudentModal,
  onInspectAttempt,
}) => {
  const navigate = useNavigate();
  const [chatSearch, setChatSearch] = useState('');
  const [chatInputText, setChatInputText] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'thread'>('list');
  const scrollRef = useRef<HTMLDivElement>(null);

  const profiles = useMemo(() => {
    return db.students
      .map((stu) => {
        const msgs = db.chatMessages
          .filter((m) => m.threadId === stu.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const thread = db.chatThreads.find((t) => t.id === stu.id);
        const lastMsg = msgs[msgs.length - 1];
        const stuClass = db.classes.find((c) => c.studentIds.includes(stu.id));
        const lastMs = lastMsg ? new Date(lastMsg.createdAt).getTime() : 0;
        const snippet = lastMsg
          ? lastMsg.deletedAt
            ? 'Pesan ini dihapus'
            : lastMsg.senderRole === 'guru'
            ? `Anda: ${lastMsg.text}`
            : lastMsg.text || 'Lampiran berkas'
          : 'Belum ada percakapan';

        return {
          student: stu,
          stuClass,
          msgs,
          lastMsg,
          lastMs,
          snippet,
          unread: thread?.unreadForTeacher || 0,
        };
      })
      .sort((a, b) => b.lastMs - a.lastMs);
  }, [db.students, db.chatMessages, db.chatThreads, db.classes]);

  const filtered = useMemo(() => {
    if (!chatSearch.trim()) return profiles;
    const q = chatSearch.toLowerCase();
    return profiles.filter(
      (p) =>
        p.student.name.toLowerCase().includes(q) ||
        p.student.hanzi.includes(q) ||
        (p.stuClass?.code && p.stuClass.code.toLowerCase().includes(q))
    );
  }, [profiles, chatSearch]);

  const active = profiles.find((p) => p.student.id === selectedStudentId) || profiles[0] || null;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [selectedStudentId, active?.msgs.length, mobileView]);

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInputText.trim() || !active) return;
    dbActions.sendChatMessage({
      threadId: active.student.id,
      senderRole: 'guru',
      senderId: 'tea-1',
      text: chatInputText.trim(),
    });
    showToast(`Balasan terkirim ke ${active.student.name}`);
    setChatInputText('');
  };

  return (
    <Card
      padding="none"
      className="overflow-hidden flex flex-col md:flex-row h-[calc(100dvh-230px)] min-h-[460px] md:h-[680px]"
    >
      <div
        className={`w-full md:w-80 md:border-r border-line flex-col bg-canvas shrink-0 h-full ${
          mobileView === 'list' ? 'flex' : 'hidden md:flex'
        }`}
      >
        <div className="p-3.5 sm:p-4 border-b border-line bg-surface space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-ink">Diskusi Mahasiswa</h3>
            <Badge tone="primary">{profiles.length} Siswa</Badge>
          </div>
          <Input
            type="text"
            value={chatSearch}
            onChange={(e) => setChatSearch(e.target.value)}
            placeholder="Cari siswa atau kelas..."
          />
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-line custom-scrollbar">
          {filtered.map((p) => {
            const isSelected = active?.student.id === p.student.id;
            return (
              <button
                key={p.student.id}
                type="button"
                onClick={() => {
                  onSelectStudentId(p.student.id);
                  setMobileView('thread');
                }}
                className={`w-full text-left p-3.5 min-h-[56px] flex items-center gap-3 cursor-pointer transition-colors tap-press ${
                  isSelected ? 'bg-primary-soft' : 'hover:bg-surface'
                }`}
              >
                <div className="relative shrink-0">
                  <Avatar name={p.student.name} size="sm" />
                  {isUserOnline(p.student.id) && (
                    <span className="w-2.5 h-2.5 rounded-full bg-success ring-2 ring-surface absolute bottom-0 right-0" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-semibold text-ink truncate">{p.student.name}</h4>
                  <p className="text-xs text-ink-muted truncate">{p.snippet}</p>
                </div>
                {p.unread > 0 && <Badge tone="primary">{p.unread}</Badge>}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className={`flex-1 flex-col bg-canvas min-w-0 h-full ${
          mobileView === 'thread' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {active ? (
          <>
            <div className="p-3 sm:p-4 bg-surface border-b border-line flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <IconButton
                  icon="arrow_back"
                  label="Kembali ke daftar siswa"
                  size="sm"
                  className="md:hidden"
                  onClick={() => setMobileView('list')}
                />
                <button
                  type="button"
                  onClick={() => onOpenStudentModal(active.student.id)}
                  className="flex items-center gap-2.5 sm:gap-3 text-left hover:bg-canvas p-1 rounded-lg cursor-pointer min-w-0 flex-1"
                >
                  <Avatar name={active.student.name} size="sm" />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm text-ink truncate">{active.student.name}</h3>
                    <p className="text-xs text-ink-muted truncate">
                      {active.stuClass ? `${active.stuClass.code} · ` : ''}
                      {active.student.univ}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <Button size="sm" onClick={() => navigate(`/guru/chat/${active.student.id}`)}>
                  Chat Penuh
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    const att = db.attempts.find((a) => a.studentId === active.student.id);
                    if (att) onInspectAttempt(att);
                    else showToast('Belum ada lembar ujian yang dikumpulkan.');
                  }}
                >
                  Lembar Ujian
                </Button>
              </div>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 custom-scrollbar">
              {active.msgs.length === 0 ? (
                <p className="text-center text-xs text-ink-muted py-12">
                  Belum ada riwayat percakapan.
                </p>
              ) : (
                active.msgs.map((msg) => {
                  const isGuru = msg.senderRole === 'guru';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isGuru ? 'items-end' : 'items-start'}`}
                    >
                      {msg.questionContext && (
                        <div className="mb-1 p-3 rounded-xl bg-surface border border-primary-border text-xs max-w-[85%] sm:max-w-lg space-y-1.5">
                          <p className="text-xs font-semibold text-primary">
                            Soal #{msg.questionContext.questionNumber || 1} · {msg.questionContext.quizTitle}
                          </p>
                          <p className="font-chinese font-semibold text-ink">
                            {msg.questionContext.sentenceChinese}
                          </p>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-ink-muted">
                              Pilihan: {String.fromCharCode(65 + Number(msg.questionContext.studentAnswer ?? 0))}
                            </span>
                            <span className="text-success font-semibold inline-flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[15px]">check_circle</span>
                              Kunci: {String.fromCharCode(65 + (msg.questionContext.correctIndex ?? 0))}
                            </span>
                          </div>
                        </div>
                      )}
                      <div
                        className={`p-3 rounded-xl border max-w-[85%] sm:max-w-lg text-xs space-y-1 ${
                          isGuru
                            ? 'bg-primary-soft border-primary-border text-ink'
                            : 'bg-surface border-line text-ink'
                        }`}
                      >
                        <p className="leading-relaxed break-words">{msg.text}</p>
                        <p className="text-xs text-ink-muted text-right">
                          {formatPostedAt(msg.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSendReply}
              className="p-2.5 sm:p-3 bg-surface border-t border-line flex items-center gap-2"
            >
              <Input
                type="text"
                value={chatInputText}
                onChange={(e) => setChatInputText(e.target.value)}
                placeholder={`Balas ${active.student.name}...`}
                className="flex-1"
              />
              <IconButton
                type="submit"
                icon="send"
                label="Kirim balasan"
                variant="primary"
                disabled={!chatInputText.trim()}
              />
            </form>
          </>
        ) : null}
      </div>
    </Card>
  );
};
