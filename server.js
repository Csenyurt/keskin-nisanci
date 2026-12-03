// Keskin Nişancı – Ahmet Oyun Dünyası · oyun sunucusu
// Görevleri: oyunu sunmak, her girişte sahibin onayını almak, parti odalarını
// ve admin/ban kayıtlarını tutmak. Dışarıdan paket gerektirmez (saf Node.js).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 3020;
const DIR = __dirname;
const DATA_DIR = path.join(DIR, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

// ---------------- kalıcı durum ----------------
let state = { owner: null, names: {}, docs: {} };
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
try { state = Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); } catch (e) {}
if (!state.abuse) state.abuse = { on: /^(1|evet|yes|true)$/i.test(process.env.ADMIN_ABUSE || ''), id: process.env.ADMIN_ABUSE_ID || 'abuse1' };
if (/^(1|evet|yes|true)$/i.test(process.env.SAHIP_SIFIRLA || '')) { state.owner = null; console.log('Sahip sıfırlandı'); }
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(state)); fs.renameSync(STATE_FILE + '.tmp', STATE_FILE); } catch (e) { console.error('kayıt hatası', e.message); } }, 300); }
const pubOf = dev => crypto.createHash('sha256').update('kn:' + dev).digest('hex').slice(0, 20);
const rid = (n = 18) => crypto.randomBytes(n).toString('base64url');
const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, 16);
function docState() { const d = state.docs['mod/state'] || {}; return { owner: state.owner, admins: Array.isArray(d.admins) ? d.admins.filter(x => typeof x === 'string' && x !== state.owner) : [] }; }
function bans() { const d = state.docs['mod/bans'] || {}; return Array.isArray(d.bans) ? d.bans.filter(x => typeof x === 'string') : []; }
const isAdminPub = p => !!p && (p === state.owner || docState().admins.includes(p));

// ---------------- dosyalar ----------------
const read = f => fs.readFileSync(path.join(DIR, f));
let GAME = null;
function gameHtml(ticket) {
  if (!GAME) GAME = read('game.html').toString();
  const ab = state.abuse && state.abuse.on ? state.abuse.id : '';
  return GAME.replace('<!--KN_NET-->', `<script>window.KN_TICKET=${JSON.stringify(ticket)};window.KN_ABUSE=${JSON.stringify(ab)};</script><script src="/kn-net.js"></script>`);
}

// ---------------- biletler (her giriş için tek kullanımlık) ----------------
const tickets = new Map(); // ticket -> {pub, name, owner, t, html:false, ws:false}
function issueTicket(pub, name) { const t = rid(); tickets.set(t, { pub, name, owner: pub === state.owner, t: Date.now(), html: false, ws: false }); return t; }
setInterval(() => { const now = Date.now(); for (const [k, v] of tickets) if (now - v.t > 12 * 3600e3 || (!v.html && now - v.t > 5 * 60e3)) tickets.delete(k); }, 60e3);

// ---------------- HTTP ----------------
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, type, body, extra) => { res.writeHead(code, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }, extra || {})); res.end(body); };
  try {
    if (u.pathname === '/' || u.pathname === '/index.html') return send(200, 'text/html; charset=utf-8', read('gate.html'));
    if (u.pathname === '/kn-net.js') return send(200, 'application/javascript; charset=utf-8', read('kn-net.js'));
    if (u.pathname === '/play') {
      const t = u.searchParams.get('t') || '';const tk = tickets.get(t);
      if (!tk || tk.html) return send(302, 'text/plain', 'Yeniden giriş gerekli', { Location: '/' });
      tk.html = true;
      return send(200, 'text/html; charset=utf-8', gameHtml(t));
    }
    const tm = u.pathname.match(/^\/tex\/([a-z0-9_]+\.jpg)$/);
    if (tm) { let b; try { b = read('tex/' + tm[1]); } catch (e) { return send(404, 'text/plain', 'Yok'); } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }); return res.end(b); }
    if (u.pathname === '/saglik') return send(200, 'text/plain', 'ok');
    send(404, 'text/plain; charset=utf-8', 'Bulunamadı');
  } catch (e) { console.error(e); send(500, 'text/plain', 'Hata'); }
});

// ---------------- minik WebSocket ----------------
function wsAccept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return null; }
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  socket.setNoDelay(true);
  const c = { socket, buf: Buffer.alloc(0), frag: [], alive: true, closed: false, onmsg: null, onclose: null };
  c.send = obj => { if (c.closed) return; const data = Buffer.from(JSON.stringify(obj)); let h;
    if (data.length < 126) { h = Buffer.from([0x81, data.length]); }
    else if (data.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(data.length, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(data.length), 2); }
    try { socket.write(Buffer.concat([h, data])); } catch (e) {} };
  c.raw = (op, payload = Buffer.alloc(0)) => { if (c.closed) return; try { socket.write(Buffer.concat([Buffer.from([0x80 | op, payload.length]), payload])); } catch (e) {} };
  c.close = () => { if (c.closed) return; c.raw(0x8); c.closed = true; try { socket.end(); } catch (e) {} setTimeout(() => { try { socket.destroy(); } catch (e) {} }, 1000); fin(); };
  let finished = false; const fin = () => { if (finished) return; finished = true; c.closed = true; c.onclose && c.onclose(); };
  socket.on('data', d => {
    c.buf = Buffer.concat([c.buf, d]);
    if (c.buf.length > 1 << 20) return c.close();
    while (c.buf.length >= 2) {
      const b0 = c.buf[0], b1 = c.buf[1], op = b0 & 15, finBit = b0 & 128, masked = b1 & 128; let len = b1 & 127, off = 2;
      if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 256 * 1024) return c.close();
      const need = off + (masked ? 4 : 0) + len; if (c.buf.length < need) return;
      let payload = c.buf.slice(off + (masked ? 4 : 0), need);
      if (masked) { const m = c.buf.slice(off, off + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
      c.buf = c.buf.slice(need);
      if (op === 0x8) { c.close(); return; }
      if (op === 0x9) { c.raw(0xA, payload.slice(0, 125)); continue; }
      if (op === 0xA) { c.alive = true; continue; }
      if (op === 0x1 || op === 0x0) {
        c.frag.push(payload);
        if (finBit) { const txt = Buffer.concat(c.frag).toString('utf8'); c.frag = []; let m; try { m = JSON.parse(txt); } catch (e) { continue; } if (m && typeof m === 'object' && c.onmsg) { try { c.onmsg(m); } catch (e) { console.error('mesaj hatası', e); } } }
      }
    }
  });
  socket.on('close', fin); socket.on('error', fin); socket.on('end', fin);
  return c;
}

// ---------------- bağlantılar ----------------
const sessions = new Set();      // oyun içi (onaylı) bağlantılar
const pending = new Map();       // istek id -> {name, pub, c}
const resumes = new Map();       // oturum anahtarı -> {pub, name, owner}
const rooms = new Map();         // oda adı -> Map(peer -> sess)
const ownerSessions = () => [...sessions].filter(s => s.pub === state.owner);
function toOwner(msg) { ownerSessions().forEach(s => s.c.send(msg)); }
function pendingList() { return [...pending.entries()].map(([id, p]) => ({ id, name: p.name })); }
function broadcastDoc(p) { const data = p === 'mod/state' ? docState() : (state.docs[p] || null); for (const s of sessions) s.c.send({ t: 'doc', path: p, data }); }
function kickBanned() { const b = bans(); for (const s of [...sessions]) if (b.includes(s.pub) && s.pub !== state.owner) { s.c.send({ t: 'kicked', why: 'ban' }); s.c.close(); } for (const [id, p] of [...pending]) if (b.includes(p.pub)) { p.c.send({ t: 'denied', why: 'ban' }); pending.delete(id); toOwner({ t: 'reqgone', id }); } }

server.on('upgrade', (req, socket) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws') { socket.destroy(); return; }
  const c = wsAccept(req, socket); if (!c) return;
  let sess = null, reqId = null; let msgCount = 0, msgT = Date.now();
  c.onmsg = m => {
    const now = Date.now(); if (now - msgT > 1000) { msgT = now; msgCount = 0; } if (++msgCount > 120) return; // taşma koruması
    // ---- giriş kapısı ----
    if (m.t === 'hello') {
      if (sess || reqId) return;
      const dev = String(m.dev || ''); if (dev.length < 16 || dev.length > 80) return c.send({ t: 'denied', why: 'bad' });
      const pub = pubOf(dev);
      if (bans().includes(pub) && pub !== state.owner) return c.send({ t: 'denied', why: 'ban' });
      let firstOwner = false;
      if (!state.owner) { state.owner = pub; state.docs['mod/state'] = docState(); firstOwner = true; save(); console.log('Sahip kaydedildi'); }
      const name = cleanName(m.name);
      if (pub === state.owner) { if (name) { state.names[pub] = name; save(); } return c.send({ t: 'ok', ticket: issueTicket(pub, name || state.names[pub] || 'Sahip'), owner: true, first: firstOwner }); }
      if (!name) return c.send({ t: 'needname' });
      reqId = rid(9); pending.set(reqId, { name, pub, c });
      state.names[pub] = name; save();
      toOwner({ t: 'req', id: reqId, name });
      return c.send({ t: 'wait', ownerOnline: ownerSessions().length > 0 });
    }
    if (m.t === 'cancel') { if (reqId) { pending.delete(reqId); toOwner({ t: 'reqgone', id: reqId }); reqId = null; } return; }
    // ---- oyun oturumu ----
    if (m.t === 'auth' || m.t === 'resume') {
      if (sess) return;
      let info = null;
      if (m.t === 'auth') { const tk = tickets.get(String(m.ticket || '')); if (tk && tk.html && !tk.ws && pubOf(String(m.dev || '')) === tk.pub) { tk.ws = true; info = { pub: tk.pub, name: tk.name }; } }
      else { const r = resumes.get(String(m.key || '')); if (r && pubOf(String(m.dev || '')) === r.pub) info = r; }
      if (!info || (bans().includes(info.pub) && info.pub !== state.owner)) { c.send({ t: 'authfail' }); return c.close(); }
      const key = m.t === 'resume' ? String(m.key) : rid(); resumes.set(key, info);
      sess = { c, pub: info.pub, name: info.name, rooms: new Map() }; sessions.add(sess);
      const owner = sess.pub === state.owner;
      c.send({ t: 'authok', id: sess.pub, owner, key, abuse: state.abuse.on ? state.abuse.id : '', docs: { 'mod/state': docState(), 'mod/bans': state.docs['mod/bans'] || null }, pending: owner ? pendingList() : [] });
      return;
    }
    if (!sess) return;
    if (m.t === 'decide') {
      if (sess.pub !== state.owner) return;
      const p = pending.get(String(m.id || '')); if (!p) return;
      pending.delete(String(m.id)); toOwner({ t: 'reqgone', id: m.id });
      if (m.ok) p.c.send({ t: 'ok', ticket: issueTicket(p.pub, p.name) }); else p.c.send({ t: 'denied', why: 'no' });
      return;
    }
    if (m.t === 'rooms') {
      if (sess.pub !== state.owner) return c.send({ t: 'roomsres', rid: m.rid, list: [] });
      const list = [];
      for (const [name, R] of rooms) { if (!name.startsWith('kn-')) continue; const ps = [...R.values()]; const host = ps.find(x => x.presence && x.presence.h === 1);
        list.push({ room: name, code: name.slice(3), n: ps.length, host: host ? cleanName(host.presence.n) || 'Oyuncu' : '?', st: host && host.presence.st === 'game' ? 'game' : 'lobby', names: ps.slice(0, 8).map(x => cleanName(x.presence && x.presence.n) || 'Oyuncu'), mine: ps.some(x => x.sess === sess) }); }
      return c.send({ t: 'roomsres', rid: m.rid, list });
    }
    if (m.t === 'endroom') {
      if (sess.pub !== state.owner) return;
      const name = String(m.room || ''); const R = rooms.get(name); if (!R) return;
      for (const [pid, x] of [...R]) { x.sess.rooms.delete(name); x.sess.c.send({ t: 'roomend', room: name }); }
      rooms.delete(name); return;
    }
    if (m.t === 'setabuse') {
      if (sess.pub !== state.owner) return;
      const on = !!m.on; state.abuse = { on, id: on ? 'ab' + Date.now().toString(36) : state.abuse.id }; save();
      for (const s of sessions) s.c.send({ t: 'abuse', id: on ? state.abuse.id : '' });
      return;
    }
    if (m.t === 'join') {
      const name = String(m.room || '').slice(0, 60); if (!/^[a-z0-9][a-z0-9_.-]*$/.test(name)) return c.send({ t: 'joinerr', rid: m.rid });
      if (sess.rooms.size >= 8) return c.send({ t: 'joinerr', rid: m.rid });
      let R = rooms.get(name); if (!R) { R = new Map(); rooms.set(name, R); }
      const peer = rid(9); const me = { sess, presence: {}, by: sess.pub }; R.set(peer, me); sess.rooms.set(name, peer);
      const list = [...R.entries()].map(([pid, x]) => ({ peer: pid, by: x.by, presence: x.presence }));
      c.send({ t: 'joined', rid: m.rid, room: name, peer, peers: list });
      for (const [pid, x] of R) if (pid !== peer) x.sess.c.send({ t: 'pj', room: name, peer, by: sess.pub, presence: {} });
      return;
    }
    if (m.t === 'pres') {
      const name = String(m.room || ''); const peer = sess.rooms.get(name); const R = rooms.get(name); if (!peer || !R) return;
      const me = R.get(peer); const patch = m.patch && typeof m.patch === 'object' ? m.patch : {};
      if (JSON.stringify(patch).length > 6000) return;
      for (const k of Object.keys(patch)) { if (patch[k] === null) delete me.presence[k]; else me.presence[k] = patch[k]; }
      for (const [pid, x] of R) if (pid !== peer) x.sess.c.send({ t: 'pu', room: name, peer, patch });
      return;
    }
    if (m.t === 'leave') { leaveRoom(sess, String(m.room || '')); return; }
    if (m.t === 'dbset') {
      const p = String(m.path || ''); const d = m.data && typeof m.data === 'object' ? m.data : {};
      let ok = false;
      if (p === 'mod/state' && sess.pub === state.owner) { const admins = Array.isArray(d.admins) ? [...new Set(d.admins.filter(x => typeof x === 'string' && x.length <= 40 && x !== state.owner))].slice(0, 50) : []; state.docs['mod/state'] = { owner: state.owner, admins }; ok = true; }
      else if (p === 'mod/bans' && isAdminPub(sess.pub)) { const prot = new Set([state.owner, ...docState().admins]); const list = Array.isArray(d.bans) ? [...new Set(d.bans.filter(x => typeof x === 'string' && x.length <= 40 && !prot.has(x)))].slice(0, 500) : []; state.docs['mod/bans'] = { bans: list }; ok = true; }
      if (ok) { save(); broadcastDoc(p); if (p === 'mod/bans') kickBanned(); }
      c.send({ t: 'dbres', rid: m.rid, ok });
      return;
    }
    if (m.t === 'prof') {
      const ids = Array.isArray(m.ids) ? m.ids.slice(0, 200) : []; const map = {};
      for (const id of ids) if (typeof id === 'string' && state.names[id]) map[id] = { name: state.names[id] };
      c.send({ t: 'profres', rid: m.rid, map });
      return;
    }
  };
  c.onclose = () => {
    if (reqId) { pending.delete(reqId); toOwner({ t: 'reqgone', id: reqId }); reqId = null; }
    if (sess) { for (const name of [...sess.rooms.keys()]) leaveRoom(sess, name); sessions.delete(sess); sess = null; }
  };
});
function leaveRoom(sess, name) {
  const peer = sess.rooms.get(name); if (!peer) return; sess.rooms.delete(name);
  const R = rooms.get(name); if (!R) return; R.delete(peer);
  if (!R.size) rooms.delete(name); else for (const x of R.values()) x.sess.c.send({ t: 'pl', room: name, peer });
}
// bağlantıları canlı tut
setInterval(() => { for (const s of sessions) s.c.raw(0x9); for (const p of pending.values()) p.c.raw(0x9); }, 25000);

server.listen(PORT, () => console.log('Keskin Nişancı sunucusu çalışıyor, port ' + PORT));
