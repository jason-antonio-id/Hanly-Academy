import React from 'react';
import { Badge, Button, Card } from '../ui';
import type {
  LiveLeaderboardRow,
  LivePollChoice,
  LivePollEntity,
  LiveResponseEntity,
} from '../../store/types';
import type { QuizQuestion } from '../../types';

export function playSoftFeedbackTone(correct: boolean): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = correct ? 587 : 311;
    gain.gain.value = 0.05;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {}
}

export function cleanJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export const LivePollVoteCard: React.FC<{
  poll: LivePollEntity;
  myChoice?: LivePollChoice;
  onVote: (choice: LivePollChoice) => void;
}> = ({ poll, myChoice, onVote }) => (
  <Card padding="md" className="border-primary-border bg-primary-soft/50 space-y-2.5">
    <p className="text-sm font-semibold text-ink">{poll.prompt}</p>
    <div className="grid grid-cols-3 gap-2">
      {(
        [
          { id: 'paham', label: 'Paham' },
          { id: 'ragu', label: 'Ragu' },
          { id: 'belum_paham', label: 'Belum paham' },
        ] as { id: LivePollChoice; label: string }[]
      ).map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onVote(opt.id)}
          className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
            myChoice === opt.id
              ? 'bg-primary text-white border-primary'
              : 'bg-surface text-ink border-line'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  </Card>
);

export const LiveLeaderboardCard: React.FC<{
  rows: LiveLeaderboardRow[];
  myParticipantId: string;
  prevRanks?: Record<string, number>;
}> = ({ rows, myParticipantId, prevRanks }) => {
  const topFive = rows.slice(0, 5);
  const myRowOutsideTopFive =
    !topFive.some((r) => r.participantId === myParticipantId)
      ? rows.find((r) => r.participantId === myParticipantId) || null
      : null;

  const displayRows = myRowOutsideTopFive ? [...topFive, myRowOutsideTopFive] : topFive;

  return (
    <Card padding="md" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">Papan Peringkat</h3>
        <span className="text-xs text-ink-muted tabular-nums">{rows.length} peserta</span>
      </div>
      <div className="space-y-1.5 text-xs">
        {displayRows.map((row) => {
          const prev = prevRanks?.[row.participantId];
          const delta = typeof prev === 'number' ? prev - row.rank : 0;
          return (
            <div
              key={row.participantId}
              className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 ${
                row.participantId === myParticipantId
                  ? 'bg-primary-soft border-primary-border font-semibold'
                  : 'bg-canvas border-line'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="tabular-nums font-semibold text-ink shrink-0">#{row.rank}</span>
                <span className="truncate text-ink">{row.displayName}</span>
                {delta > 0 && (
                  <span className="inline-flex items-center text-success text-xs font-medium shrink-0" title={`Naik ${delta} posisi`}>
                    <span className="material-symbols-outlined text-[14px]">arrow_upward</span>
                    {delta}
                  </span>
                )}
                {delta < 0 && (
                  <span className="inline-flex items-center text-danger text-xs font-medium shrink-0" title={`Turun ${Math.abs(delta)} posisi`}>
                    <span className="material-symbols-outlined text-[14px]">arrow_downward</span>
                    {Math.abs(delta)}
                  </span>
                )}
              </div>
              <span className="tabular-nums text-primary font-semibold shrink-0">{row.score} poin</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
};

export function exportLiveSummaryCsv(
  quizTitle: string,
  code: string,
  leaderboard: LiveLeaderboardRow[],
  questionCount: number
): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Peringkat', 'Nama Peserta', 'Tim', 'Skor', 'Jawaban Benar', 'Akurasi (%)'].join(',');
  const lines = leaderboard.map((row) => {
    const acc = questionCount > 0 ? Math.round((row.correctCount / questionCount) * 100) : 0;
    return [row.rank, row.displayName, row.teamName || '-', row.score, row.correctCount, `${acc}%`]
      .map(esc)
      .join(',');
  });
  const csv = '\uFEFF' + [header, ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kuis-live-${code || 'hasil'}-${quizTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const LiveEndedSummaryCard: React.FC<{
  quizTitle?: string;
  sessionCode?: string;
  leaderboard: LiveLeaderboardRow[];
  questions: QuizQuestion[];
  responses?: LiveResponseEntity[];
  totalParticipantsCount?: number;
  savedToGradebook?: boolean;
  onSaveToGradebook: () => void;
  onPostQuestionToForum: (idx: number) => void;
}> = ({
  quizTitle = 'Kuis Live',
  sessionCode = '',
  leaderboard,
  questions,
  responses = [],
  totalParticipantsCount,
  savedToGradebook,
  onSaveToGradebook,
  onPostQuestionToForum,
}) => {
  const qCount = Math.max(1, questions.length);
  const avgScore =
    leaderboard.length > 0
      ? Math.round(leaderboard.reduce((acc, r) => acc + r.score, 0) / leaderboard.length)
      : 0;
  const activeCount = totalParticipantsCount ?? leaderboard.length;
  const uniqueResponders = new Set(responses.map((r) => r.participantId)).size;
  const participationPct =
    activeCount > 0 ? Math.round(((uniqueResponders || leaderboard.length) / activeCount) * 100) : 0;

  const questionStats = questions.map((q, idx) => {
    const qResps = responses.filter((r) => r.questionIndex === idx);
    const correct = qResps.filter((r) => r.isCorrect).length;
    const accuracy = qResps.length > 0 ? Math.round((correct / qResps.length) * 100) : null;
    return { q, idx, answered: qResps.length, correct, accuracy };
  });

  const minAcc = questionStats
    .map((s) => s.accuracy)
    .filter((a): a is number => a !== null)
    .reduce((m, a) => Math.min(m, a), 100);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card padding="md" className="space-y-1">
          <p className="text-xs text-ink-muted">Partisipasi Aktif</p>
          <p className="text-xl font-semibold text-ink tabular-nums">
            {participationPct}% <span className="text-xs font-normal text-ink-muted">({leaderboard.length} peserta)</span>
          </p>
        </Card>
        <Card padding="md" className="space-y-1">
          <p className="text-xs text-ink-muted">Rata-Rata Skor</p>
          <p className="text-xl font-semibold text-primary tabular-nums">{avgScore} poin</p>
        </Card>
        <Card padding="md" className="space-y-1">
          <p className="text-xs text-ink-muted">Jumlah Soal Selesai</p>
          <p className="text-xl font-semibold text-ink tabular-nums">{questions.length} soal</p>
        </Card>
      </div>

      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-ink">Ringkasan Akhir &amp; Peringkat</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon="download"
              onClick={() => exportLiveSummaryCsv(quizTitle, sessionCode, leaderboard, qCount)}
            >
              Ekspor CSV
            </Button>
            <Button
              size="sm"
              icon="save"
              disabled={Boolean(savedToGradebook)}
              onClick={onSaveToGradebook}
            >
              {savedToGradebook ? 'Sudah Disimpan ke Nilai' : 'Simpan ke Nilai'}
            </Button>
          </div>
        </div>
        <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-surface">
          {leaderboard.slice(0, 15).map((row) => (
            <div key={row.participantId} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="font-medium text-ink">
                #{row.rank} {row.displayName}
              </span>
              <span className="font-semibold text-primary tabular-nums">
                {row.score} poin · {row.correctCount}/{questions.length} benar
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card padding="md" className="space-y-2.5">
        <h3 className="text-sm font-semibold text-ink">Akurasi per Soal &amp; Diskusi Forum</h3>
        {questionStats.map(({ q, idx, answered, accuracy }) => {
          const isHardest = accuracy !== null && accuracy === minAcc && accuracy < 70;
          return (
            <div key={idx} className="p-3 rounded-xl bg-canvas border border-line space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="font-medium text-ink truncate">
                    Soal #{idx + 1}: {q.sentenceChinese || q.stemHanzi}
                  </span>
                  {isHardest && <Badge tone="warning">Paling Sulit</Badge>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {accuracy !== null && (
                    <Badge tone={accuracy >= 70 ? 'success' : accuracy >= 40 ? 'warning' : 'danger'}>
                      {accuracy}% benar ({answered} jwb)
                    </Badge>
                  )}
                  <Button size="sm" variant="secondary" icon="forum" onClick={() => onPostQuestionToForum(idx)}>
                    Diskusikan
                  </Button>
                </div>
              </div>
              {accuracy !== null && (
                <div className="h-1.5 rounded-full bg-surface overflow-hidden border border-line">
                  <div className="h-full bg-primary" style={{ width: `${accuracy}%` }} />
                </div>
              )}
            </div>
          );
        })}
      </Card>
    </div>
  );
};
