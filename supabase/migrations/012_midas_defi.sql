-- Midas Brawl : défi du jour. Un mini-jeu par jour, 3 essais, le meilleur score
-- compte au classement du jour. Le joueur est identifié par le secret de son
-- appareil (même fiche que le mode Classé). Le score est borné ici (0 à 1500).
create table if not exists public.midas_daily (
  day date not null,
  player_id bigint not null references public.midas_players (id) on delete cascade,
  best int not null default 0 check (best between 0 and 1500),
  tries int not null default 0 check (tries between 0 and 3),
  updated_at timestamptz not null default now(),
  primary key (day, player_id)
);
alter table public.midas_daily enable row level security;
revoke all on public.midas_daily from public, anon, authenticated;
create index if not exists midas_daily_best on public.midas_daily (day, best desc, updated_at);

-- Jour du défi : la date de Paris (le jeu calcule la même).
create or replace function public.midas_today() returns date
language sql stable as $$ select (now() at time zone 'Europe/Paris')::date $$;

create or replace function public.midas_daily_view(p_player bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'day', midas_today(),
    'me', (select jsonb_build_object('best', d.best, 'tries', d.tries,
      'pos', (select count(*) + 1 from midas_daily o where o.day = d.day and (o.best > d.best or (o.best = d.best and o.updated_at < d.updated_at))))
      from midas_daily d where d.day = midas_today() and d.player_id = p_player),
    'total', (select count(*) from midas_daily where day = midas_today()),
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'best', t.best) order by t.best desc, t.updated_at)
      from (select * from midas_daily where day = midas_today() order by best desc, updated_at limit 10) t join midas_players p on p.id = t.player_id), '[]'::jsonb))
$$;

-- Envoi d'un essai : refusé après 3 essais ; garde le meilleur score.
create or replace function public.midas_daily_submit(p_secret text, p_score int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid bigint; d midas_daily;
begin
  select id into pid from midas_players where secret_hash = md5('midas:' || coalesce(p_secret, ''));
  if pid is null then raise exception 'inconnu'; end if;
  if p_score is null or p_score < 0 or p_score > 1500 then raise exception 'score'; end if;
  select * into d from midas_daily where day = midas_today() and player_id = pid for update;
  if found and d.tries >= 3 then return midas_daily_view(pid) || jsonb_build_object('refused', true); end if;
  insert into midas_daily (day, player_id, best, tries) values (midas_today(), pid, p_score, 1)
  on conflict (day, player_id) do update set tries = midas_daily.tries + 1,
    best = greatest(midas_daily.best, excluded.best),
    updated_at = case when excluded.best > midas_daily.best then now() else midas_daily.updated_at end;
  return midas_daily_view(pid);
end $$;

-- Lecture du classement du jour (avec sa propre place si le secret est connu).
create or replace function public.midas_daily_top(p_secret text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select midas_daily_view((select id from midas_players where secret_hash = md5('midas:' || coalesce(p_secret, ''))))
$$;

revoke all on function public.midas_daily_view(bigint) from public, anon, authenticated;
grant execute on function public.midas_daily_submit(text, int), public.midas_daily_top(text), public.midas_today() to anon, authenticated;

-- Tableau du fondateur : participation au défi du jour.
create schema if not exists fondateur;
create or replace view fondateur.midas_defis as
select day as jour, count(*) as joueurs, max(best) as meilleur, sum(tries) as essais
from public.midas_daily group by day order by day desc;
