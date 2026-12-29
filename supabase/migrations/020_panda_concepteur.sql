-- Bamboo Brigade : panneau du concepteur. Liste des joueurs, ressources, étapes, passe premium, avertissements, bannissements.
-- Le droit d'accès est vérifié ici à chaque appel, sur l'identité Google confirmée : cacher le bouton dans le jeu ne suffirait pas.
-- Les adresses des concepteurs ne sont pas écrites en clair, seulement leur empreinte.
-- Une partie appartient à l'appareil du joueur : le serveur ne la modifie jamais, il dépose des « ordres » que le jeu applique une seule fois.
create table if not exists public.panda_admins (h text primary key);
insert into public.panda_admins values ('5735d5a6b39a9ac273c4c194968d93bc19bd36bb7b50cdd254bd37b974d95ba8'), ('3f180c111fe98b763457238ac8740ae9b7207b8e097471a714604274622de42b') on conflict do nothing;
create table if not exists public.panda_orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  k text not null check (k in ('stage', 'gold', 'jade', 'seal', 'amber', 'warn')),
  v numeric not null default 0, t text check (length(t) <= 300),
  at timestamptz not null default now(), done timestamptz
);
create index if not exists panda_orders_todo on public.panda_orders (user_id, id) where done is null;
-- Séparé de la fiche : effacer ses données en ligne ne lève pas un bannissement
create table if not exists public.panda_marks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  premium boolean not null default false,
  ban_at timestamptz, ban_until timestamptz, ban_why text, pub_was boolean not null default false
);
create table if not exists public.panda_admin_log (
  id bigint generated always as identity primary key,
  who uuid references auth.users (id) on delete set null,
  user_id uuid references auth.users (id) on delete cascade,
  act text not null, v numeric, t text, at timestamptz not null default now()
);
create index if not exists panda_admin_log_user on public.panda_admin_log (user_id, id desc);
alter table public.panda_admins enable row level security;
alter table public.panda_orders enable row level security;
alter table public.panda_marks enable row level security;
alter table public.panda_admin_log enable row level security;
revoke all on public.panda_admins, public.panda_orders, public.panda_marks, public.panda_admin_log from public, anon, authenticated;

create or replace function public.panda_is_admin(u uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.identities i join panda_admins a on a.h = encode(sha256(convert_to(lower(i.identity_data ->> 'email'), 'UTF8')), 'hex')
    where i.user_id = u and i.provider = 'google' and coalesce(i.identity_data ->> 'email_verified', 'false') = 'true');
$$;
create or replace function public.panda_banned(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from panda_marks where user_id = u and ban_at is not null and (ban_until is null or ban_until > now())) $$;

-- ── Bannissement ── un joueur banni n'écrit plus rien en ligne : sauvegarde, fiche, messages, demandes, guilde, attaques
create or replace function public.panda_ban_stop() returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if tg_argv[0] = 'a' then u := new.a; else u := new.user_id; end if;
  if panda_banned(u) then raise exception 'banni' using errcode = '42501'; end if;
  return new;
end $$;
create or replace function public.panda_ban_hide() returns trigger language plpgsql security definer set search_path = public as $$
begin if new.pub and panda_banned(new.user_id) then new.pub := false; end if; return new; end $$;
drop trigger if exists panda_ban on public.panda_saves;
create trigger panda_ban before insert or update on public.panda_saves for each row execute function public.panda_ban_stop('user_id');
drop trigger if exists panda_ban on public.panda_players;
create trigger panda_ban before insert on public.panda_players for each row execute function public.panda_ban_stop('user_id');
drop trigger if exists panda_ban_pub on public.panda_players;
create trigger panda_ban_pub before update of pub on public.panda_players for each row execute function public.panda_ban_hide();
drop trigger if exists panda_ban on public.panda_msgs;
create trigger panda_ban before insert on public.panda_msgs for each row execute function public.panda_ban_stop('a');
drop trigger if exists panda_ban on public.panda_asks;
create trigger panda_ban before insert on public.panda_asks for each row execute function public.panda_ban_stop('a');
drop trigger if exists panda_ban on public.panda_members;
create trigger panda_ban before insert on public.panda_members for each row execute function public.panda_ban_stop('user_id');
drop trigger if exists panda_ban on public.panda_attacks;
create trigger panda_ban before insert on public.panda_attacks for each row execute function public.panda_ban_stop('user_id');
drop trigger if exists panda_ban on public.panda_moves;
create trigger panda_ban before insert on public.panda_moves for each row execute function public.panda_ban_stop('user_id');

-- ── Côté joueur ── ce que l'équipe lui a envoyé, et son état. « adm » allume le bouton des concepteurs
create or replace function public.panda_inbox() returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else jsonb_build_object('adm', panda_is_admin(auth.uid()),
    'premium', (select premium from panda_marks where user_id = auth.uid()),
    'ban', (select jsonb_build_object('why', ban_why, 'until', ban_until) from panda_marks where user_id = auth.uid() and panda_banned(user_id)),
    'l', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'k', k, 'v', v, 't', t) order by id), '[]') from (select * from panda_orders where user_id = auth.uid() and done is null order by id limit 30) x)) end;
$$;
create or replace function public.panda_ack(p_ids bigint[]) returns void language sql security definer set search_path = public as
$$ update panda_orders set done = now() where user_id = auth.uid() and id = any (p_ids) and done is null $$;

-- Un invité qui passe sur un compte Google existant emporte son statut premium et ses envois en attente
do $$ begin
  if to_regprocedure('public.panda_move_in_0(text)') is null then alter function public.panda_move_in(text) rename to panda_move_in_0; end if;
end $$;
create or replace function public.panda_move_in(p_token text) returns boolean language plpgsql security definer set search_path = public as $$
declare g uuid; r boolean;
begin
  select user_id into g from panda_moves where token_hash = md5('panda:' || p_token) and expires_at > now();
  r := panda_move_in_0(p_token);
  if r and g is not null then
    update panda_orders set user_id = auth.uid() where user_id = g and done is null;
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;

-- ── Côté concepteur ──
create or replace function public.panda_adm_list(p_q text, p_f text, p_off int) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not panda_is_admin(auth.uid()) then raise exception 'interdit' using errcode = '42501'; end if;
  return (with j as (
      select x.user_id id, p.name, p.pid, coalesce(p.bot, false) bot, coalesce(p.stage, panda_int(s.data, 'max', 100000)) stage, coalesce(p.rebirths, 0) rebirths,
        greatest(p.scored_at, s.updated_at) seen, u.is_anonymous guest, coalesce(m.premium, false) premium, panda_banned(x.user_id) ban, panda_is_admin(x.user_id) adm,
        (select count(*) from panda_flags where author = x.user_id) flags, b.until
      from (select user_id from panda_players union select user_id from panda_saves) x join auth.users u on u.id = x.user_id
        left join panda_players p on p.user_id = x.user_id left join panda_saves s on s.user_id = x.user_id left join panda_marks m on m.user_id = x.user_id left join panda_bots b on b.user_id = x.user_id),
    k as (select j.*, coalesce(seen > now() - interval '3 minutes', false) or bot and coalesce(until > now(), false) as live from j),
    f as (select * from k where (p_f = 'bots') = bot and (coalesce(p_q, '') = '' or position(lower(p_q) in lower(coalesce(name, ''))) > 0)
        and case p_f when 'live' then live when 'off' then not live when 'ban' then ban when 'flag' then flags > 0 else true end)
    select jsonb_build_object('n', (select count(*) from f), 'tot', (select jsonb_build_object('all', count(*), 'live', count(*) filter (where live), 'day', count(*) filter (where seen > now() - interval '1 day'),
        'week', count(*) filter (where seen > now() - interval '7 days'), 'ban', count(*) filter (where ban)) from k where not bot),
      'l', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'bot', bot, 'stage', stage, 'rebirths', rebirths, 'live', live, 'seen', extract(epoch from seen)::bigint, 'guest', guest, 'premium', premium, 'ban', ban, 'adm', adm, 'flags', flags)
        order by live desc, seen desc nulls last, id), '[]') from (select * from f order by live desc, seen desc nulls last, id limit 30 offset greatest(coalesce(p_off, 0), 0)) y)));
end $$;
create or replace function public.panda_adm_get(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not panda_is_admin(auth.uid()) then raise exception 'interdit' using errcode = '42501'; end if;
  return (select jsonb_build_object('id', u.id, 'name', p.name, 'bot', coalesce(p.bot, false), 'stage', coalesce(p.stage, 0), 'best', coalesce(p.best, 0), 'rebirths', coalesce(p.rebirths, 0), 'guest', u.is_anonymous, 'adm', panda_is_admin(u.id),
      'live', coalesce(greatest(p.scored_at, s.updated_at) > now() - interval '3 minutes', false), 'seen', extract(epoch from greatest(p.scored_at, s.updated_at))::bigint, 'since', extract(epoch from coalesce(p.created_at, u.created_at))::bigint,
      'save', s.user_id is not null, 'jade', panda_int(s.data, 'jade', 2000000000), 'seal', panda_int(s.data, 'seal', 2000000000), 'amber', panda_int(s.data, 'amber', 2000000000),
      'skins', case when jsonb_typeof(s.data -> 'skins') = 'array' then jsonb_array_length(s.data -> 'skins') else 0 end,
      'premium', coalesce(m.premium, false), 'ban', case when panda_banned(u.id) then jsonb_build_object('why', m.ban_why, 'until', m.ban_until, 'at', extract(epoch from m.ban_at)::bigint) end,
      'guild', (select panda_gshow(g) from panda_members x join panda_guilds g on g.id = x.guild_id where x.user_id = u.id),
      'flags', (select coalesce(jsonb_agg(txt order by at desc), '[]') from (select txt, at from panda_flags where author = u.id order by at desc limit 10) f),
      'todo', (select count(*) from panda_orders where user_id = u.id and done is null),
      'log', (select coalesce(jsonb_agg(jsonb_build_object('act', act, 'v', v, 't', t, 'at', extract(epoch from at)::bigint) order by id desc), '[]') from (select * from panda_admin_log where user_id = u.id order by id desc limit 15) l))
    from auth.users u left join panda_players p on p.user_id = u.id left join panda_saves s on s.user_id = u.id left join panda_marks m on m.user_id = u.id
    where u.id = p_id and (p.user_id is not null or s.user_id is not null));
end $$;
-- p_act : stage, gold (heures de récolte), jade, seal, amber, warn, premium (0 ou 1), ban (jours, 0 = définitif), unban
create or replace function public.panda_adm_do(p_id uuid, p_act text, p_v numeric, p_t text) returns text language plpgsql security definer set search_path = public as $$
declare t_ text := nullif(btrim(regexp_replace(coalesce(p_t, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''); v_ numeric := trunc(coalesce(p_v, 0)); top numeric;
begin
  if not panda_is_admin(auth.uid()) then raise exception 'interdit' using errcode = '42501'; end if;
  if length(t_) > 300 then return 'long'; end if;
  if exists (select 1 from panda_players where user_id = p_id and bot) then return 'fictif'; end if;
  if not exists (select 1 from panda_players where user_id = p_id) and not exists (select 1 from panda_saves where user_id = p_id) and not exists (select 1 from panda_marks where user_id = p_id) then return 'inconnu'; end if;
  if p_act in ('stage', 'gold', 'jade', 'seal', 'amber') then
    top := case p_act when 'stage' then 100 when 'gold' then 1000 when 'jade' then 1000000 else 100000 end;
    if v_ = 0 or abs(v_) > top or p_act = 'gold' and v_ < 0 then return 'nombre'; end if;
    insert into panda_orders (user_id, k, v, t) values (p_id, p_act, v_, t_);
  elsif p_act = 'warn' then
    if t_ is null then return 'texte'; end if;
    insert into panda_orders (user_id, k, t) values (p_id, 'warn', t_);
  elsif p_act = 'premium' then
    insert into panda_marks (user_id, premium) values (p_id, v_ > 0) on conflict (user_id) do update set premium = excluded.premium;
  elsif p_act = 'ban' then
    if panda_is_admin(p_id) then return 'concepteur'; end if;
    if t_ is null or length(t_) < 5 then return 'raison'; end if;
    if v_ < 0 or v_ > 3650 then return 'nombre'; end if;
    insert into panda_marks as m (user_id, ban_at, ban_until, ban_why, pub_was)
      values (p_id, now(), case when v_ > 0 then now() + make_interval(days => v_::int) end, t_, coalesce((select pub from panda_players where user_id = p_id), false))
      on conflict (user_id) do update set pub_was = case when panda_banned(p_id) then m.pub_was else excluded.pub_was end, ban_at = excluded.ban_at, ban_until = excluded.ban_until, ban_why = excluded.ban_why;
    update panda_players set pub = false where user_id = p_id;
  elsif p_act = 'unban' then
    update panda_marks set ban_at = null, ban_until = null, ban_why = null where user_id = p_id;
    update panda_players set pub = true where user_id = p_id and (select pub_was from panda_marks where user_id = p_id);
  else return 'action'; end if;
  insert into panda_admin_log (who, user_id, act, v, t) values (auth.uid(), p_id, p_act, v_, t_);
  return 'ok';
end $$;

revoke all on function public.panda_is_admin(uuid), public.panda_banned(uuid), public.panda_ban_stop(), public.panda_ban_hide(), public.panda_move_in_0(text) from public, anon, authenticated;
revoke all on function public.panda_inbox(), public.panda_ack(bigint[]), public.panda_move_in(text), public.panda_adm_list(text, text, int), public.panda_adm_get(uuid), public.panda_adm_do(uuid, text, numeric, text) from public, anon;
grant execute on function public.panda_inbox(), public.panda_ack(bigint[]), public.panda_move_in(text), public.panda_adm_list(text, text, int), public.panda_adm_get(uuid), public.panda_adm_do(uuid, text, numeric, text) to authenticated;
