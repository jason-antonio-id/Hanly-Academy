-- Fix storage buckets (20 MB limit), Storage RLS for Guru <-> Siswa PDFs & Chat Media,
-- student self-attendance RLS, and Realtime publications for live Guru <-> Siswa sync.

-- 1. Align bucket limits with client 20 MB cap (MAX_FILE_SIZE_BYTES = 20971520)
update storage.buckets
set file_size_limit = 20971520,
    allowed_mime_types = array[
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'audio/mpeg',
      'audio/webm',
      'audio/wav',
      'application/zip',
      'application/x-zip-compressed',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
where id in ('materials', 'chat-media', 'class-files');

-- 2. Allow file owners to update metadata (e.g. linking class_id on material save)
drop policy if exists files_update_own on public.files;
create policy files_update_own on public.files
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- 3. Storage RLS for materials:
-- Readable by owner, class teacher/member via files.class_id, OR via any readable shared_docs attachment.
drop policy if exists storage_materials_read on storage.objects;
create policy storage_materials_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'materials'
    and (
      owner = auth.uid()
      or exists (
        select 1 from public.files f
        where f.bucket = 'materials'
          and f.object_path = name
          and (
            f.owner_id = auth.uid()
            or (f.class_id is not null and (public.is_member(f.class_id) or public.teaches(f.class_id)))
          )
      )
      or exists (
        select 1 from public.shared_docs sd
        where sd.deleted_at is null
          and sd.collection in ('material', 'agenda', 'announcement', 'attachment_list')
          and public.can_read_doc(sd.author_id, sd.status, sd.target_mode, sd.class_ids, sd.student_ids)
          and sd.data::text like '%' || name || '%'
      )
    )
  );

-- 4. Storage RLS for chat-media:
-- Objects are stored at "<owner_id>/<uuid>_<name>". Allow participants of any shared chat thread
-- (or messages referencing the attachment path) to read each other's PDFs, images, and voice notes.
drop policy if exists storage_chat_media_read on storage.objects;
create policy storage_chat_media_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-media'
    and (
      owner = auth.uid()
      or exists (
        select 1 from public.chat_threads t
        where (t.student_id = auth.uid() or t.teacher_id = auth.uid())
          and (
            name like t.student_id::text || '/%'
            or name like t.teacher_id::text || '/%'
            or name like t.id::text || '/%'
          )
      )
      or exists (
        select 1 from public.chat_messages cm
        join public.chat_threads t on t.id = cm.thread_id
        where (t.student_id = auth.uid() or t.teacher_id = auth.uid())
          and cm.deleted_at is null
          and cm.attachments::text like '%' || name || '%'
      )
    )
  );

-- 5. Allow enrolled students to auto-mark their own attendance when entering Ruang Kelas
drop policy if exists attendance_student_mark_self on public.attendance;
create policy attendance_student_mark_self on public.attendance
  for insert to authenticated
  with check (student_id = auth.uid() and public.is_member(class_id));

drop policy if exists attendance_student_update_self on public.attendance;
create policy attendance_student_update_self on public.attendance
  for update to authenticated
  using (student_id = auth.uid() and public.is_member(class_id))
  with check (student_id = auth.uid() and public.is_member(class_id));

-- 6. Ensure all core tables are in supabase_realtime publication for Guru <-> Siswa live sync
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'classes',
    'class_members',
    'shared_docs',
    'quizzes',
    'attempts',
    'attendance',
    'chat_threads',
    'chat_messages',
    'notifications'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;
