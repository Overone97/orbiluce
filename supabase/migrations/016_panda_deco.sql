-- Panda Boum : le cadre et le titre choisis par le joueur accompagnent son panda leader. Purement décoratif.
create or replace function public.panda_lead(d jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare i int := panda_int(d, 'lead', 3); w text; s text; f text := d -> 'decoOn' ->> 'cadre'; t text := d -> 'decoOn' ->> 'titre';
begin
  w := d -> 'eq' ->> i; s := d -> 'wear' ->> i;
  if w is null then i := 0; w := d -> 'eq' ->> 0; s := d -> 'wear' ->> 0; end if;
  if w is null or s is null or w !~ '^(sarbacane|riz|baguettes|patate|jaderay|fusee|dragon|yin|yang)_([0-9]|1[01])$' or s !~ '^[a-z]{2,12}$' then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object('skin', s, 'w', w, 'f', case when f ~ '^[a-z]{2,12}$' then f end, 't', case when t ~ '^[a-z]{2,12}$' then t end));
end $$;
revoke all on function public.panda_lead(jsonb) from public, anon, authenticated;
