// ───────────────────────── En ligne (Supabase) ─────────────────────────
// Compte invité anonyme (ou Google), sauvegarde cloud, classement mondial du jour,
// duels en différé contre un fantôme, Constellations (guildes) avec événement hebdo et chat en direct.
// Actif seulement si online-config.json existe à côté du jeu ET si le joueur a accepté le jeu en ligne.
// Sinon tout reste local, comme avant.

const GUILD_TIERS = [
  { lit: 300, dust: 30, name: 'Lueur' },
  { lit: 1000, dust: 80, name: 'Éclat' },
  { lit: 3000, dust: 200, name: 'Supernova' },
];
// Filtre simple des grossièretés (masquées à l'affichage) ; chaque joueur peut aussi masquer un auteur.
const BAD_WORDS = /\b(connard\w*|connasse\w*|pute\w*|salop\w*|encul\w*|merde\w*|fdp|ntm|nique\w*|batard\w*|bâtard\w*|fuck\w*|shit\w*|bitch\w*|nazi\w*)\b/gi;
const clean = t => String(t).replace(BAD_WORDS, m => m[0] + '*'.repeat(m.length - 1));
const GUILD_COLORS = ['#ffd27a', '#ff8fb8', '#8dffd8', '#7fc4ff', '#c59bff', '#ff9f6b'];
const GUILD_MAX = 30;
const GUILD_ROLES = [
  { n: 'Étoile', ic: '✧', d: ': membre. Joue, discute et fait grandir l\'événement de la semaine.' },
  { n: 'Astre', ic: '✦', d: ': meneur (5 au plus). Accueille, modifie la devise et peut exclure une Étoile pour 24 h.' },
  { n: 'Étoile polaire', ic: '★', d: ': cheffe, une seule. Nomme les Astres, change la couleur et peut transmettre son rôle. Si elle part, l\'Astre le plus avancé prend le relais.' },
];

const Online = {
  sb: null, user: null, cfg: null, profile: null,
  state: 'unavailable',          // unavailable | off | connecting | on | error
  chan: null, chanGid: null, lastSend: 0, pushT: 0, busy: false,

  // ── Démarrage
  async boot() {
    if (!/^https?:$/.test(location.protocol)) return;
    // Invitation à une Constellation : ?c=<id>
    try {
      const q = new URLSearchParams(location.search), c = q.get('c');
      if (c && /^[0-9a-f-]{36}$/i.test(c)) { this.invite = c; q.delete('c'); }
      const am = q.get('ami');
      if (am && /^[0-9a-f]{6}$/i.test(am)) { this.friendCode = am.toUpperCase(); q.delete('ami'); }
      if (this.invite || this.friendCode) history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    } catch (e) { /* */ }
    try {
      const res = await fetch('online-config.json', { cache: 'no-store' });
      if (!res.ok) return;
      const c = await res.json();
      if (!c || !/^https:\/\/[^/]+$/.test(String(c.url || '').replace(/\/$/, '')) || !c.key) return;
      c.url = c.url.replace(/\/$/, '');
      this.cfg = c;
    } catch (e) { return; }
    this.state = 'off';
    // Retour d'une connexion Google : la session arrive dans l'URL
    const oauthBack = /[#&?](access_token|code)=/.test(location.href);
    if (Save.d.online === 1 || oauthBack) { Save.d.online = 1; this.connect(); }
    else if (!Save.d.online && Save.d.plays >= 2 && !this.invite) UI.askOnline();
    UI.refreshOnline();
    if (this.invite) setTimeout(() => { if (!UI.g || UI.g.state !== 'play') this.openGuild(); }, 600);
    else if (this.friendCode) setTimeout(() => this.addFriendLink(), 600);
  },

  loadLib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = 'vendor/supabase.js'; s.onload = ok; s.onerror = () => ko(new Error('lib'));
      document.head.appendChild(s);
    });
  },

  async connect() {
    if (!this.cfg || this.state === 'connecting') return;
    this.state = 'connecting'; UI.refreshOnline();
    try {
      if (!this.sb) {
        await this.loadLib();
        this.sb = window.supabase.createClient(this.cfg.url, this.cfg.key, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'orbiluce.auth' },
        });
        this.sb.auth.onAuthStateChange((ev, s) => {
          const prev = this.user && this.user.id;
          this.user = s ? s.user : null;
          if (s && prev && prev !== s.user.id) setTimeout(() => this.syncDown(true), 0);
          if (!$('sProfile').hidden) this.renderAccount();
        });
      }
      let { data: { session } } = await this.sb.auth.getSession();
      if (!session) {
        const { data, error } = await this.sb.auth.signInAnonymously();
        if (error) throw error;
        session = data.session;
      }
      this.user = session.user;
      if (/[#&?](access_token|code)=/.test(location.href)) history.replaceState(null, '', location.pathname);
      await this.syncDown(false);
      Board.remote = this.board();
      this.state = 'on';
      this.badges(true);
      if (Save.d.daily.date === todaySeed() && Save.d.daily.best > 0) Board.submit(Save.d.name, Save.d.daily.best);
    } catch (e) {
      console.warn('Orbiluce en ligne :', e && e.message);
      this.state = 'error';
    }
    UI.refreshOnline();
  },

  // Lien d'ami (?ami=CODE) : demande envoyée dès que le jeu en ligne est actif
  async addFriendLink() {
    if (this.state !== 'on') {
      if (Save.d.online !== 1 && this.state === 'off') { if (UI.askOnline(() => this.waitOn(() => this.addFriendLink()))) return; }
      if (this.state === 'connecting') return this.waitOn(() => this.addFriendLink());
      return;
    }
    const c = this.friendCode; this.friendCode = null; if (!c) return;
    const { data, error } = await this.sb.rpc('add_friend_code', { c });
    if (error) return;
    UI.toast(Contacts.addText(data && data.res, data && data.name));
    Contacts.open();
  },
  isGuest() { return !this.user || this.user.is_anonymous || !(this.user.identities || []).length; },
  uid() { return this.user && this.user.id; },

  // ── Sauvegarde cloud : la progression la plus avancée gagne (XP), puis on pousse l'état local
  async syncDown(force) {
    const uid = this.uid(); if (!uid) return;
    const { data, error } = await this.sb.from('saves').select('data').eq('user_id', uid).maybeSingle();
    if (error) throw error;
    if (data && data.data && (force || (data.data.xp | 0) > (Save.d.xp | 0))) this.applySave(data.data);
    const pr = await this.sb.from('profiles').select('*').eq('id', uid).maybeSingle();
    this.profile = pr.data || null;
    if (this.profile && 'duel_pts' in this.profile) Save.d.duelPts = this.profile.duel_pts;
    await this.pushNow();
  },
  applySave(s) {
    const keep = { sound: Save.d.sound, music: Save.d.music, vib: Save.d.vib, online: 1 };
    Object.assign(Save.d, s, keep);
    Save.write(); UI.refreshTitle();
    UI.toast('Progression récupérée depuis le cloud');
  },
  push() {
    if (this.state !== 'on') return;
    clearTimeout(this.pushT);
    this.pushT = setTimeout(() => this.pushNow().catch(() => {}), 2500);
  },
  async pushNow() {
    const uid = this.uid(); if (!uid) return;
    const now = new Date().toISOString(), L = levelInfo(Save.d.xp);
    await Promise.all([
      this.sb.from('saves').upsert({ user_id: uid, data: Save.d, updated_at: now }),
      this.sb.from('profiles').upsert(Object.assign({ id: uid, name: Save.d.name.slice(0, 16), level: L.level, updated_at: now }, this.profile && 'code' in this.profile ? {
        best: Save.d.best | 0, adv_stars: Object.values(Save.d.adv || {}).reduce((a, b) => a + (b | 0), 0), lit_total: Save.d.lit | 0, plays: Save.d.plays | 0, last_seen: now } : {})),
    ]);
  },
  profileChanged() { this.push(); },

  // ── Classement mondial du Défi du jour
  board() {
    const sb = this.sb, me = () => this.uid();
    return {
      label: 'Classement mondial : tous les joueurs d\'Orbiluce.',
      async top() {
        const { data, error } = await sb.from('scores').select('user_id,name,best').eq('day', todaySeed())
          .order('best', { ascending: false }).limit(10);
        if (error) throw error;
        return data.map(r => ({ id: r.user_id, name: r.name, score: r.best, me: r.user_id === me() }));
      },
      async submit(name, score) {
        const day = todaySeed();
        const { data } = await sb.from('scores').select('best,name').eq('user_id', me()).eq('day', day).maybeSingle();
        if (data && data.best >= score && data.name === name) return;
        await sb.from('scores').upsert({ user_id: me(), day, name: String(name).slice(0, 16),
          best: Math.max(score, data ? data.best : 0), updated_at: new Date().toISOString() });
      },
    };
  },

  // ── Après chaque partie : événement de Constellation, duel, sauvegarde
  afterRun(r, g) {
    if (this.state !== 'on') return;
    const sb = this.sb;
    (async () => {
      try {
        if (g.lit > 0 && this.profile && this.profile.guild_id) await sb.rpc('add_guild_lit', { n: g.lit, wk: weekKey() });
        if (r.mode === 'duel') {
          if (r.duel.id) {
            const res = await sb.rpc('finish_duel_ranked', { duel: r.duel.id, score: r.score });
            if (res.error) await sb.rpc('finish_duel', { duel: r.duel.id, score: r.score });   // serveur pas encore à jour
            else if (res.data) { Save.d.duelPts = res.data.after; if (this.profile) this.profile.duel_pts = res.data.after; UI.duelResult(res.data); }
          }
          else if (r.score > 0 && r.ghost.length > 5) {
            const row = { seed: g.seed, challenger: this.uid(), challenger_name: Save.d.name.slice(0, 16), c_score: r.score, c_ghost: r.ghost };
            if (r.duel.target) row.target = r.duel.target;
            const ins = await sb.from('duels').insert(row);
            if (ins.error && r.duel.target) UI.toast('Défi non envoyé : vous devez être amis.');
          }
        }
      } catch (e) { /* réseau */ }
      this.push();
    })();
  },

  // ── Pastilles de l'écran titre : défis relevés, messages non lus (vérifiés au plus toutes les 45 s)
  badges(force) {
    if (this.state !== 'on' || !this.user) { for (const id of ['tDuelDot', 'tGuildDot']) $(id).hidden = true; return; }
    if (!force && performance.now() - (this.badgeT || -1e9) < 45000) return this.paintBadges();
    this.badgeT = performance.now();
    (async () => {
      try {
        const d = Save.d, uid = this.uid();
        const dq = await this.sb.from('duels').select('id').eq('challenger', uid).eq('status', 'done').order('taken_at', { ascending: false }).limit(20);
        this.newDuels = (dq.data || []).filter(x => !d.dseen.includes(x.id)).length;
        this.newChat = 0;
        const gid = this.profile && this.profile.guild_id;
        if (gid) {
          const mq = await this.sb.from('messages').select('created_at,user_id').eq('guild_id', gid).neq('user_id', uid).order('created_at', { ascending: false }).limit(1);
          const m = (mq.data || [])[0];
          this.newChat = m && (!d.chatSeen || m.created_at > d.chatSeen) ? 1 : 0;
        }
        // Défis directs reçus d'un ami
        const tq = await this.sb.from('duels').select('id').eq('target', uid).eq('status', 'open').limit(20);
        this.directDuels = tq.error ? 0 : (tq.data || []).length;
      } catch (e) { /* réseau */ }
      this.paintBadges();
      Contacts.badges();
    })();
  },
  paintBadges() {
    $('tDuelDot').hidden = !this.newDuels && !this.directDuels;
    $('tDuel').textContent = this.directDuels ? `${this.directDuels} défi${this.directDuels > 1 ? 's' : ''} d'ami` : this.newDuels ? `${this.newDuels} défi${this.newDuels > 1 ? 's' : ''} relevé${this.newDuels > 1 ? 's' : ''}` : Save.d.duelPts !== null ? `${DUEL_TIERS[duelTier(Save.d.duelPts)].n} · ${Save.d.duelPts} pts` : 'contre un fantôme';
    $('tGuildDot').hidden = !this.newChat;
    $('tGuild').textContent = this.newChat ? 'nouveaux messages' : 'guilde et chat';
  },

  // ── Écrans
  needOnline(box, retry) {
    if (this.state === 'on') return false;
    const msg = this.state === 'unavailable' ? 'Le jeu en ligne n\'est pas disponible sur cette version.'
      : this.state === 'connecting' ? 'Connexion en cours…'
      : this.state === 'error' ? 'Connexion impossible pour le moment. Vérifiez le réseau.'
      : 'Activez le jeu en ligne pour défier les autres joueurs.';
    box.innerHTML = `<p class="fine">${esc(msg)}</p>` + (this.state === 'off' || this.state === 'error'
      ? '<button class="btn ghost small" id="bGoOnline">Activer le jeu en ligne</button>' : '');
    const b = box.querySelector('#bGoOnline');
    if (b) b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui();
      if (Save.d.online === 1) this.connect().then(retry);
      else UI.askOnline(() => this.waitOn(retry));
    });
    return true;
  },
  waitOn(fn) { let n = 0; const t = setInterval(() => { if (this.state === 'on' || ++n > 40) { clearInterval(t); fn(); } }, 250); },

  // Duels
  async openDuels() {
    if (Save.d.online !== 1 && this.state === 'off') { if (UI.askOnline(() => this.waitOn(() => this.openDuels()))) return; }
    $('sDuel').hidden = false;
    const box = $('duBody'), d = Save.d;
    $('bDuelGo').hidden = this.state !== 'on';
    if (this.needOnline(box, () => this.openDuels())) return;
    box.innerHTML = `<ul class="stats"><li><b>${d.duelW}</b><span>victoires</span></li><li><b>${d.duelL}</b><span>défaites</span></li></ul><p class="fine">Chargement…</p>`;
    const uid = this.uid();
    const [me, top, mine, taken, direct] = await Promise.all([
      this.sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
      this.sb.from('profiles').select('id,name,duel_pts').gt('duel_pts', 0).order('duel_pts', { ascending: false }).limit(10),
      this.sb.from('duels').select('id,c_score,o_score,opponent_name,status,created_at').eq('challenger', uid).order('created_at', { ascending: false }).limit(6),
      this.sb.from('duels').select('id,c_score,o_score,challenger_name,status').eq('opponent', uid).eq('status', 'done').order('taken_at', { ascending: false }).limit(6),
      this.sb.from('duels').select('id,c_score,challenger,challenger_name,created_at').eq('target', uid).eq('status', 'open').order('created_at', { ascending: false }).limit(10),
    ]);
    // Récompense des défis envoyés qui ont été relevés
    let gained = 0;
    for (const x of mine.data || []) {
      if (x.status === 'done' && !d.dseen.includes(x.id)) {
        d.dseen.push(x.id); const win = x.c_score >= x.o_score; gained += win ? 20 : 3;
        if (win) d.duelW++; else d.duelL++;
      }
    }
    this.newDuels = 0; this.paintBadges();
    if (gained) { d.dseen = d.dseen.slice(-60); d.dust += gained; Save.write(); UI.toast(`Défis relevés : +${gained} poussières`); UI.refreshTitle(); }
    const row = (who, me, them, st) => `<li class="${st === 'win' ? 'me' : ''}"><span class="nm">${esc(clean(who))}</span><span class="fine">${st === 'wait' ? 'en attente' : st === 'win' ? 'gagné' : 'perdu'}</span><b>${me}${them === null ? '' : ' / ' + them}</b></li>`;
    const sent = (mine.data || []).map(x => x.status === 'done' ? row(x.opponent_name || '?', x.c_score, x.o_score, x.c_score >= x.o_score ? 'win' : 'lose')
      : row(x.status === 'taken' ? (x.opponent_name || 'Un joueur') + ' joue…' : 'Personne encore', x.c_score, null, 'wait'));
    const got = (taken.data || []).map(x => row(x.challenger_name, x.o_score, x.c_score, x.o_score > x.c_score ? 'win' : 'lose'));
    const ranked = !!(me.data && 'duel_pts' in me.data);
    if (ranked) { this.profile = Object.assign(this.profile || {}, me.data); d.duelPts = me.data.duel_pts; Save.write(); this.paintBadges(); }
    const pts = d.duelPts || 0, ti = duelTier(pts), T = DUEL_TIERS[ti], nx = DUEL_TIERS[ti + 1];
    const W = ranked ? me.data.duel_w : d.duelW, L = ranked ? me.data.duel_l : d.duelL;
    box.innerHTML = (ranked ? `<div class="drank" style="--c:${T.c};--c2:${T.c2}">${rankBadge(pts, 'big')}<div><p class="dname">${T.n}</p><p class="fine">${pts} points de duel</p></div></div>`
        + `<div class="nl"><span>${nx ? `Prochain rang : ${nx.n}` : 'Rang le plus haut atteint'}</span><span>${nx ? `${nx.p - pts} pts` : '✦'}</span></div>`
        + `<div class="pb"><i style="width:${nx ? Math.round(clamp((pts - T.p) / (nx.p - T.p), 0, 1) * 100) : 100}%;background:linear-gradient(90deg,${T.c2},${T.c})"></i></div>`
        + `<div class="dladder">${DUEL_TIERS.map((x, i) => `<span class="${i === ti ? 'on' : i < ti ? 'done' : ''}" title="${x.n} · ${x.p} pts">${rankBadge(x.p)}</span>`).join('')}</div>`
        + `<button class="linkb" data-dhelp>Comment ça marche ?</button><p class="fine dhelp" hidden>Victoire : +30 points (+10 contre un rang supérieur). Défaite : -15 (-8 seulement contre un rang supérieur). Un rang atteint est protégé : vous ne redescendez jamais en dessous. Les adversaires sont choisis parmi les joueurs de niveau proche.</p>` : '')
      + ((direct.data || []).length ? `<h3>Défis de vos amis</h3><ol class="board">${direct.data.map(x => `<li class="me"><span class="nm">${esc(clean(x.challenger_name))}<small>score à battre : ${x.c_score}</small></span><button class="btn primary small" data-take="${x.id}">Relever</button></li>`).join('')}</ol>` : '')
      + `<ul class="stats"><li><b>${W}</b><span>victoires</span></li><li><b>${L}</b><span>défaites</span></li></ul>`
      + (ranked ? `<h3>Meilleurs duellistes</h3><ol class="board">${(top.data || []).map((x, i) => `<li class="${x.id === uid ? 'me' : ''} tap" data-person="${x.id}"><span class="rk">${i + 1}</span>${rankBadge(x.duel_pts)}<span class="nm">${esc(clean(x.name))}</span><b>${x.duel_pts}</b></li>`).join('') || '<li class="fine">Personne encore. Soyez le premier !</li>'}</ol>` : '')
      + `<h3>Mes défis envoyés</h3><ol class="board">${sent.join('') || '<li class="fine">Aucun pour l\'instant.</li>'}</ol>`
      + `<h3>Duels relevés</h3><ol class="board">${got.join('') || '<li class="fine">Aucun pour l\'instant.</li>'}</ol>`;
    box.querySelectorAll('[data-take]').forEach(b => b.addEventListener('click', async e => {
      e.stopPropagation(); Sfx.ui();
      const { data } = await this.sb.rpc('take_duel_id', { duel: b.dataset.take });
      if (!data || !data.id) { UI.toast('Ce défi n\'est plus disponible.'); return this.openDuels(); }
      this.directDuels = Math.max(0, (this.directDuels || 1) - 1); this.paintBadges();
      UI.closeOverlays(); UI.start('duel', { seed: data.seed, ghost: data.c_ghost, oppName: data.challenger_name, oppScore: data.c_score, id: data.id });
    }));
    const hb = box.querySelector('[data-dhelp]');
    if (hb) hb.addEventListener('click', e => { e.stopPropagation(); const p = hb.nextElementSibling; p.hidden = !p.hidden; });
  },
  async findDuel() {
    if (this.state !== 'on' || this.busy) { if (this.state !== 'on') UI.start('duel', { seed: (Math.random() * 4294967296) >>> 0, id: null }); return; }
    this.busy = true;
    let duel = null;
    try {
      const { data } = await this.sb.rpc('take_duel');
      if (data && data.id) duel = data;
    } catch (e) { /* aucun duel */ }
    this.busy = false;
    UI.closeOverlays();
    if (duel) UI.start('duel', { seed: duel.seed, ghost: duel.c_ghost, oppName: duel.challenger_name, oppScore: duel.c_score, id: duel.id });
    else { UI.start('duel', { seed: (Math.random() * 4294967296) >>> 0, id: null }); UI.toast('Personne à défier : votre partie devient un défi'); }
  },

  // Constellations
  // Rangs : 2 Étoile polaire (cheffe), 1 Astre (meneur), 0 Étoile (membre). Les droits sont vérifiés côté serveur.
  async openGuild() {
    if (Save.d.online !== 1 && this.state === 'off') { if (UI.askOnline(() => this.waitOn(() => this.openGuild()))) return; }
    $('sGuild').hidden = false;
    const box = $('guBody');
    $('guTitle').textContent = 'Constellations';
    if (this.needOnline(box, () => this.openGuild())) return;
    box.innerHTML = '<p class="fine">Chargement…</p>';
    const pr = await this.sb.from('profiles').select('*').eq('id', this.uid()).maybeSingle();
    this.profile = pr.data || this.profile;
    this.gv2 = !!(this.profile && 'guild_role' in this.profile);
    const gid = this.profile && this.profile.guild_id;
    if (gid) return this.renderGuild(gid);
    this.renderGuildList();
  },
  async renderGuildList() {
    const box = $('guBody'), wk = weekKey();
    const [gs, st, mb] = await Promise.all([
      this.sb.from('guilds').select('*').order('created_at', { ascending: false }).limit(30),
      this.sb.from('guild_stats').select('guild_id,lit').eq('week', wk),
      this.sb.from('profiles').select('guild_id').not('guild_id', 'is', null).limit(1000),
    ]);
    const lit = {}, cnt = {};
    for (const x of st.data || []) lit[x.guild_id] = x.lit;
    for (const x of mb.data || []) cnt[x.guild_id] = (cnt[x.guild_id] || 0) + 1;
    const list = (gs.data || []).sort((a, b) => (lit[b.id] || 0) - (lit[a.id] || 0));
    const inv = this.invite && list.find(g => g.id === this.invite);
    if (inv) list.splice(list.indexOf(inv), 1);
    box.innerHTML = (inv ? `<div class="ginvite"><p>Vous êtes invité dans la Constellation</p><p class="gname"><span class="gdot" style="background:${esc(inv.color)};color:${esc(inv.color)}"></span><b>${esc(clean(inv.name))}</b></p>${inv.motto ? `<p class="fine">« ${esc(clean(inv.motto))} »</p>` : ''}<button class="btn primary" data-join="${inv.id}">Rejoindre</button></div>` : '')
      + `<div class="ghelp"><p>Une <b>Constellation</b>, c'est une équipe de 30 joueurs au plus. Ensemble, vous rallumez des étoiles pour l'événement de la semaine (chaque palier rapporte des poussières à tous) et vous discutez en direct.</p>${this.rolesHelp()}</div>`
      + `<h3>Constellations de la semaine</h3><ol class="board glist">${list.map(g => {
        const n = cnt[g.id] || 0, full = n >= GUILD_MAX;
        return `<li><span class="gdot" style="background:${esc(g.color)};color:${esc(g.color)}"></span><span class="nm"><b>${esc(clean(g.name))}</b>${g.motto ? `<small>« ${esc(clean(g.motto))} »</small>` : ''}<small>${n}/${GUILD_MAX} membres · ${lit[g.id] || 0} ★ cette semaine</small></span><button class="btn ghost small" data-join="${g.id}" ${full ? 'disabled' : ''}>${full ? 'Complète' : 'Rejoindre'}</button></li>`;
      }).join('') || '<li class="fine">Aucune Constellation. Fondez la première !</li>'}</ol>`
      + `<h3>Fonder une Constellation</h3><p class="fine">Vous en deviendrez l'Étoile polaire.</p><div class="pf gnew"><input id="gName" maxlength="20" placeholder="Nom (3 à 20 lettres)" autocomplete="off" spellcheck="false"></div>`
      + `<div class="swatches">${GUILD_COLORS.map((c, i) => `<button class="sw${i ? '' : ' on'}" data-col="${c}" style="background:${c}" aria-label="Couleur ${i + 1}"></button>`).join('')}</div>`
      + `<button class="btn primary" id="bGCreate">Fonder</button><p class="fine" id="gErr"></p>`;
    let col = GUILD_COLORS[0];
    box.querySelectorAll('[data-col]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); col = b.dataset.col; box.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b));
    }));
    box.querySelectorAll('[data-join]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); this.joinGuild(b.dataset.join); }));
    this.bindHelp(box);
    const inp = $('gName'); inp.addEventListener('keydown', e => e.stopPropagation());
    $('bGCreate').addEventListener('click', async e => {
      e.stopPropagation();
      const name = inp.value.replace(/[<>]/g, '').trim();
      if (name.length < 3) { $('gErr').textContent = 'Le nom doit faire au moins 3 lettres.'; return; }
      let id = null, error = null;
      if (this.gv2) ({ data: id, error } = await this.sb.rpc('create_guild', { n: name, c: col }));
      else { const r = await this.sb.from('guilds').insert({ name, color: col, created_by: this.uid() }).select('id').single(); error = r.error; id = r.data && r.data.id; }
      if (error || !id) { $('gErr').textContent = error && /duplicate|unique/i.test(error.message) ? 'Ce nom est déjà pris.' : 'Création impossible pour le moment.'; return; }
      Sfx.buy();
      if (this.gv2) { this.setMyGuild(id, 2); this.renderGuild(id); } else this.joinGuild(id);
    });
  },
  rolesHelp() {
    return `<button class="linkb" data-help>Qui fait quoi ?</button><ul class="roles" hidden>${[2, 1, 0].map(r => `<li><i class="rk r${r}">${GUILD_ROLES[r].ic}</i><b>${GUILD_ROLES[r].n}</b> ${GUILD_ROLES[r].d}</li>`).join('')}</ul>`;
  },
  bindHelp(box) {
    const b = box.querySelector('[data-help]');
    if (b) b.addEventListener('click', e => { e.stopPropagation(); const u = b.nextElementSibling; u.hidden = !u.hidden; b.textContent = u.hidden ? 'Qui fait quoi ?' : 'Masquer les rangs'; });
  },
  setMyGuild(gid, role = 0) {
    if (!this.profile) this.profile = {};
    this.profile.guild_id = gid; this.profile.guild_role = role;
  },
  async joinGuild(gid) {
    if (gid === this.invite) this.invite = null;
    if (this.gv2) {
      const { data, error } = await this.sb.rpc('join_guild', { g: gid });
      if (error || data !== 'ok') {
        UI.toast(data === 'kicked' ? 'Vous avez été exclu de cette Constellation (24 h).' : data === 'full' ? 'Cette Constellation est complète.' : data === 'gone' ? "Cette Constellation s'est éteinte." : 'Impossible de rejoindre pour le moment.');
        return this.renderGuildList();
      }
    } else await this.sb.from('profiles').update({ guild_id: gid }).eq('id', this.uid());
    this.setMyGuild(gid, 0);
    this.renderGuild(gid);
  },
  async leaveGuild() {
    if (this.gv2) await this.sb.rpc('leave_guild');
    else await this.sb.from('profiles').update({ guild_id: null }).eq('id', this.uid());
    this.setMyGuild(null, 0);
    this.unsub(); this.renderGuildList();
  },
  async renderGuild(gid) {
    const box = $('guBody'), wk = weekKey(), d = Save.d, me = this.uid();
    const [g, st, mem, msgs] = await Promise.all([
      this.sb.from('guilds').select('*').eq('id', gid).maybeSingle(),
      this.sb.from('guild_stats').select('lit').eq('guild_id', gid).eq('week', wk).maybeSingle(),
      this.sb.from('profiles').select('*').eq('guild_id', gid).limit(GUILD_MAX + 5),
      this.sb.from('messages').select('id,user_id,name,body,created_at').eq('guild_id', gid).order('created_at', { ascending: false }).limit(40),
    ]);
    if (!g.data) { this.setMyGuild(null, 0); return this.renderGuildList(); }
    const G = g.data, lit = (st.data && st.data.lit) || 0;
    // Rang de chacun (avant la migration du serveur : la fondatrice est l'Étoile polaire)
    const members = (mem.data || []).map(m => Object.assign({}, m, { r: this.gv2 ? (m.guild_role | 0) : (m.id === G.created_by ? 2 : 0), w: m.week_key === wk ? (m.week_lit | 0) : 0 }));
    members.sort((a, b) => b.r - a.r || b.w - a.w || b.level - a.level);
    if (!members.some(m => m.id === me)) { this.setMyGuild(null, 0); UI.toast("Vous ne faites plus partie de cette Constellation."); return this.renderGuildList(); }
    this.gRoles = {}; this.gEcho = {}; for (const m of members) { this.gRoles[m.id] = m.r; if (m.is_echo) this.gEcho[m.id] = 1; }
    const myR = this.gRoles[me] || 0; this.setMyGuild(gid, myR);
    // Paliers de l'événement : récompense une fois par semaine et par joueur
    if (d.gw.week !== wk) d.gw = { week: wk, claimed: [] };
    let gain = 0;
    for (const t of GUILD_TIERS) if (lit >= t.lit && !d.gw.claimed.includes(t.lit)) { d.gw.claimed.push(t.lit); d.dust += t.dust; gain += t.dust; }
    if (gain) { Save.write(); Sfx.buy(); UI.toast(`Événement de Constellation : +${gain} poussières`); UI.refreshTitle(); }
    const next = GUILD_TIERS.find(t => lit < t.lit), top = next ? next.lit : GUILD_TIERS[GUILD_TIERS.length - 1].lit;
    const R = GUILD_ROLES[myR], tab = this.gTab || 'event';
    $('guTitle').innerHTML = `<span class="gdot" style="background:${esc(G.color)};color:${esc(G.color)}"></span>${esc(G.name)}`;
    const canEdit = this.gv2 && myR >= 1;
    let invG = null;
    if (this.invite && this.invite !== gid) { const r = await this.sb.from('guilds').select('*').eq('id', this.invite).maybeSingle(); invG = r.data; if (!invG) this.invite = null; }
    else if (this.invite === gid) this.invite = null;
    box.innerHTML = (invG ? `<div class="ginvite"><p>Invitation : <b>${esc(clean(invG.name))}</b></p><p class="fine">Rejoindre cette Constellation vous fera quitter ${esc(G.name)}.</p><div class="row two"><button class="btn primary small" data-inv="yes">Rejoindre</button><button class="btn ghost small" data-inv="no">Rester</button></div></div>` : '')
      + `<div class="ghead"><p class="motto">${G.motto ? `« ${esc(clean(G.motto))} »` : '<span class="fine">Pas encore de devise.</span>'}</p>`
      + `<p class="myrank">Votre rang : <i class="rk r${myR}">${R.ic}</i><b>${R.n}</b> · ${members.length}/${GUILD_MAX} membres</p>`
      + (canEdit ? `<div class="gedit" hidden><div class="pf gnew"><input id="gMotto" maxlength="80" placeholder="Devise (80 caractères)" value="${esc(G.motto || '')}" autocomplete="off"></div>`
        + (myR === 2 ? `<div class="swatches">${GUILD_COLORS.map(c => `<button class="sw${c === G.color ? ' on' : ''}" data-col="${c}" style="background:${c}" aria-label="Couleur"></button>`).join('')}</div>` : '')
        + `<button class="btn primary small" id="bGInfo">Enregistrer</button></div><button class="linkb" id="bGEdit">Modifier la devise${myR === 2 ? ' et la couleur' : ''}</button> · ` : '')
      + this.rolesHelp() + `<button class="btn ghost small ginv" id="bGInvite">Inviter des amis</button></div>`
      + `<div class="tabs" role="tablist">${[['event', 'Événement'], ['chat', 'Discussion'], ['members', 'Membres']].map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${n}</button>`).join('')}</div>`
      + `<div data-pane="event"${tab === 'event' ? '' : ' hidden'}><h3>Nuit des Constellations</h3><p class="fine">Rallumez des étoiles ensemble cette semaine, dans tous les modes. Chaque palier rapporte des poussières à tous les membres.</p>`
      + `<div class="nl"><span>${lit} étoiles rallumées</span><span>${next ? `prochain palier : ${next.lit}` : 'tous les paliers atteints'}</span></div><div class="pb"><i style="width:${Math.round(clamp(lit / top, 0, 1) * 100)}%"></i></div>`
      + `<div class="gtiers">${GUILD_TIERS.map(t => `<span class="${lit >= t.lit ? 'on' : ''}">${t.name} · ${t.lit} ★ · <i class="gem"></i>${t.dust}</span>`).join('')}</div>`
      + `<h3>Meilleurs contributeurs</h3><ol class="board">${members.filter(m => m.w > 0).sort((a, b) => b.w - a.w).slice(0, 5).map((m, i) => `<li class="${m.id === me ? 'me' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(clean(m.name))}</span><b>${m.w} ★</b></li>`).join('') || '<li class="fine">Personne encore cette semaine. Lancez une partie !</li>'}</ol></div>`
      + `<div data-pane="chat"${tab === 'chat' ? '' : ' hidden'}><div class="chat" id="gChat"></div>`
      + `<p class="fine">Restez bienveillant. Touchez deux fois le message d'un joueur pour le masquer.</p>`
      + `<form class="chatin" id="gForm"><input id="gMsg" maxlength="200" placeholder="Écrire à la Constellation…" autocomplete="off"><button class="btn primary small">Envoyer</button></form></div>`
      + `<div data-pane="members"${tab === 'members' ? '' : ' hidden'}>${[2, 1, 0].map(r => {
        const L = members.filter(m => m.r === r); if (!L.length) return '';
        return `<h3><i class="rk r${r}">${GUILD_ROLES[r].ic}</i> ${r === 0 ? 'Étoiles' : r === 1 ? 'Astres' : 'Étoile polaire'}</h3><ol class="board gmem">${L.map(m => this.memberRow(m, myR, me)).join('')}</ol>`;
      }).join('')}<p class="fine" id="gMemMsg"></p>`
      + `<button class="btn ghost small" id="bGLeave">Quitter la Constellation</button></div>`;
    box.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui(); this.gTab = b.dataset.tab;
      box.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
      box.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.tab; });
      if (b.dataset.tab === 'chat') { const c = $('gChat'); c.scrollTop = c.scrollHeight; }
    }));
    this.bindHelp(box);
    box.querySelectorAll('[data-inv]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui(); const id = invG.id; this.invite = null;
      if (b.dataset.inv === 'yes') this.joinGuild(id); else this.renderGuild(gid);
    }));
    $('bGInvite').addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); UI.shareText(`Rejoins ma Constellation « ${G.name} » sur Orbiluce ✦`, shareUrl('?c=' + gid), $('bGInvite')); });
    if (canEdit) {
      let col = G.color;
      $('bGEdit').addEventListener('click', e => { e.stopPropagation(); box.querySelector('.gedit').hidden = false; $('bGEdit').hidden = true; $('gMotto').focus(); });
      box.querySelectorAll('.gedit [data-col]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); col = b.dataset.col; box.querySelectorAll('.gedit .sw').forEach(x => x.classList.toggle('on', x === b)); }));
      $('gMotto').addEventListener('keydown', e => e.stopPropagation());
      $('bGInfo').addEventListener('click', async e => {
        e.stopPropagation();
        const { data } = await this.sb.rpc('set_guild_info', { m: $('gMotto').value.replace(/[<>]/g, '').trim().slice(0, 80), c: col });
        UI.toast(data === 'ok' ? 'Constellation mise à jour' : 'Modification refusée'); this.renderGuild(gid);
      });
    }
    // Actions sur les membres (selon le rang)
    box.querySelectorAll('[data-more]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui(); const row = b.closest('li').querySelector('.gact'); row.hidden = !row.hidden;
    }));
    box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async e => {
      e.stopPropagation();
      const [act, uid] = b.dataset.act.split(':');
      if ((act === 'kick' || act === 'lead') && !b.dataset.arm) { b.dataset.arm = 1; b.classList.add('arm'); b.textContent = act === 'kick' ? 'Confirmer l\'exclusion' : 'Confirmer la passation'; return; }
      const r = act === 'kick' ? await this.sb.rpc('kick_member', { target: uid }) : await this.sb.rpc('set_role', { target: uid, r: { up: 1, down: 0, lead: 2 }[act] });
      const msg = { ok: { kick: 'Membre exclu pour 24 h', up: 'Nouvel Astre nommé', down: 'Redevenu Étoile', lead: 'Vous avez transmis le rôle d\'Étoile polaire' }[act], max: '5 Astres au plus par Constellation.' }[r.data] || 'Action refusée';
      UI.toast(msg); if (r.data === 'ok') Sfx.buy(); this.renderGuild(gid);
    }));
    const chat = $('gChat');
    chat.innerHTML = ''; this.msgCache = [];
    d.chatSeen = new Date().toISOString(); Save.write(); this.newChat = 0; this.paintBadges();
    for (const m of (msgs.data || []).reverse()) this.addMsg(m);
    const inp = $('gMsg'); inp.addEventListener('keydown', e => e.stopPropagation());
    $('gForm').addEventListener('submit', async e => {
      e.preventDefault(); e.stopPropagation();
      const body = inp.value.trim().slice(0, 200);
      if (!body || performance.now() - this.lastSend < 1500) return;
      this.lastSend = performance.now(); inp.value = '';
      const { data, error } = await this.sb.from('messages').insert({ guild_id: gid, user_id: me, name: Save.d.name.slice(0, 16), body }).select().single();
      if (error) UI.toast('Message non envoyé'); else this.addMsg(data);
    });
    const lv = $('bGLeave');
    lv.addEventListener('click', e => {
      e.stopPropagation(); Sfx.ui();
      if (!lv.dataset.arm) {
        lv.dataset.arm = 1;
        lv.textContent = myR === 2 && members.length > 1 ? 'Confirmer : votre rôle passera à un Astre' : members.length === 1 ? 'Confirmer : la Constellation s\'éteindra' : 'Confirmer : quitter';
        return;
      }
      this.leaveGuild();
    });
    this.sub(gid);
  },
  memberRow(m, myR, me) {
    const acts = [];
    if (this.gv2 && m.id !== me && m.r < myR) {
      if (myR === 2 && m.r === 0) acts.push(['up', 'Nommer Astre']);
      if (myR === 2 && m.r === 1) acts.push(['down', 'Redevenir Étoile'], ['lead', 'Transmettre Étoile polaire']);
      acts.push(['kick', 'Exclure 24 h']);
    }
    return `<li class="${m.id === me ? 'me' : ''}"><span class="nm tap" data-person="${m.id}">${esc(clean(m.name))}${echoTag(m)}${m.id === me ? ' <em class="you">(vous)</em>' : ''}<small>niv. ${m.level} · ${m.w} ★ cette semaine</small></span>`
      + (acts.length ? `<button class="btn ghost small more" data-more aria-label="Actions">⋯</button><div class="gact" hidden>${acts.map(([a, n]) => `<button class="btn ghost small${a === 'kick' ? ' danger' : ''}" data-act="${a}:${m.id}">${n}</button>`).join('')}</div>` : '')
      + `</li>`;
  },
  addMsg(m) {
    const chat = $('gChat'); if (!chat || chat.querySelector(`[data-id="${m.id}"]`)) return;
    this.msgCache = this.msgCache || []; if (!this.msgCache.some(x => x.id === m.id)) this.msgCache = [...this.msgCache.slice(-80), m];
    const el = document.createElement('p'), mine = m.user_id === this.uid(), muted = (Save.d.muted || []).includes(m.user_id);
    el.dataset.id = m.id; el.dataset.uid = m.user_id; el.className = mine ? 'mine' : muted ? 'muted' : '';
    const rk = (this.gRoles || {})[m.user_id] | 0;
    el.innerHTML = muted ? `<i>Message masqué</i>` : `${rk ? `<i class="rk r${rk}" title="${GUILD_ROLES[rk].n}">${GUILD_ROLES[rk].ic}</i>` : ''}<b>${esc(clean(m.name))}</b>${(this.gEcho || {})[m.user_id] ? echoTag({ is_echo: 1 }) : ''} ${esc(clean(m.body))}`;
    if (!mine) el.addEventListener('click', e => {
      e.stopPropagation();
      const L = Save.d.muted = Save.d.muted || [], i = L.indexOf(m.user_id);
      if (i < 0) { if (!el.dataset.arm) { el.dataset.arm = 1; el.classList.add('arm'); UI.toast('Touchez encore pour masquer ce joueur'); return; } L.push(m.user_id); UI.toast('Joueur masqué'); }
      else { L.splice(i, 1); UI.toast('Joueur de nouveau visible'); }
      Save.d.muted = L.slice(-100); Save.write();
      chat.querySelectorAll(`[data-uid="${m.user_id}"]`).forEach(x => x.remove());
      for (const x of this.msgCache || []) if (x.user_id === m.user_id) this.addMsg(x);
    });
    chat.appendChild(el); chat.scrollTop = chat.scrollHeight;
  },
  sub(gid) {
    if (this.chan && this.chanGid === gid) return;
    this.unsub();
    this.chanGid = gid;
    this.chan = this.sb.channel('guild-' + gid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `guild_id=eq.${gid}` }, p => this.addMsg(p.new))
      .subscribe();
  },
  unsub() { if (this.chan) { try { this.sb.removeChannel(this.chan); } catch (e) { /* */ } } this.chan = null; this.chanGid = null; },
  onClose() { if (this.chan) { Save.d.chatSeen = new Date().toISOString(); Save.write(); } this.unsub(); },

  // ── Compte (écran Profil)
  renderAccount() {
    const box = $('pAcct'); if (!box) return;
    const st = this.state, d = Save.d;
    if (st === 'unavailable') { box.innerHTML = '<p class="fine">Version hors ligne : la progression reste sur cet appareil.</p>'; return; }
    if (st !== 'on') {
      box.innerHTML = `<p class="fine">${st === 'connecting' ? 'Connexion…' : st === 'error' ? 'Connexion impossible pour le moment.' : 'Hors ligne : la progression reste sur cet appareil.'}</p>`
        + (st === 'connecting' ? '' : '<button class="btn ghost small" id="bAcOn">Activer le jeu en ligne</button>')
        + '<p class="fine"><a href="confidentialite.html" target="_blank" rel="noopener">Confidentialité</a></p>';
      const b = $('bAcOn');
      if (b) b.addEventListener('click', e => { e.stopPropagation(); if (d.online === 1) this.connect().then(() => this.renderAccount()); else UI.askOnline(() => this.waitOn(() => this.renderAccount())); });
      return;
    }
    const guest = this.isGuest(), google = !!(this.cfg && this.cfg.google);
    const ident = guest ? 'Compte invité : sauvegardé en ligne sur cet appareil.' : `Connecté avec Google${this.user.email ? ' (' + esc(this.user.email.replace(/^(.).*(@.*)$/, '$1…$2')) + ')' : ''}.`;
    box.innerHTML = `<p class="fine">${ident}</p>`
      + (guest && google ? '<button class="btn primary small" id="bAcLink">Sauvegarder avec Google</button><button class="btn ghost small" id="bAcGoogle">J\'ai déjà un compte Google Orbiluce</button>' : '')
      + (guest ? `<div class="up"><div><b>Code de récupération</b><span>${d.rc ? `Votre code : <b class="code">${esc(d.rc)}</b>. Notez-le : il permet de retrouver votre progression sur un autre appareil.` : 'Un code à noter pour retrouver votre progression ailleurs.'}</span></div><button class="btn ghost small" id="bAcCode">${d.rc ? 'Nouveau' : 'Créer'}</button></div>` : '')
      + `<div class="pf gnew"><input id="acCode" maxlength="11" placeholder="Restaurer avec un code" autocomplete="off" spellcheck="false"></div><button class="btn ghost small" id="bAcClaim">Restaurer</button>`
      + `<p class="fine" id="acMsg"></p>`
      + `<p class="fine"><a href="confidentialite.html" target="_blank" rel="noopener">Confidentialité</a> · <button class="linkb" id="bAcDel">Supprimer mon compte en ligne</button></p>`;
    const on = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); fn(b); }); };
    const back = location.origin + location.pathname;
    on('bAcLink', async () => {
      const { error } = await this.sb.auth.linkIdentity({ provider: 'google', options: { redirectTo: back } });
      if (error) $('acMsg').textContent = 'Liaison impossible. Si ce compte Google est déjà utilisé, choisissez « J\'ai déjà un compte ».';
    });
    on('bAcGoogle', async () => { await this.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } }); });
    on('bAcCode', async () => {
      const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = new Uint32Array(10); crypto.getRandomValues(r);
      const raw = Array.from(r, x => A[x % A.length]).join(''), code = raw.slice(0, 5) + '-' + raw.slice(5);
      const { error } = await this.sb.rpc('set_recovery', { code });
      if (error) { $('acMsg').textContent = 'Création du code impossible pour le moment.'; return; }
      d.rc = code; Save.write(); this.renderAccount();
    });
    const ci = $('acCode'); ci.addEventListener('keydown', e => e.stopPropagation());
    on('bAcClaim', async () => {
      const raw = ci.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (raw.length !== 10) { $('acMsg').textContent = 'Le code fait 10 caractères (XXXXX-XXXXX).'; return; }
      const { data, error } = await this.sb.rpc('claim_recovery', { code: raw.slice(0, 5) + '-' + raw.slice(5) });
      if (error || !data) { $('acMsg').textContent = 'Code inconnu.'; return; }
      this.applySave(data); d.rc = ''; Save.write();
      const pr = await this.sb.from('profiles').select('*').eq('id', this.uid()).maybeSingle(); this.profile = pr.data;
      UI.openProfile();
    });
    on('bAcDel', async b => {
      if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Confirmer : supprimer définitivement le compte en ligne'; return; }
      await this.sb.rpc('delete_me');
      await this.sb.auth.signOut();
      d.online = -1; d.rc = ''; Save.write();
      this.user = null; this.profile = null; Board.remote = null; this.state = 'off';
      UI.refreshOnline(); this.renderAccount();
      UI.toast('Compte en ligne supprimé. La progression reste sur cet appareil.');
    });
  },
};

// Chaque écriture locale est aussi poussée dans le cloud (regroupée, 2,5 s)
{ const w0 = Save.write; Save.write = () => { w0(); Online.push(); }; }
