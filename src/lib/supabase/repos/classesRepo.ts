import { supabase } from '../client';
import type { Json } from '../database.types';
import type {
  AttendanceRecord,
  ClassEntity,
  EducationLevel,
  StudentEntity,
  TeacherProfile,
} from '../../../store/types';
import { nowDateTimeStr, todayStr } from '../../../lib/date';
import { CursorPage, toPgUuid } from './shared';

function buildInitials(name: string, email = ''): string {
  const source = (name || email || 'HA').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export async function fetchClassesPage(options: {
  cursor?: string;
  limit?: number;
}): Promise<CursorPage<ClassEntity & { updatedAtIso: string }>> {
  if (!supabase) return { items: [], nextCursor: null };
  const limit = options.limit ?? 50;
  let query = supabase
    .from('classes')
    .select('*')
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit + 1);

  if (options.cursor) {
    query = query.lt('updated_at', options.cursor);
  }

  const { data: classRows, error } = await query;
  if (error || !classRows) return { items: [], nextCursor: null };

  const hasMore = classRows.length > limit;
  const slice = hasMore ? classRows.slice(0, limit) : classRows;
  const classIds = slice.map((c) => c.id);

  // Batch fetch class_members & profiles without N+1 queries
  const membersMap = new Map<string, Array<{
    student_id: string;
    status: 'pending' | 'active' | 'removed';
    assigned_hsk_level: string;
    joined_at: string;
  }>>();

  if (classIds.length > 0) {
    const { data: memberRows } = await supabase
      .from('class_members')
      .select('class_id, student_id, status, assigned_hsk_level, joined_at')
      .in('class_id', classIds)
      .in('status', ['active', 'pending']);

    for (const m of memberRows || []) {
      const list = membersMap.get(m.class_id) || [];
      list.push(m);
      membersMap.set(m.class_id, list);
    }
  }

  const pendingStudentIds = Array.from(
    new Set(
      Array.from(membersMap.values())
        .flat()
        .filter((m) => m.status === 'pending')
        .map((m) => m.student_id)
    )
  );
  const profileMap = new Map<string, { full_name: string; email: string }>();
  if (pendingStudentIds.length > 0) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, full_name, email')
      .in('id', pendingStudentIds);
    for (const p of profs || []) {
      profileMap.set(p.id, { full_name: p.full_name, email: p.email });
    }
  }

  const items = slice.map((row) => {
    const sched = (row.schedule && typeof row.schedule === 'object' ? row.schedule : {}) as Record<
      string,
      unknown
    >;
    const prog = (row.progress && typeof row.progress === 'object' ? row.progress : {}) as Record<
      string,
      unknown
    >;
    const members = membersMap.get(row.id) || [];
    const activeIds = members.filter((m) => m.status === 'active').map((m) => m.student_id);
    const pendingMembers = members
      .filter((m) => m.status === 'pending')
      .map((m) => {
        const prof = profileMap.get(m.student_id);
        return {
          studentId: m.student_id,
          name: prof?.full_name || 'Calon Siswa',
          email: prof?.email || '',
          requestedAt: m.joined_at ? nowDateTimeStr(new Date(m.joined_at)) : nowDateTimeStr(),
        };
      });

    const rawExcludedWeekdays = Array.isArray(sched.excludedWeekdays)
      ? sched.excludedWeekdays
          .filter(
            (ew): ew is Record<string, unknown> =>
              Boolean(ew && typeof ew === 'object' && typeof (ew as Record<string, unknown>).fromDate === 'string')
          )
          .map((ew) => ({
            weekday: Number(ew.weekday ?? 0),
            fromDate: String(ew.fromDate),
            ...(typeof ew.reason === 'string' && ew.reason ? { reason: ew.reason } : {}),
          }))
      : undefined;
    const rawExcludedDates = Array.isArray(sched.excludedDates)
      ? sched.excludedDates.filter((d): d is string => typeof d === 'string')
      : undefined;
    const rawExcludedDateReasons =
      sched.excludedDateReasons && typeof sched.excludedDateReasons === 'object' && !Array.isArray(sched.excludedDateReasons)
        ? Object.fromEntries(
            Object.entries(sched.excludedDateReasons as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string'
            )
          )
        : undefined;

    const entity: ClassEntity & { updatedAtIso: string } = {
      id: row.id,
      code: row.code,
      name: row.name,
      level: row.level,
      educationLevel: (row.education_level || 'mahasiswa') as EducationLevel,
      teacherId: row.owner_id,
      scheduleText: typeof sched.scheduleText === 'string' ? sched.scheduleText : '',
      recurrence: {
        days: Array.isArray(sched.days) ? (sched.days as number[]) : [],
        start: typeof sched.start === 'string' ? sched.start : '19:00',
        end: typeof sched.end === 'string' ? sched.end : '20:30',
        startDate: typeof sched.startDate === 'string' ? sched.startDate : undefined,
        until: typeof sched.until === 'string' ? sched.until : undefined,
        ...(rawExcludedWeekdays && rawExcludedWeekdays.length > 0
          ? { excludedWeekdays: rawExcludedWeekdays }
          : {}),
        ...(rawExcludedDates && rawExcludedDates.length > 0
          ? { excludedDates: rawExcludedDates }
          : {}),
        ...(rawExcludedDateReasons && Object.keys(rawExcludedDateReasons).length > 0
          ? { excludedDateReasons: rawExcludedDateReasons }
          : {}),
      },
      meetingLink: row.meeting_link || '',
      status: row.status,
      cancelled: Boolean(sched.cancelled),
      cancelReason: typeof sched.cancelReason === 'string' ? sched.cancelReason : undefined,
      cancelledAt: typeof sched.cancelledAt === 'string' ? sched.cancelledAt : undefined,
      studentIds: activeIds,
      capacity: row.capacity || 30,
      joinCode: row.join_code,
      joinMode: row.join_mode,
      aiStudentFeatures: row.ai_student_features ?? true,
      pendingMembers,
      progress: {
        done: Number(prog.done || 0),
        total: Number(prog.total || 12),
        ...(prog.customTotal ? { customTotal: true } : {}),
      },
      updatedAtIso: row.updated_at,
    };
    return entity;
  });

  return {
    items,
    nextCursor: hasMore ? slice[slice.length - 1].updated_at : null,
  };
}

export async function fetchStudentsAndAttendance(
  classes: ClassEntity[],
  currentUserId: string,
  role: 'siswa' | 'guru'
): Promise<{
  students: StudentEntity[];
  attendance: AttendanceRecord[];
  teacherProfilePatch: Partial<TeacherProfile> | null;
}> {
  if (!supabase) return { students: [], attendance: [], teacherProfilePatch: null };

  const studentIds = new Set<string>();
  const joinedMap = new Map<string, Record<string, string>>();
  const teacherIds = new Set<string>();

  for (const cls of classes) {
    if (cls.teacherId) teacherIds.add(cls.teacherId);
    for (const sid of cls.studentIds) {
      studentIds.add(sid);
    }
  }
  if (role === 'siswa') {
    studentIds.add(currentUserId);
  }

  const classIds = classes.map((c) => c.id);
  if (classIds.length > 0) {
    const { data: memberRows } = await supabase
      .from('class_members')
      .select('class_id, student_id, status, assigned_hsk_level, joined_at')
      .in('class_id', classIds)
      .eq('status', 'active');

    for (const m of memberRows || []) {
      const map = joinedMap.get(m.student_id) || {};
      map[m.class_id] = m.joined_at ? nowDateTimeStr(new Date(m.joined_at)) : nowDateTimeStr();
      joinedMap.set(m.student_id, map);
    }
  }

  const profileIdsToFetch = Array.from(
    new Set([...Array.from(studentIds), ...Array.from(teacherIds)])
  );
  const students: StudentEntity[] = [];
  let teacherProfilePatch: Partial<TeacherProfile> | null = null;

  if (profileIdsToFetch.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', profileIdsToFetch);

    for (const p of profiles || []) {
      if (p.role === 'guru' && (p.id === currentUserId || teacherIds.has(p.id))) {
        teacherProfilePatch = {
          id: p.id,
          name: p.full_name || '',
          email: p.email || '',
          phone: p.phone || '',
          univBg: p.university || '',
        };
      }
      if (p.role === 'siswa' || studentIds.has(p.id)) {
        students.push({
          id: p.id,
          name: p.full_name || p.email.split('@')[0] || 'Siswa',
          hanzi: p.hanzi_name || '',
          email: p.email || '',
          whatsapp: p.phone || '',
          nim: '',
          univ: p.university || '',
          city: '',
          hskLevel: p.hsk_level || '',
          avatarInitials: buildInitials(p.full_name || '', p.email || ''),
          createdAt: p.created_at ? p.created_at.slice(0, 10) : todayStr(),
          joinedClassAt: joinedMap.get(p.id) || {},
        });
      }
    }
  }

  const attendance: AttendanceRecord[] = [];
  if (classIds.length > 0) {
    const { data: attRows } = await supabase
      .from('attendance')
      .select('*')
      .in('class_id', classIds)
      .order('date', { ascending: false })
      .limit(400);

    for (const a of attRows || []) {
      attendance.push({
        id: a.id,
        classId: a.class_id,
        studentId: a.student_id,
        agendaId: a.agenda_id || undefined,
        date: a.date,
        status: a.status,
        markedAt: a.marked_at,
      });
    }
  }

  return { students, attendance, teacherProfilePatch };
}

export async function upsertClassToSupabase(cls: ClassEntity, ownerId: string): Promise<string | null> {
  if (!supabase) return null;
  const id = toPgUuid(cls.id);
  const joinCode =
    (cls.joinCode || '').trim().toUpperCase() ||
    Math.random().toString(36).slice(2, 8).toUpperCase();

  const { data, error } = await supabase
    .from('classes')
    .upsert(
      {
        id,
        owner_id: ownerId,
        code: cls.code,
        name: cls.name,
        level: cls.level,
        education_level: cls.educationLevel || 'mahasiswa',
        schedule: {
          scheduleText: cls.scheduleText,
          days: cls.recurrence.days,
          start: cls.recurrence.start,
          end: cls.recurrence.end,
          startDate: cls.recurrence.startDate || null,
          until: cls.recurrence.until || null,
          excludedWeekdays: cls.recurrence.excludedWeekdays || [],
          excludedDates: cls.recurrence.excludedDates || [],
          excludedDateReasons: cls.recurrence.excludedDateReasons || {},
          cancelled: Boolean(cls.cancelled),
          cancelReason: cls.cancelReason || null,
          cancelledAt: cls.cancelledAt || null,
        } as Json,
        meeting_link: cls.meetingLink || '',
        status: cls.status,
        capacity: cls.capacity || 30,
        join_code: joinCode,
        join_mode: cls.joinMode || 'auto',
        ai_student_features: cls.aiStudentFeatures ?? true,
        progress: cls.progress as unknown as Json,
      },
      { onConflict: 'id' }
    )
    .select('updated_at')
    .maybeSingle();

  if (error) throw new Error(error.message);

  const validMemberUuids = Array.from(new Set(cls.studentIds || [])).filter((sid) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid)
  );
  if (validMemberUuids.length > 0) {
    await supabase
      .from('class_members')
      .upsert(
        validMemberUuids.map((student_id) => ({
          class_id: id,
          student_id,
          status: 'active' as const,
        })),
        { onConflict: 'class_id,student_id', ignoreDuplicates: true }
      )
      .then(() => undefined, () => undefined);
  }

  return data?.updated_at || null;
}

export async function softDeleteClassInSupabase(classId: string): Promise<void> {
  if (!supabase) return;
  const { count, error } = await supabase
    .from('classes')
    .update({ deleted_at: new Date().toISOString() }, { count: 'exact' })
    .eq('id', toPgUuid(classId));
  if (error) {
    if (/row-level security|permission denied|42501|policy/i.test(error.message)) {
      throw new Error('Tidak punya izin menghapus kelas ini.');
    }
    throw new Error(error.message);
  }
  if ((count ?? 0) === 0) {
    throw new Error('Kelas tidak ditemukan atau Anda bukan pemiliknya.');
  }
}

export async function upsertAttendanceToSupabase(rec: AttendanceRecord): Promise<void> {
  if (!supabase) return;
  await supabase.from('attendance').upsert(
    {
      id: toPgUuid(rec.id),
      class_id: toPgUuid(rec.classId),
      student_id: toPgUuid(rec.studentId),
      agenda_id: rec.agendaId || null,
      date: rec.date,
      status: rec.status,
      marked_at: rec.markedAt || new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
}

export async function updateOwnProfileInSupabase(
  userId: string,
  patch: {
    full_name?: string;
    phone?: string;
    hanzi_name?: string;
    university?: string;
    hsk_level?: string;
  }
): Promise<void> {
  if (!supabase) return;
  await supabase.from('profiles').update(patch).eq('id', userId);
}

export async function deleteAllGuruClassesInSupabase(guruId: string): Promise<void> {
  if (!supabase || !guruId) return;
  const { data: classes, error: cFetchErr } = await supabase
    .from('classes')
    .select('id, deleted_at')
    .eq('owner_id', guruId);
  if (cFetchErr) {
    throw new Error(`Gagal membaca daftar kelas: ${cFetchErr.message}`);
  }

  const activeClassIds = (classes || []).filter((c) => !c.deleted_at).map((c) => c.id);
  if (activeClassIds.length > 0) {
    const { error: attErr } = await supabase
      .from('attendance')
      .delete()
      .in('class_id', activeClassIds);
    if (attErr) {
      throw new Error(`Gagal menghapus presensi kelas: ${attErr.message}`);
    }

    const { error: memErr } = await supabase
      .from('class_members')
      .delete()
      .in('class_id', activeClassIds);
    if (memErr) {
      throw new Error(`Gagal menghapus keanggotaan kelas: ${memErr.message}`);
    }
  }

  const { error: cDelErr } = await supabase.from('classes').delete().eq('owner_id', guruId);
  if (cDelErr) {
    throw new Error(`Gagal menghapus kelas: ${cDelErr.message}`);
  }
}
