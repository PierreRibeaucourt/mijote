-- Mijote : schéma Supabase
-- À coller dans Supabase > SQL Editor > New query, puis "Run".
-- Le script peut être relancé sans risque (il ne recrée pas ce qui existe déjà).

-- 1. Table unique des données de l'app ---------------------------------------
-- Chaque ligne = un objet de l'app (recette, magasin, article, repas...),
-- rangé dans une "collection". L'objet lui-même est dans "data".

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  collection text        not null,
  data       jsonb       not null default '{}'::jsonb,
  deleted    boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create index if not exists records_user_updated_idx
  on public.records (user_id, updated_at);

-- updated_at est toujours fixé par le serveur : c'est le curseur de synchro.
-- clock_timestamp() (et non now()) donne une heure distincte à chaque ligne
-- d'un même envoi groupé.
create or replace function public.records_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists records_touch on public.records;
create trigger records_touch
  before insert or update on public.records
  for each row execute function public.records_touch();

-- 2. Règles d'accès : chacun ne voit et ne modifie que ses propres données ----

alter table public.records enable row level security;

-- Les projets Supabase récents n'ouvrent plus les tables d'office aux comptes :
-- on donne l'accès aux utilisateurs connectés, les règles ci-dessous filtrent par compte.
grant select, insert, update, delete on public.records to authenticated;

drop policy if exists "records: lecture" on public.records;
create policy "records: lecture" on public.records
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "records: ajout" on public.records;
create policy "records: ajout" on public.records
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "records: modification" on public.records;
create policy "records: modification" on public.records
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "records: suppression" on public.records;
create policy "records: suppression" on public.records
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 3. Temps réel : prévenir les autres appareils des changements ---------------

do $$
begin
  alter publication supabase_realtime add table public.records;
exception
  when duplicate_object then null; -- déjà ajoutée
end;
$$;

-- 4. Photos des recettes (stockage privé, un dossier par utilisateur) ---------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

drop policy if exists "photos: lecture" on storage.objects;
create policy "photos: lecture" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "photos: ajout" on storage.objects;
create policy "photos: ajout" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "photos: modification" on storage.objects;
create policy "photos: modification" on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "photos: suppression" on storage.objects;
create policy "photos: suppression" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
