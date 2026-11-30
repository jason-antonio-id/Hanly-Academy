import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getClassAnalytics, HanlyDatabase } from '../../store/db';
import { Avatar } from '../Branding';
import { Badge, Button, Card, EmptyState, Section, Stat } from '../ui';

interface ClassAnalyticsTabProps {
  db: HanlyDatabase;
  classId: string;
}

export const ClassAnalyticsTab: React.FC<ClassAnalyticsTabProps> = ({ db, classId }) => {
  const navigate = useNavigate();
  const analytics = useMemo(() => getClassAnalytics(classId, db), [classId, db]);

  const flaggedItems = analytics.itemAnalysis.filter((it) => it.flag !== 'ok');
  const maxBucket = Math.max(1, ...analytics.histogram.map((h) => h.count));

  // Simple SVG trend chart coordinates
  const trendPoints = analytics.averageTrend;
  const svgW = 480;
  const svgH = 140;
  const padX = 28;
  const padY = 20;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const polyline = trendPoints
    .map((pt, idx) => {
      const x =
        trendPoints.length === 1
          ? svgW / 2
          : padX + (idx / (trendPoints.length - 1)) * plotW;
      const y = padY + (1 - pt.average / 100) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Stat
          label="Rata-rata Kelas"
          value={`${analytics.averageScore}%`}
          hint={analytics.classEntity ? analytics.classEntity.code : 'Semua kelas'}
          icon="analytics"
          accent
        />
        <Stat
          label="Kuis Dianalisis"
          value={`${analytics.averageTrend.length}`}
          hint="Dengan pengerjaan siswa"
          icon="quiz"
        />
        <Stat
          label="Soal Perlu Tinjauan"
          value={`${flaggedItems.length}`}
          hint="<30% terlalu sulit / >95% mudah"
          icon="rule"
        />
        <Stat
          label="Siswa Perlu Perhatian"
          value={`${analytics.atRiskStudents.length}`}
          hint="Presensi rendah / >=2 remedial"
          icon="person_alert"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <Card padding="lg">
          <Section title="Tren Rata-rata Skor Kelas">
            {trendPoints.length === 0 ? (
              <EmptyState
                icon="show_chart"
                title="Belum ada data skor kuis"
                description="Tren akan muncul setelah siswa mengumpulkan kuis pada kelas ini."
              />
            ) : (
              <div className="space-y-2">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-36 overflow-visible"
                  role="img"
                  aria-label="Grafik tren rata-rata skor kelas"
                >
                  {[0, 50, 70, 100].map((v) => {
                    const y = padY + (1 - v / 100) * plotH;
                    return (
                      <g key={v}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={svgW - padX}
                          y2={y}
                          stroke="var(--color-line)"
                          strokeDasharray={v === 70 ? '4 4' : undefined}
                        />
                        <text
                          x={padX - 6}
                          y={y + 3}
                          textAnchor="end"
                          fontSize="10"
                          fill="var(--color-ink-subtle)"
                        >
                          {v}
                        </text>
                      </g>
                    );
                  })}
                  {trendPoints.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="var(--color-primary)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polyline}
                    />
                  )}
                  {trendPoints.map((pt, idx) => {
                    const x =
                      trendPoints.length === 1
                        ? svgW / 2
                        : padX + (idx / (trendPoints.length - 1)) * plotW;
                    const y = padY + (1 - pt.average / 100) * plotH;
                    return (
                      <g key={pt.label + idx}>
                        <circle
                          cx={x}
                          cy={y}
                          r="4.5"
                          fill="var(--color-surface)"
                          stroke="var(--color-primary)"
                          strokeWidth="2.5"
                        />
                        <text
                          x={x}
                          y={y - 9}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill="var(--color-ink)"
                        >
                          {pt.average}%
                        </text>
                      </g>
                    );
                  })}
                </svg>

                <div className="flex flex-wrap gap-2 pt-1">
                  {trendPoints.map((pt, i) => (
                    <span
                      key={pt.label + i}
                      className="text-xs px-2 py-0.5 rounded bg-canvas border border-line text-ink-muted"
                    >
                      {i + 1}. {pt.label} ({pt.average}%)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Section>
        </Card>

        <Card padding="lg">
          <Section title="Distribusi Rentang Nilai">
            <div className="space-y-3 pt-1">
              {analytics.histogram.map((bucket) => {
                const widthPct = Math.round((bucket.count / maxBucket) * 100);
                return (
                  <div key={bucket.range} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink tabular-nums">{bucket.range}%</span>
                      <span className="text-ink-muted tabular-nums">{bucket.count} pengerjaan</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-canvas border border-line overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${bucket.count > 0 ? Math.max(8, widthPct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        </Card>
      </div>

      <Card padding="lg">
        <Section title="Siswa Perlu Perhatian Khusus">
          {analytics.atRiskStudents.length === 0 ? (
            <EmptyState
              icon="task_alt"
              title="Semua siswa berada pada jalur aman"
              description="Tidak ada siswa dengan kehadiran di bawah ambang atau >=2 nilai di bawah KKM."
            />
          ) : (
            <div className="space-y-2.5">
              {analytics.atRiskStudents.map((entry) => (
                <div
                  key={entry.student.id}
                  className="p-3.5 rounded-xl bg-canvas border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={entry.student.name} size="sm" />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-ink truncate">{entry.student.name}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {entry.reasons.map((r) => (
                          <Badge key={r} tone="danger">
                            {r}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="soft"
                    icon="chat"
                    onClick={() => navigate(`/guru/chat/${entry.student.id}`)}
                  >
                    Kirim pesan
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Section>
      </Card>

      <Card padding="lg">
        <Section title="Analisis Butir Soal">
          {analytics.itemAnalysis.length === 0 ? (
            <EmptyState
              icon="fact_check"
              title="Belum ada butir soal yang dianalisis"
              description="Statistik tingkat kebenaran per soal muncul setelah ada hasil ujian."
            />
          ) : (
            <div className="space-y-2">
              {analytics.itemAnalysis.map((item) => (
                <div
                  key={`${item.quizId}-${item.questionIndex}`}
                  className="p-3.5 rounded-xl bg-canvas border border-line flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-primary">
                        {item.quizTitle} · #{item.questionIndex + 1}
                      </span>
                      {item.flag === 'too_hard' && <Badge tone="danger">Terlalu sulit</Badge>}
                      {item.flag === 'too_easy' && <Badge tone="warning">Terlalu mudah</Badge>}
                    </div>
                    <p className="font-chinese text-sm text-ink truncate">{item.prompt}</p>
                    {item.mostCommonWrongLabel !== '-' && (
                      <p className="text-ink-muted">
                        Kesalahan tersering: <span className="font-medium text-ink">{item.mostCommonWrongLabel}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <div className="text-right">
                      <p className="font-semibold text-sm text-ink">{item.correctRate}%</p>
                      <p className="text-ink-muted">
                        {item.correctCount}/{item.attemptCount} benar
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      </Card>
    </div>
  );
};
