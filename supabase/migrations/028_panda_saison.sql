-- Bamboo Brigade : saison classée. Une partie à part, remise à zéro pour tous, un classement, et la Grande Roue tirée par le serveur.
-- Tant que panda_seasons est vide, rien ne s'affiche dans le jeu. Ouvrir une saison = une ligne :
--   insert into public.panda_seasons values ('2027-02', 'Saison du Phénix', '2027-02-01 00:00 Europe/Brussels', '2027-03-01 00:00 Europe/Brussels', 'phenix');
-- boss : le gardien de la saison, un boss des mondes (sanglier, singe, yeti, lion, lave, crapaud, kraken, phenix, renard, guimauve, vapeur)
create table if not exists public.panda_seasons (
  k text primary key check (k ~ '^[a-z0-9-]{1,20}$'), name text not null, start_at timestamptz not null, end_at timestamptz not null, boss text not null default 'phenix', check (end_at > start_at)
);
create table if not exists public.panda_season_runs (
  k text not null references public.panda_seasons (k) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 60000), rev int not null default 1,
  stage int not null default 0, stage_at timestamptz not null default now(), start_at timestamptz not null default now(),
  spins int not null default 0,                        -- tours de roue joués dans cette saison
  faux boolean not null default false,                 -- étape impossible dans le temps écoulé : absent du classement
  primary key (k, user_id)
);
create index if not exists panda_season_rank on public.panda_season_runs (k, stage desc, stage_at) where not faux;
-- La chance suit le joueur d'une saison à l'autre : n = tours de roue, found_at = Panda Doré trouvé ; last et last_r = dernier tirage, rendu tel quel si le téléphone le redemande
create table if not exists public.panda_season_luck (
  user_id uuid primary key references auth.users (id) on delete cascade,
  n int not null default 0, last text, last_r jsonb, found_at timestamptz, found_n int
);
create index if not exists panda_season_found on public.panda_season_luck (found_at desc) where found_at is not null;
alter table public.panda_seasons enable row level security;
alter table public.panda_season_runs enable row level security;
alter table public.panda_season_luck enable row level security;
revoke all on public.panda_seasons, public.panda_season_runs, public.panda_season_luck from public, anon, authenticated;
drop trigger if exists panda_ban on public.panda_season_runs;
create trigger panda_ban before insert or update on public.panda_season_runs for each row execute function public.panda_ban_stop('user_id');
drop trigger if exists panda_ban on public.panda_season_luck;
create trigger panda_ban before insert or update on public.panda_season_luck for each row execute function public.panda_ban_stop('user_id');

create or replace function public.panda_day() returns date language sql stable set search_path = public as $$ select (now() at time zone 'Europe/Brussels')::date $$;
-- Étape la plus haute croyable après h heures de saison : très au-dessus de ce que 3 heures par jour permettent en simulation
create or replace function public.panda_season_max(h numeric) returns int language sql immutable set search_path = public as $$ select floor(15 + 35 * power(greatest(h, 0), 0.6))::int $$;

-- Ce que l'écran de saison doit savoir : la saison ouverte, ma partie, ma chance, mes saisons finies (pour la relique), les Pandas Dorés trouvés depuis deux jours
create or replace function public.panda_season() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('k', s.k, 'name', s.name, 'boss', s.boss, 'at', extract(epoch from s.start_at), 'end', extract(epoch from s.end_at), 'now', extract(epoch from now()),
    'run', (select jsonb_build_object('stage', r.stage, 'rev', r.rev) from panda_season_runs r where r.k = s.k and r.user_id = auth.uid()),
    'lien', panda_linked(auth.uid()),
    'l', coalesce((select jsonb_build_object('n', l.n, 'e', l.found_n, 'at', coalesce(extract(epoch from l.found_at)::bigint, 0)) from panda_season_luck l where l.user_id = auth.uid()), '{"n":0,"at":0}'),
    'finds', (select coalesce(jsonb_agg(jsonb_build_object('n', x.n, 'e', x.e, 'at', x.at, 'me', x.me) order by x.at), '[]') from (
      select panda_pname(p) n, l.found_n e, extract(epoch from l.found_at)::bigint at, l.user_id = auth.uid() me
      from panda_season_luck l join panda_players p using (user_id)
      where l.found_at > now() - interval '2 days' and not p.bot and not panda_banned(p.user_id) order by l.found_at desc limit 5) x))
    from panda_seasons s where now() between s.start_at and s.end_at order by s.start_at desc limit 1), '{}')
    || jsonb_build_object('past', (select coalesce(jsonb_agg(jsonb_build_object('k', s.k, 'name', s.name, 'stage', r.stage) order by s.end_at), '[]')
      from panda_season_runs r join panda_seasons s using (k) where r.user_id = auth.uid() and not r.faux and s.end_at < now() and s.end_at > now() - interval '400 days'))
  where auth.uid() is not null;
$$;
create or replace function public.panda_season_load(p_k text) returns jsonb language sql stable security definer set search_path = public as
$$ select jsonb_build_object('data', data, 'rev', rev) from panda_season_runs where k = p_k and user_id = auth.uid() $$;

-- Envoi de la partie de saison. Une heure de battement après la fin. Autre appareil entre-temps : rien n'est écrit, la version du serveur revient
create or replace function public.panda_season_push(p_k text, p_data jsonb, p_rev int) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r panda_season_runs; st int;
begin
  if u is null then raise exception 'compte' using errcode = '42501'; end if;
  if jsonb_typeof(p_data) <> 'object' or p_data ->> 'v' is distinct from '1' or p_data ->> 'sk' is distinct from p_k then raise exception 'sauvegarde' using errcode = '22023'; end if;
  if not exists (select 1 from panda_seasons where k = p_k and now() between start_at and end_at + interval '1 hour') then return jsonb_build_object('no', 'saison'); end if;
  st := panda_int(p_data, 'max', 5000);
  select * into r from panda_season_runs where k = p_k and user_id = u for update;
  if not found then
    insert into panda_season_runs (k, user_id, data, stage, faux) values (p_k, u, p_data, st, st > 60) on conflict do nothing returning * into r;
    if found then return jsonb_build_object('rev', r.rev); end if;
    select * into r from panda_season_runs where k = p_k and user_id = u for update;
  end if;
  if r.rev <> p_rev then return jsonb_build_object('rev', null, 'srv', r.rev, 'data', r.data); end if;
  update panda_season_runs set data = p_data, rev = r.rev + 1, stage = greatest(r.stage, st), stage_at = case when st > r.stage then now() else r.stage_at end,
    faux = r.faux or st > panda_season_max(extract(epoch from now() - r.start_at) / 3600)
    where k = p_k and user_id = u;
  return jsonb_build_object('rev', r.rev + 1);
end $$;

-- Un tour de la Grande Roue, tiré ici et jamais sur le téléphone. Lots 0 à 7 : mêmes chances que ROUE dans 29-saison.js, affichées aux joueurs ; 8 = Panda Doré, 0,05 % + 0,005 point tous les 3 tours, pour toujours.
-- 3 tours par jour depuis le premier jour du joueur, plus 6 offerts par la flamme. p_id : redemander le même tour rend le même lot
create or replace function public.panda_season_spin(p_k text, p_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); l panda_season_luck; r panda_season_runs; w int[] := array[4, 26, 10, 22, 16, 12, 8, 2]; x numeric; i int := 8; o jsonb;
begin
  if p_id is null or length(p_id) not between 6 and 40 then raise exception 'tour' using errcode = '22023'; end if;
  select q.* into r from panda_season_runs q join panda_seasons s using (k) where q.k = p_k and q.user_id = u and now() between s.start_at and s.end_at + interval '1 hour' for update of q;
  if not found then return jsonb_build_object('no', 'saison'); end if;
  insert into panda_season_luck (user_id) values (u) on conflict do nothing;
  select * into l from panda_season_luck where user_id = u for update;
  if l.last = p_id then return l.last_r; end if;
  if r.spins >= 3 * (panda_day() - (r.start_at at time zone 'Europe/Brussels')::date + 1) + 6 then return jsonb_build_object('no', 'essais'); end if;
  if l.found_at is not null or random() >= least(1, 0.0005 + 0.00005 * (l.n / 3)) then
    x := random() * 100; i := 0;
    while i < 7 and x >= w[i + 1] loop x := x - w[i + 1]; i := i + 1; end loop;
  end if;
  o := jsonb_build_object('i', i, 'n', l.n + 1);
  update panda_season_runs set spins = spins + 1 where k = p_k and user_id = u;
  update panda_season_luck set n = l.n + 1, last = p_id, last_r = o, found_at = case when i = 8 then now() else l.found_at end, found_n = case when i = 8 then l.n + 1 else l.found_n end where user_id = u;
  return o;
end $$;

-- Classement : les 30 premiers et mes voisins. Compte Google ou Discord obligatoire ; aucun joueur fictif n'y joue ; « tout le monde » ne montre que ceux qui l'ont choisi
create or replace function public.panda_season_top(p_all boolean) returns jsonb language sql stable security definer set search_path = public as $$
  with s as (select k from panda_seasons where now() between start_at and end_at order by start_at desc limit 1),
    l as (select p.*, r.stage st, row_number() over (order by r.stage desc, r.stage_at) rk from s join panda_season_runs r using (k) join panda_players p on p.user_id = r.user_id
      where not r.faux and not p.bot and panda_linked(p.user_id) and not panda_banned(p.user_id)
        and (p.user_id = auth.uid() or case when p_all then p.pub else exists (select 1 from panda_friends f where f.a = auth.uid() and f.b = p.user_id) end)),
    me as (select rk from l where user_id = auth.uid())
  select coalesce(jsonb_agg(jsonb_build_object('rk', l.rk, 'name', panda_pname(p), 'me', l.user_id = auth.uid(), 'stage', l.st, 'cx', panda_int(coalesce(v.data, '{}'), 'cx', 1000000),
      'skin', case when v.data ->> 'tenue' in ('phenix', 'phenixb', 'phenixo') then v.data ->> 'tenue' else left(v.data -> 'wear' ->> 0, 20) end) order by l.rk), '[]')
    from l join panda_players p using (user_id) left join panda_saves v using (user_id)
    where exists (select 1 from panda_players where user_id = auth.uid()) and (l.rk <= 30 or abs(l.rk - (select rk from me)) <= 4);
$$;
revoke all on function public.panda_day(), public.panda_season_max(numeric), public.panda_season(), public.panda_season_load(text), public.panda_season_push(text, jsonb, int), public.panda_season_spin(text, text), public.panda_season_top(boolean) from public, anon, authenticated;
grant execute on function public.panda_season(), public.panda_season_load(text), public.panda_season_push(text, jsonb, int), public.panda_season_spin(text, text), public.panda_season_top(boolean) to authenticated;

-- Effacer son compte et changer de compte : versions de la 027, plus les tables de saison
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
  delete from panda_season_runs where user_id = auth.uid();
  delete from panda_season_luck where user_id = auth.uid();
  delete from panda_sponsors where pupil = auth.uid() or master = auth.uid();
$$;
create or replace function public.panda_move_in(p_token text) returns boolean language plpgsql security definer set search_path = public as $$
declare g uuid; r boolean; v boolean;
begin
  select user_id into g from panda_moves where token_hash = md5('panda:' || p_token) and expires_at > now();
  v := exists (select 1 from panda_players where user_id = auth.uid());
  r := panda_move_in_0(p_token);
  if r and g is not null then
    update panda_orders set user_id = auth.uid() where user_id = g and done is null;
    update panda_avis set user_id = auth.uid() where user_id = g;
    update panda_titan k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_titan x where x.war_id = k.war_id and x.user_id = auth.uid());
    update panda_titan_hits set user_id = auth.uid() where user_id = g;
    update panda_gt_m k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_gt_m x where x.gt_id = k.gt_id and x.user_id = auth.uid());
    update panda_gt_hits set user_id = auth.uid() where user_id = g;
    update panda_gt_day k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_gt_day x where x.user_id = auth.uid());
    update panda_season_runs k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_season_runs x where x.k = k.k and x.user_id = auth.uid());
    insert into panda_season_luck as z (user_id, n, last, last_r, found_at, found_n) select auth.uid(), n, last, last_r, found_at, found_n from panda_season_luck where user_id = g
      on conflict (user_id) do update set n = greatest(z.n, excluded.n), found_at = coalesce(z.found_at, excluded.found_at), found_n = case when z.found_at is null then excluded.found_n else z.found_n end;
    delete from panda_season_luck where user_id = g;
    if not v then update panda_sponsors set pupil = auth.uid() where pupil = g and master <> auth.uid(); end if;
    update panda_sponsors set master = auth.uid() where master = g and pupil <> auth.uid();
    delete from panda_sponsors where pupil = g or master = g;
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;
