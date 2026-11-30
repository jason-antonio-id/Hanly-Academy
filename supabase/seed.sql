-- Storage buckets & Storage RLS policies only (no seed records)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('materials', 'materials', false, 15728640, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/webm', 'audio/wav']),
  ('chat-media', 'chat-media', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'audio/webm', 'audio/mpeg']),
  ('class-files', 'class-files', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'audio/webm', 'audio/mpeg']),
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
        select 1 from public.files f
        join public.chat_threads t on f.object_path like t.id::text || '/%'
        where f.bucket = 'chat-media'
          and f.object_path = name
          and (t.student_id = auth.uid() or t.teacher_id = auth.uid())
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
