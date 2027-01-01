-- Bamboo Brigade : le Duel de châteaux, joueur contre joueur. Force égale pour tous, tickets d'entrée, ligues au mois.
-- Le duel se joue dans le téléphone de l'attaquant, contre la bande et la façon de jouer de l'autre ; le serveur choisit l'adversaire,
-- vérifie la bande, la durée et les tickets, et compte lui-même les points. Ajoute seulement : aucune table existante n'est modifiée.
create table if not exists public.panda_arena (
  user_id uuid primary key references public.panda_players (user_id) on delete cascade,
  bot boolean not null default false,
  pts int not null default 0 check (pts >= 0),
  haut int not null default 0,                 -- meilleur score du mois : on ne redescend pas sous la ligue atteinte
  best int not null default 0,                 -- meilleur score depuis toujours : cadeaux de ligue
  k text not null default '', mn int not null default 0,       -- mois en cours, combats de ce mois
  fk text, fpts int,                           -- dernier mois joué et fini, pour son jade
  def jsonb, pow text, skins jsonb, st jsonb, skin text not null default 'classique',   -- la bande, son pouvoir, ses pandas, et la façon de jouer du joueur
  tk int not null default 5, tat timestamptz not null default now(),   -- tickets en réserve, et l'heure du dernier rendu
  day date not null default '2000-01-01', bon jsonb not null default '{}', dn int not null default 0, -- tickets gagnés ailleurs et défenses comptées aujourd'hui
  sr int not null default 0,                   -- victoires de suite
  win int not null default 0, lose int not null default 0, at timestamptz not null default now()
);
create index if not exists panda_arena_pts on public.panda_arena (pts desc);
create table if not exists public.panda_arena_fights (
  id bigint generated always as identity primary key,
  a uuid not null references public.panda_players (user_id) on delete cascade,
  b uuid not null references public.panda_players (user_id) on delete cascade,
  rev bigint, at timestamptz not null default now(), fin timestamptz,
  win boolean, da int not null default 0, db int not null default 0, pa int, sr int, t real, vie int, deck jsonb, pow text, check (a <> b)
);
create index if not exists panda_arena_fights_a on public.panda_arena_fights (a, id desc);
create index if not exists panda_arena_fights_b on public.panda_arena_fights (b, id desc);
alter table public.panda_arena enable row level security;
alter table public.panda_arena_fights enable row level security;
revoke all on public.panda_arena, public.panda_arena_fights from public, anon, authenticated;

create or replace function public.panda_ar_mois() returns text language sql stable set search_path = public as $$ select to_char(now() at time zone 'Europe/Brussels', 'YYYY-MM') $$;
create or replace function public.panda_ar_lig(p int) returns int language sql immutable set search_path = public as $$ select least(p / 300, 5) $$;
-- Points réels d'un joueur : un mois fini sans revenir compte déjà pour moitié. Les fictifs ne bougent pas
create or replace function public.panda_ar_pts(r panda_arena) returns int language sql stable set search_path = public as
$$ select case when r.bot or r.k = panda_ar_mois() then r.pts else r.pts / 2 end $$;
-- Même calcul que le jeu l'affiche avant le combat
create or replace function public.panda_ar_gain(me int, foe int, w boolean) returns int language sql immutable set search_path = public as $$
  select case when w then least(greatest(round(28 + (foe - me) / 12.0)::int, 12), 45) else -least(greatest(round(16 + (me - foe) / 15.0)::int, 6), 30) end $$;

-- Adresse du panda qui défend : elle monte avec la ligue
create or replace function public.panda_ar_ia(r panda_arena) returns numeric language sql stable set search_path = public as $$ select round((.2 + .7 * least(panda_ar_pts(r) / 1500.0, 1))::numeric, 2) $$;
-- La bande envoyée, vérifiée, ou null : quatre armes différentes et un pouvoir, tous ouverts par l'avancée du joueur
create or replace function public.panda_ar_deck(t jsonb, p_pow text, d jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare c constant jsonb := '{"sarbacane":0,"riz":0,"baguettes":0,"patate":0,"jaderay":30,"fusee":40,"dragon":55}'; w constant jsonb := '{"bouclier":0,"soin":0,"bombe":33,"gel":45}';
  m int := panda_int(coalesce(d, '{}'), 'max', 100000); k text; o jsonb := '[]';
begin
  if jsonb_typeof(t) is distinct from 'array' or jsonb_array_length(t) <> 4 or w -> p_pow is null or (w ->> p_pow)::int > m then return null; end if;
  for k in select value from jsonb_array_elements_text(t) loop
    if k is null or c -> k is null or (c ->> k)::int > m or o ? k then return null; end if;
    o := o || to_jsonb(k);
  end loop;
  return o;
end $$;
-- Les pandas montrés : seulement ceux que le joueur possède
create or replace function public.panda_ar_skins(t jsonb, d jsonb) returns jsonb language sql immutable set search_path = public as $$
  select jsonb_agg(case when s ~ '^[a-z0-9]{2,16}$' and (coalesce(d -> 'skins' ? s, false) or coalesce(d -> 'sks' ? s, false)) then s else 'classique' end order by i)
  from (select i, case when jsonb_typeof(t) = 'array' then t ->> (i - 1) end s from generate_series(1, 4) i) x $$;
-- La façon de jouer : trois nombres de 0 à 1, ou rien
create or replace function public.panda_ar_st(t jsonb) returns jsonb language sql immutable set search_path = public as $$
  select case when jsonb_typeof(t) = 'object' and (select count(*) = 3 from unnest(array['am', 'me', 'v']) k where t ->> k ~ '^(0(\.\d{1,3})?|1(\.0+)?)$')
    then jsonb_build_object('am', (t ->> 'am')::numeric, 'me', (t ->> 'me')::numeric, 'v', (t ->> 'v')::numeric) end $$;

-- Ma ligne, créée à la première visite, remise au jour et au mois
create or replace function public.panda_ar_moi(u uuid) returns panda_arena language plpgsql security definer set search_path = public as $$
declare r panda_arena; d date := (now() at time zone 'Europe/Brussels')::date; m text := panda_ar_mois(); q int; z int;
begin
  insert into panda_arena (user_id, k, day) select user_id, m, d from panda_players where user_id = u and not bot on conflict do nothing;
  select * into r from panda_arena where user_id = u for update;
  if not found then return null; end if;
  if r.day <> d then r.day := d; r.bon := '{}'; r.dn := 0; end if;
  -- Un ticket toutes les deux heures, jusqu'à cinq. Les tickets gagnés ailleurs peuvent dépasser cinq
  if r.tk >= 5 then r.tat := now();
  else z := least(floor(extract(epoch from now() - r.tat) / 7200)::int, 5 - r.tk); if z > 0 then r.tk := r.tk + z; r.tat := case when r.tk >= 5 then now() else r.tat + z * interval '2 hours' end; end if; end if;
  if r.k <> m then
    if r.mn > 0 then r.fk := r.k; r.fpts := r.pts; end if;
    q := r.pts / 2; r.k := m; r.pts := q; r.haut := q; r.mn := 0;
  end if;
  update panda_arena set day = r.day, bon = r.bon, tk = r.tk, tat = r.tat, dn = r.dn, k = r.k, pts = r.pts, haut = r.haut, mn = r.mn, fk = r.fk, fpts = r.fpts where user_id = u;
  return r;
end $$;

-- Trois adversaires : un plus faible, un proche, un plus fort. Les vrais joueurs d'abord. La liste ne change qu'après un combat
create or replace function public.panda_ar_foes(u uuid, p int, g text) returns table (user_id uuid, pts int) language sql stable security definer set search_path = public as $$
  with c as (
    select r.user_id, panda_ar_pts(r) v, r.bot from panda_arena r where r.user_id <> u and r.def is not null and not panda_banned(r.user_id)
      and not exists (select 1 from panda_blocks b where (b.a = u and b.b = r.user_id) or (b.a = r.user_id and b.b = u))
      and not exists (select 1 from panda_arena_fights f where f.a = u and f.b = r.user_id and f.at > now() - interval '3 hours')),
  n as (select * from c order by abs(v - p) + case when bot then 120 else 0 end, user_id limit 18),
  q as (select *, ntile(3) over (order by v, user_id) z from n),
  f as (select *, row_number() over (partition by z order by bot, md5(g || user_id)) i from q)
  select user_id, v from f where i = 1 order by v, user_id $$;
create or replace function public.panda_ar_fiche(u uuid, p int, o uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pid', p_.pid, 'name', panda_pname(p_), 'bot', p_.bot, 'skin', r.skin, 'pts', panda_ar_pts(r), 'deck', r.def, 'pow', r.pow,
    'plus', panda_ar_gain(p, panda_ar_pts(r), true), 'moins', -panda_ar_gain(p, panda_ar_pts(r), false))
  from panda_arena r join panda_players p_ on p_.user_id = r.user_id where r.user_id = o and r.def is not null $$;
create or replace function public.panda_ar_graine(r panda_arena) returns text language sql immutable set search_path = public as $$ select r.user_id::text || r.day || ':' || r.win || ':' || r.lose $$;

create or replace function public.panda_ar_rang(r panda_arena) returns int language sql stable security definer set search_path = public as $$
  select case when r.mn > 0 then (select count(*)::int + 1 from panda_arena x where x.user_id <> r.user_id and (x.bot or x.mn > 0 and x.k = r.k) and x.pts > r.pts) end $$;

create or replace function public.panda_arena() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r panda_arena;
begin
  r := panda_ar_moi(u); if r.user_id is null then return null; end if;
  return jsonb_build_object('pts', r.pts, 'best', r.best, 'win', r.win, 'lose', r.lose, 'tk', r.tk, 'tn', case when r.tk < 5 then r.tat + interval '2 hours' end, 'sr', r.sr, 'bon', r.bon, 'rank', panda_ar_rang(r),
    'end', (date_trunc('month', now() at time zone 'Europe/Brussels') + interval '1 month') at time zone 'Europe/Brussels',
    'fin', case when r.fk is not null then jsonb_build_object('k', r.fk, 'pts', r.fpts) end,
    'foes', (select coalesce(jsonb_agg(panda_ar_fiche(u, r.pts, f.user_id) order by f.pts), '[]') from panda_ar_foes(u, r.pts, panda_ar_graine(r)) f),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'moi', f.a = u, 'pid', p.pid, 'name', panda_pname(p), 'bot', p.bot, 'win', f.win = (f.a = u), 'd', case when f.a = u then f.da else f.db end, 'at', f.at,
          'rev', v, 'foe', case when v then panda_ar_fiche(u, r.pts, f.a) end) order by f.id desc), '[]')
        from (select * from panda_arena_fights where (a = u or b = u) and fin is not null order by id desc limit 15) f
        join panda_players p on p.user_id = case when f.a = u then f.b else f.a end, lateral (select panda_ar_rev(u, f.id) v) x));
end $$;
-- Une revanche : contre qui m'a battu, une seule fois, dans les trois jours
create or replace function public.panda_ar_rev(u uuid, f bigint) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from panda_arena_fights x join panda_arena r on r.user_id = x.a where x.id = f and x.b = u and x.win and x.fin > now() - interval '3 days' and r.def is not null
    and not panda_banned(x.a) and not exists (select 1 from panda_arena_fights y where y.a = u and y.rev = f)
    and not exists (select 1 from panda_blocks b where (b.a = u and b.b = x.a) or (b.a = x.a and b.b = u))) $$;

create or replace function public.panda_arena_def(p_deck jsonb, p_pow text, p_skins jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r panda_arena; t jsonb; d jsonb; s jsonb;
begin
  r := panda_ar_moi(u); if r.user_id is null then return '{"no":"fiche"}'; end if;
  select data into d from panda_saves where user_id = u; t := panda_ar_deck(p_deck, p_pow, d);
  if t is null then return '{"no":"equipe"}'; end if;
  s := panda_ar_skins(p_skins, d);
  update panda_arena set def = t, pow = p_pow, skins = s, skin = s ->> 0, at = now() where user_id = u;
  return '{"ok":true}';
end $$;
-- Un ticket gagné dans un autre mode : une fois par jour chacun, dix en réserve au plus
create or replace function public.panda_arena_ticket(p_src text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r panda_arena;
begin
  r := panda_ar_moi(auth.uid()); if r.user_id is null or p_src is null or p_src not in ('arene', 'raid', 'chasse') then return null; end if;
  if r.bon ? p_src then return jsonb_build_object('tk', r.tk, 'ok', false); end if;
  update panda_arena set bon = bon || jsonb_build_object(p_src, 1), tk = least(tk + 1, 10) where user_id = r.user_id returning tk into r.tk;
  return jsonb_build_object('tk', r.tk, 'ok', true);
end $$;

-- Fin d'un combat : un combat jamais fini compte comme perdu
create or replace function public.panda_ar_fin(f panda_arena_fights, p_win boolean, p_vie int, p_t real, p_st jsonb default null) returns panda_arena_fights language plpgsql security definer set search_path = public as $$
declare r panda_arena; e panda_arena; w boolean := p_win; d int; q int;
begin
  -- Une victoire annoncée plus vite qu'un vrai duel, ou trop tard, n'en est pas une. Trois quarts d'heure : on peut quitter le jeu un moment et reprendre
  if w and (p_t is null or p_t < 20 or p_t > 121 or now() - f.at < make_interval(secs => p_t * .8) or now() - f.at > interval '45 minutes' or coalesce(p_vie, 0) not between 1 and 8) then w := false; end if;
  -- Toujours dans le même ordre : deux joueurs qui s'attaquent au même instant ne se bloquent pas
  perform 1 from panda_arena where user_id in (f.a, f.b) order by user_id for update;
  r := panda_ar_moi(f.a); select * into e from panda_arena where user_id = f.b;
  q := case when w then r.sr + 1 else 0 end;
  d := greatest(r.pts + panda_ar_gain(r.pts, panda_ar_pts(e), w) + case when q > 2 then 5 else 0 end, panda_ar_lig(r.haut) * 300) - r.pts;
  update panda_arena set pts = r.pts + d, haut = greatest(haut, r.pts + d), best = greatest(best, r.pts + d), mn = mn + 1, win = win + w::int, lose = lose + (not w)::int, sr = q, st = coalesce(panda_ar_st(p_st), st), at = now() where user_id = f.a;
  f.fin := now(); f.win := w; f.da := d; f.db := 0; f.pa := r.pts + d; f.sr := q; f.t := p_t; f.vie := p_vie;
  -- Le château défié pendant l'absence du joueur ne lui coûte jamais rien ; s'il tient, il rapporte 8 points, cinq fois par jour
  if not e.bot and not w then
    e := panda_ar_moi(f.b);
    if e.dn < 5 then
      f.db := greatest(e.pts + case when w then 0 else 8 end, panda_ar_lig(e.haut) * 300) - e.pts;
      update panda_arena set pts = e.pts + f.db, haut = greatest(haut, e.pts + f.db), best = greatest(best, e.pts + f.db), dn = dn + 1 where user_id = f.b;
    end if;
  end if;
  update panda_arena_fights set fin = f.fin, win = f.win, da = f.da, db = f.db, pa = f.pa, sr = f.sr, t = f.t, vie = f.vie where id = f.id;
  return f;
end $$;

create or replace function public.panda_ar_carte(e panda_arena) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('deck', e.def, 'pow', e.pow, 'skins', coalesce(e.skins, '[]'), 'st', e.st, 'ia', panda_ar_ia(e)) $$;
create or replace function public.panda_arena_go(p_foe text, p_deck jsonb, p_pow text, p_skins jsonb, p_rev bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid := panda_who(p_foe); r panda_arena; e panda_arena; f panda_arena_fights; t jsonb; d jsonb; s jsonb; i bigint;
begin
  r := panda_ar_moi(u); if r.user_id is null then return '{"no":"fiche"}'; end if;
  if panda_banned(u) then return '{"no":"fiche"}'; end if;
  select * into e from panda_arena where user_id = o and def is not null; if not found then return '{"no":"autre"}'; end if;
  -- Réponse perdue en route : le même duel repart, sans reprendre de ticket
  select * into f from panda_arena_fights where a = u and b = o and fin is null and rev is not distinct from p_rev and at > now() - interval '25 seconds';
  if found then return jsonb_build_object('id', f.id, 'foe', panda_ar_carte(e)); end if;
  for f in select * from panda_arena_fights where a = u and fin is null loop perform panda_ar_fin(f, false, 0, null); end loop;
  r := panda_ar_moi(u);
  if exists (select 1 from panda_arena_fights where a = u and at > now() - interval '8 seconds') then return '{"no":"attente"}'; end if;
  select data into d from panda_saves where user_id = u; t := panda_ar_deck(p_deck, p_pow, d);
  if t is null then return '{"no":"equipe"}'; end if;
  if p_rev is not null then
    if not panda_ar_rev(u, p_rev) or not exists (select 1 from panda_arena_fights where id = p_rev and a = o) then return '{"no":"deja"}'; end if;
  else
    if r.tk < 1 then return '{"no":"ticket"}'; end if;
    -- Seulement un des trois adversaires proposés : on ne choisit pas une victime
    if not exists (select 1 from panda_ar_foes(u, r.pts, panda_ar_graine(r)) x where x.user_id = o) then return '{"no":"autre"}'; end if;
  end if;
  insert into panda_arena_fights (a, b, rev, deck, pow) values (u, o, p_rev, t, p_pow) returning id into i;
  s := panda_ar_skins(p_skins, d);
  update panda_arena set tat = case when p_rev is null and tk >= 5 then now() else tat end, tk = tk - (p_rev is null)::int, def = t, pow = p_pow, skins = s, skin = s ->> 0, at = now() where user_id = u;
  return jsonb_build_object('id', i, 'foe', panda_ar_carte(e));
end $$;

create or replace function public.panda_arena_end(p_id bigint, p_win boolean, p_left int, p_t real, p_st jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare f panda_arena_fights;
begin
  select * into f from panda_arena_fights where id = p_id and a = auth.uid() for update; if not found then return null; end if;
  -- La même réponse si le téléphone renvoie le résultat après une coupure
  if f.fin is null then f := panda_ar_fin(f, coalesce(p_win, false), p_left, p_t, p_st); end if;
  return jsonb_build_object('pts', f.pa, 'd', f.da, 'win', f.win, 'sr', f.sr, 'tk', (select tk from panda_arena where user_id = f.a));
end $$;

-- Les 20 premiers du mois, et moi avec mes voisins
create or replace function public.panda_arena_top() returns jsonb language sql volatile security definer set search_path = public as $$
  with l as (select r.user_id, r.skin, r.pts, row_number() over (order by r.pts desc, r.best desc, r.user_id) rk from panda_arena r where (r.bot or r.mn > 0 and r.k = panda_ar_mois()) and not panda_banned(r.user_id)),
  m as (select rk from l where user_id = auth.uid())
  select jsonb_build_object('l', coalesce(jsonb_agg(jsonb_build_object('pid', p.pid, 'name', panda_pname(p), 'bot', p.bot, 'skin', l.skin, 'pts', l.pts, 'rk', l.rk, 'me', l.user_id = auth.uid()) order by l.rk), '[]'))
  from l join panda_players p using (user_id) where exists (select 1 from panda_players where user_id = auth.uid()) and (l.rk <= 20 or l.rk between (select rk from m) - 2 and (select rk from m) + 2) $$;

-- Défi amical : mêmes règles, sans points ni ticket
create or replace function public.panda_arena_spar(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select panda_ar_carte(r) || jsonb_build_object('skin', r.skin, 'pts', panda_ar_pts(r))
  from panda_arena r where r.user_id = panda_who(p_id) and r.user_id <> auth.uid() and r.def is not null and exists (select 1 from panda_players where user_id = auth.uid())
    and not exists (select 1 from panda_blocks b where (b.a = auth.uid() and b.b = r.user_id) or (b.a = r.user_id and b.b = auth.uid())) $$;

-- Les joueurs fictifs, toujours signalés : douze bandes, réparties de Bambou à Dragon, chacune avec sa façon de jouer
with e (i, t, w) as (values
  (0, 'sarbacane riz baguettes patate', 'soin'), (1, 'riz patate baguettes sarbacane', 'bouclier'), (2, 'baguettes sarbacane patate riz', 'soin'), (3, 'patate baguettes riz sarbacane', 'bouclier'),
  (4, 'sarbacane jaderay patate riz', 'soin'), (5, 'riz baguettes jaderay patate', 'bombe'), (6, 'fusee sarbacane riz baguettes', 'bouclier'), (7, 'fusee patate baguettes jaderay', 'bombe'),
  (8, 'dragon riz jaderay sarbacane', 'gel'), (9, 'dragon patate baguettes sarbacane', 'bombe'), (10, 'dragon fusee jaderay baguettes', 'bouclier'), (11, 'dragon fusee riz patate', 'gel')),
b as (select b.user_id, b.n, p.lead, p.team, least(1650, (1700 * power(((b.n * 61) % 100) / 100.0, 1.7))::int) pts from public.panda_bots b join public.panda_players p using (user_id))
insert into public.panda_arena (user_id, bot, pts, haut, best, def, pow, skins, skin, st, mn)
  select b.user_id, true, b.pts, b.pts, b.pts, to_jsonb(string_to_array(e.t, ' ')), e.w,
    (select jsonb_agg(coalesce(b.team -> (o % greatest(jsonb_array_length(b.team), 1)) ->> 's', 'classique') order by o) from generate_series(0, 3) o), coalesce(b.lead ->> 'skin', 'classique'),
    jsonb_build_object('am', round(.25 + (b.n * 37 % 60) / 100.0, 2), 'me', round(.3 + (b.n * 53 % 60) / 100.0, 2), 'v', round(.2 + (b.n * 71 % 60) / 100.0, 2)), 1
  from b join e on e.i = case when b.pts < 250 then b.n % 4 when b.pts < 700 then 1 + b.n % 7 else 3 + b.n % 9 end on conflict do nothing;

revoke all on function public.panda_ar_mois(), public.panda_ar_lig(int), public.panda_ar_pts(panda_arena), public.panda_ar_gain(int, int, boolean), public.panda_ar_ia(panda_arena), public.panda_ar_deck(jsonb, text, jsonb), public.panda_ar_skins(jsonb, jsonb), public.panda_ar_st(jsonb), public.panda_ar_carte(panda_arena), public.panda_ar_moi(uuid),
  public.panda_ar_foes(uuid, int, text), public.panda_ar_fiche(uuid, int, uuid), public.panda_ar_graine(panda_arena), public.panda_ar_rang(panda_arena), public.panda_ar_rev(uuid, bigint), public.panda_ar_fin(panda_arena_fights, boolean, int, real, jsonb),
  public.panda_arena(), public.panda_arena_def(jsonb, text, jsonb), public.panda_arena_ticket(text), public.panda_arena_go(text, jsonb, text, jsonb, bigint), public.panda_arena_end(bigint, boolean, int, real, jsonb), public.panda_arena_top(), public.panda_arena_spar(text) from public, anon, authenticated;
grant execute on function public.panda_arena(), public.panda_arena_def(jsonb, text, jsonb), public.panda_arena_ticket(text), public.panda_arena_go(text, jsonb, text, jsonb, bigint), public.panda_arena_end(bigint, boolean, int, real, jsonb), public.panda_arena_top(), public.panda_arena_spar(text) to authenticated;
