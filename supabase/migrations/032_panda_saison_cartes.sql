-- Saison classée : les cartes choisies visibles dans le classement, et le rival (le joueur classé juste devant). Rien n'est modifié dans les tables.
-- cl : un caractère par monde fini (0, 1, 2 ou x) ; cr : cartes reprises. Le jeu vérifie encore leur forme avant de les afficher
create or replace function public.panda_season_top(p_all boolean) returns jsonb language sql stable security definer set search_path = public as $$
  with s as (select k from panda_seasons where now() between start_at and end_at order by start_at desc limit 1),
    l as (select p.*, r.stage st, r.data rd, row_number() over (order by r.stage desc, r.stage_at) rk from s join panda_season_runs r using (k) join panda_players p on p.user_id = r.user_id
      where not r.faux and not p.bot and panda_linked(p.user_id) and not panda_banned(p.user_id)
        and (p.user_id = auth.uid() or case when p_all then p.pub else exists (select 1 from panda_friends f where f.a = auth.uid() and f.b = p.user_id) end)),
    me as (select rk from l where user_id = auth.uid())
  select coalesce(jsonb_agg(jsonb_build_object('rk', l.rk, 'name', panda_pname(p), 'me', l.user_id = auth.uid(), 'stage', l.st, 'cx', panda_int(coalesce(v.data, '{}'), 'cx', 1000000),
      'cl', left(l.rd ->> 'cl', 200), 'cr', case when jsonb_typeof(l.rd -> 'cr') = 'array' and length(l.rd ->> 'cr') < 600 then l.rd -> 'cr' end,
      'skin', case when v.data ->> 'tenue' in ('phenix', 'phenixb', 'phenixo') then v.data ->> 'tenue' else left(v.data -> 'wear' ->> 0, 20) end) order by l.rk), '[]')
    from l join panda_players p using (user_id) left join panda_saves v using (user_id)
    where exists (select 1 from panda_players where user_id = auth.uid()) and (l.rk <= 30 or abs(l.rk - (select rk from me)) <= 4);
$$;
-- Le rival : devant moi, à 15 étapes au plus, un ami d'abord, sinon un joueur du classement public. Jamais un fictif, un banni ni une partie douteuse.
-- p_h : le rival déjà choisi ; il est gardé tant qu'il reste devant. h ne permet pas de retrouver le compte
create or replace function public.panda_season_rival(p_k text, p_stage int, p_h text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('h', h, 'n', name, 'st', st, 'ami', ami, 'skin', skin) from (
    select md5(r.k || r.user_id::text) h, panda_pname(p) name, r.stage st, f.ami, r.stage_at,
      case when v.data ->> 'tenue' in ('phenix', 'phenixb', 'phenixo') then v.data ->> 'tenue' else left(v.data -> 'wear' ->> 0, 20) end skin
    from panda_season_runs r join panda_seasons s using (k) join panda_players p on p.user_id = r.user_id left join panda_saves v on v.user_id = r.user_id
      cross join lateral (select exists (select 1 from panda_friends f where f.a = auth.uid() and f.b = p.user_id) ami) f
    where r.k = p_k and now() between s.start_at and s.end_at and r.user_id <> auth.uid() and not r.faux and not p.bot and panda_linked(p.user_id) and not panda_banned(p.user_id)
      and (f.ami or p.pub) and r.stage > p_stage and r.stage <= p_stage + 15 and exists (select 1 from panda_players where user_id = auth.uid())) x
  order by h = coalesce(p_h, '') desc, ami desc, st, stage_at limit 1;
$$;
revoke all on function public.panda_season_top(boolean), public.panda_season_rival(text, int, text) from public, anon, authenticated;
grant execute on function public.panda_season_top(boolean), public.panda_season_rival(text, int, text) to authenticated;
