-- Bamboo Brigade : classement d'aventure, par étape atteinte. Mêmes règles que panda_ladder (018) :
-- les 30 premiers et mes voisins, et un vrai joueur n'y figure que s'il l'a choisi.
create or replace function public.panda_steps() returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r jsonb;
begin
  if not exists (select 1 from panda_players where user_id = u) then return null; end if;
  perform panda_tick();
  with a as (select p.*, case when p.week = panda_week() then p.wave else 0 end w from panda_players p where p.pub or p.user_id = u),
    l as (select a.*, row_number() over (order by stage desc, rebirths desc, created_at) rk, count(*) over () tot from a),
    me as (select rk from l where user_id = u)
  select jsonb_build_object('total', max(tot), 'pub', (select pub from panda_players where user_id = u), 'l', jsonb_agg(jsonb_build_object('rk', l.rk, 'pid', l.pid, 'name', panda_pname(p), 'bot', l.bot, 'stage', l.stage, 'wave', w, 'lead', l.lead, 'me', l.user_id = u) order by l.rk))
    into r from l join panda_players p using (user_id), me where l.rk <= 30 or abs(l.rk - me.rk) <= 4;
  return r;
end $$;
revoke all on function public.panda_steps() from public, anon;
grant execute on function public.panda_steps() to authenticated;
