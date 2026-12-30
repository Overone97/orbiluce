-- Bamboo Brigade : parrainage « Maître et Disciple ». Un joueur invite un ami par son lien ; ses cadeaux suivent les progrès de l'ami.
-- Rien n'est donné pour une installation, une inscription ou une note : seulement pour des étapes de jeu (règles d'Apple et de Google).
-- Contre les faux comptes : compte Google ou Discord des deux côtés, temps minimal entre l'accord et chaque étape, 10 disciples
-- récompensés au plus par maître. Le compteur reste chez le maître : effacer puis recréer un disciple ne redonne rien.
-- Les cadeaux partent par panda_orders : le jeu applique chaque envoi une seule fois. Cette migration n'efface aucune donnée.
create table if not exists public.panda_sponsors (
  pupil uuid primary key references auth.users (id) on delete cascade,
  master uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  days int not null default 0, last_day date,          -- jours différents où le disciple a joué
  paid int not null default 0,                         -- étapes déjà payées au maître, un bit par étape
  week date not null default '2000-01-03',             -- quête à deux de la semaine : boss battus par chacun
  mb int not null default 0, pb int not null default 0,
  mw boolean not null default false, pw boolean not null default false,
  check (pupil <> master)
);
create index if not exists panda_sponsors_master on public.panda_sponsors (master);
create table if not exists public.panda_masters (
  user_id uuid primary key references auth.users (id) on delete cascade,
  n int not null default 0,                            -- disciples déjà récompensés, 10 au plus
  act int not null default 0                           -- disciples arrivés au monde 6 : 3 donnent le skin
);
alter table public.panda_sponsors enable row level security;
alter table public.panda_masters enable row level security;
revoke all on public.panda_sponsors, public.panda_masters from public, anon, authenticated;

create or replace function public.panda_linked(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from auth.identities where user_id = u and provider in ('google', 'discord')) $$;

-- Accepter l'invitation. Seul un nouveau joueur peut devenir disciple : fiche de moins de 3 jours, monde 3 au plus, jamais rené
create or replace function public.panda_sponsor(p_code text) returns text language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); p panda_players; o panda_players; r text;
begin
  select * into p from panda_players where user_id = u for update;
  if not found then return 'fiche'; end if;
  select * into o from panda_players where code = upper(btrim(p_code)) and not bot;
  if not found or panda_banned(o.user_id) or panda_banned(u) or exists (select 1 from panda_blocks where a = o.user_id and b = u) then return 'inconnu'; end if;
  if o.user_id = u then return 'soi'; end if;
  if exists (select 1 from panda_sponsors where pupil = u) then return 'deja'; end if;
  if p.created_at < now() - interval '3 days' or p.stage >= 15 or p.rebirths > 0 or exists (select 1 from panda_sponsors where master = u) then
    perform panda_add(p_code); return 'ancien';        -- joueur déjà avancé : il devient seulement son ami
  end if;
  -- 40 liens au plus, pour que l'écran du maître reste lisible ; 10 seulement sont récompensés
  if (select count(*) from panda_sponsors where master = o.user_id) >= 40 then perform panda_add(p_code); return 'plein'; end if;
  insert into panda_sponsors (pupil, master) values (u, o.user_id) on conflict do nothing;
  if not found then return 'deja'; end if;
  perform panda_add(p_code);
  insert into panda_orders (user_id, k, v, t) values (u, 'jade', 200, 'parrain');
  return 'ok';
end $$;

-- Étapes : 0 monde 3, 1 monde 6, 2 première renaissance, 3 sept jours joués. Le temps minimal arrête les sauvegardes truquées
create or replace function public.panda_sponsor_ready(s panda_sponsors) returns int language sql stable security definer set search_path = public as $$
  select case when panda_linked(s.pupil) and not panda_banned(s.pupil) then
      (case when p.stage >= 10 and s.at < now() - interval '10 minutes' then 1 else 0 end)
    + (case when p.stage >= 25 and s.at < now() - interval '40 minutes' then 2 else 0 end)
    + (case when p.rebirths >= 1 and s.at < now() - interval '30 minutes' then 4 else 0 end)
    + (case when s.days >= 7 then 8 else 0 end) else 0 end
  from panda_players p where p.user_id = s.pupil;
$$;

-- p_step 0 à 3 : le maître prend une étape de son disciple. 4 : la quête à deux (p_code = l'autre joueur). Rend le jade envoyé
create or replace function public.panda_sponsor_take(p_code text, p_step int) returns int language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); o uuid; s panda_sponsors; g panda_masters; j int;
begin
  if u is null or panda_banned(u) or not panda_linked(u) then return 0; end if;
  select user_id into o from panda_players where code = upper(btrim(p_code));
  if o is null or p_step not between 0 and 4 then return 0; end if;
  select * into s from panda_sponsors where (pupil = o and master = u) or (pupil = u and master = o and p_step = 4) for update;
  if not found then return 0; end if;
  if p_step = 4 then
    if s.week <> panda_week() or s.mb < 5 or s.pb < 5 or s.mb + s.pb < 20 or not panda_linked(o) then return 0; end if;
    if (s.master = u and s.mw) or (s.pupil = u and s.pw) then return 0; end if;
    if s.master = u and s.paid = 0 then return 0; end if;   -- compte seulement avec un disciple récompensé, donc 10 au plus
    if s.master = u then update panda_sponsors set mw = true where pupil = s.pupil; else update panda_sponsors set pw = true where pupil = s.pupil; end if;
    j := 60;
  else
    if s.paid & (1 << p_step) <> 0 or coalesce(panda_sponsor_ready(s), 0) & (1 << p_step) = 0 then return 0; end if;
    insert into panda_masters (user_id) values (u) on conflict do nothing;
    select * into g from panda_masters where user_id = u for update;
    if s.paid = 0 and g.n >= 10 then return -1; end if;
    update panda_masters set n = n + case when s.paid = 0 then 1 else 0 end, act = act + case when p_step = 1 then 1 else 0 end where user_id = u;
    update panda_sponsors set paid = paid | (1 << p_step) where pupil = s.pupil;
    j := (array[50, 100, 150, 200])[p_step + 1];
  end if;
  insert into panda_orders (user_id, k, v, t) values (u, 'jade', j, 'parrain');
  return j;
end $$;

create or replace function public.panda_sponsor_json() returns jsonb language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from panda_players where user_id = auth.uid()) then null else jsonb_build_object(
    'lien', panda_linked(auth.uid()),
    'n', coalesce((select n from panda_masters where user_id = auth.uid()), 0),
    'act', coalesce((select act from panda_masters where user_id = auth.uid()), 0),
    'm', (select jsonb_build_object('code', p.code, 'name', panda_pname(p), 'at', extract(epoch from s.at)::bigint,
        'moi', case when s.week = panda_week() then s.pb else 0 end, 'lui', case when s.week = panda_week() then s.mb else 0 end,
        'pris', s.week = panda_week() and s.pw, 'lien', panda_linked(s.master))
      from panda_sponsors s join panda_players p on p.user_id = s.master where s.pupil = auth.uid()),
    'l', (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', panda_pname(p), 'stage', p.stage, 'days', s.days, 'lien', panda_linked(s.pupil),
        'paid', s.paid, 'ready', coalesce(panda_sponsor_ready(s), 0) & ~s.paid,
        'moi', case when s.week = panda_week() then s.mb else 0 end, 'lui', case when s.week = panda_week() then s.pb else 0 end,
        'pris', s.week = panda_week() and s.mw) order by s.at), '[]')
      from panda_sponsors s join panda_players p on p.user_id = s.pupil where s.master = auth.uid())) end;
$$;

-- À chaque envoi de sauvegarde : un jour joué de plus, et les boss battus depuis le dernier envoi (40 au plus par envoi)
create or replace function public.panda_sponsor_tick() returns trigger language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Europe/Brussels')::date; w date := panda_week(); b int := 0;
begin
  if not exists (select 1 from panda_sponsors where pupil = new.user_id or master = new.user_id) then return null; end if;
  if tg_op = 'UPDATE' then b := least(greatest(panda_int(new.data, 'bk', 1000000000) - panda_int(old.data, 'bk', 1000000000), 0), 40); end if;
  update panda_sponsors set days = days + 1, last_day = d where pupil = new.user_id and last_day is distinct from d;
  if b > 0 then
    update panda_sponsors set
      mb = case when week = w then mb else 0 end + case when master = new.user_id then b else 0 end,
      pb = case when week = w then pb else 0 end + case when pupil = new.user_id then b else 0 end,
      mw = week = w and mw, pw = week = w and pw, week = w
    where pupil = new.user_id or master = new.user_id;
  end if;
  return null;
end $$;
drop trigger if exists panda_sponsor_tick on public.panda_saves;
create trigger panda_sponsor_tick after insert or update on public.panda_saves for each row execute function public.panda_sponsor_tick();

-- Le skin « Maître » est reconnu dans les équipes de guilde, au palier Aventuriers
do $$ declare s text := pg_get_functiondef('public.panda_team(jsonb, int[])'::regprocedure); begin
  if s not like '%"maitre"%' then execute replace(s, '"kungfu":1', '"kungfu":1,"maitre":1'); end if;
end $$;

create or replace function public.panda_forget() returns void language sql security definer set search_path = public as $$
  delete from panda_saves where user_id = auth.uid();
  delete from panda_players where user_id = auth.uid();
  delete from panda_moves where user_id = auth.uid();
  delete from panda_avis where user_id = auth.uid();
  delete from panda_titan where user_id = auth.uid();
  delete from panda_titan_hits where user_id = auth.uid();
  delete from panda_sponsors where pupil = auth.uid() or master = auth.uid();
$$;
-- Un invité qui passe sur un compte existant garde son maître, si ce compte est nouveau lui aussi
create or replace function public.panda_move_in(p_token text) returns boolean language plpgsql security definer set search_path = public as $$
declare g uuid; r boolean; v boolean;
begin
  select user_id into g from panda_moves where token_hash = md5('panda:' || p_token) and expires_at > now();
  v := exists (select 1 from panda_players where user_id = auth.uid());
  r := panda_move_in_0(p_token);
  if r and g is not null then
    update panda_orders set user_id = auth.uid() where user_id = g and done is null;
    update panda_avis set user_id = auth.uid() where user_id = g;
    update panda_titan k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_titan x where x.war_id = k.war_id and x.user_id = auth.uid());
    update panda_titan_hits set user_id = auth.uid() where user_id = g;
    if not v then update panda_sponsors set pupil = auth.uid() where pupil = g and master <> auth.uid(); end if;
    update panda_sponsors set master = auth.uid() where master = g and pupil <> auth.uid();
    delete from panda_sponsors where pupil = g or master = g;
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;

revoke all on function public.panda_linked(uuid), public.panda_sponsor(text), public.panda_sponsor_ready(panda_sponsors), public.panda_sponsor_take(text, int),
  public.panda_sponsor_json(), public.panda_sponsor_tick() from public, anon, authenticated;
grant execute on function public.panda_sponsor(text), public.panda_sponsor_take(text, int), public.panda_sponsor_json() to authenticated;
