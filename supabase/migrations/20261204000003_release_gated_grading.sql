-- Release-gated grading & student attempt masking (Bagian C)
-- 1. Update submit_attempt so 'after-grading' quizzes insert status='dikirim', released_at=null,
--    withhold scores/keys from the student RPC response, and hide auto-score in teacher notification.
-- 2. Keep 'immediately' and 'never' grading compatible with RLS tests (score returned; keys=[] for 'never').
-- 3. Add get_student_attempts_safe(p_limit) SECURITY DEFINER RPC so students never read unreleased
--    'after-grading' scores/feedback/keys, and receive revealed_keys only when review is unlocked.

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
  v_is_after_grading boolean := false;
  v_attempt_status text := 'dinilai';
  v_released_at timestamptz := now();
  v_mendengar_correct integer := 0;
  v_mendengar_total integer := 0;
  v_membaca_correct integer := 0;
  v_membaca_total integer := 0;
  v_menulis_correct integer := 0;
  v_menulis_total integer := 0;
  v_sec text;
  v_section_stats jsonb;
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

    v_sec := lower(coalesce(v_q.section, 'membaca'));
    if v_sec in ('mendengar', 'menyimak') then
      v_mendengar_total := v_mendengar_total + 1;
      if v_ok then v_mendengar_correct := v_mendengar_correct + 1; end if;
    elsif v_sec = 'menulis' then
      v_menulis_total := v_menulis_total + 1;
      if v_ok then v_menulis_correct := v_menulis_correct + 1; end if;
    else
      v_membaca_total := v_membaca_total + 1;
      if v_ok then v_membaca_correct := v_membaca_correct + 1; end if;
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
  v_section_stats := jsonb_build_object(
    'mendengar', jsonb_build_object('correct', v_mendengar_correct, 'total', v_mendengar_total),
    'membaca', jsonb_build_object('correct', v_membaca_correct, 'total', v_membaca_total),
    'menulis', jsonb_build_object('correct', v_menulis_correct, 'total', v_menulis_total)
  );

  v_is_after_grading := (coalesce(v_quiz.show_answers_after, 'immediately') = 'after-grading');
  if v_is_after_grading then
    v_attempt_status := 'dikirim';
    v_released_at := null;
  else
    v_attempt_status := 'dinilai';
    v_released_at := now();
  end if;

  insert into public.attempts (
    quiz_id, student_id, submitted_at, answers, flagged, time_spent_sec,
    score, percentage, original_score, original_percentage, section_stats,
    released_at, status, offline
  )
  values (
    p_quiz_id, v_uid, now(), coalesce(p_answers, '{}'::jsonb), coalesce(p_flagged, '{}'::integer[]),
    greatest(0, coalesce(p_time_spent_sec, 0)),
    v_earned_points, v_pct, v_earned_points, v_pct, v_section_stats,
    v_released_at, v_attempt_status, coalesce(p_offline, false)
  )
  returning id into v_attempt_id;

  select full_name into v_student_name from public.profiles where id = v_uid;

  insert into public.notifications (recipient_id, sender_id, type, title, body, link, related_type, related_id)
  values (
    v_quiz.author_id,
    v_uid,
    'kuis',
    'Pengumpulan Kuis Baru',
    case
      when v_is_after_grading then
        coalesce(v_student_name, 'Siswa') || ' telah menyelesaikan kuis "' || v_quiz.title || '". Menunggu penilaian dan rilis nilai.'
      else
        coalesce(v_student_name, 'Siswa') || ' telah menyelesaikan kuis "' || v_quiz.title || '" (Skor: ' || v_pct || '%).'
    end,
    '/guru/penilaian',
    'attempt',
    v_attempt_id
  );

  if v_is_after_grading then
    return jsonb_build_object(
      'attemptId', v_attempt_id,
      'score', null,
      'total', null,
      'percentage', null,
      'status', 'dikirim',
      'releasedAt', null,
      'keys', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    'attemptId', v_attempt_id,
    'score', v_earned_points,
    'total', v_total_points,
    'percentage', v_pct,
    'status', 'dinilai',
    'releasedAt', v_released_at,
    'keys', v_keys
  );
end;
$$;

create or replace function public.get_student_attempts_safe(p_limit integer default 200)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 200), 500));
  v_row record;
  v_mode text;
  v_is_released boolean;
  v_can_see_score boolean;
  v_can_see_review boolean;
  v_revealed_keys jsonb;
  v_result jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;

  for v_row in
    select
      a.*,
      q.show_answers_after
    from public.attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.student_id = v_uid
    order by a.updated_at desc
    limit v_limit
  loop
    v_mode := coalesce(v_row.show_answers_after, 'immediately');
    v_is_released := (v_row.status = 'dinilai' and v_row.released_at is not null);
    v_can_see_score := (v_row.status <> 'berjalan') and (v_mode <> 'after-grading' or v_is_released);
    v_can_see_review := (v_row.status <> 'berjalan') and (
      v_mode = 'immediately'
      or (v_mode = 'after-grading' and v_is_released)
    );

    if v_can_see_review then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'index', sub.idx,
            'correctIndex', sub.correct_index,
            'acceptedAnswers', coalesce(sub.accepted_answers, '[]'::jsonb),
            'explanation', sub.explanation
          )
          order by sub.idx
        ),
        '[]'::jsonb
      )
      into v_revealed_keys
      from (
        select
          (row_number() over (order by qq.order_index asc) - 1)::integer as idx,
          qk.correct_index,
          qk.accepted_answers,
          qk.explanation
        from public.quiz_questions qq
        join public.quiz_question_keys qk on qk.question_id = qq.id
        where qq.quiz_id = v_row.quiz_id and qq.review_status = 'approved'
        order by qq.order_index asc
      ) sub;
    else
      v_revealed_keys := '[]'::jsonb;
    end if;

    v_result := v_result || jsonb_build_array(
      jsonb_build_object(
        'id', v_row.id,
        'quiz_id', v_row.quiz_id,
        'student_id', v_row.student_id,
        'started_at', v_row.started_at,
        'deadline_at', v_row.deadline_at,
        'submitted_at', v_row.submitted_at,
        'answers', coalesce(v_row.answers, '{}'::jsonb),
        'flagged', coalesce(v_row.flagged, '{}'::integer[]),
        'time_spent_sec', coalesce(v_row.time_spent_sec, 0),
        'score', case when v_can_see_score then coalesce(v_row.score, 0) else 0 end,
        'percentage', case when v_can_see_score then coalesce(v_row.percentage, 0) else 0 end,
        'original_score', case when v_can_see_score then v_row.original_score else null end,
        'original_percentage', case when v_can_see_score then v_row.original_percentage else null end,
        'question_overrides', case when v_can_see_review then v_row.question_overrides else null end,
        'manual_adjustment', case when v_can_see_score then v_row.manual_adjustment else null end,
        'section_stats', case when v_can_see_review then v_row.section_stats else null end,
        'feedback', case when v_can_see_score then v_row.feedback else null end,
        'released_at', case when v_can_see_score then v_row.released_at else null end,
        'status', v_row.status,
        'offline', coalesce(v_row.offline, false),
        'updated_at', v_row.updated_at,
        'revealed_keys', v_revealed_keys
      )
    );
  end loop;

  return v_result;
end;
$$;

revoke all on function public.get_student_attempts_safe(integer) from public;
grant execute on function public.get_student_attempts_safe(integer) to authenticated;
