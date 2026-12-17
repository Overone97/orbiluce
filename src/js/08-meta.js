// ───────────────────────── Méta-progression : missions et atelier ─────────────────────────

const MKINDS = {
  lit:    { run: 1, g: [12, 25, 40, 60, 90, 130], t: n => `Allume ${n} étoiles en une partie` },
  streak: { run: 1, g: [2, 3, 5, 7, 9, 12],       t: n => `Enchaîne ${n} Parfaits d'affilée` },
  score:  { run: 1, g: [250, 700, 1500, 3000, 5000, 8000], t: n => `Marque ${n} points en une partie` },
  zone:   { run: 1, g: [1, 2, 3, 4], cap: true,   t: n => `Atteins la zone ${ZONES[n].name}` },
  dust:   { run: 0, g: [25, 60, 120, 250, 500],   t: n => `Récolte ${n} poussières d'étoile` },
  gold:   { run: 1, g: [1, 2, 3, 5, 8],           t: n => `Allume ${n} étoile${n > 1 ? 's' : ''} d'or en une partie` },
  plays:  { run: 0, g: [3, 6, 10, 15, 25],        t: n => `Joue ${n} parties` },
};

const Missions = {
  tier(k) { return Save.d.mt[k] || 0; },
  goal(k) {
    const K = MKINDS[k], tr = this.tier(k), last = K.g.length - 1;
    return tr <= last ? K.g[tr] : Math.round(K.g[last] * (1 + (tr - last) * 0.5));
  },
  reward(k) { return 20 + this.tier(k) * 15; },
  text(k) { return MKINDS[k].t(this.goal(k)); },
  retired(k) { return MKINDS[k].cap && this.tier(k) >= MKINDS[k].g.length; },
  ensure() {
    const d = Save.d;
    if (!Array.isArray(d.active)) d.active = [];
    d.active = d.active.filter(m => MKINDS[m.k] && !this.retired(m.k));
    const order = ['lit', 'streak', 'dust', 'score', 'zone', 'gold', 'plays'];
    while (d.active.length < 3) {
      const free = order.filter(k => !d.active.some(m => m.k === k) && !this.retired(k));
      if (!free.length) break;
      // Les premières missions suivent un ordre pédagogique, puis tirage aléatoire.
      const k = d.plays < 2 ? free[0] : free[(Math.random() * free.length) | 0];
      d.active.push({ k, p: 0 });
    }
  },
  value(m, st) { return MKINDS[m.k].run ? st[m.k] : m.p + st[m.k]; },
  live(st, seen) {
    const out = [];
    for (const m of Save.d.active) {
      if (!MKINDS[m.k].run || seen.has(m.k)) continue;
      if (st[m.k] >= this.goal(m.k)) { seen.add(m.k); out.push(this.text(m.k)); }
    }
    return out;
  },
  finish(st) {
    const d = Save.d, done = [];
    for (const m of d.active) {
      const K = MKINDS[m.k], v = this.value(m, st);
      if (!K.run) m.p = v;
      if (v >= this.goal(m.k)) {
        const r = this.reward(m.k);
        done.push({ text: this.text(m.k), reward: r });
        d.dust += r; d.mt[m.k] = this.tier(m.k) + 1; m.done = true;
      }
    }
    d.active = d.active.filter(m => !m.done);
    this.ensure();
    return done;
  },
  progress(m) {
    const g = this.goal(m.k);
    return MKINDS[m.k].run ? null : clamp(m.p / g, 0, 1);
  },
};

const Shop = {
  lockText(s) {
    if (s.lvl) return `Niveau ${s.lvl}`;
    if (s.tier !== undefined) return `Palier ${TIERS[s.tier].name}`;
    if (s.adv) return 'Fin de l\'Aventure';
    return null;
  },
  buySkin(id) {
    const s = skinOf(id), d = Save.d;
    if (d.owned[id]) { d.skin = id; Save.write(); return 'equip'; }
    if (s.price === undefined) return 'locked';
    if (d.dust < s.price) return 'poor';
    d.dust -= s.price; d.owned[id] = 1; d.skin = id; Save.write(); return 'bought';
  },
  upPrice(u) { const lv = Save.d.up[u.id] || 0; return lv < u.prices.length ? u.prices[lv] : null; },
  buyUp(id) {
    const u = UPGRADES.find(x => x.id === id), d = Save.d, pr = this.upPrice(u);
    if (pr === null) return 'max';
    if (d.dust < pr) return 'poor';
    d.dust -= pr; d.up[id] = (d.up[id] || 0) + 1; Save.write(); return 'bought';
  },
  nextGoal() {
    const d = Save.d, s = SKINS.filter(x => !d.owned[x.id] && x.price !== undefined).sort((a, b) => a.price - b.price)[0];
    return s ? { name: s.name, price: s.price, have: d.dust } : null;
  },
};
