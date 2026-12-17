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

const Online = {
  sb: null, user: null, cfg: null, profile: null,
  state: 'unavailable',          // unavailable | off | connecting | on | error
  chan: null, chanGid: null, lastSend: 0, pushT: 0, busy: false,

  // ── Démarrage
  async boot() {
    if (!/^https?:$/.test(location.protocol)) return;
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
    else if (!Save.d.online && Save.d.plays >= 2) UI.askOnline();
    UI.refreshOnline();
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
      this.sb.from('profiles').upsert({ id: uid, name: Save.d.name.slice(0, 16), level: L.level, updated_at: now }),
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
        return data.map(r => ({ name: r.name, score: r.best, me: r.user_id === me() }));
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
          if (r.duel.id) await sb.rpc('finish_duel', { duel: r.duel.id, score: r.score });
          else if (r.score > 0 && r.ghost.length > 5) {
            await sb.from('duels').insert({ seed: g.seed, challenger: this.uid(), challenger_name: Save.d.name.slice(0, 16),
              c_score: r.score, c_ghost: r.ghost });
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
      } catch (e) { /* réseau */ }
      this.paintBadges();
    })();
  },
  paintBadges() {
    $('tDuelDot').hidden = !this.newDuels;
    $('tDuel').textContent = this.newDuels ? `${this.newDuels} défi${this.newDuels > 1 ? 's' : ''} relevé${this.newDuels > 1 ? 's' : ''}` : 'contre un fantôme';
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
    const [mine, taken] = await Promise.all([
      this.sb.from('duels').select('id,c_score,o_score,opponent_name,status,created_at').eq('challenger', uid).order('created_at', { ascending: false }).limit(6),
      this.sb.from('duels').select('id,c_score,o_score,challenger_name,status').eq('opponent', uid).eq('status', 'done').order('taken_at', { ascending: false }).limit(6),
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
    box.innerHTML = `<ul class="stats"><li><b>${d.duelW}</b><span>victoires</span></li><li><b>${d.duelL}</b><span>défaites</span></li></ul>`
      + `<h3>Mes défis envoyés</h3><ol class="board">${sent.join('') || '<li class="fine">Aucun pour l\'instant.</li>'}</ol>`
      + `<h3>Duels relevés</h3><ol class="board">${got.join('') || '<li class="fine">Aucun pour l\'instant.</li>'}</ol>`;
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
  async openGuild() {
    if (Save.d.online !== 1 && this.state === 'off') { if (UI.askOnline(() => this.waitOn(() => this.openGuild()))) return; }
    $('sGuild').hidden = false;
    const box = $('guBody');
    $('guTitle').textContent = 'Constellations';
    if (this.needOnline(box, () => this.openGuild())) return;
    box.innerHTML = '<p class="fine">Chargement…</p>';
    const pr = await this.sb.from('profiles').select('*').eq('id', this.uid()).maybeSingle();
    this.profile = pr.data || this.profile;
    const gid = this.profile && this.profile.guild_id;
    if (gid) return this.renderGuild(gid);
    this.renderGuildList();
  },
  async renderGuildList() {
    const box = $('guBody'), wk = weekKey();
    const [gs, st] = await Promise.all([
      this.sb.from('guilds').select('id,name,color').order('created_at', { ascending: false }).limit(30),
      this.sb.from('guild_stats').select('guild_id,lit').eq('week', wk),
    ]);
    const lit = {}; for (const x of st.data || []) lit[x.guild_id] = x.lit;
    const list = (gs.data || []).sort((a, b) => (lit[b.id] || 0) - (lit[a.id] || 0));
    box.innerHTML = `<p class="fine">Rejoignez une Constellation : chaque étoile que vous rallumez compte pour l'événement de la semaine, et vous discutez en direct avec vos coéquipiers.</p>`
      + `<h3>Constellations de la semaine</h3><ol class="board">${list.map(g => `<li><span class="gdot" style="background:${esc(g.color)}"></span><span class="nm">${esc(clean(g.name))}</span><span class="fine">${lit[g.id] || 0} ★</span><button class="btn ghost small" data-join="${g.id}">Rejoindre</button></li>`).join('') || '<li class="fine">Aucune Constellation. Fondez la première !</li>'}</ol>`
      + `<h3>Fonder une Constellation</h3><div class="pf gnew"><input id="gName" maxlength="20" placeholder="Nom (3 à 20 lettres)" autocomplete="off" spellcheck="false"></div>`
      + `<div class="swatches">${GUILD_COLORS.map((c, i) => `<button class="sw${i ? '' : ' on'}" data-col="${c}" style="background:${c}" aria-label="Couleur ${i + 1}"></button>`).join('')}</div>`
      + `<button class="btn primary" id="bGCreate">Fonder</button><p class="fine" id="gErr"></p>`;
    let col = GUILD_COLORS[0];
    box.querySelectorAll('[data-col]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); col = b.dataset.col; box.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b));
    }));
    box.querySelectorAll('[data-join]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); this.joinGuild(b.dataset.join); }));
    const inp = $('gName'); inp.addEventListener('keydown', e => e.stopPropagation());
    $('bGCreate').addEventListener('click', async e => {
      e.stopPropagation();
      const name = inp.value.replace(/[<>]/g, '').trim();
      if (name.length < 3) { $('gErr').textContent = 'Le nom doit faire au moins 3 lettres.'; return; }
      const { data, error } = await this.sb.from('guilds').insert({ name, color: col, created_by: this.uid() }).select('id').single();
      if (error) { $('gErr').textContent = /duplicate|unique/i.test(error.message) ? 'Ce nom est déjà pris.' : 'Création impossible pour le moment.'; return; }
      Sfx.buy(); this.joinGuild(data.id);
    });
  },
  async joinGuild(gid) {
    await this.sb.from('profiles').update({ guild_id: gid }).eq('id', this.uid());
    if (this.profile) this.profile.guild_id = gid; else this.profile = { guild_id: gid };
    this.renderGuild(gid);
  },
  async leaveGuild() {
    await this.sb.from('profiles').update({ guild_id: null }).eq('id', this.uid());
    if (this.profile) this.profile.guild_id = null;
    this.unsub(); this.renderGuildList();
  },
  async renderGuild(gid) {
    const box = $('guBody'), wk = weekKey(), d = Save.d;
    const [g, st, mem, msgs] = await Promise.all([
      this.sb.from('guilds').select('id,name,color').eq('id', gid).maybeSingle(),
      this.sb.from('guild_stats').select('lit').eq('guild_id', gid).eq('week', wk).maybeSingle(),
      this.sb.from('profiles').select('id,name,level').eq('guild_id', gid).order('level', { ascending: false }).limit(30),
      this.sb.from('messages').select('id,user_id,name,body,created_at').eq('guild_id', gid).order('created_at', { ascending: false }).limit(40),
    ]);
    if (!g.data) { if (this.profile) this.profile.guild_id = null; return this.renderGuildList(); }
    const lit = (st.data && st.data.lit) || 0;
    // Paliers de l'événement : récompense une fois par semaine et par joueur
    if (d.gw.week !== wk) d.gw = { week: wk, claimed: [] };
    let gain = 0;
    for (const t of GUILD_TIERS) if (lit >= t.lit && !d.gw.claimed.includes(t.lit)) { d.gw.claimed.push(t.lit); d.dust += t.dust; gain += t.dust; }
    if (gain) { Save.write(); Sfx.buy(); UI.toast(`Événement de Constellation : +${gain} poussières`); UI.refreshTitle(); }
    const next = GUILD_TIERS.find(t => lit < t.lit), top = next ? next.lit : GUILD_TIERS[GUILD_TIERS.length - 1].lit;
    $('guTitle').innerHTML = `<span class="gdot" style="background:${esc(g.data.color)}"></span>${esc(g.data.name)}`;
    box.innerHTML = `<h3>Nuit des Constellations</h3><p class="fine">Rallumez des étoiles ensemble cette semaine, dans tous les modes. Chaque palier rapporte des poussières à tous les membres.</p>`
      + `<div class="nl"><span>${lit} étoiles rallumées</span><span>${next ? `prochain palier : ${next.lit}` : 'tous les paliers atteints'}</span></div><div class="pb"><i style="width:${Math.round(clamp(lit / top, 0, 1) * 100)}%"></i></div>`
      + `<div class="gtiers">${GUILD_TIERS.map(t => `<span class="${lit >= t.lit ? 'on' : ''}">${t.name} · ${t.lit} ★ · <i class="gem"></i>${t.dust}</span>`).join('')}</div>`
      + `<h3>Discussion</h3><div class="chat" id="gChat"></div>`
      + `<p class="fine">Restez bienveillant. Touchez deux fois le message d'un joueur pour le masquer.</p>`
      + `<form class="chatin" id="gForm"><input id="gMsg" maxlength="200" placeholder="Écrire à la Constellation…" autocomplete="off"><button class="btn primary small">Envoyer</button></form>`
      + `<h3>Membres (${(mem.data || []).length})</h3><ol class="board">${(mem.data || []).map(m => `<li class="${m.id === this.uid() ? 'me' : ''}"><span class="nm">${esc(clean(m.name))}</span><b>niv. ${m.level}</b></li>`).join('')}</ol>`
      + `<button class="btn ghost small" id="bGLeave">Quitter la Constellation</button>`;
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
      const { data, error } = await this.sb.from('messages').insert({ guild_id: gid, user_id: this.uid(), name: Save.d.name.slice(0, 16), body }).select().single();
      if (error) UI.toast('Message non envoyé'); else this.addMsg(data);
    });
    $('bGLeave').addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); this.leaveGuild(); });
    this.sub(gid);
  },
  addMsg(m) {
    const chat = $('gChat'); if (!chat || chat.querySelector(`[data-id="${m.id}"]`)) return;
    this.msgCache = this.msgCache || []; if (!this.msgCache.some(x => x.id === m.id)) this.msgCache = [...this.msgCache.slice(-80), m];
    const el = document.createElement('p'), mine = m.user_id === this.uid(), muted = (Save.d.muted || []).includes(m.user_id);
    el.dataset.id = m.id; el.dataset.uid = m.user_id; el.className = mine ? 'mine' : muted ? 'muted' : '';
    el.innerHTML = muted ? `<i>Message masqué</i>` : `<b>${esc(clean(m.name))}</b> ${esc(clean(m.body))}`;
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
