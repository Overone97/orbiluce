-- ════════════════════════════════════════════════════════════════════
-- Orbiluce v1.0 : rangs de Constellation (à coller dans SQL Editor → Run)
-- Rangs : 2 = Étoile polaire (cheffe), 1 = Astre (meneur), 0 = Étoile (membre).
-- Peut être relancé sans risque (idempotent). Aucune donnée personnelle nouvelle.
-- ════════════════════════════════════════════════════════════════════
alter table public.profiles add column if not exists guild_role smallint not null default 0;
alter table public.profiles add column if not exists week_lit int not null default 0;
alter table public.profiles add column if not exists week_key int not null default 0;
alter table public.profiles add column if not exists joined_at timestamptz;
alter table public.guilds add column if not exists motto text not null default '';
do $$ begin
  alter table public.profiles add constraint profiles_guild_role_chk check (guild_role between 0 and 2);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.guilds add constraint guilds_motto_chk check (char_length(motto) <= 80);
exception when duplicate_object then null; end $$;

-- Exclusions temporaires (24 h) : accessibles uniquement via les fonctions
create table if not exists public.guild_kicks (
  guild_id uuid references public.guilds(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  until timestamptz not null,
  primary key (guild_id, user_id)
);
alter table public.guild_kicks enable row level security;

-- Garde : la guilde, le rang et la contribution ne changent que par les fonctions ci-dessous
create or replace function public.guard_guild_cols() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('orbiluce.rpc', true), '') <> '1' then
    if tg_op = 'INSERT' then
      new.guild_id := null; new.guild_role := 0; new.week_lit := 0; new.week_key := 0; new.joined_at := null;
    else
      new.guild_id := old.guild_id; new.guild_role := old.guild_role; new.week_lit := old.week_lit;
      new.week_key := old.week_key; new.joined_at := old.joined_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_guild on public.profiles;
create trigger guard_guild before insert or update on public.profiles
  for each row execute function public.guard_guild_cols();

-- Une Constellation a toujours une Étoile polaire ; vide, elle s'éteint
create or replace function public.ensure_lead(g uuid) returns void
language plpgsql security definer set search_path = public as $$
declare best uuid;
begin
  if g is null then return; end if;
  perform set_config('orbiluce.rpc', '1', true);
  if not exists (select 1 from profiles where guild_id = g) then delete from guilds where id = g; return; end if;
  if exists (select 1 from profiles where guild_id = g and guild_role = 2) then return; end if;
  select id into best from profiles where guild_id = g
    order by guild_role desc, level desc, joined_at asc nulls last limit 1;
  update profiles set guild_role = 2 where id = best;
end $$;

create or replace function public.leave_guild() returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  perform set_config('orbiluce.rpc', '1', true);
  select guild_id into g from profiles where id = auth.uid();
  if g is null then return; end if;
  update profiles set guild_id = null, guild_role = 0, week_lit = 0 where id = auth.uid();
  perform ensure_lead(g);
end $$;

create or replace function public.join_guild(g uuid) returns text
language plpgsql security definer set search_path = public as $$
declare cur uuid;
begin
  perform set_config('orbiluce.rpc', '1', true);
  if not exists (select 1 from guilds where id = g) then return 'gone'; end if;
  select guild_id into cur from profiles where id = auth.uid();
  if cur = g then return 'ok'; end if;
  if exists (select 1 from guild_kicks where guild_id = g and user_id = auth.uid() and until > now()) then return 'kicked'; end if;
  if (select count(*) from profiles where guild_id = g) >= 30 then return 'full'; end if;
  if cur is not null then perform leave_guild(); end if;
  insert into profiles (id) values (auth.uid()) on conflict (id) do nothing;
  update profiles set guild_id = g, guild_role = 0, week_lit = 0, joined_at = now() where id = auth.uid();
  perform ensure_lead(g);
  return 'ok';
end $$;

create or replace function public.create_guild(n text, c text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  perform set_config('orbiluce.rpc', '1', true);
  insert into guilds (name, color, created_by) values (trim(n), c, auth.uid()) returning id into g;
  perform leave_guild();
  insert into profiles (id) values (auth.uid()) on conflict (id) do nothing;
  update profiles set guild_id = g, guild_role = 2, week_lit = 0, joined_at = now() where id = auth.uid();
  return g;
end $$;

-- Rangs : seule l'Étoile polaire nomme (r = 2 : elle transmet son rôle et devient Astre)
create or replace function public.set_role(target uuid, r int) returns text
language plpgsql security definer set search_path = public as $$
declare me profiles; t profiles;
begin
  perform set_config('orbiluce.rpc', '1', true);
  select * into me from profiles where id = auth.uid();
  select * into t from profiles where id = target;
  if me.guild_id is null or t.guild_id is distinct from me.guild_id or target = auth.uid() then return 'no'; end if;
  if me.guild_role <> 2 or r not between 0 and 2 then return 'no'; end if;
  if r = 1 and t.guild_role < 1 and (select count(*) from profiles where guild_id = me.guild_id and guild_role = 1) >= 5 then return 'max'; end if;
  if r = 2 then update profiles set guild_role = 1 where id = auth.uid(); end if;
  update profiles set guild_role = r where id = target;
  return 'ok';
end $$;

-- Exclusion : l'Étoile polaire exclut Astres et Étoiles, un Astre exclut les Étoiles (24 h)
create or replace function public.kick_member(target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me profiles; t profiles;
begin
  perform set_config('orbiluce.rpc', '1', true);
  select * into me from profiles where id = auth.uid();
  select * into t from profiles where id = target;
  if me.guild_id is null or t.guild_id is distinct from me.guild_id or t.guild_role >= me.guild_role then return 'no'; end if;
  update profiles set guild_id = null, guild_role = 0, week_lit = 0 where id = target;
  insert into guild_kicks (guild_id, user_id, until) values (me.guild_id, target, now() + interval '24 hours')
    on conflict (guild_id, user_id) do update set until = excluded.until;
  return 'ok';
end $$;

-- Devise (Étoile polaire et Astres) et couleur (Étoile polaire)
create or replace function public.set_guild_info(m text, c text) returns text
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.guild_id is null or me.guild_role < 1 then return 'no'; end if;
  update guilds set motto = left(coalesce(m, ''), 80),
    color = case when me.guild_role = 2 and c ~ '^#[0-9a-fA-F]{6}$' then c else color end
    where id = me.guild_id;
  return 'ok';
end $$;

-- Événement : compte aussi la contribution de chaque membre cette semaine
create or replace function public.add_guild_lit(n int, wk int) returns int
language plpgsql security definer set search_path = public as $$
declare g uuid; total int; k int := least(greatest(n, 0), 400);
begin
  perform set_config('orbiluce.rpc', '1', true);
  select guild_id into g from public.profiles where id = auth.uid();
  if g is null then return null; end if;
  insert into public.guild_stats (guild_id, week, lit) values (g, wk, k)
  on conflict (guild_id, week) do update set lit = public.guild_stats.lit + k
  returning lit into total;
  update public.profiles set week_lit = case when week_key = wk then week_lit + k else k end, week_key = wk where id = auth.uid();
  return total;
end $$;

create or replace function public.claim_recovery(code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare old uuid; s jsonb; p public.profiles;
begin
  perform set_config('orbiluce.rpc', '1', true);
  select user_id into old from public.recovery where code_hash = encode(digest(upper(code), 'sha256'), 'hex');
  if old is null or old = auth.uid() then return null; end if;
  select data into s from public.saves where user_id = old;
  select * into p from public.profiles where id = old;
  insert into public.saves (user_id, data) values (auth.uid(), coalesce(s, '{}'::jsonb))
    on conflict (user_id) do update set data = excluded.data, updated_at = now();
  insert into public.profiles (id, name, level, guild_id, guild_role, joined_at)
    values (auth.uid(), coalesce(p.name, 'Luce'), coalesce(p.level, 1), p.guild_id, coalesce(p.guild_role, 0), p.joined_at)
    on conflict (id) do update set name = excluded.name, level = excluded.level, guild_id = excluded.guild_id,
      guild_role = excluded.guild_role, joined_at = excluded.joined_at;
  update public.profiles set guild_id = null, guild_role = 0 where id = old;
  update public.recovery set user_id = auth.uid() where user_id = old;
  return s;
end $$;

create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select guild_id into g from profiles where id = auth.uid();
  delete from auth.users where id = auth.uid();
  perform ensure_lead(g);
end $$;

-- Constellations existantes : la fondatrice (ou le membre le plus avancé) devient Étoile polaire
do $$ declare r record; begin
  perform set_config('orbiluce.rpc', '1', true);
  update public.profiles p set guild_role = 2 from public.guilds g
    where p.guild_id = g.id and p.id = g.created_by
      and not exists (select 1 from public.profiles q where q.guild_id = g.id and q.guild_role = 2);
  for r in select distinct guild_id from public.profiles where guild_id is not null loop
    perform public.ensure_lead(r.guild_id);
  end loop;
end $$;

revoke all on function public.ensure_lead(uuid) from public, anon, authenticated;
revoke all on function public.leave_guild, public.join_guild, public.create_guild, public.set_role,
  public.kick_member, public.set_guild_info, public.add_guild_lit, public.claim_recovery, public.delete_me from anon;
