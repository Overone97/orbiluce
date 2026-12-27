-- Bamboo Brigade : messages entre amis et dans la guilde, joueurs bloqués, signalements, 50 amis au maximum.
-- On n'écrit qu'à ses amis ou à sa guilde. Les messages s'effacent après 30 jours. Aucun client ne lit ces tables directement.
create table if not exists public.panda_msgs (
  id bigint generated always as identity primary key,
  a uuid not null references public.panda_players (user_id) on delete cascade,
  b uuid references public.panda_players (user_id) on delete cascade,
  guild_id bigint references public.panda_guilds (id) on delete cascade,
  txt text not null check (length(txt) between 1 and 200),
  at timestamptz not null default now(),
  check ((b is null) <> (guild_id is null))
);
create index if not exists panda_msgs_pair on public.panda_msgs (least(a, b), greatest(a, b), id desc) where b is not null;
create index if not exists panda_msgs_b on public.panda_msgs (b, a, id desc);
create index if not exists panda_msgs_guild on public.panda_msgs (guild_id, id desc);
create index if not exists panda_msgs_a on public.panda_msgs (a, at desc);
create index if not exists panda_msgs_at on public.panda_msgs (at);
create table if not exists public.panda_blocks (
  a uuid not null references public.panda_players (user_id) on delete cascade,
  b uuid not null references public.panda_players (user_id) on delete cascade,
  at timestamptz not null default now(),
  primary key (a, b), check (a <> b)
);
create index if not exists panda_blocks_b on public.panda_blocks (b);
-- Un signalement garde une copie du message, pour pouvoir le vérifier. Un seul par joueur et par auteur.
create table if not exists public.panda_flags (
  author uuid not null references public.panda_players (user_id) on delete cascade,
  user_id uuid not null references public.panda_players (user_id) on delete cascade,
  txt text not null,
  at timestamptz not null default now(),
  primary key (author, user_id)
);
create index if not exists panda_flags_user on public.panda_flags (user_id);
alter table public.panda_msgs enable row level security;
alter table public.panda_blocks enable row level security;
alter table public.panda_flags enable row level security;
revoke all on public.panda_msgs, public.panda_blocks, public.panda_flags from public, anon, authenticated;

-- Texte propre : espaces réduits, insultes masquées. Lien, e-mail ou numéro de téléphone : refusé (null)
create or replace function public.panda_text(p text) returns text language plpgsql immutable set search_path = public as $$
declare t text := left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 200);
begin
  if t ~* '(https?:|www\.|\mt\.me\M|[[:alnum:]]\.(com|be|fr|net|org|io|gg|tv|xyz|ru)\M|[^ ]@[^ ]+\.)' or t ~ '(\d[ ./()-]*){9,}' then return null; end if;
  t := regexp_replace(t, '\m(\w*(hitler|putain|salop|encul|connard|connasse|n[eèé]gre|nigg|fuck|bitch|porn|p[eé]do|whore|faggot)\w*|(nazi|pute|viol|bite|p[eé]nis|fdp|ntm|kkk|cunt|tg|pd|batard|bâtard)s?)\M', '***', 'gi');
  return t;
end $$;
-- Trois joueurs différents ont signalé cet auteur en 7 jours : il ne peut plus écrire pendant ce temps
create or replace function public.panda_muted(p uuid) returns boolean language sql stable set search_path = public as
$$ select count(*) >= 3 from panda_flags where author = p and at > now() - interval '7 days' $$;

-- p_to = code d'un ami, ou null pour la guilde
create or replace function public.panda_say(p_to text, p_text text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); t text := panda_text(p_text); o uuid; g bigint;
begin
  perform 1 from panda_players where user_id = u for update;
  if not found then return 'fiche'; end if;
  if t is null then return 'lien'; end if;
  if t = '' then return 'vide'; end if;
  if panda_muted(u) then return 'muet'; end if;
  if exists (select 1 from panda_msgs where a = u and at > now() - interval '1 second') or (select count(*) from panda_msgs where a = u and at > now() - interval '1 day') >= 300 then return 'vite'; end if;
  if p_to is null then
    select guild_id into g from panda_members where user_id = u;
    if g is null then return 'guilde'; end if;
  else
    select f.b into o from panda_friends f join panda_players p on p.user_id = f.b where f.a = u and p.code = p_to;
    if o is null then return 'ami'; end if;
  end if;
  delete from panda_msgs where at < now() - interval '30 days';
  insert into panda_msgs (a, b, guild_id, txt) values (u, o, g, t);
  return 'ok';
end $$;

-- Les 50 derniers messages d'une conversation, après p_after. null : plus amis, ou plus de guilde
create or replace function public.panda_chat(p_with text, p_after bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid; m panda_members;
begin
  if p_with is null then
    select * into m from panda_members where user_id = u;
    if not found then return null; end if;
  else
    select f.b into o from panda_friends f join panda_players p on p.user_id = f.b where f.a = u and p.code = p_with;
    if o is null then return null; end if;
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'code', p.code, 'name', p.name, 'me', x.a = u, 't', x.txt, 'at', extract(epoch from x.at)::bigint) order by x.id), '[]') from (
    select * from panda_msgs q where q.id > coalesce(p_after, 0) and q.at > now() - interval '30 days' and case when o is null
        then q.guild_id = m.guild_id and q.at >= m.joined_at and not exists (select 1 from panda_blocks where a = u and b = q.a)
        else q.b is not null and least(q.a, q.b) = least(u, o) and greatest(q.a, q.b) = greatest(u, o) end
      order by q.id desc limit 50) x join panda_players p on p.user_id = x.a);
end $$;

-- Dernier message reçu de chaque ami et de la guilde : le téléphone sait ce qu'il a déjà lu
create or replace function public.panda_talks() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('f', (select coalesce(jsonb_object_agg(p.code, x.id), '{}') from panda_friends f join panda_players p on p.user_id = f.b
      join lateral (select max(id) as id from panda_msgs where b = f.a and a = f.b and at > now() - interval '30 days') x on x.id is not null where f.a = auth.uid()),
    'g', (select max(q.id) from panda_members m join panda_msgs q on q.guild_id = m.guild_id where m.user_id = auth.uid() and q.a <> m.user_id and q.at >= m.joined_at and q.at > now() - interval '30 days'
      and not exists (select 1 from panda_blocks where a = m.user_id and b = q.a)));
$$;

-- Bloquer : plus amis, plus de message, et l'autre ne peut plus m'ajouter
create or replace function public.panda_block(p_code text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid;
begin
  select user_id into o from panda_players where code = p_code and user_id <> u;
  if o is null or not exists (select 1 from panda_players where user_id = u) then return; end if;
  insert into panda_blocks (a, b) values (u, o) on conflict do nothing;
  delete from panda_friends where (a = u and b = o) or (a = o and b = u);
end $$;
create or replace function public.panda_unblock(p_code text) returns void language sql security definer set search_path = public as $$
  delete from panda_blocks where a = auth.uid() and b = (select user_id from panda_players where code = p_code);
$$;
create or replace function public.panda_blocked() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name) order by k.at desc), '[]') from panda_blocks k join panda_players p on p.user_id = k.b where k.a = auth.uid();
$$;
-- On ne signale qu'un message que l'on a pu lire
create or replace function public.panda_flag(p_id bigint) returns void language sql security definer set search_path = public as $$
  insert into panda_flags (author, user_id, txt) select q.a, p.user_id, q.txt from panda_msgs q, panda_players p
    where q.id = p_id and p.user_id = auth.uid() and q.a <> p.user_id
      and (q.b = p.user_id or q.guild_id = (select m.guild_id from panda_members m where m.user_id = p.user_id and m.joined_at <= q.at))
  on conflict (author, user_id) do update set txt = excluded.txt, at = now();
$$;

create or replace function public.panda_add(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o panda_players;
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  select * into o from panda_players where code = upper(btrim(p_code));
  if not found or exists (select 1 from panda_blocks where a = o.user_id and b = u) then return 'inconnu'; end if;
  if o.user_id = u then return 'soi'; end if;
  if exists (select 1 from panda_friends where a = u and b = o.user_id) then return 'deja'; end if;
  if (select count(*) from panda_friends where a = u) >= 50 or (select count(*) from panda_friends where a = o.user_id) >= 50 then return 'plein'; end if;
  delete from panda_blocks where a = u and b = o.user_id;
  insert into panda_friends (a, b) values (u, o.user_id), (o.user_id, u) on conflict do nothing;
  return 'ok';
end $$;

-- « on » : l'ami a joué dans les 3 dernières minutes
create or replace function public.panda_board() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'stage', stage, 'rebirths', rebirths, 'wave', w, 'best', best, 'lead', lead, 'me', user_id = auth.uid(), 'on', coalesce(scored_at > now() - interval '3 minutes', false))
    order by w desc, stage desc, created_at), '[]'::jsonb)
  from (select p.*, case when p.week = panda_week() then p.wave else 0 end as w from panda_players p
    where p.user_id = auth.uid() or p.user_id in (select b from panda_friends where a = auth.uid())) x
  where exists (select 1 from panda_players where user_id = auth.uid());
$$;

-- Un compte qui change garde aussi ses messages et ses joueurs bloqués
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
      insert into panda_players values (u, p.code, p.name, p.stage, p.rebirths, p.wave, p.week, p.best, p.scored_at, p.created_at, p.lead);
    end if;
    insert into panda_friends (a, b) select u, b from panda_friends where a = g and b <> u on conflict do nothing;
    insert into panda_friends (a, b) select a, u from panda_friends where b = g and a <> u on conflict do nothing;
    if not exists (select 1 from panda_members where user_id = u) then
      update panda_members set user_id = u where user_id = g;
      update panda_posts set user_id = u where user_id = g;
    end if;
    update panda_attacks set user_id = u where user_id = g;
    delete from panda_msgs where (a = u and b = g) or (a = g and b = u);
    update panda_msgs set a = u where a = g; update panda_msgs set b = u where b = g;
    insert into panda_blocks (a, b) select u, b from panda_blocks where a = g and b <> u on conflict do nothing;
    insert into panda_blocks (a, b) select a, u from panda_blocks where b = g and a <> u on conflict do nothing;
    insert into panda_flags (author, user_id, txt, at) select u, user_id, txt, at from panda_flags where author = g and user_id <> u on conflict do nothing;
    delete from panda_players where user_id = g;
  end if;
  delete from panda_saves where user_id = g;
  return true;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('panda_text', 'panda_muted', 'panda_say', 'panda_chat', 'panda_talks', 'panda_block', 'panda_unblock', 'panda_blocked', 'panda_flag') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.panda_say(text, text), public.panda_chat(text, bigint), public.panda_talks(), public.panda_block(text), public.panda_unblock(text), public.panda_blocked(), public.panda_flag(bigint) to authenticated;

-- Seuls les messages signalés sont lisibles dans le tableau du fondateur
create or replace view fondateur.panda_signalements as
select p.name as auteur, s.name as signale_par, f.txt as message, to_char(f.at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as quand, public.panda_muted(f.author) as ne_peut_plus_ecrire
from public.panda_flags f join public.panda_players p on p.user_id = f.author join public.panda_players s on s.user_id = f.user_id order by f.at desc;
