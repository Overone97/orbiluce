-- Avant la 0.65, la vitesse de récolte de la partie normale pouvait passer dans la saison, puis payer du bambou au retour. La saison ne s'ouvre qu'aux jeux corrigés
create or replace function public.panda_season(p_v int) returns jsonb language sql stable security definer set search_path = public as $$ select case when p_v >= 65 then panda_season_0() else '{}'::jsonb end $$;
-- Les parties à une étape impossible dans le temps écoulé repartent à zéro ; une copie reste ici, lisible par personne d'autre
create table if not exists public.panda_season_ecart (at timestamptz not null default now(), run jsonb not null);
alter table public.panda_season_ecart enable row level security;
revoke all on public.panda_season_ecart from public, anon, authenticated;
do $$ declare n int; begin
  insert into panda_season_ecart (run) select to_jsonb(r) from panda_season_runs r where faux;
  delete from panda_season_runs where faux; get diagnostics n = row_count; raise notice 'parties gonflées remises à zéro : %', n;
end $$;
-- Une partie remise à zéro ne revient pas par le téléphone qui l'a encore : envoi avec un numéro de version, mais plus de partie ici
alter function public.panda_season_push(text, jsonb, int) rename to panda_season_push_0;
revoke all on function public.panda_season_push_0(text, jsonb, int) from public, anon, authenticated;
create function public.panda_season_push(p_k text, p_data jsonb, p_rev int) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and p_rev > 0 and exists (select 1 from panda_seasons where k = p_k and now() between start_at and end_at + interval '1 hour')
    and not exists (select 1 from panda_season_runs where k = p_k and user_id = auth.uid()) then return jsonb_build_object('no', 'repart'); end if;
  return panda_season_push_0(p_k, p_data, p_rev);
end $$;
revoke all on function public.panda_season_push(text, jsonb, int) from public, anon, authenticated;
grant execute on function public.panda_season_push(text, jsonb, int) to authenticated;
