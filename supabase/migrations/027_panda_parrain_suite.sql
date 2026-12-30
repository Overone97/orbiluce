-- Bamboo Brigade : la migration 025 avait réécrit ces deux fonctions sans les liens de parrainage de la 024.
-- Effacer son compte efface de nouveau ses liens, et un invité qui passe sur un compte existant garde son maître et ses disciples.
create or replace function public.panda_forget() returns void language sql security definer set search_path = public as $$
  delete from panda_saves where user_id = auth.uid();
  delete from panda_players where user_id = auth.uid();
  delete from panda_moves where user_id = auth.uid();
  delete from panda_avis where user_id = auth.uid();
  delete from panda_titan where user_id = auth.uid();
  delete from panda_titan_hits where user_id = auth.uid();
  delete from panda_gt_m where user_id = auth.uid();
  delete from panda_gt_hits where user_id = auth.uid();
  delete from panda_gt_day where user_id = auth.uid();
  delete from panda_sponsors where pupil = auth.uid() or master = auth.uid();
$$;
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
    update panda_gt_m k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_gt_m x where x.gt_id = k.gt_id and x.user_id = auth.uid());
    update panda_gt_hits set user_id = auth.uid() where user_id = g;
    update panda_gt_day k set user_id = auth.uid() where user_id = g and not exists (select 1 from panda_gt_day x where x.user_id = auth.uid());
    if not v then update panda_sponsors set pupil = auth.uid() where pupil = g and master <> auth.uid(); end if;
    update panda_sponsors set master = auth.uid() where master = g and pupil <> auth.uid();
    delete from panda_sponsors where pupil = g or master = g;
    insert into panda_marks (user_id, premium) select auth.uid(), true from panda_marks where user_id = g and premium
      on conflict (user_id) do update set premium = true;
  end if;
  return r;
end $$;
