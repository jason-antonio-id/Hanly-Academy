-- Hanly Academy Supabase RLS & RPC Security Verification Suite
-- Run against a local Supabase Postgres instance via `supabase test db` or psql inside a rollback transaction.

begin;

-- Deterministic test UUIDs
do $$
declare
  v_guru_a uuid := '11111111-1111-4111-8111-111111111111';
  v_guru_b uuid := '22222222-2222-4222-8222-222222222222';
  v_stu_1  uuid := '33333333-3333-4333-8333-333333333333';
  v_stu_2  uuid := '44444444-4444-4444-8444-444444444444';
  v_cls_a  uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_cls_b  uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_quiz_a uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_qq_1   uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  v_draft_doc uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  v_pub_doc   uuid := 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  v_thread    uuid := '12121212-1212-4121-8121-121212121212';
  v_tutor_doc uuid := '23232323-2323-4232-8232-232323232323';
  v_live_res  jsonb;
  v_live_id   uuid;
  v_live_code text;
  v_attempt_res jsonb;
  v_count     integer;
begin
  -- Seed minimal auth.users (fires handle_new_auth_user trigger creating profiles with role='siswa')
  insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values
    (v_guru_a, 'gurua@example.test', '{"full_name":"Laoshi A"}'::jsonb, 'authenticated', 'authenticated'),
    (v_guru_b, 'gurub@example.test', '{"full_name":"Laoshi B"}'::jsonb, 'authenticated', 'authenticated'),
    (v_stu_1,  'stu1@example.test',  '{"full_name":"Siswa Satu"}'::jsonb, 'authenticated', 'authenticated'),
    (v_stu_2,  'stu2@example.test',  '{"full_name":"Siswa Dua"}'::jsonb, 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  -- Verify trigger defaulted role to siswa
  if exists (select 1 from public.profiles where id in (v_guru_a, v_stu_1) and role <> 'siswa') then
    raise exception 'FAIL: New auth user must start with role=siswa';
  end if;

  -- Promote Guru A and Guru B using service_role claim
  perform set_config('request.jwt.claim.role', 'service_role', true);
  update public.profiles set role = 'guru', onboarding_completed = true where id in (v_guru_a, v_guru_b);

  -- Create Class A (Guru A, auto) and Class B (Guru B, approval)
  insert into public.classes (id, owner_id, code, name, level, join_code, join_mode)
  values
    (v_cls_a, v_guru_a, 'CLS-A', 'Kelas A', 'HSK 2', 'JOINA1', 'auto'),
    (v_cls_b, v_guru_b, 'CLS-B', 'Kelas B', 'HSK 3', 'JOINB2', 'approval');

  -- 1. Self-service role escalation must be blocked for authenticated users
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_stu_1::text, true);
  set local role authenticated;

  begin
    update public.profiles set role = 'guru' where id = v_stu_1;
    raise exception 'FAIL: Student managed to escalate own role to guru';
  exception when others then
    if sqlerrm not like '%Perubahan peran akun%' then
      raise;
    end if;
  end;

  -- 2. join_class RPC (auto mode -> active)
  perform public.join_class('JOINA1');
  select count(*) into v_count from public.class_members where class_id = v_cls_a and student_id = v_stu_1 and status = 'active';
  if v_count <> 1 then
    raise exception 'FAIL: join_class auto mode did not activate membership';
  end if;

  -- Student 1 joins Class B (approval mode -> pending, cannot read Class B yet)
  perform public.join_class('JOINB2');
  select count(*) into v_count from public.classes where id = v_cls_b;
  if v_count <> 0 then
    raise exception 'FAIL: Pending student was able to read Class B';
  end if;

  -- 3. Teacher creates draft/ai_draft & published content + quiz with server-only key
  reset role;
  perform set_config('request.jwt.claim.sub', v_guru_a::text, true);
  set local role authenticated;

  insert into public.shared_docs (id, collection, author_id, data, status, target_mode, class_ids)
  values
    (v_draft_doc, 'material', v_guru_a, '{"title":"Draft AI"}'::jsonb, 'ai_draft', 'classes', array[v_cls_a]),
    (v_pub_doc,   'material', v_guru_a, '{"title":"Materi Terbit"}'::jsonb, 'published', 'classes', array[v_cls_a]);

  insert into public.quizzes (id, author_id, title, hsk_level, target_mode, class_ids, status, show_answers_after)
  values (v_quiz_a, v_guru_a, 'Kuis HSK 2', 'HSK 2', 'classes', array[v_cls_a], 'published', 'never');

  insert into public.quiz_questions (id, quiz_id, author_id, order_index, section, question_kind, prompt_data, review_status)
  values (v_qq_1, v_quiz_a, v_guru_a, 0, 'Membaca', 'multiple_choice', '{"sentenceChinese":"你好"}'::jsonb, 'approved');

  insert into public.quiz_question_keys (question_id, quiz_id, author_id, correct_index, explanation)
  values (v_qq_1, v_quiz_a, v_guru_a, 1, 'Rahasia Kunci');

  -- Start a Kuis Live session as Guru A
  v_live_res := public.live_start(v_quiz_a, v_cls_a, '{"mode":"individu","speedBonus":true}'::jsonb);
  v_live_id := (v_live_res ->> 'sessionId')::uuid;
  v_live_code := v_live_res ->> 'joinCode';

  -- 4. Verify Student 1 visibility: can read published doc, cannot read ai_draft or quiz_question_keys
  reset role;
  perform set_config('request.jwt.claim.sub', v_stu_1::text, true);
  set local role authenticated;

  select count(*) into v_count from public.shared_docs where id = v_draft_doc;
  if v_count <> 0 then
    raise exception 'FAIL: Student read ai_draft doc';
  end if;

  select count(*) into v_count from public.shared_docs where id = v_pub_doc;
  if v_count <> 1 then
    raise exception 'FAIL: Enrolled student could not read published doc';
  end if;

  select count(*) into v_count from public.quiz_question_keys where quiz_id = v_quiz_a;
  if v_count <> 0 then
    raise exception 'FAIL: Student read quiz_question_keys directly';
  end if;

  select count(*) into v_count from public.live_session_question_keys where session_id = v_live_id;
  if v_count <> 0 then
    raise exception 'FAIL: Student read live_session_question_keys directly';
  end if;

  -- Submit quiz attempt via RPC (show_answers_after = 'never' must hide keys in return payload)
  v_attempt_res := public.submit_attempt(v_quiz_a, '{"0":"1"}'::jsonb, '{}'::integer[], 25, false);
  if (v_attempt_res ->> 'score')::integer <> 1 or jsonb_array_length(v_attempt_res -> 'keys') <> 0 then
    raise exception 'FAIL: submit_attempt grading or key hiding mismatch';
  end if;

  -- Student 1 joins Live session
  perform public.live_join(v_live_code, 'Siswa 1 Live');

  -- Student 1 private tutor doc (not shared)
  insert into public.user_docs (id, owner_id, collection, data, shared_with_teacher_id)
  values (v_tutor_doc, v_stu_1, 'tutor_session', '{"title":"Privat"}'::jsonb, null);

  -- 5. Verify Student 2 (not in Class A) isolation: cannot read Class A, Stu 1 attempts, Stu 1 user_docs, or join Class A Live
  reset role;
  perform set_config('request.jwt.claim.sub', v_stu_2::text, true);
  set local role authenticated;

  select count(*) into v_count from public.profiles where id = v_stu_1;
  if v_count <> 0 then
    raise exception 'FAIL: Student 2 read Student 1 profile';
  end if;

  select count(*) into v_count from public.attempts where student_id = v_stu_1;
  if v_count <> 0 then
    raise exception 'FAIL: Student 2 read Student 1 attempt';
  end if;

  select count(*) into v_count from public.user_docs where id = v_tutor_doc;
  if v_count <> 0 then
    raise exception 'FAIL: Student 2 read Student 1 user_docs';
  end if;

  begin
    perform public.live_join(v_live_code, 'Penyusup');
    raise exception 'FAIL: Non-member student joined class live session';
  exception when others then
    if sqlerrm not like '%Hanya anggota aktif%' then
      raise;
    end if;
  end;

  -- 6. Cross-teacher isolation: Guru B cannot read Guru A's class, quiz keys, or Stu 1 private tutor doc
  reset role;
  perform set_config('request.jwt.claim.sub', v_guru_b::text, true);
  set local role authenticated;

  select count(*) into v_count from public.classes where id = v_cls_a;
  if v_count <> 0 then
    raise exception 'FAIL: Guru B read Guru A class';
  end if;

  select count(*) into v_count from public.quiz_question_keys where quiz_id = v_quiz_a;
  if v_count <> 0 then
    raise exception 'FAIL: Guru B read Guru A quiz keys';
  end if;

  -- Guru A cannot read Stu 1 unshared tutor_session
  reset role;
  perform set_config('request.jwt.claim.sub', v_guru_a::text, true);
  set local role authenticated;

  select count(*) into v_count from public.user_docs where id = v_tutor_doc;
  if v_count <> 0 then
    raise exception 'FAIL: Guru A read unshared student tutor session';
  end if;

  -- 7. Live quiz answer & duplicate/paused/reveal guard
  perform public.live_next(v_live_id, 0);
  perform public.live_pause(v_live_id, true);

  reset role;
  perform set_config('request.jwt.claim.sub', v_stu_1::text, true);
  set local role authenticated;

  begin
    perform public.live_submit_answer(v_live_id, 0, 1);
    raise exception 'FAIL: Answer accepted while live session is paused';
  exception when others then
    if sqlerrm not like '%dijeda%' then
      raise;
    end if;
  end;

  reset role;
  perform set_config('request.jwt.claim.sub', v_guru_a::text, true);
  set local role authenticated;
  perform public.live_pause(v_live_id, false);

  reset role;
  perform set_config('request.jwt.claim.sub', v_stu_1::text, true);
  set local role authenticated;
  perform public.live_submit_answer(v_live_id, 0, 1);

  -- Duplicate answer must fail unique constraint
  begin
    perform public.live_submit_answer(v_live_id, 0, 0);
    raise exception 'FAIL: Duplicate answer accepted for live question';
  exception when unique_violation then
    null;
  end;

  -- 8. Anon cannot read waitlist or profiles or insert directly into waitlist
  reset role;
  set local role anon;

  select count(*) into v_count from public.profiles;
  if v_count <> 0 then
    raise exception 'FAIL: Anon read profiles';
  end if;

  select count(*) into v_count from public.waitlist;
  if v_count <> 0 then
    raise exception 'FAIL: Anon read waitlist';
  end if;

  begin
    insert into public.waitlist (name, email, university, hsk_level)
    values ('Anon Test', 'anon@example.test', 'UI', '1-2');
    raise exception 'FAIL: Anon inserted directly into waitlist without service role';
  exception when insufficient_privilege then
    null;
  end;

  reset role;
end $$;

rollback;
