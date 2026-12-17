// ───────────────────────── Orbiluce · noyau ─────────────────────────
// Constantes, utilitaires, RNG déterministe (pour la Constellation du jour).

const TAU = Math.PI * 2;
const COL_W = 420;        // largeur logique de la colonne de jeu (unités monde)
const MIN_VIEW_H = 620;   // hauteur logique minimale visible
const ORBIT_V = 190;      // vitesse linéaire en orbite
const LAUNCH_V = 430;     // vitesse d'envol
const VIEW = { scale: 1, h: 800, w: COL_W, ox: 0 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const _rgb = new Map();
function rgb(hex) {
  let c = _rgb.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    _rgb.set(hex, c);
  }
  return c;
}
function rgba(hex, a) { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
function mix(h1, h2, t) {
  const a = rgb(h1), b = rgb(h2);
  return '#' + [0, 1, 2].map(i => Math.round(lerp(a[i], b[i], t)).toString(16).padStart(2, '0')).join('');
}
function daySeed(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
function yesterdaySeed() { const d = new Date(); d.setDate(d.getDate() - 1); return daySeed(d); }
function todaySeed() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
// Semaine ISO (AAAA*100 + n°), pour l'événement hebdomadaire des Constellations
function weekKey(dt = new Date()) {
  const d = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate())), day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear(), w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return y * 100 + w;
}
function todayLabel() { return new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); }
function buzz(ms) { try { if (Save.d.vib && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* non supporté */ } }
