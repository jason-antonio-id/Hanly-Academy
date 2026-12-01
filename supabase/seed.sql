-- Storage buckets & Storage RLS policies only (no seed records)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('materials', 'materials', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/webm', 'audio/wav', 'application/zip', 'application/x-zip-compressed', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('chat-media', 'chat-media', false, 20971520, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'audio/webm', 'audio/mpeg']),
  ('class-files', 'class-files', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'audio/webm', 'audio/mpeg']),
  ('avatars', 'avatars', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS policies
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
          and (f.owner_id = auth.uid() or (f.class_id is not null and (public.is_member(f.class_id) or public.teaches(f.class_id))))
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

drop policy if exists storage_materials_guru_write on storage.objects;
create policy storage_materials_guru_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'materials' and public.is_guru());

drop policy if exists storage_materials_owner_delete on storage.objects;
create policy storage_materials_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'materials' and owner = auth.uid());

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

drop policy if exists storage_chat_media_insert on storage.objects;
create policy storage_chat_media_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-media' and auth.uid() is not null);

drop policy if exists storage_class_files_rw on storage.objects;
create policy storage_class_files_rw on storage.objects
  for all to authenticated
  using (
    bucket_id = 'class-files'
    and (
      owner = auth.uid()
      or exists (
        select 1 from public.files f
        where f.bucket = 'class-files'
          and f.object_path = name
          and f.class_id is not null
          and (public.is_member(f.class_id) or public.teaches(f.class_id))
      )
    )
  )
  with check (bucket_id = 'class-files' and auth.uid() is not null);

drop policy if exists storage_avatars_own on storage.objects;
create policy storage_avatars_own on storage.objects
  for all to authenticated
  using (bucket_id = 'avatars' and owner = auth.uid())
  with check (bucket_id = 'avatars' and owner = auth.uid());
