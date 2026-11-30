import { AttendanceRecord, AttendanceStatus } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { nowDateTimeStr, todayStr } from '../lib/date';

export function markAttendance(
  classId: string,
  date: string,
  studentId: string,
  status: AttendanceStatus,
  agendaId?: string
) {
  const db = getDbSnapshot();
  const list = db.attendance || [];
  const existingIdx = list.findIndex(
    (r) => r.classId === classId && r.date === date && r.studentId === studentId
  );

  const nextRecord: AttendanceRecord = {
    id: existingIdx >= 0 ? list[existingIdx].id : `attd-${classId}-${date}-${studentId}`,
    classId,
    date,
    studentId,
    status,
    agendaId: agendaId || (existingIdx >= 0 ? list[existingIdx].agendaId : undefined),
    markedAt: nowDateTimeStr(),
  };

  const attendance =
    existingIdx >= 0
      ? list.map((r, i) => (i === existingIdx ? nextRecord : r))
      : [nextRecord, ...list];

  persistDb({ ...db, attendance });
  return nextRecord;
}

export function markBulkAttendance(
  classId: string,
  date: string,
  studentIds: string[],
  status: AttendanceStatus,
  agendaId?: string
) {
  const db = getDbSnapshot();
  const list = [...(db.attendance || [])];
  const nowStr = nowDateTimeStr();

  studentIds.forEach((studentId) => {
    const existingIdx = list.findIndex(
      (r) => r.classId === classId && r.date === date && r.studentId === studentId
    );
    const nextRecord: AttendanceRecord = {
      id: existingIdx >= 0 ? list[existingIdx].id : `attd-${classId}-${date}-${studentId}`,
      classId,
      date,
      studentId,
      status,
      agendaId: agendaId || (existingIdx >= 0 ? list[existingIdx].agendaId : undefined),
      markedAt: nowStr,
    };
    if (existingIdx >= 0) {
      list[existingIdx] = nextRecord;
    } else {
      list.unshift(nextRecord);
    }
  });

  persistDb({ ...db, attendance: list });
}

export function autoMarkRoomAttendance(studentId: string, classId: string, agendaId?: string, date = todayStr()) {
  const db = getDbSnapshot();
  const existing = (db.attendance || []).find(
    (r) => r.classId === classId && r.date === date && r.studentId === studentId
  );
  if (existing && existing.status === 'hadir') return existing;
  return markAttendance(classId, date, studentId, 'hadir', agendaId);
}
