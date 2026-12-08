-- Fix server-side grading in submit_attempt:
-- 1. Proper arrange_words JSON array comparison against target word order
-- 2. Proper diacritic + numeric-tone pinyin comparison (accepts both "nǐ hǎo" and "ni3 hao3", rejects toneless "ni hao")
-- 3. Weighted per-question points sum matching computeQuizScore
-- 4. Include acceptedAnswers in returned keys for student QuizReview

create or replace function public.pinyin_base_chars(p_raw text)
returns text
language sql
immutable
as $$
  select regexp_replace(
    translate(
      replace(lower(coalesce(p_raw, '')), 'u:', 'v'),
      'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü',
      'aaaaeeeeiiiioooouuuuvvvvv'
    ),
    '[^a-z]',
    '',
    'g'
  );
$$;

create or replace function public.pinyin_tone_digits(p_raw text)
returns text
language sql
immutable
as $$
  select regexp_replace(
    translate(
      lower(coalesce(p_raw, '')),
      'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ5',
      '123412341234123412341234 '
    ),
    '[^1-4]',
    '',
    'g'
  );
$$;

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
  v_total_points integer := 0;
  v_earned_points integer := 0;
  v_q_points integer := 10;
  v_ans_json jsonb;
  v_ans text;
  v_ans_joined text;
  v_target_joined text;
  v_ans_base text;
  v_ans_tones text;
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
    select
      qq.id,
      qq.order_index,
      qq.section,
      qq.question_kind,
      qq.prompt_data,
      qk.correct_index,
      qk.accepted_answers,
      qk.explanation
    from public.quiz_questions qq
    join public.quiz_question_keys qk on qk.question_id = qq.id
    where qq.quiz_id = p_quiz_id and qq.review_status = 'approved'
    order by qq.order_index asc
  loop
    v_q_points := greatest(1, coalesce((v_q.prompt_data ->> 'points')::integer, 10));
    v_total_points := v_total_points + v_q_points;
    v_ans_json := p_answers -> (v_idx::text);
    v_ans := p_answers ->> (v_idx::text);
    v_ok := false;

    if v_q.question_kind in ('multiple_choice', 'listening') then
      v_ok := (v_ans is not null and v_ans ~ '^\d+$' and v_ans::integer = v_q.correct_index);

    elsif v_q.question_kind = 'arrange_words' then
      select coalesce(string_agg(trim(elem), ''), '') into v_target_joined
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(v_q.prompt_data -> 'arrangedWords') = 'array'
            and jsonb_array_length(v_q.prompt_data -> 'arrangedWords') > 0
          then v_q.prompt_data -> 'arrangedWords'
          else coalesce(v_q.accepted_answers, '[]'::jsonb)
        end
      ) as elem
      where trim(elem) <> '';

      if v_ans_json is not null and jsonb_typeof(v_ans_json) = 'array' then
        select coalesce(string_agg(trim(elem), ''), '') into v_ans_joined
        from jsonb_array_elements_text(v_ans_json) as elem
        where trim(elem) <> '';
      elsif v_ans is not null then
        v_ans_joined := regexp_replace(v_ans, '\s+', '', 'g');
      else
        v_ans_joined := '';
      end if;

      v_ok := (v_target_joined <> '' and v_ans_joined = v_target_joined);

    elsif v_q.question_kind = 'pinyin_type' and v_ans is not null then
      v_ans_base := public.pinyin_base_chars(v_ans);
      v_ans_tones := public.pinyin_tone_digits(v_ans);
      if v_ans_base <> '' then
        v_ok := exists (
          select 1
          from jsonb_array_elements_text(
            case
              when jsonb_typeof(v_q.accepted_answers) = 'array'
                and jsonb_array_length(v_q.accepted_answers) > 0
              then v_q.accepted_answers
              else jsonb_build_array(coalesce(v_q.prompt_data ->> 'sentencePinyin', ''))
            end
          ) as elem
          where public.pinyin_base_chars(elem) = v_ans_base
            and public.pinyin_tone_digits(elem) = v_ans_tones
        );
      end if;
    end if;

    if v_ok then
      v_earned_points := v_earned_points + v_q_points;
    end if;

    if v_quiz.show_answers_after = 'immediately' then
      v_keys := v_keys || jsonb_build_array(
        jsonb_build_object(
          'index', v_idx,
          'correctIndex', v_q.correct_index,
          'acceptedAnswers', coalesce(v_q.accepted_answers, '[]'::jsonb),
          'explanation', v_q.explanation
        )
      );
    end if;

    v_idx := v_idx + 1;
  end loop;

  v_pct := case when v_total_points > 0 then round((v_earned_points::numeric / v_total_points::numeric) * 100)::integer else 0 end;

  insert into public.attempts (
    quiz_id, student_id, submitted_at, answers, flagged, time_spent_sec, score, percentage, status, offline
  )
  values (
    p_quiz_id, v_uid, now(), coalesce(p_answers, '{}'::jsonb), coalesce(p_flagged, '{}'::integer[]),
    greatest(0, coalesce(p_time_spent_sec, 0)), v_earned_points, v_pct, 'dinilai', coalesce(p_offline, false)
  )
  returning id into v_attempt_id;

  select full_name into v_student_name from public.profiles where id = v_uid;

  insert into public.notifications (recipient_id, sender_id, type, title, body, link, related_type, related_id)
  values (
    v_quiz.author_id,
    v_uid,
    'kuis',
    'Pengumpulan Kuis Baru',
    coalesce(v_student_name, 'Siswa') || ' telah menyelesaikan kuis "' || v_quiz.title || '" (Skor: ' || v_pct || '%).',
    '/guru/penilaian',
    'attempt',
    v_attempt_id
  );

  return jsonb_build_object(
    'attemptId', v_attempt_id,
    'score', v_earned_points,
    'total', v_total_points,
    'percentage', v_pct,
    'status', 'dinilai',
    'keys', v_keys
  );
end;
$$;
