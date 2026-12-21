-- Midas Brawl (2e jeu du studio) : classement des vrais joueurs du mode Classé.
-- Tout est dans des objets préfixés midas_ : aucune table d'Orbiluce n'est touchée.
-- Pas de compte : chaque joueur garde sur son appareil un secret aléatoire ; la base
-- n'en garde que l'empreinte. Les points sont calculés ici à partir de la place
-- obtenue (1 à 4), jamais envoyés par le jeu, avec au plus une partie toutes les 40 s.

create table if not exists public.midas_players (
  id bigint generated always as identity primary key,
  secret_hash text not null unique,
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  name text not null default 'Aventurier' check (char_length(name) between 1 and 16),
  pts int not null default 0 check (pts between 0 and 9999),
  played int not null default 0,
  wins int not null default 0,
  best int not null default 0,
  promo_guard boolean not null default false,
  last_result timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.midas_players enable row level security;
revoke all on public.midas_players from public, anon, authenticated;
create index if not exists midas_players_pts on public.midas_players (pts desc, updated_at);

-- Nom propre : lettres, chiffres, espace, - _ ' . ; 16 caractères au plus.
create or replace function public.midas_clean_name(n text) returns text
language sql immutable as $$
  select coalesce(nullif(left(btrim(regexp_replace(coalesce(n, ''), '[^[:alnum:] _''.-]', '', 'g')), 16), ''), 'Aventurier')
$$;

-- Plancher de la division (même règle que le jeu : 5 rangs × 3 divisions de 100, puis Maître 1500, GM 1800, Challenger 2100).
create or replace function public.midas_floor(p int) returns int
language sql immutable as $$
  select case when p >= 2100 then 2100 when p >= 1800 then 1800 when p >= 1500 then 1500 else (p / 100) * 100 end
$$;

create or replace function public.midas_view(r public.midas_players) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', r.code, 'name', r.name, 'pts', r.pts, 'played', r.played, 'wins', r.wins, 'best', r.best,
    'pos', (select count(*) + 1 from midas_players o where o.pts > r.pts),
    'total', (select count(*) from midas_players where played > 0))
$$;

-- Inscription (ou reconnexion) : le secret identifie le joueur. Les points de départ
-- (gagnés avant la mise en ligne) sont acceptés jusqu'à 300 (Argent I).
create or replace function public.midas_join(p_secret text, p_code text, p_name text, p_pts int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h text; r midas_players;
begin
  if p_secret is null or length(p_secret) < 24 or length(p_secret) > 80 then raise exception 'secret'; end if;
  h := md5('midas:' || p_secret);
  select * into r from midas_players where secret_hash = h;
  if found then
    update midas_players set name = midas_clean_name(p_name), updated_at = now() where id = r.id returning * into r;
    return midas_view(r);
  end if;
  if upper(coalesce(p_code, '')) !~ '^[A-Z0-9]{6}$' then raise exception 'code'; end if;
  if exists (select 1 from midas_players where code = upper(p_code)) then return jsonb_build_object('error', 'code_pris'); end if;
  insert into midas_players (secret_hash, code, name, pts, best)
    values (h, upper(p_code), midas_clean_name(p_name), least(greatest(coalesce(p_pts, 0), 0), 300), least(greatest(coalesce(p_pts, 0), 0), 300))
    returning * into r;
  return midas_view(r);
end $$;

-- Fin d'une partie classée : place 1 à 4 -> points calculés ici.
create or replace function public.midas_result(p_secret text, p_place int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r midas_players; base int; delta int; nxt int; fl int; old int;
begin
  select * into r from midas_players where secret_hash = md5('midas:' || coalesce(p_secret, ''));
  if not found then raise exception 'inconnu'; end if;
  if p_place is null or p_place < 1 or p_place > 4 then raise exception 'place'; end if;
  old := r.pts;
  if r.last_result is not null and r.last_result > now() - interval '40 seconds' then
    return midas_view(r) || jsonb_build_object('ignored', true);
  end if;
  base := (array[32, 14, -8, -18])[p_place];
  if base > 0 then
    delta := round(base * (case when r.pts < 300 then 1.25 when r.pts < 1500 then 1 else 0.85 end));
  else
    delta := round(base * (case when r.pts < 300 then 0.6 when r.pts < 1500 then 1 else 1.2 end));
  end if;
  nxt := greatest(0, r.pts + delta);
  fl := midas_floor(r.pts);
  if delta < 0 and r.promo_guard then nxt := greatest(nxt, fl); end if;
  nxt := least(nxt, 9999);
  update midas_players set
    pts = nxt, played = played + 1, wins = wins + (case when p_place = 1 then 1 else 0 end),
    best = greatest(best, nxt), promo_guard = midas_floor(nxt) > fl, last_result = now(), updated_at = now()
    where id = r.id returning * into r;
  return midas_view(r) || jsonb_build_object('delta', nxt - old);
end $$;

-- Classement public : pseudo, points, parties. Jamais le code ami ni le secret.
create or replace function public.midas_top(p_limit int default 50) returns table (pos bigint, name text, pts int, played int, wins int)
language sql stable security definer set search_path = public as $$
  select rank() over (order by m.pts desc) as pos, m.name, m.pts, m.played, m.wins
  from midas_players m where m.played > 0
  order by m.pts desc, m.updated_at asc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

revoke all on function public.midas_view(public.midas_players) from public, anon, authenticated;
grant execute on function public.midas_join(text, text, text, int), public.midas_result(text, int), public.midas_top(int) to anon, authenticated;

-- Tableau du fondateur : les joueurs de Midas Brawl (sans secret).
create schema if not exists fondateur;
create or replace view fondateur.midas_joueurs as
select name as pseudo, pts as points, played as parties, wins as victoires, best as record,
  to_char(updated_at at time zone 'Europe/Brussels', 'DD/MM HH24:MI') as derniere_partie,
  to_char(created_at at time zone 'Europe/Brussels', 'DD/MM/YYYY') as inscrit_le
from public.midas_players order by pts desc;
