// ───────────────────────── Contacts (amis) ─────────────────────────
// Code ami, demandes, liste d'amis, fiche de statistiques, discussion privée (entre amis acceptés),
// défi direct (non classé), blocage. Les droits sont vérifiés côté serveur (supabase/migrations/005).

const echoTag = p => (p && p.is_echo ? ' <em class="echo" title="Écho du Chœur : un joueur animé par le jeu">Écho</em>' : '');

const Contacts = {
  view: 'list', person: null, chan: null, cache: {}, unread: 0, requests: 0, lastSend: 0,
  ok() { return Online.state === 'on' && Online.profile && 'code' in Online.profile; },
  uid() { return Online.uid(); },
  sb() { return Online.sb; },

  async open(view = 'list', id = null) {
    if (Save.d.online !== 1 && Online.state === 'off') { if (UI.askOnline(() => Online.waitOn(() => this.open(view, id)))) return; }
    for (const s of UI.overlays) if (s !== 'sContacts') $(s).hidden = true;
    $('sContacts').hidden = false;
    const box = $('coBody');
    $('coTitle').textContent = 'Contacts';
    if (Online.needOnline(box, () => this.open(view, id))) return;
    if (!Online.profile || !('code' in Online.profile)) {
      const pr = await this.sb().from('profiles').select('*').eq('id', this.uid()).maybeSingle();
      Online.profile = pr.data || Online.profile;
    }
    if (!this.ok()) { box.innerHTML = '<p class="fine">Les contacts arrivent très bientôt sur le serveur. Réessayez dans quelques minutes.</p>'; return; }
    if (view === 'person') return this.renderPerson(id);
    if (view === 'chat') return this.renderChat(id);
    return this.renderList();
  },

  // Liste : code, ajout, demandes, amis
  async renderList() {
    this.view = 'list'; this.unsub();
    const box = $('coBody'), me = this.uid(), sb = this.sb();
    box.innerHTML = '<p class="fine">Chargement…</p>';
    const [fr, bl, un] = await Promise.all([
      sb.from('friends').select('*').or(`a.eq.${me},b.eq.${me}`).limit(200),
      sb.from('blocks').select('blocked').eq('user_id', me).limit(100),
      sb.from('dms').select('sender').eq('recipient', me).eq('seen', false).limit(200),
    ]);
    const rows = fr.data || [], ids = [...new Set(rows.map(r => (r.a === me ? r.b : r.a)).concat((bl.data || []).map(x => x.blocked)))];
    const ps = ids.length ? await sb.from('profiles').select('*').in('id', ids) : { data: [] };
    for (const p of ps.data || []) this.cache[p.id] = p;
    const unread = {}; for (const m of un.data || []) unread[m.sender] = (unread[m.sender] || 0) + 1;
    const P = id => this.cache[id] || { id, name: '?', level: 1, duel_pts: 0 };
    const friends = rows.filter(r => r.status === 'ok').map(r => P(r.a === me ? r.b : r.a)).sort((x, y) => (unread[y.id] || 0) - (unread[x.id] || 0) || x.name.localeCompare(y.name));
    const incoming = rows.filter(r => r.status === 'pending' && r.b === me).map(r => P(r.a));
    const outgoing = rows.filter(r => r.status === 'pending' && r.a === me).map(r => P(r.b));
    const blocked = (bl.data || []).map(x => P(x.blocked));
    const code = Online.profile.code;
    box.innerHTML = `<div class="ghead"><p class="myrank">Votre code ami : <b class="code">${esc(code)}</b></p><button class="btn ghost small ginv" id="bCoShare">Envoyer mon lien d'ami</button></div>`
      + `<div class="pf gnew coadd"><input id="coCode" maxlength="6" placeholder="Code d'un ami (6 caractères)" autocomplete="off" spellcheck="false"><button class="btn primary small" id="bCoAdd">Ajouter</button></div><p class="fine" id="coMsg"></p>`
      + (incoming.length ? `<h3>Demandes reçues</h3><ol class="board">${incoming.map(p => `<li>${rankBadge(p.duel_pts)}<span class="nm" data-person="${p.id}">${esc(clean(p.name))}<small>niv. ${p.level}</small></span><button class="btn primary small" data-acc="${p.id}">Accepter</button><button class="btn ghost small" data-rm="${p.id}" aria-label="Refuser">✕</button></li>`).join('')}</ol>` : '')
      + `<h3>Amis (${friends.length})</h3><ol class="board">${friends.map(p => `<li class="tap" data-person="${p.id}">${rankBadge(p.duel_pts)}<span class="nm">${esc(clean(p.name))}${echoTag(p)}<small>niv. ${p.level} · ${DUEL_TIERS[duelTier(p.duel_pts || 0)].n}${seenLabel(p.last_seen)}</small></span>${unread[p.id] ? `<span class="pill new">${unread[p.id]}</span>` : ''}<button class="btn ghost small" data-chat="${p.id}" aria-label="Discuter">💬</button></li>`).join('') || '<li class="fine">Pas encore d\'amis. Partagez votre code, ou touchez un pseudo dans un classement.</li>'}</ol>`
      + (outgoing.length ? `<h3>Demandes envoyées</h3><ol class="board">${outgoing.map(p => `<li><span class="nm" data-person="${p.id}">${esc(clean(p.name))}<small>en attente</small></span><button class="btn ghost small" data-rm="${p.id}">Annuler</button></li>`).join('')}</ol>` : '')
      + (blocked.length ? `<details class="coblk"><summary>Joueurs bloqués (${blocked.length})</summary><ol class="board">${blocked.map(p => `<li><span class="nm">${esc(clean(p.name))}</span><button class="btn ghost small" data-unb="${p.id}">Débloquer</button></li>`).join('')}</ol></details>` : '')
      + `<p class="fine">Seuls vos amis acceptés peuvent vous écrire. Bloquer un joueur le retire de vos amis.</p>`;
    this.unread = Object.values(unread).reduce((a, b) => a + b, 0); this.requests = incoming.length; this.paint();
    const inp = $('coCode'); inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('bCoAdd').click(); });
    $('bCoAdd').addEventListener('click', async e => {
      e.stopPropagation();
      const c = inp.value.toUpperCase().replace(/[^0-9A-F]/g, '');
      if (c.length !== 6) { $('coMsg').textContent = 'Un code ami fait 6 caractères (chiffres et lettres A à F).'; return; }
      if (c === code) { $('coMsg').textContent = 'C\'est votre propre code.'; return; }
      const { data } = await sb.rpc('add_friend_code', { c });
      const msg = this.addText(data && data.res, data && data.name);
      if (data && (data.res === 'sent' || data.res === 'ok')) { Sfx.buy(); UI.toast(msg); await this.renderList(); }
      const m = $('coMsg'); if (m) m.textContent = msg;
    });
    $('bCoShare').addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); UI.shareText(`Ajoute-moi sur Orbiluce ✦ mon code ami : ${code}`, shareUrl('?ami=' + code), $('bCoShare')); });
    this.bindCommon(box);
  },
  addText(res, name) {
    const n = name ? `« ${clean(name)} »` : 'ce joueur';
    return { sent: `Demande envoyée à ${n}.`, ok: `${n} fait maintenant partie de vos amis !`, pending: `Demande déjà envoyée à ${n}.`, unknown: 'Aucun joueur avec ce code.', blocked: 'Impossible d\'ajouter ce joueur.', max: 'Vous avez atteint la limite de contacts.', slow: 'Trop de demandes envoyées. Réessayez dans une heure.', self: 'C\'est vous !' }[res] || 'Ajout impossible pour le moment.';
  },
  bindCommon(box) {
    const act = (sel, fn) => box.querySelectorAll(`[${sel}]`).forEach(b => b.addEventListener('click', async e => { e.stopPropagation(); Sfx.ui(); await fn(b.getAttribute(sel), b); }));
    act('data-acc', async id => { const { data } = await this.sb().rpc('add_friend', { target: id }); UI.toast(this.addText(data, (this.cache[id] || {}).name)); this.renderList(); });
    act('data-rm', async id => { await this.sb().rpc('remove_friend', { target: id }); this.renderList(); });
    act('data-unb', async id => { await this.sb().rpc('unblock_user', { target: id }); this.renderList(); });
    act('data-chat', id => this.renderChat(id));
    box.querySelectorAll('[data-person]').forEach(el => el.addEventListener('click', e => { if (e.target.closest('button')) return; e.stopPropagation(); Sfx.ui(); this.renderPerson(el.dataset.person); }));
  },

  // Fiche d'un joueur
  async renderPerson(id) {
    this.view = 'person'; this.person = id; this.unsub();
    const box = $('coBody'), me = this.uid(), sb = this.sb();
    box.innerHTML = '<p class="fine">Chargement…</p>';
    const [pr, fr, bl] = await Promise.all([
      sb.from('profiles').select('*').eq('id', id).maybeSingle(),
      sb.from('friends').select('*').or(`and(a.eq.${me},b.eq.${id}),and(a.eq.${id},b.eq.${me})`).limit(1),
      sb.from('blocks').select('blocked').eq('user_id', me).eq('blocked', id).limit(1),
    ]);
    const p = pr.data; if (!p) { box.innerHTML = '<p class="fine">Ce joueur n\'existe plus.</p><button class="btn ghost small" data-back>Retour</button>'; return this.bindBack(box); }
    this.cache[id] = p;
    const g = p.guild_id ? (await sb.from('guilds').select('name,color').eq('id', p.guild_id).maybeSingle()).data : null;
    const rel = (fr.data || [])[0], isMe = id === me, blocked = !!(bl.data || []).length;
    const state = isMe ? 'me' : blocked ? 'blocked' : !rel ? 'none' : rel.status === 'ok' ? 'friend' : rel.a === me ? 'sent' : 'incoming';
    const ti = duelTier(p.duel_pts || 0), T = DUEL_TIERS[ti];
    $('coTitle').textContent = isMe ? 'Ma fiche' : 'Joueur';
    box.innerHTML = `<div class="drank" style="--c:${T.c};--c2:${T.c2}">${rankBadge(p.duel_pts, 'big')}<div><p class="dname pname">${esc(clean(p.name))}${echoTag(p)}</p><p class="fine">Niveau ${p.level} · ${T.n} · ${p.duel_pts || 0} pts${seenLabel(p.last_seen)}</p>${g ? `<p class="fine"><span class="gdot" style="background:${esc(g.color)};color:${esc(g.color)}"></span>${esc(clean(g.name))}</p>` : ''}</div></div>`
      + (p.is_echo ? '<p class="fine echoinfo">Écho du Chœur : un joueur animé par le jeu, pour que le ciel ne soit jamais vide. Il relève les défis, mais ne sait pas discuter.</p>' : '')
      + `<ul class="stats pstats"><li><b>${p.best || 0}</b><span>record Infini</span></li><li><b>${p.adv_stars || 0}</b><span>étoiles Aventure</span></li><li><b>${p.lit_total || 0}</b><span>étoiles rallumées</span></li><li><b>${p.duel_w || 0}</b><span>duels gagnés</span></li><li><b>${p.duel_l || 0}</b><span>duels perdus</span></li><li><b>${p.plays || 0}</b><span>parties</span></li></ul>`
      + `<div class="pacts">${state === 'friend' ? `<button class="btn primary" id="bPChat">Discuter</button><button class="btn primary" id="bPDuel">Défier</button>`
        : state === 'none' ? `<button class="btn primary" id="bPAdd">Ajouter en ami</button>`
        : state === 'sent' ? `<button class="btn ghost" disabled>Demande envoyée</button>`
        : state === 'incoming' ? `<button class="btn primary" id="bPAdd">Accepter la demande</button>`
        : state === 'blocked' ? `<button class="btn ghost" id="bPUnb">Débloquer</button>` : ''}</div>`
      + (state === 'friend' ? '<p class="fine">Un défi direct ne change pas les points de rang : c\'est pour le plaisir.</p>' : '')
      + `<div class="row pbot">${!isMe ? `<button class="btn ghost small" data-back>Retour</button>` : '<button class="btn ghost small" data-back>Mes contacts</button>'}${state === 'friend' || state === 'sent' || state === 'incoming' ? `<button class="btn ghost small danger" id="bPRm">Retirer</button>` : ''}${!isMe && state !== 'blocked' ? `<button class="btn ghost small danger" id="bPBlock">Bloquer</button>` : ''}</div>`;
    const on = (bid, fn) => { const b = $(bid); if (b) b.addEventListener('click', async e => { e.stopPropagation(); Sfx.ui(); await fn(b); }); };
    on('bPChat', () => this.renderChat(id));
    on('bPDuel', () => this.challenge(p));
    on('bPAdd', async () => { const { data } = await sb.rpc('add_friend', { target: id }); UI.toast(this.addText(data, p.name)); this.renderPerson(id); });
    on('bPUnb', async () => { await sb.rpc('unblock_user', { target: id }); this.renderPerson(id); });
    on('bPRm', async b => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Confirmer'; return; } await sb.rpc('remove_friend', { target: id }); this.renderPerson(id); });
    on('bPBlock', async b => { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Confirmer le blocage'; return; } await sb.rpc('block_user', { target: id }); UI.toast('Joueur bloqué'); this.renderList(); });
    this.bindBack(box);
  },
  bindBack(box) { box.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); this.renderList(); })); },

  // Discussion privée (temps réel)
  async renderChat(id) {
    this.view = 'chat'; this.person = id;
    const box = $('coBody'), me = this.uid(), sb = this.sb();
    const p = this.cache[id] || (await sb.from('profiles').select('*').eq('id', id).maybeSingle()).data || { name: '?' };
    this.cache[id] = p;
    $('coTitle').textContent = clean(p.name);
    box.innerHTML = `<div class="chat dmchat" id="coChat"><p class="fine">Chargement…</p></div>`
      + `<form class="chatin" id="coForm"><input id="coMsgIn" maxlength="300" placeholder="Écrire à ${esc(clean(p.name))}…" autocomplete="off"><button class="btn primary small">Envoyer</button></form>`
      + `<p class="fine">Restez bienveillant. En cas de problème, bloquez ce joueur depuis sa fiche.</p>`
      + `<div class="row two"><button class="btn ghost small" data-back>Retour</button><button class="btn ghost small" id="bCoFiche">Voir la fiche</button></div>`;
    const { data } = await sb.from('dms').select('*').or(`and(sender.eq.${me},recipient.eq.${id}),and(sender.eq.${id},recipient.eq.${me})`).order('created_at', { ascending: false }).limit(60);
    const chat = $('coChat'); if (!chat) return;
    chat.innerHTML = '';
    for (const m of (data || []).reverse()) this.addDm(m);
    if (!(data || []).length) chat.innerHTML = '<p class="fine empty">Aucun message. Dites bonjour !</p>';
    sb.rpc('mark_dms_seen', { other: id }).then(() => this.badges(true));
    const inp = $('coMsgIn'); inp.addEventListener('keydown', e => e.stopPropagation());
    $('coForm').addEventListener('submit', async e => {
      e.preventDefault(); e.stopPropagation();
      const body = inp.value.trim().slice(0, 300);
      if (!body || performance.now() - this.lastSend < 1200) return;
      this.lastSend = performance.now(); inp.value = '';
      const r = await sb.from('dms').insert({ sender: me, recipient: id, body }).select().single();
      if (r.error) UI.toast('Message non envoyé : vous devez être amis.'); else this.addDm(r.data);
    });
    $('bCoFiche').addEventListener('click', e => { e.stopPropagation(); Sfx.ui(); this.renderPerson(id); });
    this.bindBack(box);
    this.sub();
  },
  addDm(m) {
    const chat = $('coChat'); if (!chat || chat.querySelector(`[data-id="${m.id}"]`)) return;
    const em = chat.querySelector('.empty'); if (em) em.remove();
    const mine = m.sender === this.uid(), el = document.createElement('p');
    el.dataset.id = m.id; el.className = mine ? 'mine' : '';
    el.innerHTML = `<b>${mine ? 'Vous' : esc(clean((this.cache[m.sender] || {}).name || '?'))}</b> ${esc(clean(m.body))}`;
    chat.appendChild(el); chat.scrollTop = chat.scrollHeight;
  },
  sub() {
    if (this.chan) return;
    const me = this.uid();
    this.chan = this.sb().channel('dm-' + me)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dms', filter: `recipient=eq.${me}` }, p => {
        const m = p.new;
        if (this.view === 'chat' && m.sender === this.person && !$('sContacts').hidden) { this.addDm(m); this.sb().rpc('mark_dms_seen', { other: m.sender }); }
        else { this.unread++; this.paint(); }
      }).subscribe();
  },
  unsub() { if (this.chan) { try { this.sb().removeChannel(this.chan); } catch (e) { /* */ } } this.chan = null; },

  // Défi direct : la partie jouée devient un défi réservé à cet ami
  challenge(p) {
    UI.closeOverlays();
    UI.start('duel', { seed: (Math.random() * 4294967296) >>> 0, id: null, target: p.id, targetName: p.name });
    UI.toast(`Défi pour ${clean(p.name)} : faites votre meilleur score !`);
  },

  // Pastille : demandes reçues et messages non lus (vérifiés avec les autres pastilles)
  async badges() {
    if (!this.ok()) return this.paint();
    try {
      const me = this.uid(), sb = this.sb();
      const [rq, un] = await Promise.all([
        sb.from('friends').select('a').eq('b', me).eq('status', 'pending').limit(50),
        sb.from('dms').select('id').eq('recipient', me).eq('seen', false).limit(99),
      ]);
      this.requests = (rq.data || []).length; this.unread = (un.data || []).length;
    } catch (e) { /* réseau */ }
    this.paint();
  },
  paint() {
    const n = (this.requests || 0) + (this.unread || 0), dot = $('tCoDot');
    if (dot) dot.hidden = !n || Online.state !== 'on';
  },
  onClose() { this.unsub(); this.view = 'list'; },
};

// « vu il y a … » sur les fiches et la liste d'amis
function seenLabel(t) {
  if (!t) return '';
  const m = (Date.now() - new Date(t).getTime()) / 60000;
  return m < 10 ? ' · <span class="onl">en ligne</span>' : m < 60 ? ` · vu il y a ${Math.round(m)} min` : m < 1440 ? ` · vu il y a ${Math.round(m / 60)} h` : ` · vu il y a ${Math.round(m / 1440)} j`;
}

// Toucher un pseudo (classements, guilde, duels) ouvre sa fiche
document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-person]');
  if (!el || el.closest('#sContacts') || e.target.closest('button')) return;
  if (Online.state !== 'on') return;
  e.stopPropagation(); Sfx.ui(); Contacts.open('person', el.dataset.person);
}, true);
