import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useDb, expandAgendasInRange, getEffectiveClassTotalSessions } from '../store/db';
import { getClassAiConsent } from '../store/aiConsentStore';
import { Avatar } from '../components/Branding';
import { todayStr, formatDateID } from '../lib/date';
import { Badge, Button, Card, EmptyState, ListRow, PageHeader, Section, Stat } from '../components/ui';
import { FirstRunChecklist, useTeacherChecklistSteps } from '../components/FirstRunChecklist';

export const GuruDashboardScreen: React.FC = () => {
  const { db } = useDb();
  const classes = db.classes;
  const students = db.students;
  const attempts = db.attempts;
  const materials = db.materials;
  const announcements = db.announcements;
  const navigate = useNavigate();

  const today = todayStr();
  const todayAgendas = expandAgendasInRange(db, today, today)
    .filter((a) => a.date === today && !a.cancelled)
    .sort((a, b) => a.start.localeCompare(b.start));
  const pendingAttempts = attempts.filter((a) => a.status === 'dikirim');
  const totalStudentsEnrolled = classes.reduce((acc, c) => acc + c.studentIds.length, 0);
  const aiEnabled = db.aiSettings?.enabled !== false;
  const pendingAiDrafts =
    (db.lessonPlans || []).filter((l) => l.status === 'draft_ai' || l.status === 'in_review').length +
    (db.questionBank || []).filter((q) => q.source === 'ai' && (!q.reviewStatus || q.reviewStatus === 'draft')).length;
  const classesWithoutAi = classes.filter((c) => c.status === 'aktif' && !getClassAiConsent(c.id).enabled);

  const checklistSteps = useTeacherChecklistSteps({
    hasClass: classes.length > 0,
    hasSharedCodeOrMember: classes.some((c) => Boolean(c.joinCode) && c.studentIds.length > 0),
    hasMaterial: materials.length > 0,
    hasAgenda: db.agendas.length > 0,
    hasQuiz: db.quizzes.length > 0,
    hasClassAiConsent: classes.some((c) => getClassAiConsent(c.id).enabled || c.aiStudentFeatures),
  });

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title={`Selamat Bertugas, ${db.teacherProfile?.name || 'Pengajar'}`}
        subtitle={`Hari ini terdapat ${todayAgendas.length} sesi perkuliahan dan ${pendingAttempts.length} lembar ujian menunggu evaluasi.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon="cloud_upload" onClick={() => navigate('/guru/materi/baru')}>
              Unggah Modul
            </Button>
            <Button icon="quiz" onClick={() => navigate('/guru/latihan/baru')}>
              Buat Kuis Baru
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Stat
          label="Mahasiswa Aktif"
          value={`${students.length} Siswa`}
          hint={`${totalStudentsEnrolled} terdaftar di ${classes.length} kelas`}
          icon="school"
        />
        <Stat
          label="Menunggu Penilaian"
          value={`${pendingAttempts.length} Lembar`}
          hint="Ujian perlu dievaluasi"
          icon="fact_check"
          accent
        />
        <Stat
          label="Sesi Hari Ini"
          value={`${todayAgendas.length} Sesi`}
          hint="Jadwal aktif"
          icon="calendar_today"
        />
        <Stat
          label="Pustaka Materi"
          value={`${materials.length} Modul`}
          hint={`${announcements.length} pengumuman`}
          icon="library_books"
        />
      </div>

      <FirstRunChecklist
        title="Panduan Memulai Mengajar"
        subtitle="Lengkapi langkah awal ini agar siswa dapat bergabung dan belajar."
        steps={checklistSteps}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card padding="lg">
            <Section
              title="Agenda Hari Ini"
              action={
                <Button size="sm" variant="ghost" onClick={() => navigate('/guru/jadwal')}>
                  Buka Kalender
                </Button>
              }
            >
              <p className="text-xs text-ink-muted -mt-2 mb-3">{formatDateID(today)}</p>
              {todayAgendas.length === 0 ? (
                <EmptyState
                  icon="event_available"
                  title="Tidak ada jadwal tatap muka hari ini"
                  description="Tambahkan sesi baru dari kalender mengajar kapan saja."
                />
              ) : (
                <div className="space-y-2.5">
                  {todayAgendas.map((ag) => (
                    <ListRow
                      key={ag.id}
                      title={ag.title}
                      subtitle={`${ag.start} – ${ag.end} WIB · ${ag.meetingLink ? 'Ruang Maya' : 'Tatap Muka'}`}
                      leading={
                        <div className="w-11 h-11 rounded-lg bg-primary-soft border border-primary-border flex items-center justify-center text-primary font-semibold text-xs tabular-nums shrink-0">
                          {ag.start}
                        </div>
                      }
                      trailing={
                        <Button size="sm" onClick={() => navigate(`/guru/ruang/${ag.id}`)}>
                          Buka Ruang
                        </Button>
                      }
                    />
                  ))}
                </div>
              )}
            </Section>
          </Card>

          <Card padding="lg">
            <Section
              title="Kelas Binaan Aktif"
              action={
                <Button size="sm" variant="ghost" onClick={() => navigate('/guru/kelas')}>
                  Kelola Kelas
                </Button>
              }
            >
              {classes.length === 0 ? (
                <EmptyState
                  icon="school"
                  title="Belum ada kelas binaan"
                  description="Buat kelas pertama Anda untuk mendapatkan kode bergabung bagi siswa."
                  action={
                    <Button icon="add" onClick={() => navigate('/guru/kelas')}>
                      Buat Kelas Pertama
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {classes.slice(0, 4).map((c) => {
                    const effTotal = getEffectiveClassTotalSessions(db, c);
                    const pct = effTotal > 0 ? Math.min(100, Math.round((c.progress.done / effTotal) * 100)) : 0;
                    return (
                      <div
                        key={c.id}
                        onClick={() => navigate('/guru/kelas')}
                        className="p-4 rounded-xl bg-canvas border border-line hover:border-primary/40 space-y-2 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone="primary">{c.code}</Badge>
                          <span className="text-xs text-ink-muted font-medium tabular-nums">
                            {c.studentIds.length} Siswa
                          </span>
                        </div>
                        <h4 className="font-semibold text-xs text-ink truncate">{c.name}</h4>
                        <div className="w-full bg-line rounded-full h-1.5 overflow-hidden">
                          <div className="bg-primary h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Section>
          </Card>
        </div>

        <div className="space-y-6">
          <Card padding="lg">
            <Section
              title="Antrean Evaluasi"
              action={<Badge tone="primary">{pendingAttempts.length} Baru</Badge>}
            >
              {pendingAttempts.length === 0 ? (
                <div className="py-6 text-center text-xs text-ink-muted space-y-1.5">
                  <span className="material-symbols-outlined text-[24px] text-line-strong block">task_alt</span>
                  <p>Seluruh lembar ujian telah selesai dinilai.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingAttempts.slice(0, 4).map((att) => {
                    const st = students.find((s) => s.id === att.studentId);
                    return (
                      <div
                        key={att.id}
                        onClick={() => navigate('/guru/penilaian')}
                        className="p-3 bg-canvas rounded-xl border border-line hover:border-primary/40 cursor-pointer transition-colors flex items-center justify-between text-xs gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={st?.name || 'Siswa'} size="xs" />
                          <div className="min-w-0">
                            <p className="font-semibold text-ink truncate">{st?.name}</p>
                            <p className="text-xs text-ink-muted tabular-nums">Skor: {att.percentage}%</p>
                          </div>
                        </div>
                        {st && (
                          <Button
                            size="sm"
                            variant="soft"
                            icon="chat"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/guru/chat/${st.id}`);
                            }}
                          >
                            Pesan
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <Button
                variant="secondary"
                className="w-full mt-3"
                onClick={() => navigate('/guru/penilaian')}
              >
                Buka Antrean Penilaian
              </Button>
            </Section>
          </Card>

          {aiEnabled && (
            <Card padding="lg" className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px]">auto_awesome</span>
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-ink">Asisten AI Guru</h4>
                    <p className="text-xs text-ink-muted">
                      Draf AI menunggu persetujuan ({pendingAiDrafts})
                    </p>
                  </div>
                </div>
              </div>
              <Button variant="secondary" className="w-full" icon="edit_note" onClick={() => navigate('/guru/ai')}>
                Buka Asisten AI
              </Button>
              {classesWithoutAi.length > 0 && (
                <div className="pt-2 border-t border-line flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">
                    {classesWithoutAi.length} kelas belum mengaktifkan AI siswa
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => navigate('/guru/kelas')}>
                    Aktifkan AI untuk Kelas
                  </Button>
                </div>
              )}
            </Card>
          )}

          <Card padding="lg" className="bg-primary-soft border-primary-border space-y-3">
            <h4 className="font-semibold text-sm text-ink">Kirim Pengumuman Instan</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Siarkan info ujian, materi baru, atau beasiswa ke seluruh siswa binaan.
            </p>
            <Button className="w-full" icon="campaign" onClick={() => navigate('/guru/pengumuman')}>
              Tulis Pengumuman
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
};
