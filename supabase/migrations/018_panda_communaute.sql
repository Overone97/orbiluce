-- Bamboo Brigade : profil des joueurs, demandes d'ami, duel amical, classement général,
-- et 100 joueurs fictifs, toujours signalés comme tels, le temps que de vrais joueurs arrivent.
-- Pour les retirer : select public.panda_bots_remove();
alter table public.panda_players add column if not exists pid text not null unique default 'p' || substr(md5(gen_random_uuid()::text), 1, 12);
alter table public.panda_players add column if not exists bot boolean not null default false;
alter table public.panda_players add column if not exists team jsonb;           -- équipe d'un joueur fictif, qui n'a pas de sauvegarde
alter table public.panda_players add column if not exists pub boolean not null default false; -- visible au classement général
create index if not exists panda_players_rank on public.panda_players (week, wave desc, stage desc);

-- pid : identifiant public. Le code ami reste secret : seul son propriétaire le donne, et il ajoute sans demande.
create or replace function public.panda_who(p text) returns uuid language sql stable set search_path = public as
$$ select user_id from panda_players where pid = p or code = upper(btrim(p)) limit 1 $$;
create table if not exists public.panda_asks (
  a uuid not null references public.panda_players (user_id) on delete cascade,
  b uuid not null references public.panda_players (user_id) on delete cascade,
  at timestamptz not null default now(),
  primary key (a, b), check (a <> b)
);
create index if not exists panda_asks_b on public.panda_asks (b);
-- Réglages propres aux joueurs fictifs : temps de jeu par jour, ambition à la chasse, fin de la séance en cours
create table if not exists public.panda_bots (
  user_id uuid primary key references public.panda_players (user_id) on delete cascade,
  n int not null unique, act real not null, goal real not null, until timestamptz not null default now()
);
create table if not exists public.panda_ticks (one boolean primary key default true check (one), at timestamptz not null default now());
insert into public.panda_ticks (at) values (now() - interval '10 minutes') on conflict do nothing;
alter table public.panda_asks enable row level security;
alter table public.panda_bots enable row level security;
alter table public.panda_ticks enable row level security;
revoke all on public.panda_asks, public.panda_bots, public.panda_ticks from public, anon, authenticated;

-- ── Noms ── visibles par tous : même filtre que les guildes, et caché après trois signalements
create or replace function public.panda_name(p text) returns text language plpgsql immutable set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
begin
  if length(n) < 2 or length(n) > 14 or n ~ '[<>&"@/\\]' or translate(lower(n), 'àâäéèêëîïôöùûüç013457$@ .-_', 'aaaeeeeiioouuucoieastsa') ~ '(hitler|nazi|putain|salop|encul|connard|negre|nigg|fuck|bitch|porn|kkk|pedo|cunt|whore|faggot)'
    or lower(n) ~ '\m(pute|viol|rape|bite|penis|fdp|ntm)s?\M' then raise exception 'nom' using errcode = '22023'; end if;
  return n;
end $$;
create or replace function public.panda_pname(p panda_players) returns text language sql stable security definer set search_path = public as
$$ select case when not p.bot and (select count(*) from panda_flags where author = p.user_id and txt = '[nom] ' || p.name) >= 3 then 'Panda ' || right(p.pid, 4) else p.name end $$;
create or replace function public.panda_flag_name(p_id text) returns void language sql security definer set search_path = public as $$
  insert into panda_flags (author, user_id, txt) select o.user_id, m.user_id, '[nom] ' || o.name from panda_players o, panda_players m
    where o.user_id = panda_who(p_id) and m.user_id = auth.uid() and o.user_id <> m.user_id and not o.bot
  on conflict (author, user_id) do update set txt = excluded.txt, at = now();
$$;
-- Un nom signalé ne coupe pas la parole : seuls les messages signalés comptent
create or replace function public.panda_muted(p uuid) returns boolean language sql stable set search_path = public as
$$ select count(*) >= 3 from panda_flags where author = p and at > now() - interval '7 days' and txt not like '[nom] %' $$;

-- ── Joueurs fictifs ──
create or replace function public.panda_bot_team(n int, stage int) returns jsonb language sql immutable set search_path = public as $$
  select jsonb_agg(jsonb_build_object('w', (array['sarbacane', 'riz', 'baguettes', 'patate', 'jaderay', 'fusee', 'dragon'])[1 + (n * 3 + i * (1 + n % 3)) % 7] || '_' || t,
    's', s, 'l', t * 10 + least(stage / 30, 8) * 3 + g * 5, 'i', i) order by i)
  from (select i, greatest(least(stage / 11 - (i + n) % 2, 11), 0) t, least(stage / 45, 3) g from generate_series(0, least(1 + stage / 6, 4) - 1) i) x,
  lateral (select case g when 0 then (array['classique', 'glouton', 'chef', 'sushi', 'boba', 'pasteque'])[1 + (n + i) % 6]
    when 1 then (array['kungfu', 'lanterne', 'dj', 'pirate', 'sorcier', 'astro'])[1 + (n + i) % 6]
    when 2 then (array['ninja', 'samourai', 'viking', 'chevalier', 'dragon', 'cyborg'])[1 + (n + i) % 6]
    else (array['gardien', 'midas', 'celeste'])[1 + (n + i) % 3] end s) y
$$;
create or replace function public.panda_bot_lead(t jsonb) returns jsonb language sql immutable set search_path = public as
$$ select jsonb_build_object('skin', t -> 0 ->> 's', 'w', t -> 0 ->> 'w') $$;

insert into auth.users (instance_id, id, aud, role, is_anonymous, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', ('ba000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated', true, now(), now() from generate_series(1, 100) n on conflict do nothing;
insert into public.panda_players (user_id, code, name, stage, rebirths, wave, week, best, scored_at, created_at, bot, pub, team, lead)
  select ('ba000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'bot' || n, name, st, st / 60, 0, '2000-01-03', 0, now() - n * interval '7 minutes', now() - n * interval '1 minute', true, true, t, panda_bot_lead(t)
  from (select n, name, 3 + (150 * power(((n * 37) % 100) / 100.0, 2.2))::int st from unnest(array['Mochi','Bambino','Tofu','Kiwi','Ramune','Pistache','Onigiri','Zouzou','Brindille','Gribouille','Matcha','Nougat','Pandoudou','Wasabi','Biscotte','Chouquette','Grignote','Tonnerre','Pétale','Boulette','Kumo','Hoshi','Yuzu','Sésame','Litchi','Caramel','Pompon','Ronchon','Flocon','Galopin','Tambour','Plume','Nuage','Roudoudou','Pépin','Cannelle','Bouboule','Zigzag','Maki','Dorayaki','Noisette','Pirouette','Mirabelle','Goliath','Patapouf','Bambelino','Ginkgo','Lotus','Rizotto','Croquette','Tornade','Vermicelle','Gingembre','Pampille','Moustache','Capucin','Tartine','Boba','Kokeshi','Origami','Sudachi','Miso','Tempura','Hibiscus','Grelot','Farfelu','Ricochet','Bidule','Myrtille','Papaye','Cachou','Praline','Balthazar','Cyprès','Ombrelle','Fanfaron','Soja','Edamame','Ninjaune','Grosminou','Tilleul','Cabriole','Tsunami','Ouragan','Samba','Diabolo','Pagaille','Polochon','Marmiton','Sakura','Gyoza','Taiyaki','Frimousse','Loustic','Mandarine','Réglisse','Bambuche','Zenitude','Katsu','Coquelicot']) with ordinality x (name, n)) q, lateral (select panda_bot_team(n::int, st) t) z
  on conflict do nothing;
insert into public.panda_bots (user_id, n, act, goal)
  select user_id, n, .015 + .09 * ((n * 53) % 100) / 100.0, .35 + .35 * ((n * 71) % 100) / 100.0 from (select user_id, right(user_id::text, 12)::int n from public.panda_players where bot) x on conflict do nothing;
-- La semaine est déjà entamée : deux joueurs fictifs sur trois ont déjà joué
update public.panda_players p set week = panda_week(), wave = x.w, best = x.w from (select user_id, greatest(1, (stage * goal * .85)::int) w, n from public.panda_bots join public.panda_players using (user_id)) x where p.user_id = x.user_id and x.n % 3 <> 0 and p.best = 0;
-- 8 guildes de forces proches entre voisines : les plus avancés ensemble
do $$ declare g record; id_ bigint; k int := 0; begin
  if exists (select 1 from panda_guilds where code like 'GBOT%') then return; end if;
  for g in select * from (values (1,'Bambous Royaux',3,14),(2,'Lune de Jade',4,13),(3,'Griffes Douces',0,12),(4,'Vent du Temple',2,12),(5,'Les Gloutons',6,11),(6,'Rizière Rouge',1,10),(7,'Petites Pattes',5,9),(8,'Sieste Club',7,8)) v (i, nm, fl, sz) order by i loop
    insert into panda_guilds (code, name, flag, trophies, wins) values ('GBOT' || chr(64 + g.i::int) || 'X', case when exists (select 1 from panda_guilds where lower(name) = lower(g.nm)) then g.nm || ' ' || g.i else g.nm end, g.fl, 190 - g.i * 20, 12 - g.i) returning id into id_;
    insert into panda_members (user_id, guild_id, chief, force, def, joined_at)
      select user_id, id_, r = 1, panda_force(team), team, now() - interval '3 days' + r * interval '1 minute' from (select *, row_number() over () r from (select user_id, team from panda_players where bot order by stage desc, code offset k + g.i - 1 limit g.sz) a) b;
    k := k + g.sz;
  end loop;
end $$;

-- ── Attaque ── le même calcul pour un vrai joueur et pour un joueur fictif
create or replace function public.panda_strike(w panda_wars, m panda_members, t jsonb, p_zone int, p_n int) returns jsonb language plpgsql security definer set search_path = public as $$
declare o panda_posts; s int := case when w.a = m.guild_id then 0 else 1 end; x int; r jsonb; v int := 0; cap boolean := false;
begin
  if m.joined_at > w.starts then return '{"no":"arrive"}'; end if;
  if (select count(*) from panda_attacks where war_id = w.id and user_id = m.user_id) >= panda_war_max(w, s) then return '{"no":"attaques"}'; end if;
  select * into o from panda_posts where war_id = w.id and side = 1 - s and zone = p_zone and n = p_n;
  if not found or o.down then return '{"no":"tombe"}'; end if;
  -- Chemin : une porte ouvre sa bambouseraie, une bambouseraie ouvre le temple
  if p_zone in (2, 3) and exists (select 1 from panda_posts where war_id = w.id and side = 1 - s and zone = p_zone - 2 and not down)
    or p_zone = 4 and (select count(distinct zone) from panda_posts where war_id = w.id and side = 1 - s and zone in (2, 3) and not down) = 2 then return '{"no":"ferme"}'; end if;
  if t is null or jsonb_array_length(t) = 0 then return '{"no":"equipe"}'; end if;
  -- L'adversaire a été choisi selon la force au début de la guerre : un bond de force pendant la guerre ne compte pas
  x := panda_force(t) - coalesce((w.f ->> m.user_id::text)::int, 0) - 6;
  if x > 0 then select jsonb_agg(e || jsonb_build_object('l', greatest((e ->> 'l')::int - x, 0)) order by i) into t from jsonb_array_elements(t) with ordinality z (e, i); end if;
  r := panda_duel(t, o.team, o.hp);
  update panda_posts set hp = r -> 'hp', down = (r ->> 'won')::boolean where war_id = w.id and side = o.side and zone = o.zone and n = o.n;
  if (r ->> 'won')::boolean then
    v := panda_zone(p_zone);
    cap := not exists (select 1 from panda_posts where war_id = w.id and side = o.side and zone = o.zone and not down);
    if cap then v := v * 3; end if;
    update panda_wars set pa = pa + case s when 0 then v else 0 end, pb = pb + case s when 1 then v else 0 end where id = w.id;
  end if;
  insert into panda_attacks (war_id, user_id, side, zone, n, won, pts) values (w.id, m.user_id, o.side, o.zone, o.n, (r ->> 'won')::boolean, v);
  return r || jsonb_build_object('team', t, 'foe', o.team, 'from', o.hp, 'pts', v, 'cap', cap);
end $$;
create or replace function public.panda_attack(p_zone int, p_n int, p_order int[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare m panda_members; w panda_wars; t jsonb;
begin
  select * into m from panda_members where user_id = auth.uid();
  if not found then return '{"no":"guilde"}'; end if;
  select * into w from panda_wars where (a = m.guild_id or b = m.guild_id) and win is null order by id desc limit 1 for update;
  if not found or w.ends <= now() then return '{"no":"fini"}'; end if;
  select panda_team(data, p_order) into t from panda_saves where user_id = m.user_id;
  return panda_strike(w, m, t, p_zone, p_n);
end $$;

-- Guerre entre deux guildes déjà choisies : partagée par le chef d'une guilde et par les guildes fictives
create or replace function public.panda_war_open(g bigint, o bigint) returns void language plpgsql security definer set search_path = public as $$
declare na int; nb int; kk int; w bigint; fa int := panda_guild_force(g);
begin
  select count(*) into na from panda_members where guild_id = g; select count(*) into nb from panda_members where guild_id = o;
  kk := least(greatest(ceil(greatest(na, nb) / 5.0)::int, 1), 4);
  insert into panda_wars (a, b, npc, k, na, nb, pb, f, ends) values (g, o, o is null, kk, na, nb, case when o is null then panda_war_goal(kk) else 0 end,
    (select jsonb_object_agg(user_id, force) from panda_members where guild_id in (g, o)), now() + interval '24 hours') returning id into w;
  perform panda_war_fill(w, 0, g, fa, kk);
  perform panda_war_fill(w, 1, o, case when o is null then fa else panda_guild_force(o) end, kk);
end $$;
create or replace function public.panda_war_start(p_code text) returns text language plpgsql security definer set search_path = public as $$
declare m panda_members; o bigint;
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
  perform panda_war_open(m.guild_id, o);
  return 'ok';
end $$;

-- ── Le temps qui passe ── les joueurs fictifs avancent selon le temps écoulé, quand quelqu'un regarde.
-- Chacun joue par séances de 5 à 30 minutes, surtout en journée, et monte à la même allure qu'un vrai joueur.
create or replace function public.panda_tick_do() returns int language plpgsql security definer set search_path = public as $$
declare t0 timestamptz; dt real; hr int := extract(hour from now() at time zone 'Europe/Brussels'); day real; q record; w panda_wars; m panda_members; z int; k int; n_ int := 0; done_ int; r jsonb;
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
  -- 2. Guerres : les membres fictifs attaquent peu à peu, et n'utilisent pas toutes leurs attaques
  for w in select * from panda_wars where win is null and exists (select 1 from panda_members x join panda_bots using (user_id) where x.guild_id in (a, b)) for update skip locked loop
    for m in select x.* from panda_members x join panda_bots b using (user_id) where x.guild_id in (w.a, w.b) order by random() loop
      exit when n_ >= 40;
      k := panda_war_max(w, case when w.a = m.guild_id then 0 else 1 end);
      select count(*) into done_ from panda_attacks where war_id = w.id and user_id = m.user_id;
      continue when done_ >= greatest(1, k * 7 / 10) or random() > dt * k * .7 / 900;
      select * into w from panda_wars where id = w.id;
      select o.zone, o.n into q from panda_posts o where o.war_id = w.id and o.side = case when w.a = m.guild_id then 1 else 0 end and not o.down
        and (o.zone < 2 or o.zone < 4 and not exists (select 1 from panda_posts y where y.war_id = w.id and y.side = o.side and y.zone = o.zone - 2 and not y.down)
          or o.zone = 4 and (select count(distinct y.zone) from panda_posts y where y.war_id = w.id and y.side = o.side and y.zone in (2, 3) and not y.down) < 2) order by random() limit 1;
      continue when not found;
      r := panda_strike(w, m, m.def, q.zone, q.n); n_ := n_ + (r ? 'won')::int;
    end loop;
  end loop;
  -- 3. Fin des guerres, puis nouveaux défis entre guildes dont le chef est fictif
  for q in select x.guild_id g from panda_members x join panda_bots using (user_id) where x.chief order by random() loop
    perform panda_war_close(q.g);
    continue when random() > dt / 90 or exists (select 1 from panda_wars where (a = q.g or b = q.g) and win is null);
    select r_.id into z from panda_rivals_of(q.g) r_ join panda_members y on y.guild_id = r_.id and y.chief join panda_bots b on b.user_id = y.user_id
      where not exists (select 1 from panda_wars where (a = r_.id or b = r_.id) and win is null) order by random() limit 1;
    if z is not null then perform 1 from panda_guilds where id in (q.g, z) order by id for update; perform panda_war_open(q.g, z); end if;
  end loop;
  return n_;
end $$;
-- Un souci chez les joueurs fictifs ne doit jamais gêner un vrai joueur : il est noté, et l'appel continue
create or replace function public.panda_tick() returns void language plpgsql security definer set search_path = public as $$
begin perform panda_tick_do(); exception when others then raise warning 'panda_tick : %', sqlerrm; end $$;

create or replace function public.panda_bots_remove() returns void language sql security definer set search_path = public as $$
  delete from auth.users where id in (select user_id from panda_bots);
  delete from panda_guilds g where not exists (select 1 from panda_members where guild_id = g.id);
  update panda_members m set chief = true where user_id = (select user_id from panda_members x where x.guild_id = m.guild_id order by joined_at, user_id limit 1)
    and not exists (select 1 from panda_members x where x.guild_id = m.guild_id and x.chief);
$$;

-- ── Profil ──
create or replace function public.panda_team_of(p panda_players) returns jsonb language sql stable security definer set search_path = public as
$$ select case when p.bot then p.team else (select panda_team(data, null) from panda_saves where user_id = p.user_id) end $$;
create or replace function public.panda_profile(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pid', p.pid, 'name', panda_pname(p), 'bot', p.bot, 'me', p.user_id = auth.uid(), 'stage', p.stage, 'rebirths', p.rebirths, 'best', p.best,
      'wave', case when p.week = panda_week() then p.wave else 0 end, 'lead', p.lead, 'team', t, 'force', panda_force(coalesce(t, '[]')),
      'on', case when f then coalesce(p.scored_at > now() - interval '3 minutes', false) or p.bot and b.until > now() end, 'code', case when f then p.code end,
      'friend', f, 'asked', exists (select 1 from panda_asks where a = auth.uid() and b = p.user_id), 'asks', exists (select 1 from panda_asks where a = p.user_id and b = auth.uid()),
      'guild', (select jsonb_build_object('name', panda_gshow(g), 'flag', g.flag, 'chief', m.chief) from panda_members m join panda_guilds g on g.id = m.guild_id where m.user_id = p.user_id))
  from panda_players p left join panda_bots b on b.user_id = p.user_id, lateral (select panda_team_of(p) t, exists (select 1 from panda_friends where a = auth.uid() and b = p.user_id) f) x
  where p.user_id = panda_who(p_id) and exists (select 1 from panda_players where user_id = auth.uid()) and not exists (select 1 from panda_blocks where a = p.user_id and b = auth.uid());
$$;
-- Demander en ami depuis un profil. Un joueur fictif accepte tout de suite (10 au plus : le jeu récompense les vrais amis)
create or replace function public.panda_ask(p_id text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o panda_players;
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  select * into o from panda_players where user_id = panda_who(p_id);
  if not found or o.user_id = u or exists (select 1 from panda_blocks where a = o.user_id and b = u) then return 'inconnu'; end if;
  if exists (select 1 from panda_friends where a = u and b = o.user_id) then return 'deja'; end if;
  if (select count(*) from panda_friends where a = u) >= 50 then return 'plein'; end if;
  if o.bot then
    if (select count(*) from panda_friends f join panda_players p on p.user_id = f.b where f.a = u and p.bot) >= 10 then return 'fictifs'; end if;
  elsif not exists (select 1 from panda_asks where a = o.user_id and b = u) then
    if (select count(*) from panda_asks where a = u) >= 30 or (select count(*) from panda_asks where b = o.user_id) >= 100 then return 'trop'; end if;
    insert into panda_asks (a, b) values (u, o.user_id) on conflict do nothing; return 'envoye';
  elsif (select count(*) from panda_friends where a = o.user_id) >= 50 then return 'plein'; end if;
  delete from panda_asks where (a = u and b = o.user_id) or (a = o.user_id and b = u);
  delete from panda_blocks where a = u and b = o.user_id;
  insert into panda_friends (a, b) values (u, o.user_id), (o.user_id, u) on conflict do nothing;
  return 'ok';
end $$;
create or replace function public.panda_ask_no(p_id text) returns void language sql security definer set search_path = public as
$$ delete from panda_asks where a = panda_who(p_id) and b = auth.uid() $$;
-- Duel amical : contre l'équipe de l'autre joueur, sans enjeu ni trace
create or replace function public.panda_spar(p_id text, p_order int[]) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o panda_players; t jsonb; f jsonb;
begin
  select * into o from panda_players where user_id = panda_who(p_id) and user_id <> auth.uid();
  if not found or exists (select 1 from panda_blocks where a = o.user_id and b = auth.uid()) then return '{"no":"inconnu"}'; end if;
  select panda_team(data, p_order) into t from panda_saves where user_id = auth.uid(); f := panda_team_of(o);
  if t is null or jsonb_array_length(t) = 0 or f is null or jsonb_array_length(f) = 0 then return '{"no":"equipe"}'; end if;
  return panda_duel(t, f, panda_hp(f)) || jsonb_build_object('team', t, 'foe', f, 'from', panda_hp(f), 'pts', 0, 'cap', false);
end $$;

-- ── Classement général ── les 30 premiers et mes voisins. Un vrai joueur n'y figure que s'il l'a choisi.
create or replace function public.panda_ladder() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r jsonb;
begin
  if not exists (select 1 from panda_players where user_id = u) then return null; end if;
  perform panda_tick();
  with a as (select p.*, case when p.week = panda_week() then p.wave else 0 end w from panda_players p where p.pub or p.user_id = u),
    l as (select a.*, row_number() over (order by w desc, stage desc, created_at) rk, count(*) over () tot from a),
    me as (select rk from l where user_id = u)
  select jsonb_build_object('total', max(tot), 'pub', (select pub from panda_players where user_id = u), 'l', jsonb_agg(jsonb_build_object('rk', l.rk, 'pid', l.pid, 'name', panda_pname(p), 'bot', l.bot, 'stage', l.stage, 'wave', w, 'lead', l.lead, 'me', l.user_id = u) order by l.rk),
    'guilds', (select coalesce(jsonb_agg(jsonb_build_object('name', nm, 'flag', flag, 'trophies', trophies, 'wins', wins, 'force', f, 'n', n, 'bot', bot, 'me', me) order by trophies desc, wins desc, id), '[]')
      from (select g.id, panda_gshow(g) nm, g.flag, g.trophies, g.wins, avg(m.force)::int f, count(*) n, bool_and(p.bot) bot, bool_or(m.user_id = u) me from panda_guilds g join panda_members m on m.guild_id = g.id join panda_players p on p.user_id = m.user_id
        group by g.id order by g.trophies desc, g.wins desc, g.id limit 30) y))
    into r from l join panda_players p using (user_id), me where l.rk <= 30 or abs(l.rk - me.rk) <= 4;
  return r;
end $$;
create or replace function public.panda_public(p_on boolean) returns void language sql security definer set search_path = public as
$$ update panda_players set pub = coalesce(p_on, false) where user_id = auth.uid() and not bot $$;

-- ── Fonctions reprises ── le code ami n'est plus donné aux inconnus, et les joueurs fictifs sont marqués
create or replace function public.panda_board() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform panda_tick();
  return (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'pid', pid, 'bot', bot, 'name', name, 'stage', stage, 'rebirths', rebirths, 'wave', w, 'best', best, 'lead', lead, 'me', user_id = auth.uid(),
      'on', coalesce(scored_at > now() - interval '3 minutes', false) or bot and exists (select 1 from panda_bots b where b.user_id = x.user_id and b.until > now())) order by w desc, stage desc, created_at), '[]'::jsonb)
    from (select p.*, case when p.week = panda_week() then p.wave else 0 end as w from panda_players p
      where p.user_id = auth.uid() or p.user_id in (select b from panda_friends where a = auth.uid())) x
    where exists (select 1 from panda_players where user_id = auth.uid()));
end $$;
create or replace function public.panda_talks() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('asks', (select coalesce(jsonb_agg(jsonb_build_object('pid', p.pid, 'name', panda_pname(p), 'force', panda_force(coalesce(panda_team_of(p), '[]'))) order by k.at), '[]') from (select * from panda_asks where b = auth.uid() order by at limit 20) k join panda_players p on p.user_id = k.a), 'f', (select coalesce(jsonb_object_agg(p.code, x.id), '{}') from panda_friends f join panda_players p on p.user_id = f.b
      join lateral (select max(id) as id from panda_msgs where b = f.a and a = f.b and at > now() - interval '30 days') x on x.id is not null where f.a = auth.uid()),
    'g', (select max(q.id) from panda_members m join panda_msgs q on q.guild_id = m.guild_id where m.user_id = auth.uid() and q.a <> m.user_id and q.at >= m.joined_at and q.at > now() - interval '30 days'
      and not exists (select 1 from panda_blocks where a = m.user_id and b = q.a)));
$$;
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
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'code', p.pid, 'name', p.name, 'me', x.a = u, 't', x.txt, 'at', extract(epoch from x.at)::bigint) order by x.id), '[]') from (
    select * from panda_msgs q where q.id > coalesce(p_after, 0) and q.at > now() - interval '30 days' and case when o is null
        then q.guild_id = m.guild_id and q.at >= m.joined_at and not exists (select 1 from panda_blocks where a = u and b = q.a)
        else q.b is not null and least(q.a, q.b) = least(u, o) and greatest(q.a, q.b) = greatest(u, o) end
      order by q.id desc limit 50) x join panda_players p on p.user_id = x.a);
end $$;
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
  if o is not null and exists (select 1 from panda_players where user_id = o and bot) then return 'fictif'; end if;
  delete from panda_msgs where at < now() - interval '30 days';
  insert into panda_msgs (a, b, guild_id, txt) values (u, o, g, t);
  return 'ok';
end $$;
create or replace function public.panda_block(p_code text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid;
begin
  o := nullif(panda_who(p_code), u);
  if o is null or not exists (select 1 from panda_players where user_id = u) then return; end if;
  insert into panda_blocks (a, b) values (u, o) on conflict do nothing;
  delete from panda_asks where (a = u and b = o) or (a = o and b = u);
  delete from panda_friends where (a = u and b = o) or (a = o and b = u);
end $$;
create or replace function public.panda_unblock(p_code text) returns void language sql security definer set search_path = public as $$
  delete from panda_blocks where a = auth.uid() and b = panda_who(p_code);
$$;
create or replace function public.panda_blocked() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', p.pid, 'name', p.name) order by k.at desc), '[]') from panda_blocks k join panda_players p on p.user_id = k.b where k.a = auth.uid();
$$;
create or replace function public.panda_add(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o panda_players;
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  select * into o from panda_players where code = upper(btrim(p_code)) and not bot;
  if not found or exists (select 1 from panda_blocks where a = o.user_id and b = u) then return 'inconnu'; end if;
  if o.user_id = u then return 'soi'; end if;
  if exists (select 1 from panda_friends where a = u and b = o.user_id) then return 'deja'; end if;
  if (select count(*) from panda_friends where a = u) >= 50 or (select count(*) from panda_friends where a = o.user_id) >= 50 then return 'plein'; end if;
  delete from panda_blocks where a = u and b = o.user_id;
  delete from panda_asks where (a = u and b = o.user_id) or (a = o.user_id and b = u);
  insert into panda_friends (a, b) values (u, o.user_id), (o.user_id, u) on conflict do nothing;
  return 'ok';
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
      insert into panda_players values (u, p.code, p.name, p.stage, p.rebirths, p.wave, p.week, p.best, p.scored_at, p.created_at, p.lead);
      update panda_players set pub = p.pub where user_id = u;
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
create or replace function public.panda_guild() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m panda_members; g panda_guilds; w panda_wars; f panda_guilds; s int; t jsonb; r jsonb;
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
    select * into w from panda_wars where (a = g.id or b = g.id) and win is null order by id desc limit 1;
    if found then
      s := case when w.a = g.id then 0 else 1 end;
      select * into f from panda_guilds where id = case s when 0 then w.b else w.a end;
      r := r || jsonb_build_object('war', jsonb_build_object('id', w.id, 'left', greatest(extract(epoch from w.ends - now()), 0)::int, 'npc', w.npc, 'k', w.k,
        'pts', case s when 0 then w.pa else w.pb end, 'foe_pts', case s when 0 then w.pb else w.pa end,
        'max', panda_war_max(w, s), 'used', (select count(*) from panda_attacks where war_id = w.id and user_id = u), 'late', m.joined_at > w.starts,
        'foe', case when f.id is null then null else jsonb_build_object('code', f.code, 'name', panda_gshow(f), 'flag', f.flag, 'bot', (select bool_and(p.bot) from panda_members y join panda_players p using (user_id) where y.guild_id = f.id)) end,
        'theirs', panda_posts_json(w.id, 1 - s), 'mine', panda_posts_json(w.id, s),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('name', panda_pname(p), 'bot', p.bot, 'us', x.side = 1 - s, 'z', x.zone, 'won', x.won, 'pts', x.pts) order by x.id desc), '[]')
          from (select * from panda_attacks where war_id = w.id order by id desc limit 8) x join panda_players p on p.user_id = x.user_id)));
    end if;
  end if;
  return coalesce(r, '{}') || jsonb_build_object('done', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'npc', x.npc, 'win', x.win = 1 - x.side, 'draw', x.win = 2, 'pts', case x.side when 1 then x.pa else x.pb end, 'foe_pts', case x.side when 1 then x.pb else x.pa end) order by x.id), '[]')
    from (select distinct on (q.id) q.*, k.side from panda_attacks k join panda_wars q on q.id = k.war_id where k.user_id = u and q.win is not null order by q.id desc limit 5) x));
end $$;
create or replace function public.panda_posts_json(p_war bigint, p_side int) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('z', o.zone, 'n', o.n, 'name', panda_pname(p), 'bot', p.bot, 'team', o.team, 'hp', o.hp, 'down', o.down) order by o.zone, o.n), '[]')
  from panda_posts o left join panda_players p on p.user_id = o.user_id where o.war_id = p_war and o.side = p_side
$$;
create or replace function public.panda_guild_kick(p_code text) returns void language sql security definer set search_path = public as $$
  delete from panda_members where not chief and user_id = panda_who(p_code)
    and guild_id = (select guild_id from panda_members where user_id = auth.uid() and chief);
$$;
create or replace function public.panda_guild_list() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', nm, 'flag', flag, 'trophies', trophies, 'force', f, 'n', n, 'bot', bot)), '[]')
  from (select g.code, panda_gshow(g) nm, g.flag, g.trophies, avg(m.force)::int f, count(*) n, bool_and(p.bot) bot from panda_guilds g join panda_members m on m.guild_id = g.id join panda_players p on p.user_id = m.user_id
    where g.open and exists (select 1 from panda_players where user_id = auth.uid()) group by g.id having count(*) < 20
    order by abs(avg(m.force) - (select coalesce(panda_force(panda_team(data, null)), 0) from panda_saves where user_id = auth.uid())), count(*) desc limit 6) x
$$;
create or replace function public.panda_rivals() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'flag', r.flag, 'trophies', r.trophies, 'force', r.force, 'n', r.n, 'bot', (select bool_and(p.bot) from panda_members y join panda_players p using (user_id) where y.guild_id = r.id))), '[]')
  from panda_members m, panda_rivals_of(m.guild_id) r where m.user_id = auth.uid() and m.chief
$$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('panda_who', 'panda_pname', 'panda_flag_name', 'panda_bot_team', 'panda_bot_lead', 'panda_strike', 'panda_war_open', 'panda_tick_do', 'panda_tick',
    'panda_bots_remove', 'panda_team_of', 'panda_profile', 'panda_ask', 'panda_ask_no', 'panda_spar', 'panda_ladder', 'panda_public') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.panda_flag_name(text), public.panda_profile(text), public.panda_ask(text), public.panda_ask_no(text), public.panda_spar(text, int[]), public.panda_ladder(), public.panda_public(boolean) to authenticated;

create or replace view fondateur.panda_joueurs as
select p.name as joueur, p.stage as etape, p.rebirths as renaissances, p.best as meilleure_vague,
  case when p.bot then 'Fictif' when u.is_anonymous then 'Invité' else 'Google' end as compte,
  (select count(*) from public.panda_friends f where f.a = p.user_id) as amis,
  to_char(p.scored_at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as derniere_partie
from public.panda_players p join auth.users u on u.id = p.user_id order by p.bot, p.best desc;
