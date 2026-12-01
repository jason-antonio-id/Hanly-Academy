import { AgendaEntity, StudentNoteEntity, TeacherNoteEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { normalizeTargetSpec } from './selectors';
import { buildAudienceFromTarget } from './notifications';
import { nowDateTimeStr, todayStr } from '../lib/date';
import { createUniqueId } from '../lib/id';

export function saveAgenda(agendaData: Omit<AgendaEntity, 'id'> & { id?: string }): AgendaEntity {
  const db = getDbSnapshot();
  const target = normalizeTargetSpec(agendaData.target, agendaData.classIds, agendaData.participantIds);

  const normalizedAgendaData: Omit<AgendaEntity, 'id'> = {
    ...agendaData,
    target,
    classIds: target.mode === 'classes' ? target.classIds : [],
    participantIds: target.mode === 'students' ? target.studentIds : [],
  };

  let saved: AgendaEntity;
  let agendas: AgendaEntity[];

  const existingDirect = agendaData.id ? db.agendas.find((a) => a.id === agendaData.id) : undefined;
  if (existingDirect) {
    saved = { ...normalizedAgendaData, id: agendaData.id! };
    agendas = db.agendas.map((a) => (a.id === agendaData.id ? saved : a));
  } else {
    saved = { ...normalizedAgendaData, id: agendaData.id || createUniqueId('agenda') };
    agendas = [saved, ...db.agendas];
  }

  const clsNames =
    target.mode === 'all'
      ? 'Semua Siswa'
      : target.mode === 'classes'
      ? db.classes.filter((c) => target.classIds.includes(c.id)).map((c) => c.code).join(', ') || 'Kelas Tertentu'
      : `${target.studentIds.length} Siswa Terpilih`;

  const notifications = [
    {
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Agenda Baru: ${saved.title}`,
      body: `Sesi dijadwalkan pada ${saved.date} pukul ${saved.start} - ${saved.end} WIB.`,
      bodyHtml: `<p>Sesi pembelajaran <strong>${saved.title}</strong> telah dijadwalkan.</p><p>Topik: ${saved.topic || 'Sesi Pembelajaran Tatap Muka'}</p>`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Target', value: clsNames },
        { label: 'Tanggal', value: saved.date },
        { label: 'Waktu', value: `${saved.start} - ${saved.end} WIB` },
        { label: 'Topik', value: saved.topic || '-' },
      ],
      attachments: saved.attachments || [],
      actions: [{ label: 'Buka Jadwal', link: '/siswa/jadwal' }],
      type: 'agenda' as const,
      link: '/siswa/jadwal',
      relatedType: 'agenda',
      relatedId: saved.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    },
    ...db.notifications,
  ];

  persistDb({ ...db, agendas, notifications });
  return saved;
}

export function cancelAgenda(agendaOrId: string | AgendaEntity, reason?: string) {
  const db = getDbSnapshot();
  const agendaId = typeof agendaOrId === 'string' ? agendaOrId : agendaOrId.id;
  const cleanReason = (reason || '').trim();
  let cancelledAgenda: AgendaEntity | undefined;
  const existsInDb = db.agendas.some((a) => a.id === agendaId);

  let agendas: AgendaEntity[];
  if (existsInDb) {
    agendas = db.agendas.map((a) => {
      if (a.id === agendaId) {
        cancelledAgenda = { ...a, cancelled: true, cancelReason: cleanReason || a.cancelReason };
        return cancelledAgenda;
      }
      return a;
    });
  } else if (typeof agendaOrId !== 'string') {
    cancelledAgenda = { ...agendaOrId, cancelled: true, cancelReason: cleanReason || agendaOrId.cancelReason };
    agendas = [cancelledAgenda, ...db.agendas];
  } else {
    agendas = db.agendas;
  }

  const notifications = [...db.notifications];
  if (cancelledAgenda) {
    const target = normalizeTargetSpec(
      cancelledAgenda.target,
      cancelledAgenda.classIds,
      cancelledAgenda.participantIds
    );
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Agenda Dibatalkan: ${cancelledAgenda.title}`,
      body: cleanReason
        ? `Sesi pada ${cancelledAgenda.date} dibatalkan oleh pengajar. Alasan: ${cleanReason}`
        : `Sesi pada ${cancelledAgenda.date} telah dibatalkan oleh pengajar.`,
      bodyHtml: `<p>Agenda <strong>${cancelledAgenda.title}</strong> pada tanggal ${cancelledAgenda.date} telah dibatalkan.</p>${
        cleanReason ? `<p>Alasan: ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Tanggal Semula', value: cancelledAgenda.date },
        { label: 'Waktu', value: `${cancelledAgenda.start} - ${cancelledAgenda.end} WIB` },
        ...(cleanReason ? [{ label: 'Alasan', value: cleanReason }] : []),
      ],
      actions: [{ label: 'Lihat Jadwal', link: '/siswa/jadwal' }],
      type: 'agenda',
      link: '/siswa/jadwal',
      relatedType: 'agenda',
      relatedId: cancelledAgenda.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  persistDb({ ...db, agendas, notifications });
}

export function deleteAgenda(agendaId: string) {
  const db = getDbSnapshot();
  const agendas = db.agendas.filter((a) => a.id !== agendaId);
  persistDb({ ...db, agendas });
}

export function saveStudentNote(
  note: Omit<StudentNoteEntity, 'id' | 'createdAt'> & { id?: string }
): StudentNoteEntity {
  const db = getDbSnapshot();
  let saved: StudentNoteEntity;
  let studentNotes: StudentNoteEntity[];

  if (note.id) {
    const existing = db.studentNotes.find((n) => n.id === note.id);
    if (existing?.readOnly) return existing;
    saved = { ...note, id: note.id, createdAt: existing?.createdAt || todayStr() };
    studentNotes = db.studentNotes.map((n) => (n.id === note.id ? saved : n));
  } else {
    saved = { ...note, id: createUniqueId('sn'), createdAt: todayStr() };
    studentNotes = [saved, ...db.studentNotes];
  }

  persistDb({ ...db, studentNotes });
  return saved;
}

export function deleteStudentNote(noteId: string) {
  const db = getDbSnapshot();
  const studentNotes = db.studentNotes.filter((n) => n.id !== noteId);
  persistDb({ ...db, studentNotes });
}

export function saveTeacherNote(
  note: Omit<TeacherNoteEntity, 'id' | 'createdAt'> & { id?: string }
): TeacherNoteEntity {
  const db = getDbSnapshot();
  let saved: TeacherNoteEntity;
  let teacherNotes: TeacherNoteEntity[];

  if (note.id) {
    saved = { ...note, id: note.id, createdAt: todayStr() };
    teacherNotes = db.teacherNotes.map((n) => (n.id === note.id ? saved : n));
  } else {
    saved = { ...note, id: createUniqueId('tn'), createdAt: todayStr() };
    teacherNotes = [saved, ...db.teacherNotes];
  }

  const notifications = [...db.notifications];
  if (saved.visibleToStudent) {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', studentIds: [saved.studentId] },
      title: `Catatan Pembelajaran dari ${db.teacherProfile?.name || 'Pengajar'}`,
      body: saved.body.slice(0, 100) + (saved.body.length > 100 ? '...' : ''),
      bodyHtml: `<p>${saved.body}</p>`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Kategori', value: saved.category },
        { label: 'Tanggal', value: todayStr() },
      ],
      actions: [{ label: 'Buka Catatan', link: '/siswa/catatan' }],
      type: 'pesan',
      link: '/siswa/catatan',
      relatedType: 'teacher_note',
      relatedId: saved.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  persistDb({ ...db, teacherNotes, notifications });
  return saved;
}

export function deleteTeacherNote(noteId: string) {
  const db = getDbSnapshot();
  const teacherNotes = db.teacherNotes.filter((n) => n.id !== noteId);
  persistDb({ ...db, teacherNotes });
}
