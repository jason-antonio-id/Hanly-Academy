-- Fix RLS DELETE policies (notifications, attempts, chat_messages),
-- verify SELECT policies on shared_docs & quizzes,
-- and ensure REPLICA IDENTITY FULL + Realtime publication on all synced tables.

-- 1. DELETE policies required for single notification delete & teacher wipeAllHanlyData()
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete to authenticated
  using (recipient_id = auth.uid() or sender_id = auth.uid());

drop policy if exists attempts_delete_guru on public.attempts;
create policy attempts_delete_guru on public.attempts
  for delete to authenticated
  using (
    public.is_guru()
    and exists (
      select 1 from public.quizzes q
      where q.id = attempts.quiz_id and q.author_id = auth.uid()
    )
  );

drop policy if exists chat_messages_delete on public.chat_messages;
create policy chat_messages_delete on public.chat_messages
  for delete to authenticated
  using (
    exists (
      select 1 from public.chat_threads t
      where t.id = chat_messages.thread_id
        and (t.student_id = auth.uid() or t.teacher_id = auth.uid())
    )
  );

-- 2. Harden can_read_doc so enrolled students reliably SELECT matching shared_docs & quizzes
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
        join public.classes c on c.id = cm.class_id
        where cm.student_id = auth.uid()
          and cm.status = 'active'
          and c.deleted_at is null
          and cm.class_id = any(coalesce(p_class_ids, '{}'::uuid[]))
      )
      when p_target_mode = 'students' then auth.uid() = any(coalesce(p_student_ids, '{}'::uuid[]))
      else false
    end;
$$;

grant execute on function public.can_read_doc(uuid, text, text, uuid[], uuid[]) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.teaches(uuid) to authenticated;
grant execute on function public.is_guru() to authenticated;

drop policy if exists shared_docs_select on public.shared_docs;
create policy shared_docs_select on public.shared_docs
  for select to authenticated
  using (
    deleted_at is null
    and public.can_read_doc(author_id, status, target_mode, class_ids, student_ids)
  );

drop policy if exists quizzes_select on public.quizzes;
create policy quizzes_select on public.quizzes
  for select to authenticated
  using (
    deleted_at is null
    and public.can_read_doc(author_id, status, target_mode, class_ids, student_ids)
  );

-- 3. Enable REPLICA IDENTITY FULL and Realtime publication on all live sync tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'classes',
    'class_members',
    'shared_docs',
    'quizzes',
    'quiz_questions',
    'attempts',
    'attendance',
    'chat_threads',
    'chat_messages',
    'notifications'
  ]
  loop
    begin
      execute format('alter table public.%I replica identity full', tbl);
    exception
      when undefined_table then null;
    end;

    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;
