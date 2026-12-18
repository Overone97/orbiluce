-- Rangs de duel : Bronze, Argent, Or, Platine, Diamant, Maître, Étoile stellaire.
-- Points calculés uniquement par le serveur à la fin d'un duel relevé.
alter table public.profiles add column if not exists duel_pts int not null default 0;
alter table public.profiles add column if not exists duel_w int not null default 0;
alter table public.profiles add column if not exists duel_l int not null default 0;
create index if not exists profiles_duel_pts on public.profiles (duel_pts desc) where duel_pts > 0;

-- La garde protège aussi les points de duel
create or replace function public.guard_guild_cols() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('orbiluce.rpc', true), '') <> '1' then
    if tg_op = 'INSERT' then
      new.guild_id := null; new.guild_role := 0; new.week_lit := 0; new.week_key := 0; new.joined_at := null;
      new.duel_pts := 0; new.duel_w := 0; new.duel_l := 0;
    else
      new.guild_id := old.guild_id; new.guild_role := old.guild_role; new.week_lit := old.week_lit;
      new.week_key := old.week_key; new.joined_at := old.joined_at;
      new.duel_pts := old.duel_pts; new.duel_w := old.duel_w; new.duel_l := old.duel_l;
    end if;
  end if;
  return new;
end $$;

-- Palier (0 à 6) d'un nombre de points ; un palier atteint est protégé (on ne redescend pas en dessous)
create or replace function public.duel_tier(p int) returns int
language sql immutable as $$
  select case when p >= 1400 then 6 when p >= 1000 then 5 when p >= 700 then 4 when p >= 450 then 3
              when p >= 250 then 2 when p >= 100 then 1 else 0 end
$$;
create or replace function public.duel_floor(t int) returns int
language sql immutable as $$ select (array[0, 100, 250, 450, 700, 1000, 1400])[t + 1] $$;

-- Gain : +30 (+10 si l'adversaire est d'un palier supérieur) ; perte : -15 (-8 contre un palier supérieur)
create or replace function public.duel_apply(u uuid, won boolean, opp_pts int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare before int; after int; t int; ot int; delta int;
begin
  perform set_config('orbiluce.rpc', '1', true);
  select duel_pts into before from profiles where id = u;
  if before is null then return null; end if;
  t := duel_tier(before); ot := duel_tier(coalesce(opp_pts, 0));
  delta := case when won then 30 + (case when ot > t then 10 else 0 end) else -(case when ot > t then 8 else 15 end) end;
  after := greatest(before + delta, duel_floor(t));
  update profiles set duel_pts = after,
    duel_w = duel_w + (case when won then 1 else 0 end), duel_l = duel_l + (case when won then 0 else 1 end)
    where id = u;
  return jsonb_build_object('before', before, 'after', after, 'delta', after - before, 'tier_before', t, 'tier_after', duel_tier(after));
end $$;

-- Fin d'un duel relevé : met à jour les deux joueurs (égalité = victoire du challenger)
create or replace function public.finish_duel_ranked(duel uuid, score int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d public.duels; cp int; op int; me jsonb;
begin
  update public.duels set o_score = least(greatest(score, 0), 200000), status = 'done'
   where id = duel and opponent = auth.uid() and status = 'taken' returning * into d;
  if d.id is null then return null; end if;
  select duel_pts into cp from profiles where id = d.challenger;
  select duel_pts into op from profiles where id = auth.uid();
  me := duel_apply(auth.uid(), d.o_score > d.c_score, cp);
  perform duel_apply(d.challenger, d.c_score >= d.o_score, op);
  return me;
end $$;

-- Adversaire de niveau proche : le duel ouvert dont l'auteur a le moins d'écart de points
create or replace function public.take_duel() returns public.duels
language plpgsql security definer set search_path = public as $$
declare d public.duels; mine int;
begin
  select coalesce(duel_pts, 0) into mine from public.profiles where id = auth.uid();
  select x.* into d from public.duels x left join public.profiles p on p.id = x.challenger
   where x.challenger <> auth.uid()
     and (x.status = 'open' or (x.status = 'taken' and x.taken_at < now() - interval '10 minutes'))
   order by abs(coalesce(p.duel_pts, 0) - coalesce(mine, 0)) / 150, x.created_at
   limit 1 for update of x skip locked;
  if d.id is null then return null; end if;
  update public.duels set status = 'taken', opponent = auth.uid(), taken_at = now(),
    opponent_name = (select name from public.profiles where id = auth.uid())
   where id = d.id returning * into d;
  return d;
end $$;

revoke all on function public.duel_apply(uuid, boolean, int) from public, anon, authenticated;
revoke all on function public.finish_duel_ranked(uuid, int), public.take_duel() from anon;
