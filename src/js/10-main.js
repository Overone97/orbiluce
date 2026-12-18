// ───────────────────────── Démarrage, entrées, boucle principale ─────────────────────────

const cv = $('cv');
const R = new Renderer(cv);
const G = new Game();
UI.init(G);

function press() {
  Sfx.init();
  if (G.state === 'play' && G.launch()) UI.onLaunch(G);
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); press(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
// Débloque l'audio au premier geste (iOS exige touchend/pointerup).
for (const ev of ['pointerup', 'touchend', 'keydown']) addEventListener(ev, () => Sfx.init(), { passive: true });

addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.code;
  if (UI.storyOpen()) {
    if (k === 'Space' || k === 'Enter' || k === 'ArrowRight') { e.preventDefault(); UI.storyNext(); }
    else if (k === 'Escape') UI.storyEnd();
    return;
  }
  if (k === 'Space' || k === 'ArrowUp' || k === 'KeyW') {
    if (e.target && e.target.tagName === 'INPUT') return;
    e.preventDefault();
    if (G.state === 'play') press();
    else if (G.state === 'title' && !UI.overlayOpen()) UI.start('endless');
    else if (G.state === 'over' && UI.canRestart()) UI.again();
  } else if (k === 'Escape' || k === 'KeyP') {
    if (G.state === 'play') UI.pause();
    else if (G.state === 'pause') UI.resume();
    else UI.closeOverlays();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { UI.pause(); Sfx.suspend(); } else Sfx.resume();
});

let last = performance.now();
// Qualité adaptative : si l'appareil peine (moyenne > 24 ms par image pendant le jeu), on baisse la résolution.
let perfAcc = 0, perfN = 0;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.05, Math.max(0, raw));
  last = now;
  if (G.state === 'play' && raw < 0.5) {
    perfAcc += raw; perfN++;
    if (perfN >= 90 || (perfAcc > 2 && perfN >= 8)) {
      if (perfAcc / perfN > 0.024 && (R.maxDpr || 2) > 1 && R.dpr > 1) { R.maxDpr = Math.max(1, R.dpr - 0.5); R.resize(); }
      perfAcc = 0; perfN = 0;
    }
  }
  if (G.state !== 'pause') {
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n; i++) G.update(dt / n);
  }
  R.draw(G);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// PWA : hors-ligne + installation (ignoré là où les service workers sont refusés).
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* bac à sable */ }
}
window.__orbiluce = { G, Save, UI, Sfx, Contacts, Missions, Shop, Board, Online: () => Online };

// Classement partagé du Défi du jour (stockage de l'artifact claude.ai) : pseudo + meilleur score du jour.
// Absent ailleurs (PWA autonome) : le jeu retombe sur le classement local.
(async () => {
  try {
    const cl = window.claude;
    if (!cl || typeof cl.use !== 'function') return;
    const [db, user] = await Promise.all([cl.use('db'), cl.use('user')]);
    if (!db || !user) return;
    const uid = await user.id();
    if (!uid) return;
    const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    Board.remote = {
      async top() {
        const k = todaySeed();
        const snap = await timeout(db.collection('scores').where('date', '==', k).get(), 8000);
        return snap.docs.map(s => { const v = s.data() || {}; return { name: String(v.name || '?').slice(0, 16), score: Math.max(0, Math.floor(+v.best || 0)), me: s.id === uid }; })
          .sort((a, b) => b.score - a.score).slice(0, 10);
      },
      async submit(name, score) {
        const k = todaySeed(), ref = db.doc('scores/' + uid);
        const cur = await timeout(ref.get(), 8000), v = cur.exists ? cur.data() : null;
        const best = v && v.date === k ? Math.max(+v.best || 0, score) : score;
        if (v && v.date === k && +v.best >= score && v.name === name) return;
        await ref.set({ name: String(name).slice(0, 16), best, date: k });
      },
    };
    // Rattrape le meilleur score du jour déjà fait avant la connexion du classement
    if (Save.d.daily.date === todaySeed() && Save.d.daily.best > 0) Board.submit(Save.d.name, Save.d.daily.best);
  } catch (e) { /* classement local */ }
})();

// Jeu en ligne (Supabase) si online-config.json est présent à côté du jeu.
Online.boot();
