import { CertificateEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { nowDateTimeStr, todayStr } from '../lib/date';
import { createUniqueId } from '../lib/id';

export function issueCertificate(studentId: string, classId: string): CertificateEntity {
  const db = getDbSnapshot();
  const cls = db.classes.find((c) => c.id === classId);
  const classAttempts = db.attempts.filter(
    (a) => a.studentId === studentId && a.status === 'dinilai'
  );
  const avgScore =
    classAttempts.length > 0
      ? Math.round(classAttempts.reduce((acc, a) => acc + a.percentage, 0) / classAttempts.length)
      : 0;

  const issuerName = db.teacherProfile?.name?.trim() || 'Pengajar Kelas';
  const serial = `HANLY-${cls?.code || 'CLS'}-${new Date().getFullYear()}-${Math.floor(
    1000 + Math.random() * 9000
  )}`;
  const newCert: CertificateEntity = {
    id: createUniqueId('cert'),
    studentId,
    classId,
    serial,
    issuedAt: todayStr(),
    averageScore: avgScore,
    grade: avgScore >= 90 ? 'Sangat Baik (A+)' : avgScore >= 80 ? 'Baik (A)' : 'Lulus (B)',
    issuedBy: issuerName,
  };

  const notifications = [
    {
      id: createUniqueId('notif'),
      audience: { role: 'siswa' as const, studentIds: [studentId] },
      title: `Sertifikat Penyelesaian Kelas ${cls?.name || ''} Telah Terbit`.trim(),
      body: `Sertifikat penyelesaian kelas bernomor seri ${serial} telah diterbitkan oleh ${issuerName}.`,
      bodyHtml: `<p>Selamat telah menyelesaikan kelas <strong>${cls?.name || 'Mandarin'}</strong>. Sertifikat penyelesaian kelas diterbitkan dengan nomor seri <strong>${serial}</strong>.</p>`,
      sender: {
        name: issuerName,
        role: db.teacherProfile?.titleRole || 'Pengajar Kelas',
      },
      meta: [
        { label: 'Kelas', value: cls?.name || '-' },
        { label: 'No. Seri', value: serial },
        { label: 'Predikat', value: newCert.grade },
      ],
      actions: [{ label: 'Buka Sertifikat', link: '/siswa/sertifikat' }],
      type: 'sertifikat' as const,
      link: '/siswa/sertifikat',
      relatedType: 'certificate',
      relatedId: newCert.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    },
    ...db.notifications,
  ];

  persistDb({ ...db, certificates: [newCert, ...db.certificates], notifications });
  return newCert;
}
