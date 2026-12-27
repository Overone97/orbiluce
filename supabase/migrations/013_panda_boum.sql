-- Panda Boum : sauvegarde par compte (invité ou Google) et classement entre amis.
-- Aucune table d'Orbiluce ni de Midas Brawl n'est touchée. Le client ne lit que sa propre
-- sauvegarde ; tout le reste passe par des fonctions qui vérifient auth.uid().
create table if not exists public.panda_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 100000),
  rev int not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.panda_saves enable row level security;
revoke all on public.panda_saves from public, anon, authenticated;
grant select on public.panda_saves to authenticated;
drop policy if exists panda_saves_own on public.panda_saves;
create policy panda_saves_own on public.panda_saves for select to authenticated using (user_id = auth.uid());

-- Fiche visible par les amis. wave = meilleure vague de la semaine « week » (lundi, heure de Bruxelles).
create table if not exists public.panda_players (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique,
  name text not null,
  stage int not null default 0,
  rebirths int not null default 0,
  wave int not null default 0,
  week date not null default '2000-01-03',
  best int not null default 0,
  scored_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.panda_friends (
  a uuid not null references public.panda_players (user_id) on delete cascade,
  b uuid not null references public.panda_players (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b), check (a <> b)
);
create index if not exists panda_friends_b on public.panda_friends (b);
-- Passage d'un compte invité vers un compte Google déjà existant : jeton à usage unique, 15 minutes.
create table if not exists public.panda_moves (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.panda_players enable row level security;
alter table public.panda_friends enable row level security;
alter table public.panda_moves enable row level security;
revoke all on public.panda_players, public.panda_friends, public.panda_moves from public, anon, authenticated;

create or replace function public.panda_week() returns date language sql stable set search_path = public as
$$ select date_trunc('week', now() at time zone 'Europe/Brussels')::date $$;

-- Entier lu dans une sauvegarde, sans jamais échouer sur une valeur truquée
create or replace function public.panda_int(d jsonb, k text, hi int) returns int language sql immutable set search_path = public as
$$ select case when jsonb_typeof(d -> k) = 'number' then least(greatest(floor((d ->> k)::numeric), 0), hi)::int else 0 end $$;

create or replace function public.panda_name(p text) returns text language plpgsql immutable set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
begin
  if length(n) < 2 or length(n) > 14 or n ~ '[<>&"@/\\]' then raise exception 'nom' using errcode = '22023'; end if;
  return n;
end $$;

-- Score lu dans la sauvegarde. Anti-triche de base : une vague demande au moins 5 secondes de jeu,
-- donc le record ne peut pas monter plus vite que le temps écoulé. Première fiche : 60 vagues au plus.
create or replace function public.panda_score(p_uid uuid, d jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare p panda_players; w int; cap int; same boolean;
begin
  select * into p from panda_players where user_id = p_uid for update;
  if not found then return; end if;
  cap := greatest(p.best, 60) + case when p.scored_at is null then 0 else least(floor(extract(epoch from now() - p.scored_at) / 5), 100000)::int end;
  -- La semaine du joueur doit être celle du serveur, et la vague gagnée ne peut pas dépasser la vague atteinte
  same := d ->> 'week' = to_char(panda_week(), 'FMYYYY-FMMM-FMDD');
  w := case when same then least(panda_int(d, 'huntW', 100000), greatest(panda_int(d, 'hunt', 100000) - 1, 0), cap) else 0 end;
  update panda_players set
    stage = panda_int(d, 'max', 100000), rebirths = panda_int(d, 'rebirths', 100000),
    wave = case when week = panda_week() then greatest(wave, w) else w end,
    week = panda_week(), best = greatest(best, w), scored_at = now()
  where user_id = p_uid;
end $$;

-- Envoi d'une sauvegarde. p_rev = version connue de l'appareil ; si un autre appareil a joué entre-temps,
-- rien n'est écrasé et la réponse est null (sauf p_force, quand le joueur a choisi).
create or replace function public.panda_push(p_data jsonb, p_rev int, p_force boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r int;
begin
  if u is null then raise exception 'compte' using errcode = '42501'; end if;
  if jsonb_typeof(p_data) <> 'object' or p_data ->> 'v' <> '1' then raise exception 'sauvegarde' using errcode = '22023'; end if;
  insert into panda_saves as s (user_id, data) values (u, p_data)
    on conflict (user_id) do update set data = excluded.data, rev = s.rev + 1, updated_at = now()
    where p_force or s.rev = p_rev
    returning rev into r;
  if r is not null then perform panda_score(u, p_data); end if;
  return r;
end $$;

-- Crée la fiche (avec un code ami) ou change le nom
create or replace function public.panda_join(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); n text := panda_name(p_name); c text; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; d jsonb;
begin
  if u is null then raise exception 'compte' using errcode = '42501'; end if;
  update panda_players set name = n where user_id = u returning code into c;
  if found then return c; end if;
  for i in 1..20 loop
    select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') into c from generate_series(1, 6);
    begin
      insert into panda_players (user_id, code, name) values (u, c, n);
      select data into d from panda_saves where user_id = u;
      if d is not null then perform panda_score(u, d); end if;
      return c;
    exception when unique_violation then
      if exists (select 1 from panda_players where user_id = u) then return (select code from panda_players where user_id = u); end if;
    end;
  end loop;
  raise exception 'code';
end $$;

-- Moi et mes amis, avec la vague de la semaine en cours
create or replace function public.panda_board() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'stage', stage, 'rebirths', rebirths, 'wave', w, 'best', best, 'me', user_id = auth.uid())
    order by w desc, stage desc, created_at), '[]'::jsonb)
  from (select p.*, case when p.week = panda_week() then p.wave else 0 end as w from panda_players p
    where p.user_id = auth.uid() or p.user_id in (select b from panda_friends where a = auth.uid())) x
  where exists (select 1 from panda_players where user_id = auth.uid());
$$;

-- Ajouter un ami avec son code : chacun voit l'autre
create or replace function public.panda_add(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o panda_players;
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  select * into o from panda_players where code = upper(btrim(p_code));
  if not found then return 'inconnu'; end if;
  if o.user_id = u then return 'soi'; end if;
  if exists (select 1 from panda_friends where a = u and b = o.user_id) then return 'deja'; end if;
  if (select count(*) from panda_friends where a = u) >= 50 or (select count(*) from panda_friends where a = o.user_id) >= 50 then return 'plein'; end if;
  insert into panda_friends (a, b) values (u, o.user_id), (o.user_id, u) on conflict do nothing;
  return 'ok';
end $$;

create or replace function public.panda_remove(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid;
begin
  select user_id into o from panda_players where code = upper(btrim(p_code));
  delete from panda_friends where (a = u and b = o) or (a = o and b = u);
end $$;

-- Invité vers compte Google existant : l'invité demande un jeton, le compte Google le présente
create or replace function public.panda_move_out() returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); t text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  if u is null then raise exception 'compte' using errcode = '42501'; end if;
  delete from panda_moves where user_id = u or expires_at < now();
  insert into panda_moves values (md5('panda:' || t), u, now() + interval '15 minutes');
  return t;
end $$;

create or replace function public.panda_move_in(p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); g uuid; p panda_players; o panda_players; d boolean;
begin
  if u is null then raise exception 'compte' using errcode = '42501'; end if;
  delete from panda_moves where token_hash = md5('panda:' || p_token) and expires_at > now() returning user_id into g;
  if g is null or g = u then return false; end if;
  select * into p from panda_players where user_id = g;
  if found then
    select * into o from panda_players where user_id = u;
    d := found;
    if d then
      update panda_players set best = greatest(best, p.best), wave = case when week = p.week then greatest(wave, p.wave) when p.week > week then p.wave else wave end, week = greatest(week, p.week) where user_id = u;
    else
      update panda_players set code = 'x' || left(g::text, 20) where user_id = g;
      insert into panda_players values (u, p.code, p.name, p.stage, p.rebirths, p.wave, p.week, p.best, p.scored_at, p.created_at);
    end if;
    insert into panda_friends (a, b) select u, b from panda_friends where a = g and b <> u on conflict do nothing;
    insert into panda_friends (a, b) select a, u from panda_friends where b = g and a <> u on conflict do nothing;
    delete from panda_players where user_id = g;
  end if;
  delete from panda_saves where user_id = g;
  return true;
end $$;

-- « Supprimer mes données en ligne ». Le compte Supabase peut servir aux autres jeux : il n'est pas supprimé.
create or replace function public.panda_forget() returns void
language sql security definer set search_path = public as $$
  delete from panda_saves where user_id = auth.uid();
  delete from panda_players where user_id = auth.uid();
  delete from panda_moves where user_id = auth.uid();
$$;

revoke all on function public.panda_week(), public.panda_int(jsonb, text, int), public.panda_name(text), public.panda_score(uuid, jsonb),
  public.panda_push(jsonb, int, boolean), public.panda_join(text), public.panda_board(), public.panda_add(text), public.panda_remove(text),
  public.panda_move_out(), public.panda_move_in(text), public.panda_forget() from public, anon, authenticated;
grant execute on function public.panda_push(jsonb, int, boolean), public.panda_join(text), public.panda_board(), public.panda_add(text),
  public.panda_remove(text), public.panda_move_out(), public.panda_move_in(text), public.panda_forget() to authenticated;

-- Tableau du fondateur : qui joue à Panda Boum, sans contenu de sauvegarde ni adresse e-mail
create schema if not exists fondateur;
create or replace view fondateur.panda_joueurs as
select p.name as joueur, p.stage as etape, p.rebirths as renaissances, p.best as meilleure_vague,
  case when u.is_anonymous then 'Invité' else 'Google' end as compte,
  (select count(*) from public.panda_friends f where f.a = p.user_id) as amis,
  to_char(p.scored_at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as derniere_partie
from public.panda_players p join auth.users u on u.id = p.user_id order by p.best desc;
