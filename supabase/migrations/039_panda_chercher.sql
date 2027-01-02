-- Bamboo Brigade : trouver un joueur par son pseudo pour lui envoyer une demande d'ami. Lecture seule, aucune table modifiée.
-- Le pseudo entier trouve tout vrai joueur ; un début de pseudo (3 lettres au moins) seulement ceux qui participent au classement général.
-- Le code ami n'est jamais renvoyé : il reste secret.
create or replace function public.panda_cle(p text) returns text language sql immutable set search_path = public as
$$ select translate(regexp_replace(lower(coalesce(p, '')), '\s+', '', 'g'), 'àâäáãéèêëîïíìôöóòõûüùúçñÿ', 'aaaaaeeeeiiiiooooouuuucny') $$;
create or replace function public.panda_find(p_q text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('pid', p.pid, 'name', panda_pname(p), 'stage', p.stage, 'lead', p.lead, 'me', p.user_id = auth.uid(),
      'friend', exists (select 1 from panda_friends where a = auth.uid() and b = p.user_id),
      'asked', exists (select 1 from panda_asks where a = auth.uid() and b = p.user_id),
      'asks', exists (select 1 from panda_asks where a = p.user_id and b = auth.uid())) order by x.exact desc, p.scored_at desc nulls last, p.pid), '[]')
  from (select q.user_id, panda_cle(q.name) = c.c exact from panda_players q, (select panda_cle(left(p_q, 40)) c) c
      where not q.bot and length(c.c) > 1 and (panda_cle(q.name) = c.c or q.pub and length(c.c) > 2 and starts_with(panda_cle(q.name), c.c))
        and exists (select 1 from panda_players where user_id = auth.uid())
        and not exists (select 1 from panda_blocks where a = q.user_id and b = auth.uid())
      order by exact desc, q.scored_at desc nulls last, q.pid limit 12) x join panda_players p on p.user_id = x.user_id;
$$;
revoke all on function public.panda_cle(text), public.panda_find(text) from public, anon, authenticated;
grant execute on function public.panda_find(text) to authenticated;
