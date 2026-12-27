-- Panda Boum : panda leader partagé avec les amis (skin et arme), et 30 amis au maximum.
alter table public.panda_players add column if not exists lead jsonb;

-- Le panda partagé est lu dans la sauvegarde ; tout ce qui ne ressemble pas à un skin et une arme du jeu est ignoré
create or replace function public.panda_lead(d jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare i int := panda_int(d, 'lead', 3); w text; s text;
begin
  w := d -> 'eq' ->> i; s := d -> 'wear' ->> i;
  if w is null then i := 0; w := d -> 'eq' ->> 0; s := d -> 'wear' ->> 0; end if;
  if w is null or s is null or w !~ '^(sarbacane|riz|baguettes|patate|jaderay|fusee|dragon|yin|yang)_([0-9]|1[01])$' or s !~ '^[a-z]{2,12}$' then return null; end if;
  return jsonb_build_object('skin', s, 'w', w);
end $$;
revoke all on function public.panda_lead(jsonb) from public, anon, authenticated;

create or replace function public.panda_score(p_uid uuid, d jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare p panda_players; w int; cap int; same boolean;
begin
  select * into p from panda_players where user_id = p_uid for update;
  if not found then return; end if;
  cap := greatest(p.best, 60) + case when p.scored_at is null then 0 else least(floor(extract(epoch from now() - p.scored_at) / 5), 100000)::int end;
  same := d ->> 'week' = to_char(panda_week(), 'FMYYYY-FMMM-FMDD');
  w := case when same then least(panda_int(d, 'huntW', 100000), greatest(panda_int(d, 'hunt', 100000) - 1, 0), cap) else 0 end;
  update panda_players set
    stage = panda_int(d, 'max', 100000), rebirths = panda_int(d, 'rebirths', 100000), lead = panda_lead(d),
    wave = case when week = panda_week() then greatest(wave, w) else w end,
    week = panda_week(), best = greatest(best, w), scored_at = now()
  where user_id = p_uid;
end $$;

create or replace function public.panda_board() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'stage', stage, 'rebirths', rebirths, 'wave', w, 'best', best, 'lead', lead, 'me', user_id = auth.uid())
    order by w desc, stage desc, created_at), '[]'::jsonb)
  from (select p.*, case when p.week = panda_week() then p.wave else 0 end as w from panda_players p
    where p.user_id = auth.uid() or p.user_id in (select b from panda_friends where a = auth.uid())) x
  where exists (select 1 from panda_players where user_id = auth.uid());
$$;

create or replace function public.panda_add(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o panda_players;
begin
  if not exists (select 1 from panda_players where user_id = u) then return 'fiche'; end if;
  select * into o from panda_players where code = upper(btrim(p_code));
  if not found then return 'inconnu'; end if;
  if o.user_id = u then return 'soi'; end if;
  if exists (select 1 from panda_friends where a = u and b = o.user_id) then return 'deja'; end if;
  if (select count(*) from panda_friends where a = u) >= 30 or (select count(*) from panda_friends where a = o.user_id) >= 30 then return 'plein'; end if;
  insert into panda_friends (a, b) values (u, o.user_id), (o.user_id, u) on conflict do nothing;
  return 'ok';
end $$;
