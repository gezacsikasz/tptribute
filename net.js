// Runs the game outside Claude: provides the same small window.claude API (user, db, room)
// on top of Firebase (anonymous sign-in and Firestore).
// Every game lives in its own room, rooms/{CODE}; the link ?g=CODE joins it.
(function () {
  if (window.claude && window.claude.use) return; // inside a Claude artifact: use the built-in runtime
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey) return; // no database configured: the page runs on its own (offline preview)
  const V = '13.5.1', CDN = m => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`;
  const params = new URLSearchParams(location.search);
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => ALPH[x % ALPH.length]).join('');

  let ready; const whenReady = new Promise(r => { ready = r; });
  window.claude = { use: async kind => { const c = await whenReady; return c ? c[kind] : null; } };
  window.tpRoom = () => params.get('g');

  function gate(html) { // a simple page in the game's own look, shown before a room is chosen
    let el = document.getElementById('netgate'); if (!el) { el = document.createElement('div'); el.id = 'netgate'; document.body.appendChild(el); }
    el.innerHTML = `<div class="ng">${html}</div>`; return el;
  }
  const style = document.createElement('style');
  style.textContent = `#netgate{position:fixed;inset:0;z-index:100;background:var(--paper,#f3e7c6) center/cover;display:grid;place-items:center;padding:20px;font-family:'IM Fell English',serif;color:#3b2a14}
#netgate .ng{max-width:440px;width:100%;text-align:center}#netgate h1{font-family:'Pirata One',serif;font-size:56px;margin:0}#netgate p{font-size:18px;line-height:1.4}
#netgate button{width:100%;min-height:52px;margin:8px 0;font:inherit;font-size:20px;border-radius:10px;border:2px solid #3b2a14;background:#fbf3dc;color:#3b2a14;cursor:pointer}#netgate button.dark{background:#9b2d20;border-color:#9b2d20;color:#f3e7c6}
#netgate input{width:100%;min-height:52px;font:inherit;font-size:26px;text-align:center;letter-spacing:.2em;text-transform:uppercase;border:2px solid #3b2a14;border-radius:10px;background:#fffaf0}
#netgate .small{font-size:14px;opacity:.75}#netgate .err{color:#9b2d20}`;
  document.head.appendChild(style);


  async function start() {
    const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(CDN(m))));
    const app = initializeApp(cfg), auth = A.getAuth(app), fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true });
    const user = await new Promise((res, rej) => { const off = A.onAuthStateChanged(auth, u => { if (u) { off(); res(u); } }); A.signInAnonymously(auth).catch(rej); });
    const uid = user.uid;

    // choose the room: from the link, or create / join one
    let room = params.get('g');
    if (!room) {
      room = await new Promise(resolve => {
        const el = gate(`<h1>Taipan!</h1><p>A trading game for friends on the China coast, 1760.<br>One screen for the sea chart, a phone for each merchant.</p>
          <button class="dark" id="ngNew">Start a new game</button><p class="small">On the TV or computer that shows the map. You become the host.</p>
          <div style="margin-top:22px"><input id="ngCode" maxlength="5" placeholder="CODE" autocomplete="off" aria-label="Game code"><button id="ngJoin">Join a game</button><div id="ngErr" class="small err"></div></div>`);
        el.querySelector('#ngNew').onclick = async () => {
          const c = code(5), key = code(12);
          await F.setDoc(F.doc(fs, 'rooms', c), { owner: uid, created: Date.now() });
          await F.setDoc(F.doc(fs, 'rooms', c, 'secret', 'key'), { key });
          await F.setDoc(F.doc(fs, 'rooms', c, 'hosts', uid), { key });
          localStorage.setItem('tp-hostkey-' + c, key);
          resolve(c);
        };
        const join = async () => {
          const c = el.querySelector('#ngCode').value.trim().toUpperCase(); if (c.length < 4) return;
          const s = await F.getDoc(F.doc(fs, 'rooms', c)).catch(() => null);
          if (!s || !s.exists()) { el.querySelector('#ngErr').textContent = 'No game with that code.'; return; }
          resolve(c);
        };
        el.querySelector('#ngJoin').onclick = join; el.querySelector('#ngCode').onkeydown = e => { if (e.key === 'Enter') join(); };
      });
      params.set('g', room); params.delete('host'); history.replaceState(null, '', '?' + params.toString());
    }
    // a host link (?host=KEY) makes this device a host too, e.g. the host's own phone
    const hk = params.get('host');
    if (hk) { await F.setDoc(F.doc(fs, 'rooms', room, 'hosts', uid), { key: hk }).then(() => localStorage.setItem('tp-hostkey-' + room, hk)).catch(() => {}); params.delete('host'); history.replaceState(null, '', '?' + params.toString()); }
    const gateEl = document.getElementById('netgate'); if (gateEl) gateEl.remove();
    window.tpRoom = () => room;
    window.tpHostKey = () => localStorage.getItem('tp-hostkey-' + room);

    const base = ['rooms', room];
    const wrapDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data() });
    const db = {
      doc: path => { const ref = F.doc(fs, ...base, ...path.split('/'));
        return { set: data => F.setDoc(ref, data), get: () => F.getDoc(ref).then(wrapDoc),
          onSnapshot: (ok, bad) => F.onSnapshot(ref, s => ok(wrapDoc(s)), bad) }; },
      collection: name => { const ref = F.collection(fs, ...base, name);
        return { onSnapshot: (ok, bad) => F.onSnapshot(ref, q => ok({ docs: q.docs.map(wrapDoc) }), bad) }; }
    };
    const isHost = async () => { const s = await F.getDoc(F.doc(fs, ...base, 'hosts', uid)).catch(() => null); return !!(s && s.exists()); };
    const userApi = { id: async () => uid, isOwner: isHost, can: async () => true, me: async () => null };

    // presence: one heartbeat document per open tab; tabs silent for 45 s count as gone
    const tabId = code(10), tabRef = F.doc(fs, ...base, 'presence', tabId);
    let mine = null, peers = {}, peerCb = null;
    const beat = () => { if (mine) F.setDoc(tabRef, { ...mine, at: Date.now() }).catch(() => {}); };
    setInterval(beat, 20000);
    addEventListener('pagehide', () => { F.deleteDoc(tabRef).catch(() => {}); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') beat(); });
    const emit = () => { if (!peerCb) return; const now = Date.now(); peerCb(Object.entries(peers).filter(([id, p]) => id === tabId || now - (p.at || 0) < 45000).map(([, presence]) => ({ presence }))); };
    setInterval(emit, 10000);
    const roomApi = {
      presence: p => { mine = p; beat(); },
      onPeers: cb => { peerCb = cb; F.onSnapshot(F.collection(fs, ...base, 'presence'), q => { peers = {}; q.docs.forEach(d => { peers[d.id] = d.data(); }); emit(); }, () => {}); }
    };
    ready({ user: userApi, db, room: roomApi });
  }
  const go = () => start().catch(e => { console.error(e); gate(`<h1>Taipan!</h1><p class="err">Could not reach the game server.</p><p class="small">${String(e && e.message || e).replace(/</g, '&lt;')}</p><button onclick="location.reload()">Try again</button>`); ready(null); });
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
