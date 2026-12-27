-- Panda Boum : guildes et guerre de territoire.
-- Deux guildes de force proche s'affrontent pendant 24 heures. Chaque guilde défend 5 zones avec les équipes
-- enregistrées de ses membres. Le téléphone n'envoie que son choix (zone et ordre des pandas) : c'est le serveur
-- qui calcule le combat, sans hasard, et le téléphone le rejoue. Aucun client ne lit ni n'écrit ces tables.
create table if not exists public.panda_guilds (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null,
  flag int not null default 0,
  open boolean not null default true,
  trophies int not null default 0,
  wins int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.panda_members (
  user_id uuid primary key references public.panda_players (user_id) on delete cascade,
  guild_id bigint not null references public.panda_guilds (id) on delete cascade,
  chief boolean not null default false,
  force int not null default 0,
  def jsonb,
  joined_at timestamptz not null default now()
);
create index if not exists panda_members_guild on public.panda_members (guild_id);
create table if not exists public.panda_wars (
  id bigint generated always as identity primary key,
  a bigint references public.panda_guilds (id) on delete set null,
  b bigint references public.panda_guilds (id) on delete set null,
  npc boolean not null default false,
  k int not null,
  na int not null,
  nb int not null,
  pa int not null default 0,
  pb int not null default 0,
  starts timestamptz not null default now(),
  ends timestamptz not null,
  f jsonb not null default '{}', -- force de chaque membre au début de la guerre
  win int                    -- null : en cours, 0 : guilde a, 1 : guilde b, 2 : égalité
);
create index if not exists panda_wars_a on public.panda_wars (a, id desc);
create index if not exists panda_wars_b on public.panda_wars (b, id desc);
-- side = guilde qui défend (0 = a, 1 = b). user_id null : un gardien, personnage du jeu.
create table if not exists public.panda_posts (
  war_id bigint not null references public.panda_wars (id) on delete cascade,
  side int not null, zone int not null, n int not null,
  user_id uuid references public.panda_players (user_id) on delete set null,
  team jsonb not null, hp jsonb not null, down boolean not null default false,
  primary key (war_id, side, zone, n)
);
create index if not exists panda_posts_user on public.panda_posts (user_id);
create table if not exists public.panda_attacks (
  id bigint generated always as identity primary key,
  war_id bigint not null references public.panda_wars (id) on delete cascade,
  user_id uuid not null references public.panda_players (user_id) on delete cascade,
  side int not null, zone int not null, n int not null,
  won boolean not null, pts int not null, at timestamptz not null default now()
);
create index if not exists panda_attacks_user on public.panda_attacks (user_id, war_id);
create index if not exists panda_attacks_war on public.panda_attacks (war_id, id desc);
create table if not exists public.panda_reports (
  guild_id bigint not null references public.panda_guilds (id) on delete cascade,
  user_id uuid not null references public.panda_players (user_id) on delete cascade,
  at timestamptz not null default now(),
  primary key (guild_id, user_id)
);
alter table public.panda_guilds enable row level security;
alter table public.panda_members enable row level security;
alter table public.panda_wars enable row level security;
alter table public.panda_posts enable row level security;
alter table public.panda_attacks enable row level security;
alter table public.panda_reports enable row level security;
revoke all on public.panda_guilds, public.panda_members, public.panda_wars, public.panda_posts, public.panda_attacks, public.panda_reports from public, anon, authenticated;

-- ── Combat ── mêmes règles que src/js/47-duel.js, en nombres entiers pour un résultat identique
create or replace function public.panda_cls(w text) returns int language sql immutable set search_path = public as
$$ select case when split_part(w, '_', 1) in ('sarbacane', 'riz', 'jaderay') then 0 when split_part(w, '_', 1) in ('baguettes', 'yin') then 1 else 2 end $$;

create or replace function public.panda_pow(l int) returns int language plpgsql immutable set search_path = public as $$
declare p int := 1000;
begin
  for i in 1..l / 10 loop p := p * 12 / 10; end loop;
  return p + p * 2 * (l % 10) / 100;
end $$;

-- Équipe lue dans une sauvegarde : 4 pandas au plus, dans l'ordre choisi. Une arme ou un skin que la sauvegarde
-- ne possède pas est ignoré. l = niveau : palier d'arme, étoiles, palier de skin, niveau Yin ou Yang.
create or replace function public.panda_team(d jsonb, p_order int[]) returns jsonb language plpgsql stable set search_path = public as $$
declare r jsonb := '[]'; seen int[] := '{}'; i int; w text; s text; t int; l int;
  tiers jsonb := '{"classique":0,"glouton":0,"chef":0,"sushi":0,"boba":0,"pasteque":0,"kungfu":1,"lanterne":1,"dj":1,"pirate":1,"sorcier":1,"astro":1,"ninja":2,"samourai":2,"viking":2,"chevalier":2,"dragon":2,"cyborg":2,"gardien":3,"midas":3,"celeste":3}';
begin
  foreach i in array coalesce(p_order, '{0,1,2,3}') || '{0,1,2,3}'::int[] loop
    continue when i is null or i < 0 or i > 3 or i = any (seen);
    seen := seen || i;
    w := d -> 'eq' ->> i; s := d -> 'wear' ->> i;
    continue when w is null or w !~ '^(sarbacane|riz|baguettes|patate|jaderay|fusee|dragon|yin|yang)_([0-9]|1[01])$';
    continue when panda_int(coalesce(d -> 'inv', '{}'), w, 1000) < 1;
    if s is null or not tiers ? s or not coalesce(d -> 'skins', '[]') ? s then s := 'classique'; end if;
    t := split_part(w, '_', 2)::int;
    l := t * 10 + panda_int(jsonb_build_object('s', d -> 'star' -> i), 's', 10) * 3 + (tiers ->> s)::int * 5;
    if w like 'y%' then l := l + panda_int(coalesce(d -> 'yy', '{}'), split_part(w, '_', 1), 10) * 2; end if;
    r := r || jsonb_build_object('w', w, 's', s, 'l', l, 'i', i);
  end loop;
  return r;
end $$;

create or replace function public.panda_force(p_team jsonb) returns int language sql immutable set search_path = public as
$$ select coalesce(sum((e ->> 'l')::int + 10), 0)::int / 4 from jsonb_array_elements(p_team) e $$;

create or replace function public.panda_hp(p_team jsonb) returns jsonb language sql immutable set search_path = public as
$$ select coalesce(jsonb_agg(panda_pow((e ->> 'l')::int) * 4 order by o), '[]') from jsonb_array_elements(p_team) with ordinality x (e, o) $$;

-- Chacun son tour, l'attaquant d'abord. Cible : le panda d'en face, sinon le premier debout.
create or replace function public.panda_duel(ta jsonb, tb jsonb, hb jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare
  c int[][] := array[array[0,0,0,0], array[0,0,0,0]]; p int[][] := array[array[0,0,0,0], array[0,0,0,0]]; h int[][] := array[array[0,0,0,0], array[0,0,0,0]];
  t jsonb; hs jsonb; lg jsonb := '[]'; hits jsonb; m int; e int; j int; k int; q int; dm int; alive int[];
begin
  for m in 1..2 loop
    t := case m when 1 then ta else tb end; hs := case m when 1 then panda_hp(ta) else hb end;
    for i in 1..least(jsonb_array_length(t), 4) loop
      c[m][i] := panda_cls(t -> (i - 1) ->> 'w'); p[m][i] := panda_pow((t -> (i - 1) ->> 'l')::int); h[m][i] := (hs ->> (i - 1))::int;
    end loop;
  end loop;
  <<fight>>
  for r in 1..12 loop
    for i in 1..4 loop
      for m in 1..2 loop
        continue when h[m][i] <= 0;
        e := 3 - m; alive := '{}';
        for j in 1..4 loop if h[e][j] > 0 then alive := alive || j; end if; end loop;
        exit fight when cardinality(alive) = 0;
        k := case when h[e][i] > 0 then i else alive[1] end; hits := '[]';
        foreach j in array array_prepend(k, array_remove(alive, k)) loop
          q := case when j = k then (array[120, 85, 65])[c[m][i] + 1]
            when c[m][i] = 2 then 28
            when c[m][i] = 1 and jsonb_array_length(hits) = 1 then 45 else 0 end;
          continue when q = 0;
          dm := p[m][i] * q / 100 * case when c[e][j] = (c[m][i] + 2) % 3 then 150 when c[m][i] = (c[e][j] + 2) % 3 then 70 else 100 end / 100;
          h[e][j] := greatest(h[e][j] - dm, 0); hits := hits || jsonb_build_array(jsonb_build_array(j - 1, dm));
        end loop;
        lg := lg || jsonb_build_array(jsonb_build_array(m - 1, i - 1, hits));
      end loop;
    end loop;
  end loop;
  return jsonb_build_object('log', lg, 'won', h[2][1] + h[2][2] + h[2][3] + h[2][4] = 0,
    'hp', (select jsonb_agg(h[2][i] order by i) from generate_series(1, least(jsonb_array_length(tb), 4)) i));
end $$;

-- Gardien : personnage du jeu qui tient un poste vide, un peu moins fort que la guilde
create or replace function public.panda_guard(p_force int, z int, n int) returns jsonb language sql immutable set search_path = public as $$
  select jsonb_agg(jsonb_build_object('w', (array['jaderay', 'baguettes', 'patate'])[1 + (i * (1 + n % 2) + z + n) % 3] || '_' || least(l / 10, 11),
    's', (array['classique', 'glouton', 'chef', 'sushi', 'boba', 'pasteque'])[1 + (i + z * 2 + n) % 6], 'l', l) order by i)
  from generate_series(0, 3) i, (select greatest(p_force - 10 - case when z = 4 then 4 when z > 1 then 7 else 10 end, 0) l) x
$$;

-- ── Outils ──
create or replace function public.panda_gname(p text) returns text language plpgsql immutable set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g')); f text;
begin
  f := translate(lower(n), 'àâäéèêëîïôöùûüç013457$@ .-_', 'aaaeeeeiioouuucoieastsa');
  if length(n) < 3 or length(n) > 16 or n ~ '[<>&"@/\\]'
    or f ~ '(hitler|nazi|putain|salop|encul|connard|negre|nigg|fuck|bitch|porn|kkk|pedo|cunt|whore|faggot)'
    or lower(n) ~ '\m(pute|viol|rape|bite|penis|fdp|ntm|arabe|juif|jew)s?\M' then
    raise exception 'nom' using errcode = '22023';
  end if;
  return n;
end $$;
-- Trois signalements de joueurs différents cachent le nom
create or replace function public.panda_gshow(g panda_guilds) returns text language sql stable security definer set search_path = public as
$$ select case when (select count(*) from panda_reports where guild_id = g.id) >= 3 then 'Guilde ' || g.code else g.name end $$;
create or replace function public.panda_guild_force(p bigint) returns int language sql stable security definer set search_path = public as
$$ select coalesce(avg(force), 0)::int from panda_members where guild_id = p $$;
create or replace function public.panda_zone(z int) returns int language sql immutable set search_path = public as
$$ select (array[10, 10, 15, 15, 25])[z + 1] $$;
create or replace function public.panda_war_goal(k int) returns int language sql immutable set search_path = public as $$ select (75 * k + 150) * 55 / 100 $$;

-- Clôt les guerres finies : trophées une seule fois, sous verrou
create or replace function public.panda_war_close(g bigint) returns void language plpgsql security definer set search_path = public as $$
declare w panda_wars; r int;
begin
  for w in select * from panda_wars where (a = g or b = g) and win is null and ends <= now() for update loop
    r := case when w.pa > w.pb then 0 when w.pb > w.pa then 1 else 2 end;
    update panda_wars set win = r where id = w.id;
    update panda_guilds set trophies = greatest(trophies + case when r = 0 then case when w.npc then 10 else 25 end when r = 1 and not w.npc then -10 else 0 end, 0), wins = wins + (r = 0)::int where id = w.a;
    update panda_guilds set trophies = greatest(trophies + case when r = 1 then 25 when r = 0 then -10 else 0 end, 0), wins = wins + (r = 1)::int where id = w.b;
  end loop;
end $$;

-- Relit la force du membre dans sa sauvegarde, garde un chef, supprime une guilde vide
create or replace function public.panda_guild_tidy(g bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from panda_guilds where id = g for update;
  if not exists (select 1 from panda_members where guild_id = g) then delete from panda_guilds where id = g;
  elsif not exists (select 1 from panda_members where guild_id = g and chief) then
    update panda_members set chief = true where user_id = (select user_id from panda_members where guild_id = g order by joined_at, user_id limit 1);
  end if;
end $$;

create or replace function public.panda_posts_json(p_war bigint, p_side int) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('z', o.zone, 'n', o.n, 'name', p.name, 'team', o.team, 'hp', o.hp, 'down', o.down) order by o.zone, o.n), '[]')
  from panda_posts o left join panda_players p on p.user_id = o.user_id where o.war_id = p_war and o.side = p_side
$$;
create or replace function public.panda_war_max(w panda_wars, p_side int) returns int language sql immutable set search_path = public as
$$ select least(greatest(ceil(8.0 * w.k / greatest(case p_side when 0 then w.na else w.nb end, 1))::int, 2), 8) $$;

-- ── Appels du jeu ──
-- Tout l'écran de guilde en un appel
create or replace function public.panda_guild() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m panda_members; g panda_guilds; w panda_wars; f panda_guilds; s int; t jsonb; r jsonb;
begin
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
      'force', panda_guild_force(g.id), 'chief', m.chief, 'members', (select jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'force', x.force, 'chief', x.chief, 'me', p.user_id = u) order by x.chief desc, x.force desc, p.name)
        from panda_members x join panda_players p on p.user_id = x.user_id where x.guild_id = g.id)), 'def', m.def);
    select * into w from panda_wars where (a = g.id or b = g.id) and win is null order by id desc limit 1;
    if found then
      s := case when w.a = g.id then 0 else 1 end;
      select * into f from panda_guilds where id = case s when 0 then w.b else w.a end;
      r := r || jsonb_build_object('war', jsonb_build_object('id', w.id, 'left', greatest(extract(epoch from w.ends - now()), 0)::int, 'npc', w.npc, 'k', w.k,
        'pts', case s when 0 then w.pa else w.pb end, 'foe_pts', case s when 0 then w.pb else w.pa end,
        'max', panda_war_max(w, s), 'used', (select count(*) from panda_attacks where war_id = w.id and user_id = u), 'late', m.joined_at > w.starts,
        'foe', case when f.id is null then null else jsonb_build_object('code', f.code, 'name', panda_gshow(f), 'flag', f.flag) end,
        'theirs', panda_posts_json(w.id, 1 - s), 'mine', panda_posts_json(w.id, s),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'us', x.side = 1 - s, 'z', x.zone, 'won', x.won, 'pts', x.pts) order by x.id desc), '[]')
          from (select * from panda_attacks where war_id = w.id order by id desc limit 8) x join panda_players p on p.user_id = x.user_id)));
    end if;
  end if;
  return coalesce(r, '{}') || jsonb_build_object('done', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'npc', x.npc, 'win', x.win = 1 - x.side, 'draw', x.win = 2, 'pts', case x.side when 1 then x.pa else x.pb end, 'foe_pts', case x.side when 1 then x.pb else x.pa end) order by x.id), '[]')
    from (select distinct on (q.id) q.*, k.side from panda_attacks k join panda_wars q on q.id = k.war_id where k.user_id = u and q.win is not null order by q.id desc limit 5) x));
end $$;

create or replace function public.panda_guild_new(p_name text, p_flag int) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); nm text := panda_gname(p_name); c text; g bigint; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  if exists (select 1 from panda_members where user_id = u) then return 'deja'; end if;
  -- Une guilde dont tous les membres ont supprimé leur compte libère son nom
  delete from panda_guilds x where not exists (select 1 from panda_members where guild_id = x.id) and x.created_at < now() - interval '1 minute';
  if exists (select 1 from panda_guilds where lower(name) = lower(nm)) then return 'pris'; end if;
  for i in 1..20 loop
    select 'G' || string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') into c from generate_series(1, 5);
    insert into panda_guilds (code, name, flag) values (c, nm, least(greatest(coalesce(p_flag, 0), 0), 7)) on conflict do nothing returning id into g;
    exit when g is not null;
  end loop;
  insert into panda_members (user_id, guild_id, chief) values (u, g, true);
  return 'ok';
end $$;

create or replace function public.panda_guild_join(p_code text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); g panda_guilds;
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  if exists (select 1 from panda_members where user_id = u) then return 'deja'; end if;
  select * into g from panda_guilds where code = upper(btrim(p_code)) for update;
  if not found then return 'inconnu'; end if;
  if (select count(*) from panda_members where guild_id = g.id) >= 20 then return 'plein'; end if;
  insert into panda_members (user_id, guild_id) values (u, g.id);
  return 'ok';
end $$;

-- Guildes qui acceptent tout le monde, les plus proches de la force du joueur
create or replace function public.panda_guild_list() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', nm, 'flag', flag, 'trophies', trophies, 'force', f, 'n', n)), '[]')
  from (select g.code, panda_gshow(g) nm, g.flag, g.trophies, avg(m.force)::int f, count(*) n from panda_guilds g join panda_members m on m.guild_id = g.id
    where g.open and exists (select 1 from panda_players where user_id = auth.uid()) group by g.id having count(*) < 20
    order by abs(avg(m.force) - (select coalesce(panda_force(panda_team(data, null)), 0) from panda_saves where user_id = auth.uid())), count(*) desc limit 6) x
$$;

create or replace function public.panda_guild_leave() returns void language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  delete from panda_members where user_id = auth.uid() returning guild_id into g;
  if g is not null then perform panda_guild_tidy(g); end if;
end $$;

-- Réservé au chef : retirer un membre, ouvrir ou fermer la guilde, changer l'emblème
create or replace function public.panda_guild_kick(p_code text) returns void language sql security definer set search_path = public as $$
  delete from panda_members where not chief and user_id = (select user_id from panda_players where code = p_code)
    and guild_id = (select guild_id from panda_members where user_id = auth.uid() and chief);
$$;
create or replace function public.panda_guild_set(p_open boolean, p_flag int) returns void language sql security definer set search_path = public as $$
  update panda_guilds set open = coalesce(p_open, open), flag = least(greatest(coalesce(p_flag, flag), 0), 7)
    where id = (select guild_id from panda_members where user_id = auth.uid() and chief);
$$;
create or replace function public.panda_guild_report(p_code text) returns void language sql security definer set search_path = public as $$
  insert into panda_reports (guild_id, user_id) select g.id, p.user_id from panda_guilds g, panda_players p where g.code = p_code and p.user_id = auth.uid() on conflict do nothing;
$$;

-- Équipe de défense pour les prochaines guerres
create or replace function public.panda_guild_def(p_order int[]) returns boolean language plpgsql security definer set search_path = public as $$
declare t jsonb;
begin
  select panda_team(data, p_order) into t from panda_saves where user_id = auth.uid();
  if t is null or jsonb_array_length(t) = 0 then return false; end if;
  update panda_members set def = t, force = panda_force(t) where user_id = auth.uid();
  return found;
end $$;

-- Adversaires possibles : actifs cette semaine, libres, pas affrontés depuis 3 jours, de force proche
create or replace function public.panda_rivals_of(g bigint) returns table (id bigint, code text, name text, flag int, trophies int, force int, n int)
language sql stable security definer set search_path = public as $$
  select o.id, o.code, panda_gshow(o), o.flag, o.trophies, avg(m.force)::int, count(*)::int
  from panda_guilds o join panda_members m on m.guild_id = o.id join panda_players p on p.user_id = m.user_id
  where o.id <> g and not exists (select 1 from panda_wars w where (w.a = o.id or w.b = o.id) and (w.win is null and w.ends > now() or w.starts > now() - interval '3 days' and (w.a = g or w.b = g)))
  group by o.id having max(p.scored_at) > now() - interval '7 days' and abs(avg(m.force) - panda_guild_force(g)) <= 25
  order by abs(avg(m.force) - panda_guild_force(g)) + abs(o.trophies - (select trophies from panda_guilds where panda_guilds.id = g)) / 20.0 limit 5
$$;
create or replace function public.panda_rivals() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'flag', r.flag, 'trophies', r.trophies, 'force', r.force, 'n', r.n)), '[]')
  from panda_members m, panda_rivals_of(m.guild_id) r where m.user_id = auth.uid() and m.chief
$$;

create or replace function public.panda_war_fill(p_war bigint, p_side int, g bigint, p_force int, p_k int) returns void language plpgsql security definer set search_path = public as $$
declare q record; t jsonb;
begin
  -- Les équipes les plus fortes gardent le temple, puis les bambouseraies, puis les portes
  for q in select z, s, m.user_id, m.def from (select z, s, row_number() over (order by s, z desc) o from generate_series(0, 4) z, generate_series(0, p_k - 1) s) x
    left join (select user_id, def, row_number() over (order by force desc, joined_at) o from panda_members where guild_id = g and def is not null) m on m.o = x.o loop
    t := coalesce(q.def, panda_guard(p_force, q.z, q.s));
    insert into panda_posts (war_id, side, zone, n, user_id, team, hp) values (p_war, p_side, q.z, q.s, q.user_id, t, panda_hp(t));
  end loop;
end $$;

-- p_code null : guerre d'entraînement contre des personnages du jeu, une fois par jour
create or replace function public.panda_war_start(p_code text) returns text language plpgsql security definer set search_path = public as $$
declare m panda_members; o bigint; na int; nb int; kk int; w bigint; fa int;
begin
  select * into m from panda_members where user_id = auth.uid();
  if not found or not m.chief then return 'chef'; end if;
  if p_code is not null then select id into o from panda_rivals_of(m.guild_id) r where r.code = p_code; if o is null then return 'pris'; end if; end if;
  perform 1 from panda_guilds where id in (m.guild_id, o) order by id for update;
  perform panda_war_close(m.guild_id);
  if exists (select 1 from panda_wars where (a = m.guild_id or b = m.guild_id) and win is null) then return 'encours'; end if;
  if o is not null and exists (select 1 from panda_wars where (a = o or b = o) and win is null and ends > now()) then return 'pris'; end if;
  if o is null and exists (select 1 from panda_wars where a = m.guild_id and npc and starts > now() - interval '20 hours') then return 'demain'; end if;
  if o is not null then perform panda_war_close(o); end if;
  select count(*) into na from panda_members where guild_id = m.guild_id; select count(*) into nb from panda_members where guild_id = o;
  kk := least(greatest(ceil(greatest(na, nb) / 5.0)::int, 1), 4); fa := panda_guild_force(m.guild_id);
  insert into panda_wars (a, b, npc, k, na, nb, pb, f, ends) values (m.guild_id, o, o is null, kk, na, nb, case when o is null then panda_war_goal(kk) else 0 end,
    (select jsonb_object_agg(user_id, force) from panda_members where guild_id in (m.guild_id, o)), now() + interval '24 hours') returning id into w;
  perform panda_war_fill(w, 0, m.guild_id, fa, kk);
  perform panda_war_fill(w, 1, o, case when o is null then fa else panda_guild_force(o) end, kk);
  return 'ok';
end $$;

-- Une attaque : le serveur lit l'équipe dans la sauvegarde, calcule le combat et compte les points
create or replace function public.panda_attack(p_zone int, p_n int, p_order int[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m panda_members; w panda_wars; o panda_posts; s int; x int; t jsonb; r jsonb; v int := 0; cap boolean := false;
begin
  select * into m from panda_members where user_id = u;
  if not found then return '{"no":"guilde"}'; end if;
  select * into w from panda_wars where (a = m.guild_id or b = m.guild_id) and win is null order by id desc limit 1 for update;
  if not found or w.ends <= now() then return '{"no":"fini"}'; end if;
  if m.joined_at > w.starts then return '{"no":"arrive"}'; end if;
  s := case when w.a = m.guild_id then 0 else 1 end;
  if (select count(*) from panda_attacks where war_id = w.id and user_id = u) >= panda_war_max(w, s) then return '{"no":"attaques"}'; end if;
  select * into o from panda_posts where war_id = w.id and side = 1 - s and zone = p_zone and n = p_n;
  if not found or o.down then return '{"no":"tombe"}'; end if;
  -- Chemin : une porte ouvre sa bambouseraie, une bambouseraie ouvre le temple
  if p_zone in (2, 3) and exists (select 1 from panda_posts where war_id = w.id and side = 1 - s and zone = p_zone - 2 and not down)
    or p_zone = 4 and (select count(distinct zone) from panda_posts where war_id = w.id and side = 1 - s and zone in (2, 3) and not down) = 2 then return '{"no":"ferme"}'; end if;
  select panda_team(data, p_order) into t from panda_saves where user_id = u;
  if t is null or jsonb_array_length(t) = 0 then return '{"no":"equipe"}'; end if;
  -- L'adversaire a été choisi selon la force au début de la guerre : un bond de force pendant la guerre ne compte pas
  x := panda_force(t) - coalesce((w.f ->> u::text)::int, 0) - 6;
  if x > 0 then select jsonb_agg(e || jsonb_build_object('l', greatest((e ->> 'l')::int - x, 0)) order by i) into t from jsonb_array_elements(t) with ordinality z (e, i); end if;
  r := panda_duel(t, o.team, o.hp);
  update panda_posts set hp = r -> 'hp', down = (r ->> 'won')::boolean where war_id = w.id and side = o.side and zone = o.zone and n = o.n;
  if (r ->> 'won')::boolean then
    v := panda_zone(p_zone);
    cap := not exists (select 1 from panda_posts where war_id = w.id and side = o.side and zone = o.zone and not down);
    if cap then v := v * 3; end if;
    update panda_wars set pa = pa + case s when 0 then v else 0 end, pb = pb + case s when 1 then v else 0 end where id = w.id;
  end if;
  insert into panda_attacks (war_id, user_id, side, zone, n, won, pts) values (w.id, u, o.side, o.zone, o.n, (r ->> 'won')::boolean, v);
  return r || jsonb_build_object('team', t, 'foe', o.team, 'from', o.hp, 'pts', v, 'cap', cap);
end $$;

-- Un invité qui passe sur Google garde aussi sa guilde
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
    delete from panda_players where user_id = g;
  end if;
  delete from panda_saves where user_id = g;
  return true;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('panda_cls', 'panda_pow', 'panda_team', 'panda_force', 'panda_hp', 'panda_duel', 'panda_guard', 'panda_gname', 'panda_gshow',
    'panda_guild_force', 'panda_zone', 'panda_war_goal', 'panda_war_close', 'panda_guild_tidy', 'panda_posts_json', 'panda_war_max', 'panda_rivals_of', 'panda_war_fill', 'panda_guild', 'panda_guild_new', 'panda_guild_join', 'panda_guild_list',
    'panda_guild_leave', 'panda_guild_kick', 'panda_guild_set', 'panda_guild_report', 'panda_guild_def', 'panda_rivals', 'panda_war_start', 'panda_attack') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.panda_guild(), public.panda_guild_new(text, int), public.panda_guild_join(text), public.panda_guild_list(), public.panda_guild_leave(), public.panda_guild_kick(text),
  public.panda_guild_set(boolean, int), public.panda_guild_report(text), public.panda_guild_def(int[]), public.panda_rivals(), public.panda_war_start(text), public.panda_attack(int, int, int[]) to authenticated;

create or replace view fondateur.panda_guildes as
select g.name as guilde, count(m.user_id) as membres, g.trophies as trophees, g.wins as victoires, public.panda_guild_force(g.id) as force,
  (select count(*) from public.panda_reports r where r.guild_id = g.id) as signalements, to_char(g.created_at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as creee
from public.panda_guilds g left join public.panda_members m on m.guild_id = g.id group by g.id order by g.trophies desc;
