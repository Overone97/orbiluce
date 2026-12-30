-- Bamboo Brigade : la cité de guilde. Purement visuelle : chaque membre s'y promène avec son panda leader.
-- Rien n'est modifié ni effacé : une fonction de lecture en plus, et l'identifiant de chaque guilde dans le classement.
create or replace function public.panda_guild_top() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'pos', r.pos, 'name', panda_gshow(g), 'flag', g.flag, 'bot', r.bot, 'n', r.n, 'best', r.best, 'lv', r.lv, 'level', 1 + g.tkills,
    'me', g.id = (select guild_id from panda_members where user_id = auth.uid())) order by r.pos), '[]')
  from panda_gt_rank() r join panda_guilds g using (id) where r.pos <= 50 or g.id = (select guild_id from panda_members where user_id = auth.uid())
$$;
-- La cité d'une guilde, la mienne sans numéro. Chez les autres, un vrai joueur n'est nommé que s'il participe au classement général ou s'il est mon ami
create or replace function public.panda_city(p_id bigint default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid(); mine bigint; g panda_guilds; r record;
begin
  if not exists (select 1 from panda_players where user_id = u) then return null; end if;
  select guild_id into mine from panda_members where user_id = u;
  select * into g from panda_guilds where id = coalesce(p_id, mine); if not found then return null; end if;
  select * into r from panda_gt_rank() where id = g.id; if not found then return null; end if;
  return jsonb_build_object('id', g.id, 'name', panda_gshow(g), 'flag', g.flag, 'level', 1 + g.tkills, 'best', g.tbest, 'pos', r.pos, 'total', (select count(*) from panda_gt_rank()), 'bot', r.bot, 'mine', g.id = mine is true,
    'force', (select coalesce(sum(force), 0) from panda_members where guild_id = g.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', case when x.vu then panda_pname(p) end, 'pid', case when x.vu then p.pid end, 'bot', p.bot, 'chief', m.chief, 'me', p.user_id = u,
        'on', case when g.id = mine then coalesce(p.scored_at > now() - interval '3 minutes', false) end, 'lead', p.lead) order by m.chief desc, m.force desc, p.pid), '[]')
      from panda_members m join panda_players p using (user_id),
        lateral (select (g.id is not distinct from mine or p.bot or p.pub or exists (select 1 from panda_friends where a = u and b = p.user_id))
          and not exists (select 1 from panda_blocks where a = p.user_id and b = u) vu) x where m.guild_id = g.id));
end $$;
revoke all on function public.panda_city(bigint) from public, anon;
grant execute on function public.panda_city(bigint) to authenticated;
