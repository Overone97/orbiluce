// ───────────────────────── Données de design + sauvegarde ─────────────────────────

// Zones traversées en montant (index = nombre d'étoiles générées).
const ZONES = [
  { name: 'Crépuscule',      at: 0,   top: '#1a1240', bot: '#5a2f6e', neb: '#ff7aa8', acc: '#ffd27a' },
  { name: 'Nébuleuse',       at: 18,  top: '#0d1648', bot: '#55278a', neb: '#b06bff', acc: '#ff9ad5' },
  { name: 'Aurore',          at: 40,  top: '#03223a', bot: '#0c5360', neb: '#3dffbf', acc: '#8dffd8' },
  { name: 'Abysse',          at: 68,  top: '#04040c', bot: '#1b1238', neb: '#6a5cff', acc: '#c1b8ff' },
  { name: 'Cœur stellaire',  at: 100, top: '#290615', bot: '#7a1c2a', neb: '#ffb347', acc: '#ffe08a' },
];

// Apparences de Luce (cosmétiques uniquement).
const SKINS = [
  { id: 'braise',   name: 'Braise',   c: '#ffd27a', c2: '#ff7a3d', price: 0 },
  { id: 'givre',    name: 'Givre',    c: '#a6f2ff', c2: '#3d8bff', price: 80 },
  { id: 'petale',   name: 'Pétale',   c: '#ffb0e0', c2: '#ff4fa0', price: 160 },
  { id: 'comete',   name: 'Comète',   c: '#ffe0c2', c2: '#ff5a36', lvl: 3 },
  { id: 'aurore',   name: 'Aurore',   c: '#b0ffd6', c2: '#1fc497', price: 260 },
  { id: 'corail',   name: 'Corail',   c: '#ffc9b0', c2: '#ff5f6d', price: 320 },
  { id: 'nova',     name: 'Nova',     c: '#fff0ff', c2: '#e83dff', lvl: 6 },
  { id: 'eclipse',  name: 'Éclipse',  c: '#ffffff', c2: '#7a5cff', price: 420 },
  { id: 'prisme',   name: 'Prisme',   c: '#ffffff', c2: '#ff5ec8', price: 700, rainbow: true },
  { id: 'cosmos',   name: 'Cosmos',   c: '#d9ccff', c2: '#3a1fa8', price: 900 },
  { id: 'couronne', name: 'Couronne', c: '#fff3b0', c2: '#ffb300', tier: 3 },
  { id: 'sceau',    name: 'Nox',      c: '#d8ccff', c2: '#4b2bbf', adv: 1 },   // l'étoile de l'Abysse, rallumée
  // Fête des Lueurs : la nuit où le Chœur chantait encore, chaque étoile se parait
  { id: 'lanterne', name: 'Lanterne', c: '#ffe0a8', c2: '#ff4a3d', price: 280, fest: 1, fx: 'ember' },
  { id: 'flocon',   name: 'Flocon',   c: '#ffffff', c2: '#8fd3ff', price: 340, fest: 1, fx: 'snow' },
  { id: 'guirlande', name: 'Guirlande', c: '#fff6d0', c2: '#ff3d5a', price: 520, fest: 1, pal: ['#ff4d6a', '#4dffa0', '#ffd84d', '#4dbaff'] },
  { id: 'confettis', name: 'Confettis', c: '#fff0fa', c2: '#ff5ec8', price: 600, fest: 1, fx: 'confetti', pal: ['#ff5ec8', '#ffd84d', '#5ee0ff', '#9dff6b', '#b98bff'] },
  { id: 'artifice', name: 'Feu d\'artifice', c: '#fff4c2', c2: '#ffb300', price: 750, fest: 1, fw: 1, fx: 'spark' },
];

// Améliorations : modestes, plafonnées, jamais payantes en argent réel.
const UPGRADES = [
  { id: 'magnet', name: 'Aimant',       desc: "Attire la poussière d'étoile de plus loin.", prices: [40, 100, 200] },
  { id: 'breath', name: 'Souffle',      desc: 'Les étoiles brûlent 12 % plus longtemps.',  prices: [60, 140, 260] },
  { id: 'revive', name: 'Second éclat', desc: 'Une seconde chance par partie.',             prices: [300] },
  { id: 'halo',    name: 'Halo',        desc: 'Le cercle du Parfait s\'élargit un peu.',   prices: [120, 300] },
  { id: 'harvest', name: 'Moisson',     desc: '+10 % de poussières à la fin de chaque partie.', prices: [150, 350, 600] },
  { id: 'elan',    name: 'Élan',        desc: 'Une fois par partie, une capture imparfaite garde votre combo.', prices: [400] },
];
const MAGNET_R = [18, 42, 66, 92];
// Adresse publique du jeu (le partage depuis l'artifact pointe aussi vers elle)
// Rangs de duel (points calculés par le serveur ; un palier atteint est protégé)
const DUEL_TIERS = [
  { n: 'Bronze', p: 0, c: '#f0b07a', c2: '#8a4a24' },
  { n: 'Argent', p: 100, c: '#f4f7fc', c2: '#8592a8' },
  { n: 'Or', p: 250, c: '#ffe57f', c2: '#d4920f' },
  { n: 'Platine', p: 450, c: '#c9fff6', c2: '#26a897' },
  { n: 'Diamant', p: 700, c: '#d6e6ff', c2: '#4d7bff' },
  { n: 'Maître', p: 1000, c: '#efd6ff', c2: '#8a37ff' },
  { n: 'Étoile stellaire', p: 1400, c: '#fffbe6', c2: '#ff8f3d' },
];
const duelTier = p => { let i = 0; while (i + 1 < DUEL_TIERS.length && p >= DUEL_TIERS[i + 1].p) i++; return i; };
const STAR_PATH = 'M12 1.8l2.9 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.3 5.7 21l1.6-7.1L1.9 9.1l7.2-.7z';
const rankBadge = (p, cls = '') => { const i = duelTier(p || 0), t = DUEL_TIERS[i]; return `<span class="dbadge t${i} ${cls}" style="--c:${t.c};--c2:${t.c2}" title="${t.n}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg></span>`; };
const PUBLIC_URL = 'https://overone97.github.io/orbiluce/';
const shareUrl = (q = '') => (/github\.io$/.test(location.hostname) ? location.origin + location.pathname : PUBLIC_URL) + q;
const perfectPad = () => 9 + 2 * (Save.d.up.halo || 0);

const Save = (() => {
  const KEY = 'orbiluce.save.v1';
  const def = () => ({
    v: 1, best: 0, dust: 0, totalDust: 0, plays: 0, skin: 'braise', owned: { braise: 1 },
    up: { magnet: 0, breath: 0, revive: 0, halo: 0, harvest: 0, elan: 0 }, mt: {}, active: [], daily: { date: 0, best: 0 },
    sound: 1, music: 1, vib: 1, tut: 0, lit: 0, perfects: 0,
    name: '', xp: 0, adv: {}, dt: { date: 0, tiers: [] }, runs: { date: 0, list: [] }, named: 0,
    online: 0, gw: { week: 0, claimed: [] }, duelW: 0, duelL: 0, dseen: [], rc: '', muted: [], lore: [], jSeen: 0, streak: { last: 0, n: 0, best: 0 }, chatSeen: '',
    vol: 1, volM: 0.8, volS: 1, duelPts: null,
    calm: (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 1 : 0,
  });
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { raw = null; }
  const d = Object.assign(def(), raw || {});
  d.up = Object.assign(def().up, d.up || {});
  d.owned = Object.assign({ braise: 1 }, d.owned || {});
  d.daily = Object.assign(def().daily, d.daily || {});
  d.gw = d.gw || { week: 0, claimed: [] }; d.lore = Array.isArray(d.lore) ? d.lore : []; d.streak = Object.assign({ last: 0, n: 0, best: 0 }, d.streak || {}); d.dseen = d.dseen || [];
  d.adv = d.adv || {}; d.dt = d.dt || { date: 0, tiers: [] }; d.runs = d.runs || { date: 0, list: [] };
  if (!d.name) d.name = 'Luce-' + String(Math.floor(100 + Math.random() * 900));
  return {
    d,
    write() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* stockage indisponible */ } },
    wipe() { try { localStorage.removeItem(KEY); } catch (e) { /* */ } },
  };
})();
const skinOf = id => SKINS.find(s => s.id === id) || SKINS[0];

// ── Profil : niveau de compte
const TITLES = [[1, 'Étincelle'], [3, 'Lueur'], [5, 'Flamme'], [8, 'Astre'], [12, 'Constellation'], [20, 'Supernova']];
function xpNeed(L) { return 60 + L * 40; }
function levelInfo(xp) {
  let L = 1, rest = xp;
  while (rest >= xpNeed(L)) { rest -= xpNeed(L); L++; }
  let title = TITLES[0][1]; for (const [l, t] of TITLES) if (L >= l) title = t;
  return { level: L, into: rest, need: xpNeed(L), title };
}
const levelReward = L => 15 + L * 5;

// ── Aventure : 4 mondes de 8 niveaux, chacun avec son atmosphère et ses obstacles
const WORLDS = [
  { zone: 0, name: 'Crépuscule', desc: 'Les premières étoiles. Apprenez le Parfait.' },
  { zone: 1, name: 'Nébuleuse', desc: 'Des étoiles qui dérivent et des éclats qui passent.' },
  { zone: 2, name: 'Aurore', desc: 'Cercles pulsants, éclats rapides, premiers trous noirs.' },
  { zone: 3, name: 'Abysse', desc: 'Trous noirs partout. Pour les plus précis.' },
];
const LEVELS_PER_WORLD = 8;
function levelCfg(w, l) { return { zone: WORLDS[w].zone, len: 6 + l + w * 2, diff: l / (LEVELS_PER_WORLD - 1) }; }
const advKey = (w, l) => `${w}-${l}`;
function advUnlocked(w, l) {
  if (w === 0 && l === 0) return true;
  if (l > 0) return !!Save.d.adv[advKey(w, l - 1)];
  return !!Save.d.adv[advKey(w - 1, LEVELS_PER_WORLD - 1)];
}
function advTotalStars() { return Object.values(Save.d.adv).reduce((a, b) => a + b, 0); }

// ── Défi du jour : paliers de score et récompenses (une fois par jour)
const TIERS = [
  { id: 'bronze',  name: 'Bronze',  score: 150,  dust: 10,  xp: 15, c: '#e0a070' },
  { id: 'argent',  name: 'Argent',  score: 400,  dust: 25,  xp: 30, c: '#d8e2ff' },
  { id: 'or',      name: 'Or',      score: 900,  dust: 50,  xp: 50, c: '#ffd45c' },
  { id: 'diamant', name: 'Diamant', score: 1800, dust: 100, xp: 80, c: '#8ff6ff' },
];
