-- Hanly Academy Kuis Live Schema & Authoritative RPCs (Supabase Realtime)

create table if not exists public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete set null,
  quiz_id uuid references public.quizzes(id) on delete set null,
  quiz_title text not null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  join_code text not null,
  status text not null default 'lobby' check (status in ('lobby', 'question', 'reveal', 'leaderboard', 'ended')),
  current_index integer not null default 0,
  question_started_at timestamptz,
  question_duration_s integer not null default 30,
  paused_remaining_ms integer,
  settings jsonb not null default '{"mode":"individu","speedBonus":true,"showLeaderboard":true,"allowLateJoin":true}'::jsonb,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_live_sessions_active_code
  on public.live_sessions(upper(join_code))
  where status <> 'ended';

create index if not exists idx_live_sessions_host on public.live_sessions(host_id, created_at desc);
create index if not exists idx_live_sessions_class on public.live_sessions(class_id, status);

drop trigger if exists trg_live_sessions_updated_at on public.live_sessions;
create trigger trg_live_sessions_updated_at
  before update on public.live_sessions
  for each row execute function public.set_updated_at();

create table if not exists public.live_session_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  question_index integer not null,
  prompt_data jsonb not null default '{}'::jsonb,
  unique (session_id, question_index)
);

create table if not exists public.live_session_question_keys (
  question_id uuid primary key references public.live_session_questions(id) on delete cascade,
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  question_index integer not null,
  correct_index integer not null,
  explanation text not null default ''
);

create table if not exists public.live_participants (
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  team text not null default '',
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  kicked boolean not null default false,
  primary key (session_id, student_id)
);

create index if not exists idx_live_participants_session on public.live_participants(session_id, kicked);

create table if not exists public.live_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  question_index integer not null,
  choice integer not null,
  is_correct boolean not null default false,
  points integer not null default 0,
  answered_at timestamptz not null default now(),
  unique (session_id, student_id, question_index)
);

create index if not exists idx_live_answers_session_q on public.live_answers(session_id, question_index);

-- Enable RLS
alter table public.live_sessions enable row level security;
alter table public.live_session_questions enable row level security;
alter table public.live_session_question_keys enable row level security;
alter table public.live_participants enable row level security;
alter table public.live_answers enable row level security;

-- Policies
drop policy if exists live_sessions_select on public.live_sessions;
create policy live_sessions_select on public.live_sessions
  for select to authenticated
  using (
    host_id = auth.uid()
    or (
      status <> 'ended'
      and (class_id is null or public.is_member(class_id))
    )
    or exists (
      select 1 from public.live_participants lp
      where lp.session_id = live_sessions.id and lp.student_id = auth.uid() and lp.kicked = false
    )
  );

drop policy if exists live_sessions_host_write on public.live_sessions;
create policy live_sessions_host_write on public.live_sessions
  for all to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

drop policy if exists live_questions_select on public.live_session_questions;
create policy live_questions_select on public.live_session_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.live_sessions ls
      where ls.id = live_session_questions.session_id
        and (
          ls.host_id = auth.uid()
          or exists (
            select 1 from public.live_participants lp
            where lp.session_id = ls.id and lp.student_id = auth.uid() and lp.kicked = false
          )
        )
    )
  );

drop policy if exists live_question_keys_host_only on public.live_session_question_keys;
create policy live_question_keys_host_only on public.live_session_question_keys
  for all to authenticated
  using (
    exists (
      select 1 from public.live_sessions ls
      where ls.id = live_session_question_keys.session_id and ls.host_id = auth.uid()
    )
  );

drop policy if exists live_participants_select on public.live_participants;
create policy live_participants_select on public.live_participants
  for select to authenticated
  using (
    exists (
      select 1 from public.live_sessions ls
      where ls.id = live_participants.session_id
        and (
          ls.host_id = auth.uid()
          or exists (
            select 1 from public.live_participants me
            where me.session_id = ls.id and me.student_id = auth.uid() and me.kicked = false
          )
        )
    )
  );

drop policy if exists live_participants_own_name on public.live_participants;
create policy live_participants_own_name on public.live_participants
  for update to authenticated
  using (student_id = auth.uid() and kicked = false)
  with check (student_id = auth.uid() and kicked = false);

drop policy if exists live_answers_select on public.live_answers;
create policy live_answers_select on public.live_answers
  for select to authenticated
  using (
    student_id = auth.uid()
    or exists (
      select 1 from public.live_sessions ls
      where ls.id = live_answers.session_id and ls.host_id = auth.uid()
    )
  );

-- Authoritative RPCs
create or replace function public.live_start(
  p_quiz_id uuid,
  p_class_id uuid default null,
  p_settings jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiz public.quizzes%rowtype;
  v_code text;
  v_session_id uuid;
  v_q record;
  v_qid uuid;
  v_idx integer := 0;
begin
  if v_uid is null or not public.is_guru() then
    raise exception 'Hanya pengajar yang dapat memulai sesi Kuis Live.';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id and author_id = v_uid and deleted_at is null;
  if not found then
    raise exception 'Kuis tidak ditemukan atau bukan milik Anda.';
  end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.live_sessions (
    class_id, quiz_id, quiz_title, host_id, join_code, status, current_index, question_duration_s, settings
  )
  values (
    p_class_id, p_quiz_id, v_quiz.title, v_uid, v_code, 'lobby', 0,
    coalesce((p_settings ->> 'questionDurationS')::integer, 30),
    coalesce(p_settings, '{"mode":"individu","speedBonus":true,"showLeaderboard":true,"allowLateJoin":true}'::jsonb)
  )
  returning id into v_session_id;

  for v_q in
    select qq.prompt_data, qk.correct_index, qk.explanation
    from public.quiz_questions qq
    join public.quiz_question_keys qk on qk.question_id = qq.id
    where qq.quiz_id = p_quiz_id and qq.review_status = 'approved'
    order by qq.order_index asc
  loop
    insert into public.live_session_questions (session_id, question_index, prompt_data)
    values (v_session_id, v_idx, v_q.prompt_data)
    returning id into v_qid;

    insert into public.live_session_question_keys (question_id, session_id, question_index, correct_index, explanation)
    values (v_qid, v_session_id, v_idx, v_q.correct_index, coalesce(v_q.explanation, ''));

    v_idx := v_idx + 1;
  end loop;

  return jsonb_build_object('sessionId', v_session_id, 'joinCode', v_code, 'questionCount', v_idx);
end;
$$;

create or replace function public.live_join(
  p_code text,
  p_display_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.live_sessions%rowtype;
  v_name text;
  v_existing public.live_participants%rowtype;
  v_late_join boolean;
begin
  if v_uid is null then
    raise exception 'Silakan masuk ke akun Anda sebelum bergabung ke Kuis Live.';
  end if;

  select * into v_session
  from public.live_sessions
  where upper(join_code) = upper(trim(coalesce(p_code, '')))
    and status <> 'ended'
  limit 1;

  if not found then
    raise exception 'Kode Kuis Live tidak ditemukan atau sesi sudah berakhir.';
  end if;

  if v_session.class_id is not null and not public.is_member(v_session.class_id) then
    raise exception 'Hanya anggota aktif kelas ini yang dapat bergabung.';
  end if;

  select * into v_existing from public.live_participants where session_id = v_session.id and student_id = v_uid;
  if found and v_existing.kicked then
    raise exception 'Anda telah dikeluarkan dari sesi Kuis Live ini.';
  end if;

  v_late_join := coalesce((v_session.settings ->> 'allowLateJoin')::boolean, true);
  if not found and v_session.status <> 'lobby' and not v_late_join then
    raise exception 'Sesi sudah berjalan dan tidak menerima peserta susulan.';
  end if;

  select coalesce(nullif(trim(p_display_name), ''), full_name, 'Peserta') into v_name
  from public.profiles where id = v_uid;

  insert into public.live_participants (session_id, student_id, display_name, last_seen)
  values (v_session.id, v_uid, left(v_name, 36), now())
  on conflict (session_id, student_id) do update
    set display_name = case when nullif(trim(coalesce(p_display_name, '')), '') is not null then left(trim(p_display_name), 36) else public.live_participants.display_name end,
        last_seen = now();

  return jsonb_build_object(
    'sessionId', v_session.id,
    'serverNow', now(),
    'status', v_session.status
  );
end;
$$;

create or replace function public.live_next(p_session_id uuid, p_target_index integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.live_sessions%rowtype;
  v_next_idx integer;
  v_q_count integer;
begin
  select * into v_session from public.live_sessions where id = p_session_id and host_id = auth.uid();
  if not found then
    raise exception 'Sesi tidak ditemukan atau bukan milik Anda.';
  end if;

  select count(*) into v_q_count from public.live_session_questions where session_id = p_session_id;

  if p_target_index is not null then
    v_next_idx := p_target_index;
  elsif v_session.status = 'lobby' then
    v_next_idx := 0;
  else
    v_next_idx := v_session.current_index + 1;
  end if;

  if v_next_idx >= v_q_count then
    update public.live_sessions
    set status = 'ended', ended_at = now(), paused_remaining_ms = null
    where id = p_session_id;
    return jsonb_build_object('status', 'ended');
  end if;

  update public.live_sessions
  set status = 'question',
      current_index = v_next_idx,
      question_started_at = now(),
      paused_remaining_ms = null
  where id = p_session_id;

  return jsonb_build_object('status', 'question', 'currentIndex', v_next_idx, 'questionStartedAt', now());
end;
$$;

create or replace function public.live_reveal(p_session_id uuid, p_show_leaderboard boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.live_sessions%rowtype;
  v_key record;
  v_next_status text;
begin
  select * into v_session from public.live_sessions where id = p_session_id and host_id = auth.uid();
  if not found then
    raise exception 'Sesi tidak ditemukan.';
  end if;

  v_next_status := case when p_show_leaderboard then 'leaderboard' else 'reveal' end;

  update public.live_sessions
  set status = v_next_status, paused_remaining_ms = null
  where id = p_session_id;

  select correct_index, explanation into v_key
  from public.live_session_question_keys
  where session_id = p_session_id and question_index = v_session.current_index;

  return jsonb_build_object(
    'status', v_next_status,
    'correctIndex', v_key.correct_index,
    'explanation', coalesce(v_key.explanation, '')
  );
end;
$$;

create or replace function public.live_end(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.live_sessions
  set status = 'ended', ended_at = now(), paused_remaining_ms = null
  where id = p_session_id and host_id = auth.uid();
  return jsonb_build_object('status', 'ended');
end;
$$;

create or replace function public.live_submit_answer(
  p_session_id uuid,
  p_question_index integer,
  p_choice integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.live_sessions%rowtype;
  v_key record;
  v_elapsed_s numeric;
  v_speed_bonus boolean;
  v_pts integer := 0;
  v_correct boolean := false;
begin
  if v_uid is null then
    raise exception 'Autentikasi diperlukan.';
  end if;

  select * into v_session from public.live_sessions where id = p_session_id;
  if not found then
    raise exception 'Sesi tidak ditemukan.';
  end if;

  if v_session.status <> 'question' or v_session.current_index <> p_question_index then
    raise exception 'Waktu menjawab untuk soal ini sudah ditutup.';
  end if;

  if not exists (
    select 1 from public.live_participants
    where session_id = p_session_id and student_id = v_uid and kicked = false
  ) then
    raise exception 'Anda belum terdaftar sebagai peserta aktif pada sesi ini.';
  end if;

  v_elapsed_s := extract(epoch from (now() - coalesce(v_session.question_started_at, now())));
  if v_elapsed_s > (v_session.question_duration_s + 2) then
    raise exception 'Jawaban melewati batas waktu.';
  end if;

  select correct_index into v_key
  from public.live_session_question_keys
  where session_id = p_session_id and question_index = p_question_index;

  v_correct := (p_choice = v_key.correct_index);
  v_speed_bonus := coalesce((v_session.settings ->> 'speedBonus')::boolean, true);

  if v_correct then
    if v_speed_bonus then
      v_pts := 500 + greatest(0, least(500, round(500 * (1 - greatest(0, v_elapsed_s) / greatest(1, v_session.question_duration_s)))::integer));
    else
      v_pts := 1000;
    end if;
  end if;

  insert into public.live_answers (session_id, student_id, question_index, choice, is_correct, points)
  values (p_session_id, v_uid, p_question_index, p_choice, v_correct, v_pts);

  return jsonb_build_object('accepted', true, 'questionIndex', p_question_index);
end;
$$;

create or replace function public.live_leaderboard(p_session_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.live_sessions%rowtype;
  v_rows jsonb;
  v_counts jsonb;
  v_reveal_key jsonb := null;
  v_my_answer jsonb := null;
begin
  select * into v_session from public.live_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('rows', '[]'::jsonb);
  end if;

  if v_session.host_id <> v_uid and not exists (
    select 1 from public.live_participants where session_id = p_session_id and student_id = v_uid and kicked = false
  ) then
    raise exception 'Akses ditolak.';
  end if;

  select coalesce(jsonb_agg(row_to_json(r) order by r.total_points desc, r.correct_count desc), '[]'::jsonb)
  into v_rows
  from (
    select
      lp.student_id as "studentId",
      lp.display_name as "displayName",
      lp.team as "team",
      coalesce(sum(la.points), 0)::integer as "totalPoints",
      coalesce(sum(case when la.is_correct then 1 else 0 end), 0)::integer as "correctCount",
      count(la.id)::integer as "answeredCount"
    from public.live_participants lp
    left join public.live_answers la on la.session_id = lp.session_id and la.student_id = lp.student_id
    where lp.session_id = p_session_id and lp.kicked = false
    group by lp.student_id, lp.display_name, lp.team
  ) r;

  select jsonb_build_object(
    'answeredCount', count(*),
    'distribution', case when v_session.status in ('reveal', 'leaderboard', 'ended') or v_session.host_id = v_uid then
      jsonb_build_object(
        '0', count(*) filter (where choice = 0),
        '1', count(*) filter (where choice = 1),
        '2', count(*) filter (where choice = 2),
        '3', count(*) filter (where choice = 3)
      )
    else null end
  ) into v_counts
  from public.live_answers
  where session_id = p_session_id and question_index = v_session.current_index;

  if v_session.status in ('reveal', 'leaderboard', 'ended') or v_session.host_id = v_uid then
    select jsonb_build_object('correctIndex', k.correct_index, 'explanation', k.explanation)
    into v_reveal_key
    from public.live_session_question_keys k
    where k.session_id = p_session_id and k.question_index = v_session.current_index;

    select jsonb_build_object('choice', a.choice, 'isCorrect', a.is_correct, 'points', a.points)
    into v_my_answer
    from public.live_answers a
    where a.session_id = p_session_id and a.student_id = v_uid and a.question_index = v_session.current_index;
  end if;

  return jsonb_build_object(
    'rows', v_rows,
    'counts', coalesce(v_counts, '{}'::jsonb),
    'revealKey', v_reveal_key,
    'myAnswer', v_my_answer,
    'serverNow', now()
  );
end;
$$;

-- Enable Supabase Realtime publications safely
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.live_sessions;
    alter publication supabase_realtime add table public.live_participants;
    alter publication supabase_realtime add table public.chat_messages;
    alter publication supabase_realtime add table public.notifications;
    alter publication supabase_realtime add table public.shared_docs;
  end if;
exception when duplicate_object then null;
end $$;
