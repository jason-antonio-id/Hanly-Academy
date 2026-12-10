import React, { useMemo, useState } from 'react';
import { Badge, Button, Card, EmptyState, Textarea } from '../ui';
import { dbActions, useDb } from '../../store/db';
import { useMedia } from '../../store/live';
import { showToast } from '../../utils/toast';
import { usePersistentDraft } from '../../hooks/usePersistentDraft';

interface TeacherSpeakingTabProps {
  classId: string;
}

export const TeacherSpeakingTab: React.FC<TeacherSpeakingTabProps> = ({ classId }) => {
  const { db } = useDb();
  const media = useMedia();
  const teacherId = db.teacherProfile?.id || 'guru';
  const [commentMap, setCommentMap, { clearDraft }] = usePersistentDraft<Record<string, string>>(
    'teacher-speaking-comments',
    {},
    { userId: teacherId }
  );
  const [playingId, setPlayingId] = useState<string | null>(null);

  const records = useMemo(() => {
    const all = db.speakingRecords || [];
    if (classId === 'ALL') return all;
    return all.filter((r) => r.classId === classId);
  }, [db.speakingRecords, classId]);

  const sharedRecords = records.filter((r) => Boolean(r.requestedTeacherReview));
  const avgLow = records.length > 0 ? Math.round(records.reduce((acc, r) => acc + r.rangeScore.low, 0) / records.length) : 0;
  const avgHigh = records.length > 0 ? Math.round(records.reduce((acc, r) => acc + r.rangeScore.high, 0) / records.length) : 0;
  const lowConfCount = records.filter((r) => r.confidence < 0.5).length;

  const handlePlay = async (recordId: string, audioKey?: string) => {
    if (!audioKey) return showToast('Rekaman audio tidak tersedia atau sudah kedaluwarsa.');
    const url = await media.getUrl(audioKey);
    if (!url) return showToast('Rekaman audio tidak ditemukan di penyimpanan lokal.');
    setPlayingId(recordId);
    const audio = new Audio(url);
    audio.onended = () => {
      URL.revokeObjectURL(url);
      setPlayingId(null);
    };
    audio.onerror = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Total Sesi Latihan Ucapan</p>
          <p className="text-xl font-semibold text-ink tabular-nums">{records.length}</p>
        </Card>
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Rata-rata Perkiraan AI</p>
          <p className="text-xl font-semibold text-primary tabular-nums">
            {records.length > 0 ? `${avgLow}–${avgHigh}` : '-'}
          </p>
        </Card>
        <Card padding="sm" className="space-y-1">
          <p className="text-xs text-ink-muted">Perlu Tinjauan Guru (Keyakinan &lt;50%)</p>
          <p className="text-xl font-semibold text-warning tabular-nums">{lowConfCount}</p>
        </Card>
      </div>

      {sharedRecords.length === 0 ? (
        <EmptyState
          icon="record_voice_over"
          title="Belum Ada Rekaman Ucapan Dibagikan"
          description="Siswa dapat memilih opsi berbagi rekaman secara sukarela selama 30 hari dari AI Speaking Coach untuk menerima catatan Anda."
        />
      ) : (
        <div className="space-y-3">
          {sharedRecords.map((rec) => {
            const st = db.students.find((s) => s.id === rec.studentId);
            const draftComment = commentMap[rec.id] ?? rec.teacherComment ?? '';
            return (
              <Card key={rec.id} padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{st?.name || 'Siswa'}</p>
                    <p className="text-xs text-ink-muted">
                      <span className="font-chinese text-sm text-ink mr-1">{rec.targetText}</span> · {rec.targetPinyin}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {rec.confidence < 0.5 && <Badge tone="warning">Keyakinan rendah</Badge>}
                    {rec.requestedTeacherReview && !rec.teacherComment && (
                      <Badge tone="primary">Minta Laoshi dengar</Badge>
                    )}
                    <Badge tone="neutral">Perkiraan AI {rec.rangeScore.low}–{rec.rangeScore.high}</Badge>
                    {rec.audioMediaKey && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="play_arrow"
                        disabled={playingId === rec.id}
                        onClick={() => handlePlay(rec.id, rec.audioMediaKey)}
                      >
                        {playingId === rec.id ? 'Memutar...' : 'Dengar Audio'}
                      </Button>
                    )}
                  </div>
                </div>

                {rec.wordMatches && rec.wordMatches.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {rec.wordMatches.map((wm, idx) => (
                      <span
                        key={idx}
                        className={`px-2 py-0.5 rounded-md border text-xs font-chinese ${
                          wm.status === 'match'
                            ? 'bg-success-soft border-success-border text-ink'
                            : wm.status === 'close'
                            ? 'bg-warning-soft border-warning-border text-ink'
                            : 'bg-danger-soft border-danger-border text-ink'
                        }`}
                      >
                        {wm.word} {wm.pinyin ? `(${wm.pinyin})` : ''}
                      </span>
                    ))}
                  </div>
                )}

                {rec.toneFlags.length > 0 && (
                  <p className="text-xs text-ink-muted">Catatan AI: {rec.toneFlags.join(' ')}</p>
                )}

                {rec.tips && rec.tips.length > 0 && (
                  <p className="text-xs text-ink-muted">Tips: {rec.tips.join(' · ')}</p>
                )}

                <div className="flex flex-col sm:flex-row gap-2 items-end">
                  <div className="flex-1 w-full">
                    <Textarea
                      rows={2}
                      placeholder="Beri catatan pelafalan atau koreksi guru..."
                      value={draftComment}
                      onChange={(e) => setCommentMap((m) => ({ ...m, [rec.id]: e.target.value }))}
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      dbActions.updateSpeakingTeacherComment(rec.id, draftComment);
                      setCommentMap((m) => {
                        const next = { ...m };
                        delete next[rec.id];
                        if (Object.keys(next).length === 0) {
                          clearDraft({ keepValue: true });
                        }
                        return next;
                      });
                      showToast('Catatan ucapan guru disimpan.');
                    }}
                  >
                    Simpan Catatan
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
