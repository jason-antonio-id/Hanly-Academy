-- Hanly Academy RLS Helpers, Policies & Server-Side RPCs

-- 1. Helper SQL Functions
create or replace function public.is_guru()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'guru'
  );
$$;

create or replace function public.my_class_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select cm.class_id
  from public.class_members cm
  join public.classes c on c.id = cm.class_id
  where cm.student_id = auth.uid()
    and cm.status = 'active'
    and c.deleted_at is null
    and c.status = 'aktif';
$$;

create or replace function public.is_member(p_class_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.class_members cm
    where cm.class_id = p_class_id
      and cm.student_id = auth.uid()
      and cm.status = 'active'
  );
$$;

create or replace function public.teaches(p_class_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.classes c
    where c.id = p_class_id
      and c.owner_id = auth.uid()
      and c.deleted_at is null
  );
$$;

create or replace function public.can_read_doc(
  p_author_id uuid,
  p_status text,
  p_target_mode text,
  p_class_ids uuid[],
  p_student_ids uuid[]
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    case
      when auth.uid() is null then false
      when auth.uid() = p_author_id then true
      when p_status not in ('approved', 'published') then false
      when p_target_mode = 'all' then exists (
        select 1
        from public.class_members cm
        join public.classes c on c.id = cm.class_id
        where cm.student_id = auth.uid()
          and cm.status = 'active'
          and c.owner_id = p_author_id
          and c.deleted_at is null
          and c.status = 'aktif'
      )
      when p_target_mode = 'classes' then exists (
        select 1
        from public.class_members cm
        where cm.student_id = auth.uid()
          and cm.status = 'active'
          and cm.class_id = any(coalesce(p_class_ids, '{}'::uuid[]))
      )
      when p_target_mode = 'students' then auth.uid() = any(coalesce(p_student_ids, '{}'::uuid[]))
      else false
    end;
$$;

-- 2. Enable RLS on all core tables
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.shared_docs enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_question_keys enable row level security;
alter table public.attempts enable row level security;
alter table public.attendance enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
alter table public.notifications enable row level security;
alter table public.user_docs enable row level security;
alter table public.files enable row level security;
alter table public.consents enable row level security;
alter table public.ai_runs enable row level security;
alter table public.ai_reports enable row level security;
alter table public.ai_usage enable row level security;
alter table public.rate_limits enable row level security;
alter table public.certificates enable row level security;
alter table public.waitlist enable row level security;

-- 3. RLS Policies
-- PROFILES
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or (
      public.is_guru()
      and exists (
        select 1
        from public.class_members cm
        join public.classes c on c.id = cm.class_id
        where cm.student_id = profiles.id
          and c.owner_id = auth.uid()
          and cm.status in ('active', 'pending')
      )
    )
    or exists (
      select 1
      from public.classes c
      join public.class_members cm on cm.class_id = c.id
      where c.owner_id = profiles.id
        and cm.student_id = auth.uid()
        and cm.status = 'active'
    )
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- CLASSES
drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes
  for select to authenticated
  using (
    deleted_at is null
    and (
      owner_id = auth.uid()
      or public.is_member(id)
    )
  );

drop policy if exists classes_insert_guru on public.classes;
create policy classes_insert_guru on public.classes
  for insert to authenticated
  with check (public.is_guru() and owner_id = auth.uid());

drop policy if exists classes_update_guru on public.classes;
create policy classes_update_guru on public.classes
  for update to authenticated
  using (public.is_guru() and owner_id = auth.uid())
  with check (public.is_guru() and owner_id = auth.uid());

drop policy if exists classes_delete_guru on public.classes;
create policy classes_delete_guru on public.classes
  for delete to authenticated
  using (public.is_guru() and owner_id = auth.uid());

-- CLASS MEMBERS
drop policy if exists class_members_select on public.class_members;
create policy class_members_select on public.class_members
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.teaches(class_id)
  );

drop policy if exists class_members_guru_write on public.class_members;
create policy class_members_guru_write on public.class_members
  for all to authenticated
  using (public.teaches(class_id))
  with check (public.teaches(class_id));

-- SHARED DOCS
drop policy if exists shared_docs_select on public.shared_docs;
create policy shared_docs_select on public.shared_docs
  for select to authenticated
  using (
    deleted_at is null
    and public.can_read_doc(author_id, status, target_mode, class_ids, student_ids)
  );

drop policy if exists shared_docs_guru_insert on public.shared_docs;
create policy shared_docs_guru_insert on public.shared_docs
  for insert to authenticated
  with check (public.is_guru() and author_id = auth.uid());

drop policy if exists shared_docs_guru_update on public.shared_docs;
create policy shared_docs_guru_update on public.shared_docs
  for update to authenticated
  using (public.is_guru() and author_id = auth.uid())
  with check (public.is_guru() and author_id = auth.uid());

drop policy if exists shared_docs_guru_delete on public.shared_docs;
create policy shared_docs_guru_delete on public.shared_docs
  for delete to authenticated
  using (public.is_guru() and author_id = auth.uid());

-- QUIZZES
drop policy if exists quizzes_select on public.quizzes;
create policy quizzes_select on public.quizzes
  for select to authenticated
  using (
    deleted_at is null
    and public.can_read_doc(author_id, status, target_mode, class_ids, student_ids)
  );

drop policy if exists quizzes_guru_write on public.quizzes;
create policy quizzes_guru_write on public.quizzes
  for all to authenticated
  using (public.is_guru() and author_id = auth.uid())
  with check (public.is_guru() and author_id = auth.uid());

-- QUIZ QUESTIONS (NO ANSWER KEYS HERE)
drop policy if exists quiz_questions_select on public.quiz_questions;
create policy quiz_questions_select on public.quiz_questions
  for select to authenticated
  using (
    author_id = auth.uid()
    or (
      review_status = 'approved'
      and exists (
        select 1 from public.quizzes q
        where q.id = quiz_questions.quiz_id
          and q.deleted_at is null
          and public.can_read_doc(q.author_id, q.status, q.target_mode, q.class_ids, q.student_ids)
      )
    )
  );

drop policy if exists quiz_questions_guru_write on public.quiz_questions;
create policy quiz_questions_guru_write on public.quiz_questions
  for all to authenticated
  using (public.is_guru() and author_id = auth.uid())
  with check (public.is_guru() and author_id = auth.uid());

-- QUIZ QUESTION KEYS (GURU AUTHOR ONLY)
drop policy if exists quiz_question_keys_guru on public.quiz_question_keys;
create policy quiz_question_keys_guru on public.quiz_question_keys
  for all to authenticated
  using (public.is_guru() and author_id = auth.uid())
  with check (public.is_guru() and author_id = auth.uid());

-- ATTEMPTS
drop policy if exists attempts_select on public.attempts;
create policy attempts_select on public.attempts
  for select to authenticated
  using (
    student_id = auth.uid()
    or (
      public.is_guru()
      and exists (
        select 1 from public.quizzes q
        where q.id = attempts.quiz_id and q.author_id = auth.uid()
      )
    )
  );

drop policy if exists attempts_insert_student on public.attempts;
create policy attempts_insert_student on public.attempts
  for insert to authenticated
  with check (student_id = auth.uid());

drop policy if exists attempts_update on public.attempts;
create policy attempts_update on public.attempts
  for update to authenticated
  using (
    (student_id = auth.uid() and status = 'berjalan')
    or (
      public.is_guru()
      and exists (
        select 1 from public.quizzes q
        where q.id = attempts.quiz_id and q.author_id = auth.uid()
      )
    )
  );

-- ATTENDANCE
drop policy if exists attendance_select on public.attendance;
create policy attendance_select on public.attendance
  for select to authenticated
  using (student_id = auth.uid() or public.teaches(class_id));

drop policy if exists attendance_guru_write on public.attendance;
create policy attendance_guru_write on public.attendance
  for all to authenticated
  using (public.teaches(class_id))
  with check (public.teaches(class_id));

-- CHAT THREADS & MESSAGES (Participants only)
drop policy if exists chat_threads_participants on public.chat_threads;
create policy chat_threads_participants on public.chat_threads
  for all to authenticated
  using (student_id = auth.uid() or teacher_id = auth.uid())
  with check (
    (student_id = auth.uid() or teacher_id = auth.uid())
    and exists (
      select 1 from public.classes c
      join public.class_members cm on cm.class_id = c.id
      where c.owner_id = chat_threads.teacher_id
        and cm.student_id = chat_threads.student_id
        and cm.status = 'active'
    )
  );

drop policy if exists chat_messages_participants on public.chat_messages;
create policy chat_messages_participants on public.chat_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.chat_threads t
      where t.id = chat_messages.thread_id
        and (t.student_id = auth.uid() or t.teacher_id = auth.uid())
    )
  );

drop policy if exists chat_messages_insert on public.chat_messages;
create policy chat_messages_insert on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.chat_threads t
      where t.id = chat_messages.thread_id
        and (t.student_id = auth.uid() or t.teacher_id = auth.uid())
    )
  );

drop policy if exists chat_messages_update on public.chat_messages;
create policy chat_messages_update on public.chat_messages
  for update to authenticated
  using (
    exists (
      select 1 from public.chat_threads t
      where t.id = chat_messages.thread_id
        and (t.student_id = auth.uid() or t.teacher_id = auth.uid())
    )
  );

-- NOTIFICATIONS
drop policy if exists notifications_recipient on public.notifications;
create policy notifications_recipient on public.notifications
  for select to authenticated
  using (recipient_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

-- USER DOCS (owner only, or student explicitly shared tutor_session/summary with teacher)
drop policy if exists user_docs_owner on public.user_docs;
create policy user_docs_owner on public.user_docs
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists user_docs_teacher_shared on public.user_docs;
create policy user_docs_teacher_shared on public.user_docs
  for select to authenticated
  using (
    public.is_guru()
    and shared_with_teacher_id = auth.uid()
    and deleted_at is null
  );

-- FILES
drop policy if exists files_select on public.files;
create policy files_select on public.files
  for select to authenticated
  using (
    owner_id = auth.uid()
    or (class_id is not null and (public.is_member(class_id) or public.teaches(class_id)))
  );

drop policy if exists files_insert_own on public.files;
create policy files_insert_own on public.files
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists files_delete_own on public.files;
create policy files_delete_own on public.files
  for delete to authenticated
  using (owner_id = auth.uid());

-- CONSENTS, AI RUNS, AI REPORTS, AI USAGE
drop policy if exists consents_select on public.consents;
create policy consents_select on public.consents
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.teaches(class_id)
    or (scope = 'class_teacher' and public.is_member(class_id))
  );

drop policy if exists consents_write on public.consents;
create policy consents_write on public.consents
  for all to authenticated
  using (
    (scope = 'class_teacher' and public.teaches(class_id))
    or (scope in ('student_notice', 'tutor_share') and student_id = auth.uid() and public.is_member(class_id))
  )
  with check (
    (scope = 'class_teacher' and public.teaches(class_id))
    or (scope in ('student_notice', 'tutor_share') and student_id = auth.uid() and public.is_member(class_id))
  );

drop policy if exists ai_runs_select on public.ai_runs;
create policy ai_runs_select on public.ai_runs
  for select to authenticated
  using (
    user_id = auth.uid()
    or (class_id is not null and public.teaches(class_id))
  );

drop policy if exists ai_reports_select on public.ai_reports;
create policy ai_reports_select on public.ai_reports
  for select to authenticated
  using (
    reporter_id = auth.uid()
    or (class_id is not null and public.teaches(class_id))
  );

drop policy if exists ai_reports_insert on public.ai_reports;
create policy ai_reports_insert on public.ai_reports
  for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists ai_reports_resolve_guru on public.ai_reports;
create policy ai_reports_resolve_guru on public.ai_reports
  for update to authenticated
  using (class_id is not null and public.teaches(class_id));

drop policy if exists ai_usage_own on public.ai_usage;
create policy ai_usage_own on public.ai_usage
  for select to authenticated
  using (user_id = auth.uid());

-- RATE LIMITS (service role only)
drop policy if exists rate_limits_none on public.rate_limits;
create policy rate_limits_none on public.rate_limits
  for all to authenticated, anon
  using (false)
  with check (false);

-- CERTIFICATES
drop policy if exists certificates_select on public.certificates;
create policy certificates_select on public.certificates
  for select to authenticated
  using (student_id = auth.uid() or teacher_id = auth.uid() or public.teaches(class_id));

drop policy if exists certificates_guru_insert on public.certificates;
create policy certificates_guru_insert on public.certificates
  for insert to authenticated
  with check (public.is_guru() and teacher_id = auth.uid() and public.teaches(class_id));

-- WAITLIST (guru reads & deletes only; inserts happen exclusively via /api/waitlist service role)
drop policy if exists waitlist_guru_select on public.waitlist;
create policy waitlist_guru_select on public.waitlist
  for select to authenticated
  using (public.is_guru());

drop policy if exists waitlist_guru_delete on public.waitlist;
create policy waitlist_guru_delete on public.waitlist
  for delete to authenticated
  using (public.is_guru());

-- 4. Security-Definer RPCs

-- Class Join by Code
create or replace function public.join_class(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cls public.classes%rowtype;
  v_existing public.class_members%rowtype;
  v_active_count integer;
  v_status text;
  v_student_name text;
begin
  if v_uid is null then
    raise exception 'Silakan masuk terlebih dahulu untuk bergabung ke kelas.';
  end if;

  select * into v_cls
  from public.classes
  where upper(join_code) = upper(trim(coalesce(p_code, '')))
    and deleted_at is null
    and status = 'aktif'
  limit 1;

  if not found then
    raise exception 'Kode kelas tidak ditemukan atau kelas sudah diarsipkan.';
  end if;

  select * into v_existing
  from public.class_members
  where class_id = v_cls.id and student_id = v_uid;

  if found and v_existing.status = 'active' then
    return jsonb_build_object('status', 'active', 'classId', v_cls.id, 'className', v_cls.name, 'alreadyMember', true);
  end if;

  select count(*) into v_active_count
  from public.class_members
  where class_id = v_cls.id and status = 'active';

  if v_active_count >= v_cls.capacity then
    raise exception 'Kapasitas kelas sudah penuh.';
  end if;

  v_status := case when v_cls.join_mode = 'approval' then 'pending' else 'active' end;

  insert into public.class_members (class_id, student_id, status)
  values (v_cls.id, v_uid, v_status)
  on conflict (class_id, student_id) do update
    set status = excluded.status,
        joined_at = now();

  select full_name into v_student_name from public.profiles where id = v_uid;

  insert into public.notifications (recipient_id, sender_id, type, title, body, link, related_type, related_id)
  values (
    v_cls.owner_id,
    v_uid,
    'kelas',
    case when v_status = 'pending' then 'Permintaan Bergabung Kelas' else 'Siswa Baru Bergabung' end,
    coalesce(v_student_name, 'Siswa') || case when v_status = 'pending' then ' meminta persetujuan bergabung ke ' else ' bergabung ke ' end || v_cls.name || '.',
    '/guru/kelas',
    'class',
    v_cls.id::text
  );

  return jsonb_build_object('status', v_status, 'classId', v_cls.id, 'className', v_cls.name);
end;
$$;

-- Teacher Approval for Join Request
create or replace function public.approve_class_member(
  p_class_id uuid,
  p_student_id uuid,
  p_approve boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cls public.classes%rowtype;
begin
  if not public.teaches(p_class_id) then
    raise exception 'Anda tidak memiliki izin mengelola kelas ini.';
  end if;

  select * into v_cls from public.classes where id = p_class_id;

  update public.class_members
  set status = case when p_approve then 'active' else 'removed' end,
      joined_at = case when p_approve then now() else joined_at end
  where class_id = p_class_id and student_id = p_student_id;

  insert into public.notifications (recipient_id, sender_id, type, title, body, link, related_type, related_id)
  values (
    p_student_id,
    auth.uid(),
    'kelas',
    case when p_approve then 'Permintaan Kelas Disetujui' else 'Permintaan Kelas Ditolak' end,
    case when p_approve then 'Anda resmi diterima di kelas ' || v_cls.name || '.' else 'Permintaan bergabung ke kelas ' || v_cls.name || ' tidak disetujui.' end,
    '/siswa/kelas',
    'class',
    v_cls.id::text
  );

  return jsonb_build_object('ok', true, 'status', case when p_approve then 'active' else 'removed' end);
end;
$$;

-- Teacher Add Student by Exact Email (No browsing all users)
create or replace function public.add_student_by_email(
  p_class_id uuid,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cls public.classes%rowtype;
  v_student public.profiles%rowtype;
begin
  if not public.teaches(p_class_id) then
    raise exception 'Anda tidak memiliki izin mengelola kelas ini.';
  end if;

  select * into v_cls from public.classes where id = p_class_id;

  select * into v_student
  from public.profiles
  where lower(email) = lower(trim(coalesce(p_email, '')))
    and role = 'siswa'
  limit 1;

  if not found then
    raise exception 'Akun siswa dengan email tersebut tidak ditemukan.';
  end if;

  insert into public.class_members (class_id, student_id, status)
  values (p_class_id, v_student.id, 'active')
  on conflict (class_id, student_id) do update
    set status = 'active',
        joined_at = now();

  insert into public.notifications (recipient_id, sender_id, type, title, body, link, related_type, related_id)
  values (
    v_student.id,
    auth.uid(),
    'kelas',
    'Ditambahkan ke Kelas',
    'Pengajar menambahkan Anda ke kelas ' || v_cls.name || '.',
    '/siswa/kelas',
    'class',
    v_cls.id::text
  );

  return jsonb_build_object('ok', true, 'studentId', v_student.id, 'studentName', v_student.full_name);
end;
$$;

-- Server-Side Quiz Grading RPC
create or replace function public.submit_attempt(
  p_quiz_id uuid,
  p_answers jsonb,
  p_flagged integer[] default '{}'::integer[],
  p_time_spent_sec integer default 0,
  p_offline boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiz public.quizzes%rowtype;
  v_q record;
  v_idx integer := 0;
  v_total integer := 0;
  v_correct integer := 0;
  v_ans text;
  v_ok boolean;
  v_pct integer := 0;
  v_attempt_id uuid;
  v_keys jsonb := '[]'::jsonb;
  v_student_name text;
begin
  if v_uid is null then
    raise exception 'Autentikasi diperlukan.';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id and deleted_at is null;
  if not found then
    raise exception 'Kuis tidak ditemukan.';
  end if;

  if not public.can_read_doc(v_quiz.author_id, v_quiz.status, v_quiz.target_mode, v_quiz.class_ids, v_quiz.student_ids) then
    raise exception 'Anda tidak memiliki akses ke kuis ini.';
  end if;

  for v_q in
    select qq.id, qq.order_index, qq.section, qq.question_kind, qk.correct_index, qk.accepted_answers, qk.explanation
    from public.quiz_questions qq
    join public.quiz_question_keys qk on qk.question_id = qq.id
    where qq.quiz_id = p_quiz_id and qq.review_status = 'approved'
    order by qq.order_index asc
  loop
    v_total := v_total + 1;
    v_ans := p_answers ->> (v_idx::text);
    v_ok := false;

    if v_q.question_kind in ('multiple_choice', 'listening') then
      v_ok := (v_ans is not null and v_ans ~ '^\d+$' and v_ans::integer = v_q.correct_index);
    elsif v_ans is not null then
      v_ok := exists (
        select 1 from jsonb_array_elements_text(coalesce(v_q.accepted_answers, '[]'::jsonb)) as elem
        where lower(trim(elem)) = lower(trim(v_ans))
      );
    end if;

    if v_ok then
      v_correct := v_correct + 1;
    end if;

    if v_quiz.show_answers_after = 'immediately' then
      v_keys := v_keys || jsonb_build_array(
        jsonb_build_object(
          'index', v_idx,
          'correctIndex', v_q.correct_index,
          'explanation', v_q.explanation
        )
      );
    end if;

    v_idx := v_idx + 1;
  end loop;

  v_pct := case when v_total > 0 then round((v_correct::numeric / v_total::numeric) * 100)::integer else 0 end;

  insert into public.attempts (
    quiz_id, student_id, submitted_at, answers, flagged, time_spent_sec, score, percentage, status, offline
  )
  values (
    p_quiz_id, v_uid, now(), coalesce(p_answers, '{}'::jsonb), coalesce(p_flagged, '{}'::integer[]),
    greatest(0, coalesce(p_time_spent_sec, 0)), v_correct, v_pct, 'dinilai', coalesce(p_offline, false)
  )
  returning id into v_attempt_id;

  select full_name into v_student_name from public.profiles where id = v_uid;

  insert into public.notifications (recipient_id, sender_id, type, title, body, link, related_type, related_id)
  values (
    v_quiz.author_id,
    v_uid,
    'kuis',
    'Pengumpulan Kuis Baru',
    coalesce(v_student_name, 'Siswa') || ' menyelesaikan kuis "' || v_quiz.title || '" (Skor: ' || v_pct || '%).',
    '/guru/penilaian',
    'attempt',
    v_attempt_id::text
  );

  return jsonb_build_object(
    'attemptId', v_attempt_id,
    'score', v_correct,
    'total', v_total,
    'percentage', v_pct,
    'status', 'dinilai',
    'keys', v_keys
  );
end;
$$;

-- Distributed Postgres Rate Limiter RPC (service-role / serverless)
create or replace function public.consume_rate_limit(
  p_key text,
  p_window_seconds integer,
  p_max_hits integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bucket timestamptz;
  v_expires timestamptz;
  v_hits integer;
begin
  v_bucket := to_timestamp(floor(extract(epoch from now()) / greatest(1, p_window_seconds)) * greatest(1, p_window_seconds));
  v_expires := v_bucket + make_interval(secs => greatest(1, p_window_seconds));

  insert into public.rate_limits (rate_key, window_start, hits, expires_at)
  values (p_key, v_bucket, 1, v_expires)
  on conflict (rate_key, window_start) do update
    set hits = public.rate_limits.hits + 1
  returning hits into v_hits;

  return jsonb_build_object(
    'allowed', v_hits <= p_max_hits,
    'hits', v_hits,
    'remaining', greatest(0, p_max_hits - v_hits),
    'resetAt', v_expires
  );
end;
$$;

-- Certificate verification RPC (anon-safe, exact serial only)
create or replace function public.verify_certificate(p_serial text)
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select to_jsonb(c)
  from (
    select serial, student_name, class_name, average_score, grade, issued_by, issued_at
    from public.certificates
    where upper(serial) = upper(trim(coalesce(p_serial, '')))
    limit 1
  ) c;
$$;

-- Notification Fan-out RPC for teachers publishing content
create or replace function public.fanout_notification(
  p_type text,
  p_title text,
  p_body text,
  p_body_html text default '',
  p_target_mode text default 'all',
  p_class_ids uuid[] default '{}'::uuid[],
  p_student_ids uuid[] default '{}'::uuid[],
  p_meta jsonb default '[]'::jsonb,
  p_attachments jsonb default '[]'::jsonb,
  p_link text default '',
  p_related_type text default null,
  p_related_id text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
begin
  if v_uid is null or not public.is_guru() then
    raise exception 'Hanya pengajar terverifikasi yang dapat mengirim notifikasi kelas.';
  end if;

  with recipients as (
    select distinct p.id as recipient_id
    from public.profiles p
    where (
      p_target_mode = 'all' and exists (
        select 1 from public.class_members cm
        join public.classes c on c.id = cm.class_id
        where cm.student_id = p.id and cm.status = 'active' and c.owner_id = v_uid and c.status = 'aktif'
      )
    ) or (
      p_target_mode = 'classes' and exists (
        select 1 from public.class_members cm
        join public.classes c on c.id = cm.class_id
        where cm.student_id = p.id and cm.status = 'active' and c.owner_id = v_uid and c.id = any(coalesce(p_class_ids, '{}'::uuid[]))
      )
    ) or (
      p_target_mode = 'students' and p.id = any(coalesce(p_student_ids, '{}'::uuid[])) and exists (
        select 1 from public.class_members cm
        join public.classes c on c.id = cm.class_id
        where cm.student_id = p.id and cm.status = 'active' and c.owner_id = v_uid
      )
    )
  ),
  inserted as (
    insert into public.notifications (
      recipient_id, sender_id, type, title, body, body_html, meta, attachments, link, related_type, related_id
    )
    select
      r.recipient_id, v_uid, p_type, p_title, p_body, coalesce(p_body_html, ''), coalesce(p_meta, '[]'::jsonb),
      coalesce(p_attachments, '[]'::jsonb), coalesce(p_link, ''), p_related_type, p_related_id
    from recipients r
    returning 1
  )
  select count(*) into v_count from inserted;

  return v_count;
end;
$$;
