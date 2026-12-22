-- Midas Brawl : sauvegarde de la progression par compte (invité ou Google).
-- Une ligne par compte Supabase Auth, visible et modifiable seulement par son
-- propriétaire. Aucune table d'Orbiluce n'est touchée.
create table if not exists public.midas_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 60000),
  xp int not null default 0 check (xp >= 0),
  level int not null default 1 check (level between 1 and 999),
  updated_at timestamptz not null default now()
);
alter table public.midas_saves enable row level security;
revoke all on public.midas_saves from public, anon, authenticated;
grant select, insert, update, delete on public.midas_saves to authenticated;
drop policy if exists midas_saves_own on public.midas_saves;
create policy midas_saves_own on public.midas_saves for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Tableau du fondateur : comptes Midas Brawl (niveau, type de compte), sans contenu de sauvegarde.
create schema if not exists fondateur;
create or replace view fondateur.midas_comptes as
select s.level as niveau, s.xp, case when u.is_anonymous then 'Invité' else 'Google' end as compte,
  to_char(s.updated_at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as derniere_sauvegarde
from public.midas_saves s join auth.users u on u.id = s.user_id
order by s.xp desc;
