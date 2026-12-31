-- Pause de la saison, le temps de corriger un mélange entre la partie normale et la partie de saison (signalé le 31 décembre 2026).
-- Le début est repoussé : personne n'y entre, rien n'est envoyé, rien n'est effacé, et aucune relique n'est distribuée (la fin ne bouge pas)
update public.panda_seasons set start_at = '2027-01-02 00:00+01' where k = '2027-01';
