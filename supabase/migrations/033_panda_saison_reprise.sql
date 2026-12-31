-- Réouverture de la saison, seulement pour les jeux corrigés (0.64 et suivants). Un jeu resté en 0.63 pouvait mélanger les deux parties : pour lui, la saison reste fermée jusqu'à sa mise à jour
alter function public.panda_season() rename to panda_season_0;
revoke all on function public.panda_season_0() from public, anon, authenticated;
create function public.panda_season() returns jsonb language sql stable security definer set search_path = public as $$ select '{}'::jsonb $$;
create or replace function public.panda_season(p_v int) returns jsonb language sql stable security definer set search_path = public as $$ select case when p_v >= 64 then panda_season_0() else '{}'::jsonb end $$;
revoke all on function public.panda_season(), public.panda_season(int) from public, anon, authenticated;
grant execute on function public.panda_season(), public.panda_season(int) to authenticated;
update public.panda_seasons set start_at = '2026-12-31 14:25+01' where k = '2027-01';
