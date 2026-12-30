-- Bamboo Brigade : la Chasse au Titan remplace la guerre de territoire.
-- Deux guildes de force proche frappent le même géant de pierre pendant 24 heures. Chaque membre a 3 essais de 30 secondes,
-- on garde son meilleur, et le score d'une guilde additionne ses meilleurs membres (10 au plus, autant des deux côtés).
-- Le combat se joue sur le téléphone : le serveur borne le résultat selon la force lue dans la sauvegarde.
-- Rien n'est effacé : les anciennes guerres restent en base, celles en cours se terminent tout de suite avec leurs points.
alter table public.panda_wars add column if not exists titan boolean not null default false;
alter table public.panda_wars add column if not exists weak int not null default 0;     -- famille d'armes qui fait plus mal
alter table public.panda_wars add column if not exists top int not null default 10;      -- nombre de membres comptés
alter table public.panda_wars add column if not exists ga int not null default 1;        -- dégâts pour briser toute l'armure, guilde a
alter table public.panda_wars add column if not exists gb int not null default 1;
update public.panda_wars set ends = now() where win is null and ends > now() and not titan;

-- Une ligne par membre présent au départ, même s'il n'attaque pas : les cadeaux sont pour toute la guilde
create table if not exists public.panda_titan (
  war_id bigint not null references public.panda_wars (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  side int not null,
  best int not null default 0,
  tries int not null default 0,
  start_at timestamptz,        -- essai en cours
  primary key (war_id, user_id)
);
create index if not exists panda_titan_user on public.panda_titan (user_id, war_id desc);
create table if not exists public.panda_titan_hits (
  id bigint generated always as identity primary key,
  war_id bigint not null references public.panda_wars (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  side int not null, dmg int not null, at timestamptz not null default now()
);
create index if not exists panda_titan_hits_war on public.panda_titan_hits (war_id, id desc);
alter table public.panda_titan enable row level security;
alter table public.panda_titan_hits enable row level security;
revoke all on public.panda_titan, public.panda_titan_hits from public, anon, authenticated;
drop trigger if exists panda_ban on public.panda_titan_hits;
create trigger panda_ban before insert on public.panda_titan_hits for each row execute function public.panda_ban_stop('user_id');

-- Dégâts d'un essai sans aucune adresse : la même échelle que src/js/46-titan.js (10 fois la puissance des pandas)
create or replace function public.panda_titan_ref(t jsonb) returns int language sql immutable set search_path = public as
$$ select coalesce(sum(panda_pow((e ->> 'l')::int)), 0)::int * 10 from jsonb_array_elements(t) e $$;
create or replace function public.panda_titan_goal(p_force int, n int) returns int language sql immutable set search_path = public as
$$ select greatest(panda_pow(greatest(p_force - 10, 0)) * 40 * 2 * greatest(n, 1), 1) $$;

create or replace function public.panda_titan_open(g bigint, o bigint) returns void language plpgsql security definer set search_path = public as $$
declare na int; nb int; tp int; w bigint; fa int := panda_guild_force(g); fb int;
begin
  select count(*) into na from panda_members where guild_id = g; select count(*) into nb from panda_members where guild_id = o;
  tp := greatest(least(10, na, case when o is null then 10 else nb end), 1); fb := case when o is null then fa else panda_guild_force(o) end;
  insert into panda_wars (a, b, npc, k, na, nb, titan, weak, top, ga, gb, f, ends) values (g, o, o is null, 1, na, nb, true,
    (floor(extract(epoch from now()) / 86400)::bigint % 5)::int, tp, panda_titan_goal(fa, tp), panda_titan_goal(fb, tp),
    (select jsonb_object_agg(user_id, force) from panda_members where guild_id in (g, o)), now() + interval '24 hours') returning id into w;
  insert into panda_titan (war_id, user_id, side) select w, user_id, case when guild_id = g then 0 else 1 end from panda_members where guild_id in (g, o);
end $$;

-- Vieux Bambou, personnage du jeu : son score monte pendant 20 heures jusqu'à un peu plus de la moitié de l'armure
create or replace function public.panda_titan_npc(w panda_wars) returns int language sql stable set search_path = public as
$$ select (w.gb * .55 * least(extract(epoch from least(now(), w.ends) - w.starts) / 72000, 1))::int $$;

create or replace function public.panda_titan_sum(p_war bigint) returns void language sql security definer set search_path = public as $$
  update panda_wars w set pa = (select coalesce(sum(best), 0) from (select best from panda_titan where war_id = w.id and side = 0 order by best desc limit w.top) x),
    pb = case when w.npc then 0 else (select coalesce(sum(best), 0) from (select best from panda_titan where war_id = w.id and side = 1 order by best desc limit w.top) x) end where w.id = p_war;
$$;

-- Fin d'une chasse : comme avant, une seule fois et sous verrou
create or replace function public.panda_war_close(g bigint) returns void language plpgsql security definer set search_path = public as $$
declare w panda_wars; r int;
begin
  for w in select * from panda_wars where (a = g or b = g) and win is null and ends <= now() for update loop
    if w.titan and w.npc then w.pb := panda_titan_npc(w); end if;
    r := case when w.pa > w.pb then 0 when w.pb > w.pa then 1 else 2 end;
    update panda_wars set win = r, pb = w.pb where id = w.id;
    update panda_guilds set trophies = greatest(trophies + case when r = 0 then case when w.npc then 10 else 25 end when r = 1 and not w.npc then -10 else 0 end, 0), wins = wins + (r = 0)::int where id = w.a;
    update panda_guilds set trophies = greatest(trophies + case when r = 1 then 25 when r = 0 then -10 else 0 end, 0), wins = wins + (r = 1)::int where id = w.b;
  end loop;
end $$;

-- N'importe quel membre lance la chasse. L'adversaire est la guilde libre la plus proche ; personne de libre : Vieux Bambou
create or replace function public.panda_titan_start() returns text language plpgsql security definer set search_path = public as $$
declare m panda_members; o bigint;
begin
  select * into m from panda_members where user_id = auth.uid();
  if not found then return 'guilde'; end if;
  if panda_banned(m.user_id) then return 'guilde'; end if;
  select id into o from panda_rivals_of(m.guild_id) limit 1;
  perform 1 from panda_guilds where id in (m.guild_id, o) order by id for update;
  perform panda_war_close(m.guild_id);
  if exists (select 1 from panda_wars where (a = m.guild_id or b = m.guild_id) and win is null) then return 'encours'; end if;
  if o is not null then
    perform panda_war_close(o);
    if exists (select 1 from panda_wars where (a = o or b = o) and win is null) then o := null; end if;
  end if;
  perform panda_titan_open(m.guild_id, o);
  return 'ok';
end $$;

-- Un essai commence : il est compté tout de suite
create or replace function public.panda_titan_go() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); w panda_wars; h panda_titan; t jsonb;
begin
  select q.* into w from panda_wars q join panda_members m on (q.a = m.guild_id or q.b = m.guild_id) where m.user_id = u and q.titan and q.win is null and q.ends > now() order by q.id desc limit 1;
  if not found then return '{"no":"fini"}'; end if;
  select * into h from panda_titan where war_id = w.id and user_id = u for update;
  if not found then return '{"no":"arrive"}'; end if;
  if h.tries >= 3 then return '{"no":"essais"}'; end if;
  select panda_team(data, null) into t from panda_saves where user_id = u;
  if t is null or jsonb_array_length(t) = 0 then return '{"no":"equipe"}'; end if;
  update panda_titan set tries = tries + 1, start_at = now() where war_id = w.id and user_id = u;
  return jsonb_build_object('id', w.id, 'try', h.tries + 1, 'best', h.best);
end $$;

-- Un essai finit. Borne : au plus 6 fois les dégâts d'un essai sans adresse, à proportion du temps passé à frapper
create or replace function public.panda_titan_hit(p_dmg int) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); w panda_wars; h panda_titan; t jsonb; x int; d int;
begin
  select q.* into h from panda_titan q where q.user_id = u and q.start_at is not null order by q.war_id desc limit 1 for update;
  if not found then return '{"no":"fini"}'; end if;
  update panda_titan set start_at = null where war_id = h.war_id and user_id = u;
  if h.start_at < now() - interval '15 minutes' then return '{"no":"temps"}'; end if;
  select * into w from panda_wars where id = h.war_id for update;
  -- Deux minutes de grâce pour un essai commencé juste avant la fin
  if w.win is not null or w.ends < now() - interval '2 minutes' then return '{"no":"fini"}'; end if;
  select panda_team(data, null) into t from panda_saves where user_id = u;
  if t is null then return '{"no":"equipe"}'; end if;
  -- L'adversaire a été choisi selon la force au départ : un bond de force pendant la chasse ne compte pas
  x := panda_force(t) - coalesce((w.f ->> u::text)::int, 0) - 6;
  if x > 0 and w.f ? u::text then select jsonb_agg(e || jsonb_build_object('l', greatest((e ->> 'l')::int - x, 0)) order by i) into t from jsonb_array_elements(t) with ordinality z (e, i); end if;
  d := least(greatest(coalesce(p_dmg, 0), 0), (panda_titan_ref(t) * 6 * least(1, extract(epoch from now() - h.start_at) / 30 + .1))::int);
  insert into panda_titan_hits (war_id, user_id, side, dmg) values (w.id, u, h.side, d);
  update panda_titan set best = greatest(best, d) where war_id = w.id and user_id = u;
  perform panda_titan_sum(w.id);
  select * into w from panda_wars where id = w.id;
  return jsonb_build_object('dmg', d, 'best', greatest(h.best, d), 'record', d > h.best, 'pts', case h.side when 0 then w.pa else w.pb end, 'foe_pts', case when h.side = 1 then w.pa when w.npc then panda_titan_npc(w) else w.pb end);
end $$;

-- Tout ce que l'écran de guilde et l'arrivée dans le jeu ont besoin de savoir
create or replace function public.panda_titan_json(u uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w panda_wars; m panda_members; h panda_titan; f panda_guilds; s int; r jsonb := '{}';
begin
  select * into m from panda_members where user_id = u;
  if found then
    select * into w from panda_wars where (a = m.guild_id or b = m.guild_id) and titan and win is null order by id desc limit 1;
    if found then
      s := case when w.a = m.guild_id then 0 else 1 end;
      select * into f from panda_guilds where id = case s when 0 then w.b else w.a end;
      select * into h from panda_titan where war_id = w.id and user_id = u;
      r := jsonb_build_object('titan', jsonb_build_object('id', w.id, 'left', greatest(extract(epoch from w.ends - now()), 0)::int, 'npc', w.npc, 'weak', w.weak, 'top', w.top,
        'goal', case s when 0 then w.ga else w.gb end, 'foe_goal', case s when 0 then w.gb else w.ga end,
        'pts', case s when 0 then w.pa else w.pb end, 'foe_pts', case when s = 1 then w.pa when w.npc then panda_titan_npc(w) else w.pb end,
        'late', h.user_id is null, 'best', coalesce(h.best, 0), 'used', coalesce(h.tries, 0),
        'foe', case when f.id is null then null else jsonb_build_object('code', f.code, 'name', panda_gshow(f), 'flag', f.flag, 'bot', (select bool_and(p.bot) from panda_members y join panda_players p using (user_id) where y.guild_id = f.id)) end,
        'tops', (select coalesce(jsonb_agg(jsonb_build_object('name', panda_pname(p), 'bot', p.bot, 'me', p.user_id = u, 'best', x.best, 'n', x.tries) order by x.best desc, x.tries desc, p.name), '[]')
          from panda_titan x join panda_players p using (user_id) where x.war_id = w.id and x.side = s),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('name', panda_pname(p), 'bot', p.bot, 'us', x.side = s, 'dmg', x.dmg, 'ago', extract(epoch from now() - x.at)::int) order by x.id desc), '[]')
          from (select * from panda_titan_hits where war_id = w.id order by id desc limit 8) x join panda_players p on p.user_id = x.user_id)));
    end if;
  end if;
  -- Les chasses finies auxquelles il avait droit : cadeaux de l'armure et prix de la fin
  return r || jsonb_build_object('chasses', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'npc', x.npc, 'win', x.win = x.side, 'draw', x.win = 2, 'played', x.best > 0,
      'pts', case x.side when 0 then x.pa else x.pb end, 'foe_pts', case x.side when 0 then x.pb else x.pa end, 'goal', case x.side when 0 then x.ga else x.gb end) order by x.id), '[]')
    from (select q.*, k.side, k.best from panda_titan k join panda_wars q on q.id = k.war_id where k.user_id = u and q.win is not null and q.ends > now() - interval '30 days' order by q.id desc limit 5) x));
end $$;

create or replace function public.panda_guild() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m panda_members; g panda_guilds; t jsonb; r jsonb;
begin
  perform panda_tick();
  select * into m from panda_members where user_id = u;
  if found then
    select panda_team(data, null) into t from panda_saves where user_id = u;
    if t is not null and jsonb_array_length(t) > 0 then
      update panda_members set force = panda_force(t), def = coalesce(def, t) where user_id = u returning * into m;
    end if;
    perform panda_war_close(m.guild_id); perform panda_guild_tidy(m.guild_id);
    select * into m from panda_members where user_id = u;
    select * into g from panda_guilds where id = m.guild_id;
    r := jsonb_build_object('guild', jsonb_build_object('code', g.code, 'name', panda_gshow(g), 'flag', g.flag, 'open', g.open, 'trophies', g.trophies, 'wins', g.wins,
      'force', panda_guild_force(g.id), 'chief', m.chief, 'members', (select jsonb_agg(jsonb_build_object('code', p.pid, 'name', panda_pname(p), 'bot', p.bot, 'on', p.scored_at > now() - interval '3 minutes', 'force', x.force, 'chief', x.chief, 'me', p.user_id = u) order by x.chief desc, x.force desc, p.name)
        from panda_members x join panda_players p on p.user_id = x.user_id where x.guild_id = g.id)), 'def', m.def);
  end if;
  return coalesce(r, '{}') || panda_titan_json(u) || '{"done":[]}';
end $$;

-- Les vieilles pages encore ouvertes : la guerre de territoire n'existe plus
create or replace function public.panda_war_start(p_code text) returns text language sql security definer set search_path = public as $$ select 'encours' $$;
create or replace function public.panda_attack(p_zone int, p_n int, p_order int[]) returns jsonb language sql security definer set search_path = public as $$ select '{"no":"fini"}'::jsonb $$;

-- Les joueurs fictifs chassent aussi : même calcul de séances qu'avant, seules les parties 2 et 3 changent
create or replace function public.panda_tick_do() returns int language plpgsql security definer set search_path = public as $$
declare t0 timestamptz; dt real; hr int := extract(hour from now() at time zone 'Europe/Brussels'); day real; q record; w panda_wars; m record; z bigint; n_ int := 0; d int;
begin
  if not pg_try_advisory_xact_lock(740018) then return 0; end if;
  select at into t0 from panda_ticks;
  if t0 is null or t0 > now() - interval '40 seconds' then return 0; end if;
  dt := least(extract(epoch from now() - t0) / 60, 1440); update panda_ticks set at = now();
  day := case when hr < 6 then .15 when hr < 9 then .8 when hr < 17 then 1 when hr < 23 then 1.8 else .7 end;
  -- 1. Séances et progrès
  with s as (select b.*, p.stage, case when p.week = panda_week() then p.wave else 0 end w0,
        case when b.until > t0 and dt < 30 then dt when dt >= 30 then dt * b.act * 2 * random() else 0 end mins,
        b.until <= now() and random() < b.act * day * least(dt, 30) / 17 go
      from panda_bots b join panda_players p using (user_id)),
    v as (select *, greatest(3, (stage * goal)::int) top, stage + floor(mins / (10 + stage * .8) + random() * (mins > 0)::int * .9)::int st from s where mins > 0 or go),
    x as (update panda_bots b set until = now() + (5 + random() * 25) * interval '1 minute' from v where v.go and b.user_id = v.user_id)
  update panda_players p set stage = least(v.st, 400), rebirths = v.st / 60, team = panda_bot_team(v.n, v.st), lead = panda_bot_lead(panda_bot_team(v.n, v.st)),
      week = panda_week(), wave = c.wv, best = greatest(p.best, c.wv), scored_at = case when v.go or dt < 30 then now() else now() - random() * least(dt, 600) * interval '1 minute' end
    from v, lateral (select case when v.mins = 0 then v.w0 when v.w0 = 0 then greatest(1, (v.top * .85)::int) else least(greatest(v.top, v.w0), v.w0 + floor(v.mins * .12 + random())::int) end wv) c where p.user_id = v.user_id;
  update panda_members x set force = panda_force(p.team), def = p.team from panda_players p where p.user_id = x.user_id and p.bot and x.def is distinct from p.team;
  -- 2. Chasses : les membres fictifs jouent un ou deux essais dans la journée, avec une adresse moyenne
  for w in select * from panda_wars where titan and win is null and ends > now() and exists (select 1 from panda_titan k join panda_bots using (user_id) where k.war_id = panda_wars.id) for update skip locked loop
    for m in select k.user_id, k.side, x.def from panda_titan k join panda_bots b using (user_id) join panda_members x using (user_id) where k.war_id = w.id and k.tries < 2 and random() < dt * 1.6 / 900 order by random() limit 12 loop
      exit when n_ >= 40;
      d := (panda_titan_ref(m.def) * (.9 + random() * 1.2))::int; n_ := n_ + 1;
      insert into panda_titan_hits (war_id, user_id, side, dmg) values (w.id, m.user_id, m.side, d);
      update panda_titan set tries = tries + 1, best = greatest(best, d) where war_id = w.id and user_id = m.user_id;
    end loop;
    perform panda_titan_sum(w.id);
  end loop;
  -- 3. Fin des chasses, puis nouvelles chasses entre guildes dont le chef est fictif
  for q in select x.guild_id g from panda_members x join panda_bots using (user_id) where x.chief order by random() loop
    perform panda_war_close(q.g);
    continue when random() > dt / 90 or exists (select 1 from panda_wars where (a = q.g or b = q.g) and win is null);
    z := null;
    select r_.id into z from panda_rivals_of(q.g) r_ join panda_members y on y.guild_id = r_.id and y.chief join panda_bots b on b.user_id = y.user_id
      where not exists (select 1 from panda_wars where (a = r_.id or b = r_.id) and win is null) order by random() limit 1;
    if z is not null then perform 1 from panda_guilds where id in (q.g, z) order by id for update; perform panda_titan_open(q.g, z); end if;
  end loop;
  return n_;
end $$;

-- Effacer ses données, ou changer de compte : les essais du Titan suivent la même règle que le reste
create or replace function public.panda_forget() returns void language sql security definer set search_path = public as $$
  delete from panda_saves where user_id = auth.uid();
  delete from panda_players where user_id = auth.uid();
  delete from panda_moves where user_id = auth.uid();
  delete from panda_avis where user_id = auth.uid();
  delete from panda_titan where user_id = auth.uid();
  delete from panda_titan_hits where user_id = auth.uid();
$$;
create or replace function public.panda_move_in(p_token text) returns boolean language plpgsql security definer set search_path = public as $$
declare g uuid; r boolean;
begin
  select user_id into g from panda_moves where token_hash = md5('panda:' || p_token) and expires_at > now();
  r := panda_move_in_0(p_token);
  if r and g is not null then
    update panda_orders set user_id = auth.uid() where user_id = g and done is null;
    update panda_avis set user_id = auth.uid() where user_id = g;
    update panda_titan k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_titan x where x.war_id = k.war_id and x.user_id = auth.uid());
    update panda_titan_hits set user_id = auth.uid() where user_id = g;
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('panda_titan_ref', 'panda_titan_goal', 'panda_titan_open', 'panda_titan_npc', 'panda_titan_sum', 'panda_titan_start', 'panda_titan_go', 'panda_titan_hit', 'panda_titan_json') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.panda_titan_start(), public.panda_titan_go(), public.panda_titan_hit(int) to authenticated;
