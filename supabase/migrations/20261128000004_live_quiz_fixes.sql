-- Fix Kuis Live RPCs: kick RPC, pause/resume server clock, extend time, quick poll RPCs, manual timer guard, and team assignment

drop policy if exists live_participants_host_update on public.live_participants;
create policy live_participants_host_update on public.live_participants
  for update to authenticated
  using (
    exists (
      select 1 from public.live_sessions ls
      where ls.id = live_participants.session_id and ls.host_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.live_sessions ls
      where ls.id = live_participants.session_id and ls.host_id = auth.uid()
    )
  );

create or replace function public.live_kick(
  p_session_id uuid,
  p_student_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.live_sessions where id = p_session_id and host_id = auth.uid()
  ) then
    raise exception 'Hanya pengajar penyelenggara yang dapat mengeluarkan peserta.';
  end if;

  update public.live_participants
  set kicked = true
  where session_id = p_session_id and student_id = p_student_id;

  return jsonb_build_object('kicked', true, 'studentId', p_student_id);
end;
$$;

create or replace function public.live_pause(
  p_session_id uuid,
  p_paused boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.live_sessions%rowtype;
  v_elapsed_ms integer;
  v_total_ms integer;
  v_remaining_ms integer;
begin
  select * into v_session from public.live_sessions where id = p_session_id and host_id = auth.uid();
  if not found then
    raise exception 'Sesi tidak ditemukan atau bukan milik Anda.';
  end if;

  v_total_ms := greatest(0, coalesce(v_session.question_duration_s, 0) * 1000);

  if p_paused then
    if v_total_ms = 0 then
      v_remaining_ms := 0;
    else
      v_elapsed_ms := greatest(
        0,
        round(extract(epoch from (now() - coalesce(v_session.question_started_at, now()))) * 1000)::integer
      );
      v_remaining_ms := greatest(0, v_total_ms - v_elapsed_ms);
    end if;

    update public.live_sessions
    set paused_remaining_ms = v_remaining_ms
    where id = p_session_id;

    return jsonb_build_object('paused', true, 'pausedRemainingMs', v_remaining_ms);
  else
    if v_session.paused_remaining_ms is not null and v_total_ms > 0 then
      v_elapsed_ms := greatest(0, v_total_ms - v_session.paused_remaining_ms);
      update public.live_sessions
      set paused_remaining_ms = null,
          question_started_at = now() - (v_elapsed_ms * interval '1 millisecond')
      where id = p_session_id;
    else
      update public.live_sessions
      set paused_remaining_ms = null
      where id = p_session_id;
    end if;

    return jsonb_build_object('paused', false);
  end if;
end;
$$;

create or replace function public.live_extend(
  p_session_id uuid,
  p_seconds integer default 15
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.live_sessions%rowtype;
  v_add integer := greatest(5, least(120, coalesce(p_seconds, 15)));
begin
  select * into v_session from public.live_sessions where id = p_session_id and host_id = auth.uid();
  if not found then
    raise exception 'Sesi tidak ditemukan atau bukan milik Anda.';
  end if;

  update public.live_sessions
  set question_duration_s = coalesce(question_duration_s, 0) + v_add,
      paused_remaining_ms = case
        when paused_remaining_ms is not null then paused_remaining_ms + (v_add * 1000)
        else null
      end
  where id = p_session_id;

  return jsonb_build_object('questionDurationS', coalesce(v_session.question_duration_s, 0) + v_add);
end;
$$;

create or replace function public.live_set_poll(
  p_session_id uuid,
  p_question_index integer,
  p_prompt text,
  p_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.live_sessions%rowtype;
  v_poll jsonb;
  v_poll_id text;
begin
  select * into v_session from public.live_sessions where id = p_session_id and host_id = auth.uid();
  if not found then
    raise exception 'Hanya pengajar yang dapat mengelola poll Kuis Live.';
  end if;

  if not p_active then
    update public.live_sessions
    set settings = jsonb_set(
      coalesce(settings, '{}'::jsonb),
      '{activePoll}',
      coalesce(settings -> 'activePoll', '{}'::jsonb) || jsonb_build_object('active', false),
      true
    )
    where id = p_session_id;
    return jsonb_build_object('active', false);
  end if;

  v_poll_id := p_session_id::text || '-poll-' || p_question_index::text || '-' || floor(extract(epoch from now()))::text;
  v_poll := jsonb_build_object(
    'id', v_poll_id,
    'questionIndex', p_question_index,
    'prompt', left(coalesce(nullif(trim(p_prompt), ''), 'Seberapa paham materi pada soal ini?'), 160),
    'active', true,
    'createdAtMs', floor(extract(epoch from now()) * 1000)::bigint,
    'votes', '{}'::jsonb
  );

  update public.live_sessions
  set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{activePoll}', v_poll, true)
  where id = p_session_id;

  return v_poll;
end;
$$;

create or replace function public.live_vote_poll(
  p_session_id uuid,
  p_poll_id text,
  p_choice text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.live_sessions%rowtype;
  v_poll jsonb;
  v_vote jsonb;
begin
  if v_uid is null then
    raise exception 'Autentikasi diperlukan untuk memilih poll.';
  end if;
  if p_choice not in ('paham', 'ragu', 'belum_paham') then
    raise exception 'Pilihan poll tidak valid.';
  end if;

  select * into v_session from public.live_sessions where id = p_session_id;
  if not found then
    raise exception 'Sesi tidak ditemukan.';
  end if;

  if not exists (
    select 1 from public.live_participants
    where session_id = p_session_id and student_id = v_uid and kicked = false
  ) then
    raise exception 'Hanya peserta aktif yang dapat mengirim suara poll.';
  end if;

  v_poll := v_session.settings -> 'activePoll';
  if v_poll is null or coalesce((v_poll ->> 'active')::boolean, false) = false or (v_poll ->> 'id') <> p_poll_id then
    raise exception 'Poll sudah ditutup.';
  end if;

  v_vote := jsonb_build_object(
    'participantId', v_uid::text,
    'choice', p_choice,
    'votedAtMs', floor(extract(epoch from now()) * 1000)::bigint
  );

  update public.live_sessions
  set settings = jsonb_set(
    settings,
    array['activePoll', 'votes', v_uid::text],
    v_vote,
    true
  )
  where id = p_session_id;

  return jsonb_build_object('accepted', true, 'choice', p_choice);
end;
$$;

-- Fix live_join team assignment and live_submit_answer paused/manual timer guard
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
  v_team text := '';
  v_team_count integer;
  v_active_count integer;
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

  if coalesce(v_session.settings ->> 'mode', 'individu') = 'tim' then
    if found and coalesce(v_existing.team, '') <> '' then
      v_team := v_existing.team;
    else
      v_team_count := greatest(2, least(6, coalesce((v_session.settings ->> 'teamCount')::integer, 2)));
      select count(*) into v_active_count from public.live_participants where session_id = v_session.id and kicked = false;
      v_team := 'Tim ' || chr(65 + (v_active_count % v_team_count));
    end if;
  end if;

  insert into public.live_participants (session_id, student_id, display_name, team, last_seen)
  values (v_session.id, v_uid, left(v_name, 36), v_team, now())
  on conflict (session_id, student_id) do update
    set display_name = case when nullif(trim(coalesce(p_display_name, '')), '') is not null then left(trim(p_display_name), 36) else public.live_participants.display_name end,
        team = case when public.live_participants.team = '' and v_team <> '' then v_team else public.live_participants.team end,
        last_seen = now();

  return jsonb_build_object(
    'sessionId', v_session.id,
    'serverNow', now(),
    'status', v_session.status,
    'team', v_team
  );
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

  if v_session.paused_remaining_ms is not null then
    raise exception 'Sesi sedang dijeda oleh pengajar.';
  end if;

  if not exists (
    select 1 from public.live_participants
    where session_id = p_session_id and student_id = v_uid and kicked = false
  ) then
    raise exception 'Anda belum terdaftar sebagai peserta aktif pada sesi ini.';
  end if;

  v_elapsed_s := extract(epoch from (now() - coalesce(v_session.question_started_at, now())));
  if v_session.question_duration_s > 0 and v_elapsed_s > (v_session.question_duration_s + 2) then
    raise exception 'Jawaban melewati batas waktu.';
  end if;

  select correct_index into v_key
  from public.live_session_question_keys
  where session_id = p_session_id and question_index = p_question_index;

  v_correct := (p_choice = v_key.correct_index);
  v_speed_bonus := coalesce((v_session.settings ->> 'speedBonus')::boolean, true);

  if v_correct then
    if v_speed_bonus and v_session.question_duration_s > 0 then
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
