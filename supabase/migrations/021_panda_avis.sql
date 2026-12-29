-- Bamboo Brigade : « Donner mon avis ». Un joueur écrit à l'équipe depuis les Réglages, le concepteur lit dans son panneau.
-- Gardé 180 jours au plus, effacé avec les données en ligne du joueur. Aucun autre joueur n'y a accès.
create table if not exists public.panda_avis (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  t text not null check (length(t) between 3 and 500),
  stage int not null default 0, ver text check (length(ver) <= 16),
  at timestamptz not null default now(), lu timestamptz
);
create index if not exists panda_avis_user on public.panda_avis (user_id, at);
alter table public.panda_avis enable row level security;
revoke all on public.panda_avis from public, anon, authenticated;

create or replace function public.panda_avis_send(p_t text, p_stage int, p_ver text) returns text language plpgsql security definer set search_path = public as $$
declare t_ text := btrim(regexp_replace(coalesce(p_t, ''), '[[:cntrl:][:space:]]+', ' ', 'g')); u uuid := auth.uid();
begin
  if u is null then raise exception 'connexion' using errcode = '42501'; end if;
  if panda_banned(u) then return 'banni'; end if;
  if length(t_) < 3 then return 'vide'; end if;
  if length(t_) > 500 then return 'long'; end if;
  perform pg_advisory_xact_lock(hashtext('panda_avis' || u::text));
  delete from panda_avis where at < now() - interval '180 days';
  if (select count(*) from panda_avis where user_id = u and at > now() - interval '1 day') >= 5 then return 'trop'; end if;
  insert into panda_avis (user_id, t, stage, ver) values (u, t_, least(greatest(coalesce(p_stage, 0), 0), 100000), left(p_ver, 16));
  return 'ok';
end $$;
create or replace function public.panda_adm_avis(p_off int) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not panda_is_admin(auth.uid()) then raise exception 'interdit' using errcode = '42501'; end if;
  delete from panda_avis where at < now() - interval '180 days';
  return jsonb_build_object('n', (select count(*) from panda_avis), 'neuf', (select count(*) from panda_avis where lu is null),
    'l', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'u', user_id, 'name', name, 't', t, 'stage', stage, 'ver', ver, 'at', extract(epoch from at)::bigint, 'lu', lu is not null) order by id desc), '[]')
      from (select a.*, p.name from panda_avis a left join panda_players p on p.user_id = a.user_id order by a.id desc limit 20 offset greatest(coalesce(p_off, 0), 0)) x));
end $$;
-- p_act : lu (tous ceux affichés), efface
create or replace function public.panda_adm_avis_do(p_ids bigint[], p_act text) returns text language plpgsql security definer set search_path = public as $$
begin
  if not panda_is_admin(auth.uid()) then raise exception 'interdit' using errcode = '42501'; end if;
  if p_act = 'lu' then update panda_avis set lu = now() where id = any (p_ids) and lu is null;
  elsif p_act = 'efface' then delete from panda_avis where id = any (p_ids);
  else return 'action'; end if;
  return 'ok';
end $$;

-- La boîte de réception dit aussi au concepteur combien d'avis il n'a pas lus
create or replace function public.panda_inbox() returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else jsonb_build_object('adm', panda_is_admin(auth.uid()),
    'avis', case when panda_is_admin(auth.uid()) then (select count(*) from panda_avis where lu is null) end,
    'premium', (select premium from panda_marks where user_id = auth.uid()),
    'ban', (select jsonb_build_object('why', ban_why, 'until', ban_until) from panda_marks where user_id = auth.uid() and panda_banned(user_id)),
    'l', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'k', k, 'v', v, 't', t) order by id), '[]') from (select * from panda_orders where user_id = auth.uid() and done is null order by id limit 30) x)) end;
$$;
-- Effacer ses données en ligne efface aussi ses avis
create or replace function public.panda_forget() returns void language sql security definer set search_path = public as $$
  delete from panda_saves where user_id = auth.uid();
  delete from panda_players where user_id = auth.uid();
  delete from panda_moves where user_id = auth.uid();
  delete from panda_avis where user_id = auth.uid();
$$;
-- Un invité qui passe sur un compte existant emporte ses avis, pour pouvoir toujours les effacer
create or replace function public.panda_move_in(p_token text) returns boolean language plpgsql security definer set search_path = public as $$
declare g uuid; r boolean;
begin
  select user_id into g from panda_moves where token_hash = md5('panda:' || p_token) and expires_at > now();
  r := panda_move_in_0(p_token);
  if r and g is not null then
    update panda_orders set user_id = auth.uid() where user_id = g and done is null;
    update panda_avis set user_id = auth.uid() where user_id = g;
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;
revoke all on function public.panda_avis_send(text, int, text), public.panda_adm_avis(int), public.panda_adm_avis_do(bigint[], text) from public, anon;
grant execute on function public.panda_avis_send(text, int, text), public.panda_adm_avis(int), public.panda_adm_avis_do(bigint[], text) to authenticated;
