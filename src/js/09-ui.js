// ───────────────────────── Interface (DOM par-dessus le canvas) ─────────────────────────

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const touchUI = () => window.matchMedia && matchMedia('(pointer: coarse)').matches;
const orbBg = s => s.pal ? `radial-gradient(circle at 40% 35%,#fff 8%,transparent 46%),conic-gradient(${[...s.pal, s.pal[0]].join(',')})` : s.rainbow ? 'conic-gradient(#ff6b9d,#ffd36b,#7dffb0,#6bc8ff,#c58bff,#ff6b9d)' : `radial-gradient(circle at 40% 35%,#fff,${s.c} 45%,${s.c2})`;
const starsHtml = (n, max = 3) => Array.from({ length: max }, (_, i) => `<i class="st${i < n ? ' on' : ''}"></i>`).join('');

// Classement : local par défaut. Board.remote peut être branché sur un stockage partagé.
const Board = {
  remote: null,
  async today() {
    const d = Save.d, local = d.runs.date === todaySeed() ? d.runs.list : [];
    if (this.remote) { try { return { rows: await this.remote.top(), shared: true }; } catch (e) { /* repli local */ } }
    return { rows: local.map(r => ({ name: r.name, score: r.score, me: true })), shared: false };
  },
  async submit(name, score) { if (this.remote) { try { await this.remote.submit(name, score); } catch (e) { /* hors-ligne */ } } },
};

const UI = {
  g: null, overAt: 0, resetArm: false, advW: 0,
  init(g) {
    this.g = g;
    const on = (id, fn) => $(id).addEventListener('click', e => { e.stopPropagation(); Sfx.init(); Sfx.ui(); fn(e); });
    on('bAdv', () => {
      const go = () => { if (!Save.d.adv[advKey(0, 0)] && !Save.d.plays) this.start('adv', { w: 0, l: 0 }); else this.openAdv(); };
      if (!this.seen('prologue')) this.story('prologue', 'pages', go); else go();
    });
    on('bJournal', () => this.openJournal());
    on('bStorySkip', () => this.storyEnd());
    $('sStory').addEventListener('click', e => { e.stopPropagation(); this.storyNext(); });
    on('bPlay', () => this.start('endless'));
    on('bDaily', () => this.openDaily());
    on('bDailyGo', () => this.start('daily'));
    on('bAgain', () => this.again());
    on('bDuel', () => Online.openDuels());
    on('bGuild', () => Online.openGuild());
    on('bContacts', () => Contacts.open());
    on('bDuelGo', () => Online.findDuel());
    on('bOnYes', () => { Save.d.online = 1; Save.write(); $('sOnline').hidden = true; Online.connect(); if (this.afterAsk) { const f = this.afterAsk; this.afterAsk = null; f(); } });
    on('bOnNo', () => { Save.d.online = -1; Save.write(); $('sOnline').hidden = true; this.afterAsk = null; this.refreshOnline(); });
    on('bNext', () => this.start('adv', this.nextLevel(this.g.lvl)));
    on('bMenu', () => { const adv = this.g.mode === 'adv'; this.toTitle(); if (adv) this.openAdv(); });
    on('bPause', () => this.pause());
    on('bResume', () => this.resume());
    on('bQuit', () => { this.g.reviveLeft = 0; this.g.state = 'play'; this.g.die('quit'); $('sPause').hidden = true; });
    on('bShop', () => this.openShop());
    on('bMissions', () => this.openMissions());
    on('bSettings', () => this.openSettings());
    on('bProfile', () => this.openProfile());
    on('bShare', () => this.share());
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); this.closeOverlays(); }));
    for (const [id, key, vk] of [['rgVol', 'vol', 'vVol'], ['rgMus', 'volM', 'vMus'], ['rgSfx', 'volS', 'vSfx']]) {
      const el = $(id);
      el.addEventListener('input', () => { Save.d[key] = +el.value / 100; Sfx.init(); Sfx.apply(); this.syncSound(); });
      el.addEventListener('change', () => { Save.write(); if (key !== 'volM') Sfx.ui(); });
      el.addEventListener('keydown', e => e.stopPropagation());
    }
    on('bQMus', () => this.toggleSnd('music'));
    on('bQSfx', () => this.toggleSnd('sound'));
    for (const [id, key] of [['tgSound', 'sound'], ['tgMusic', 'music'], ['tgVib', 'vib'], ['tgCalm', 'calm']]) {
      const el = $(id); el.checked = !!Save.d[key];
      el.addEventListener('change', () => {
        Save.d[key] = el.checked ? 1 : 0; Save.write(); Sfx.init();
        if (key === 'sound' || key === 'music') { Sfx.apply(); this.syncSound(); }
      });
    }
    const pn = $('pName');
    pn.addEventListener('input', () => {
      const v = pn.value.replace(/[<>]/g, '').slice(0, 16);
      if (v.trim()) { Save.d.name = v.trim(); Save.d.named = 1; Save.write(); this.refreshTitle(); Online.profileChanged(); }
    });
    pn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') pn.blur(); });
    $('bReset').addEventListener('click', e => {
      e.stopPropagation();
      if (!this.resetArm) { this.resetArm = true; $('bReset').textContent = 'Confirmer : tout effacer'; return; }
      Save.wipe(); location.reload();
    });
    $('tHowTap').textContent = touchUI() ? "Touchez l'écran" : 'Cliquez ou appuyez sur Espace';
    Missions.ensure(); Save.write();
    this.refreshTitle();
  },

  screens: ['sTitle', 'sOver', 'sPause', 'sShop', 'sMissions', 'sSettings', 'sAdv', 'sDaily', 'sProfile', 'sDuel', 'sGuild', 'sOnline', 'sJournal', 'sStory'],
  overlays: ['sShop', 'sMissions', 'sSettings', 'sAdv', 'sDaily', 'sProfile', 'sDuel', 'sGuild', 'sOnline', 'sJournal', 'sContacts'],
  show(id) { for (const s of this.screens) $(s).hidden = s !== id; },
  overlayOpen() { return this.overlays.some(s => !$(s).hidden); },
  closeOverlays() {
    for (const s of this.overlays) $(s).hidden = true;
    Online.onClose(); Contacts.onClose();
    this.resetArm = false; $('bReset').textContent = 'Réinitialiser la progression'; this.refreshTitle();
  },

  refreshTitle() {
    const d = Save.d, L = levelInfo(d.xp), sk = skinOf(d.skin);
    $('tOrb').style.background = orbBg(sk);
    $('tName').textContent = d.name; $('tLevel').textContent = `Niveau ${L.level} · ${L.title}`;
    $('tProfDot').hidden = !!d.named;
    $('tBest').textContent = d.best ? d.best : '';
    $('tDust').textContent = d.dust;
    const db = d.daily.date === todaySeed() ? d.daily.best : 0;
    const tiers = d.dt.date === todaySeed() ? d.dt.tiers.length : 0;
    $('tDaily').textContent = db ? (tiers ? TIERS[tiers - 1].name : db) : 'Nouveau';
    $('tAdv').textContent = `${advTotalStars()} / ${WORLDS.length * LEVELS_PER_WORLD * 3}`;
    $('tMissDot').hidden = !d.active.length;
    $('bAdv').classList.toggle('glow', !d.plays);
    $('tTag').textContent = aiaLine();
    const vk = d.streak, alive = vk.last === todaySeed() || vk.last === yesterdaySeed();
    $('tStreak').hidden = !(alive && vk.n > 1);
    $('tStreak').textContent = `${vk.n} nuits de Veillée`;
    $('tStreak').title = vk.last === todaySeed() ? 'Veillée de cette nuit faite' : 'Jouez aujourd\'hui pour continuer la série';
    $('tStreak').classList.toggle('todo', vk.last !== todaySeed());
    Online.badges();
    $('tJourDot').hidden = !this.journalNew();
    this.refreshOnline();
  },

  start(mode, lvl = null) {
    Sfx.init();
    // Premier niveau d'un monde : son chapitre se raconte d'abord
    if (mode === 'adv' && lvl && lvl.l === 0) {
      const id = 'w' + lvl.w;
      if (!this.seen('prologue')) return this.story('prologue', 'pages', () => this.start(mode, lvl));
      if (!this.seen(id)) return this.story(id, 'pages', () => this.start(mode, lvl));
    }
    const g = this.g;
    g.reset(mode, lvl); g.state = 'play';
    this.show(null);
    $('hud').hidden = false;
    $('hScore').textContent = '0'; $('hCombo').textContent = ''; $('hDust').textContent = '0';
    $('hRevive').hidden = g.reviveLeft < 1;
    $('hDaily').hidden = mode !== 'daily';
    $('hProg').hidden = mode !== 'adv' && mode !== 'duel';
    if (mode === 'duel') {
      $('hProg').textContent = lvl.id ? `Fantôme de ${lvl.oppName} : 0 / ${lvl.oppScore}` : lvl.target ? `Défi pour ${lvl.targetName} : votre fantôme lui sera envoyé` : 'Défi ouvert : votre fantôme sera envoyé';
      this.banner(lvl.id ? `Contre ${lvl.oppName}` : lvl.target ? `Défi pour ${lvl.targetName}` : 'Nouveau défi', 'Duel');
    }
    if (mode === 'adv') { this.updProg(g); this.banner(`${WORLDS[lvl.w].name} ${lvl.w + 1}-${lvl.l + 1}`, 'Aventure'); }
    if (mode === 'daily') this.banner(`Défi du ${todayLabel()}`, 'Le même ciel pour tous');
    this.hint(Save.d.tut < 1 ? `${$('tHowTap').textContent} pour vous élancer vers une étoile éteinte` : `${$('tHowTap').textContent} pour vous élancer`);
  },
  updProg(g) { if (g.mode === 'adv') $('hProg').textContent = `${WORLDS[g.lvl.w].name} ${g.lvl.w + 1}-${g.lvl.l + 1} · ${g.lit} / ${g.cfg.len}`; },
  nextLevel(v) {
    if (!v) return { w: 0, l: 0 };
    if (v.l + 1 < LEVELS_PER_WORLD) return { w: v.w, l: v.l + 1 };
    return v.w + 1 < WORLDS.length ? { w: v.w + 1, l: 0 } : null;
  },
  ghostTick(g) {
    const gh = g.ghost, i = Math.min(gh.length - 1, Math.floor(g.recT / 0.1));
    $('hProg').textContent = i >= gh.length - 1 ? `Fantôme éteint · à battre : ${g.lvl.oppScore}` : `Fantôme de ${g.lvl.oppName} : ${gh[i][2]}`;
  },
  again() { if (this.g.mode === 'duel') Online.findDuel(); else this.start(this.g.mode, this.g.lvl); },
  hint(txt) { const h = $('hint'); h.textContent = txt || ''; h.hidden = !txt; },
  onLaunch(g) {
    if (Save.d.tut < 1 && g.captures === 0) this.hint('Visez le cœur des étoiles…');
    else if (Save.d.tut >= 1) this.hint('');
  },
  onCapture(g) {
    const sc = $('hScore'); sc.textContent = g.score;
    sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump');
    $('hCombo').textContent = g.combo > 1 ? `Combo ×${g.combo}` : '';
    $('hRevive').hidden = g.reviveLeft < 1;
    this.updProg(g);
    if (Save.d.tut < 1 || g.captures <= 3) {
      if (g.captures === 1) this.hint('Un tir droit au cœur = Parfait, et le combo grimpe');
      else if (g.captures === 2) this.hint("Ne traînez pas : chaque étoile s'épuise");
      else this.hint('');
    }
  },
  onDust(g) { $('hDust').textContent = g.runDust; },
  onDeath() { this.hint(''); },
  banner(name, sub = 'Nouvelle zone') {
    const b = $('banner'); b.innerHTML = `<small>${esc(sub)}</small>${esc(name)}`;
    b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  },
  toast(txt) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = txt;
    $('toasts').appendChild(el); setTimeout(() => el.remove(), 2600);
  },

  pause() { if (this.g.state !== 'play') return; this.g.state = 'pause'; this.syncSound(); $('sPause').hidden = false; },
  // Son : un seul état, affiché partout (Réglages et Pause)
  toggleSnd(key) { Save.d[key] = Save.d[key] ? 0 : 1; Save.write(); Sfx.init(); Sfx.apply(); this.syncSound(); },
  syncSound() {
    const d = Save.d, pct = v => Math.round(v * 100) + ' %';
    $('tgMusic').checked = !!d.music; $('tgSound').checked = !!d.sound;
    $('rgVol').value = Math.round(d.vol * 100); $('rgMus').value = Math.round(d.volM * 100); $('rgSfx').value = Math.round(d.volS * 100);
    $('vVol').textContent = pct(d.vol); $('vMus').textContent = pct(d.volM); $('vSfx').textContent = pct(d.volS);
    $('rgMus').disabled = !d.music; $('rgSfx').disabled = !d.sound;
    $('rgMus').parentNode.classList.toggle('off', !d.music); $('rgSfx').parentNode.classList.toggle('off', !d.sound);
    for (const [id, key, nm] of [['bQMus', 'music', 'Musique'], ['bQSfx', 'sound', 'Effets']]) {
      const b = $(id); b.setAttribute('aria-pressed', d[key] ? 'true' : 'false'); b.textContent = `${nm} : ${d[key] ? 'oui' : 'non'}`; b.classList.toggle('mute', !d[key]);
    }
  },
  resume() { if (this.g.state !== 'pause') return; this.g.state = 'play'; $('sPause').hidden = true; },
  toTitle() {
    const g = this.g; g.reset('title'); g.state = 'title';
    $('hud').hidden = true; this.show('sTitle'); this.refreshTitle();
  },
  canRestart() { return performance.now() - this.overAt > 500; },

  showOver(r) {
    // Fin de chapitre : la Gardienne du dernier niveau raconte la suite avant le bilan
    if (r.mode === 'adv' && r.won && !r.told && r.level.l === LEVELS_PER_WORLD - 1 && !this.seen('w' + r.level.w + ':outro')) {
      r.told = true; $('hud').hidden = true;
      const w = r.level.w, then = () => (w === WORLDS.length - 1 && !this.seen('epilogue') ? this.story('epilogue', 'pages', () => this.showOver(r)) : this.showOver(r));
      return this.story('w' + w, 'outro', then);
    }
    this.overAt = performance.now();
    $('hud').hidden = true;
    const adv = r.mode === 'adv', daily = r.mode === 'daily', duel = r.mode === 'duel';
    $('oKicker').textContent = adv ? `${WORLDS[r.level.w].name} ${r.level.w + 1}-${r.level.l + 1} · ${r.won ? 'Niveau réussi' : 'Raté de peu'}`
      : daily ? `Défi du ${todayLabel()} · ${r.fall}` : duel ? (r.duel.id ? `Duel contre ${r.duel.opp} · ${r.duel.win ? 'Victoire !' : 'Défaite'}` : r.duel.targetName ? `Défi envoyé à ${r.duel.targetName}` : 'Duel · défi envoyé') : `${ZONES[r.zone].name} · ${r.fall}`;
    $('oStars').hidden = !adv;
    if (adv) $('oStars').innerHTML = starsHtml(r.won ? r.stars : 0);
    $('oScore').textContent = r.score;
    $('oBest').innerHTML = adv ? (r.won ? `${Math.round(r.ratio * 100)} % de Parfaits` : `${r.lit} / ${levelCfg(r.level.w, r.level.l).len} étoiles`)
      : duel ? (r.duel.id ? `${esc(r.duel.opp)} : ${r.duel.oppScore}` : (Online.state === 'on' ? 'Un autre joueur affrontera votre fantôme.' : 'Hors ligne : défi non envoyé.'))
      : (r.newBest || r.dailyNew) && r.score > 0 ? '<span class="nb">Nouveau record !</span>'
      : daily ? `Meilleur du jour : ${r.dailyBest}` : `Record : ${r.best}`;
    $('oRank').hidden = !(duel && r.duel.id && Online.state === 'on');
    if (!$('oRank').hidden) $('oRank').innerHTML = '<span class="fine">Calcul du rang…</span>';
    $('oLit').textContent = r.lit; $('oCombo').textContent = '×' + r.combo; $('oDust').textContent = '+' + r.dust;
    $('oTiers').hidden = !daily;
    if (daily) $('oTiers').innerHTML = this.tiersHtml(r.score);
    const lines = [...r.rewards, ...r.done, ...r.levelUps.map(u => ({ text: `Niveau ${u.level} atteint !`, reward: u.reward }))];
    $('oMissions').innerHTML = lines.map((m, i) => `<div class="mdone" style="animation-delay:${0.35 + i * 0.12}s"><span>${esc(m.text)}</span>${m.reward ? `<b><i class="gem"></i>+${m.reward}</b>` : ''}</div>`).join('');
    const A = r.levelAfter;
    $('oXP').innerHTML = `<div class="nl"><span>Niveau ${A.level} · ${esc(A.title)}</span><span>+${r.xp} XP</span></div><div class="pb xpb"><i style="width:${Math.round(A.into / A.need * 100)}%"></i></div>`;
    const n = Shop.nextGoal();
    $('oNext').innerHTML = n
      ? `<div class="nl"><span>Prochain éclat : ${esc(n.name)}</span><span>${Math.min(n.have, n.price)} / ${n.price}</span></div><div class="pb"><i style="width:${Math.round(clamp(n.have / n.price, 0, 1) * 100)}%"></i></div>${n.have >= n.price ? '<p class="ready">Disponible dans l\'Atelier !</p>' : ''}`
      : '';
    const mem = adv && r.won && !r.prevStars ? memoryOf(r.level.w, r.level.l) : '';
    $('oMemory').hidden = !mem;
    if (mem) { $('oMemory').innerHTML = `<small>Souvenir retrouvé</small>« ${esc(mem)} »`; setTimeout(() => Sfx.memory(), 500); }
    $('oGoal').textContent = this.goalLine(r);
    $('oGoal').hidden = !$('oGoal').textContent;
    this.countUp($('oScore'), r.score);
    if (r.levelUps.length) { Sfx.buy(); $('oXP').classList.add('lvup'); } else $('oXP').classList.remove('lvup');
    const nx = adv && r.won ? this.nextLevel(r.level) : null;
    $('bNext').hidden = !nx;
    $('bAgain').textContent = adv ? (r.won ? 'Rejouer le niveau' : 'Réessayer') : duel ? 'Duel suivant' : 'Rejouer';
    $('bAgain').className = nx ? 'btn ghost' : 'btn primary big';
    $('bShare').hidden = !(r.score > 0 || r.won); $('bShare').textContent = 'Partager';
    this.last = r;
    if (daily) Board.submit(Save.d.name, r.score);
    this.show('sOver');
    setTimeout(() => (nx ? $('bNext') : $('bAgain')).focus({ preventScroll: true }), 50);
  },
  // Objectif tout proche, pour donner envie de relancer
  goalLine(r) {
    if (r.mode === 'adv') {
      if (!r.won) { const len = levelCfg(r.level.w, r.level.l).len, left = len - r.lit; return left <= 3 ? `Si près ! Plus que ${left} étoile${left > 1 ? 's' : ''} avant la Gardienne.` : `Encore ${left} étoiles jusqu'à la Gardienne.`; }
      if (r.stars < 3) return r.stars === 1 ? 'Visez le cœur : 50 % de Parfaits donnent la 2e étoile.' : 'Encore un effort : 80 % de Parfaits pour la 3e étoile.';
      return '';
    }
    if (r.mode === 'duel') return r.duel.id && !r.duel.win ? `Il manquait ${r.duel.oppScore - r.score + 1} points pour gagner.` : '';
    if (r.mode === 'daily') {
      const t = TIERS.find(t => t.score > r.dailyBest);
      return t ? `Plus que ${t.score - r.dailyBest} points pour le palier ${t.name}.` : 'Diamant atteint. Défendez votre place au classement.';
    }
    if (r.newBest) return '';
    const gap = r.best - r.score + 1;
    return gap <= Math.max(50, r.best * 0.25) ? `Plus que ${gap} points pour battre votre record !` : '';
  },
  countUp(el, to) {
    const t0 = performance.now(), dur = Math.min(900, 300 + to * 0.6);
    let lastTick = 0;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), v = Math.round(to * (1 - Math.pow(1 - k, 3)));
      el.textContent = v;
      if (now - lastTick > 70 && k < 1) { lastTick = now; Sfx.tick(k); }
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  tiersHtml(score) {
    const got = Save.d.dt.date === todaySeed() ? Save.d.dt.tiers : [];
    return TIERS.map(t => `<div class="tier${got.includes(t.id) ? ' got' : ''}${score !== null && score >= t.score ? ' now' : ''}" style="--tc:${t.c}"><i></i><b>${t.name}</b><span>${t.score}</span><small><i class="gem"></i>${t.dust}</small></div>`).join('');
  },
  share() {
    const r = this.last; if (!r) return;
    let txt;
    if (r.mode === 'daily') {
      const got = Save.d.dt.tiers.length ? `, palier ${TIERS[Save.d.dt.tiers.length - 1].name}` : '';
      txt = `Défi du jour sur Orbiluce : ${r.score} points${got} ✦ À toi de jouer !`;
    } else if (r.mode === 'adv') txt = `${WORLDS[r.level.w].name}, niveau ${r.level.l + 1} sur Orbiluce${r.won ? ' : ' + '★'.repeat(r.stars || 0) + '☆'.repeat(3 - (r.stars || 0)) : ''} ✦ Tu fais mieux ?`;
    else if (r.mode === 'duel' && r.duel && r.duel.win) txt = `J'ai gagné mon duel sur Orbiluce avec ${r.score} points ✦ Viens m'affronter !`;
    else txt = `J'ai rallumé ${r.lit} étoiles (${r.score} points) sur Orbiluce ✦ Tu me bats ?`;
    this.shareText(txt, shareUrl(), $('bShare'));
  },
  // Résultat de rang renvoyé par le serveur après un duel relevé
  duelResult(res) {
    if (!res) return;
    if (res.friendly) { const el = $('oRank'); if (el && !el.hidden) el.innerHTML = '<span class="fine">Défi amical : les points de rang ne changent pas.</span>'; return; }
    const el = $('oRank'), t = DUEL_TIERS[res.tier_after], up = res.tier_after > res.tier_before, d = res.delta;
    if (el && !el.hidden) el.innerHTML = `${rankBadge(res.after)}<b>${t.n}</b> · ${res.after} pts ${d ? `<span class="${d > 0 ? 'dup' : 'ddown'}">${d > 0 ? '+' : ''}${d}</span>` : '<span class="fine">(rang protégé)</span>'}`;
    if (up) { Sfx.memory(); this.toast(`Promotion : ${t.n} !`); if (el) el.classList.add('promo'); }
    else if (el) el.classList.remove('promo');
    this.refreshOnline();
  },
  // Partage natif (mobile) ou copie dans le presse-papiers (ordinateur)
  async shareText(text, url, btn) {
    const lbl = btn && btn.textContent;
    const say = t => { if (btn) { btn.textContent = t; setTimeout(() => { btn.textContent = lbl; }, 2200); } };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Orbiluce', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); say('Lien copié !'); }
    catch (e) { say('Copie impossible'); }
  },

  // ── Histoire : pages qui s'écrivent, touchez pour continuer
  seen(id) { return Save.d.lore.includes(id); },
  story(id, part, then) {
    const ch = STORY[id], pages = part === 'outro' ? ch.outro : ch.pages;
    this.st = { id, part, pages, i: -1, then, typing: 0 };
    $('stKicker').textContent = part === 'outro' ? `${ch.title} · fin` : ch.title;
    $('stName').textContent = part === 'outro' ? 'La Gardienne se souvient' : ch.name;
    $('stDots').innerHTML = pages.map(() => '<i></i>').join('');
    for (const s of this.overlays) $(s).hidden = true;
    $('sTitle').hidden = true; $('sOver').hidden = true; $('hud').hidden = true;
    // Cinématique : couleurs et musique du monde raconté
    const z = id[0] === 'w' ? +id[1] : id === 'epilogue' ? 4 : 0, Z = ZONES[z];
    $('sStory').style.background = `radial-gradient(ellipse at 50% 35%, ${rgba(Z.neb, 0.32)}, transparent 60%), linear-gradient(180deg, ${rgba(Z.top, 0.9)}, ${rgba(Z.bot, 0.94)})`;
    $('stName').style.textShadow = `0 0 28px ${rgba(Z.acc, 0.55)}`;
    this.stTheme = Sfx.theme; Sfx.theme = z;
    $('sStory').hidden = false;
    this.storyNext();
  },
  storyNext() {
    const st = this.st; if (!st) return;
    const el = $('stText');
    if (st.typing) { clearInterval(st.typing); st.typing = 0; el.textContent = st.pages[st.i]; $('stHint').classList.add('on'); return; }
    st.i++;
    if (st.i >= st.pages.length) return this.storyEnd();
    const txt = st.pages[st.i]; let n = 0;
    el.textContent = ''; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    $('stHint').classList.remove('on');
    $('stDots').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k <= st.i));
    Sfx.page(st.i);
    const reduce = Save.d.calm || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce) { el.textContent = txt; $('stHint').classList.add('on'); return; }
    st.typing = setInterval(() => {
      n += 2; el.textContent = txt.slice(0, n);
      if (n >= txt.length) { clearInterval(st.typing); st.typing = 0; $('stHint').classList.add('on'); }
    }, 28);
  },
  storyEnd() {
    const st = this.st; if (!st) return;
    if (st.typing) clearInterval(st.typing);
    this.st = null; Sfx.theme = this.stTheme || 0;
    const key = st.part === 'outro' ? st.id + ':outro' : st.id;
    if (!Save.d.lore.includes(key)) Save.d.lore.push(key);
    if (key === 'prologue' && !Save.d.lore.includes('w0')) Save.d.lore.push('w0');   // le chapitre 1 suit le prologue sans coupure
    Save.write();
    $('sStory').hidden = true;
    if (st.then) st.then();
    else { this.show('sTitle'); this.refreshTitle(); this.openJournal(); }
  },
  storyOpen() { return !!this.st; },

  // ── Journal de Luce : chroniques à relire, souvenirs d'étoiles
  journalNew() { const d = Save.d; return Object.keys(d.adv).length > (d.jSeen || 0); },
  openJournal() {
    const d = Save.d;
    d.jSeen = Object.keys(d.adv).length; Save.write(); $('tJourDot').hidden = true;
    const rows = [];
    for (const id of STORY_ORDER) {
      const ch = STORY[id], open = this.seen(id);
      rows.push(`<div class="up chap${open ? '' : ' locked'}"><div><b>${esc(ch.title)} · ${esc(open ? ch.name : '???')}</b><span>${open ? (!ch.outro ? 'Lu' : this.seen(id + ':outro') ? 'Chapitre terminé' : 'En cours') : id === 'epilogue' ? 'Rallumez Nox pour le découvrir' : 'Pas encore découvert'}</span></div>${open ? `<button class="btn ghost small" data-story="${id}">Relire</button>` : ''}</div>`);
      if (ch.outro && this.seen(id + ':outro')) rows.push(`<div class="up chap sub"><div><b>${esc(ch.name)} · la Gardienne se souvient</b></div><button class="btn ghost small" data-story="${id}" data-part="outro">Relire</button></div>`);
    }
    $('jChapters').innerHTML = rows.join('');
    let count = 0;
    $('jMemories').innerHTML = WORLDS.map((w, wi) => `<div class="memw"><b>${esc(w.name)}</b>${Array.from({ length: LEVELS_PER_WORLD }, (_, l) => {
      const got = !!d.adv[advKey(wi, l)]; if (got) count++;
      return got ? `<p>« ${esc(memoryOf(wi, l))} »</p>` : `<p class="locked">${wi + 1}-${l + 1} · souvenir endormi</p>`;
    }).join('')}</div>`).join('');
    $('jMemCount').textContent = `${count} / ${MEMORIES.length}`;
    $('jChapters').querySelectorAll('[data-story]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui(); this.story(b.dataset.story, b.dataset.part || 'pages', null);
    }));
    $('sJournal').hidden = false;
  },

  // ── Aventure
  openAdv() {
    if (!this.seen('prologue')) return this.story('prologue', 'pages', () => this.openAdv());
    this.show('sTitle'); this.refreshTitle();
    this.renderAdv(); $('sAdv').hidden = false;
  },
  renderAdv() {
    const total = advTotalStars();
    $('advTotal').innerHTML = `<i class="st on"></i> ${total} / ${WORLDS.length * LEVELS_PER_WORLD * 3}`;
    $('advWorlds').innerHTML = WORLDS.map((w, i) => {
      const open = advUnlocked(i, 0), z = ZONES[w.zone];
      const st = Array.from({ length: LEVELS_PER_WORLD }, (_, l) => Save.d.adv[advKey(i, l)] || 0).reduce((a, b) => a + b, 0);
      return `<button class="world${i === this.advW ? ' sel' : ''}${open ? '' : ' locked'}" data-w="${i}" style="background:linear-gradient(160deg,${z.top},${z.bot})"><b>${esc(w.name)}</b><span>${open ? `${st} / ${LEVELS_PER_WORLD * 3}` : 'Verrouillé'}</span></button>`;
    }).join('');
    $('advDesc').textContent = WORLDS[this.advW].desc;
    $('advGrid').innerHTML = Array.from({ length: LEVELS_PER_WORLD }, (_, l) => {
      const open = advUnlocked(this.advW, l), st = Save.d.adv[advKey(this.advW, l)] || 0;
      return `<button class="lv${open ? '' : ' locked'}${st ? ' done' : ''}" data-l="${l}" ${open ? '' : 'disabled'} aria-label="Niveau ${l + 1}"><b>${l + 1}</b><span class="sts">${starsHtml(st)}</span></button>`;
    }).join('');
    $('advWorlds').querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui(); this.advW = +b.dataset.w; this.renderAdv();
    }));
    $('advGrid').querySelectorAll('[data-l]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui(); this.start('adv', { w: this.advW, l: +b.dataset.l });
    }));
  },

  // ── Défi du jour
  async openDaily() {
    const d = Save.d;
    $('dDate').textContent = `${todayLabel()} · le même ciel pour tous aujourd'hui · votre meilleur : ${d.daily.date === todaySeed() ? d.daily.best : 0}`;
    $('dTiers').innerHTML = this.tiersHtml(null);
    $('sDaily').hidden = false;
    $('dBoard').innerHTML = '<li class="fine">Chargement…</li>';
    const b = await Board.today();
    $('dBoard').innerHTML = b.rows.length
      ? b.rows.slice(0, 10).map((r, i) => `<li class="${r.me || r.name === d.name ? 'me' : ''}${r.id ? ' tap' : ''}"${r.id ? ` data-person="${r.id}"` : ''}><span class="rk">${i + 1}</span><span class="nm">${esc(clean(r.name))}</span><b>${r.score}</b></li>`).join('')
      : '<li class="fine">Aucun score aujourd\'hui. À vous d\'ouvrir le bal.</li>';
    $('dBoardNote').textContent = b.shared ? (Board.remote.label || 'Classement partagé avec les joueurs de ce lien.')
      : Online.state === 'unavailable' ? 'Vos meilleurs essais du jour sur cet appareil.' : 'Vos essais sur cet appareil. Activez le jeu en ligne (Profil) pour le classement mondial.';
  },

  // ── Profil
  openProfile() {
    const d = Save.d, L = levelInfo(d.xp);
    $('pOrb').style.background = orbBg(skinOf(d.skin));
    $('pName').value = d.name;
    $('pLevel').textContent = `Niveau ${L.level}`; $('pTitle').textContent = L.title;
    $('pBar').style.width = Math.round(L.into / L.need * 100) + '%';
    $('pXP').textContent = `${L.into} / ${L.need} XP avant le niveau ${L.level + 1}`;
    $('pStats').innerHTML = [[d.plays, 'parties'], [d.lit, 'étoiles'], [d.perfects, 'Parfaits'], [d.best, 'record Infini'], [advTotalStars(), 'étoiles Aventure'], [d.totalDust, 'poussières']]
      .map(([v, l]) => `<li><b>${v}</b><span>${l}</span></li>`).join('');
    const next = [];
    for (let k = L.level + 1; k <= L.level + 3; k++) {
      const sk = SKINS.find(s => s.lvl === k);
      next.push(`<div class="up"><div><b>Niveau ${k}</b><span>${sk ? `Apparence ${esc(sk.name)} + ` : ''}${levelReward(k)} poussières</span></div>${sk ? `<span class="orb" style="background:${orbBg(sk)}"></span>` : ''}</div>`);
    }
    $('pNext').innerHTML = next.join('');
    Online.renderAccount();
    $('sProfile').hidden = false;
  },

  // ── En ligne : demande de consentement, état du bouton
  askOnline(then) {
    if (Online.state === 'unavailable') return false;
    if (Save.d.online === 1) return false;
    this.afterAsk = then || null; $('sOnline').hidden = false; return true;
  },
  refreshOnline() {
    const st = Online.state, on = st === 'on';
    $('tOnline').textContent = st === 'unavailable' ? '' : on ? 'En ligne' : st === 'connecting' ? 'Connexion…' : st === 'error' ? 'Hors ligne (réseau)' : 'Hors ligne';
    $('tOnline').className = 'onl' + (on ? ' on' : '');
  },

  // ── Atelier
  openShop() { this.renderShop(); $('sShop').hidden = false; },
  renderShop() {
    const d = Save.d;
    $('shDust').textContent = d.dust;
    $('shSkins').innerHTML = SKINS.map(s => {
      const own = d.owned[s.id], eq = d.skin === s.id, lock = !own && Shop.lockText(s);
      const lbl = eq ? 'Équipé' : own ? 'Équiper' : lock ? lock : `<i class="gem"></i>${s.price}`;
      return `<button class="skin${eq ? ' eq' : ''}${lock ? ' lock' : ''}${!own && !lock && d.dust < s.price ? ' poor' : ''}" data-skin="${s.id}"><span class="orb" style="background:${orbBg(s)}"></span>${s.fest ? '<em class="fest">Fête</em>' : ''}<b>${esc(s.name)}</b><span class="pr">${lbl}</span></button>`;
    }).join('');
    $('shUps').innerHTML = UPGRADES.map(u => {
      const lv = d.up[u.id] || 0, pr = Shop.upPrice(u);
      const pips = u.prices.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `<div class="up"><div><b>${esc(u.name)}</b><span>${esc(u.desc)}</span><span class="pips">${pips}</span></div><button class="btn ghost small${pr !== null && d.dust < pr ? ' poor' : ''}" data-up="${u.id}" ${pr === null ? 'disabled' : ''}>${pr === null ? 'Max' : `<i class="gem"></i>${pr}`}</button></div>`;
    }).join('');
    $('shSkins').querySelectorAll('[data-skin]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const r = Shop.buySkin(b.dataset.skin);
      if (r === 'bought') Sfx.buy(); else if (r === 'poor' || r === 'locked') this.nope(b); else Sfx.ui();
      this.renderShop(); this.refreshTitle();
    }));
    $('shUps').querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const r = Shop.buyUp(b.dataset.up);
      if (r === 'bought') Sfx.buy(); else if (r === 'poor') this.nope(b);
      this.renderShop(); this.refreshTitle();
    }));
  },
  nope(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); },

  openMissions() {
    Missions.ensure();
    $('msList').innerHTML = Save.d.active.map(m => {
      const pr = Missions.progress(m);
      return `<div class="mission"><div class="mt"><span>${esc(Missions.text(m.k))}</span><b><i class="gem"></i>${Missions.reward(m.k)}</b></div>${pr === null ? '<p class="fine">En une seule partie, tous modes</p>' : `<div class="pb"><i style="width:${Math.round(pr * 100)}%"></i></div>`}</div>`;
    }).join('') || '<p>Toutes les missions sont accomplies. Bravo !</p>';
    $('sMissions').hidden = false;
  },
  openSettings() {
    const d = Save.d;
    this.syncSound();
    $('stStats').textContent = `${d.plays} partie${d.plays > 1 ? 's' : ''} · ${d.lit} étoiles rallumées · ${d.perfects} Parfaits · ${d.totalDust} poussières récoltées`;
    $('sSettings').hidden = false;
  },
};
