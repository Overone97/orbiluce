-- Bamboo Brigade : le duel amical en direct, chacun sur son téléphone (demande d'Alan, 2 janvier 2027).
-- Le serveur ne fait que relier les deux joueurs : l'invitation, l'heure du départ, puis les gestes de chacun, datés. Les deux téléphones jouent le même duel.
-- Sans points ni ticket. Seulement entre amis ou membres d'une même guilde. Ajoute seulement : aucune table existante n'est modifiée.
create table if not exists public.panda_live (
  id bigint generated always as identity primary key,
  a uuid not null references public.panda_players (user_id) on delete cascade,          -- celui qui invite
  b uuid not null references public.panda_players (user_id) on delete cascade,
  st text not null default 'ask' check (st in ('ask', 'on', 'non', 'fin')), mot text,   -- mot : pourquoi c'est non
  ver text not null, da jsonb not null, db jsonb,                                       -- les deux bandes
  graine int not null default floor(random() * 2000000000)::int, at timestamptz not null default now(), go timestamptz,
  na int not null default 0, nb int not null default 0,                                 -- jusqu'où chacun a tout envoyé
  aa jsonb not null default '[]', ab jsonb not null default '[]',                       -- leurs gestes
  la timestamptz not null default now(), lb timestamptz not null default now(), check (a <> b)
);
create index if not exists panda_live_a on public.panda_live (a, id desc);
create index if not exists panda_live_b on public.panda_live (b, id desc);
alter table public.panda_live enable row level security;
revoke all on public.panda_live from public, anon, authenticated;

-- Peuvent jouer ensemble : amis ou même guilde, deux vrais joueurs, sans blocage
create or replace function public.panda_live_lien(u uuid, o uuid) returns boolean language sql stable security definer set search_path = public as $$
  select u <> o and exists (select 1 from panda_players where user_id = o and not bot) and not panda_banned(u) and not panda_banned(o)
    and (exists (select 1 from panda_friends where a = u and b = o) or exists (select 1 from panda_members x join panda_members y using (guild_id) where x.user_id = u and y.user_id = o))
    and not exists (select 1 from panda_blocks k where (k.a = u and k.b = o) or (k.a = o and k.b = u)) $$;
create or replace function public.panda_live_bande(u uuid, p_deck jsonb, p_pow text, p_skins jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d jsonb; t jsonb; p panda_players; e panda_arena;
begin
  select data into d from panda_saves where user_id = u; t := panda_ar_deck(p_deck, p_pow, d); if t is null then return null; end if;
  select * into p from panda_players where user_id = u; select * into e from panda_arena where user_id = u;
  return jsonb_build_object('name', panda_pname(p), 'pid', p.pid, 'deck', t, 'pow', p_pow, 'skins', panda_ar_skins(p_skins, d), 'pts', case when e.user_id is null then 0 else panda_ar_pts(e) end);
end $$;
-- L'état du duel, vu par l'un des deux
create or replace function public.panda_live_vue(r panda_live, u uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'st', r.st, 'mot', r.mot, 'now', floor(extract(epoch from clock_timestamp()) * 1000), 'go', floor(extract(epoch from r.go) * 1000))
    || case when r.st = 'on' then jsonb_build_object('hote', r.a = u, 'graine', r.graine, 'moi', case when r.a = u then r.da else r.db end, 'foe', case when r.a = u then r.db else r.da end) else '{}' end $$;

-- Inviter. Si l'autre m'a déjà invité, c'est accepté d'office
create or replace function public.panda_live_ask(p_id text, p_deck jsonb, p_pow text, p_skins jsonb, p_ver text) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid := panda_who(p_id); d jsonb; r panda_live;
begin
  if u is null or o is null or not panda_live_lien(u, o) then return '{"no":"lien"}'; end if;
  if p_ver is null or p_ver !~ '^[0-9.]{1,12}$' then return '{"no":"version"}'; end if;
  perform pg_advisory_xact_lock(hashtext('panda_live' || least(u, o)::text || greatest(u, o)::text));
  d := panda_live_bande(u, p_deck, p_pow, p_skins); if d is null then return '{"no":"equipe"}'; end if;
  delete from panda_live where at < now() - interval '1 day';
  select * into r from panda_live where a = o and b = u and st = 'ask' and la > now() - interval '12 seconds' order by id desc limit 1 for update;
  if found and r.ver = p_ver then
    update panda_live set st = 'non', mot = 'autre' where a = u and st = 'ask';
    update panda_live set st = 'on', db = d, go = clock_timestamp() + interval '4 seconds', la = now(), lb = now() where id = r.id returning * into r;
    return panda_live_vue(r, u);
  end if;
  -- Pas plus de six invitations en dix minutes vers le même joueur : inviter n'est pas harceler
  if (select count(*) from panda_live where a = u and b = o and st <> 'on' and st <> 'fin' and at > now() - interval '10 minutes') >= 6 then return '{"no":"trop"}'; end if;
  update panda_live set st = 'non', mot = 'autre' where a = u and st = 'ask';
  insert into panda_live (a, b, ver, da) values (u, o, p_ver, d) returning * into r;
  return panda_live_vue(r, u);
end $$;
-- L'invité : quelqu'un m'attend-il ? L'invitation vit tant que celui qui invite reste devant son écran
create or replace function public.panda_live_look() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'name', r.da ->> 'name', 'pid', r.da ->> 'pid', 'skin', r.da -> 'skins' ->> 0, 'ver', r.ver)
  from panda_live r where r.b = auth.uid() and r.st = 'ask' and r.la > now() - interval '12 seconds' and panda_live_lien(r.a, r.b) order by r.id desc limit 1 $$;
-- Celui qui invite attend la réponse
create or replace function public.panda_live_wait(p_id bigint, p_stop boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r panda_live;
begin
  select * into r from panda_live where id = p_id and a = u for update; if not found then return null; end if;
  if r.st = 'ask' then update panda_live set la = now(), st = case when p_stop then 'non' else st end, mot = case when p_stop then 'annule' end where id = r.id returning * into r; end if;
  return panda_live_vue(r, u);
end $$;
-- Répondre. p_mot : rien pour accepter, sinon pourquoi c'est non
create or replace function public.panda_live_rep(p_id bigint, p_mot text, p_deck jsonb default null, p_pow text default null, p_skins jsonb default null, p_ver text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r panda_live; d jsonb;
begin
  select * into r from panda_live where id = p_id and b = u for update; if not found then return '{"no":"parti"}'; end if;
  if r.st = 'on' then return panda_live_vue(r, u); end if;
  if r.st <> 'ask' or r.la < now() - interval '12 seconds' or not panda_live_lien(r.a, u) then return '{"no":"parti"}'; end if;
  if p_mot is null and p_ver is distinct from r.ver then p_mot := 'version'; end if;
  if p_mot is not null then update panda_live set st = 'non', mot = case when p_mot in ('non', 'ferme', 'version', 'saison') then p_mot else 'non' end where id = r.id; return jsonb_build_object('no', p_mot); end if;
  d := panda_live_bande(u, p_deck, p_pow, p_skins); if d is null then return '{"no":"equipe"}'; end if;
  update panda_live set st = 'non', mot = 'autre' where a = u and st = 'ask';
  update panda_live set st = 'on', db = d, go = clock_timestamp() + interval '4 seconds', lb = now() where id = r.id returning * into r;
  return panda_live_vue(r, u);
end $$;
-- Pendant le duel : j'envoie mes nouveaux gestes (p_i : le rang du premier) et jusqu'où ils vont ; je reçois ceux de l'autre à partir de p_v
create or replace function public.panda_live_sync(p_id bigint, p_n int, p_i int, p_acts jsonb, p_v int, p_fin boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); r panda_live; h boolean; l jsonb; k int; x jsonb; abs real;
begin
  select * into r from panda_live where id = p_id and u in (a, b) for update; if not found or r.st not in ('on', 'fin') then return '{"st":"non"}'; end if;
  h := r.a = u; l := case when h then r.aa else r.ab end; k := jsonb_array_length(l);
  abs := extract(epoch from clock_timestamp() - greatest(case when h then r.lb else r.la end, r.go));
  if r.st = 'on' then
    if jsonb_typeof(p_acts) = 'array' and jsonb_array_length(p_acts) between 1 and 200 and length(p_acts::text) < 9000 and p_i between 0 and k and k < 1500 then
      for x in select value from jsonb_array_elements(p_acts) with ordinality e(value, o) where o > k - p_i order by o loop
        if jsonb_typeof(x) = 'array' and jsonb_array_length(x) between 2 and 4 and length(x::text) < 60 then l := l || jsonb_build_array(x); end if;
      end loop;
    end if;
    p_n := least(greatest(coalesce(p_n, 0), 0), 20000);
    if p_fin then r.st := 'fin'; end if;
    if h then update panda_live set aa = l, na = greatest(na, p_n), la = clock_timestamp(), st = r.st where id = r.id returning * into r;
    else update panda_live set ab = l, nb = greatest(nb, p_n), lb = clock_timestamp(), st = r.st where id = r.id returning * into r; end if;
  end if;
  l := case when h then r.ab else r.aa end;
  return jsonb_build_object('st', r.st, 'now', floor(extract(epoch from clock_timestamp()) * 1000), 'n', case when h then r.nb else r.na end, 'k', jsonb_array_length(case when h then r.aa else r.ab end), 'abs', round(abs::numeric, 1),
    'v', greatest(p_v, 0), 'acts', (select coalesce(jsonb_agg(value order by o), '[]') from jsonb_array_elements(l) with ordinality e(value, o) where o > greatest(p_v, 0)));
end $$;

revoke all on function public.panda_live_lien(uuid, uuid), public.panda_live_bande(uuid, jsonb, text, jsonb), public.panda_live_vue(panda_live, uuid), public.panda_live_ask(text, jsonb, text, jsonb, text), public.panda_live_look(), public.panda_live_wait(bigint, boolean),
  public.panda_live_rep(bigint, text, jsonb, text, jsonb, text), public.panda_live_sync(bigint, int, int, jsonb, int, boolean) from public, anon, authenticated;
grant execute on function public.panda_live_ask(text, jsonb, text, jsonb, text), public.panda_live_look(), public.panda_live_wait(bigint, boolean), public.panda_live_rep(bigint, text, jsonb, text, jsonb, text), public.panda_live_sync(bigint, int, int, jsonb, int, boolean) to authenticated;
