// ───────────────────────── Boucle de jeu ─────────────────────────
// Modes : 'endless' (Infini), 'daily' (Défi du jour), 'adv' (Aventure, niveau {w, l}), 'title' (démo).

class Game {
  constructor() { this.t = 0; this.state = 'title'; this.reset('title'); }

  reset(mode, opt = null) {
    this.mode = mode; this.daily = mode === 'daily'; this.lvl = opt;
    let cfg = null;
    if (mode === 'adv') { cfg = levelCfg(opt.w, opt.l); this.seed = 9000 + opt.w * 97 + opt.l * 13; }
    else if (mode === 'duel') this.seed = opt.seed >>> 0;
    else this.seed = mode === 'title' ? 7 : mode === 'daily' ? todaySeed() : (Math.random() * 4294967296) >>> 0;
    this.cfg = cfg; this.t = 0; this.burnT = -9; this.cause = '';
    // Duel : enregistrement du fantôme (x, y, score toutes les 0,1 s) et fantôme adverse éventuel
    this.rec = []; this.recT = 0; this.recN = 0;
    this.ghost = mode === 'duel' && opt.ghost && opt.ghost.length ? opt.ghost : null;
    this.world = new World(this.seed, cfg);
    const h = this.world.home;
    this.p = { mode: 'orbit', star: h, from: null, ang: Math.PI - 0.5, dir: 1, d: h.r + 26, dT: h.r + 26,
      x: 0, y: 0, vx: 0, vy: 0, flyT: 0, trail: [] };
    this.fx = new FX();
    this.score = 0; this.combo = 1; this.maxCombo = 1; this.lit = 0; this.streak = 0; this.bestStreak = 0;
    this.runDust = 0; this.gold = 0; this.zone = cfg ? cfg.zone : 0; this.captures = 0; this.perfects = 0;
    this.dustChain = 0; this.dustChainT = 0; this.won = false;
    this.placeOnOrbit();
    this.camY = h.y - VIEW.h * 0.5;
    this.lastLit = h; this.hitstop = 0; this.shake = 0; this.flash = 0; this.overT = 0;
    this.reviveLeft = Save.d.up.revive > 0 ? 1 : 0; this.elanLeft = Save.d.up.elan > 0 ? 1 : 0;
    this.liveDone = new Set();
    Sfx.intensity = Math.min(this.zone, 3); Sfx.theme = this.zone;
  }

  speedMul() { return 1 + Math.min(this.zone, 4) * (this.cfg ? 0.06 : 0.09); }
  palette() {
    const zy = this.world.zoneY, mid = this.camY + VIEW.h * 0.5;
    const pal = Object.assign({}, ZONES[0]), ks = [1];
    for (let z = 1; z < ZONES.length; z++) {
      const k = zy[z] === undefined ? 0 : clamp((zy[z] + 300 - mid) / 600, 0, 1);
      ks.push(k);
      if (k <= 0) continue;
      for (const key of ['top', 'bot', 'neb', 'acc']) pal[key] = mix(pal[key], ZONES[z][key], k);
    }
    pal.w = ks.map((k, z) => k * (1 - (ks[z + 1] || 0)));   // poids de chaque atmosphère
    return pal;
  }

  placeOnOrbit() {
    const p = this.p, s = p.star, v = ORBIT_V * this.speedMul();
    p.x = s.x + Math.cos(p.ang) * p.d; p.y = s.y + Math.sin(p.ang) * p.d;
    p.vx = -Math.sin(p.ang) * p.dir * v; p.vy = Math.cos(p.ang) * p.dir * v;
  }

  launch() {
    const p = this.p;
    if (p.mode !== 'orbit') return false;
    const tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir, v = LAUNCH_V * this.speedMul();
    p.vx = tx * v; p.vy = ty * v; p.mode = 'fly'; p.from = p.star; p.flyT = 0; p.graze = Infinity;
    this.fx.burst(p.x, p.y, skinOf(Save.d.skin).c, 8, 120, 0.35, 2.5, Math.atan2(-ty, -tx), 1.2);
    Sfx.launch();
    return true;
  }

  update(dt) {
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    const w = this.world, p = this.p, top = this.camY - 400, bot = this.camY + VIEW.h + 400;
    for (const s of w.stars) {
      if (s.y < top || s.y > bot) continue;
      if (s.amp) s.x = s.bx + s.amp * Math.sin(this.t * s.w + s.ph);
      if (s.type === 'pulse' && !s.lit) s.g = s.r + 14 + (s.g0 - s.r - 14) * (0.5 + 0.5 * Math.sin(this.t * 1.7 + s.ph));
      s.pop = Math.max(0, s.pop - dt * 2.5);
      if (s.dead) s.deadT += dt;
    }
    for (const r of w.rocks) {
      if (r.y < top || r.y > bot) continue;
      r.x += r.vx * dt; r.rot += r.vr * dt;
      if (r.x < -40) r.x += COL_W + 80; else if (r.x > COL_W + 40) r.x -= COL_W + 80;
      if (p.mode !== 'dead' && this.state === 'play' && Math.hypot(r.x - p.x, r.y - p.y) < r.r * 0.9 + 6) this.die('rock');
    }
    w.ensure(this.camY);

    if (p.mode === 'orbit') this.updOrbit(dt);
    else if (p.mode === 'fly') this.updFly(dt);

    if (p.mode !== 'dead') {
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 20) p.trail.shift();
      this.collectMotes(dt);
    }
    if (this.mode === 'duel' && this.state === 'play') {
      this.recT += dt;
      while (this.recT >= this.recN * 0.1) {
        if (this.rec.length < 3000) this.rec.push([Math.round(p.x), Math.round(p.y), this.score]);
        this.recN++;
        if (this.ghost) UI.ghostTick(this);
      }
    }
    this.dustChainT -= dt; if (this.dustChainT <= 0) this.dustChain = 0;

    // Caméra : monte avec Luce ; ne redescend que pour suivre une étoile capturée trop bas.
    if (this.state !== 'title') {
      const focus = p.mode === 'orbit' ? p.star.y : p.from ? p.from.y : p.y;
      let target = focus - VIEW.h * 0.66;
      if (p.mode === 'fly') target = Math.min(target, p.y - VIEW.h * 0.32);
      if (target < this.camY) this.camY = damp(this.camY, target, 3.2, dt);
      else if (p.mode === 'orbit' && p.star.y > this.camY + VIEW.h * 0.72) this.camY = damp(this.camY, target, 2.2, dt);
    } else this.camY = this.world.home.y - VIEW.h * 0.5;
    w.prune(this.camY + VIEW.h);
    this.fx.update(dt);

    if (this.state === 'dying') { this.overT += dt; if (this.overT > 1.0) this.finish(); }
    if (this.state === 'won') {
      this.overT += dt;
      if (this.overT < 1.2 && Math.random() < dt * 14) {
        const s = p.star, a = Math.random() * TAU, d = 40 + Math.random() * 120;
        this.fx.burst(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, ['#ffd45c', '#ffffff', '#ff9ad5', '#8dffd8'][(Math.random() * 4) | 0], 18, 200, 0.8, 3);
      }
      if (this.overT > 1.6) this.finish();
    }
  }

  updOrbit(dt) {
    const p = this.p, s = p.star;
    p.d = damp(p.d, p.dT, 9, dt);
    p.ang += p.dir * (ORBIT_V * this.speedMul() / p.d) * dt;
    this.placeOnOrbit();
    if (this.state === 'play' && s.life !== Infinity) {
      s.life -= dt;
      if (s.life < 1.1) { s.warnT -= dt; if (s.warnT <= 0) { Sfx.warn(); s.warnT = 0.22; } }
      if (s.life <= 0) this.burnout(s);
    }
  }

  updFly(dt) {
    const p = this.p, w = this.world;
    p.flyT += dt;
    let best = null, bd = 1e9;
    for (const s of w.stars) {
      if (s.dead || Math.abs(s.y - p.y) > 280) continue;
      if (s === p.from && p.flyT < 0.3) continue;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < s.g) { this.capture(s); return; }
      if (s !== p.from && d < s.g * 1.45 && d < bd) { bd = d; best = s; }
    }
    // Aide à la visée : légère attraction près des étoiles (confort tactile)
    if (best) {
      const k = 520 * (1 - bd / (best.g * 1.45));
      p.vx += (best.x - p.x) / bd * k * dt; p.vy += (best.y - p.y) / bd * k * dt;
    }
    for (const v of w.voids) {
      const dx = v.x - p.x, dy = v.y - p.y, d = Math.hypot(dx, dy);
      if (d < v.core + 5) { this.die('void'); return; }
      p.graze = Math.min(p.graze, d - v.core - 5);
      if (d < v.pull) { const k = 1150 * Math.pow(1 - d / v.pull, 1.5); p.vx += dx / d * k * dt; p.vy += dy / d * k * dt; }
    }
    for (const r of w.rocks) if (Math.abs(r.y - p.y) < 80) p.graze = Math.min(p.graze, Math.hypot(r.x - p.x, r.y - p.y) - r.r * 0.9 - 6);
    const sp = Math.hypot(p.vx, p.vy) || 1, tgt = LAUNCH_V * this.speedMul();
    p.vx *= tgt / sp; p.vy *= tgt / sp;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.x < -24 || p.x > COL_W + 24 || p.y > this.camY + VIEW.h + 30 || p.flyT > 2.4) this.die('lost');
  }

  capture(s) {
    const p = this.p, rx = p.x - s.x, ry = p.y - s.y, sp = Math.hypot(p.vx, p.vy) || 1;
    const cross = rx * p.vy - ry * p.vx, b = Math.abs(cross) / sp;
    p.dir = cross >= 0 ? 1 : -1;
    p.mode = 'orbit'; p.star = s; p.ang = Math.atan2(ry, rx); p.d = Math.hypot(rx, ry);
    p.dT = s.r + (s.type === 'tiny' ? 22 : s.type === 'goal' ? 36 : 30);
    s.pop = 1;
    if (s.lit) { Sfx.relight(); return; }
    s.lit = true; this.lit++; this.captures++;
    const perfect = b < s.r + perfectPad();
    const prevCombo = this.combo;
    if (perfect) { this.combo = Math.min(this.combo + 1, 12); this.streak++; this.perfects++; }
    else if (this.elanLeft > 0 && this.combo > 1) { this.elanLeft--; this.streak = 0; this.fx.pop(s.x, s.y + s.r + 30, 'Élan : combo gardé', '#9fe6ff', 16); }
    else { this.combo = 1; this.streak = 0; }
    this.maxCombo = Math.max(this.maxCombo, this.combo); this.bestStreak = Math.max(this.bestStreak, this.streak);
    const mult = (s.type === 'tiny' ? 2 : 1) * (s.type === 'gold' ? 3 : 1) * (s.type === 'goal' ? 5 : 1), pts = 10 * this.combo * mult;
    this.score += pts;
    const pal = this.palette(), acc = s.type === 'gold' || s.type === 'goal' ? '#ffd45c' : pal.acc;
    this.world.links.push([this.lastLit, s]); this.lastLit = s;
    if (s.type === 'gold') { this.gold++; this.addDust(10); this.fx.pop(s.x, s.y + s.r + 26, '+10 poussières', '#ffe9a8', 16); }
    this.fx.ring(s.x, s.y, acc, s.r, s.g + 30, 0.6, 4);
    this.fx.burst(s.x, s.y, acc, perfect ? 30 : 16, perfect ? 260 : 170, 0.7, 3);
    const skn = skinOf(Save.d.skin);
    if (skn.fw) for (const [i, fc] of ['#ff5e8a', '#ffd84d', '#5ee0ff'].entries()) this.fx.burst(s.x + (i - 1) * 18, s.y - s.r - 10 - i * 6, fc, perfect ? 16 : 9, perfect ? 230 : 160, 0.9, 2.6);
    if (perfect) {
      this.fx.ring(s.x, s.y, '#ffffff', s.r, s.g + 70, 0.8, 2);
      this.fx.pop(s.x, s.y - s.r - 26, this.combo > 1 ? `Parfait ×${this.combo}` : 'Parfait', '#ffffff', 22 + Math.min(this.combo, 8));
      this.hitstop = 0.05;
    } else this.fx.pop(s.x, s.y - s.r - 24, `+${pts}`, acc, 20);
    // Frôlé : passer tout près d'un Silence ou d'un éclat sans y laisser sa lumière
    if (p.graze < 16) {
      this.score += 25; this.grazes = (this.grazes || 0) + 1;
      this.fx.pop(p.x, p.y + 34, 'Frôlé ! +25', '#ffb0d0', 17); Sfx.tick(1);
    }
    p.graze = Infinity;
    // Paliers de combo : le Chœur s'accorde
    if (perfect && this.combo > prevCombo && (this.combo === 4 || this.combo === 8 || this.combo === 12)) {
      const nm = this.combo === 4 ? 'Harmonie' : this.combo === 8 ? 'Chœur' : 'Symphonie';
      this.fx.pop(s.x, s.y - s.r - 58, nm, acc, 30); this.fx.ring(s.x, s.y, acc, s.g, s.g + 140, 1.0, 3); Sfx.memory();
    }
    Sfx.capture(this.combo - 1 + (perfect ? 1 : 0), perfect);
    buzz(perfect ? 22 : 10);
    if (!this.cfg && s.zone > this.zone) {
      this.zone = s.zone; Sfx.intensity = Math.min(this.zone, 3); Sfx.theme = this.zone; Sfx.zone(); this.flash = 0.6;
      UI.banner(ZONES[this.zone].name, ZONE_LORE[this.zone] || 'Nouvelle zone');
    }
    if (Save.d.tut < 1 && this.captures >= 3) { Save.d.tut = 1; Save.write(); }
    UI.onCapture(this);
    for (const txt of Missions.live(this.stats(), this.liveDone)) UI.toast(`Mission accomplie : ${txt}`);
    if (s.type === 'goal') this.win();
  }

  win() {
    this.won = true; this.state = 'won'; this.overT = 0; this.flash = 1;
    const s = this.p.star;
    this.fx.ring(s.x, s.y, '#ffffff', s.r, 260, 1.2, 5); this.fx.burst(s.x, s.y, '#ffd45c', 60, 380, 1.2, 4);
    this.fx.pop(s.x, s.y - s.r - 40, 'Ciel rallumé !', '#ffffff', 30);
    Sfx.zone(); Sfx.revive(); buzz([30, 40, 30, 40, 80]);
    UI.onDeath();
  }

  burnout(s) {
    s.dead = true; s.deadT = 0; s.life = 0; this.burnT = this.t;
    this.fx.implode(s.x, s.y, '#ff9a6a', 24, s.g); this.fx.ring(s.x, s.y, '#ff6a5a', s.g, s.r, 0.4, 3);
    this.fx.pop(s.x, s.y - s.r - 22, 'Éteinte !', '#ff8f8f', 18);
    Sfx.burn(); this.shake = 0.3;
    this.launch();
  }

  addDust(n) {
    this.runDust += n; this.dustChain++; this.dustChainT = 0.6;
    Sfx.dust(this.dustChain); UI.onDust(this);
  }
  collectMotes(dt) {
    const p = this.p, mag = MAGNET_R[Save.d.up.magnet] || 18;
    for (const m of this.world.motes) {
      if (m.got || Math.abs(m.y - p.y) > mag + 20) continue;
      const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy);
      if (d < 15) { m.got = true; this.addDust(1); this.fx.burst(m.x, m.y, '#fff1c0', 5, 90, 0.35, 2); continue; }
      if (d < mag) { const k = Math.min(1, 9 * dt); m.x += dx * k; m.y += dy * k; }
    }
  }

  die(reason) {
    const p = this.p;
    if (this.state !== 'play') return;
    if (reason === 'lost' && this.t - this.burnT < 2.6) reason = 'burn';
    if (this.reviveLeft > 0 && reason !== 'quit') {
      const s = [this.lastLit, ...this.world.stars.filter(x => x.lit).reverse()].find(x => x && !x.dead);
      if (s) {
        this.reviveLeft--;
        if (s.life !== Infinity) s.life = s.maxLife;
        p.mode = 'orbit'; p.star = s; p.ang = -Math.PI / 2; p.d = s.r + 60; p.dT = s.r + 30; p.trail = [];
        this.placeOnOrbit();
        // Écarte les éclats proches pour ne pas mourir aussitôt
        for (const r of this.world.rocks) if (Math.abs(r.y - s.y) < 120) r.x = r.vx > 0 ? -40 : COL_W + 40;
        this.fx.ring(s.x, s.y, '#ffffff', 10, 160, 0.8, 4); this.fx.pop(s.x, s.y - 60, 'Second éclat !', '#ffffff', 22);
        this.flash = 0.8; Sfx.revive(); buzz(40); UI.onCapture(this);
        return;
      }
    }
    p.mode = 'dead'; this.state = 'dying'; this.overT = 0; this.shake = 0.6; this.cause = reason;
    const sk = skinOf(Save.d.skin);
    this.fx.burst(p.x, p.y, sk.c, 40, 300, 0.9, 3.5); this.fx.ring(p.x, p.y, sk.c, 5, 90, 0.6, 3);
    Sfx.die(); buzz([60, 40, 90]);
    UI.onDeath();
  }

  stats() {
    return { lit: this.lit, streak: this.bestStreak, score: this.score, zone: this.zone, gold: this.gold, dust: this.runDust, plays: 1 };
  }

  finish() {
    const won = this.won;
    this.state = 'over';
    const d = Save.d, st = this.stats(), r = { mode: this.mode, won, score: this.score, lit: this.lit, combo: this.maxCombo,
      dust: this.runDust, zone: this.zone, rewards: [], fall: won ? '' : fallLine(this.cause) };
    const before = levelInfo(d.xp);
    let xp = this.lit + this.perfects;
    const harvest = Math.round(this.runDust * 0.1 * (d.up.harvest || 0));
    if (harvest > 0) { d.dust += harvest; r.rewards.push({ text: 'Moisson', reward: harvest }); }
    d.plays++; d.dust += this.runDust; d.totalDust += this.runDust; d.lit += this.lit; d.perfects += this.perfects;

    if (this.mode === 'endless') { r.newBest = this.score > d.best; if (r.newBest) d.best = this.score; r.best = d.best; }

    if (this.mode === 'daily') {
      const k = todaySeed();
      if (d.daily.date !== k) d.daily = { date: k, best: 0 };
      if (d.dt.date !== k) d.dt = { date: k, tiers: [] };
      if (d.runs.date !== k) d.runs = { date: k, list: [] };
      r.dailyNew = this.score > d.daily.best; if (r.dailyNew) d.daily.best = this.score;
      r.dailyBest = d.daily.best;
      d.runs.list.push({ name: d.name, score: this.score, lit: this.lit, at: Date.now() });
      d.runs.list.sort((a, b) => b.score - a.score); d.runs.list = d.runs.list.slice(0, 10);
      TIERS.forEach((t, i) => {
        if (this.score >= t.score && !d.dt.tiers.includes(t.id)) {
          d.dt.tiers.push(t.id); d.dust += t.dust; xp += t.xp;
          r.rewards.push({ text: `Palier ${t.name} atteint`, reward: t.dust });
          if (i === 3 && !d.owned.couronne) { d.owned.couronne = 1; r.rewards.push({ text: 'Apparence Couronne débloquée', reward: 0 }); }
        }
      });
    }

    if (this.mode === 'adv') {
      const key = advKey(this.lvl.w, this.lvl.l), ratio = this.captures ? this.perfects / this.captures : 0;
      r.level = this.lvl; r.ratio = ratio;
      if (won) {
        const stars = ratio >= 0.8 ? 3 : ratio >= 0.5 ? 2 : 1, prev = d.adv[key] || 0;
        r.stars = stars; r.prevStars = prev;
        if (stars > prev) {
          const gain = (stars - prev) * (8 + this.lvl.w * 4);
          d.adv[key] = stars; d.dust += gain; xp += (stars - prev) * 10;
          r.rewards.push({ text: prev ? `${stars} étoiles (amélioré)` : `Niveau réussi, ${stars} étoile${stars > 1 ? 's' : ''}`, reward: gain });
        }
        xp += 20;
        if (key === advKey(WORLDS.length - 1, LEVELS_PER_WORLD - 1) && !d.owned.sceau) {
          d.owned.sceau = 1; r.rewards.push({ text: 'Apparence Nox débloquée : elle vous accompagne', reward: 0 });
        }
      }
    }

    if (this.mode === 'duel') {
      const o = this.lvl;
      r.duel = { id: o.id, opp: o.oppName, oppScore: o.oppScore, target: o.target || null, targetName: o.targetName || '' };
      r.ghost = this.rec;
      if (o.id) {
        const win = this.score > o.oppScore, gain = win ? 30 : 5;
        r.duel.win = win; d.dust += gain; xp += win ? 20 : 5;
        if (win) d.duelW++; else d.duelL++;
        r.rewards.push({ text: win ? `Duel gagné contre ${o.oppName}` : `Duel perdu contre ${o.oppName}`, reward: gain });
      }
    }

    // Veillée : premier vol du jour, d'affilée ou non
    const today = todaySeed(), sk = d.streak;
    if (sk.last !== today && this.lit > 0) {
      sk.n = sk.last === yesterdaySeed() ? sk.n + 1 : 1; sk.last = today; sk.best = Math.max(sk.best, sk.n);
      const g = streakReward(sk.n); d.dust += g; xp += 5;
      r.rewards.push({ text: sk.n > 1 ? `Veillée : ${sk.n} nuits d'affilée` : 'Première Veillée de la nuit', reward: g });
    }

    r.done = Missions.finish(st);
    // Niveau de compte
    d.xp += xp; r.xp = xp;
    const after = levelInfo(d.xp);
    r.levelBefore = before; r.levelAfter = after; r.levelUps = [];
    for (let L = before.level + 1; L <= after.level; L++) {
      const g = levelReward(L); d.dust += g; r.levelUps.push({ level: L, reward: g });
      for (const s of SKINS) if (s.lvl === L && !d.owned[s.id]) { d.owned[s.id] = 1; r.rewards.push({ text: `Apparence ${s.name} débloquée`, reward: 0 }); }
    }
    Save.write();
    Online.afterRun(r, this);
    UI.showOver(r);
  }
}
