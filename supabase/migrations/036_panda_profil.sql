-- Profil d'un joueur : la version de 018, avec son niveau de compte, sa tenue et sa partie de la saison ouverte. Lecture seule, aucune table modifiée.
-- sai : absent si aucune saison n'est ouverte ou si ce joueur ne se montre pas (ni ami, ni classement public, ni moi) ; stage null = pas commencée
create or replace function public.panda_profile(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pid', p.pid, 'name', panda_pname(p), 'bot', p.bot, 'me', p.user_id = auth.uid(), 'stage', p.stage, 'rebirths', p.rebirths, 'best', p.best,
      'wave', case when p.week = panda_week() then p.wave else 0 end, 'lead', p.lead, 'team', t, 'force', panda_force(coalesce(t, '[]')),
      'on', case when f then coalesce(p.scored_at > now() - interval '3 minutes', false) or p.bot and b.until > now() end, 'code', case when f then p.code end,
      'friend', f, 'asked', exists (select 1 from panda_asks where a = auth.uid() and b = p.user_id), 'asks', exists (select 1 from panda_asks where a = p.user_id and b = auth.uid()),
      'guild', (select jsonb_build_object('name', panda_gshow(g), 'flag', g.flag, 'chief', m.chief) from panda_members m join panda_guilds g on g.id = m.guild_id where m.user_id = p.user_id),
      'cx', case when not p.bot then panda_int(coalesce(v.data, '{}'), 'cx', 1000000) end,
      'ten', case when v.data ->> 'tenue' in ('phenix', 'phenixb', 'phenixo') then v.data ->> 'tenue' end,
      'sai', case when not p.bot and (f or p.pub or p.user_id = auth.uid()) then (
        select jsonb_build_object('k', s.k, 'stage', r.stage, 'cl', left(r.data ->> 'cl', 200),
            'cr', case when jsonb_typeof(r.data -> 'cr') = 'array' and length(r.data ->> 'cr') < 600 then r.data -> 'cr' end)
          from panda_seasons s left join panda_season_runs r on r.k = s.k and r.user_id = p.user_id and not r.faux
          where now() between s.start_at and s.end_at order by s.start_at desc limit 1) end)
  from panda_players p left join panda_bots b on b.user_id = p.user_id left join panda_saves v on v.user_id = p.user_id,
    lateral (select panda_team_of(p) t, exists (select 1 from panda_friends where a = auth.uid() and b = p.user_id) f) x
  where p.user_id = panda_who(p_id) and exists (select 1 from panda_players where user_id = auth.uid()) and not exists (select 1 from panda_blocks where a = p.user_id and b = auth.uid());
$$;
revoke all on function public.panda_profile(text) from public, anon, authenticated;
grant execute on function public.panda_profile(text) to authenticated;
