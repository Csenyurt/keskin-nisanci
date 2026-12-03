// Oyunun sunucuyla konuşan parçası: parti odaları, admin/ban kayıtları,
// kimlik ve sahibin giriş onayları. Oyun bunu window.claude.use(...) ile kullanır.
(function () {
  'use strict';
  let dev = null;
  try { dev = localStorage.getItem('kn_dev'); } catch (e) {}
  const ticket = window.KN_TICKET;
  let ws = null, me = null, resumeKey = null, rq = 0, dead = false, everAuthed = false;
  const waits = new Map(), docs = {}, docSubs = {}, rooms = new Map();
  let readyRes; const ready = new Promise(r => readyRes = r);
  const send = o => { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(o)); } catch (e) {} } };
  const call = (o) => new Promise(res => { const id = ++rq; o.rid = id; waits.set(id, res); send(o); setTimeout(() => { if (waits.has(id)) { waits.delete(id); res(null); } }, 8000); });

  // ---------- ekran üstü kutular (onay istekleri vb.) ----------
  const css = document.createElement('style');
  css.textContent = `#knReq{position:fixed;right:12px;top:12px;z-index:99999;display:flex;flex-direction:column;gap:8px;max-width:330px;font-family:system-ui,sans-serif}
  .knR{background:rgba(10,20,40,.95);border:2px solid #ffd25e;border-radius:14px;padding:10px 12px;color:#fff;box-shadow:0 6px 24px #0008}
  .knR b{color:#ffd25e}.knR .bt{display:flex;gap:8px;margin-top:8px}.knR button{flex:1;border:0;border-radius:10px;padding:10px;font-weight:800;font-size:15px;cursor:pointer}
  .knOk{background:#2fbf5b;color:#fff}.knNo{background:#d33;color:#fff}
  #knMsg{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.85);display:none;align-items:center;justify-content:center;color:#fff;font:700 20px system-ui,sans-serif;text-align:center;padding:20px}
  #knMsg a{color:#ffd25e}`;
  document.head.appendChild(css);
  let reqBox = null, msgBox = null;
  function ui() { if (!reqBox) { reqBox = document.createElement('div'); reqBox.id = 'knReq'; document.body.appendChild(reqBox); msgBox = document.createElement('div'); msgBox.id = 'knMsg'; document.body.appendChild(msgBox); } }
  function bigMsg(html) { ui(); msgBox.innerHTML = html; msgBox.style.display = 'flex'; }
  function beep() { try { const A = new (window.AudioContext || window.webkitAudioContext)(); const o = A.createOscillator(), g = A.createGain(); o.frequency.value = 880; g.gain.value = .15; o.connect(g).connect(A.destination); o.start(); o.frequency.setValueAtTime(1320, A.currentTime + .12); g.gain.exponentialRampToValueAtTime(.001, A.currentTime + .35); o.stop(A.currentTime + .4); setTimeout(() => A.close(), 600); } catch (e) {} }
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  function addReq(r) { ui(); if (document.getElementById('kr_' + r.id)) return; const d = document.createElement('div'); d.className = 'knR'; d.id = 'kr_' + r.id;
    d.innerHTML = `🔔 <b>${esc(r.name)}</b> oyuna girmek istiyor<div class="bt"><button class="knOk">✅ Kabul</button><button class="knNo">❌ Reddet</button></div>`;
    d.querySelector('.knOk').onclick = () => { send({ t: 'decide', id: r.id, ok: true }); d.remove(); };
    d.querySelector('.knNo').onclick = () => { send({ t: 'decide', id: r.id, ok: false }); d.remove(); };
    reqBox.appendChild(d); beep(); }
  function delReq(id) { const d = document.getElementById('kr_' + id); if (d) d.remove(); }

  // ---------- bağlantı ----------
  function connect() {
    if (dead) return;
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => { if (resumeKey) send({ t: 'resume', key: resumeKey, dev }); else send({ t: 'auth', ticket, dev }); };
    ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } onMsg(m); };
    ws.onclose = () => { for (const R of rooms.values()) R.setConn(false); if (!dead) setTimeout(connect, everAuthed ? 1500 : 3000); };
    ws.onerror = () => {};
  }
  function onMsg(m) {
    if (m.t === 'authok') {
      everAuthed = true; resumeKey = m.key;
      me = { id: m.id, owner: !!m.owner }; KN.abuse = m.abuse || '';
      for (const p in m.docs) { docs[p] = m.docs[p]; fire(p); }
      (m.pending || []).forEach(addReq);
      for (const R of rooms.values()) R.rejoin();
      readyRes(true); return;
    }
    if (m.t === 'authfail') { dead = true; readyRes(false); if (everAuthed) { bigMsg('🔄 Oyun güncellendi, yenileniyor…'); setTimeout(() => location.replace('/'), 800); return; } bigMsg('Bu giriş artık geçerli değil.<br><br><a href="/">🔄 Yeniden giriş yap</a>'); return; }
    if (m.t === 'kicked') { dead = true; bigMsg('🚫 Oyundan çıkarıldın.'); return; }
    if (m.t === 'req') return addReq(m);
    if (m.t === 'abuse') { KN.abuse = m.id || ''; try { KN.onAbuse && KN.onAbuse(KN.abuse); } catch (e) { console.error(e); } return; }
    if (m.t === 'roomend') { const R = rooms.get(m.room); if (R) { R.left = true; rooms.delete(m.room); } try { KN.onRoomEnd && KN.onRoomEnd(m.room); } catch (e) { console.error(e); } return; }
    if (m.t === 'reqgone') return delReq(m.id);
    if (m.t === 'doc') { docs[m.path] = m.data; fire(m.path); return; }
    if (m.rid && waits.has(m.rid)) { const r = waits.get(m.rid); waits.delete(m.rid); r(m); }
    const R = m.room && rooms.get(m.room);
    if (R) R.onMsg(m);
  }

  // ---------- db (admin / ban kayıtları) ----------
  function fire(p) { const snap = { exists: docs[p] != null, data: () => docs[p], metadata: { fromCache: false } }; (docSubs[p] || []).forEach(f => { try { f(snap); } catch (e) { console.error(e); } }); }
  const db = { doc(p) { return {
    onSnapshot(fn) { (docSubs[p] = docSubs[p] || []).push(fn); setTimeout(() => { if (me) fn({ exists: docs[p] != null, data: () => docs[p], metadata: { fromCache: false } }); }, 0); return () => { docSubs[p] = (docSubs[p] || []).filter(f => f !== fn); }; },
    async set(data) { const r = await call({ t: 'dbset', path: p, data }); if (!r || !r.ok) throw new Error('not_permitted'); },
    async get() { return { exists: docs[p] != null, data: () => docs[p] }; } }; } };

  // ---------- kullanıcı ----------
  const user = {
    async isOwner() { return !!(me && me.owner); },
    async id() { return me ? me.id : null; },
    async canEdit() { return !!(me && me.owner); },
    async profiles(ids) { const r = await call({ t: 'prof', ids }); return (r && r.map) || {}; } };

  // ---------- odalar (parti) ----------
  function makeRoom(name) {
    const R = { name, myPeer: null, myPres: {}, map: new Map(), subs: new Set(), snap: Object.freeze([]), conn: false, pendingJoin: null, notifyT: 0 };
    function rebuild() { const arr = []; for (const [peer, x] of R.map) arr.push(Object.freeze({ peer, by: x.by, isMe: peer === R.myPeer, sameTab: peer === R.myPeer, kind: 'viewer', guest: false, presence: x.presence, updatedAt: x.updatedAt })); R.snap = Object.freeze(arr); }
    function notify() { if (R.notifyT) return; R.notifyT = setTimeout(() => { R.notifyT = 0; rebuild(); const ch = { peers: R.snap, joined: [], left: [], updated: [] }; R.subs.forEach(f => { try { f(ch); } catch (e) { console.error(e); } }); }, 30); }
    R.setConn = v => { R.conn = v; };
    R.onMsg = m => {
      if (m.t === 'pj') { R.map.set(m.peer, { by: m.by, presence: Object.freeze({}), updatedAt: Date.now() }); notify(); }
      else if (m.t === 'pl') { R.map.delete(m.peer); notify(); }
      else if (m.t === 'pu') { const x = R.map.get(m.peer); if (!x) return; const p = Object.assign({}, x.presence); for (const k in m.patch) { if (m.patch[k] === null) delete p[k]; else p[k] = m.patch[k]; } x.presence = Object.freeze(p); x.updatedAt = Date.now(); notify(); }
    };
    R.doJoin = async () => { const r = await call({ t: 'join', room: name }); if (!r || r.t !== 'joined') return false;
      R.myPeer = r.peer; R.map.clear(); for (const p of r.peers) R.map.set(p.peer, { by: p.by, presence: Object.freeze(p.peer === r.peer ? Object.assign({}, R.myPres) : (p.presence || {})), updatedAt: Date.now() });
      R.conn = true; if (Object.keys(R.myPres).length) send({ t: 'pres', room: name, patch: R.myPres }); notify(); return true; };
    R.rejoin = () => { if (!R.left) R.doJoin(); };
    const api = Object.freeze({
      name,
      presence(patch) { if (!patch || typeof patch !== 'object') return Promise.resolve(); for (const k in patch) { if (patch[k] === null) delete R.myPres[k]; else R.myPres[k] = patch[k]; }
        const x = R.map.get(R.myPeer); if (x) { x.presence = Object.freeze(Object.assign({}, R.myPres)); x.updatedAt = Date.now(); notify(); }
        send({ t: 'pres', room: name, patch }); return Promise.resolve(); },
      peers() { return R.snap; },
      onPeers(fn) { R.subs.add(fn); setTimeout(() => { rebuild(); try { fn({ peers: R.snap, joined: R.snap, left: [], updated: [] }); } catch (e) { console.error(e); } }, 0); return () => R.subs.delete(fn); },
      emit() { return Promise.resolve(); }, on() { return () => {}; },
      connected() { return !!(ws && ws.readyState === 1 && R.conn); },
      onConnection(fn) { setTimeout(() => fn(api.connected()), 0); return () => {}; },
      leave() { R.left = true; rooms.delete(name); send({ t: 'leave', room: name }); return Promise.resolve(); } });
    R.api = api; return R;
  }
  const lobby = Object.freeze({
    async join(name) { name = String(name || ''); const old = rooms.get(name); if (old) return old.api;
      const R = makeRoom(name); rooms.set(name, R); const ok = await R.doJoin(); if (!ok) { rooms.delete(name); const e = new Error('join'); e.code = 'upstream_error'; throw e; } return R.api; },
    peers() { return []; }, onPeers() { return () => {}; }, presence() { return Promise.resolve(); }, emit() { return Promise.resolve(); }, on() { return () => {}; }, connected() { return !!(ws && ws.readyState === 1); } });

  // sahibe özel komutlar (oyun bunları window.KN üzerinden kullanır)
  const KN = window.KN = { abuse: window.KN_ABUSE || '', onAbuse: null, onRoomEnd: null,
    isOwner: () => !!(me && me.owner),
    async rooms() { const r = await call({ t: 'rooms' }); return (r && r.list) || []; },
    endRoom(room) { send({ t: 'endroom', room }); },
    setAbuse(on) { send({ t: 'setabuse', on: !!on }); } };
  window.claude = Object.freeze({ async use(name) { const ok = await ready; if (!ok) return null; return name === 'room' ? lobby : name === 'db' ? db : name === 'user' ? user : null; } });
  if (!ticket || !dev) { dead = true; readyRes(false); document.addEventListener('DOMContentLoaded', () => bigMsg('Oyuna giriş sayfasından girmelisin.<br><br><a href="/">➡️ Giriş sayfası</a>')); return; }
  history.replaceState(null, '', '/');
  connect();
})();
