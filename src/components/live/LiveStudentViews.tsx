import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../Branding';
import { Badge, Button, Card, Input } from '../ui';
import type {
  LiveLeaderboardRow,
  LiveParticipant,
  LiveResponseEntity,
  LiveSessionEntity,
} from '../../store/types';
import type { QuizQuestion } from '../../types';

export const LiveTimerRing: React.FC<{
  remainMs: number;
  totalMs: number;
  paused?: boolean;
}> = ({ remainMs, totalMs, paused }) => {
  const sec = Math.max(0, Math.ceil(remainMs / 1000));
  const ratio = totalMs > 0 ? Math.max(0, Math.min(1, remainMs / totalMs)) : 1;
  const r = 18;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - ratio);
  const urgent = !paused && sec <= 5 && sec > 0;

  return (
    <div className="inline-flex items-center gap-2">
      <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
        <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            className="stroke-line"
            strokeWidth="3.5"
          />
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            className={urgent ? 'stroke-danger transition-all duration-300' : 'stroke-primary transition-all duration-300'}
            strokeWidth="3.5"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <span className={`absolute text-xs font-semibold tabular-nums ${urgent ? 'text-danger' : 'text-ink'}`}>
          {sec}
        </span>
      </div>
      <span className="text-xs text-ink-muted hidden sm:inline">detik</span>
    </div>
  );
};

export const LiveKickedNotice: React.FC<{
  isGuestMode: boolean;
  onExit: () => void;
}> = ({ isGuestMode, onExit }) => (
  <Card padding="lg" className="max-w-md mx-auto text-center space-y-3 border-danger-border bg-danger-soft/40">
    <span className="material-symbols-outlined text-[36px] text-danger">block</span>
    <h2 className="text-base font-semibold text-ink">Anda Dikeluarkan dari Sesi</h2>
    <p className="text-xs text-ink-muted leading-relaxed">
      Pengajar telah mengeluarkan kepesertaan Anda dari sesi Kuis Live ini. Hubungi pengajar bila terjadi kekeliruan.
    </p>
    <Button variant="secondary" onClick={onExit}>
      {isGuestMode ? 'Kembali ke Beranda Utama' : 'Kembali ke Portal'}
    </Button>
  </Card>
);

export const LiveLobbyView: React.FC<{
  session: LiveSessionEntity;
  participants: LiveParticipant[];
  myParticipantId: string;
  initialDisplayName: string;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
}> = ({ session, participants, myParticipantId, initialDisplayName, onUpdateDisplayName }) => {
  const [nameDraft, setNameDraft] = useState(initialDisplayName);
  const [savingName, setSavingName] = useState(false);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSavingName(true);
    try {
      await onUpdateDisplayName(nameDraft.trim());
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card padding="lg" className="text-center space-y-3">
        <span className="material-symbols-outlined text-[32px] text-primary">hourglass_top</span>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">Menunggu Pengajar Memulai</h2>
          <p className="text-xs text-ink-muted">
            {participants.length} peserta sudah berada di lobi {session.quizTitle}.
          </p>
        </div>

        <form onSubmit={(e) => void handleSaveName(e)} className="max-w-sm mx-auto pt-2 flex items-center gap-2">
          <Input
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            maxLength={24}
            placeholder="Ubah nama tampilan"
            aria-label="Ubah nama tampilan di lobi"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={savingName || !nameDraft.trim()}>
            {savingName ? 'Simpan...' : 'Simpan'}
          </Button>
        </form>
      </Card>

      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Peserta Terhubung ({participants.length})</h3>
          <Badge tone="neutral">{session.mode === 'tim' ? `${session.teamCount} Tim` : 'Individu'}</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto custom-scrollbar">
          {participants.map((p) => {
            const isMe = p.id === myParticipantId;
            return (
              <div
                key={p.id}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                  isMe ? 'bg-primary-soft border-primary-border' : 'bg-canvas border-line'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar name={p.displayName} size="sm" className="w-7 h-7 text-xs shrink-0" />
                  <span className="font-medium text-ink truncate">
                    {p.displayName} {isMe ? '(Anda)' : ''}
                  </span>
                </div>
                {p.teamName && <Badge tone="primary">{p.teamName}</Badge>}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};

export const LiveEndedPodiumView: React.FC<{
  session: LiveSessionEntity;
  leaderboard: LiveLeaderboardRow[];
  myParticipantId: string;
  myParticipant: LiveParticipant | null;
  questions: QuizQuestion[];
  responses: Record<string, LiveResponseEntity>;
  isGuestMode: boolean;
  onExit: () => void;
}> = ({
  leaderboard,
  myParticipantId,
  myParticipant,
  questions,
  responses,
  isGuestMode,
  onExit,
}) => {
  const [showReview, setShowReview] = useState(false);
  const myRow = leaderboard.find((r) => r.participantId === myParticipantId);
  const myRank = myRow?.rank;
  const totalQ = Math.max(1, questions.length);
  const myCorrect = myParticipant?.correctCount ?? myRow?.correctCount ?? 0;
  const accuracy = Math.round((myCorrect / totalQ) * 100);
  const topThree = leaderboard.slice(0, 3);

  return (
    <div className="space-y-4">
      <Card padding="lg" className="text-center space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-primary">Sesi Kuis Live Selesai</p>
          <h2 className="text-lg font-semibold text-ink">
            {myRank ? `Peringkat #${myRank} dari ${leaderboard.length} Peserta` : 'Hasil Akhir Kuis Live'}
          </h2>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 rounded-xl bg-canvas border border-line">
            <p className="text-xs text-ink-muted">Skor Total</p>
            <p className="text-base font-semibold text-primary tabular-nums mt-0.5">
              {myParticipant?.score ?? myRow?.score ?? 0}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-canvas border border-line">
            <p className="text-xs text-ink-muted">Jawaban Benar</p>
            <p className="text-base font-semibold text-ink tabular-nums mt-0.5">
              {myCorrect} / {questions.length}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-canvas border border-line">
            <p className="text-xs text-ink-muted">Akurasi</p>
            <p className="text-base font-semibold text-success tabular-nums mt-0.5">{accuracy}%</p>
          </div>
        </div>

        {topThree.length > 0 && (
          <div className="space-y-2 text-left pt-1">
            <p className="text-xs font-semibold text-ink-muted">Podium Juara (Top 3)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {topThree.map((row) => (
                <div
                  key={row.participantId}
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between sm:flex-col sm:items-start gap-1 ${
                    row.rank === 1
                      ? 'bg-warning-soft border-warning-border'
                      : 'bg-canvas border-line'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-primary">workspace_premium</span>
                    <span className="font-semibold text-ink">#{row.rank} {row.displayName}</span>
                  </div>
                  <span className="font-semibold text-primary tabular-nums">{row.score} poin</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-line">
          <Button
            size="sm"
            variant="secondary"
            icon="menu_book"
            onClick={() => setShowReview((v) => !v)}
          >
            {showReview ? 'Sembunyikan Pembahasan' : 'Lihat Pembahasan'}
          </Button>
          {!isGuestMode && (
            <Link
              to="/siswa/latihan"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line text-xs font-medium text-ink hover:bg-canvas"
            >
              <span className="material-symbols-outlined text-[16px]">quiz</span>
              <span>Buka Riwayat Latihan</span>
            </Link>
          )}
          <Button size="sm" onClick={onExit}>
            Selesai
          </Button>
        </div>
      </Card>

      {showReview && (
        <Card padding="md" className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">Pembahasan Soal ({questions.length})</h3>
          <div className="space-y-2.5">
            {questions.map((q, idx) => {
              const myResp = Object.values(responses).find(
                (r) => r.participantId === myParticipantId && r.questionIndex === idx
              );
              const correctText = q.options?.[q.correctIndex]?.text;
              return (
                <div key={idx} className="p-3 rounded-xl bg-canvas border border-line space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">Soal #{idx + 1}</span>
                    {myResp ? (
                      <Badge tone={myResp.isCorrect ? 'success' : 'danger'}>
                        {myResp.isCorrect ? `Benar (+${myResp.pointsAwarded})` : 'Kurang tepat'}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Tidak terjawab</Badge>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-ink font-chinese">
                    {q.sentenceChinese || q.stemHanzi}
                  </p>
                  {q.translation && <p className="text-ink-muted">{q.translation}</p>}
                  {correctText && (
                    <p className="text-success font-medium">
                      Kunci: {String.fromCharCode(65 + q.correctIndex)}. {correctText}
                    </p>
                  )}
                  {q.explanation && <p className="text-ink-muted">{q.explanation}</p>}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
};
