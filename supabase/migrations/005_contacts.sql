-- Contacts : code ami, demandes, amis, blocage, messages privés entre amis, défis directs, fiche de statistiques.
alter table public.profiles add column if not exists code text generated always as (upper(substr(md5(id::text), 1, 6))) stored;
alter table public.profiles add column if not exists best int not null default 0;
alter table public.profiles add column if not exists adv_stars int not null default 0;
alter table public.profiles add column if not exists lit_total int not null default 0;
alter table public.profiles add column if not exists plays int not null default 0;
alter table public.profiles add column if not exists last_seen timestamptz;
create index if not exists profiles_code on public.profiles (code);

create table if not exists public.friends (
  a uuid not null references auth.users(id) on delete cascade,   -- demandeur
  b uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'ok')),
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a <> b)
);
create index if not exists friends_b on public.friends (b);
alter table public.friends enable row level security;
drop policy if exists "mes contacts" on public.friends;
create policy "mes contacts" on public.friends for select using (auth.uid() = a or auth.uid() = b);

create table if not exists public.blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  primary key (user_id, blocked)
);
alter table public.blocks enable row level security;
drop policy if exists "mes blocages" on public.blocks;
create policy "mes blocages" on public.blocks for select using (auth.uid() = user_id);

create or replace function public.are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friends where status = 'ok' and ((a = x and b = y) or (a = y and b = x)))
     and not exists (select 1 from blocks where (user_id = x and blocked = y) or (user_id = y and blocked = x))
$$;

create or replace function public.add_friend(target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); st text;
begin
  if me is null or target is null or target = me then return 'self'; end if;
  if not exists (select 1 from profiles where id = target) then return 'unknown'; end if;
  if exists (select 1 from blocks where (user_id = me and blocked = target) or (user_id = target and blocked = me)) then return 'blocked'; end if;
  select status into st from friends where a = me and b = target;
  if st is not null then return case when st = 'ok' then 'ok' else 'pending' end; end if;
  if exists (select 1 from friends where a = target and b = me) then
    update friends set status = 'ok' where a = target and b = me; return 'ok';
  end if;
  if (select count(*) from friends where a = me or b = me) >= 150 then return 'max'; end if;
  if (select count(*) from friends where a = me and status = 'pending' and created_at > now() - interval '1 hour') >= 20 then return 'slow'; end if;
  insert into friends (a, b) values (me, target);
  return 'sent';
end $$;

create or replace function public.add_friend_code(c text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  select * into p from profiles where code = upper(trim(c)) and id <> auth.uid() order by updated_at desc limit 1;
  if p.id is null then return jsonb_build_object('res', 'unknown'); end if;
  return jsonb_build_object('res', add_friend(p.id), 'id', p.id, 'name', p.name);
end $$;

create or replace function public.remove_friend(target uuid) returns void
language sql security definer set search_path = public as $$
  delete from friends where (a = auth.uid() and b = target) or (a = target and b = auth.uid())
$$;

create or replace function public.block_user(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if target is null or target = auth.uid() then return; end if;
  delete from friends where (a = auth.uid() and b = target) or (a = target and b = auth.uid());
  insert into blocks (user_id, blocked) values (auth.uid(), target) on conflict do nothing;
end $$;

create or replace function public.unblock_user(target uuid) returns void
language sql security definer set search_path = public as $$
  delete from blocks where user_id = auth.uid() and blocked = target
$$;

-- Messages privés : uniquement entre amis acceptés
create table if not exists public.dms (
  id bigint generated always as identity primary key,
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists dms_recipient on public.dms (recipient, created_at desc);
create index if not exists dms_sender on public.dms (sender, created_at desc);
alter table public.dms enable row level security;
drop policy if exists "mes messages privés" on public.dms;
create policy "mes messages privés" on public.dms for select using (auth.uid() = sender or auth.uid() = recipient);
drop policy if exists "écrire à un ami" on public.dms;
create policy "écrire à un ami" on public.dms for insert
  with check (sender = auth.uid() and seen = false and public.are_friends(sender, recipient));
do $$ begin
  alter publication supabase_realtime add table public.dms;
exception when duplicate_object then null; end $$;

create or replace function public.mark_dms_seen(other uuid) returns void
language sql security definer set search_path = public as $$
  update dms set seen = true where recipient = auth.uid() and sender = other and not seen
$$;

-- Défis directs entre amis (non classés : ils ne changent pas les points de rang)
alter table public.duels add column if not exists target uuid references auth.users(id) on delete cascade;
create index if not exists duels_target on public.duels (target, status);
drop policy if exists "duel créé par soi" on public.duels;
create policy "duel créé par soi" on public.duels for insert
  with check (auth.uid() = challenger and status = 'open' and (target is null or public.are_friends(challenger, target)));

create or replace function public.take_duel() returns public.duels
language plpgsql security definer set search_path = public as $$
declare d public.duels; mine int;
begin
  select coalesce(duel_pts, 0) into mine from public.profiles where id = auth.uid();
  select x.* into d from public.duels x left join public.profiles p on p.id = x.challenger
   where x.challenger <> auth.uid() and x.target is null
     and (x.status = 'open' or (x.status = 'taken' and x.taken_at < now() - interval '10 minutes'))
   order by abs(coalesce(p.duel_pts, 0) - coalesce(mine, 0)) / 150, x.created_at
   limit 1 for update of x skip locked;
  if d.id is null then return null; end if;
  update public.duels set status = 'taken', opponent = auth.uid(), taken_at = now(),
    opponent_name = (select name from public.profiles where id = auth.uid())
   where id = d.id returning * into d;
  return d;
end $$;

create or replace function public.take_duel_id(duel uuid) returns public.duels
language plpgsql security definer set search_path = public as $$
declare d public.duels;
begin
  update public.duels set status = 'taken', opponent = auth.uid(), taken_at = now(),
    opponent_name = (select name from public.profiles where id = auth.uid())
   where id = duel and target = auth.uid() and status in ('open', 'taken') returning * into d;
  return d;
end $$;

create or replace function public.finish_duel_ranked(duel uuid, score int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d public.duels; cp int; op int; me jsonb;
begin
  update public.duels set o_score = least(greatest(score, 0), 200000), status = 'done'
   where id = duel and opponent = auth.uid() and status = 'taken' returning * into d;
  if d.id is null then return null; end if;
  if d.target is not null then return jsonb_build_object('friendly', true); end if;
  select duel_pts into cp from profiles where id = d.challenger;
  select duel_pts into op from profiles where id = auth.uid();
  me := duel_apply(auth.uid(), d.o_score > d.c_score, cp);
  perform duel_apply(d.challenger, d.c_score >= d.o_score, op);
  return me;
end $$;

revoke all on function public.add_friend, public.add_friend_code, public.remove_friend, public.block_user,
  public.unblock_user, public.mark_dms_seen, public.take_duel_id, public.take_duel, public.finish_duel_ranked from anon;
