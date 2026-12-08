import { AgendaEntity, StudentNoteEntity, TeacherNoteEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { normalizeTargetSpec } from './selectors';
import { buildAudienceFromTarget } from './notifications';
import { cancelClassDate } from './classes';
import { nowDateTimeStr, todayStr, parseLocalDate, getWeekdayNameID } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

export function saveAgenda(agendaData: Omit<AgendaEntity, 'id'> & { id?: string }): AgendaEntity {
  const db = getDbSnapshot();
  const target = normalizeTargetSpec(agendaData.target, agendaData.classIds, agendaData.participantIds);
  const startWeekday = parseLocalDate(agendaData.date || todayStr()).getDay();
  const recurrence =
    agendaData.recurrence?.frequency === 'weekly'
      ? {
          frequency: 'weekly' as const,
          weekdays:
            agendaData.recurrence.weekdays && agendaData.recurrence.weekdays.length > 0
              ? agendaData.recurrence.weekdays
              : [startWeekday],
          excludedWeekdays: agendaData.recurrence.excludedWeekdays || [],
          until: agendaData.recurrence.until || undefined,
          excludedDates: agendaData.recurrence.excludedDates || [],
          ...(agendaData.recurrence.excludedDateReasons
            ? { excludedDateReasons: agendaData.recurrence.excludedDateReasons }
            : {}),
        }
      : agendaData.recurrence?.frequency === 'daily'
      ? {
          frequency: 'daily' as const,
          excludedWeekdays: agendaData.recurrence.excludedWeekdays || [],
          until: agendaData.recurrence.until || undefined,
          excludedDates: agendaData.recurrence.excludedDates || [],
          ...(agendaData.recurrence.excludedDateReasons
            ? { excludedDateReasons: agendaData.recurrence.excludedDateReasons }
            : {}),
        }
      : { frequency: 'once' as const };

  const normalizedAgendaData: Omit<AgendaEntity, 'id'> = {
    ...agendaData,
    target,
    classIds: target.mode === 'classes' ? target.classIds : [],
    participantIds: target.mode === 'students' ? target.studentIds : [],
    recurrence,
    recurrenceSeriesId: undefined,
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

  const isWeekly = recurrence.frequency === 'weekly';
  const isDaily = recurrence.frequency === 'daily';
  const weekdayName = getWeekdayNameID(saved.date);
  const notifications = [
    {
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: isWeekly
        ? `Jadwal Rutin Setiap ${weekdayName}: ${saved.title}`
        : isDaily
        ? `Jadwal Rutin Harian: ${saved.title}`
        : `Agenda Baru: ${saved.title}`,
      body: isWeekly
        ? `Sesi dijadwalkan setiap hari ${weekdayName} mulai ${saved.date}${recurrence.until ? ` s.d. ${recurrence.until}` : ''} pukul ${saved.start} - ${saved.end} WIB.`
        : isDaily
        ? `Sesi dijadwalkan setiap hari mulai ${saved.date}${recurrence.until ? ` s.d. ${recurrence.until}` : ''} pukul ${saved.start} - ${saved.end} WIB.`
        : `Sesi dijadwalkan pada ${saved.date} pukul ${saved.start} - ${saved.end} WIB.`,
      bodyHtml: `<p>Sesi pembelajaran <strong>${saved.title}</strong> telah dijadwalkan.</p><p>Topik: ${saved.topic || 'Sesi Pembelajaran Tatap Muka'}</p>`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Target', value: clsNames },
        { label: isWeekly || isDaily ? 'Mulai Tanggal' : 'Tanggal', value: saved.date },
        ...(isWeekly ? [{ label: 'Pola Jadwal', value: `Setiap hari ${weekdayName}` }] : []),
        ...((isWeekly || isDaily) && recurrence.until
          ? [{ label: 'Sampai Tanggal', value: recurrence.until }]
          : []),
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

  clearTombstone('agenda', saved.id);
  persistDb({ ...db, agendas, notifications });
  return saved;
}

export function cancelAgenda(agendaOrId: string | AgendaEntity, reason?: string) {
  const db = getDbSnapshot();
  const agendaId = typeof agendaOrId === 'string' ? agendaOrId : agendaOrId.id;
  const cleanReason = (reason || '').trim();

  // Single-date cancel on a recurring class occurrence (`rec-<classId>-<YYYY-MM-DD>`)
  const recClassMatch = /^rec-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(agendaId);
  if (recClassMatch) {
    const [, classId, dateStr] = recClassMatch;
    if (db.classes.some((c) => c.id === classId)) {
      cancelClassDate(classId, dateStr, cleanReason);
      return;
    }
  }

  const seriesId =
    typeof agendaOrId !== 'string'
      ? agendaOrId.recurrenceSeriesId ||
        (agendaOrId.recurrence?.frequency === 'daily' || agendaOrId.recurrence?.frequency === 'weekly'
          ? agendaOrId.id
          : undefined)
      : undefined;
  const targetDate = typeof agendaOrId !== 'string' ? agendaOrId.date : undefined;

  let cancelledAgenda: AgendaEntity | undefined;
  let agendas: AgendaEntity[];

  if (seriesId && targetDate && db.agendas.some((a) => a.id === seriesId)) {
    // Cancel ONLY this specific day on a repeating series while preserving weekdays/excludedWeekdays
    agendas = db.agendas.map((a) => {
      if (a.id !== seriesId) return a;
      const existingExcluded = a.recurrence?.excludedDates || [];
      const nextExcluded = existingExcluded.includes(targetDate)
        ? existingExcluded
        : [...existingExcluded, targetDate];
      const nextDateReasons = {
        ...(a.recurrence?.excludedDateReasons || {}),
        ...(cleanReason ? { [targetDate]: cleanReason } : {}),
      };
      const updatedParent: AgendaEntity = {
        ...a,
        recurrence: {
          ...a.recurrence,
          frequency: a.recurrence?.frequency || 'daily',
          until: a.recurrence?.until,
          excludedDates: nextExcluded,
          ...(Object.keys(nextDateReasons).length > 0
            ? { excludedDateReasons: nextDateReasons }
            : {}),
        },
      };
      cancelledAgenda = {
        ...updatedParent,
        id: agendaId,
        date: targetDate,
        cancelled: true,
        cancelReason: cleanReason || undefined,
      };
      return updatedParent;
    });
  } else if (db.agendas.some((a) => a.id === agendaId)) {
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
        ? `Sesi khusus tanggal ${cancelledAgenda.date} dibatalkan oleh pengajar. Catatan pengajar: ${cleanReason}`
        : `Sesi khusus tanggal ${cancelledAgenda.date} telah dibatalkan oleh pengajar.`,
      bodyHtml: `<p>Agenda <strong>${cancelledAgenda.title}</strong> khusus tanggal ${cancelledAgenda.date} telah dibatalkan.</p>${
        cleanReason ? `<p><strong>Catatan pengajar:</strong> ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Tanggal Dibatalkan', value: cancelledAgenda.date },
        { label: 'Waktu', value: `${cancelledAgenda.start} - ${cancelledAgenda.end} WIB` },
        ...(cleanReason ? [{ label: 'Catatan Pengajar', value: cleanReason }] : []),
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

  let classes = db.classes;
  if (
    cancelledAgenda &&
    cancelledAgenda.type === 'live' &&
    cancelledAgenda.date &&
    cancelledAgenda.classIds.length > 0
  ) {
    classes = db.classes.map((c) => {
      if (!cancelledAgenda!.classIds.includes(c.id)) return c;
      const prevExcludedDates = c.recurrence?.excludedDates || [];
      const nextExcludedDates = prevExcludedDates.includes(cancelledAgenda!.date)
        ? prevExcludedDates
        : [...prevExcludedDates, cancelledAgenda!.date];
      const nextReasons = {
        ...(c.recurrence?.excludedDateReasons || {}),
        ...(cleanReason ? { [cancelledAgenda!.date]: cleanReason } : {}),
      };
      return {
        ...c,
        recurrence: {
          ...c.recurrence,
          excludedDates: nextExcludedDates,
          ...(Object.keys(nextReasons).length > 0 ? { excludedDateReasons: nextReasons } : {}),
        },
      };
    });
  }

  persistDb({ ...db, agendas, classes, notifications });
}

export function cancelAgendaSeries(seriesId: string, reason?: string) {
  const db = getDbSnapshot();
  const cleanReason = (reason || '').trim();
  let cancelledParent: AgendaEntity | undefined;

  const agendas = db.agendas.map((a) => {
    if (a.id !== seriesId) return a;
    cancelledParent = {
      ...a,
      cancelled: true,
      cancelReason: cleanReason || a.cancelReason,
    };
    return cancelledParent;
  });

  const notifications = [...db.notifications];
  if (cancelledParent) {
    const target = normalizeTargetSpec(
      cancelledParent.target,
      cancelledParent.classIds,
      cancelledParent.participantIds
    );
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Seluruh Jadwal Berulang Dibatalkan: ${cancelledParent.title}`,
      body: cleanReason
        ? `Seluruh jadwal harian "${cancelledParent.title}" dibatalkan oleh pengajar. Catatan pengajar: ${cleanReason}`
        : `Seluruh jadwal harian "${cancelledParent.title}" telah dibatalkan oleh pengajar.`,
      bodyHtml: `<p>Seluruh rangkaian jadwal berulang <strong>${cancelledParent.title}</strong> telah dibatalkan.</p>${
        cleanReason ? `<p><strong>Catatan pengajar:</strong> ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Mulai Tanggal', value: cancelledParent.date },
        { label: 'Waktu', value: `${cancelledParent.start} - ${cancelledParent.end} WIB` },
        ...(cleanReason ? [{ label: 'Catatan Pengajar', value: cleanReason }] : []),
      ],
      actions: [{ label: 'Lihat Jadwal', link: '/siswa/jadwal' }],
      type: 'agenda',
      link: '/siswa/jadwal',
      relatedType: 'agenda',
      relatedId: cancelledParent.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  let classes = db.classes;
  if (cancelledParent && cancelledParent.type === 'live' && cancelledParent.classIds.length > 0) {
    const nowStr = nowDateTimeStr();
    classes = db.classes.map((c) => {
      if (!cancelledParent!.classIds.includes(c.id)) return c;
      return {
        ...c,
        cancelled: true,
        cancelReason: cleanReason || c.cancelReason,
        cancelledAt: c.cancelledAt || nowStr,
      };
    });
  }

  persistDb({ ...db, agendas, classes, notifications });
}

export function cancelAgendaWeekday(
  seriesId: string,
  weekday: number,
  fromDate: string,
  reason?: string
) {
  const db = getDbSnapshot();
  const cleanReason = (reason || '').trim();
  const weekdayName = getWeekdayNameID(fromDate);
  let targetParent: AgendaEntity | undefined;

  const agendas = db.agendas.map((a) => {
    if (a.id !== seriesId) return a;
    const prevExcludedWeekdays = a.recurrence?.excludedWeekdays || [];
    const filtered = prevExcludedWeekdays.filter((ew) => ew.weekday !== weekday);
    const nextExcludedWeekdays = [
      ...filtered,
      { weekday, fromDate, ...(cleanReason ? { reason: cleanReason } : {}) },
    ];
    const activeWeekdays =
      a.recurrence?.frequency === 'weekly'
        ? a.recurrence.weekdays?.length
          ? a.recurrence.weekdays
          : [parseLocalDate(a.date).getDay()]
        : [];
    const cancelsWholeWeekly =
      a.recurrence?.frequency === 'weekly' &&
      fromDate <= a.date &&
      activeWeekdays.every((d) => nextExcludedWeekdays.some((ew) => ew.weekday === d && ew.fromDate <= a.date));

    targetParent = {
      ...a,
      ...(cancelsWholeWeekly
        ? { cancelled: true, cancelReason: cleanReason || a.cancelReason }
        : {}),
      recurrence: {
        ...a.recurrence,
        frequency: a.recurrence?.frequency || 'weekly',
        weekdays: a.recurrence?.weekdays,
        until: a.recurrence?.until,
        excludedDates: a.recurrence?.excludedDates || [],
        excludedWeekdays: nextExcludedWeekdays,
      },
    };
    return targetParent;
  });

  const notifications = [...db.notifications];
  if (targetParent) {
    const target = normalizeTargetSpec(
      targetParent.target,
      targetParent.classIds,
      targetParent.participantIds
    );
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Jadwal Hari ${weekdayName} Dibatalkan: ${targetParent.title}`,
      body: cleanReason
        ? `Semua jadwal setiap hari ${weekdayName} mulai ${fromDate} dibatalkan oleh pengajar. Catatan pengajar: ${cleanReason}`
        : `Semua jadwal setiap hari ${weekdayName} mulai ${fromDate} telah dibatalkan oleh pengajar.`,
      bodyHtml: `<p>Jadwal rutin setiap hari <strong>${weekdayName}</strong> (${targetParent.title}) mulai <strong>${fromDate}</strong> telah dibatalkan.</p>${
        cleanReason ? `<p><strong>Catatan pengajar:</strong> ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Hari Dibatalkan', value: `Setiap hari ${weekdayName}` },
        { label: 'Mulai Tanggal', value: fromDate },
        { label: 'Waktu', value: `${targetParent.start} - ${targetParent.end} WIB` },
        ...(cleanReason ? [{ label: 'Catatan Pengajar', value: cleanReason }] : []),
      ],
      actions: [{ label: 'Lihat Jadwal', link: '/siswa/jadwal' }],
      type: 'agenda',
      link: '/siswa/jadwal',
      relatedType: 'agenda',
      relatedId: targetParent.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  let classes = db.classes;
  if (targetParent && targetParent.type === 'live' && targetParent.classIds.length > 0) {
    classes = db.classes.map((c) => {
      if (!targetParent!.classIds.includes(c.id)) return c;
      const prevExcluded = c.recurrence?.excludedWeekdays || [];
      return {
        ...c,
        recurrence: {
          ...c.recurrence,
          excludedWeekdays: [
            ...prevExcluded.filter((ew) => ew.weekday !== weekday),
            { weekday, fromDate, ...(cleanReason ? { reason: cleanReason } : {}) },
          ],
        },
      };
    });
  }

  persistDb({ ...db, agendas, classes, notifications });
}

export function deleteAgenda(agendaId: string) {
  markTombstone('agenda', agendaId);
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

  clearTombstone('note', saved.id);
  persistDb({ ...db, studentNotes });
  return saved;
}

export function deleteStudentNote(noteId: string) {
  markTombstone('note', noteId);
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
      actions: [{ label: 'Buka Catatan', link: `/siswa/catatan?buka=${encodeURIComponent(saved.id)}` }],
      type: 'pesan',
      link: `/siswa/catatan?buka=${encodeURIComponent(saved.id)}`,
      relatedType: 'teacher_note',
      relatedId: saved.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  clearTombstone('note', saved.id);
  persistDb({ ...db, teacherNotes, notifications });
  return saved;
}

export function deleteTeacherNote(noteId: string) {
  markTombstone('note', noteId);
  const db = getDbSnapshot();
  const teacherNotes = db.teacherNotes.filter((n) => n.id !== noteId);
  persistDb({ ...db, teacherNotes });
}
