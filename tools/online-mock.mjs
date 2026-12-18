// Test du mode en ligne contre un faux Supabase en mémoire (REST PostgREST + Auth + Realtime minimal).
// Deux joueurs (A sur ordinateur, B sur iPhone) : compte invité, sauvegarde, classement, duel avec fantôme,
// Constellation + chat, code de récupération, suppression de compte.
import { chromium, devices } from 'playwright';
import { createHash } from 'crypto';
const require_md5 = id => createHash('md5').update(id).digest('hex').slice(0, 6).toUpperCase();
const BASE = process.argv[2] || 'http://localhost:8080/';
const SB = 'https://mock.supabase.co';
const db = { profiles: [], saves: [], scores: [], duels: [], guilds: [], guild_stats: [], messages: [], recovery: [], friends: [], blocks: [], dms: [] };
const pk = { profiles: ['id'], saves: ['user_id'], scores: ['user_id', 'day'], guild_stats: ['guild_id', 'week'], recovery: ['user_id'] };
let seq = 1; const uuid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
const users = {}; const sockets = [];
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = u => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, is_anonymous: true })}.sig`;
const uidOf = req => { const a = req.headers()['authorization'] || ''; const t = a.split(' ')[1] || ''; try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).sub; } catch (e) { return null; } };
const errors = [];

// Filtres PostgREST : or=(...), and(...), eq, neq, gt, is, in, not.is.null
function cond(r, k, v) {
  const [op, ...rest] = v.split('.'); const val = rest.join('.'), x = r[k];
  if (op === 'eq') return String(x) === val;
  if (op === 'neq') return String(x) !== val;
  if (op === 'gt') return Number(x) > Number(val);
  if (op === 'is') return x === null || x === undefined;
  if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map(t => t.replace(/"/g, '')).includes(String(x));
  if (op === 'not' && val === 'is.null') return x !== null && x !== undefined;
  return true;
}
function splitTop(str) { const out = []; let d = 0, cur = ''; for (const ch of str) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; }
function evalExpr(r, e) {
  const m = /^(and|or)\((.*)\)$/.exec(e);
  if (m) { const parts = splitTop(m[2]).map(x => evalExpr(r, x)); return m[1] === 'and' ? parts.every(Boolean) : parts.some(Boolean); }
  const i = e.indexOf('.'); return cond(r, e.slice(0, i), e.slice(i + 1));
}
function filt(rows, params) {
  let out = rows;
  for (const [k, v] of params) {
    if (k === 'or' || k === 'and') { out = out.filter(r => evalExpr(r, `${k}${v}`)); continue; }
    if (['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k)) continue;
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    out = out.filter(r => {
      const x = r[k];
      if (op === 'eq') return String(x) === val;
      if (op === 'is') return x === null || x === undefined;
      if (op === 'neq') return String(x) !== val;
      if (op === 'gt') return Number(x) > Number(val);
      if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map(t => t.replace(/"/g, '')).includes(String(x));
      if (op === 'not' && val === 'is.null') return x !== null && x !== undefined;
      return true;
    });
  }
  const ord = params.get('order');
  if (ord) { const [c, dir] = ord.split('.'); out = [...out].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
  if (params.get('limit')) out = out.slice(0, +params.get('limit'));
  return out;
}
const now = () => new Date().toISOString();
const prof = u => { let p = db.profiles.find(x => x.id === u); if (!p) db.profiles.push(p = { id: u, name: 'Luce', level: 1 }); if (!p.code) p.code = require_md5(u); for (const [k, v] of Object.entries({ guild_id: null, guild_role: 0, week_lit: 0, week_key: 0, joined_at: null, duel_pts: 0, duel_w: 0, duel_l: 0 })) if (!(k in p)) p[k] = v; return p; };
const ensureLead = g => {
  const M = db.profiles.filter(p => p.guild_id === g);
  if (!M.length) { db.guilds = db.guilds.filter(x => x.id !== g); return; }
  if (M.some(p => p.guild_role === 2)) return;
  M.sort((a, b) => b.guild_role - a.guild_role || b.level - a.level)[0].guild_role = 2;
};
const kicks = [];
const areFriends = (x, y) => db.friends.some(f => f.status === 'ok' && ((f.a === x && f.b === y) || (f.a === y && f.b === x))) && !db.blocks.some(b => (b.user_id === x && b.blocked === y) || (b.user_id === y && b.blocked === x));
const TIER_P = [0, 100, 250, 450, 700, 1000, 1400], tierOf = p => TIER_P.filter(x => p >= x).length - 1;
const duelApply = (u, won, oppPts) => {
  const me = prof(u), before = me.duel_pts, t = tierOf(before), ot = tierOf(oppPts || 0);
  const delta = won ? 30 + (ot > t ? 10 : 0) : -(ot > t ? 8 : 15), after = Math.max(before + delta, TIER_P[t]);
  me.duel_pts = after; if (won) me.duel_w++; else me.duel_l++;
  return { before, after, delta: after - before, tier_before: t, tier_after: tierOf(after) };
};
const rpc = {
  add_friend(u, { target }) {
    if (!target || target === u) return 'self'; if (!db.profiles.some(p => p.id === target)) return 'unknown';
    if (db.blocks.some(b => (b.user_id === u && b.blocked === target) || (b.user_id === target && b.blocked === u))) return 'blocked';
    const mine = db.friends.find(f => f.a === u && f.b === target); if (mine) return mine.status === 'ok' ? 'ok' : 'pending';
    const rev = db.friends.find(f => f.a === target && f.b === u); if (rev) { rev.status = 'ok'; return 'ok'; }
    db.friends.push({ a: u, b: target, status: 'pending', created_at: now() }); return 'sent';
  },
  add_friend_code(u, { c }) { const p = db.profiles.find(x => prof(x.id).code === c.toUpperCase() && x.id !== u); if (!p) return { res: 'unknown' }; return { res: rpc.add_friend(u, { target: p.id }), id: p.id, name: p.name }; },
  remove_friend(u, { target }) { db.friends = db.friends.filter(f => !((f.a === u && f.b === target) || (f.a === target && f.b === u))); return null; },
  block_user(u, { target }) { rpc.remove_friend(u, { target }); db.blocks.push({ user_id: u, blocked: target }); return null; },
  unblock_user(u, { target }) { db.blocks = db.blocks.filter(b => !(b.user_id === u && b.blocked === target)); return null; },
  mark_dms_seen(u, { other }) { for (const m of db.dms) if (m.recipient === u && m.sender === other) m.seen = true; return null; },
  take_duel_id(u, { duel }) { const d = db.duels.find(x => x.id === duel && x.target === u && x.status === 'open'); if (!d) return null; Object.assign(d, { status: 'taken', opponent: u, taken_at: now(), opponent_name: prof(u).name }); return d; },
  leave_guild(u) { const p = prof(u), g = p.guild_id; if (!g) return null; Object.assign(p, { guild_id: null, guild_role: 0, week_lit: 0 }); ensureLead(g); return null; },
  join_guild(u, { g }) {
    const p = prof(u); if (!db.guilds.some(x => x.id === g)) return 'gone'; if (p.guild_id === g) return 'ok';
    if (kicks.some(k => k.g === g && k.u === u && k.until > Date.now())) return 'kicked';
    if (db.profiles.filter(x => x.guild_id === g).length >= 30) return 'full';
    if (p.guild_id) rpc.leave_guild(u);
    Object.assign(p, { guild_id: g, guild_role: 0, week_lit: 0, joined_at: now() }); ensureLead(g); return 'ok';
  },
  create_guild(u, { n, c }) {
    if (db.guilds.some(g => g.name === n.trim())) throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
    const g = { id: uuid(), name: n.trim(), color: c, motto: '', created_by: u, created_at: now() }; db.guilds.push(g);
    rpc.leave_guild(u); Object.assign(prof(u), { guild_id: g.id, guild_role: 2, week_lit: 0, joined_at: now() }); return g.id;
  },
  set_role(u, { target, r }) {
    const me = prof(u), t = prof(target);
    if (!me.guild_id || t.guild_id !== me.guild_id || target === u || me.guild_role !== 2) return 'no';
    if (r === 1 && t.guild_role < 1 && db.profiles.filter(x => x.guild_id === me.guild_id && x.guild_role === 1).length >= 5) return 'max';
    if (r === 2) me.guild_role = 1; t.guild_role = r; return 'ok';
  },
  kick_member(u, { target }) {
    const me = prof(u), t = prof(target);
    if (!me.guild_id || t.guild_id !== me.guild_id || t.guild_role >= me.guild_role) return 'no';
    Object.assign(t, { guild_id: null, guild_role: 0, week_lit: 0 }); kicks.push({ g: me.guild_id, u: target, until: Date.now() + 864e5 }); return 'ok';
  },
  set_guild_info(u, { m, c }) {
    const me = prof(u); if (!me.guild_id || me.guild_role < 1) return 'no';
    const g = db.guilds.find(x => x.id === me.guild_id); g.motto = m.slice(0, 80); if (me.guild_role === 2 && /^#[0-9a-f]{6}$/i.test(c)) g.color = c; return 'ok';
  },
  take_duel(u) {
    const d = db.duels.filter(x => x.challenger !== u && x.status === 'open' && !x.target).sort((a, b) => a.created_at < b.created_at ? -1 : 1)[0];
    if (!d) return null;
    Object.assign(d, { status: 'taken', opponent: u, taken_at: now(), opponent_name: (db.profiles.find(p => p.id === u) || {}).name });
    return d;
  },
  finish_duel_ranked(u, { duel, score }) {
    const d = db.duels.find(x => x.id === duel && x.opponent === u && x.status === 'taken'); if (!d) return null;
    Object.assign(d, { o_score: score, status: 'done' });
    if (d.target) return { friendly: true };
    const cp = prof(d.challenger).duel_pts, op = prof(u).duel_pts;
    const me = duelApply(u, d.o_score > d.c_score, cp); duelApply(d.challenger, d.c_score >= d.o_score, op); return me;
  },
  finish_duel(u, { duel, score }) { const d = db.duels.find(x => x.id === duel && x.opponent === u && x.status === 'taken'); if (d) Object.assign(d, { o_score: score, status: 'done' }); return d || null; },
  add_guild_lit(u, { n, wk }) {
    const g = (db.profiles.find(p => p.id === u) || {}).guild_id; if (!g) return null;
    let s = db.guild_stats.find(x => x.guild_id === g && x.week === wk); if (!s) db.guild_stats.push(s = { guild_id: g, week: wk, lit: 0 });
    const k = Math.min(Math.max(n, 0), 400), me = prof(u); s.lit += k;
    me.week_lit = me.week_key === wk ? me.week_lit + k : k; me.week_key = wk; return s.lit;
  },
  set_recovery(u, { code }) { db.recovery = db.recovery.filter(r => r.user_id !== u); db.recovery.push({ user_id: u, code_hash: code.toUpperCase() }); return null; },
  claim_recovery(u, { code }) {
    const r = db.recovery.find(x => x.code_hash === code.toUpperCase()); if (!r || r.user_id === u) return null;
    const s = db.saves.find(x => x.user_id === r.user_id), p = db.profiles.find(x => x.id === r.user_id);
    db.saves = db.saves.filter(x => x.user_id !== u); db.saves.push({ user_id: u, data: s ? s.data : {} });
    db.profiles = db.profiles.filter(x => x.id !== u); db.profiles.push({ id: u, name: p ? p.name : 'Luce', level: p ? p.level : 1, guild_id: p ? p.guild_id : null, guild_role: p ? p.guild_role : 0, week_lit: 0, week_key: 0 }); if (p) { p.guild_id = null; p.guild_role = 0; }
    r.user_id = u; return s ? s.data : {};
  },
  delete_me(u) { const g = prof(u).guild_id; for (const t of Object.keys(db)) db[t] = db[t].filter(r => r.user_id !== u && r.id !== u && r.challenger !== u); delete users[u]; ensureLead(g); return null; },
};
function broadcast(rec) {
  for (const s of sockets) for (const sub of s.subs) {
    if (sub.gid !== rec.guild_id) continue;
    const payload = { ids: [sub.id], data: { type: 'INSERT', schema: 'public', table: 'messages', commit_timestamp: now(), record: rec, columns: [], errors: null } };
    s.send(sub.topic, 'postgres_changes', payload, null, sub.joinRef);
  }
}

function broadcastDm(rec) {
  for (const s of sockets) for (const sub of s.subs) {
    if (sub.rcpt !== rec.recipient) continue;
    s.send(sub.topic, 'postgres_changes', { ids: [sub.id], data: { type: 'INSERT', schema: 'public', table: 'dms', commit_timestamp: now(), record: rec, columns: [], errors: null } }, null, sub.joinRef);
  }
}
async function handle(route) {
  const req = route.request(), url = new URL(req.url()), path = url.pathname, m = req.method();
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  if (m === 'OPTIONS') return json(undefined, 204);
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  if (path === '/auth/v1/signup') {
    const u = { id: uuid(), aud: 'authenticated', role: 'authenticated', is_anonymous: true, identities: [], app_metadata: {}, user_metadata: {}, created_at: now() };
    users[u.id] = u; const t = jwt(u);
    return json({ access_token: t, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: u });
  }
  if (path === '/auth/v1/user') { const u = users[uidOf(req)]; return u ? json(u) : json({ msg: 'no' }, 401); }
  if (path === '/auth/v1/logout') return json(undefined, 204);
  if (path.startsWith('/auth/v1/token')) { const u = users[(body.refresh_token || '').slice(2)]; return json({ access_token: jwt(u), token_type: 'bearer', expires_in: 3600, refresh_token: body.refresh_token, user: u }); }
  const u = uidOf(req);
  if (path.startsWith('/rest/v1/rpc/')) { const fn = path.split('/').pop(); try { return json(rpc[fn](u, body || {})); } catch (e) { return json({ message: e.message, code: e.code }, 409); } }
  const tbl = path.split('/').pop(); if (!db[tbl]) return json({ message: 'no table ' + tbl }, 404);
  const P = url.searchParams, single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
  const pref = req.headers()['prefer'] || '';
  let res;
  if (m === 'GET') {
    if (tbl === 'profiles') db.profiles.forEach(r => prof(r.id));
    res = filt(db[tbl], P);
    if (tbl === 'messages') { const g = (db.profiles.find(p => p.id === u) || {}).guild_id; res = res.filter(r => r.guild_id === g); }
    if (tbl === 'saves') res = res.filter(r => r.user_id === u);
    if (tbl === 'friends') res = res.filter(r => r.a === u || r.b === u);
    if (tbl === 'blocks') res = res.filter(r => r.user_id === u);
    if (tbl === 'dms') res = res.filter(r => r.sender === u || r.recipient === u);
    res = res.map(r => ({ ...r }));
  } else if (m === 'POST') {
    const rows = (Array.isArray(body) ? body : [body]).map(r => ({ ...r }));
    res = [];
    for (const r of rows) {
      if (tbl === 'duels') Object.assign(r, { id: r.id || uuid(), status: 'open', created_at: now() });
      if (tbl === 'guilds') { if (db.guilds.some(g => g.name === r.name)) return json({ message: 'duplicate key value violates unique constraint', code: '23505' }, 409); Object.assign(r, { id: uuid(), created_at: now() }); }
      if (tbl === 'messages') Object.assign(r, { id: seq++, created_at: now() });
      if (tbl === 'dms') { if (r.sender !== u || !areFriends(r.sender, r.recipient)) return json({ message: 'new row violates row-level security policy', code: '42501' }, 403); Object.assign(r, { id: seq++, seen: false, created_at: now() }); }
      if (tbl === 'duels' && r.target && !areFriends(u, r.target)) return json({ message: 'new row violates row-level security policy', code: '42501' }, 403);
      const keys = pk[tbl];
      const ex = keys && db[tbl].find(x => keys.every(k => String(x[k]) === String(r[k])));
      if (tbl === 'profiles') { for (const k of ['guild_id', 'guild_role', 'week_lit', 'week_key', 'joined_at', 'duel_pts', 'duel_w', 'duel_l', 'code']) delete r[k]; const tg = ex || prof(r.id); Object.assign(tg, r); res.push(tg); continue; }
      if (ex && pref.includes('merge-duplicates')) { Object.assign(ex, r); res.push(ex); }
      else if (ex) return json({ message: 'duplicate', code: '23505' }, 409);
      else { db[tbl].push(r); res.push(r); if (tbl === 'messages') broadcast(r); if (tbl === 'dms') broadcastDm(r); }
    }
  } else if (m === 'PATCH') {
    res = filt(db[tbl], P); const b2 = { ...body }; if (tbl === 'profiles') for (const k of ['guild_id', 'guild_role', 'week_lit', 'week_key', 'joined_at', 'duel_pts', 'duel_w', 'duel_l']) delete b2[k]; for (const r of res) Object.assign(r, b2);
  }
  if (!pref.includes('return=representation') && m !== 'GET') return json(undefined, 201);
  if (single) return res.length === 1 ? json(res[0]) : json({ message: 'not single', code: 'PGRST116' }, 406);
  return json(res);
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
async function player(name, opts, q = '') {
  const ctx = await browser.newContext(opts);
  await ctx.route(/online-config\.json/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: SB, key: 'anon-test', google: true }) }));
  await ctx.route(SB + '/**', handle);
  await ctx.routeWebSocket(/mock\.supabase\.co/, ws => {
    const s = { subs: [], send(topic, event, payload, ref, joinRef) { ws.send(s.arr ? JSON.stringify([joinRef, ref, topic, event, payload]) : JSON.stringify({ topic, event, payload, ref, join_ref: joinRef })); } };
    sockets.push(s);
    ws.onMessage(raw => {
      let m = JSON.parse(raw), arr = Array.isArray(m);
      s.arr = arr;
      const [joinRef, ref, topic, event, payload] = arr ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      if (event === 'phx_join') {
        const pc = ((payload.config || {}).postgres_changes || []).map((c, i) => ({ id: 100 + i, ...c }));
        for (const c of pc) { const g = /guild_id=eq\.(.*)/.exec(c.filter || ''); if (g) s.subs.push({ id: c.id, gid: g[1], topic, joinRef }); const rc = /recipient=eq\.(.*)/.exec(c.filter || ''); if (rc) s.subs.push({ id: c.id, rcpt: rc[1], topic, joinRef }); }
        s.send(topic, 'phx_reply', { status: 'ok', response: { postgres_changes: pc } }, ref, joinRef);
      } else s.send(topic, 'phx_reply', { status: 'ok', response: {} }, ref, joinRef);
    });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`[${name}] console: ${m.text()}`); });
  // Joueur qui a déjà joué 2 parties : la proposition en ligne s'affiche au lancement
  await page.addInitScript(n => { if (!localStorage.getItem('orbiluce.save.v1')) localStorage.setItem('orbiluce.save.v1', JSON.stringify({ name: n, plays: 2, xp: 50, named: 1 })); }, name);
  await page.goto(BASE + q); await page.waitForTimeout(1500);
  return { ctx, page };
}
const log = (...a) => console.log(...a);
const st = p => p.evaluate(() => { const O = window.__orbiluce.Online(); return O.state; });
// Joue une partie de duel jusqu'à un score, puis meurt
async function playDuel(page, target) {
  return page.evaluate(async t => {
    const { G } = window.__orbiluce;
    const aimOK = () => { const p = G.p; if (p.mode !== 'orbit') return false; const tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir;
      return G.world.stars.some(s => { if (s.lit || s.dead) return false; const rx = s.x - p.x, ry = s.y - p.y, al = rx * tx + ry * ty; return al > 0 && al < 600 && Math.abs(rx * ty - ry * tx) < s.r * 0.5; }); };
    const t0 = performance.now();
    while (G.state === 'play' && G.score < t && performance.now() - t0 < 40000) { if (aimOK()) G.launch(); await new Promise(r => setTimeout(r, 8)); }
    if (G.state === 'play') { G.reviveLeft = 0; G.die('quit'); }
    while (G.state !== 'over') await new Promise(r => setTimeout(r, 50));
    return { score: G.score, rec: G.rec.length, ghost: G.ghost ? G.ghost.length : 0 };
  }, target);
}

const A = await player('Astra', {});
log('A dialog visible:', await A.page.isVisible('#sOnline'));
await A.page.click('#bOnYes'); await A.page.waitForTimeout(1500);
log('A state:', await st(A.page), 'chip:', await A.page.textContent('#tOnline'));
log('profiles/saves after A:', db.profiles.length, db.saves.length);

// Duel : A ne trouve personne, sa partie devient un défi
await A.page.click('#bDuel'); await A.page.waitForTimeout(800);
await A.page.screenshot({ path: '/tmp/shots/on-duels-A.png' });
await A.page.click('#bDuelGo'); await A.page.waitForTimeout(600);
const ra = await playDuel(A.page, 150); await A.page.waitForTimeout(1500);
log('A duel run:', ra, 'kicker:', await A.page.textContent('#oKicker'), '| duels in db:', db.duels.length, db.duels[0] && db.duels[0].status);
await A.page.screenshot({ path: '/tmp/shots/on-over-A.png' });

// Daily : A soumet un score au classement mondial
await A.page.evaluate(() => { const { Board, Save } = window.__orbiluce; Save.d.daily = { date: 0, best: 0 }; return Board.submit(Save.d.name, 321); });
await A.page.click('#bMenu'); await A.page.waitForTimeout(300);

// Constellation : A fonde « Orion », écrit un message
await A.page.click('#bGuild'); await A.page.waitForTimeout(800);
await A.page.fill('#gName', 'Orion'); await A.page.click('#bGCreate'); await A.page.waitForTimeout(1200);
log('A guild title:', await A.page.textContent('#guTitle'), '| A profile guild:', db.profiles.find(p => p.name === 'Astra').guild_id);
await A.page.click('[data-tab="chat"]'); await A.page.fill('#gMsg', 'Bienvenue dans Orion !'); await A.page.press('#gMsg', 'Enter'); await A.page.waitForTimeout(800);
log('A chat:', await A.page.textContent('#gChat'));

// Joueur B (iPhone)
const B = await player('Bel', devices['iPhone 13']);
await B.page.tap('#bOnYes'); await B.page.waitForTimeout(1500);
log('B state:', await st(B.page));
await B.page.tap('#bDaily'); await B.page.waitForTimeout(1200);
log('B board:', (await B.page.textContent('#dBoard')).replace(/\s+/g, ' '), '| note:', await B.page.textContent('#dBoardNote'));
await B.page.screenshot({ path: '/tmp/shots/on-daily-B.png' });
await B.page.tap('#sDaily [data-close]'); await B.page.waitForTimeout(300);
// B relève le duel de A
await B.page.tap('#bDuel'); await B.page.waitForTimeout(800);
await B.page.tap('#bDuelGo'); await B.page.waitForTimeout(1500);
log('B hud:', await B.page.textContent('#hProg'));
await B.page.screenshot({ path: '/tmp/shots/on-ghost-B.png' });
const rb = await playDuel(B.page, 400); await B.page.waitForTimeout(1500);
log('B duel run:', rb, 'kicker:', await B.page.textContent('#oKicker'), '| best:', await B.page.textContent('#oBest'), '| duel:', db.duels[0].status, db.duels[0].c_score, db.duels[0].o_score);
await B.page.waitForTimeout(800);
log('B rank line:', (await B.page.textContent('#oRank')).replace(/\s+/g, ' '), '| pts A/B:', prof(db.profiles.find(p => p.name === 'Astra').id).duel_pts, prof(db.profiles.find(p => p.name === 'Bel').id).duel_pts);
await B.page.screenshot({ path: '/tmp/shots/on-over-B.png' });
await B.page.tap('#bMenu'); await B.page.waitForTimeout(300);
// B rejoint Orion et voit le message ; A reçoit la réponse en direct
await B.page.tap('#bGuild'); await B.page.waitForTimeout(1000);
await B.page.tap('[data-join]'); await B.page.waitForTimeout(1200);
log('B chat:', await B.page.textContent('#gChat'));
await B.page.tap('[data-tab="chat"]'); await B.page.fill('#gMsg', 'Salut Astra'); await B.page.tap('#gForm button'); await B.page.waitForTimeout(1200);
log('A chat (live):', await A.page.textContent('#gChat'));
await B.page.screenshot({ path: '/tmp/shots/on-guild-B.png' });
// Rangs : A (Étoile polaire) nomme B Astre et écrit une devise ; B voit les rangs
log('roles:', JSON.stringify(db.profiles.filter(p => p.guild_id).map(p => [p.name, p.guild_role])));
await A.page.click('#sGuild [data-close]'); await A.page.click('#bGuild'); await A.page.waitForTimeout(1000);
log('A rank line:', await A.page.textContent('.myrank'));
await A.page.click('[data-tab="members"]'); await A.page.click('.gmem [data-more]'); await A.page.click('[data-act^="up:"]'); await A.page.waitForTimeout(1000);
await A.page.click('#bGEdit'); await A.page.fill('#gMotto', 'Ensemble, on rallume la nuit'); await A.page.click('.gedit [data-col]:nth-child(4)'); await A.page.click('#bGInfo'); await A.page.waitForTimeout(1000);
log('after promote:', JSON.stringify(db.profiles.filter(p => p.guild_id).map(p => [p.name, p.guild_role])), '| guild:', JSON.stringify(db.guilds.map(g => [g.name, g.motto, g.color])));
await A.page.click('[data-tab="members"]'); await A.page.waitForTimeout(200);
await A.page.screenshot({ path: '/tmp/shots/on-guild-members-A.png' });
await B.page.tap('#sGuild [data-close]'); await B.page.tap('#bGuild'); await B.page.waitForTimeout(1000);
log('B rank line:', await B.page.textContent('.myrank'), '| B motto:', await B.page.textContent('.motto'), '| B chat:', await B.page.textContent('#gChat'));
await B.page.tap('[data-tab="members"]'); log('B action buttons on A:', await B.page.locator('[data-more]').count());
await B.page.tap('[data-tab="event"]');
await B.page.screenshot({ path: '/tmp/shots/on-guild-B2.png' });
// Événement : B joue une partie Infini, ses étoiles comptent pour Orion
await B.page.tap('#sGuild [data-close]'); await B.page.waitForTimeout(200);
await B.page.evaluate(() => window.__orbiluce.UI.start('endless'));
const re = await playDuel(B.page, 120); await B.page.waitForTimeout(1500);
log('B endless lit:', await B.page.evaluate(() => window.__orbiluce.G.lit), '-> guild_stats:', JSON.stringify(db.guild_stats), '| B week_lit:', db.profiles.find(p => p.name === 'Bel').week_lit);
await B.page.tap('#bMenu'); await B.page.waitForTimeout(200); await B.page.tap('#bGuild'); await B.page.waitForTimeout(1000);
log('B top contributors:', (await B.page.textContent('[data-pane="event"] .board')).replace(/\s+/g, ' '));
await B.page.tap('[data-tab="chat"]');
// Filtre : A écrit un gros mot, B le voit masqué ; B masque A
await A.page.click('[data-tab="chat"]'); await A.page.fill('#gMsg', 'quelle merde ce trou noir'); await A.page.press('#gMsg', 'Enter'); await A.page.waitForTimeout(1000);
log('B sees:', await B.page.textContent('#gChat'));
await B.page.tap('#gChat p >> nth=0'); await B.page.tap('#gChat p >> nth=0'); await B.page.waitForTimeout(400);
log('B after mute:', await B.page.textContent('#gChat'));

// Pastilles sur l'écran titre de A : défi relevé + message de Bel
await A.page.click('#sGuild [data-close]'); await A.page.waitForTimeout(200);
await A.page.evaluate(() => window.__orbiluce.Online().badges(true)); await A.page.waitForTimeout(800);
log('A badges: duel', await A.page.isVisible('#tDuelDot'), await A.page.textContent('#tDuel'), '| guild', await A.page.isVisible('#tGuildDot'), await A.page.textContent('#tGuild'));
log('B streak:', await B.page.evaluate(() => JSON.stringify(window.__orbiluce.Save.d.streak)));
// A voit le résultat de son défi
await A.page.click('#bDuel'); await A.page.waitForTimeout(1200);
log('A duels:', (await A.page.textContent('#duBody')).replace(/\s+/g, ' ').slice(0, 300), '| A title duel text:', await A.page.textContent('#tDuel'));
await A.page.screenshot({ path: '/tmp/shots/on-duels-rank-A.png' });

// Code de récupération : A crée un code, un nouvel appareil C le restaure
await A.page.click('#sDuel [data-close]'); await A.page.click('#bProfile'); await A.page.waitForTimeout(500);
await A.page.click('#bAcCode'); await A.page.waitForTimeout(800);
const code = await A.page.textContent('#pAcct .code');
await A.page.screenshot({ path: '/tmp/shots/on-profile-A.png' });
const C = await player('Nouveau', {});
await C.page.click('#bOnYes'); await C.page.waitForTimeout(1500);
await C.page.click('#bProfile'); await C.page.waitForTimeout(400);
await C.page.fill('#acCode', code.toLowerCase()); await C.page.click('#bAcClaim'); await C.page.waitForTimeout(1200);
log('code', code, '-> C name:', await C.page.inputValue('#pName'));

// Invitation : D arrive par le lien ?c=<Orion> et rejoint en un geste ; A partage le lien d'invitation
const orion = db.guilds.find(g => g.name === 'Orion').id;
const D = await player('Dune', devices['Pixel 7'], '?c=' + orion);
log('D url after boot:', D.page.url().replace(BASE, '/'), '| online dialog:', await D.page.isVisible('#sOnline'));
await D.page.tap('#bOnYes'); await D.page.waitForTimeout(2500);
log('D invite card:', (await D.page.textContent('.ginvite').catch(() => 'absente')).replace(/\s+/g, ' '));
await D.page.screenshot({ path: '/tmp/shots/on-invite-D.png' });
await D.page.tap('.ginvite [data-join]'); await D.page.waitForTimeout(1200);
log('D joined:', await D.page.textContent('#guTitle'), '| D rank:', await D.page.textContent('.myrank'));
await C.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await C.page.click('#sProfile [data-close]').catch(() => {}); await C.page.evaluate(() => document.querySelectorAll('.screen').forEach(s => s.hidden = true));
await C.page.evaluate(() => window.__orbiluce.Online().openGuild()); await C.page.waitForTimeout(1200);
await C.page.click('#bGInvite'); await C.page.waitForTimeout(400);
log('C invite button:', await C.page.textContent('#bGInvite'), '| clipboard:', await C.page.evaluate(() => navigator.clipboard.readText()));
// Partage du score après une partie
await C.page.evaluate(() => { document.querySelectorAll('.screen').forEach(s => s.hidden = true); window.__orbiluce.UI.start('endless'); });
await playDuel(C.page, 60); await C.page.waitForTimeout(1500);
await C.page.click('#bShare'); await C.page.waitForTimeout(300);
log('C share:', await C.page.textContent('#bShare'), '|', await C.page.evaluate(() => navigator.clipboard.readText()));
await C.page.click('#bMenu');

// Contacts : D ajoute C par code ; C accepte ; ils discutent en direct ; C défie D ; D relève ; E arrive par lien ?ami=
await D.page.tap('#sGuild [data-close]').catch(() => {}); await D.page.evaluate(() => (window.__orbiluce.UI.closeOverlays(), window.__orbiluce.UI.show('sTitle')));
await D.page.evaluate(() => window.__orbiluce.UI.refreshTitle()); await D.page.waitForTimeout(300);
await D.page.tap('#bContacts'); await D.page.waitForTimeout(1200);
const cCode = prof(db.profiles.find(p => p.name === 'Astra' && db.saves.some(x => x.user_id === p.id) && p.id === db.recovery[0].user_id).id).code;
await D.page.fill('#coCode', cCode.toLowerCase()); await D.page.tap('#bCoAdd'); await D.page.waitForTimeout(1000);
log('D add C:', await D.page.textContent('#coMsg'), '| D rank line on friendly:', '', '| friends:', JSON.stringify(db.friends.map(f => f.status)));
await C.page.evaluate(() => { (window.__orbiluce.UI.closeOverlays(), window.__orbiluce.UI.show('sTitle')); window.__orbiluce.Online().badges(true); }); await C.page.waitForTimeout(1200);
log('C contacts dot:', await C.page.isVisible('#tCoDot'));
await C.page.click('#bContacts'); await C.page.waitForTimeout(1200);
await C.page.click('[data-acc]'); await C.page.waitForTimeout(1200);
log('C friends list:', (await C.page.textContent('#coBody')).replace(/\s+/g, ' ').slice(0, 160));
await C.page.click('[data-chat]'); await D.page.waitForTimeout(300);
await D.page.tap('[data-back]').catch(() => {}); await D.page.evaluate(() => window.__orbiluce.Contacts ? 0 : 0);
await D.page.evaluate(() => (window.__orbiluce.UI.closeOverlays(), window.__orbiluce.UI.show('sTitle'))); await D.page.tap('#bContacts'); await D.page.waitForTimeout(1200);
await D.page.tap('[data-chat]'); await D.page.waitForTimeout(1200);
await C.page.fill('#coMsgIn', 'Salut Dune, on fait un duel ?'); await C.page.press('#coMsgIn', 'Enter'); await C.page.waitForTimeout(1200);
log('D sees DM live:', await D.page.textContent('#coChat'));
await D.page.fill('#coMsgIn', 'Carrément !'); await D.page.tap('#coForm button'); await D.page.waitForTimeout(1000);
log('C sees DM live:', await C.page.textContent('#coChat'));
await D.page.screenshot({ path: '/tmp/shots/on-dm-D.png' });
// Fiche + défi direct
await C.page.click('#bCoFiche'); await C.page.waitForTimeout(1000);
log('C sees D card:', (await C.page.textContent('#coBody')).replace(/\s+/g, ' ').slice(0, 220));
await C.page.screenshot({ path: '/tmp/shots/on-card-C.png' });
await C.page.click('#bPDuel'); await C.page.waitForTimeout(800);
const rc = await playDuel(C.page, 120); await C.page.waitForTimeout(1500);
log('C direct duel:', await C.page.textContent('#oKicker'), '| duel target:', db.duels.filter(d => d.target).length);
await C.page.click('#bMenu');
await D.page.evaluate(() => { (window.__orbiluce.UI.closeOverlays(), window.__orbiluce.UI.show('sTitle')); window.__orbiluce.Online().badges(true); }); await D.page.waitForTimeout(1200);
log('D title duel text:', await D.page.textContent('#tDuel'));
await D.page.tap('#bDuel'); await D.page.waitForTimeout(1200);
await D.page.tap('[data-take]'); await D.page.waitForTimeout(1200);
log('D hud:', await D.page.textContent('#hProg'));
await playDuel(D.page, 200); await D.page.waitForTimeout(1800);
log('D result:', await D.page.textContent('#oKicker'), '| rank line:', await D.page.textContent('#oRank'), '| D pts:', prof(db.profiles.find(p => p.name === 'Dune').id).duel_pts);
await D.page.tap('#bMenu');
// Lien d'ami
const E = await player('Eko', devices['iPhone 13'], '?ami=' + cCode);
await E.page.tap('#bOnYes'); await E.page.waitForTimeout(2500);
log('E after link:', await E.page.isVisible('#sContacts'), '| friends:', db.friends.length, JSON.stringify(db.friends.map(f => f.status)));
// Bloquer : D bloque C, C ne peut plus écrire
await D.page.evaluate(() => (window.__orbiluce.UI.closeOverlays(), window.__orbiluce.UI.show('sTitle'))); await D.page.tap('#bContacts'); await D.page.waitForTimeout(1000);
await D.page.tap('#coBody [data-person]'); await D.page.waitForTimeout(1000); await D.page.tap('#bPBlock'); await D.page.tap('#bPBlock'); await D.page.waitForTimeout(1000);
log('blocks:', db.blocks.length, '| friends ok:', db.friends.filter(f => f.status === 'ok').length);

// Suppression du compte de B
await B.page.tap('#sGuild [data-close]'); await B.page.tap('#bProfile'); await B.page.waitForTimeout(400);
await B.page.tap('#bAcDel'); await B.page.tap('#bAcDel'); await B.page.waitForTimeout(1200);
log('B after delete:', await st(B.page), '| B rows left:', db.profiles.filter(p => p.name === 'Bel').length, db.saves.length);

log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'Aucune erreur');
await browser.close();
