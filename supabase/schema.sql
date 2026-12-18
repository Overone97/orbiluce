-- ════════════════════════════════════════════════════════════════════
-- Orbiluce : schéma Supabase (à coller une fois dans SQL Editor → Run)
-- Comptes invités / Google, sauvegarde cloud, classement du jour,
-- duels en différé, guildes « Constellations » avec événement et chat.
-- Toutes les tables sont protégées par RLS.
-- Les évolutions suivantes sont dans supabase/migrations/ et sont appliquées automatiquement par GitHub Actions.
-- ════════════════════════════════════════════════════════════════════
create extension if not exists pgcrypto;

-- Profil public (pseudo, niveau, guilde)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Luce' check (char_length(name) between 1 and 16),
  level int not null default 1 check (level between 1 and 999),
  guild_id uuid,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profils lisibles" on public.profiles for select using (true);
create policy "profil perso insert" on public.profiles for insert with check (auth.uid() = id);
create policy "profil perso update" on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- Sauvegarde complète (privée)
create table if not exists public.saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.saves enable row level security;
create policy "sauvegarde perso" on public.saves for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Classement du Défi du jour (day = AAAAMMJJ)
create table if not exists public.scores (
  user_id uuid references auth.users(id) on delete cascade,
  day int not null,
  name text not null check (char_length(name) between 1 and 16),
  best int not null check (best between 0 and 200000),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.scores enable row level security;
create policy "scores lisibles" on public.scores for select using (true);
create policy "score perso insert" on public.scores for insert with check (auth.uid() = user_id);
create policy "score perso update" on public.scores for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Duels en différé : le challenger joue d'abord, son fantôme est rejoué par l'adversaire
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  seed bigint not null,
  challenger uuid not null references auth.users(id) on delete cascade,
  challenger_name text not null,
  c_score int not null check (c_score between 0 and 200000),
  c_ghost jsonb not null,
  opponent uuid references auth.users(id) on delete set null,
  opponent_name text,
  o_score int,
  status text not null default 'open' check (status in ('open', 'taken', 'done')),
  taken_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists duels_open on public.duels (status, created_at);
alter table public.duels enable row level security;
create policy "duels lisibles" on public.duels for select using (true);
create policy "duel créé par soi" on public.duels for insert with check (auth.uid() = challenger and status = 'open');

-- Prend le plus ancien duel ouvert d'un autre joueur (ou un duel « pris » abandonné depuis 10 min)
create or replace function public.take_duel() returns public.duels
language plpgsql security definer set search_path = public as $$
declare d public.duels;
begin
  select * into d from public.duels
   where challenger <> auth.uid()
     and (status = 'open' or (status = 'taken' and taken_at < now() - interval '10 minutes'))
   order by created_at limit 1 for update skip locked;
  if d.id is null then return null; end if;
  update public.duels set status = 'taken', opponent = auth.uid(), taken_at = now(),
    opponent_name = (select name from public.profiles where id = auth.uid())
   where id = d.id returning * into d;
  return d;
end $$;

create or replace function public.finish_duel(duel uuid, score int) returns public.duels
language plpgsql security definer set search_path = public as $$
declare d public.duels;
begin
  update public.duels set o_score = least(greatest(score, 0), 200000), status = 'done'
   where id = duel and opponent = auth.uid() and status = 'taken' returning * into d;
  return d;
end $$;

-- Guildes « Constellations »
create table if not exists public.guilds (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 3 and 20),
  color text not null default '#ffd27a' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.guilds enable row level security;
create policy "guildes lisibles" on public.guilds for select using (true);
create policy "guilde créée par soi" on public.guilds for insert with check (auth.uid() = created_by);

-- Événement hebdomadaire : étoiles rallumées par la guilde (week = AAAA*100 + n° semaine)
create table if not exists public.guild_stats (
  guild_id uuid references public.guilds(id) on delete cascade,
  week int not null,
  lit int not null default 0,
  primary key (guild_id, week)
);
alter table public.guild_stats enable row level security;
create policy "stats lisibles" on public.guild_stats for select using (true);

create or replace function public.add_guild_lit(n int, wk int) returns int
language plpgsql security definer set search_path = public as $$
declare g uuid; total int;
begin
  select guild_id into g from public.profiles where id = auth.uid();
  if g is null then return null; end if;
  insert into public.guild_stats (guild_id, week, lit) values (g, wk, least(greatest(n, 0), 400))
  on conflict (guild_id, week) do update set lit = public.guild_stats.lit + least(greatest(n, 0), 400)
  returning lit into total;
  return total;
end $$;

-- Chat de guilde (temps réel)
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  guild_id uuid not null references public.guilds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists messages_guild on public.messages (guild_id, created_at desc);
alter table public.messages enable row level security;
create policy "chat de ma guilde" on public.messages for select
  using (guild_id = (select guild_id from public.profiles where id = auth.uid()));
create policy "écrire dans ma guilde" on public.messages for insert
  with check (user_id = auth.uid() and guild_id = (select guild_id from public.profiles where id = auth.uid()));
alter publication supabase_realtime add table public.messages;

-- Code de récupération pour les comptes invités (stocké haché)
create table if not exists public.recovery (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null unique
);
alter table public.recovery enable row level security;  -- aucune politique : accès par fonctions seulement

create or replace function public.set_recovery(code text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into public.recovery (user_id, code_hash) values (auth.uid(), encode(digest(upper(code), 'sha256'), 'hex'))
  on conflict (user_id) do update set code_hash = excluded.code_hash;
end $$;

create or replace function public.claim_recovery(code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare old uuid; s jsonb; p public.profiles;
begin
  select user_id into old from public.recovery where code_hash = encode(digest(upper(code), 'sha256'), 'hex');
  if old is null or old = auth.uid() then return null; end if;
  select data into s from public.saves where user_id = old;
  select * into p from public.profiles where id = old;
  insert into public.saves (user_id, data) values (auth.uid(), coalesce(s, '{}'::jsonb))
    on conflict (user_id) do update set data = excluded.data, updated_at = now();
  insert into public.profiles (id, name, level, guild_id) values (auth.uid(), coalesce(p.name, 'Luce'), coalesce(p.level, 1), p.guild_id)
    on conflict (id) do update set name = excluded.name, level = excluded.level, guild_id = excluded.guild_id;
  update public.recovery set user_id = auth.uid() where user_id = old;
  return s;
end $$;

-- Suppression de compte (droit à l'effacement, RGPD)
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.take_duel, public.finish_duel, public.add_guild_lit, public.set_recovery,
  public.claim_recovery, public.delete_me from anon;
