-- Lecture seule : chiffres des parties de saison marquées impossibles, sans aucun nom, dans le journal
do $$ declare x record;
begin
  for x in select r.stage, r.faux, r.rev, r.spins, round(extract(epoch from now() - r.start_at) / 60) debut, round(extract(epoch from r.stage_at - r.start_at) / 60) monte,
      panda_int(r.data, 'max', 5000) mx, panda_int(r.data, 'rebirths', 100000) ren, panda_int(r.data, 'ultra', 100000) ultra, panda_int(r.data, 'jade', 100000000) jade, r.data -> 'eq' eq, r.data -> 'lv' lv,
      r.data -> 'star' etoiles, r.data -> 'skins' skins, r.data ? 'cl' cartes, panda_int(s.data, 'max', 5000) normal, panda_int(s.data, 'rebirths', 100000) nren
    from panda_season_runs r left join panda_saves s using (user_id) loop
    raise notice 'partie : %', to_jsonb(x);
  end loop;
end $$;
