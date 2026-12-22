-- Midas Brawl : « Supprimer mes données en ligne ». Efface la sauvegarde du compte
-- connecté et la fiche du classement liée au secret de l'appareil. Le compte
-- Supabase lui-même n'est pas supprimé (il peut aussi servir à Orbiluce).
create or replace function public.midas_forget(p_secret text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_save int := 0; n_rank int := 0;
begin
  if auth.uid() is not null then
    delete from midas_saves where user_id = auth.uid();
    get diagnostics n_save = row_count;
  end if;
  if p_secret is not null and length(p_secret) between 24 and 80 then
    delete from midas_players where secret_hash = md5('midas:' || p_secret);
    get diagnostics n_rank = row_count;
  end if;
  return jsonb_build_object('saves', n_save, 'ranked', n_rank);
end $$;
revoke all on function public.midas_forget(text) from public;
grant execute on function public.midas_forget(text) to anon, authenticated;
