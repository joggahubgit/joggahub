-- Fotos dos clubes: antes qualquer usuário logado podia enviar qualquer arquivo,
-- de qualquer tamanho, em qualquer pasta do bucket venue-photos (dava para usar
-- o JoggaHub para hospedar página falsa ou arquivo malicioso).
-- Agora: só imagens até 10 MB, e só na pasta de um clube que a pessoa administra
-- (o site grava em "<venue_id>/arquivo") ou por admin do JoggaHub.
-- Os arquivos já enviados continuam no ar; a leitura pública não muda.

update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
 where id = 'venue-photos';

create or replace function public.can_manage_venue_folder(p_folder text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from venues v where v.id::text = p_folder and v.admin_id = auth.uid())
    or exists (select 1 from platform_admins a where a.user_id = auth.uid())
  );
$$;
revoke all on function public.can_manage_venue_folder(text) from public, anon;
grant execute on function public.can_manage_venue_folder(text) to authenticated;

drop policy if exists "Authenticated upload venue-photos" on storage.objects;
drop policy if exists "Owner update venue-photos" on storage.objects;
drop policy if exists "Owner delete venue-photos" on storage.objects;

create policy "Venue managers upload venue-photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'venue-photos' and public.can_manage_venue_folder((storage.foldername(name))[1]));

create policy "Venue managers update venue-photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'venue-photos' and public.can_manage_venue_folder((storage.foldername(name))[1]))
  with check (bucket_id = 'venue-photos' and public.can_manage_venue_folder((storage.foldername(name))[1]));

create policy "Venue managers delete venue-photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'venue-photos' and public.can_manage_venue_folder((storage.foldername(name))[1]));
