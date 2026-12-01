import {
  ClassEntity,
  DEFAULT_TEACHER_PROFILE,
  PlacementResult,
  StudentEntity,
  TeacherProfile,
} from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { todayStr, nowDateTimeStr, parseLocalDate } from '../lib/date';
import { createUniqueId } from '../lib/id';

export function registerOrGetStudent(
  data: Partial<StudentEntity> & { email?: string; name?: string; whatsapp?: string }
): StudentEntity {
  const db = getDbSnapshot();
  const cleanEmail = (data.email || '').trim().toLowerCase();

  const existing = cleanEmail
    ? db.students.find((s) => s.email.toLowerCase() === cleanEmail)
    : undefined;
  if (existing) {
    let changed = false;
    const updatedStudent = { ...existing };
    if (data.whatsapp && existing.whatsapp !== data.whatsapp) {
      updatedStudent.whatsapp = data.whatsapp;
      changed = true;
    }
    if (data.hskLevel && existing.hskLevel !== data.hskLevel) {
      updatedStudent.hskLevel = data.hskLevel;
      changed = true;
    }
    if (data.univ && existing.univ !== data.univ) {
      updatedStudent.univ = data.univ;
      changed = true;
    }
    if (changed) {
      persistDb({
        ...db,
        students: db.students.map((s) => (s.id === existing.id ? updatedStudent : s)),
      });
    }
    return updatedStudent;
  }

  const effectiveName = data.name?.trim() || 'Peserta Baru';
  const initials =
    effectiveName
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'PB';

  const newId = data.id || createUniqueId('stu');
  const newStudent: StudentEntity = {
    id: newId,
    name: effectiveName,
    hanzi: data.hanzi || '',
    email: cleanEmail,
    whatsapp: data.whatsapp || '',
    nim: data.nim || '',
    univ: data.univ || '',
    city: data.city || '',
    hskLevel: data.hskLevel || '',
    avatarInitials: initials,
    createdAt: todayStr(),
    joinedClassAt: {},
  };
  persistDb({ ...db, students: [newStudent, ...db.students] });
  return newStudent;
}

export function updateStudentProfile(studentId: string, updates: Partial<StudentEntity>) {
  const db = getDbSnapshot();
  const students = db.students.map((s) => (s.id === studentId ? { ...s, ...updates } : s));
  persistDb({ ...db, students });
}

export function savePlacementResult(studentId: string, result: PlacementResult, enrollClassId?: string) {
  const db = getDbSnapshot();
  const nowStr = nowDateTimeStr();
  let classes = db.classes;

  if (enrollClassId) {
    classes = classes.map((c) =>
      c.id === enrollClassId
        ? { ...c, studentIds: Array.from(new Set([...c.studentIds, studentId])) }
        : c
    );
  }

  const students = db.students.map((s) => {
    if (s.id !== studentId) return s;
    const joinedClassAt = { ...(s.joinedClassAt || {}) };
    if (enrollClassId && !joinedClassAt[enrollClassId]) {
      joinedClassAt[enrollClassId] = nowStr;
    }
    return {
      ...s,
      hskLevel: result.recommendedLevel || s.hskLevel,
      placementResult: result,
      joinedClassAt,
    };
  });

  persistDb({ ...db, students, classes });
}

export function updateTeacherProfile(updates: Partial<TeacherProfile>) {
  const db = getDbSnapshot();
  const teacherProfile: TeacherProfile = {
    ...DEFAULT_TEACHER_PROFILE,
    ...(db.teacherProfile || {}),
    ...updates,
  };
  persistDb({ ...db, teacherProfile });
}

export function updateAppSettings(minAttendancePercent: number) {
  const db = getDbSnapshot();
  const clamped = Math.max(0, Math.min(100, Math.round(minAttendancePercent)));
  persistDb({ ...db, settings: { ...db.settings, minAttendancePercent: clamped } });
}

export function saveClass(classData: Omit<ClassEntity, 'id'> & { id?: string }): ClassEntity {
  const db = getDbSnapshot();
  const nowStr = nowDateTimeStr();
  let saved: ClassEntity;
  let classes: ClassEntity[];

  const withDefaults = {
    ...classData,
    aiStudentFeatures: classData.aiStudentFeatures ?? true,
  };
  if (classData.id) {
    saved = { ...withDefaults, id: classData.id };
    classes = db.classes.map((c) => (c.id === classData.id ? saved : c));
  } else {
    saved = { ...withDefaults, id: createUniqueId('cls') };
    classes = [saved, ...db.classes];
  }

  const students = db.students.map((s) => {
    if (saved.studentIds.includes(s.id) && !s.joinedClassAt?.[saved.id]) {
      return {
        ...s,
        joinedClassAt: { ...(s.joinedClassAt || {}), [saved.id]: nowStr },
      };
    }
    return s;
  });

  const teacherName = db.teacherProfile?.name || 'Pengajar Kelas';
  const notifications = [...db.notifications];
  if (saved.studentIds.length > 0) {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', classIds: [saved.id] },
      title: `Pembaruan Kelas ${saved.code}`,
      body: `Informasi silabus dan jadwal kelas ${saved.name} telah diperbarui oleh ${teacherName}.`,
      bodyHtml: `<p>Informasi kelas <strong>${saved.code} - ${saved.name}</strong> telah diperbarui.</p>`,
      sender: {
        name: teacherName,
        role: db.teacherProfile?.titleRole || 'Pengajar',
      },
      meta: [
        { label: 'Kelas', value: `${saved.code} (${saved.level})` },
        { label: 'Jadwal', value: saved.scheduleText },
      ],
      actions: [{ label: 'Buka Kelas', link: '/siswa/kelas' }],
      type: 'kelas',
      link: '/siswa/kelas',
      relatedType: 'class',
      relatedId: saved.id,
      createdAt: nowStr,
      readBy: [],
    });
  }

  persistDb({ ...db, students, classes, notifications });
  return saved;
}

export function cancelClass(classId: string, reason?: string): ClassEntity | null {
  const db = getDbSnapshot();
  const target = db.classes.find((c) => c.id === classId);
  if (!target) return null;

  const nowStr = nowDateTimeStr();
  const cleanReason = (reason || '').trim();
  const updated: ClassEntity = {
    ...target,
    cancelled: true,
    cancelReason: cleanReason || undefined,
    cancelledAt: nowStr,
  };
  const classes = db.classes.map((c) => (c.id === classId ? updated : c));
  const teacherName = db.teacherProfile?.name || 'Pengajar Kelas';
  const notifications = [...db.notifications];

  if (updated.studentIds.length > 0) {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', classIds: [updated.id] },
      title: `Kelas Dibatalkan: ${updated.code}`,
      body: cleanReason
        ? `Kelas ${updated.name} dibatalkan oleh ${teacherName}. Alasan: ${cleanReason}`
        : `Kelas ${updated.name} dibatalkan sementara oleh ${teacherName}.`,
      bodyHtml: `<p>Kelas <strong>${updated.code} - ${updated.name}</strong> telah dibatalkan oleh ${teacherName}.</p>${
        cleanReason ? `<p>Alasan: ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: teacherName,
        role: db.teacherProfile?.titleRole || 'Pengajar',
      },
      meta: [
        { label: 'Kelas', value: `${updated.code} (${updated.level})` },
        ...(cleanReason ? [{ label: 'Alasan', value: cleanReason }] : []),
      ],
      actions: [{ label: 'Lihat Kelas', link: '/siswa/kelas' }],
      type: 'kelas',
      link: '/siswa/kelas',
      relatedType: 'class',
      relatedId: updated.id,
      createdAt: nowStr,
      readBy: [],
    });
  }

  const agendas = db.agendas.map((a) => {
    if (a.type !== 'live' || !a.classIds.includes(classId)) return a;
    if (a.recurrence?.frequency === 'daily' || a.recurrence?.frequency === 'weekly') {
      const prevEw = a.recurrence.excludedWeekdays || [];
      return {
        ...a,
        recurrence: {
          ...a.recurrence,
          excludedWeekdays: [
            ...prevEw.filter((ew) => ew.weekday !== weekday),
            { weekday, fromDate, ...(cleanReason ? { reason: cleanReason } : {}) },
          ],
        },
      };
    }
    if (a.date >= fromDate && parseLocalDate(a.date).getDay() === weekday) {
      return { ...a, cancelled: true, cancelReason: cleanReason || a.cancelReason };
    }
    return a;
  });

  persistDb({ ...db, classes, agendas, notifications });
  return updated;
}

export function restoreClass(classId: string): ClassEntity | null {
  const db = getDbSnapshot();
  const target = db.classes.find((c) => c.id === classId);
  if (!target) return null;

  const nowStr = nowDateTimeStr();
  const updated: ClassEntity = {
    ...target,
    cancelled: false,
    cancelReason: undefined,
    cancelledAt: undefined,
  };
  const classes = db.classes.map((c) => (c.id === classId ? updated : c));
  const teacherName = db.teacherProfile?.name || 'Pengajar Kelas';
  const notifications = [...db.notifications];

  if (updated.studentIds.length > 0) {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', classIds: [updated.id] },
      title: `Kelas Diaktifkan Kembali: ${updated.code}`,
      body: `Kelas ${updated.name} kembali berjalan sesuai jadwal bersama ${teacherName}.`,
      sender: {
        name: teacherName,
        role: db.teacherProfile?.titleRole || 'Pengajar',
      },
      actions: [{ label: 'Lihat Kelas', link: '/siswa/kelas' }],
      type: 'kelas',
      link: '/siswa/kelas',
      relatedType: 'class',
      relatedId: updated.id,
      createdAt: nowStr,
      readBy: [],
    });
  }

  const agendas = db.agendas.map((a) => {
    if (a.type !== 'live' || !a.classIds.includes(classId)) return a;
    if (a.recurrence?.frequency === 'daily' || a.recurrence?.frequency === 'weekly') {
      const prevDates = a.recurrence.excludedDates || [];
      const nextDates = prevDates.includes(dateStr) ? prevDates : [...prevDates, dateStr];
      const nextReasons = {
        ...(a.recurrence.excludedDateReasons || {}),
        ...(cleanReason ? { [dateStr]: cleanReason } : {}),
      };
      return {
        ...a,
        recurrence: {
          ...a.recurrence,
          excludedDates: nextDates,
          ...(Object.keys(nextReasons).length > 0 ? { excludedDateReasons: nextReasons } : {}),
        },
      };
    }
    if (a.date === dateStr) {
      return { ...a, cancelled: true, cancelReason: cleanReason || a.cancelReason };
    }
    return a;
  });

  persistDb({ ...db, classes, agendas, notifications });
  return updated;
}

export function cancelClassWeekday(
  classId: string,
  weekday: number,
  fromDate: string,
  reason?: string
): ClassEntity | null {
  const db = getDbSnapshot();
  const target = db.classes.find((c) => c.id === classId);
  if (!target) return null;

  const nowStr = nowDateTimeStr();
  const cleanReason = (reason || '').trim();
  const prevExcluded = target.recurrence?.excludedWeekdays || [];
  const nextExcluded = [
    ...prevExcluded.filter((ew) => ew.weekday !== weekday),
    { weekday, fromDate, ...(cleanReason ? { reason: cleanReason } : {}) },
  ];
  const weekdayName = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][weekday] || 'Terjadwal';

  const updated: ClassEntity = {
    ...target,
    recurrence: {
      ...target.recurrence,
      excludedWeekdays: nextExcluded,
    },
  };

  const classes = db.classes.map((c) => (c.id === classId ? updated : c));
  const teacherName = db.teacherProfile?.name || 'Pengajar Kelas';
  const notifications = [...db.notifications];

  if (updated.studentIds.length > 0) {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', classIds: [updated.id] },
      title: `Jadwal Hari ${weekdayName} Dibatalkan: ${updated.code}`,
      body: cleanReason
        ? `Semua sesi hari ${weekdayName} mulai ${fromDate} pada kelas ${updated.name} dibatalkan oleh ${teacherName}. Catatan pengajar: ${cleanReason}`
        : `Semua sesi hari ${weekdayName} mulai ${fromDate} pada kelas ${updated.name} dibatalkan oleh ${teacherName}.`,
      bodyHtml: `<p>Jadwal rutin setiap hari <strong>${weekdayName}</strong> untuk kelas <strong>${updated.code} - ${updated.name}</strong> mulai ${fromDate} telah dibatalkan oleh ${teacherName}.</p>${
        cleanReason ? `<p><strong>Catatan pengajar:</strong> ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: teacherName,
        role: db.teacherProfile?.titleRole || 'Pengajar',
      },
      meta: [
        { label: 'Kelas', value: `${updated.code} (${updated.level})` },
        { label: 'Hari Dibatalkan', value: `Setiap hari ${weekdayName}` },
        { label: 'Mulai Tanggal', value: fromDate },
        ...(cleanReason ? [{ label: 'Catatan Pengajar', value: cleanReason }] : []),
      ],
      actions: [{ label: 'Lihat Jadwal', link: '/siswa/jadwal' }],
      type: 'kelas',
      link: '/siswa/jadwal',
      relatedType: 'class',
      relatedId: updated.id,
      createdAt: nowStr,
      readBy: [],
    });
  }

  const agendas = db.agendas.map((a) => {
    if (a.type !== 'live' || !a.classIds.includes(classId)) return a;
    if (a.recurrence?.frequency === 'daily' || a.recurrence?.frequency === 'weekly') {
      const prevEw = a.recurrence.excludedWeekdays || [];
      return {
        ...a,
        recurrence: {
          ...a.recurrence,
          excludedWeekdays: [
            ...prevEw.filter((ew) => ew.weekday !== weekday),
            { weekday, fromDate, ...(cleanReason ? { reason: cleanReason } : {}) },
          ],
        },
      };
    }
    if (a.date >= fromDate && parseLocalDate(a.date).getDay() === weekday) {
      return { ...a, cancelled: true, cancelReason: cleanReason || a.cancelReason };
    }
    return a;
  });

  persistDb({ ...db, classes, agendas, notifications });
  return updated;
}

export function cancelClassDate(
  classId: string,
  dateStr: string,
  reason?: string
): ClassEntity | null {
  const db = getDbSnapshot();
  const target = db.classes.find((c) => c.id === classId);
  if (!target) return null;

  const nowStr = nowDateTimeStr();
  const cleanReason = (reason || '').trim();
  const prevExcludedDates = target.recurrence?.excludedDates || [];
  const nextExcludedDates = prevExcludedDates.includes(dateStr)
    ? prevExcludedDates
    : [...prevExcludedDates, dateStr];
  const nextDateReasons = {
    ...(target.recurrence?.excludedDateReasons || {}),
    ...(cleanReason ? { [dateStr]: cleanReason } : {}),
  };

  const updated: ClassEntity = {
    ...target,
    recurrence: {
      ...target.recurrence,
      excludedDates: nextExcludedDates,
      ...(Object.keys(nextDateReasons).length > 0 ? { excludedDateReasons: nextDateReasons } : {}),
    },
  };

  const classes = db.classes.map((c) => (c.id === classId ? updated : c));
  const teacherName = db.teacherProfile?.name || 'Pengajar Kelas';
  const notifications = [...db.notifications];

  if (updated.studentIds.length > 0) {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', classIds: [updated.id] },
      title: `Sesi Dibatalkan: ${updated.code} (${dateStr})`,
      body: cleanReason
        ? `Sesi kelas ${updated.name} khusus tanggal ${dateStr} dibatalkan oleh ${teacherName}. Catatan pengajar: ${cleanReason}`
        : `Sesi kelas ${updated.name} khusus tanggal ${dateStr} dibatalkan oleh ${teacherName}.`,
      bodyHtml: `<p>Sesi kelas <strong>${updated.code} - ${updated.name}</strong> khusus tanggal <strong>${dateStr}</strong> telah dibatalkan oleh ${teacherName}.</p>${
        cleanReason ? `<p><strong>Catatan pengajar:</strong> ${cleanReason}</p>` : ''
      }`,
      sender: {
        name: teacherName,
        role: db.teacherProfile?.titleRole || 'Pengajar',
      },
      meta: [
        { label: 'Kelas', value: `${updated.code} (${updated.level})` },
        { label: 'Tanggal Dibatalkan', value: dateStr },
        ...(cleanReason ? [{ label: 'Catatan Pengajar', value: cleanReason }] : []),
      ],
      actions: [{ label: 'Lihat Jadwal', link: '/siswa/jadwal' }],
      type: 'kelas',
      link: '/siswa/jadwal',
      relatedType: 'class',
      relatedId: updated.id,
      createdAt: nowStr,
      readBy: [],
    });
  }

  const agendas = db.agendas.map((a) => {
    if (a.type !== 'live' || !a.classIds.includes(classId)) return a;
    if (a.recurrence?.frequency === 'daily' || a.recurrence?.frequency === 'weekly') {
      const prevDates = a.recurrence.excludedDates || [];
      const nextDates = prevDates.includes(dateStr) ? prevDates : [...prevDates, dateStr];
      const nextReasons = {
        ...(a.recurrence.excludedDateReasons || {}),
        ...(cleanReason ? { [dateStr]: cleanReason } : {}),
      };
      return {
        ...a,
        recurrence: {
          ...a.recurrence,
          excludedDates: nextDates,
          ...(Object.keys(nextReasons).length > 0 ? { excludedDateReasons: nextReasons } : {}),
        },
      };
    }
    if (a.date === dateStr) {
      return { ...a, cancelled: true, cancelReason: cleanReason || a.cancelReason };
    }
    return a;
  });

  persistDb({ ...db, classes, agendas, notifications });
  return updated;
}

export function deleteClass(classId: string) {
  const db = getDbSnapshot();
  const classes = db.classes.filter((c) => c.id !== classId);
  persistDb({ ...db, classes });
}
