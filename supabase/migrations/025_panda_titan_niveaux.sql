-- Bamboo Brigade : le Titan a un niveau et de vrais points de vie. Il reste blessé entre les essais de toute la guilde ;
-- vaincu, il revient plus fort. Le niveau de guilde suit les Titans vaincus, et un classement des guildes remplace le duel de 24 heures.
-- Rien n'est effacé : les chasses en cours se terminent avec leurs points, et leurs cadeaux restent dus.
alter table public.panda_guilds add column if not exists tkills int not null default 0;   -- Titans vaincus : niveau de guilde = 1 + tkills
alter table public.panda_guilds add column if not exists tbest int not null default 0;    -- plus haut niveau de Titan vaincu : le classement
alter table public.panda_members add column if not exists tref int not null default 0;    -- dégâts d'un essai sans aucune adresse

create table if not exists public.panda_gt (
  id bigint generated always as identity primary key,
  guild_id bigint not null references public.panda_guilds (id) on delete cascade,
  lv int not null, hp bigint not null, dealt bigint not null default 0,
  at timestamptz not null default now(), done timestamptz, won boolean not null default false
);
create unique index if not exists panda_gt_open_one on public.panda_gt (guild_id) where done is null;
-- Une ligne par membre : les cadeaux sont pour toute la guilde. since = dégâts déjà faits à son arrivée
create table if not exists public.panda_gt_m (
  gt_id bigint not null references public.panda_gt (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  since bigint not null default 0, dmg bigint not null default 0, n int not null default 0,
  primary key (gt_id, user_id)
);
create index if not exists panda_gt_m_user on public.panda_gt_m (user_id, gt_id desc);
create table if not exists public.panda_gt_hits (
  id bigint generated always as identity primary key,
  gt_id bigint not null references public.panda_gt (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  dmg bigint not null, kill boolean not null default false, at timestamptz not null default now()
);
create index if not exists panda_gt_hits_gt on public.panda_gt_hits (gt_id, id desc);
-- Les essais du jour suivent le joueur, même s'il change de guilde
create table if not exists public.panda_gt_day (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day date not null, n int not null default 0, start_at timestamptz, guild_id bigint
);
alter table public.panda_gt enable row level security;
alter table public.panda_gt_m enable row level security;
alter table public.panda_gt_hits enable row level security;
alter table public.panda_gt_day enable row level security;
revoke all on public.panda_gt, public.panda_gt_m, public.panda_gt_hits, public.panda_gt_day from public, anon, authenticated;
drop trigger if exists panda_ban on public.panda_gt_hits;
create trigger panda_ban before insert on public.panda_gt_hits for each row execute function public.panda_ban_stop('user_id');

-- Échelle : 60 000 points de vie au niveau 1, puis 10 % de plus par niveau (la même que src/js/46-titan.js)
create or replace function public.panda_gt_hp(l int) returns bigint language sql immutable set search_path = public as
$$ select round(60000 * power(1.1::numeric, greatest(least(l, 300), 1) - 1))::bigint $$;
create or replace function public.panda_gt_lv(x numeric) returns int language sql immutable set search_path = public as
$$ select greatest(1, ceil(1 + ln(greatest(x, 1) / 60000) / ln(1.1::numeric)))::int $$;
create or replace function public.panda_day() returns date language sql stable set search_path = public as $$ select (now() at time zone 'Europe/Brussels')::date $$;

-- Premier Titan d'une guilde : 6 essais du plus fort, plus 3 essais de chacun des autres
create or replace function public.panda_gt_place(g bigint) returns int language sql stable security definer set search_path = public as
$$ select panda_gt_lv(coalesce(max(tref), 0) * 3 + coalesce(sum(tref), 0) * 3) from panda_members where guild_id = g $$;
create or replace function public.panda_gt_open(g bigint, l int) returns void language plpgsql security definer set search_path = public as $$
declare i bigint;
begin
  insert into panda_gt (guild_id, lv, hp) values (g, least(l, 300), panda_gt_hp(l)) returning id into i;
  insert into panda_gt_m (gt_id, user_id) select i, user_id from panda_members where guild_id = g;
end $$;

-- Le Titan en cours, sous verrou. Il s'enfuit après 7 jours et revient à un niveau que la guilde peut battre
create or replace function public.panda_gt_cur(g bigint) returns panda_gt language plpgsql security definer set search_path = public as $$
declare t panda_gt; l int;
begin
  perform 1 from panda_guilds where id = g for update;
  if not found then return null; end if;
  select * into t from panda_gt where guild_id = g and done is null for update;
  if found and t.at > now() - interval '7 days' then return t; end if;
  if found then
    update panda_gt set done = now() where id = t.id;
    l := case when t.dealt > 0 then panda_gt_lv(t.dealt * .6) - 1 else panda_gt_place(g) end;
    l := greatest(1, least(t.lv - 1, l));
  else l := panda_gt_place(g); end if;
  perform panda_gt_open(g, l);
  select * into t from panda_gt where guild_id = g and done is null;
  return t;
end $$;

-- Un coup : jamais plus que ce qui reste. Vaincu, le Titan laisse la place au suivant, plus fort, hors de portée d'un seul essai
create or replace function public.panda_gt_strike(g bigint, u uuid, d bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare t panda_gt := panda_gt_cur(g); x bigint; k boolean;
begin
  if t.id is null then return '{"no":"guilde"}'; end if;
  x := least(greatest(d, 0), t.hp - t.dealt); k := x > 0 and t.dealt + x >= t.hp;
  insert into panda_gt_m (gt_id, user_id, since, dmg, n) values (t.id, u, t.dealt, x, 1)
    on conflict (gt_id, user_id) do update set dmg = panda_gt_m.dmg + excluded.dmg, n = panda_gt_m.n + 1;
  insert into panda_gt_hits (gt_id, user_id, dmg, kill) values (t.id, u, x, k);
  update panda_gt set dealt = dealt + x, done = case when k then now() end, won = k where id = t.id;
  if k then
    update panda_guilds set tkills = tkills + 1, tbest = greatest(tbest, t.lv) where id = g;
    perform panda_gt_open(g, greatest(t.lv + 1, (select panda_gt_lv(max(tref) * 6) from panda_members where guild_id = g)));
  end if;
  return jsonb_build_object('id', t.id, 'lv', t.lv, 'hp', t.hp, 'dealt', t.dealt + x, 'dmg', x, 'kill', k);
end $$;

create or replace function public.panda_gt_go() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m panda_members; t panda_gt; k panda_gt_day; e jsonb;
begin
  select * into m from panda_members where user_id = u;
  if not found or panda_banned(u) then return '{"no":"guilde"}'; end if;
  select panda_team(data, null) into e from panda_saves where user_id = u;
  if e is null or jsonb_array_length(e) = 0 then return '{"no":"equipe"}'; end if;
  insert into panda_gt_day (user_id, day) values (u, panda_day()) on conflict (user_id) do nothing;
  select * into k from panda_gt_day where user_id = u for update;
  if k.day = panda_day() and k.n >= 3 then return '{"no":"essais"}'; end if;
  update panda_members set tref = panda_titan_ref(e), force = panda_force(e) where user_id = u;
  t := panda_gt_cur(m.guild_id);
  update panda_gt_day set n = case when day = panda_day() then n else 0 end + 1, day = panda_day(), start_at = now(), guild_id = m.guild_id where user_id = u returning * into k;
  return jsonb_build_object('id', t.id, 'lv', t.lv, 'hp', t.hp, 'dealt', t.dealt, 'try', k.n);
end $$;

-- Un essai finit. Borne : au plus 6 fois les dégâts d'un essai sans adresse, à proportion du temps passé à frapper
create or replace function public.panda_gt_hit(p_dmg bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); k panda_gt_day; e jsonb;
begin
  select * into k from panda_gt_day where user_id = u and start_at is not null for update;
  if not found then return '{"no":"fini"}'; end if;
  update panda_gt_day set start_at = null where user_id = u;
  if k.start_at < now() - interval '15 minutes' then return '{"no":"temps"}'; end if;
  if not exists (select 1 from panda_members where user_id = u and guild_id = k.guild_id) then return '{"no":"guilde"}'; end if;
  select panda_team(data, null) into e from panda_saves where user_id = u;
  if e is null then return '{"no":"equipe"}'; end if;
  return panda_gt_strike(k.guild_id, u, least(greatest(coalesce(p_dmg, 0), 0), (panda_titan_ref(e) * 6 * least(1, extract(epoch from now() - k.start_at) / 30 + .1))::bigint));
end $$;

-- Classement : plus haut Titan vaincu, puis dégâts sur le Titan en cours
create or replace function public.panda_gt_rank() returns table (id bigint, pos int, best int, lv int, dealt bigint, bot boolean, n int) language sql stable security definer set search_path = public as $$
  select g.id, (row_number() over (order by g.tbest desc, coalesce(t.dealt, 0) desc, g.id))::int, g.tbest, coalesce(t.lv, 0), coalesce(t.dealt, 0), m.bot, m.n
  from panda_guilds g join lateral (select bool_and(p.bot) bot, count(*)::int n from panda_members x join panda_players p using (user_id) where x.guild_id = g.id) m on m.n > 0
    left join panda_gt t on t.guild_id = g.id and t.done is null
$$;
create or replace function public.panda_guild_top() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('pos', r.pos, 'name', panda_gshow(g), 'flag', g.flag, 'bot', r.bot, 'n', r.n, 'best', r.best, 'lv', r.lv, 'level', 1 + g.tkills,
    'me', g.id = (select guild_id from panda_members where user_id = auth.uid())) order by r.pos), '[]')
  from panda_gt_rank() r join panda_guilds g using (id) where r.pos <= 50 or g.id = (select guild_id from panda_members where user_id = auth.uid())
$$;

create or replace function public.panda_gt_json(u uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare m panda_members; t panda_gt; k panda_gt_day; r jsonb := '{}'; a record; me record;
begin
  select * into m from panda_members where user_id = u;
  if found then
    t := panda_gt_cur(m.guild_id);
    insert into panda_gt_m (gt_id, user_id, since) values (t.id, u, t.dealt) on conflict do nothing;
    select * into k from panda_gt_day where user_id = u and day = panda_day();
    select x.*, (count(*) over ())::int total into me from (select * from panda_gt_rank()) x order by x.id = m.guild_id desc limit 1;
    select q.best, q.lv, q.bot, g.flag, panda_gshow(g) nom into a from panda_gt_rank() q join panda_guilds g using (id) where q.pos = me.pos - 1;
    r := jsonb_build_object('gt', jsonb_build_object('id', t.id, 'lv', t.lv, 'hp', t.hp, 'dealt', t.dealt, 'left', greatest(extract(epoch from t.at + interval '7 days' - now()), 0)::int,
      'weak', (floor(extract(epoch from now()) / 86400)::bigint % 5)::int, 'used', coalesce(k.n, 0), 'pos', me.pos, 'total', me.total,
      'next', case when a.nom is null then null else jsonb_build_object('name', a.nom, 'flag', a.flag, 'bot', a.bot, 'best', a.best, 'lv', a.lv) end,
      'tops', (select coalesce(jsonb_agg(jsonb_build_object('name', panda_pname(p), 'bot', p.bot, 'me', p.user_id = u, 'dmg', x.dmg, 'n', x.n) order by x.dmg desc, p.name), '[]')
        from panda_gt_m x join panda_players p using (user_id) where x.gt_id = t.id and x.n > 0),
      'log', (select coalesce(jsonb_agg(jsonb_build_object('name', panda_pname(p), 'bot', p.bot, 'dmg', x.dmg, 'ago', extract(epoch from now() - x.at)::int) order by x.id desc), '[]')
        from (select * from panda_gt_hits where gt_id = t.id order by id desc limit 6) x join panda_players p on p.user_id = x.user_id)));
  end if;
  -- Cadeaux dus : les Titans qu'il a connus. Arrivé en route sans avoir frappé, on ne reçoit rien
  return r || jsonb_build_object('titans', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'lv', x.lv, 'hp', x.hp, 'dealt', x.dealt, 'won', x.won, 'done', x.done is not null, 'mine', x.dmg,
      'since', case when x.since > 0 and x.dmg = 0 then x.hp else x.since end) order by x.id), '[]')
    from (select q.*, z.dmg, z.since from panda_gt_m z join panda_gt q on q.id = z.gt_id where z.user_id = u and q.at > now() - interval '37 days'
      and (q.done is not null or q.guild_id = m.guild_id) order by q.id desc limit 30) x));
end $$;

create or replace function public.panda_guild() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m panda_members; g panda_guilds; t jsonb; r jsonb; z jsonb;
begin
  perform panda_tick();
  select * into m from panda_members where user_id = u;
  if found then
    select panda_team(data, null) into t from panda_saves where user_id = u;
    if t is not null and jsonb_array_length(t) > 0 then
      update panda_members set force = panda_force(t), tref = panda_titan_ref(t), def = coalesce(def, t) where user_id = u returning * into m;
    end if;
    perform panda_guild_tidy(m.guild_id);
    z := panda_gt_json(u);
    select * into m from panda_members where user_id = u;
    select * into g from panda_guilds where id = m.guild_id;
    r := jsonb_build_object('guild', jsonb_build_object('code', g.code, 'name', panda_gshow(g), 'flag', g.flag, 'open', g.open, 'trophies', g.trophies, 'wins', g.wins, 'level', 1 + g.tkills, 'best', g.tbest,
      'force', panda_guild_force(g.id), 'chief', m.chief, 'members', (select jsonb_agg(jsonb_build_object('code', p.pid, 'name', panda_pname(p), 'bot', p.bot, 'on', p.scored_at > now() - interval '3 minutes', 'force', x.force, 'chief', x.chief, 'me', p.user_id = u) order by x.chief desc, x.force desc, p.name)
        from panda_members x join panda_players p on p.user_id = x.user_id where x.guild_id = g.id)), 'def', m.def);
  else z := panda_gt_json(u); end if;
  return coalesce(r, '{}') || panda_titan_json(u) || z || '{"done":[]}';
end $$;

-- Les vieilles pages encore ouvertes : la chasse de 24 heures n'existe plus
create or replace function public.panda_titan_start() returns text language sql security definer set search_path = public as $$ select 'encours' $$;
create or replace function public.panda_titan_go() returns jsonb language sql security definer set search_path = public as $$ select '{"no":"fini"}'::jsonb $$;
create or replace function public.panda_titan_hit(p_dmg int) returns jsonb language sql security definer set search_path = public as $$ select '{"no":"fini"}'::jsonb $$;

-- Les joueurs fictifs chassent aussi : même calcul de séances qu'avant, seules les parties 2 et 3 changent
create or replace function public.panda_tick_do() returns int language plpgsql security definer set search_path = public as $$
declare t0 timestamptz; dt real; hr int := extract(hour from now() at time zone 'Europe/Brussels'); day real;  m record; n_ int := 0;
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
  update panda_members x set force = panda_force(p.team), def = p.team, tref = panda_titan_ref(p.team) from panda_players p where p.user_id = x.user_id and p.bot and x.def is distinct from p.team;
  -- 2. Le Titan : les membres fictifs jouent un ou deux essais dans la journée, avec une adresse moyenne
  for m in select x.user_id, x.guild_id, x.tref, k.n, k.day from panda_members x join panda_bots b using (user_id) left join panda_gt_day k using (user_id)
      where (k.day is null or k.day < panda_day() or k.n < 2) and random() < dt * 1.6 / 900 order by x.guild_id limit 40 loop
    n_ := n_ + 1;
    insert into panda_gt_day (user_id, day, n) values (m.user_id, panda_day(), 1) on conflict (user_id) do update set n = case when panda_gt_day.day = excluded.day then panda_gt_day.n + 1 else 1 end, day = excluded.day;
    perform panda_gt_strike(m.guild_id, m.user_id, (m.tref * (.9 + random() * 1.2))::bigint);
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
  delete from panda_gt_m where user_id = auth.uid();
  delete from panda_gt_hits where user_id = auth.uid();
  delete from panda_gt_day where user_id = auth.uid();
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
    update panda_gt_m k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_gt_m x where x.gt_id = k.gt_id and x.user_id = auth.uid());
    update panda_gt_hits set user_id = auth.uid() where user_id = g;
    update panda_gt_day k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_gt_day x where x.user_id = auth.uid());
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;

-- Mise en route : force de frappe de chacun, chasses en cours closes avec leurs points
update public.panda_members set tref = public.panda_titan_ref(coalesce(def, '[]'));
update public.panda_wars set ends = now() where win is null and ends > now();
do $$ declare g bigint; begin for g in select id from public.panda_guilds loop perform public.panda_war_close(g); end loop; end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'panda\_gt\_%' or p.proname in ('panda_guild_top', 'panda_day')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.panda_gt_go(), public.panda_gt_hit(bigint), public.panda_guild_top() to authenticated;
