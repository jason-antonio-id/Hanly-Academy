import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dbActions, getFlashcardCountsByType, getStudentProgressStats, useDb } from '../store/db';
import { todayStr } from '../lib/date';
import { showToast } from '../utils/toast';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ListRow,
  PageHeader,
  Section,
  Stat,
} from '../components/ui';
import { SectionList } from '../components/mobile/ActionBars';

export const SiswaProgresScreen: React.FC = () => {
  const { user } = useAuth();
  const db = useDb((state) => state);
  const navigate = useNavigate();

  const currentStudent = useMemo(
    () =>
      db.students.find(
        (s) =>
          (user?.studentId && s.id === user.studentId) ||
          (user?.email && s.email.toLowerCase() === user.email.toLowerCase())
      ) || db.students[0],
    [db.students, user]
  );

  const stats = useMemo(
    () => (currentStudent ? getStudentProgressStats(currentStudent.id, db) : null),
    [currentStudent, db]
  );
  const flashcardCounts = useMemo(
    () => (currentStudent ? getFlashcardCountsByType(db.flashcards || [], currentStudent.id, todayStr()) : null),
    [currentStudent, db.flashcards]
  );

  if (!currentStudent || !stats) {
    return (
      <EmptyState
        icon="monitoring"
        title="Data Progres Belum Tersedia"
        description="Silakan selesaikan minimal satu kuis untuk melihat statistik perkembangan Anda."
      />
    );
  }

  const latestAvg =
    stats.recentAttempts.length > 0
      ? Math.round(
          stats.recentAttempts.reduce((sum, a) => sum + a.percentage, 0) / stats.recentAttempts.length
        )
      : 0;

  const chartPoints = stats.recentAttempts;
  const width = 320;
  const height = 120;
  const padX = 18;
  const padY = 16;
  const coords = chartPoints.map((p, idx) => {
    const x =
      chartPoints.length === 1
        ? width / 2
        : padX + (idx / (chartPoints.length - 1)) * (width - padX * 2);
    const y = padY + ((100 - Math.max(0, Math.min(100, p.percentage))) / 100) * (height - padY * 2);
    return { x, y, ...p };
  });
  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');

  const handleTrainTopic = (topic: (typeof stats.weakTopics)[number]) => {
    const exists = db.flashcards.some(
      (f) => f.studentId === currentStudent.id && f.hanzi === topic.sampleHanzi
    );
    if (!exists) {
      dbActions.addFlashcard({
        studentId: currentStudent.id,
        hanzi: topic.sampleHanzi,
        pinyin: topic.samplePinyin || topic.tag,
        meaning: topic.sampleMeaning,
        example: `Topik perlu dilatih: ${topic.tag}`,
        sourceQuizId: topic.sourceQuizId,
      });
      showToast(`Kartu latihan "${topic.sampleHanzi}" ditambahkan ke Flashcard.`);
    } else {
      showToast('Kartu topik ini sudah ada di dek Flashcard Anda.');
    }
    navigate('/siswa/flashcard');
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <PageHeader
        title="Progres Belajar"
        subtitle="Ringkasan tren skor kuis, penguasaan keterampilan HSK, topik lemah, dan syarat kelulusan."
        actions={
          <Button variant="secondary" size="sm" icon="assignment" onClick={() => navigate('/siswa/latihan')}>
            Lihat Kuis
          </Button>
        }
      />

      {/* Top 4 Summary Numbers (max 4 stat numbers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Rata-rata Skor" value={`${latestAvg}%`} accent="primary" hint={`${chartPoints.length} percobaan terakhir`} />
        <Stat label="Kehadiran" value={`${stats.attendancePercent}%`} accent="success" hint={`${stats.attendanceCounts.hadir} sesi hadir`} />
        <Stat label="Topik Perlu Latihan" value={stats.weakTopics.length} accent={stats.weakTopics.length > 0 ? 'warning' : 'default'} />
        <Stat label="Kelas Aktif" value={stats.eligibility.length} />
      </div>

      {flashcardCounts && (
        <Card padding="md" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-semibold text-ink">Flashcard Jatuh Tempo:</span>
            <span className="text-ink-muted">
              Kosakata <span className="font-semibold text-primary tabular-nums">{flashcardCounts.kosakata.due}</span>/{flashcardCounts.kosakata.total}
            </span>
            <span className="text-ink-muted">
              Kalimat <span className="font-semibold text-primary tabular-nums">{flashcardCounts.kalimat.due}</span>/{flashcardCounts.kalimat.total}
            </span>
            <span className="text-ink-muted">
              Soal <span className="font-semibold text-primary tabular-nums">{flashcardCounts.soal.due}</span>/{flashcardCounts.soal.total}
            </span>
          </div>
          <Button size="sm" variant="secondary" icon="style" onClick={() => navigate('/siswa/flashcard')}>
            Buka Flashcard
          </Button>
        </Card>
      )}

      {/* 8-Attempt Trend Chart + Skill Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Tren Skor (8 Kuis Terakhir)</h2>
            <span className="text-xs text-ink-muted tabular-nums">Target 70%</span>
          </div>

          {chartPoints.length === 0 ? (
            <EmptyState
              icon="show_chart"
              title="Belum ada riwayat nilai"
              description="Kerjakan kuis latihan untuk membentuk grafik tren nilai Anda."
            />
          ) : (
            <div className="space-y-2">
              <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
                {[25, 50, 75, 100].map((v) => {
                  const gy = padY + ((100 - v) / 100) * (height - padY * 2);
                  return (
                    <line
                      key={v}
                      x1={padX}
                      y1={gy}
                      x2={width - padX}
                      y2={gy}
                      className="stroke-line"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                  );
                })}
                {coords.length > 1 && (
                  <polyline
                    fill="none"
                    points={polylinePoints}
                    className="stroke-primary"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {coords.map((c) => (
                  <g key={c.attemptId}>
                    <circle cx={c.x} cy={c.y} r="4.5" className="fill-surface stroke-primary" strokeWidth="2" />
                    <text x={c.x} y={c.y - 9} textAnchor="middle" className="fill-ink text-xs font-medium">
                      {c.percentage}%
                    </text>
                  </g>
                ))}
              </svg>
              <div className="flex items-center justify-between text-xs text-ink-subtle pt-1 border-t border-line">
                <span>{chartPoints[0]?.dateLabel || '-'}</span>
                <span>{chartPoints[chartPoints.length - 1]?.dateLabel || '-'}</span>
              </div>
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Kompetensi per Bagian</h2>
          {[
            { label: 'Mendengar (听力)', value: stats.skillBreakdown.mendengar },
            { label: 'Membaca (阅读)', value: stats.skillBreakdown.membaca },
            { label: 'Menulis & Struktur (书写)', value: stats.skillBreakdown.menulis },
          ].map((skill) => (
            <div key={skill.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">{skill.label}</span>
                <span className="font-semibold text-ink tabular-nums">{skill.value}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${skill.value}%` }}
                />
              </div>
            </div>
          ))}
        </Card>
      </div>

      {/* Weak Topics + Flashcard Drill */}
      <Section
        title="Topik yang Perlu Diperkuat"
        description="Diambil dari jawaban kurang tepat pada kuis sebelumnya."
      >
        {stats.weakTopics.length === 0 ? (
          <Card className="text-sm text-ink-muted">
            Belum ada topik lemah terdeteksi. Pertahankan ketelitian Anda!
          </Card>
        ) : (
          <SectionList title={`Daftar Topik (${stats.weakTopics.length})`}>
            {stats.weakTopics.slice(0, 6).map((topic) => (
              <ListRow
                key={topic.tag}
                title={topic.tag}
                subtitle={`${topic.wrongCount} kali kurang tepat · Contoh: ${topic.sampleHanzi}`}
                trailing={
                  <Button variant="secondary" size="sm" icon="style" onClick={() => handleTrainTopic(topic)}>
                    Latih dengan flashcard
                  </Button>
                }
              />
            ))}
          </SectionList>
        )}
      </Section>

      {/* Certificate Eligibility Checklist */}
      <Section title="Kelayakan Sertifikat Kelas">
        {stats.eligibility.length === 0 ? (
          <Card className="text-sm text-ink-muted">Belum terdaftar di kelas aktif.</Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stats.eligibility.map((el) => (
              <Card key={el.classId} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">{el.className}</p>
                    <p className="text-xs text-ink-muted">{el.classCode}</p>
                  </div>
                  <Badge tone={el.hasCertificate || el.eligible ? 'success' : 'neutral'} dot>
                    {el.hasCertificate ? 'Terbit' : el.eligible ? 'Memenuhi Syarat' : 'Dalam Proses'}
                  </Badge>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">Kehadiran minimal {el.minAttendance}%</span>
                    <span className="font-medium text-ink tabular-nums">{el.attendancePercent}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">Rata-rata kuis minimal 70%</span>
                    <span className="font-medium text-ink tabular-nums">{el.avgScore}%</span>
                  </div>
                </div>
                {el.hasCertificate && (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    icon="workspace_premium"
                    onClick={() => navigate('/siswa/sertifikat')}
                  >
                    Lihat Sertifikat
                  </Button>
                )}
              </Card>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
};
