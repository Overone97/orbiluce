-- Midas Brawl : verrou de ligne pendant le calcul d'un résultat (deux appels
-- simultanés ne comptent plus deux fois) et plafond de 60 parties classées par jour.
alter table public.midas_players add column if not exists day_key date;
alter table public.midas_players add column if not exists day_count int not null default 0;

-- Fin d'une partie classée : place 1 à 4 -> points calculés ici.
create or replace function public.midas_result(p_secret text, p_place int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r midas_players; base int; delta int; nxt int; fl int; old int;
begin
  select * into r from midas_players where secret_hash = md5('midas:' || coalesce(p_secret, '')) for update;
  if not found then raise exception 'inconnu'; end if;
  if p_place is null or p_place < 1 or p_place > 4 then raise exception 'place'; end if;
  old := r.pts;
  if r.last_result is not null and r.last_result > now() - interval '40 seconds' then
    return midas_view(r) || jsonb_build_object('ignored', true);
  end if;
  -- Plafond quotidien : au plus 60 parties classées comptées par jour et par joueur.
  if r.day_key is distinct from current_date then r.day_key := current_date; r.day_count := 0; end if;
  if r.day_count >= 60 then return midas_view(r) || jsonb_build_object('ignored', true, 'cap', true); end if;
  base := (array[32, 14, -8, -18])[p_place];
  if base > 0 then
    delta := round(base * (case when r.pts < 300 then 1.25 when r.pts < 1500 then 1 else 0.85 end));
  else
    delta := round(base * (case when r.pts < 300 then 0.6 when r.pts < 1500 then 1 else 1.2 end));
  end if;
  nxt := greatest(0, r.pts + delta);
  fl := midas_floor(r.pts);
  if delta < 0 and r.promo_guard then nxt := greatest(nxt, fl); end if;
  nxt := least(nxt, 9999);
  update midas_players set
    pts = nxt, played = played + 1, wins = wins + (case when p_place = 1 then 1 else 0 end),
    best = greatest(best, nxt), promo_guard = midas_floor(nxt) > fl, last_result = now(), updated_at = now(),
    day_key = r.day_key, day_count = r.day_count + 1
    where id = r.id returning * into r;
  return midas_view(r) || jsonb_build_object('delta', nxt - old);
end $$;

grant execute on function public.midas_result(text, int) to anon, authenticated;
