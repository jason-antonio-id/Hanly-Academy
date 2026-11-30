-- Hanly Academy Initial Schema (PostgreSQL + RLS)
-- Production schema without sample records. Every table has RLS enabled.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'siswa' check (role in ('siswa', 'guru')),
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  hanzi_name text not null default '',
  university text not null default '',
  hsk_level text not null default '',
  avatar_url text not null default '',
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_email_lower on public.profiles(lower(email));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Prevent client-side privilege escalation on profiles.role
create or replace function public.guard_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
      raise exception 'Perubahan peran akun hanya diizinkan melalui server resmi.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_role on public.profiles;
create trigger trg_guard_profile_role
  before update on public.profiles
  for each row execute function public.guard_profile_role_change();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_avatar text;
  v_phone text;
  v_univ text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'pengguna'), '@', 1)
  );
  v_avatar := coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', '');
  v_phone := coalesce(new.raw_user_meta_data ->> 'whatsapp', new.raw_user_meta_data ->> 'phone', '');
  v_univ := coalesce(new.raw_user_meta_data ->> 'university', '');

  insert into public.profiles (
    id, role, full_name, email, phone, university, avatar_url, onboarding_completed
  )
  values (
    new.id,
    'siswa',
    v_name,
    lower(coalesce(new.email, '')),
    v_phone,
    v_univ,
    v_avatar,
    case when coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email' then true else false end
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        avatar_url = case when public.profiles.avatar_url = '' then excluded.avatar_url else public.profiles.avatar_url end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 2. Classes & Members
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  name text not null,
  level text not null default '',
  education_level text not null default 'mahasiswa',
  schedule jsonb not null default '{}'::jsonb,
  meeting_link text not null default '',
  status text not null default 'aktif' check (status in ('aktif', 'arsip')),
  capacity integer not null default 30,
  join_code text not null unique,
  join_mode text not null default 'auto' check (join_mode in ('auto', 'approval')),
  ai_student_features boolean not null default false,
  progress jsonb not null default '{"done":0,"total":12}'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_classes_owner on public.classes(owner_id);
create index if not exists idx_classes_join_code on public.classes(upper(join_code));
create index if not exists idx_classes_updated on public.classes(updated_at desc);

drop trigger if exists trg_classes_updated_at on public.classes;
create trigger trg_classes_updated_at
  before update on public.classes
  for each row execute function public.set_updated_at();

create table if not exists public.class_members (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('pending', 'active', 'removed')),
  assigned_hsk_level text not null default '',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create index if not exists idx_class_members_student on public.class_members(student_id, status);
create index if not exists idx_class_members_class on public.class_members(class_id, status);

drop trigger if exists trg_class_members_updated_at on public.class_members;
create trigger trg_class_members_updated_at
  before update on public.class_members
  for each row execute function public.set_updated_at();

-- 3. Shared Docs (materials, quiz_meta, agenda, announcement, lesson_plan, attachment_list)
create table if not exists public.shared_docs (
  id uuid primary key default gen_random_uuid(),
  collection text not null check (collection in ('material', 'quiz_meta', 'agenda', 'announcement', 'lesson_plan', 'attachment_list')),
  author_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'ai_draft', 'in_review', 'approved', 'published', 'archived')),
  target_mode text not null default 'all' check (target_mode in ('all', 'classes', 'students')),
  class_ids uuid[] not null default '{}'::uuid[],
  student_ids uuid[] not null default '{}'::uuid[],
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shared_docs_collection on public.shared_docs(collection, status, updated_at desc);
create index if not exists idx_shared_docs_author on public.shared_docs(author_id, collection);
create index if not exists idx_shared_docs_class_ids on public.shared_docs using gin(class_ids);
create index if not exists idx_shared_docs_student_ids on public.shared_docs using gin(student_ids);

drop trigger if exists trg_shared_docs_updated_at on public.shared_docs;
create trigger trg_shared_docs_updated_at
  before update on public.shared_docs
  for each row execute function public.set_updated_at();

-- 4. Quizzes, Questions & Server-Only Answer Keys
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  hsk_level text not null default '',
  description text not null default '',
  target_mode text not null default 'all' check (target_mode in ('all', 'classes', 'students')),
  class_ids uuid[] not null default '{}'::uuid[],
  student_ids uuid[] not null default '{}'::uuid[],
  time_limit_minutes integer not null default 30,
  opens_at text not null default '',
  closes_at text not null default '',
  attempts_allowed integer not null default 1,
  passing_grade integer not null default 70,
  shuffle_questions boolean not null default false,
  shuffle_options boolean not null default false,
  show_answers_after text not null default 'immediately' check (show_answers_after in ('immediately', 'after-grading', 'never')),
  allow_exit_resume boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  ai_assisted boolean not null default false,
  ai_run_id text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_quizzes_author on public.quizzes(author_id, updated_at desc);
create index if not exists idx_quizzes_status on public.quizzes(status, updated_at desc);

drop trigger if exists trg_quizzes_updated_at on public.quizzes;
create trigger trg_quizzes_updated_at
  before update on public.quizzes
  for each row execute function public.set_updated_at();

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  order_index integer not null default 0,
  section text not null default 'Membaca',
  question_kind text not null default 'multiple_choice',
  prompt_data jsonb not null default '{}'::jsonb,
  review_status text not null default 'approved' check (review_status in ('draft', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_quiz_questions_quiz on public.quiz_questions(quiz_id, order_index);

drop trigger if exists trg_quiz_questions_updated_at on public.quiz_questions;
create trigger trg_quiz_questions_updated_at
  before update on public.quiz_questions
  for each row execute function public.set_updated_at();

create table if not exists public.quiz_question_keys (
  question_id uuid primary key references public.quiz_questions(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  correct_index integer not null default 0,
  accepted_answers jsonb not null default '[]'::jsonb,
  explanation text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_quiz_question_keys_quiz on public.quiz_question_keys(quiz_id);

-- 5. Attempts & Attendance
create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null default now(),
  submitted_at timestamptz,
  answers jsonb not null default '{}'::jsonb,
  flagged integer[] not null default '{}'::integer[],
  time_spent_sec integer not null default 0,
  score integer not null default 0,
  percentage integer not null default 0,
  original_score integer,
  original_percentage integer,
  question_overrides jsonb,
  manual_adjustment jsonb,
  section_stats jsonb,
  feedback text,
  released_at timestamptz,
  status text not null default 'berjalan' check (status in ('berjalan', 'dikirim', 'dinilai')),
  offline boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_attempts_quiz_student on public.attempts(quiz_id, student_id);
create index if not exists idx_attempts_student_updated on public.attempts(student_id, updated_at desc);

drop trigger if exists trg_attempts_updated_at on public.attempts;
create trigger trg_attempts_updated_at
  before update on public.attempts
  for each row execute function public.set_updated_at();

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  agenda_id text,
  date text not null,
  status text not null default 'hadir' check (status in ('hadir', 'izin', 'alpa', 'belum')),
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_attendance_class_date on public.attendance(class_id, date);
create index if not exists idx_attendance_student on public.attendance(student_id);

-- 6. Chat Threads & Messages
create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  last_message_id uuid,
  last_message_at timestamptz,
  unread_for_teacher integer not null default 0,
  unread_for_student integer not null default 0,
  pinned boolean not null default false,
  muted boolean not null default false,
  labels text[] not null default '{}'::text[],
  teacher_draft text not null default '',
  student_draft text not null default '',
  updated_at timestamptz not null default now(),
  unique (student_id, teacher_id)
);

create index if not exists idx_chat_threads_student on public.chat_threads(student_id, updated_at desc);
create index if not exists idx_chat_threads_teacher on public.chat_threads(teacher_id, updated_at desc);

drop trigger if exists trg_chat_threads_updated_at on public.chat_threads;
create trigger trg_chat_threads_updated_at
  before update on public.chat_threads
  for each row execute function public.set_updated_at();

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_role text not null check (sender_role in ('siswa', 'guru', 'sistem')),
  type text not null default 'text' check (type in ('text', 'image', 'file', 'audio', 'question', 'agenda', 'system')),
  text text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  reply_to_id uuid,
  question_context jsonb,
  ref_agenda_id text,
  status text not null default 'sent' check (status in ('sending', 'sent', 'delivered', 'read')),
  delivered_at timestamptz,
  read_at timestamptz,
  deleted_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_thread_created on public.chat_messages(thread_id, created_at desc);

-- 7. Notifications (one row per recipient)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('agenda', 'materi', 'kuis', 'nilai', 'pengumuman', 'kelas', 'sertifikat', 'pesan')),
  title text not null,
  body text not null default '',
  body_html text not null default '',
  meta jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  link text not null default '',
  related_type text,
  related_id text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient on public.notifications(recipient_id, created_at desc);
create index if not exists idx_notifications_unread on public.notifications(recipient_id) where read_at is null;

-- 8. Private User Docs (notes, flashcards, settings, tutor sessions/messages, speaking summaries)
create table if not exists public.user_docs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  collection text not null check (collection in ('note', 'flashcard', 'settings', 'tutor_session', 'tutor_message', 'speaking_summary')),
  data jsonb not null default '{}'::jsonb,
  shared_with_teacher_id uuid references public.profiles(id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_docs_owner_col on public.user_docs(owner_id, collection, updated_at desc);

drop trigger if exists trg_user_docs_updated_at on public.user_docs;
create trigger trg_user_docs_updated_at
  before update on public.user_docs
  for each row execute function public.set_updated_at();

-- 9. Files Metadata
create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  bucket text not null,
  object_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);

create index if not exists idx_files_owner on public.files(owner_id, created_at desc);
create index if not exists idx_files_class on public.files(class_id);

-- 10. AI Consents, Runs, Reports, Usage, Rate Limits
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid references public.profiles(id) on delete cascade,
  scope text not null check (scope in ('class_teacher', 'student_notice', 'tutor_share')),
  enabled boolean not null default false,
  features jsonb not null default '{}'::jsonb,
  checklist jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_consents_class_teacher on public.consents(class_id) where scope = 'class_teacher' and student_id is null;
create unique index if not exists uq_consents_student on public.consents(class_id, student_id, scope) where student_id is not null;

drop trigger if exists trg_consents_updated_at on public.consents;
create trigger trg_consents_updated_at
  before update on public.consents
  for each row execute function public.set_updated_at();

create table if not exists public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  feature text not null,
  scope text not null default 'guru' check (scope in ('guru', 'siswa')),
  pseudonym_id text not null default '',
  model text not null,
  prompt_version text not null default '',
  input_summary text not null default '',
  output_hash text not null default '',
  status text not null check (status in ('success', 'error', 'cached')),
  error_code text,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_runs_user on public.ai_runs(user_id, created_at desc);
create index if not exists idx_ai_runs_class on public.ai_runs(class_id, created_at desc);

create table if not exists public.ai_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  target_type text not null,
  target_id text not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_reports_class on public.ai_reports(class_id, status);

create table if not exists public.ai_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  usage_date date not null default current_date,
  speaking_coach integer not null default 0,
  tutor integer not null default 0,
  foto_kata integer not null default 0,
  teacher_ops integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

create table if not exists public.rate_limits (
  rate_key text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  expires_at timestamptz not null,
  primary key (rate_key, window_start)
);

create index if not exists idx_rate_limits_expires on public.rate_limits(expires_at);

-- 11. Certificates & Waitlist
create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  serial text not null unique,
  student_name text not null,
  class_name text not null,
  average_score integer not null default 0,
  grade text not null default '',
  issued_by text not null,
  issued_at date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_certificates_student on public.certificates(student_id);
create index if not exists idx_certificates_serial on public.certificates(serial);

create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  whatsapp text not null default '',
  university text not null,
  hsk_level text not null,
  consent boolean not null default true,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  ref text,
  created_at timestamptz not null default now()
);

create index if not exists idx_waitlist_created on public.waitlist(created_at desc);
create index if not exists idx_waitlist_university on public.waitlist(university);
