// Taipan – prototyp, steg 3. Tv:n (värden) räknar spelet; mobilerna skickar order.
{
const E = window.TaipanEngine;
const ANIMALS = [['tiger','虎','Tiger','#9b2d20'],['drake','龙','Dragon','#3f5f8f'],['lejon','狮','Lion','#4d6b2f'],['leopard','豹','Leopard','#1f1a14'],['hast','马','Horse','#c08a2a'],['fenix','凤','Phoenix','#6b3f7a']];
const AN = Object.fromEntries(ANIMALS.map(a => [a[0], a]));
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const monthName = m => `${MONTHS[m % 12]} ${1760 + Math.floor(m / 12)}`;
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
const TAB = Math.random().toString(36).slice(2); // this browser tab, so two tabs of the same person can tell each other apart
const clone = o => JSON.parse(JSON.stringify(o));
const EV = ['pirates', 'liyuen', 'prize', 'order', 'flee', 'letgo', 'volley', 'hit', 'standoff', 'lost', 'booty', 'storm', 'job'];
const mkey = g => g ? g.seed + ':' + g.month : null; // a month in this particular game

const st = { view: null, db: null, room: null, uid: null, isOwner: false, canWrite: null, players: {}, online: new Set(), game: null, phase: 'lobby', draft: null, draftMonth: -1, stepIdx: 0, showLog: false, busy: false, anim: null, shown: null };
let ls = {}; try { ls = JSON.parse(localStorage.getItem('taipan-proto') || '{}'); } catch (e) {}
const save = () => { try { localStorage.setItem('taipan-proto', JSON.stringify(ls)); } catch (e) {} };
function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 3000); }

// ---------- vyer ----------
function show(v) { st.view = v; if ($('sideTab')) $('sideTab').hidden = v !== 'tv'; for (const s of ['start', 'phone', 'tv']) $(s).hidden = s !== v; if (v !== 'start') { ls.view = v; save(); } presence(); render(); }
$('pickTv').onclick = () => show('tv');
$('pickPhone').onclick = () => show('phone');
function backToStart() { ls.view = null; save(); show('start'); }
const h = location.hash.slice(1);
show(h === 'tv' ? 'tv' : (h === 'spelare' || h === 'player') ? 'phone' : (ls.view || 'start'));

// ---------- order: spelarens plan för hamnbesöket ----------
const emptyCur = () => ({ buy: [], steal: null, sell: [], consign: {}, withdraw: [], bids: {}, agent: 0, recall: false, appr: { drinks: 0, asked: [] }, bank: { appraise: [], pawn: [], redeem: [] }, prison: { talk: {}, bribe: false, escape: false } });
const emptyDraft = () => ({ cur: emptyCur(), tavern: [], talk: {}, trade: {}, repair: false, guns: 0, ship: null, gold: 0, tribute: false, dest: undefined, stance: ls.stance || 'auto', job: null, hunt: false });
// base = the game as it stood when the player saw the tavern (offers are computed from it)
function applyOrder(game, pid, o, base, track) {
  const pl = game.players.find(p => p.id === pid); let c = pl.cash;
  const step = name => { if (track && pl.cash !== c) track(name, pl.cash - c); c = pl.cash; };
  E.collect(game, pid); // whatever an agent bought for you here comes aboard
  if (E.jailed(game, pl)) { applyPrison(game, pid, o, base); step('Prison'); pl.stance = o.stance || 'auto'; return; }
  const sc = (o.talk || (o.tavern && o.tavern.length)) ? tavernScene(base || game, pid) : null;
  if (sc) {
    for (const [fid, t] of Object.entries(o.talk || {})) { const f = sc.folk.find(x => x.id === fid), tp = f && f.topics.find(x => x.id === t.topic); if (!tp || !t.beers) continue; const h = hearsay(base || game, sc, f, tp, t.beers); E.payTavern(game, pid, t.beers * DRINK_PRICE, null, { text: `${f.c.n}: "${h.text}"`, kind: 'hearsay' }); }
    if ((o.tavern || []).includes('deal') && sc.deal) E.payTavern(game, pid, sc.deal.price, sc.deal.card, { text: sc.deal.answer, kind: 'deal' });
  }
  const cu = o.cur;
  if (cu && cu.appr && (cu.appr.drinks || cu.appr.runs)) { E.payTavern(game, pid, cu.appr.drinks * DRINK_PRICE + (cu.appr.runs || 0) * RUNNER_FEE, null, null);
    const a = appraiserOf(pl.port), list = viewable(base || game, pl);
    for (const q of cu.appr.asked || []) { const v = list.find(x => x.it.id === q.id); if (!v) continue; const j = E.judge(v.it, 'appr' + pl.port, APPR_REL[q.n]);
      const own = (pl.items || []).find(i => i.id === q.id); if (own) own.known = { by: a.n, m: game.month, ...j };
      E.payTavern(game, pid, 0, null, { text: `${a.n} on the ${lname(v.it)} (${v.where}): ${j.genuine ? 'genuine' : j.kind === 'seal' ? 'false mark' : j.kind === 'repaired' ? 'repaired' : 'a copy'}, ${fmt(j.lo)}–${fmt(j.hi)} taels`, kind: 'appraisal' }); } }
  if (cu && cu.recall) E.recallAgent(game, pid);
  if (cu && cu.agent > 0) E.hireAgent(game, pid, cu.agent);
  step('Tavern');
  for (const [g, d] of Object.entries(o.trade || {})) if (d < 0) E.sell(game, pid, g, -d);
  step('Sales');
  applyCurios(game, pid, o, base);
  if (cu && cu.appr) { const a = appraiserOf(pl.port), list = viewable(base || game, pl); for (const q of cu.appr.asked || []) { const own = (pl.items || []).find(i => i.id === q.id), v = list.find(x => x.it.id === q.id); if (own && v && !own.known) own.known = { by: a.n, m: game.month, ...E.judge(v.it, 'appr' + pl.port, APPR_REL[q.n]) }; } }
  step('Valuables');
  if (o.ship) E.buyShip(game, pid, o.ship);
  step('New ship (after trade-in)');
  if (o.repair) E.repair(game, pid);
  step('Repairs');
  for (let i = 0; i < (o.guns || 0); i++) E.buyGun(game, pid);
  step('Guns');
  if (o.tribute) E.payTribute(game, pid);
  step("Li Yuen's protection");
  if (o.gold > 0) E.buyGold(game, pid, o.gold);
  step('Gold for the vault');
  for (const [g, d] of Object.entries(o.trade || {})) if (d > 0) E.buy(game, pid, g, d);
  step('Purchases');
  pl.stance = o.stance || 'auto';
  if (o.dest && o.dest !== 'stay') { E.setSail(game, pid, o.dest); pl.hunt = !!o.hunt; }
}
function goSignal(g) { const k = mkey(g); return st.goLocal === k || Object.values(st.players).some(p => p && p.go === k); }
function me(game) { return game && game.players.find(p => p.id === st.uid); }
function preview(track) { const g = clone(st.game); g._preview = true; applyOrder(g, st.uid, st.draft, st.game, track); return { g, pl: me(g) }; }

// ---------- skriva ----------
let chain = Promise.resolve();
function writeDoc(path, data) { if (!st.db) { toast('Not connected yet.'); return Promise.resolve(false); } chain = chain.then(() => st.db.doc(path).set(data)).then(() => true).catch(err => { toast('Could not save: ' + (err && err.message || err)); return false; }); return chain; }
function writeMine(patch) {
  if (!st.uid) return;
  const cur = st.players[st.uid] || {};
  const doc = { name: '', house: '', animal: null, ready: false, joinedAt: Date.now(), ...cur, ...patch, updatedAt: Date.now() };
  st.players[st.uid] = doc;
  return writeDoc('players/' + st.uid, doc);
}
function writeGame(phase, game) { st.phase = phase; st.game = game; return writeDoc('game/state', { phase, game, at: Date.now() }); }

// ---------- rendering ----------
function render() { if (st.view === 'phone') renderPhone(); if (st.view === 'tv') renderTv(); const vt = $('viewToggle'); vt.hidden = !(st.view === 'phone' || st.view === 'tv') || (!!(window.tpRoom && window.tpRoom()) && !ls.dev); vt.textContent = st.view === 'tv' ? 'My phone' : 'TV view'; }
$('viewToggle').onclick = () => { show(st.view === 'tv' ? 'phone' : 'tv'); window.scrollTo(0, 0); };
const seal = (animal, cls = '') => { const a = AN[animal]; return `<span class="seal ${cls}" style="background:${a ? a[3] : '#c9b07c'}">${a ? a[1] : '?'}</span>`; };
const pname = id => (st.players[id] && st.players[id].name) || 'Someone';

// ===== MOBIL =====
function renderPhone() {
  const head = $('ph-head'), body = $('ph-body'), foot = $('ph-foot');
  const inGame = st.phase !== 'lobby' && st.game && me(st.game);
  if (!inGame) return renderPhoneLobby(head, body, foot);
  if (st.phase === 'qual') { body.dataset.lobby = ''; return renderQualPhone(head, body, foot); }
  if (st.phase === 'play' && st.game.live) { body.dataset.lobby = ''; return renderLive(head, body, foot, st.game); }
  body.dataset.lobby = '';
  const g = st.game, pl = me(g);
  if (st.phase === 'end') {
    head.innerHTML = `<div class="small muted sc">The game is over</div><h1>${esc(pname(g.winner))} is Tai-pan!</h1>`;
    body.innerHTML = `<div class="note">Your gold: <b>${pl.gold} kg</b>. See the TV for the final standings.</div>` + logHtml(pl);
    foot.innerHTML = `<button class="small" id="sw" style="border:0;text-decoration:underline">Switch screen</button>`; $('sw').onclick = backToStart; return;
  }
  if (pl.dest) {
    const mineB = (g.battles || []).find(x => x.pid === st.uid), b = !mineB && (g.battles || [])[0];
    if (mineB) return renderBattle(head, body, foot, g, pl, mineB);
    head.innerHTML = `<div class="small muted sc">${esc(monthName(g.month))} · at sea</div><h1>Bound for ${esc(E.P[pl.dest].name)}</h1><div class="small muted it">Arriving in ${esc(monthName(pl.eta))}.</div>`;
    const hd = (st.players[st.uid] || {}).hunt, hunting = hd && hd.month === mkey(g) ? hd.on : !!pl.hunt;
    const huntHtml = `<div class="card"><h2>This month at sea</h2><div class="seg" style="grid-template-columns:1fr 1fr;margin-top:6px">${[[false, 'Sail peacefully'], [true, 'Hunt for prizes']].map(([k, n]) => `<button data-seahunt="${k ? 1 : 0}" class="${hunting === k ? 'on' : ''}" style="font-size:14px">${n}</button>`).join('')}</div><div class="small muted it" style="margin-top:6px">Hunting: merchant junks to seize for booty and cargo, but pirates find you more often too.</div></div>`;
    body.innerHTML = (b ? `<div class="note">${(g.battles || []).map(x => `${esc(pname(x.pid))} is fighting ${esc(x.name)}`).join(' · ')}. Watch the TV!</div>` : '') + huntHtml + shipHtml(pl) + holdHtml(pl) + `<h2>Latest</h2>` + logHtml(pl, 8);
    foot.innerHTML = `<div class="small muted it" style="text-align:center">The TV shows the voyage. You trade again when you arrive.</div>`;
    return;
  }
  if (st.draftMonth !== mkey(g)) { // a new month: pick up a draft kept on this device (the phone may have reloaded the page), else start empty
    const kept = ls.draft && ls.draft.key === mkey(g) + '|' + st.uid ? ls.draft : null;
    st.draft = kept ? { ...emptyDraft(), ...kept.d } : emptyDraft(); st.draft.cur = { ...emptyCur(), ...(st.draft.cur || {}) }; st.draftMonth = mkey(g); st.stepIdx = kept ? kept.step || 0 : 0; st.showLog = false; st.showInv = false; }
  { const k = JSON.stringify([st.draft, st.stepIdx]); if (k !== st.draftSaved) { st.draftSaved = k; ls.draft = { key: mkey(g) + '|' + st.uid, d: st.draft, step: st.stepIdx }; save(); } }
  const mine = st.players[st.uid] || {}, sent = mine.order && mine.order.month === mkey(g) && mine.ready;
  const { g: pg, pl: pp } = preview();
  const port = E.P[pl.port], cap = E.S[pp.ship].cargo, used = E.cargoUsed(pp);
  head.innerHTML = `<div class="row"><div class="grow"><div class="small muted sc">${esc(monthName(g.month))}</div><h1>${esc(port.name)}</h1></div><div style="text-align:right"><div class="small muted sc">Cash</div><div style="font-family:'Pirata One',serif;font-size:30px">${fmt(pp.cash)}</div><div class="small muted">taels</div></div></div>
    <div class="row small" style="margin-top:6px"><span class="grow">${esc(E.S[pp.ship].name)} · hold ${used}/${cap}${pp.gold ? ` · <b style="color:var(--gold)">gold ${pp.gold} kg</b>` : ''}</span><span>${pp.guns} ${pp.guns === 1 ? 'gun' : 'guns'} · hull ${pp.hull}%</span></div><div class="bar" style="margin-top:4px"><i style="width:${Math.min(100, used / cap * 100)}%"></i></div>`;
  const inJail = E.jailed(g, pl); if (inJail) st.draft.dest = 'stay';
  const steps = inJail ? [['fange', 'Prison']] : [['krog', 'Tavern'], ['marknad', 'Market'], ['antik', 'Curios & auction'], ['varv', pl.port === 'kanton' ? 'Shipyard, bank & vault' : E.BANKS[pl.port] ? 'Shipyard & bank' : 'Shipyard'], ['avresa', 'Departure']];
  if (st.stepIdx >= steps.length) st.stepIdx = steps.length - 1;
  const stepId = steps[st.stepIdx][0];
  const dots = `<div class="steps">${steps.map(([k, n], i) => `<span data-jump="${i}" role="button" class="${i === st.stepIdx ? 'cur' : i < st.stepIdx ? 'done' : ''}">${i < st.stepIdx ? '✓ ' : ''}${n}</span>`).join('<i>›</i>')}<span class="logbtn-row">${iLead() ? '<button id="openLead" class="logbtn">⚑ Lead</button>' : ''}<button id="openInv" class="logbtn">Inventory</button><button id="openLog" class="logbtn">Logbook</button></span></div>`;
  let main = '';
  if (st.showLead) main = `<div class="row"><h2 class="grow">You lead the game</h2><button id="closeLead" style="min-height:36px">Close</button></div>` + leadHtml();
  else if (st.showInv) main = `<div class="row"><h2 class="grow">Inventory</h2><button id="closeInv" style="min-height:36px">Close</button></div>` + invHtml(g, pl, pp);
  else if (st.showLog) main = `<div class="row"><h2 class="grow">Logbook</h2><button id="closeLog" style="min-height:36px">Close</button></div>` + logHtml(pl);
  else if (stepId === 'fange') main = voyageHtml(g, pl) + prisonHtml(g, pl, pp, sent);
  else if (stepId === 'krog') main = voyageHtml(g, pl) + tavernHtml(g, pl, pp, sent);
  else if (stepId === 'antik') main = curiosHtml(g, pl, pp, sent);
  else if (stepId === 'marknad') {
    const step = Math.max(1, Math.round(cap / 20));
    const onNow = (g.events || []).filter(e => e.from <= g.month && g.month <= e.until);
    const newsHtml = onNow.length ? `<div class="card small" style="margin-top:12px"><h2 style="margin:0 0 4px">Market news</h2>${onNow.map(e => `<div>${e.up ? '▲' : '▼'} ${esc(E.G[e.good].name)} ${e.up ? 'shortage' : 'glut'} in ${esc(E.P[e.port].name)}, until about ${esc(monthName(e.until))}</div>`).join('')}</div>` : '';
    main = newsHtml + `<div><div class="row small muted sc" style="padding-bottom:4px;border-bottom:2px solid var(--ink)"><span class="grow">Goods</span><span style="width:44px;text-align:right">Price</span><span style="width:136px;text-align:center">In hold</span><span style="width:36px"></span></div>` +
      E.GOODS.map(gd => {
        const price = E.dealPrice(g, pl, gd.id), deal = price !== g.prices[pl.port][gd.id], have = pp.hold[gd.id] || 0, d = st.draft.trade[gd.id] || 0;
        const ratio = price / gd.base, hint = ratio < .8 ? ['Cheap here', 'var(--green)'] : ratio > 1.25 ? [have > 0 ? 'Dear here, sell!' : 'Dear here', 'var(--red)'] : ['', ''];
        return `<div class="good"><div><div class="nm">${esc(gd.name)}</div>${deal ? '<div class="hint" style="color:var(--red)">Insider deal: half price!</div>' : `<div class="hint" style="color:${hint[1]}">${hint[0]}</div>`}${paidHtml(pl, gd.id, g.prices[pl.port][gd.id])}</div><div class="pr">${fmt(price)}</div>
          <button data-t="${gd.id}" data-d="${-step}" aria-label="Sell ${esc(gd.name)}" ${sent || have <= 0 ? 'disabled' : ''}>Sell</button>
          <div class="q">${have}${d ? `<span class="delta" style="color:${d > 0 ? 'var(--green)' : 'var(--red)'}">${d > 0 ? '+' : ''}${d}</span>` : ''}</div>
          <button class="plus" data-t="${gd.id}" data-d="${step}" aria-label="Buy ${esc(gd.name)}" ${sent ? 'disabled' : ''}>Buy</button>
          <button data-max="${gd.id}" aria-label="Fill the hold with ${esc(gd.name)}" style="font-size:12px" ${sent ? 'disabled' : ''}>max</button></div>`;
      }).join('') + `</div><div class="small muted it">Changes take effect when you sail. Press Buy again after Sell to undo.</div>`;
  } else if (stepId === 'varv') {
    const kanton = pl.port === 'kanton', next = E.SHIPS[E.SHIPS.findIndex(s => s.id === pl.ship) + 1];
    const goldP = g.goldPriceNow || Math.round((E.CFG.goldPrice[0] + E.CFG.goldPrice[1]) / 2);
    const rc = E.repairCost(pl.port), gc = E.gunCost(pl.port), full = (100 - pl.hull) * rc;
    main = (kanton ? `<div class="card"><h2>The vault</h2><div>Gold in the vault: <b>${pp.gold} kg</b> of ${g.goalKg} kg</div><div class="bar" style="margin:6px 0"><i style="width:${Math.min(100, pp.gold / g.goalKg * 100)}%;background:var(--gold)"></i></div>
      <div class="small muted">Gold price today: ${fmt(goldP)} taels per kg</div>
      <div class="row" style="margin-top:8px"><button data-gold="-1" ${sent || st.draft.gold <= 0 ? 'disabled' : ''}>−</button><div class="grow" style="text-align:center">Buy <b>${st.draft.gold}</b> kg</div><button class="dark" data-gold="1" ${sent ? 'disabled' : ''}>Buy</button><button data-gold="max" ${sent ? 'disabled' : ''} style="font-size:13px">max</button></div></div>` : '') +
      `<div class="card"><h2>The shipyard</h2>${kanton ? '' : `<div class="small muted it">Yard prices here are ${Math.round((E.yard(pl.port) - 1) * 100)}% above Canton. New ships and Li Yuen's protection are only sold in Canton.</div>`}
      <div class="row" style="margin-top:6px"><span class="grow">Repair the hull (${pl.hull}%)<br><span class="small muted">${rc} taels per %${st.draft.repair && pp.hull < 100 ? ` · cash runs out at ${pp.hull}%` : ''}</span></span><button data-repair class="${st.draft.repair ? 'on' : ''}" ${sent || pl.hull >= 100 ? 'disabled' : ''}>${st.draft.repair ? `Repairing to ${pp.hull}%` : fmt(full) + ' taels'}</button></div>
      <div class="row" style="margin-top:6px"><span class="grow">Buy guns (${fmt(gc)} each)<br><span class="small muted">each takes the space of ${E.CFG.gunSpace} chests</span></span><button data-gun="-1" ${sent || !st.draft.guns ? 'disabled' : ''}>−</button><b>${st.draft.guns}</b><button class="dark" data-gun="1" ${sent ? 'disabled' : ''}>Buy</button></div>
      ${kanton ? E.SHIPS.slice(E.SHIPS.findIndex(x => x.id === pl.ship) + 1).map(nx => { const cost = nx.price - Math.round(E.S[pl.ship].price * E.CFG.tradeIn), on = st.draft.ship === nx.id;
        return `<div class="row" style="margin-top:6px"><span class="grow">Trade up to ${esc(nx.name)}<br><span class="small muted">${nx.cargo} chests · ${nx.guns}–${nx.maxGuns} guns${nx.river ? ' · can sail the river' : ''} · <b>${fmt(cost)}</b> taels with trade-in</span></span><button data-ship="${nx.id}" class="${on ? 'on' : ''}" ${sent ? 'disabled' : ''}>${on ? 'Buying' : 'Buy'}</button></div>`; }).join('') : ''}
      ${kanton ? `<div class="row" style="margin-top:6px"><span class="grow">Li Yuen's protection for ${E.CFG.tributeMonths} months${pl.tributeUntil >= g.month ? `<br><span class="small muted">valid until ${esc(monthName(pl.tributeUntil))}</span>` : ''}</span><button data-tribute class="${st.draft.tribute ? 'on' : ''}" ${sent ? 'disabled' : ''}>${st.draft.tribute ? 'Paying' : fmt(E.CFG.tribute)}</button></div>` : ''}</div>`;
    main += bankHtml(g, pl, pp, sent);
  } else {
    const dests = E.PORTS.filter(p => p.id !== pl.port && E.canReach(p.id, pp.ship));
    main = `<h2 id="destHead">Next port</h2><div class="dests">${dests.map(p => `<button data-dest="${p.id}" class="${st.draft.dest === p.id ? 'on' : ''}" ${sent ? 'disabled' : ''}>${esc(p.name)}<br><span class="small">${E.travelMonths(pl.port, p.id, pp.ship)} mo</span></button>`).join('')}<button data-dest="stay" class="${st.draft.dest === 'stay' ? 'on' : ''}" ${sent ? 'disabled' : ''}>Stay in port<br><span class="small">1 mo</span></button></div>
      <h2>In battle, if you don't answer in time</h2><div class="seg">${[['fight', 'Fight'], ['auto', 'Captain decides'], ['flee', 'Flee']].map(([k, n]) => `<button data-stance="${k}" class="${st.draft.stance === k ? 'on' : ''}" ${sent ? 'disabled' : ''} style="font-size:14px">${n}</button>`).join('')}</div>`;
    if (st.draft.dest === 'stay') { const jobs = E.jobsFor(g, st.uid), RISK = [['safe', 'var(--green)'], ['some risk', 'var(--gold)'], ['high risk', 'var(--red)']], cur = st.draft.job || {};
      main += `<h2>Work while you wait <span class="small muted it">optional</span></h2>${jobs.map(j => `<div class="card job ${cur.id === j.id ? 'on' : ''}"><div class="row small"><b class="sc" style="color:${RISK[j.tier][1]}">${RISK[j.tier][0]}</b><span class="grow"></span><span>${j.pay[0]}–${j.pay[1]} taels</span></div><div>${esc(j.name)}</div>
        ${j.opts ? `<div class="choices">${j.opts.map(o => `<button data-job="${j.id}" data-opt="${o.id}" class="${cur.id === j.id && cur.opt === o.id ? 'on' : ''}" ${sent ? 'disabled' : ''}>${esc(o.label)}${o.cost ? ` (−${o.cost} taels)` : ''} · ${Math.round(o.p * 100)}%</button>`).join('')}</div>` : `<button data-job="${j.id}" class="${cur.id === j.id ? 'on' : ''}" ${sent ? 'disabled' : ''}>${cur.id === j.id ? 'Taken' : 'Take the job'} · ${Math.round(j.p * 100)}% chance</button>`}
        ${j.fine || j.hull ? `<div class="small muted it">If it goes wrong: ${esc(j.fail)}</div>` : ''}</div>`).join('')}<div class="small muted it">The outcome is shown on the TV next month.</div>`; }
    else if (st.draft.dest) main += `<h2>On the voyage</h2><div class="seg" style="grid-template-columns:1fr 1fr">${[[false, 'Sail peacefully'], [true, 'Hunt for prizes']].map(([k, n]) => `<button data-hunt="${k ? 1 : 0}" class="${!!st.draft.hunt === k ? 'on' : ''}" ${sent ? 'disabled' : ''} style="font-size:14px">${n}</button>`).join('')}</div><div class="small muted it">Hunting: look for merchant junks to seize (booty and cargo), but pirates find you more often too. You can change this at sea.</div>`;
    main += receiptHtml() + `<div class="note">After departure: cash <b>${fmt(pp.cash)}</b> taels · hold ${used}/${cap} · gold ${pp.gold} kg</div>`;
  }
  { const h = dots + main; if (body._h !== h || !body.firstChild || body.firstChild !== body._first) { body.innerHTML = h; body._h = h; body._first = body.firstChild; } } // unchanged: keep the buttons, so a tap isn't lost mid-render
  if ($('openLog')) $('openLog').onclick = () => { st.showLog = true; st.showInv = false; render(); };
  if ($('openInv')) $('openInv').onclick = () => { st.showInv = true; st.showLog = false; st.showLead = false; render(); };
  if ($('openLead')) $('openLead').onclick = () => { st.showLead = true; st.showInv = false; st.showLog = false; render(); };
  if ($('closeLead')) $('closeLead').onclick = () => { st.showLead = false; render(); };
  if ($('closeInv')) $('closeInv').onclick = () => { st.showInv = false; render(); };
  if ($('closeLog')) $('closeLog').onclick = () => { st.showLog = false; render(); };
  const waiting = st.game.players.filter(p => !p.dest && !(st.players[p.id] && st.players[p.id].order && st.players[p.id].order.month === mkey(g) && st.players[p.id].ready)).map(p => pname(p.id));
  const others = waiting.filter(n => n !== pname(st.uid));
  const last = st.stepIdx === steps.length - 1;
  const cuD = st.draft.cur, changed = stepId === 'antik' ? (cuD.buy.length || cuD.steal || cuD.sell.length || Object.keys(cuD.consign).length || cuD.withdraw.length || Object.keys(cuD.bids).length) : stepId === 'krog' ? (st.draft.tavern.length > 0 || cuD.appr.drinks > 0 || cuD.agent || cuD.recall || Object.values(st.draft.talk || {}).some(t => t.beers)) : stepId === 'marknad' ? Object.keys(st.draft.trade).length > 0 : stepId === 'varv' ? (st.draft.repair || st.draft.guns || st.draft.ship || st.draft.gold || st.draft.tribute) : true;
  foot.innerHTML = sent
    ? (waiting.length
      ? `<button class="main" id="unsend" style="background:var(--ink)">Change my mind</button><div class="small muted it" style="text-align:center">Waiting for ${esc(waiting.join(', '))}</div>`
      : `<button class="main" id="goSail" ${goSignal(g) ? 'disabled' : ''}>${goSignal(g) ? 'Hoisting the sails…' : 'To new adventures!'}</button><div class="row"><button id="unsend" class="grow" style="min-height:38px;font-size:15px">Change my mind</button></div><div class="small muted it" style="text-align:center">Every lantern is green. Anyone can give the signal.</div>`)
    : `<div class="row">${st.stepIdx > 0 ? '<button id="prev" style="min-height:54px;white-space:nowrap;font-size:15px">‹ Back</button>' : ''}${last
        ? `<button class="main grow" id="send" ${st.draft.dest ? '' : 'disabled'}>${!st.draft.dest ? 'Choose a port above' : inJail ? 'Wait out the month' : st.draft.dest === 'stay' ? 'Stay one month' : 'Sail for ' + esc(E.P[st.draft.dest].name)}</button>`
        : `<button class="main grow" id="next" style="${changed ? '' : 'background:var(--ink)'}">${changed ? 'Continue' : 'Skip'} › ${steps[st.stepIdx + 1][1]}</button>`}</div><div class="small muted it" style="text-align:center">${others.length ? esc(others.join(', ')) + (others.length > 1 ? ' are also trading.' : ' is also trading.') : 'You are the last one in port.'}</div>`;
  const go = d => { st.stepIdx += d; st.showLog = false; st.showInv = false; render(); window.scrollTo(0, 0); const sn = steps[st.stepIdx]; writeMine({ step: sn[1], stepMonth: mkey(g) }); };
  if ($('next')) $('next').onclick = () => go(1);
  for (const j of document.querySelectorAll('#ph-body [data-jump]')) j.onclick = () => { const i = +j.dataset.jump; if (i !== st.stepIdx) go(i - st.stepIdx); };
  if ($('prev')) $('prev').onclick = () => go(-1);
  if ($('send')) $('send').onclick = () => { if (!st.draft.dest) return; ls.stance = st.draft.stance; save(); writeMine({ ready: true, step: 'ready', stepMonth: mkey(g), order: { month: mkey(g), ...clone(st.draft) } }); };
  if ($('goSail')) $('goSail').onclick = () => { st.goLocal = mkey(g); writeMine({ go: mkey(g) }); render(); hostStep(false); };
  if ($('unsend')) $('unsend').onclick = () => writeMine({ ready: false, go: null, step: steps[st.stepIdx][1], stepMonth: mkey(g) });
}

// ---------- valuables: appraisers, back rooms, auction houses, banks, prison ----------
const ICAT = id => E.CAT[id.k || id];
const iname = it => ICAT(it).name;
const lname = it => iname(it).toLowerCase();
const sizeTag = it => ICAT(it).size === 'cargo' ? `<span class="tag">in the hold · ${E.ITEM_SPACE} chests</span>` : `<span class="tag">carried on you</span>`;
const APPR_REL = [0, .6, .75, .9, .7, .45]; // how sharp the appraiser's eye is after n cups
const APPR_MAX_ASK = 3;
// one appraiser in every tavern, each with a way of talking
const APPRAISERS = {
  kanton: { n: 'Master Pan', d: 'appraiser to three hong merchants', p: 'he', hat: 'skullcap', skin: '#ddb088', coat: '#3f5f8f', beard: 'long', style: 'pedant' },
  macao: { n: 'Padre Eusébio', d: 'a Jesuit who collects for Lisbon', p: 'he', hat: 'veil', skin: '#e9c3a4', coat: '#1f1a14', style: 'poet' },
  amoy: { n: 'Auntie Koh', d: 'pawnbroker and hoarder of curios', p: 'she', hat: 'bun', skin: '#dcae85', coat: '#6b3f7a', style: 'haggler' },
  ningbo: { n: 'Scholar Yu', d: 'failed the imperial exams three times', p: 'he', hat: 'topknot', skin: '#e6c094', coat: '#4d6b2f', beard: 'long', style: 'nervous' },
  nagasaki: { n: 'Doctor Siebold', d: 'a Dutch surgeon with a cabinet of wonders', p: 'he', hat: 'wig', skin: '#efc9ad', coat: '#1f1a14', style: 'pedant' },
  manila: { n: 'Don Rafael', d: 'who says he has been to the court of Madrid', p: 'he', hat: 'tricorn', skin: '#d6a57a', coat: '#9b2d20', beard: 'moustache', style: 'braggart' },
  malacka: { n: 'Nyonya Lim', d: 'who has bought from every ship for forty years', p: 'she', hat: 'bun', skin: '#d9a679', coat: '#c08a2a', style: 'haggler' },
  batavia: { n: 'Mijnheer Coen', d: 'appraiser to the Bank van Leening', p: 'he', hat: 'wig', skin: '#f1c7a8', coat: '#3f5f8f', style: 'pedant' },
  banda: { n: 'One-eyed Sem', d: 'a former smuggler with a jeweller\'s loupe', p: 'he', hat: 'tricorn', skin: '#d79d78', coat: '#6b5536', beard: 'full', patch: true, style: 'braggart' },
  colombo: { n: 'Mudaliyar Perera', d: 'gem dealer to the Dutch governor', p: 'he', hat: 'turban', skin: '#9c6b43', coat: '#e8d6a8', beard: 'moustache', style: 'poet' },
  calicut: { n: 'Lakshmi Amma', d: 'who keeps a temple\'s treasure lists', p: 'she', hat: 'scarf', skin: '#9a6840', coat: '#9b2d20', style: 'nervous' },
  calcutta: { n: 'Mr. Hastings-Bloom', d: 'a Company man with expensive tastes', p: 'he', hat: 'wig', skin: '#efc9ad', coat: '#9b2d20', style: 'braggart' },
  jingdezhen: { n: 'Kiln Master Tang', d: 'whose family has fired porcelain for six generations', p: 'he', hat: 'conical', skin: '#d9a679', coat: '#3f5f8f', beard: 'long', style: 'pedant' }
};
const LOOK = { // what they look at, by kind of piece
  porcelain: ['the foot ring', 'the reign mark under the glaze', 'how the blue has bled into the glaze', 'the ring when I tap it'],
  jade: ['how the light goes through it', 'the cold of it on my cheek', 'the polish in the hollows', 'the colour of the skin'],
  painting: ['the collectors\' seals', 'the silk and its cracks', 'the brushwork in the pines', 'the colophon'],
  lacquer: ['the layers at the worn corners', 'the gold dust in the black', 'the inside of the drawers', 'the smell of it'],
  bronze: ['the green crust', 'the inscription inside', 'the weight of it', 'the casting seams'],
  ivory: ['the grain', 'the yellowing in the deep cuts', 'the tool marks', 'the weight in my hand'],
  blade: ['the temper line', 'the signature on the tang', 'the fittings', 'the rust under the grip'],
  silver: ['the marks', 'the wear on the edges', 'the weight on my scales', 'the ring of it'],
  textile: ['the dyes', 'the weave against the light', 'the borders', 'the moth holes, or the lack of them'],
  gem: ['the colour against a candle', 'the inclusions through my loupe', 'how it takes a scratch', 'the cut'],
  glass: ['the painting inside', 'the stopper', 'the bubbles', 'the wear on the base'],
  armour: ['the lacing', 'the lacquer on the plates', 'the crest', 'the maker\'s mark'],
  clock: ['the movement', 'the maker\'s plate', 'the enamel', 'whether it still sings'],
  curio: ['the condition', 'the provenance', 'the workmanship', 'the wear'], book: ['the paper', 'the gilding', 'the binding', 'the hand of the scribe']
};
const VOICE = {
  pedant: { open: ['"Bring it into the light. No, more light."', '"Every piece tells the truth to someone who can read it."'],
    yes: ['"Genuine. I would put my name to it. Between {lo} and {hi} taels."', '"No doubt at all: the real thing. {lo} to {hi} taels, and not a copper more."'],
    maybe: ['"Probably genuine. Probably. Say {lo} to {hi} taels, but do not quote me."'],
    fake: { copy: '"A copy. A competent one, but a copy. Perhaps {lo} to {hi} taels as a curiosity."', seal: '"An old piece, yes, but that mark was added later. Worth {lo} to {hi} taels, not what they claim."', repaired: '"Broken once and cleverly mended. {lo} to {hi} taels."' } },
  poet: { open: ['"Ah. Let me sit with it a moment, as one sits with an old friend."', '"Beauty does not lie. People do."'],
    yes: ['"It sings. A true voice from the past. Worth {lo} to {hi} taels, though such things are beyond price."'],
    maybe: ['"It hums, but I cannot tell if the tune is old. {lo} to {hi} taels, if the heart is willing."'],
    fake: { copy: '"A pretty mask with no face behind it. {lo} to {hi} taels, for the mask."', seal: '"An old soul wearing someone else\'s name. {lo} to {hi} taels."', repaired: '"It has been wounded and healed. {lo} to {hi} taels, for the scar."' } },
  haggler: { open: ['"Show me. Hm. Hmm. Who sold you this?"', '"I see a hundred of these. Most are rubbish. Let me look."'],
    yes: ['"All right, all right, it\'s real. {lo} to {hi} taels. I might even buy it myself, at the low end."'],
    maybe: ['"Real, I think. Don\'t pay more than {lo}. Sell for {hi} if some fool will pay it."'],
    fake: { copy: '"Rubbish! A copy from a workshop in Foshan. {lo} to {hi} taels, and only to a blind man."', seal: '"Old, yes. But the mark is a lie. {lo} to {hi} taels."', repaired: '"Glued! Look at that, glued. {lo} to {hi} taels."' } },
  nervous: { open: ['"Oh. Oh dear. Let me just… may I hold it? Carefully, carefully."', '"I-I\'m not always right, you understand."'],
    yes: ['"I think… yes. Yes, I\'m almost sure it\'s genuine. {lo} to {hi} taels? Please don\'t hold me to it."'],
    maybe: ['"It might be real. It might. {lo} to {hi} taels? I\'m so sorry, I can\'t be sure."'],
    fake: { copy: '"I\'m afraid… I\'m afraid it\'s a copy. {lo} to {hi} taels. I\'m sorry."', seal: '"The piece is old, but the mark… the mark is wrong. {lo} to {hi} taels."', repaired: '"Someone has mended it. Very well, but mended. {lo} to {hi} taels."' } },
  braggart: { open: ['"I have handled the Emperor\'s own treasures, you know. Give it here."', '"Ha! You came to the right man."'],
    yes: ['"Genuine! I knew it the moment you walked in. {lo} to {hi} taels, and I am never wrong."'],
    maybe: ['"Genuine, of course. Well, most likely. {lo} to {hi} taels, roughly."'],
    fake: { copy: '"A fake! Ha! They can\'t fool me. {lo} to {hi} taels as a doorstop."', seal: '"Old, but the mark is forged. I have seen the real one. {lo} to {hi} taels."', repaired: '"Mended, and badly. {lo} to {hi} taels."' } }
};
const DRUNK = ['', '', '', '', ' He waves the cup about rather a lot.', ' He hiccups and nearly drops it.'];
function appraiserOf(port) { return { ...(APPRAISERS[port] || APPRAISERS.kanton) }; }
function verdictText(port, it, j, cups) {
  const a = appraiserOf(port), v = VOICE[a.style], r = E.rng(E.hash(`${it.id}|${port}|${cups}`));
  const look = r.pick(LOOK[ICAT(it).cat] || LOOK.curio), body = !j.genuine ? v.fake[j.kind] : j.rel >= .8 ? r.pick(v.yes) : r.pick(v.maybe);
  const drunk = cups >= 4 ? (a.p === 'she' ? DRUNK[cups].replace(/He/g, 'She') : DRUNK[cups]) : '';
  return `He studies ${look}.${drunk}`.replace(/^He/, a.p === 'she' ? 'She' : 'He') + ' ' + body.replace('{lo}', fmt(j.lo)).replace('{hi}', fmt(j.hi));
}
// what can be shown to the appraiser here: your own pieces, the back room, and the auction lots
function viewable(g, pl) { const here = pl.port; return [...(pl.items || []).filter(i => !i.pawn && (!i.at || i.at === here)).map(i => ({ it: i, where: 'yours' })), ...E.backroomFor(g, here).map(i => ({ it: i, where: 'back room' })), ...E.lotsFor(g, here).filter(l => l.owner !== st.uid).map(i => ({ it: i, where: 'auction' }))]; }
function appraiserHtml(g, pl, pp, sent) {
  const a = appraiserOf(pl.port), cu = st.draft.cur, ap = cu.appr, agent = (pl.agents || {})[pl.port], [He, his, him] = PRON[a.p];
  const cups = ap.drinks, asked = ap.asked || [], list = viewable(g, pl);
  const opener = speak(`${VOICE[a.style].open[E.hash(pl.port + g.month) % VOICE[a.style].open.length]}`);
  let inner = `<div class="say">${opener.html}</div>`;
  inner += asked.map(q => { const v = list.find(x => x.it.id === q.id); if (!v) return ''; const sp = speak(verdictText(pl.port, v.it, E.judge(v.it, 'appr' + pl.port, APPR_REL[q.n]), q.n));
    return `<div class="small muted sc" style="margin-top:6px">${esc(iname(v.it))} · ${esc(v.where)}</div><div class="say">${sp.html}</div>`; }).join('');
  const canAsk = cups > 0 && asked.length < APPR_MAX_ASK, left = list.filter(x => !asked.some(q => q.id === x.it.id));
  inner += `<div class="small muted it">${cups ? `${cups} ${cups === 1 ? sc0(pl).drink : sc0(pl).drink.replace(/^(\w+)/, '$1s')} so far.${cups >= 4 ? ` ${He} is getting generous with ${his} opinions.` : cups === 3 ? ` ${He} is at ${his} sharpest.` : ''}` : `Buy ${him} a ${esc(sc0(pl).drink)} and ${a.p === 'she' ? 'she' : 'he'} will look at up to ${APPR_MAX_ASK} pieces. A cup or three sharpens the eye; more blurs it.`}</div>
    <div class="choices">${cups < MAX_DRINKS ? `<button class="dark" data-appr="drink" ${sent || pp.cash < DRINK_PRICE ? 'disabled' : ''}>${cups ? 'Another' : 'Buy a'} ${esc(sc0(pl).drink)} <span class="small">(${DRINK_PRICE} taels)</span></button>` : ''}
    ${canAsk ? left.map(x => `<button data-appr="ask" data-id="${x.it.id}" ${sent ? 'disabled' : ''}>Show ${him}: ${esc(lname(x.it))} <span class="small">(${esc(x.where)})</span></button>`).join('') : ''}</div>`;
  inner += `<div class="card" style="margin-top:8px;background:#fff8e6"><b>Your agent here</b><div class="small">${agent ? `${esc(a.n)} holds <b>${fmt(agent.budget)}</b> taels of yours and bids on the auctions here every month, even when you are far away. ${Math.round(E.AGENT_CUT * 100)}% commission on what ${a.p === 'she' ? 'she' : 'he'} buys.` : `Hire ${esc(a.n)} to bid for you at this auction house while you are away: ${E.AGENT_FEE} taels once, plus a budget you leave with ${him}, and ${Math.round(E.AGENT_CUT * 100)}% of what ${a.p === 'she' ? 'she' : 'he'} buys.`}</div>
    ${cu.agent ? `<div class="small" style="color:var(--green)">+${fmt(cu.agent)} taels to the budget when you sail.</div>` : ''}${cu.recall ? `<div class="small" style="color:var(--red)">You take back the budget and end the arrangement.</div>` : ''}
    <div class="choices" style="flex-direction:row;flex-wrap:wrap">${[500, 2000, 5000].map(v => `<button data-agent="${v}" ${sent || cu.recall ? 'disabled' : ''} style="flex:1">+${fmt(v)}</button>`).join('')}${cu.agent ? `<button data-agent="0" ${sent ? 'disabled' : ''}>Undo</button>` : ''}${agent ? `<button data-recall class="${cu.recall ? 'on' : ''}" ${sent ? 'disabled' : ''}>Take the money back</button>` : ''}</div></div>`;
  return `<div class="card folk${opener.cls}" style="border-color:var(--gold)"><div class="row">${portrait(a)}<div class="grow"><div class="nm">${esc(a.n)}</div><div class="small muted">the appraiser, ${esc(a.d)}</div></div></div>${inner}</div>`;
}
const sc0 = pl => ({ drink: drinkOf(pl.port) });
// a story for every piece: where it is said to come from (said, not proven)
const STORY = {
  who: ['a Yangzhou salt merchant', 'a disgraced Hanlin scholar', 'the widow of a Company captain', 'a Manchu bannerman who lost at dice', 'a Portuguese bishop', 'a Siamese envoy', 'a temple that burned last winter', 'a pirate chief\'s favourite wife', 'a Dutch governor recalled in a hurry', 'a Bengal nawab\'s treasurer'],
  how: ['sold off to pay debts', 'found in the hold of a wreck', 'given as a bribe and sold on', 'smuggled out during a flood', 'won at mahjong', 'pawned and never redeemed', 'carried out of a fire', 'bought at an estate sale'],
  then: ['It has passed through three dealers since.', 'The last owner swore it brought him luck.', 'Nobody has looked at it closely for years.', 'There were two of them once. Nobody knows where the other went.', 'A collector in Canton offered a fortune for it and then vanished.', 'It came with a letter that has since been lost.']
};
function storyOf(it) { const r = E.rng(E.hash(it.id + '|story')); return `Said to come from ${r.pick(STORY.who)}, ${r.pick(STORY.how)}. ${r.pick(STORY.then)}`; }
function paperChip(it) { const p = E.papersOf(it); if (!p) return `<span class="paper none">no papers</span>`;
  return `<span class="paper"><svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="2" width="14" height="16" fill="#f7efd6" stroke="#3b2a14"/><path d="M6 6h8M6 9h8M6 12h5" stroke="#3b2a14"/><circle cx="13" cy="15" r="3" fill="#9b2d20"/></svg>${esc(cap(E.PAPERS[p.kind]))}</span>`; }
// the appraiser's word on the papers, as sharp as his eye is tonight
function paperVerdict(it, rel) { const p = E.papersOf(it); if (!p) return ''; const right = E.roll(it.id, 'paperv', rel > .8 ? 1 : 0) < rel + .05, thinksForged = right ? p.forged : !p.forged;
  return thinksForged ? ' "And these papers? Written last month, I would say."' : ' "The papers look right to me."'; }
// the verdict you already have for a piece: your own appraisal this visit, a runner's, or one written earlier
function verdictOf(it) { const asked = (st.draft.cur.appr.asked || []).find(q => q.id === it.id); if (asked) return E.judge(it, 'appr' + me(st.game).port, APPR_REL[asked.n]); return it.known || null; }
function verdictChip(it) { const j = verdictOf(it); if (!j) return '';
  return `<span class="verdict ${j.genuine ? 'ok' : 'bad'}">${j.genuine ? 'Genuine' : j.kind === 'seal' ? 'False mark' : j.kind === 'repaired' ? 'Repaired' : 'A copy'} · ${fmt(j.lo)}–${fmt(j.hi)}</span>`; }
// one card per piece: picture, name, what it is said to be worth, papers; the story and the appraiser's words fold out
function itemCard(it, { where, actions = '', note = '', runner = true, sent }) {
  const asked = (st.draft.cur.appr.asked || []).find(q => q.id === it.id), pl = me(st.game), a = appraiserOf(pl.port);
  const words = asked ? `<div class="say small">${esc(verdictText(pl.port, it, E.judge(it, 'appr' + pl.port, APPR_REL[asked.n]), asked.n))}${esc(paperVerdict(it, APPR_REL[asked.n]))}</div>` : '';
  const canRun = runner && !asked && (st.draft.cur.appr.asked || []).length < APPR_MAX_ASK && !E.jailed(st.game, pl);
  return `<div class="card item"><div class="irow">${itemArt(it, 76)}<div class="grow"><div class="iname">${esc(iname(it))}${it.cracked ? ' <span class="small" style="color:var(--red)">(damaged)</span>' : ''}</div>
      <div class="small">said to be worth <b>${fmt(it.claim)}</b> taels${where ? ` · <span class="muted">${esc(where)}</span>` : ''}</div>
      <div class="chips">${ICAT(it).size === 'cargo' ? `<span class="tag">hold · ${E.ITEM_SPACE} chests</span>` : '<span class="tag">pocket</span>'}${paperChip(it)}${verdictChip(it)}</div></div></div>
    ${note}${words}
    <details class="story"><summary>Story</summary><div class="small it">${esc(storyOf(it))}</div></details>
    ${canRun ? `<button class="runner" data-run="${it.id}" ${sent ? 'disabled' : ''}>Send a runner to ${esc(a.n)} <span class="small">(${RUNNER_FEE} taels)</span></button>` : ''}
    ${actions}</div>`;
}
const RUNNER_FEE = 17; // the runner buys the appraiser a cup and takes a coin for his legs
function curiosHtml(g, pl, pp, sent) {
  const cu = st.draft.cur, here = pl.port, mine = (pl.items || []);
  const withMe = mine.filter(i => !i.pawn && (!i.at || (i.at === here && !i.consign)));
  const onAuction = mine.filter(i => i.at === here && i.consign && !i.pawn), away = mine.filter(i => i.at && i.at !== here);
  const tabs = [['mine', `Yours (${withMe.length + onAuction.length})`], ['back', 'Back room'], ['lots', 'Auction']];
  const tab = st.curTab || (withMe.length ? 'mine' : 'back');
  let h = `<div class="seg ctabs" style="grid-template-columns:repeat(3,1fr)">${tabs.map(([k, n]) => `<button data-ctab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  if (tab === 'mine') {
    if (!withMe.length && !onAuction.length) h += '<div class="small muted it">You own nothing of value yet. Look in the back room, or bid at the auction.</div>';
    h += withMe.map(it => { const hot = it.hot > g.month && it.hotAt === here, sell = cu.sell.includes(it.id), res = cu.consign[it.id];
      return itemCard(it, { where: it.at ? 'kept for you by your agent' : it.paid != null ? `paid ${fmt(it.paid)}` : '', sent, note: hot ? '<div class="small" style="color:var(--red)">Stolen here: too hot to sell in this port for now.</div>' : '',
        actions: `<div class="choices" style="flex-direction:row;flex-wrap:wrap"><button data-isell="${it.id}" class="${sell ? 'on' : ''}" ${sent || res || hot ? 'disabled' : ''} style="flex:1">Sell to a dealer · ${fmt(E.merchantOffer(g, here, it))}</button>
          <button data-icons="${it.id}" class="${res ? 'on' : ''}" ${sent || sell || hot ? 'disabled' : ''} style="flex:1">${res ? `Auction, reserve ${fmt(res)}` : 'Put up for auction'}</button></div>` }); }).join('');
    h += onAuction.map(it => itemCard(it, { where: `on auction here, reserve ${fmt(it.consign)}`, sent, runner: false, actions: `<div class="choices"><button data-iwd="${it.id}" class="${cu.withdraw.includes(it.id) ? 'on' : ''}" ${sent ? 'disabled' : ''}>${cu.withdraw.includes(it.id) ? 'Taking it back' : 'Take it back'}</button></div>` })).join('');
    const coming = (pp.items || []).filter(i => !mine.some(m => m.id === i.id));
    if (coming.length) h += `<div class="small" style="color:var(--green)">${coming.map(i => `${esc(iname(i))} comes aboard when you sail`).join(' · ')}</div>`;
    if (away.length) h += `<div class="small muted" style="margin-top:6px">${away.map(it => `${esc(iname(it))}: ${it.pawn ? `pawned in ${esc(E.P[it.at].name)}` : it.consign ? `on auction in ${esc(E.P[it.at].name)}` : `held by your agent in ${esc(E.P[it.at].name)}`}`).join(' · ')}</div>`;
  } else if (tab === 'back') {
    const back = E.backroomFor(g, here), eye = pl.eye || 0;
    h += `<div class="small muted it">No questions asked. Cheap, but many pieces here are not what they claim. Or have one stolen: if the thief is caught, you pay a fine and go to prison (up to 6 months).</div>` + (back.length ? '' : '<div class="small muted it">Nothing left this month.</div>') + back.map(it => {
      const buying = cu.buy.includes(it.id), st8 = cu.steal && cu.steal.id === it.id ? cu.steal.thief : null;
      const hint = eye ? (E.roll(it.id, st.uid, 'eye') < .55 + eye * .12 ? !!it.fake : !it.fake) : null;
      return itemCard(it, { sent, note: hint != null ? `<div class="small it" style="color:${hint ? 'var(--red)' : 'var(--green)'}">Your eye: ${hint ? 'something about it feels wrong.' : 'it looks right to you.'}</div>` : '',
        actions: `<div class="choices"><button class="dark ${buying ? 'on' : ''}" data-ibuy="${it.id}" ${sent || st8 ? 'disabled' : ''}>${buying ? 'Buying' : 'Buy'} for ${fmt(it.ask)} taels</button>
        <div class="seg" style="grid-template-columns:1fr 1fr 1fr">${Object.entries(E.THIEVES).map(([k, t]) => { let c = t.cost(it); if (pl.thiefDeal && k !== 'boy') c = Math.round(c / 2);
          return `<button data-isteal="${it.id}" data-thief="${k}" class="${st8 === k ? 'on' : ''}" ${sent || buying || (cu.steal && cu.steal.id !== it.id) ? 'disabled' : ''} style="font-size:13px">Steal: ${esc(t.name.replace(/^an? /, ''))}<br>${fmt(c)} · ${Math.round(t.p * 100)}%</button>`; }).join('')}</div></div>` }); }).join('');
  } else {
    const lots = E.lotsFor(g, here).filter(l => l.owner !== st.uid);
    h += `<div class="small muted it">Leave a bid to show interest: the piece is then cried on the TV when the fleet sails, and you can bid on live from your phone. Your bid here is your floor; the auctioneer bids for you up to it. Pieces nobody bids on are sold quietly to collectors.</div>` + lots.map(it => { const b = cu.bids[it.id], step = E.lotStep(it);
      return itemCard(it, { sent, where: `${it.owner ? 'consigned by a merchant' : 'from an estate'} · opens at ${fmt(it.reserve)}`,
        actions: `<div class="row" style="margin-top:6px"><button data-ibid="${it.id}" data-step="${-step}" ${sent || !b ? 'disabled' : ''}>−</button><div class="grow" style="text-align:center">${b ? `Highest bid: <b>${fmt(b)}</b>` : '<span class="muted">No bid left</span>'}</div><button class="dark" data-ibid="${it.id}" data-step="${step}" ${sent ? 'disabled' : ''}>${b ? '+' : 'Leave a bid'}</button></div>` }); }).join('');
  }
  return h;
}
// ---------- the live auction ----------
function liveLeadName(L, q) { const l = L.lead; if (!l) return null; if (l.via === 'npc') return cap(q.npcs[l.npc].name); if (l.via === 'agent') return 'an agent'; return pname(l.pid); }
function liveClock(L, now) { if (!L.lead) return { t: Math.max(0, LIVE_OPEN - (now - L.last)), say: 'Who will open?' }; const idle = now - L.last; return { t: Math.max(0, LIVE_SOLD - idle), say: idle > LIVE_TWICE ? 'Going twice…' : idle > LIVE_ONCE ? 'Going once…' : '' }; }
const LIVE_ONCE = 3500, LIVE_TWICE = 5500, LIVE_SOLD = 7500, LIVE_OPEN = 9000, LIVE_PAUSE = 2600;
function renderLive(head, body, foot, g) {
  const L = g.live, q = L.queue[L.i], it = q.lot, a = appraiserOf(q.port), step = E.lotStep(it), next = L.lead ? L.price + step : L.price;
  const can = E.liveCan(g, st.uid, next), mineLead = L.lead && L.lead.pid === st.uid, myBid = (g.bids || []).find(b => b.lot === it.id && b.pid === st.uid);
  head.innerHTML = `<div class="small muted sc">Auction in ${esc(E.P[q.port].name)} · lot ${L.i + 1} of ${L.queue.length}</div><h1>${esc(iname(it))}</h1>`;
  put(body, `<div class="livebox">${itemArt(it, 140)}<div class="small">said to be worth <b>${fmt(it.claim)}</b> · ${paperChip(it)}</div>${verdictChip(it)}
    <div class="liveprice">${fmt(L.lead ? L.price : it.reserve)} <span class="small">taels</span></div><div class="small">${L.lead ? `${mineLead ? '<b style="color:var(--green)">You lead</b>' : `Highest: ${esc(liveLeadName(L, q))}`}` : `Opens at ${fmt(it.reserve)}`}</div>
    <div class="livesay" id="livesay"></div>${myBid ? `<div class="small muted it">Your left bid: up to ${fmt(myBid.max)}. The auctioneer bids for you.</div>` : ''}
    <div class="small muted it">${esc(a.n)} is crying the lot.</div></div>`);
  put(foot, L.phase === 'sold' ? `<div class="small muted it" style="text-align:center">Next lot coming up…</div>` : can && !mineLead ? `<button class="main" id="liveBid">Bid ${fmt(next)}${can === 'agent' ? ' (through your agent)' : ''}</button>` : `<div class="small muted it" style="text-align:center">${mineLead ? 'Hold your nerve…' : L.present[st.uid] === q.port || ((me(g).agents || {})[q.port]) ? 'Not enough money for the next bid.' : `Only merchants in ${esc(E.P[q.port].name)}, or with an agent there, can bid. Watch the TV.`}</div>`);
  if ($('liveBid')) $('liveBid').onclick = () => { writeMine({ liveBid: { lot: it.id, amt: next, n: Date.now() } }); $('liveBid').disabled = true; $('liveBid').textContent = 'Bid sent…'; };
  liveTick();
}
// the countdown and "going once" text tick without a full render
function liveTick() { const g = st.game, L = g && g.live; if (!L) return; const el = $('livesay'), tv = $('liveTv'); const now = Date.now(), c = liveClock(L, now + (st.clockSkew || 0));
  const txt = L.phase === 'sold' ? (L.lead ? 'SOLD!' : 'No sale') : c.say; for (const e of [el, tv && tv.querySelector('.livesay')]) if (e && e.textContent !== txt) e.textContent = txt;
  clearTimeout(liveTick.t); liveTick.t = setTimeout(liveTick, 250); }
function renderLiveTv(g) {
  const L = g && g.live; let el = $('liveTv'); $('tv').classList.toggle('live', !!L); if (!L) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'liveTv'; $('mapwrap').appendChild(el); }
  const q = L.queue[L.i], it = q.lot, a = appraiserOf(q.port), leadSeal = L.lead && L.lead.via === 'self' ? seal((st.players[L.lead.pid] || {}).animal) : L.lead ? '<span class="seal" style="background:#8a7a5c">?</span>' : '';
  put(el, `<div class="lt-head"><div class="sc small">The auction house of ${esc(E.P[q.port].name)} · lot ${L.i + 1} of ${L.queue.length}</div></div>
    <div class="lt-body">${itemArt(it, 220)}<div class="grow"><h2>${esc(iname(it))}</h2><div>said to be worth <b>${fmt(it.claim)}</b> taels · ${paperChip(it)}</div><div class="it small" style="margin-top:6px">${esc(storyOf(it))}</div>
      <div class="lt-price">${fmt(L.lead ? L.price : it.reserve)} <span style="font-size:.4em">taels</span></div><div class="lt-lead">${L.lead ? `${leadSeal} ${esc(liveLeadName(L, q))}` : `Opening at ${fmt(it.reserve)}. Who will start?`}</div>
      <div class="livesay"></div></div><div class="lt-auct">${portrait(a, 96)}<div class="small">${esc(a.n)}</div>${L.phase === 'sold' ? `<div class="stamp">${L.lead ? 'Sold' : 'No sale'}</div>` : ''}</div></div>`);
  liveTick();
}
// the host runs the sale: takes bids from the phones, lets the room bid, and brings the hammer down
function hostLive(force) {
  const g = st.game, L = g && g.live; if (!L) return; if (st.busy) return liveLater(300); const now = Date.now();
  const next = clone(g), N = next.live; let changed = false;
  if (force) { while (next.live) E.liveHammer(next); return commitLive(next); }
  if (N.phase === 'sold') { if (now - N.soldAt < LIVE_PAUSE) return liveLater(LIVE_PAUSE - (now - N.soldAt)); const done = E.liveHammer(next); if (!done) next.live.last = now; return commitLive(next); }
  st.liveSeen = st.liveSeen || {};
  for (const [pid, d] of Object.entries(st.players)) { const b = d && d.liveBid; if (!b || st.liveSeen[pid] === b.n) continue; st.liveSeen[pid] = b.n;
    if (b.lot === N.queue[N.i].lot.id && E.liveBid(next, pid, b.amt, now)) { N.bidders = N.bidders || {}; N.bidders[b.lot + pid] = 1; changed = true; } }
  if (!N.last) { N.last = now; changed = true; }
  const idle = now - N.last;
  if (!changed && idle > 1600 + Math.random() * 1400 && E.liveProxy(next, now)) changed = true;
  if (!changed && ((N.lead && idle > LIVE_SOLD) || (!N.lead && idle > LIVE_OPEN))) { N.phase = 'sold'; N.soldAt = now; changed = true; }
  if (changed) return commitLive(next);
  liveLater(300);
}
function liveLater(ms) { clearTimeout(hostLive.t); hostLive.t = setTimeout(() => hostLive(false), Math.max(150, ms)); }
function commitLive(next) { if (!next.live) return hostAdvance(next, next.liveJobs || []); st.busy = true; writeGame('play', next).then(() => { st.busy = false; render(); liveLater(250); }); }
function bankHtml(g, pl, pp, sent) {
  const L = E.lender(pl.port), cu = st.draft.cur, here = pl.port, mine = pl.items || [];
  const mineHere = mine.filter(i => !i.pawn && (!i.at || (i.at === here && !i.consign))), pawned = mine.filter(i => i.pawn && i.at === here);
  if (!mineHere.length && !pawned.length) return `<div class="card"><h2>${esc(L.name)}</h2><div class="small muted it">${L.bank ? 'Appraises valuables with the best eyes in the East and lends 30% of their value at 5% a year. Never on fakes.' : `Appraises valuables (not always correctly) and lends 20% of their value at 15% a year.`} Bring something of value.</div></div>`;
  return `<div class="card"><h2>${esc(L.name)}</h2><div class="small muted it">${L.bank ? 'The best appraisers in the East. Lends 30% of the value at 5% a year, never on fakes.' : 'Lends 20% of the value at 15% a year. Their appraisers are good, not perfect.'} Appraisal ${E.APPRAISE_FEE} taels. Unredeemed pledges are sold after two years.</div>
    ${mineHere.map(it => { const ap = cu.bank.appraise.includes(it.id), pw = cu.bank.pawn.includes(it.id), offer = E.pawnOffer(g, here, it);
      return `<div class="row" style="margin-top:8px;align-items:flex-start"><span class="grow">${esc(iname(it))}<br>${verdictChip(it) || '<span class="small muted">not appraised</span>'}</span><span style="display:flex;flex-direction:column;gap:4px"><button data-bapp="${it.id}" class="${ap ? 'on' : ''}" ${sent || (it.known && it.known.m === g.month) ? 'disabled' : ''} style="min-height:36px;font-size:14px">Appraise · ${E.APPRAISE_FEE}</button>
        <button data-bpawn="${it.id}" class="${pw ? 'on' : ''}" ${sent || !offer || cu.sell.includes(it.id) || cu.consign[it.id] ? 'disabled' : ''} style="min-height:36px;font-size:14px">${offer ? `Pawn · ${fmt(offer)}` : 'They won\'t lend on it'}</button></span></div>`; }).join('')}
    ${pawned.map(it => `<div class="row" style="margin-top:8px"><span class="grow">${esc(iname(it))} <span class="small muted">pawned for ${fmt(it.pawn.loan)}</span></span><button data-bred="${it.id}" class="${cu.bank.redeem.includes(it.id) ? 'on' : ''}" ${sent ? 'disabled' : ''} style="min-height:36px;font-size:14px">Redeem · ${fmt(E.redeemCost(g, it))}</button></div>`).join('')}</div>`;
}
// prison: cellmates who know things or can do things for you
const PRISONERS = [
  { id: 'forger', n: 'Fan the Forger', d: 'who painted Song scrolls until a magistrate bought one', p: 'he', hat: 'topknot', skin: '#e2b98f', coat: '#6b5536', beard: 'long', cost: 20, offer: 'I could teach you how my kind of work is done. Then you will see it everywhere.', got: 'You learn to spot a fake (your eye improves in the back rooms).' },
  { id: 'thief', n: 'Quick Lin', d: 'a cat burglar, caught on a roof in the rain', p: 'she', hat: 'scarf', skin: '#dcae85', coat: '#1f1a14', cost: 20, offer: 'When we are out, I know people. Professionals. They will do your next job at half price.', got: 'Your next professional or master thief costs half.' },
  { id: 'informant', n: 'Whispering Ma', d: 'who sold secrets to both sides', p: 'he', hat: 'skullcap', skin: '#d9ab80', coat: '#4d6b2f', beard: 'moustache', cost: 30, offer: 'I still hear things in here. Prices. Who is buying.', got: null },
  { id: 'pirate', n: 'Captain Red Sash', d: 'a pirate awaiting the magistrate', p: 'he', hat: 'scarf', skin: '#cf9d70', coat: '#9b2d20', beard: 'full', patch: true, cost: 20, offer: 'I know where my brothers hunt. Share your rice and I will tell you.', got: null }
];
function prisonScene(g, pl) { const r = E.rng(E.hash(`${g.seed}|${g.month}|${pl.id}|prison`)); return [...PRISONERS].sort(() => r.next() - .5).slice(0, 2); }
function prisonSay(g, pl, c) {
  if (c.id === 'informant') { const r = E.rng(E.hash(`${g.seed}|${g.month}|${pl.id}|inf`)), port = r.pick(E.PORTS.filter(p => p.id !== pl.port)), gd = r.pick(E.GOODS); return `${gd.name} fetches ${fmt(g.prices[port.id][gd.id])} taels in ${port.name}. That one is true, I swear on my mother.`; }
  if (c.id === 'pirate') { const seas = Object.entries(E.CFG.pirates).filter(([k]) => k !== 'flod').sort((a, b) => b[1] - a[1]).map(([k]) => SEAS[k]); return `Stay out of ${seas[0]} and ${seas[1]}. That is where we take our pick.`; }
  return c.got;
}
function prisonHtml(g, pl, pp, sent) {
  const pr = st.draft.cur.prison, left = pl.jail - g.month - 1, bc = E.bribeCost(g, pl);
  return `<div class="card" style="background:#2b2218;color:#f3e7c6"><h2 style="font-family:'Pirata One',serif;font-size:30px;margin:0">The magistrate's prison</h2><div class="it small">${left > 0 ? `${left} more ${left === 1 ? 'month' : 'months'} after this one.` : 'You walk out when this month ends.'} Your ship waits in the harbour, your agents keep bidding, and your cellmates keep talking.</div></div>
    ${prisonScene(g, pl).map(c => { const t = pr.talk[c.id], sp = speak(t ? `"${prisonSay(g, pl, c)}"` : `"${c.offer}"`);
      return `<div class="card folk${sp.cls}"><div class="row">${portrait(c)}<div class="grow"><div class="nm">${esc(c.n)}</div><div class="small muted">${esc(c.d)}</div></div></div><div class="say">${sp.html}</div>
        ${t ? '' : `<div class="choices"><button class="dark" data-ptalk="${c.id}" ${sent || pp.cash < c.cost ? 'disabled' : ''}>Share your rations and a bribe for the guard (${c.cost} taels)</button></div>`}</div>`; }).join('')}
    <div class="card"><h2>Getting out sooner</h2>
      <div class="choices"><button data-pbribe class="${pr.bribe ? 'on' : ''}" ${sent || pr.escape || (pp.cash < bc && !pr.bribe) || left <= 0 ? 'disabled' : ''}>Bribe the warden: out when this month ends (${fmt(bc)} taels)</button>
      <button data-pescape class="${pr.escape ? 'on' : ''}" ${sent || pr.bribe || left <= 0 ? 'disabled' : ''}>Try the wall at night: 40%, else two more months</button></div></div>`;
}
function applyCurios(game, pid, o, base) { // the valuables part of a port visit, in order: sell, consign, bank, buy, bid, steal
  const cu = o.cur; if (!cu) return; const pv = !!game._preview, pl = game.players.find(p => p.id === pid);
  for (const id of cu.withdraw || []) E.withdraw(game, pid, id);
  for (const id of cu.sell || []) E.sellItem(game, pid, id);
  for (const [id, res] of Object.entries(cu.consign || {})) E.consign(game, pid, id, res);
  for (const id of (cu.bank && cu.bank.redeem) || []) E.redeem(game, pid, id);
  for (const id of (cu.bank && cu.bank.appraise) || []) E.bankAppraise(game, pid, id);
  for (const id of (cu.bank && cu.bank.pawn) || []) E.pawn(game, pid, id);
  for (const id of cu.buy || []) { const ok = E.buyItem(game, pid, id); if (!ok && !pv && !(pl.items || []).some(i => i.id === id)) E.payTavern(game, pid, 0, null, { text: 'Someone else bought a piece from the back room before you.', kind: 'curio' }); }
  for (const [id, max] of Object.entries(cu.bids || {})) E.bid(game, pid, id, max);
  if (cu.steal) E.stealItem(game, pid, cu.steal.id, cu.steal.thief, pv);
}
function applyPrison(game, pid, o, base) {
  const pr = o.cur && o.cur.prison; if (!pr) return; const pl = game.players.find(p => p.id === pid);
  for (const c of prisonScene(base || game, pl)) if (pr.talk[c.id] && pl.cash >= c.cost) { pl.cash -= c.cost;
    if (c.id === 'forger') pl.eye = Math.min(3, (pl.eye || 0) + 1); if (c.id === 'thief') pl.thiefDeal = true;
    if (c.id === 'informant' || c.id === 'pirate') E.payTavern(game, pid, 0, null, { text: `${c.n}: "${prisonSay(base || game, pl, c)}"`, kind: 'hearsay' }); }
  if (pr.bribe) E.bribeOut(game, pid); else if (pr.escape) E.escape(game, pid, !!game._preview);
}

// ---------- the tavern ----------
const TAVERNS = { kanton: ['The Golden Dragon', 'Ah Fook', 'dragon'], macao: ['The Crooked Anchor', 'Senhora Inês', 'anchor'], amoy: ['The Tea Clipper', 'Old Tan', 'tea'], ningbo: ['The Silk Lantern', 'Madam Wu', 'lantern'], nagasaki: ['The Dutch Pipe', 'Hendrik the Fat', 'pipe'], manila: ['La Sirena', 'Doña Pilar', 'mermaid'], malacka: ['The Crossed Oars', 'Rahim', 'oars'], batavia: ['The Windmill', 'Mevrouw Hals', 'windmill'], banda: ['The Nutmeg Tree', 'One-eyed Joost', 'nutmeg'], colombo: ['The Cinnamon Garden', 'Senhor Pereira', 'cinnamon'], calicut: ['The Pepper Sack', 'Auntie Kalyani', 'sack'], calcutta: ['The Company Arms', 'Mrs. Pyke', 'crown'], jingdezhen: ['The Kiln Fire', 'Master Liu', 'vase'] };
// the innkeepers' faces
const KEEPERS = {
  kanton: { p: 'he', hat: 'skullcap', skin: '#d9ab80', coat: '#9b2d20', beard: 'moustache' }, macao: { p: 'she', hat: 'scarf', skin: '#e2b48c', coat: '#3f5f8f' },
  amoy: { p: 'he', hat: 'conical', skin: '#cf9d70', coat: '#4d6b2f', beard: 'long' }, ningbo: { p: 'she', hat: 'bun', skin: '#e8c29a', coat: '#9b2d20' },
  nagasaki: { p: 'he', hat: 'cap', skin: '#eab295', coat: '#c08a2a', beard: 'full' }, manila: { p: 'she', hat: 'bun', skin: '#cf9a6c', coat: '#6b3f7a' },
  malacka: { p: 'he', hat: 'songkok', skin: '#a8743f', coat: '#4d6b2f', beard: 'moustache' }, batavia: { p: 'she', hat: 'veil2', skin: '#f2cfb6', coat: '#3f5f8f' },
  banda: { p: 'he', hat: 'tricorn', skin: '#d79d78', coat: '#6b5536', beard: 'full', patch: true }, colombo: { p: 'he', hat: 'wig', skin: '#c89167', coat: '#1f1a14' },
  calicut: { p: 'she', hat: 'scarf', skin: '#9a6840', coat: '#c08a2a' }, calcutta: { p: 'she', hat: 'cap2', skin: '#f2cdb0', coat: '#4d6b2f' },
  jingdezhen: { p: 'he', hat: 'topknot', skin: '#e2b98f', coat: '#3f5f8f', beard: 'long' }
};
const SEAS = { skj: 'the South China Sea', okj: 'the East China Sea', mal: 'the Strait of Malacca', jav: 'the Java Sea', ind: 'the Indian Ocean', flod: 'the rivers inland' };
const GREET = ['wipes a cup and nods towards the room: "Ears are cheap here. Mouths cost a drink."', 'leans over the counter: "A captain came in yesterday who could not stop talking…"', 'pours you something strong: "Some of my guests know things. Buy them a drink and see."', 'polishes a cup without looking up: "Ask what you like. Believe what you like."'];
const DRINK = { kanton: 'cup of rice wine', macao: 'glass of port', amoy: 'cup of rice wine', ningbo: 'cup of rice wine', jingdezhen: 'cup of rice wine', nagasaki: 'cup of sake', manila: 'glass of tuba', calcutta: 'pint of ale' };
const drinkOf = port => DRINK[port] || 'mug of arrack';
const DRINK_PRICE = 12, MAX_DRINKS = 5;
const TRUTH = [0, .5, .7, .85, .6, .3]; // how likely the story is true after n drinks: more helps, until it doesn't
const FOLK = [
  { n: 'Tomás', d: 'a Portuguese mate with a gold earring', p: 'he', hat: 'tricorn', skin: '#d6a57a', beard: 'stubble', coat: '#3f5f8f' },
  { n: 'Widow Liang', d: 'who sells dumplings by the door', p: 'she', hat: 'bun', skin: '#e3bb92', coat: '#6b3f7a' },
  { n: 'Old Hamid', d: 'an Arab pilot with a white beard', p: 'he', hat: 'turban', skin: '#b98457', beard: 'long', coat: '#e8d6a8' },
  { n: 'Jan Pieterszoon', d: 'a sunburnt Dutch gunner', p: 'he', hat: 'cap', skin: '#e4a385', beard: 'full', coat: '#4d6b2f' },
  { n: 'Little Chen', d: 'a deck boy who hears everything', p: 'he', hat: 'skullcap', skin: '#e6c094', coat: '#9b2d20' },
  { n: 'Rosa', d: 'a cigar roller from Manila', p: 'she', hat: 'scarf', skin: '#c99366', coat: '#c08a2a' },
  { n: 'Mr. Finch', d: 'a Company clerk in an inky coat', p: 'he', hat: 'wig', skin: '#efc9ad', coat: '#1f1a14' },
  { n: 'Abu Bakar', d: 'a Malay boatman', p: 'he', hat: 'songkok', skin: '#a87447', beard: 'moustache', coat: '#4d6b2f' },
  { n: 'Sister Agnès', d: 'a French nun who keeps the mission books', p: 'she', hat: 'veil', skin: '#f0cdb2', coat: '#1f1a14' },
  { n: 'Kenji', d: 'a quiet interpreter from Nagasaki', p: 'he', hat: 'topknot', skin: '#e5bf96', coat: '#3f5f8f' },
  { n: 'Big Wu', d: 'a dock foreman with forearms like hams', p: 'he', hat: 'conical', skin: '#d9a679', beard: 'moustache', coat: '#6b5536' },
  { n: 'Moll Tibbs', d: 'an English sailmaker with a clay pipe', p: 'she', hat: 'scarf', skin: '#f1c7a8', coat: '#9b2d20' },
  { n: 'Ravi', d: 'a Bengali moneylender with ink-stained fingers', p: 'he', hat: 'turban', skin: '#9c6b43', beard: 'moustache', coat: '#c08a2a' },
  { n: 'Granny Ho', d: 'who has outlived three husbands and two pirates', p: 'she', hat: 'bun', skin: '#dcae85', coat: '#4d6b2f' }
];
const PRON = { he: ['He', 'his', 'him'], she: ['She', 'her', 'her'] };
function hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; }

// ink portrait, drawn from a few traits
function portrait(c, size = 64) {
  const ink = '#3b2a14', S = c.skin, hair = c.hat === 'wig' ? '#efe9dc' : c.beard === 'long' ? '#e8e2d4' : '#2a1d0e';
  const hats = {
    tricorn: `<path d="M22 30 Q50 6 78 30 Q64 24 50 26 Q36 24 22 30Z" fill="#1f1a14"/><path d="M26 29 Q50 20 74 29" stroke="#c08a2a" stroke-width="1.5" fill="none"/>`,
    bun: `<path d="M29 40 Q30 17 50 17 Q70 17 71 40 Q66 26 50 25 Q34 26 29 40Z" fill="${hair}"/><circle cx="50" cy="13" r="8" fill="${hair}"/><path d="M42 12 L60 9" stroke="#c08a2a" stroke-width="2"/>`,
    turban: `<path d="M27 36 Q26 14 50 12 Q74 14 73 36 Q50 28 27 36Z" fill="#efe6d2" stroke="${ink}" stroke-width="1.5"/><path d="M30 28 Q50 18 70 28M32 22 Q50 14 68 22" stroke="#b8a98a" fill="none"/><circle cx="50" cy="26" r="3" fill="#9b2d20"/>`,
    cap: `<path d="M27 33 Q30 15 50 15 Q72 15 74 33 Q50 27 27 33Z" fill="#3b2a14"/><path d="M24 33 Q50 27 78 33" stroke="${ink}" stroke-width="3"/>`,
    skullcap: `<path d="M31 31 Q33 16 50 16 Q67 16 69 31 Q50 25 31 31Z" fill="#1f1a14"/><circle cx="50" cy="15" r="2.5" fill="#9b2d20"/>`,
    scarf: `<path d="M27 44 Q24 14 50 13 Q76 14 73 44 Q70 28 50 26 Q30 28 27 44Z" fill="${c.coat}"/><path d="M70 40 Q80 50 74 60" stroke="${c.coat}" stroke-width="5" fill="none"/>`,
    wig: `<path d="M28 44 Q24 16 50 15 Q76 16 72 44" fill="${hair}" stroke="#cfc6b2"/><circle cx="27" cy="48" r="6" fill="${hair}" stroke="#cfc6b2"/><circle cx="73" cy="48" r="6" fill="${hair}" stroke="#cfc6b2"/>`,
    songkok: `<path d="M32 30 L33 15 L67 15 L68 30 Q50 26 32 30Z" fill="#1f1a14"/>`,
    veil: `<path d="M22 70 Q20 16 50 13 Q80 16 78 70 L70 70 Q72 30 50 28 Q28 30 30 70Z" fill="#1f1a14"/><path d="M30 31 Q50 24 70 31" stroke="#f3e7c6" stroke-width="4" fill="none"/>`,
    topknot: `<path d="M31 30 Q33 19 50 19 Q67 19 69 30 Q50 26 31 30Z" fill="${hair}"/><rect x="46" y="9" width="8" height="12" rx="3" fill="${hair}"/>`,
    veil2: `<path d="M26 46 Q22 14 50 13 Q78 14 74 46 Q70 28 50 26 Q30 28 26 46Z" fill="#f7f1e2" stroke="#3b2a14" stroke-width="1.5"/><path d="M28 36 Q50 26 72 36" stroke="#cfc6b2" fill="none"/>`,
    cap2: `<path d="M28 36 Q30 14 50 14 Q70 14 72 36 Q60 26 50 27 Q40 26 28 36Z" fill="#f7f1e2" stroke="#3b2a14" stroke-width="1.5"/><path d="M28 36 Q24 30 30 26M72 36 Q76 30 70 26" stroke="#3b2a14" fill="none"/><path d="M33 28 Q50 20 67 28" stroke="#9b2d20" stroke-width="2" fill="none"/>`,
    conical: `<path d="M12 31 L50 6 L88 31 Q50 25 12 31Z" fill="#d8b56a" stroke="${ink}" stroke-width="1.5"/><path d="M50 6 L36 29M50 6 L64 29" stroke="#a8894a"/>`
  };
  const beards = {
    stubble: `<path d="M36 58 Q50 72 64 58" stroke="${ink}" stroke-width="5" stroke-dasharray="1 2.2" fill="none" opacity=".55"/>`,
    full: `<path d="M32 50 Q34 76 50 78 Q66 76 68 50 Q62 62 50 63 Q38 62 32 50Z" fill="#9a5a2c"/>`,
    long: `<path d="M34 54 Q38 88 50 92 Q62 88 66 54 Q58 64 50 64 Q42 64 34 54Z" fill="${hair}" stroke="#cfc6b2"/>`,
    moustache: `<path d="M40 59 Q50 54 60 59 Q55 57 50 58 Q45 57 40 59Z" fill="#2a1d0e" stroke="#2a1d0e" stroke-width="2"/>`
  };
  return `<svg class="face" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#efe0bb" stroke="${ink}" stroke-width="2"/>
    <clipPath id="cp${size}${c.n.length}"><circle cx="50" cy="50" r="48"/></clipPath><g clip-path="url(#cp${size}${c.n.length})">
    <path d="M14 100 Q16 76 38 72 L62 72 Q84 76 86 100Z" fill="${c.coat}" stroke="${ink}" stroke-width="2"/><path d="M42 66 L42 76 Q50 80 58 76 L58 66Z" fill="${S}"/>
    <ellipse cx="29" cy="47" rx="4" ry="6" fill="${S}" stroke="${ink}" stroke-width="1.5"/><ellipse cx="71" cy="47" rx="4" ry="6" fill="${S}" stroke="${ink}" stroke-width="1.5"/>
    <ellipse cx="50" cy="46" rx="21" ry="25" fill="${S}" stroke="${ink}" stroke-width="2"/>
    ${c.hat === 'tricorn' || c.hat === 'cap' || c.hat === 'songkok' ? `<path d="M30 36 Q50 26 70 36" stroke="${hair}" stroke-width="5" fill="none"/>` : ''}
    <path d="M38 41 Q42 38 46 41M54 41 Q58 38 62 41" stroke="${ink}" stroke-width="2" fill="none"/>
    <g class="eyes" style="animation-delay:-${(c.n.length * 0.73) % 4}s"><circle cx="42" cy="46" r="2.2" fill="${ink}"/><circle cx="58" cy="46" r="2.2" fill="${ink}"/></g>
    <path d="M50 47 Q47 55 50 56 Q52 56 53 55" stroke="${ink}" stroke-width="1.6" fill="none"/>
    ${beards[c.beard] || ''}<path class="mouth" d="M44 62 Q50 ${c.p === 'she' ? 65 : 64} 56 62" stroke="${c.p === 'she' ? '#9b2d20' : ink}" stroke-width="2" fill="none"/>
    ${c.patch ? `<path d="M30 40 L70 34" stroke="#1f1a14" stroke-width="1.5"/><ellipse cx="58" cy="45" rx="6" ry="5" fill="#1f1a14"/>` : ''}${hats[c.hat] || ''}</g></svg>`;
}
// the hanging sign of each tavern
function signboard(kind, name) {
  const P = '#f3e7c6', R = '#9b2d20';
  const em = {
    dragon: `<text x="50" y="66" text-anchor="middle" font-family="Ma Shan Zheng" font-size="44" fill="${P}">龙</text>`,
    tea: `<text x="50" y="66" text-anchor="middle" font-family="Ma Shan Zheng" font-size="44" fill="${P}">茶</text>`,
    anchor: `<g stroke="${P}" stroke-width="4" fill="none" stroke-linecap="round"><circle cx="50" cy="30" r="5"/><path d="M50 35V70M38 44H62M30 58Q34 72 50 72Q66 72 70 58"/></g>`,
    lantern: `<g><ellipse cx="50" cy="51" rx="15" ry="17" fill="${R}" stroke="${P}" stroke-width="2"/><rect x="43" y="30" width="14" height="5" fill="${P}"/><rect x="43" y="67" width="14" height="5" fill="${P}"/><path d="M50 34Q41 51 50 68M50 34Q59 51 50 68" stroke="${P}" fill="none"/></g>`,
    pipe: `<g stroke="${P}" stroke-width="5" fill="none" stroke-linecap="round"><path d="M24 40Q50 50 62 52"/><path d="M62 46h14v14q0 8-7 8t-7-8z" fill="${P}"/></g>`,
    mermaid: `<g fill="${P}"><circle cx="40" cy="32" r="7"/><path d="M36 40Q30 56 46 62Q58 66 64 74L72 66Q66 68 60 62Q50 54 46 40Z"/></g>`,
    oars: `<g stroke="${P}" stroke-width="4" stroke-linecap="round"><path d="M28 28L72 72M72 28L28 72"/></g><g fill="${P}"><ellipse cx="27" cy="27" rx="5" ry="9" transform="rotate(-45 27 27)"/><ellipse cx="73" cy="27" rx="5" ry="9" transform="rotate(45 73 27)"/></g>`,
    windmill: `<g stroke="${P}" stroke-width="3" fill="none"><path d="M42 74L46 50H54L58 74Z" fill="${P}"/><path d="M50 48L30 30M50 48L70 30M50 48L30 66M50 48L70 66"/></g>`,
    nutmeg: `<g><ellipse cx="50" cy="50" rx="16" ry="19" fill="#6b3f2a" stroke="${P}" stroke-width="2"/><path d="M38 40Q50 50 44 66M62 40Q50 52 56 66M50 31V69" stroke="${R}" stroke-width="2.5" fill="none"/></g>`,
    cinnamon: `<g stroke="${P}" stroke-width="7" stroke-linecap="round"><path d="M32 70L50 28M44 72L58 28M56 72L70 30"/></g>`,
    sack: `<path d="M34 40Q30 74 50 74Q70 74 66 40Q58 44 50 40Q42 44 34 40Z" fill="${P}"/><path d="M40 32L50 40L60 32" stroke="${P}" stroke-width="3" fill="none"/>`,
    crown: `<path d="M28 66L30 38L40 52L50 32L60 52L70 38L72 66Z" fill="${P}"/>`,
    vase: `<path d="M44 28H56L54 36Q68 46 64 62Q60 72 50 72Q40 72 36 62Q32 46 46 36Z" fill="${P}"/><path d="M40 52Q50 46 60 52" stroke="#3f5f8f" stroke-width="3" fill="none"/>`
  };
  return `<svg class="sign" viewBox="0 0 120 112" aria-label="The sign of ${esc(name)}"><path d="M4 6H104" stroke="#2a1d0e" stroke-width="5" stroke-linecap="round"/><path d="M22 8V24M86 8V24" stroke="#6b5536" stroke-width="2" stroke-dasharray="3 2"/>
    <g transform="translate(10 22)"><rect x="0" y="0" width="88" height="84" rx="8" fill="#7a4a22" stroke="#2a1d0e" stroke-width="3"/><rect x="5" y="5" width="78" height="74" rx="5" fill="none" stroke="#c08a2a" stroke-width="1.5"/><g transform="translate(-6 -8)">${em[kind] || em.anchor}</g></g></svg>`;
}

function tavernScene(game, pid) {
  const pl = game.players.find(p => p.id === pid); if (!pl || pl.dest) return null;
  const key = `${game.seed}|${game.month}|${pid}|${pl.port}`, r = E.rng(hashStr(key));
  const others = game.players.filter(p => p.id !== pid), far = E.PORTS.filter(p => p.id !== pl.port);
  const nameOf = o => (st.players[o.id] && st.players[o.id].name) || o.name;
  const topic = () => {
    const t = r.int(0, others.length ? 4 : 3);
    if (t === 1 || t === 3) return { id: 'trend', label: 'what is coming in the markets', kind: 'trend' };
    if (t === 0) { const port = r.pick(far), gd = r.pick(E.GOODS); return { id: `p-${port.id}-${gd.id}`, label: `${gd.name.toLowerCase()} in ${port.name}`, kind: 'price', port: port.id, good: gd.id }; }
    if (t === 2) return { id: 'waters', label: 'which waters the pirates favour', kind: 'waters' };
    if (!others.length) return { id: 'waters', label: 'which waters the pirates favour', kind: 'waters' };
    const o = r.pick(others); return { id: 'w-' + o.id, label: `${nameOf(o)}'s purse`, kind: 'wealth', who: o.id };
  };
  const pickFolk = [...FOLK].sort(() => r.next() - .5).slice(0, 2);
  const folk = pickFolk.map((c, i) => { let a = topic(), b = topic(), guard = 0; while (b.id === a.id && guard++ < 5) b = topic(); return { id: 'f' + i, c, topics: [a, b] }; });
  const [name, keeper, sign] = TAVERNS[pl.port] || ['The Harbour Inn', 'The innkeeper', 'anchor'];
  let deal = null;
  { const port = r.pick(far), cands = E.GOODS.filter(g => E.factor(port.id, g.id) <= 1 && g.base >= 30), gd = r.pick(cands.length ? cands : E.GOODS);
    deal = { id: 'deal', price: 250, title: `${r.pick(['A merchant', 'A widow who runs her late husband\'s trading house', 'A cousin of mine', 'An old shipmate', 'A temple steward with a full storeroom', 'A Hokkien trader'])} in ${port.name} will sell you ${gd.name.toLowerCase()} at half price.`, answer: `Insider deal: buy ${gd.name.toLowerCase()} at half price in ${port.name}. Used up after one purchase.`, card: { port: port.id, good: gd.id, factor: .5 } }; }
  return { key, name, keeper, sign, greet: `${keeper} ${GREET[r.int(0, GREET.length - 1)]}`, folk, deal, drink: drinkOf(pl.port) };
}
// what an informant says about a topic after n drinks (the same every time you ask)
function hearsay(game, scene, f, t, n) {
  const r = E.rng(hashStr(`${scene.key}|${f.id}|${t.id}|${n}`)), lie = !r.chance(TRUTH[n] || .3);
  const [He] = PRON[f.c.p];
  if (t.kind === 'price') { const tv = game.prices[t.port][t.good]; const v = Math.max(1, Math.round(lie ? tv * (r.chance(.5) ? r.range(.4, .65) : r.range(1.6, 2.3)) : tv * r.range(.92, 1.08)));
    return { text: `${E.G[t.good].name} fetches about ${fmt(v)} taels in ${E.P[t.port].name}.`, lie }; }
  if (t.kind === 'wealth') { const o = game.players.find(p => p.id === t.who), nm = (st.players[o.id] && st.players[o.id].name) || o.name, w = E.netWorth(game, o) * (lie ? (r.chance(.5) ? r.range(.45, .6) : r.range(1.6, 2)) : r.range(.88, 1.12));
    return { text: `${nm} is worth about ${fmt(Math.round(w / 100) * 100)} taels, ship and cargo included.`, lie }; }
  if (t.kind === 'trend') { // coming surges and crashes: the real plans, or a tall tale
    const soon = (game.events || []).filter(e => e.until >= game.month).sort((a, b) => a.from - b.from);
    let e = soon.length ? soon[r.int(0, soon.length - 1)] : null;
    if (lie || !e) { if (!e && !lie) return { text: `Quiet times. I've heard of no shortages or gluts coming.`, lie: false };
      const port = r.pick(E.PORTS.filter(p => !e || p.id !== e.port)), gd = r.pick(E.GOODS); e = { port: port.id, good: gd.id, up: r.chance(.55), from: game.month + r.int(1, 2) }; }
    const when = e.from <= game.month ? 'right now' : e.from === game.month + 1 ? 'next month' : 'in two months';
    return { text: e.up ? `There's a ${E.G[e.good].name.toLowerCase()} shortage coming to ${E.P[e.port].name}, ${when}. Prices will soar.` : `${E.P[e.port].name} will be drowning in ${E.G[e.good].name.toLowerCase()} ${when}. Prices will collapse.`, lie };
  }
  const seas = Object.entries(E.CFG.pirates).filter(([k]) => k !== 'flod').sort((a, b) => b[1] - a[1]).map(([k]) => SEAS[k]);
  const pair = lie ? seas.slice(-2) : seas.slice(0, 2);
  return { text: `The pirates are thickest in ${pair[0]} and ${pair[1]}.`, lie };
}
const CUES = ['', '{He} takes a long swallow and starts talking.', '{He} leans closer, quite sure of {him}self now.', '{He} wipes {his} mouth and lowers {his} voice.', '{His} eyes are going glassy.', '{He} is singing now, and the story keeps growing.'];
const cue = (c, n) => { const [He, his, him] = PRON[c.p]; return CUES[n].replace('{He}', He).replace('{His}', his[0].toUpperCase() + his.slice(1)).replace('{his}', his).replace('{him}', him); };
// a line that is new appears word by word while the speaker's mouth moves; afterwards it is plain text
const spokenAt = new Map();
function speak(text) {
  const now = Date.now(); if (!spokenAt.has(text)) spokenAt.set(text, now);
  const fresh = !REDUCED && now - spokenAt.get(text) < 3500;
  if (!fresh) return { cls: '', html: esc(text) };
  if (!speak.t) speak.t = setTimeout(() => { speak.t = 0; render(); }, 3600 - (now - spokenAt.get(text)));
  return { cls: ' talking', html: text.split(' ').map((w, i) => `<span class="w" style="--i:${i}">${esc(w)} </span>`).join('') };
}
function tavernHtml(g, pl, pp, sent) {
  const sc = tavernScene(g, st.uid); if (!sc) return '';
  const talk = st.draft.talk || {}, notes = (pl.notes || []).slice().reverse(), cards = pl.cards || [];
  const folkHtml = sc.folk.map(f => {
    const t = talk[f.id] || {}, [He, his] = PRON[f.c.p], topic = f.topics.find(x => x.id === t.topic);
    let inner, talking = '';
    if (t.left) inner = `<div class="small muted it">You leave ${his === 'her' ? 'her' : 'him'} to ${his} drink.</div>`;
    else if (!t.beers) { const sp = speak(`"I could tell you about ${f.topics[0].label}… or about ${f.topics[1].label}. Thirsty work, talking."`); talking = sp.cls; inner = `<div class="say">${sp.html}</div>
      <div class="choices">${f.topics.map(x => `<button class="dark" data-talk="${f.id}" data-topic="${x.id}" ${sent || pp.cash < DRINK_PRICE ? 'disabled' : ''}>Buy a ${esc(sc.drink)} and ask about ${esc(x.label)} <span class="small">(${DRINK_PRICE} taels)</span></button>`).join('')}<button data-talk="${f.id}" data-leave="1" ${sent ? 'disabled' : ''}>No thanks</button></div>`; }
    else { const h = hearsay(g, sc, f, topic, t.beers), sp = speak(`"${h.text}"`); talking = sp.cls;
      inner = `<div class="small muted it">${t.beers} ${t.beers === 1 ? sc.drink : sc.drink.replace(/^(\w+)/, '$1s')} so far. ${esc(cue(f.c, t.beers))}</div><div class="say">${sp.html}</div>
        ${t.done ? `<div class="small muted it">Written in your notes.</div>` : `<div class="choices"><button class="dark" data-talk="${f.id}" data-more="1" ${sent || t.beers >= MAX_DRINKS || pp.cash < DRINK_PRICE ? 'disabled' : ''}>Another ${esc(sc.drink)}? <span class="small">(${DRINK_PRICE} taels)</span></button><button data-talk="${f.id}" data-done="1" ${sent ? 'disabled' : ''}>That's enough, thank you</button></div>`}`; }
    return `<div class="card folk${talking}"><div class="row">${portrait(f.c)}<div class="grow"><div class="nm">${esc(f.c.n)}</div><div class="small muted">${esc(f.c.d)}</div></div></div>${inner}</div>`;
  }).join('');
  const keeperC = { n: sc.keeper, ...(KEEPERS[st.game.players.find(p => p.id === st.uid).port] || { p: 'he', hat: 'skullcap', skin: '#d9ab80', coat: '#6b5536' }) };
  const dealSp = sc.deal && speak(`"${sc.deal.title} I can put you in touch. My word is good."`);
  const dealHtml = sc.deal ? `<div class="card folk${dealSp.cls}" style="border-color:var(--red)"><div class="row">${portrait(keeperC, 48)}<div class="grow"><div class="nm">${esc(sc.keeper)}</div><div class="small muted">the innkeeper, quietly</div></div></div>
      <div class="say">${dealSp.html}</div>${st.draft.tavern.includes('deal') ? `<div class="answer">${esc(sc.deal.answer)}</div>` : `<div class="choices"><button class="dark" data-buyinfo="deal" ${sent || pp.cash < sc.deal.price ? 'disabled' : ''}>Pay for the introduction <span class="small">(${sc.deal.price} taels)</span></button></div>`}</div>` : '';
  return `<div class="tavhead">${signboard(sc.sign, sc.name)}<div><h2 style="font-family:'Pirata One',serif;font-size:30px;line-height:1">${esc(sc.name)}</h2><div class="it muted small">${esc(sc.greet)}</div></div></div>
    ${folkHtml}${appraiserHtml(g, pl, pp, sent)}${dealHtml}
    ${cards.length || notes.length ? `<section><h2>Your notes <span class="small muted it">only you see these</span></h2>
      ${cards.map(c => `<div class="note" style="border-left:4px solid var(--red)"><b>Insider deal:</b> ${esc(E.G[c.good].name.toLowerCase())} at half price in ${esc(E.P[c.port].name)}.</div>`).join('')}
      ${notes.map(n => `<div class="logl"><span>${esc(n.text)}</span><span class="small muted" style="white-space:nowrap">${esc(E.P[n.port] ? E.P[n.port].name : '')} · ${esc(monthName(n.m).split(' ')[0].slice(0, 3))}</span></div>`).join('')}</section>` : ''}`;
}
function voyageHtml(g, pl) {
  const job = (g.log || []).filter(e => e.who === pl.id && e.m === g.month && e.kind === 'job');
  if (pl.arrived !== g.month) return job.length ? `<div class="card" style="border-color:${job[0].ok ? 'var(--green)' : 'var(--red)'}"><h2>Last month's work</h2>${job.map(e => `<div class="logl"><span>${esc(e.text)}</span><span style="white-space:nowrap;color:${e.ok ? 'var(--green)' : 'var(--red)'}">${Math.round(e.chance * 100)}%</span></div>`).join('')}</div>` : '';
  const ev = (g.log || []).filter(e => e.who === pl.id && e.m > (pl.left ?? -1) && e.m <= g.month && EV.includes(e.kind));
  return `<div class="card" style="border-color:${ev.length ? 'var(--red)' : 'var(--ink)'}"><h2>The voyage to ${esc(E.P[pl.port].name)}</h2>${ev.length ? ev.map(e => `<div class="logl"><span>${esc(e.text)}</span><span style="white-space:nowrap;color:${e.ok ? 'var(--green)' : 'var(--red)'}">${e.chance != null ? Math.round(e.chance * 100) + '%' : ''}</span></div>`).join('') : '<div class="small muted it">A calm passage. Nothing to report.</div>'}</div>`;
}
function receiptHtml() {
  const lines = []; preview((name, d) => lines.push([name, d]));
  if (!lines.length) return '';
  return `<div class="card"><h2>This visit</h2>${lines.map(([n, d]) => `<div class="row small"><span class="grow">${esc(n)}</span><b style="color:${d > 0 ? 'var(--green)' : 'var(--red)'}">${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}</b></div>`).join('')}</div>`;
}

function paidHtml(pl, gd, price) { // what the chests still in the hold cost, on average
  const have = pl.hold[gd] || 0, paid = pl.paid && pl.paid[gd];
  if (!have || !paid) return '';
  const avg = Math.round(paid / have), diff = price - avg;
  return `<div class="paid">paid ${fmt(avg)} each${diff ? ` · <b style="color:${diff > 0 ? 'var(--green)' : 'var(--red)'}">${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}</b>` : ''}</div>`;
}
function put(el, h) { if (el._h !== h || el.firstChild !== el._first || !el.firstChild) { el.innerHTML = h; el._h = h; el._first = el.firstChild; } } // rebuild only when changed, so taps aren't lost
function renderBattle(head, body, foot, g, pl, b) {
  for (const el of [head, body, foot]) if (!el.__hp) { el.__hp = 1; Object.defineProperty(el, '__h', { set(v) { put(el, v); } }); }
  const d = st.players[st.uid] || {}, answered = d.battle && d.battle.id === b.id && d.battle.round === b.round ? d.battle : null;
  const lines = (g.log || []).filter(e => e.m === g.month && e.who === st.uid && BATTLE_KINDS.includes(e.kind)).slice(-6);
  const flee = Math.round(E.fleeChance(pl, b.ships) * 100), sail = b.kind === 'liyuen' ? '#9b2d20' : b.kind === 'prize' ? '#d8c08a' : '#1f1a14';
  const foes = E.foesOf(clone(b)), key = b.id + ':' + b.round, alive = foes.map((f, i) => i).filter(i => foes[i].hp > 0);
  if (!st.bSel || st.bSel.id !== b.id || !alive.includes(st.bSel.target)) st.bSel = { id: b.id, target: alive.slice().sort((x, y) => foes[x].hp - foes[y].hp)[0] };
  const tgt = st.bSel.target;
  head.__h = `<div class="small muted sc">${esc(monthName(g.month))} · bound for ${esc(E.P[pl.dest].name)}</div><h1 style="color:var(--red)">${b.kind === 'liyuen' ? "Li Yuen's fleet!" : b.kind === 'prize' ? 'A prize!' : 'Pirates!'}</h1><div class="small it">Round ${b.round + 1}. ${b.ships} of ${b.ships0} ${b.kind === 'liyuen' ? 'war junks' : b.kind === 'prize' ? 'merchant junks' : 'pirate junks'} still ${b.kind === 'prize' ? 'afloat' : 'in the fight'}.</div>`;
  const others = (g.battles || []).filter(x => x.pid !== st.uid);
  body.__h = `<div class="small muted">${answered ? 'Your guns are aimed at:' : 'Tap the ship to fire at:'}</div>
    <div class="foes pick">${foes.map((f, i) => `<button type="button" data-foe="${i}" class="foe-b ${f.hp <= 0 ? 'down' : ''} ${i === tgt && f.hp > 0 ? 'sel' : ''} ${f.max > 1 ? 'big' : ''}" ${f.hp <= 0 || answered ? 'disabled' : ''} aria-label="${f.max > 1 ? 'Big junk' : 'Small junk'}${f.hp <= 0 ? ', sunk' : ''}">${JUNK(sail)}<span class="hp">${f.hp > 0 ? '●'.repeat(f.hp) + '○'.repeat(f.max - f.hp) : '✕'}</span></button>`).join('')}</div>
    <div class="small muted it" style="margin:2px 0 8px">Small junks sink with one hit. Big ones take two, hit harder and carry more booty.</div>
    <div class="card"><div class="row"><b class="grow">${esc(E.S[pl.ship].name)}</b><span>${pl.guns} ${pl.guns === 1 ? 'gun' : 'guns'}</span></div><div class="small">Hull ${pl.hull}%</div><div class="bar"><i style="width:${pl.hull}%;background:${pl.hull < 50 ? 'var(--red)' : 'var(--ink)'}"></i></div></div>
    ${lines.length ? `<div>${lines.map(e => `<div class="logl"><span>${esc(e.text)}</span><span style="white-space:nowrap;color:${e.ok ? 'var(--green)' : 'var(--red)'}">${e.chance != null && e.kind !== 'pirates' && e.kind !== 'liyuen' ? Math.round(e.chance * 100) + '%' : ''}</span></div>`).join('')}</div>` : ''}
    ${others.length ? `<div class="small muted it" style="margin-top:6px">Also fighting right now: ${others.map(x => esc(pname(x.pid))).join(', ')}.</div>` : ''}`;
  for (const btn of body.querySelectorAll('[data-foe]')) btn.onclick = () => { st.bSel.target = +btn.dataset.foe; render(); };
  const send = (choice, aim) => { writeMine({ battle: { id: b.id, round: b.round, choice, target: tgt, aim: aim ?? null } }); st.aiming = null; render(); hostStep(false); };
  if (answered) {
    const q = answered.aim;
    foot.__h = `<div class="note" style="text-align:center">${answered.choice === 'fight' ? `Fire! ${q != null ? (q > .8 ? 'A fine shot' : q < .3 ? 'A poor shot' : 'A fair shot') + ` (${Math.round(E.hitChance(q) * 100)}% per gun).` : ''}` : b.kind === 'prize' ? 'Let her go.' : 'Run for it!'} Watch the TV…</div>`;
  } else if (st.aiming === key) { // the aiming meter: stop the needle in the middle
    foot.__h = `<div class="small" style="text-align:center;margin-bottom:4px">Stop the needle in the gold for the best shot</div><div class="meter" id="meter"><i class="zone"></i><i class="needle" id="needle"></i></div><button class="main" id="fireNow" style="margin-top:8px">FIRE!</button>`;
    const period = 2170, posAt = now => (1 - Math.cos((now - st.aimT0) / period * Math.PI * 2)) / 2;
    if (!st.aimLoop) { const run = now => { const n = $('needle'); if (!n || !st.aiming) { st.aimLoop = false; return; } n.style.left = posAt(now) * 100 + '%'; requestAnimationFrame(run); }; st.aimLoop = true; requestAnimationFrame(run); }
    $('fireNow').onclick = () => send('fight', Math.max(0, 1 - Math.abs(posAt(performance.now()) - .5) * 2));
  } else {
    foot.__h = `<div class="row"><button class="main grow" id="aimBtn">Aim &amp; fire<br><span style="font-size:14px;font-family:'IM Fell English',serif">${pl.guns} ${pl.guns === 1 ? 'gun' : 'guns'} · 30–50% each</span></button><button class="main grow" id="fleeBtn" style="background:var(--ink)">${b.kind === 'prize' ? 'Let her go' : 'Flee'}<br><span style="font-size:14px;font-family:'IM Fell English',serif">${b.kind === 'prize' ? 'no risk' : flee + '% chance'}</span></button></div><div class="small muted" id="bcount" style="text-align:center"></div>`;
    $('aimBtn').onclick = () => { st.aiming = key; st.aimT0 = performance.now(); render(); };
    $('fleeBtn').onclick = () => send('flee');
  }
  const tick = () => { const c = $('bcount'); if (!c) { clearInterval(st.bTick); st.bTick = null; return; } const left = Math.max(0, Math.ceil((BATTLE_WAIT - (Date.now() - (b.askedAt || Date.now()))) / 1000)); c.textContent = `The captain decides in ${left} s if you don't.`; };
  clearInterval(st.bTick); st.bTick = setInterval(tick, 1000); tick();
}
function shipHtml(pl) { return `<div class="card"><div class="row"><b class="grow">${esc(E.S[pl.ship].name)}</b><span class="small">${pl.guns} ${pl.guns === 1 ? 'gun' : 'guns'}</span></div><div class="small">Hull ${pl.hull}%</div><div class="bar"><i style="width:${pl.hull}%;background:${pl.hull < 50 ? 'var(--red)' : 'var(--ink)'}"></i></div></div>`; }
function invHtml(g, pl, pp) { // what you own now, and what it will be once you sail
  const S = E.S[pp.ship], goods = [...new Set([...Object.keys(pl.hold), ...Object.keys(pp.hold)])];
  const here = !pl.dest && g.prices[pl.port];
  const rows = goods.map(gd => { const q = pl.hold[gd] || 0, q2 = pp.hold[gd] || 0, avg = pp.paid && pp.paid[gd] && q2 ? Math.round(pp.paid[gd] / q2) : pl.paid && pl.paid[gd] && q ? Math.round(pl.paid[gd] / q) : null, price = here ? here[gd] : null;
    return `<tr><td>${esc(E.G[gd].name)}</td><td class="n">${q}${q2 !== q ? ` <span style="color:${q2 > q ? 'var(--green)' : 'var(--red)'}">→ ${q2}</span>` : ''}</td><td class="n">${avg != null ? fmt(avg) : '–'}</td><td class="n">${price != null ? `${fmt(price)}${avg != null ? ` <span style="color:${price >= avg ? 'var(--green)' : 'var(--red)'}">${price >= avg ? '+' : '−'}${fmt(Math.abs(price - avg))}</span>` : ''}` : '–'}</td></tr>`; }).join('');
  const chg = (a, b, unit = '') => a === b ? `${fmt(a)}${unit}` : `${fmt(a)}${unit} <span style="color:${b > a ? 'var(--green)' : 'var(--red)'}">→ ${fmt(b)}${unit}</span>`;
  const cards = pp.cards || [];
  return `<div class="card"><table class="inv"><thead><tr><th>Goods</th><th class="n">Chests</th><th class="n">Paid each</th><th class="n">${here ? 'Price here' : 'Price'}</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="muted">The hold is empty.</td></tr>'}</tbody></table>
      <div class="small muted" style="margin-top:6px">Hold ${E.cargoUsed(pp)} of ${S.cargo} chests in use (guns take ${E.CFG.gunSpace} each).</div></div>
    <div class="card"><div class="row"><span class="grow">Cash</span><b>${chg(pl.cash, pp.cash, ' taels')}</b></div>
      <div class="row"><span class="grow">Gold in the vault in Canton</span><b style="color:var(--gold)">${chg(pl.gold, pp.gold, ' kg')}</b></div>
      <div class="row"><span class="grow">Ship</span><b>${pl.ship === pp.ship ? esc(S.name) : `${esc(E.S[pl.ship].name)} → ${esc(S.name)}`}</b></div>
      <div class="row"><span class="grow">Guns</span><b>${chg(pl.guns, pp.guns)} <span class="small muted">of max ${S.maxGuns}</span></b></div>
      <div class="row"><span class="grow">Hull</span><b>${chg(pl.hull, pp.hull, '%')}</b></div>
      ${pl.tributeUntil >= g.month || pp.tributeUntil >= g.month ? `<div class="row"><span class="grow">Li Yuen's protection</span><b>until ${esc(monthName(pp.tributeUntil))}</b></div>` : ''}
      ${cards.map(c => `<div class="row small"><span class="grow">Insider deal</span><span>${esc(E.G[c.good].name.toLowerCase())}, half price in ${esc(E.P[c.port].name)}</span></div>`).join('')}</div>
    ${JSON.stringify(pl.hold) !== JSON.stringify(pp.hold) || pl.cash !== pp.cash ? '<div class="small muted it">An arrow shows what changes when you sail. Nothing is final until then.</div>' : ''}`;
}
function holdHtml(pl) { const items = Object.entries(pl.hold); return `<div class="card"><h2>The hold</h2>${items.length ? items.map(([gd, q]) => `<div class="row"><span class="grow">${esc(E.G[gd].name)}${pl.paid && pl.paid[gd] ? ` <span class="small muted">paid ${fmt(Math.round(pl.paid[gd] / q))} each</span>` : ''}</span><b>${q}</b></div>`).join('') : '<div class="small muted">Empty.</div>'}<div class="small muted" style="margin-top:4px">Cash ${fmt(pl.cash)} taels · gold ${pl.gold} kg</div></div>`; }
function logHtml(pl, n = 40) {
  const mine = (st.game.log || []).filter(e => e.who === pl.id).slice(-n).reverse();
  if (!mine.length) return '<div class="small muted">Nothing has happened yet.</div>';
  return '<div>' + mine.map(e => `<div class="logl"><span>${esc(monthName(e.m))} · ${esc(e.text)}</span><span style="white-space:nowrap;color:${e.ok ? 'var(--green)' : 'var(--red)'}">${e.chance != null ? Math.round(e.chance * 100) + '%' : ''}</span></div>`).join('') + '</div>';
}

function renderPhoneLobby(head, body, foot) {
  const mine = st.players[st.uid] || {};
  if (body.dataset.lobby === '1' && $('name')) { // bygg inte om fälten medan någon skriver
    const taken = new Set(Object.entries(st.players).filter(([id]) => id !== st.uid).map(([, p]) => p.animal));
    $('animals').innerHTML = animalsHtml(mine, taken); $('lobbyList').innerHTML = lobbyRows(); $('diag').innerHTML = diagHtml();
    $('ready').textContent = mine.ready ? 'Not ready yet' : 'I am ready';
    return;
  }
  body.dataset.lobby = '1';
  head.innerHTML = `<div class="small muted sc">Canton · 1760</div><h1>Sign on</h1><div class="small muted it">${st.phase !== 'lobby' ? 'A game is already under way. You will join the next one.' : 'Enter your name in the harbour master\'s book.'}</div>`;
  const taken = new Set(Object.entries(st.players).filter(([id]) => id !== st.uid).map(([, p]) => p.animal));
  body.innerHTML = `<label for="name">Your name<input id="name" maxlength="24" autocomplete="off"></label><label for="house">Your trading house<input id="house" maxlength="32" autocomplete="off"></label>
    <div><h2 style="font-size:15px;margin-bottom:6px">Your emblem</h2><div id="animals">${animalsHtml(mine, taken)}</div></div>
    <section><h2>The trading houses</h2><div id="lobbyList">${lobbyRows()}</div></section>
    <details class="small"><summary>Technical</summary><div id="diag">${diagHtml()}</div></details>`;
  $('name').value = ls.name ?? mine.name ?? ''; $('house').value = ls.house ?? mine.house ?? '';
  let t; for (const f of ['name', 'house']) $(f).addEventListener('input', () => { ls[f] = $(f).value; save(); clearTimeout(t); t = setTimeout(() => writeMine({ name: $('name').value.trim(), house: $('house').value.trim() }), 600); });
  foot.innerHTML = `<button class="main" id="ready">${mine.ready ? 'Not ready yet' : 'I am ready'}</button><button class="small" id="sw" style="border:0;text-decoration:underline;min-height:32px">Switch screen</button>`;
  $('ready').onclick = () => { const mine = st.players[st.uid] || {}; const name = $('name').value.trim(); if (!name) { toast('Write your name first.'); return; } writeMine({ name, house: $('house').value.trim(), ready: !mine.ready, kicked: false }); };
  $('sw').onclick = backToStart;
}
function animalsHtml(mine, taken) { return ANIMALS.map(([k, ch, n, c]) => `<button type="button" data-k="${k}" aria-pressed="${mine.animal === k}" ${taken.has(k) && mine.animal !== k ? 'disabled' : ''}><span class="seal" style="background:${c}">${ch}</span><span class="n">${n}</span></button>`).join(''); }
function lobbyRows() { const r = Object.entries(st.players).filter(([id, p]) => !p.kicked || id === st.uid).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0)); return r.map(([id, p]) => `<div class="plrow">${seal(p.animal)}<span class="grow">${esc(p.name || '…')}${p.house ? ` <span class="small muted">· ${esc(p.house)}</span>` : ''}${id === st.uid ? ' <span class="small muted">(you)</span>' : ''}</span><span class="small" style="color:${p.ready ? 'var(--green)' : 'var(--red)'}">${p.ready ? 'ready' : 'waiting'}</span></div>`).join('') || '<div class="small muted">No one has signed on yet.</div>'; }
function diagHtml() { return `<div>Shared data: ${st.db ? 'connected' : 'missing'} · Realtime: ${st.room ? 'connected' : 'missing'} · You are ${st.isOwner ? 'host' : 'guest/member'} · Can write: ${st.canWrite === false ? 'no' : st.canWrite ? 'yes' : 'unknown'}</div>`; }

// händelser på mobilen (delegering)
$('ph-body').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.k) { writeMine({ animal: b.dataset.k }); return; }
  if (b.dataset.seahunt) { writeMine({ hunt: { month: mkey(st.game), on: b.dataset.seahunt === '1' } }); render(); return; }
  if (!st.game || !st.draft) return;
  const d = st.draft, base = me(st.game);
  if (b.dataset.t) {
    const gd = b.dataset.t, cur = d.trade[gd] || 0, step = +b.dataset.d;
    const nextV = Math.max(-(base.hold[gd] || 0), cur + step);
    d.trade[gd] = nextV; const { pl } = preview();
    if (step > 0 && (pl.hold[gd] || 0) - (base.hold[gd] || 0) < nextV) { // fick inte plats eller pengarna räckte inte
      d.trade[gd] = Math.max(cur, (pl.hold[gd] || 0) - (base.hold[gd] || 0));
      if (d.trade[gd] === cur) toast(E.cargoFree(pl) <= 0 ? 'The hold is full.' : 'Not enough cash.');
    }
    if (!d.trade[gd]) delete d.trade[gd];
  } else if (b.dataset.max) {
    const gd = b.dataset.max; d.trade[gd] = (d.trade[gd] || 0) + 100000; const { pl } = preview(); d.trade[gd] = (pl.hold[gd] || 0) - (base.hold[gd] || 0); if (!d.trade[gd]) delete d.trade[gd];
  } else if ('dest' in b.dataset) d.dest = b.dataset.dest;
  else if (b.dataset.stance) d.stance = b.dataset.stance;
  else if (b.dataset.job) d.job = d.job && d.job.id === b.dataset.job && d.job.opt === b.dataset.opt ? null : { id: b.dataset.job, opt: b.dataset.opt || null };
  else if (b.dataset.hunt) d.hunt = b.dataset.hunt === '1';
  else if (b.dataset.gold) { if (b.dataset.gold === 'max') { d.gold = 100000; d.gold = preview().pl.gold - base.gold; } else d.gold = Math.max(0, d.gold + +b.dataset.gold); const got = preview().pl.gold - base.gold; if (d.gold > got) { d.gold = got; toast('Not enough cash.'); } }
  else if (b.dataset.talk) { d.talk = d.talk || {}; const t = d.talk[b.dataset.talk] = d.talk[b.dataset.talk] || {};
    if (b.dataset.leave) t.left = true; else if (b.dataset.topic) { t.topic = b.dataset.topic; t.beers = 1; } else if (b.dataset.more) t.beers = Math.min(MAX_DRINKS, (t.beers || 0) + 1); else if (b.dataset.done) t.done = true; }
  else if (b.dataset.buyinfo) { if (!d.tavern.includes(b.dataset.buyinfo)) d.tavern.push(b.dataset.buyinfo); }
  else if (b.dataset.ctab) st.curTab = b.dataset.ctab;
  else if (b.dataset.run) { const ap = d.cur.appr; if (ap.asked.length < APPR_MAX_ASK && !ap.asked.some(q => q.id === b.dataset.run)) { const before = { ...ap, asked: [...ap.asked] }; ap.runs = (ap.runs || 0) + 1; ap.asked.push({ id: b.dataset.run, n: Math.max(ap.drinks, 1) }); if (preview().pl.cash < 0) { d.cur.appr = before; toast('Not enough cash.'); } } }
  else if (b.dataset.appr) { const ap = d.cur.appr; if (b.dataset.appr === 'drink') ap.drinks = Math.min(MAX_DRINKS, ap.drinks + 1); else if (ap.drinks && ap.asked.length < APPR_MAX_ASK && !ap.asked.some(q => q.id === b.dataset.id)) ap.asked.push({ id: b.dataset.id, n: ap.drinks }); }
  else if (b.dataset.agent) { const add = +b.dataset.agent; if (!add) d.cur.agent = 0; else { const before = preview().pl.cash; d.cur.agent += add; if (preview().pl.cash === before) { d.cur.agent -= add; toast('Not enough cash.'); } } }
  else if ('recall' in b.dataset) { d.cur.recall = !d.cur.recall; if (d.cur.recall) d.cur.agent = 0; }
  else if (b.dataset.isell) { const id = b.dataset.isell, l = d.cur.sell; d.cur.sell = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; }
  else if (b.dataset.icons) { const id = b.dataset.icons, it = (base.items || []).find(i => i.id === id), steps = [.6, .8, 1, 1.3].map(f => Math.max(50, Math.round(it.claim * f / 50) * 50)), cur = d.cur.consign[id], i = steps.indexOf(cur);
    if (i === steps.length - 1) delete d.cur.consign[id]; else d.cur.consign[id] = steps[i + 1]; }
  else if (b.dataset.iwd) { const id = b.dataset.iwd, l = d.cur.withdraw; d.cur.withdraw = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; }
  else if (b.dataset.ibuy) { const id = b.dataset.ibuy, l = d.cur.buy; if (l.includes(id)) d.cur.buy = l.filter(x => x !== id); else { d.cur.buy = [...l, id]; const p = preview().pl; if (!(p.items || []).some(i => i.id === id)) { d.cur.buy = l; toast(E.cargoFree(p) < E.ITEM_SPACE ? 'No room in the hold.' : 'Not enough cash.'); } } }
  else if (b.dataset.isteal) { const k = { id: b.dataset.isteal, thief: b.dataset.thief }; if (d.cur.steal && d.cur.steal.id === k.id && d.cur.steal.thief === k.thief) d.cur.steal = null; else { d.cur.steal = null; const before = preview().pl.cash; d.cur.steal = k; if (preview().pl.cash === before) { d.cur.steal = null; toast('Not enough cash for that thief.'); } } }
  else if (b.dataset.ibid) { const id = b.dataset.ibid, lot = E.lotsFor(st.game, base.port).find(l => l.id === id), stp = +b.dataset.step; let v = (d.cur.bids[id] || 0) ? d.cur.bids[id] + stp : lot.reserve; if (v < lot.reserve) delete d.cur.bids[id]; else d.cur.bids[id] = v; }
  else if (b.dataset.bapp) { const l = d.cur.bank.appraise, id = b.dataset.bapp; d.cur.bank.appraise = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; }
  else if (b.dataset.bpawn) { const l = d.cur.bank.pawn, id = b.dataset.bpawn; d.cur.bank.pawn = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; }
  else if (b.dataset.bred) { const l = d.cur.bank.redeem, id = b.dataset.bred; d.cur.bank.redeem = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; if (!l.includes(id) && (preview().pl.items || []).find(i => i.id === id).pawn) { d.cur.bank.redeem = l; toast('Not enough cash.'); } }
  else if (b.dataset.ptalk) d.cur.prison.talk[b.dataset.ptalk] = true;
  else if ('pbribe' in b.dataset) d.cur.prison.bribe = !d.cur.prison.bribe;
  else if ('pescape' in b.dataset) d.cur.prison.escape = !d.cur.prison.escape;
  else if ('repair' in b.dataset) d.repair = !d.repair;
  else if (b.dataset.gun) { const before = d.guns; d.guns = Math.max(0, d.guns + +b.dataset.gun);
    if (d.guns > before) { const { pl } = preview(), want = base.guns + d.guns; // did it actually fit?
      if (pl.guns < want) { d.guns = Math.max(0, pl.guns - base.guns); const S = E.S[pl.ship]; toast(pl.guns >= S.maxGuns ? `A ${S.name.toLowerCase()} carries at most ${S.maxGuns} guns.` : E.cargoFree(pl) < E.CFG.gunSpace ? `No room: a gun takes the space of ${E.CFG.gunSpace} chests.` : 'Not enough cash.'); } } }
  else if (b.dataset.ship) { const id = b.dataset.ship; if (d.ship === id) d.ship = null; else { d.ship = id; const p = preview().pl; if (p.ship !== id) { d.ship = null; const cost = E.S[id].price - Math.round(E.S[base.ship].price * E.CFG.tradeIn), sales = Object.entries(d.trade || {}).filter(([, q]) => q < 0).reduce((a, [g, q]) => a - q * st.game.prices[base.port][g], 0);
      toast(`Not enough cash: the ${E.S[id].name.toLowerCase()} costs ${fmt(cost)} taels with trade-in, you have ${fmt(base.cash + sales)}${sales ? ' after your sales' : ''}.`); } } }
  else if ('tribute' in b.dataset) d.tribute = !d.tribute;
  render();
});

// ===== TV =====
const LON0 = 70, LON1 = 137, LAT0 = -11, LAT1 = LAT0 + (LON1 - LON0) * Math.cos(14 * Math.PI / 180) * 297 / 420;
const xy = p => [((p.lon - LON0) / (LON1 - LON0)) * 100, ((LAT1 - p.lat) / (LAT1 - LAT0)) * 100];
const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
// ---------- sea lanes: ships follow the coasts instead of sailing over land ----------
const WP = { // open-water waypoints [lon, lat]
  prd: [113.9, 21.7], scsN: [116.6, 21.2], twn: [119.7, 23.9], ecs: [123.2, 28.2], kys: [127.4, 31.4],
  scsC: [115.0, 16.0], luzW: [119.6, 15.0], mnl: [120.4, 14.3], vnm: [110.9, 12.0], mek: [107.6, 7.4],
  sing: [104.6, 1.4], malS: [101.6, 2.4], malN: [98.6, 5.4], aceh: [95.2, 6.6], bayS: [87.5, 8.5], bayC: [87.5, 15.0], hoog: [88.2, 20.9],
  dondra: [81.0, 5.3], colW: [79.4, 6.9], comorin: [77.4, 7.2], calW: [75.2, 11.0],
  bangka: [106.0, -1.0], batN: [106.8, -5.4], javaC: [111.5, -5.0], javaE: [116.3, -6.2], flores: [121.5, -6.8], bandaS: [126.6, -5.6],
  mind: [119.9, 12.8], cuyo: [121.2, 11.3], sulu: [121.5, 7.6], celebes: [122.6, 4.8], molucca: [126.2, 0.2], seram: [127.6, -3.3], trinco: [82.6, 8.0], gaspar: [107.2, -2.8],
  meiling: [114.3, 25.3], nanchang: [115.9, 28.6]
};
const LANES = [
  ['kanton', 'prd'], ['macao', 'prd'], ['prd', 'scsN'], ['prd', 'scsC'], ['scsN', 'twn'], ['scsN', 'scsC'], ['twn', 'amoy'], ['twn', 'ecs'], ['ecs', 'ningbo'], ['ecs', 'kys'], ['kys', 'nagasaki'],
  ['scsN', 'luzW'], ['scsC', 'luzW'], ['luzW', 'mnl'], ['mnl', 'manila'], ['scsC', 'vnm'], ['prd', 'vnm'], ['vnm', 'mek'], ['mek', 'sing'], ['sing', 'malS'], ['malS', 'malacka'], ['malS', 'malN'], ['malN', 'aceh'],
  ['aceh', 'bayS'], ['aceh', 'bayC'], ['bayC', 'hoog'], ['hoog', 'calcutta'], ['bayS', 'trinco'], ['bayC', 'trinco'], ['trinco', 'dondra'], ['dondra', 'colW'], ['colW', 'colombo'], ['colW', 'comorin'], ['dondra', 'comorin'], ['comorin', 'calW'], ['calW', 'calicut'],
  ['sing', 'bangka'], ['bangka', 'gaspar'], ['gaspar', 'batN'], ['batN', 'batavia'], ['batN', 'javaC'], ['javaC', 'javaE'], ['javaE', 'flores'], ['flores', 'bandaS'], ['bandaS', 'banda'],
  ['mnl', 'mind'], ['luzW', 'mind'], ['mind', 'cuyo'], ['cuyo', 'sulu'], ['sulu', 'celebes'], ['celebes', 'molucca'], ['molucca', 'seram'], ['seram', 'banda'],
  ['kanton', 'meiling'], ['meiling', 'nanchang'], ['nanchang', 'jingdezhen']
];
const LL = id => WP[id] || [E.P[id].lon, E.P[id].lat];
const ROUTES = {};
function seaRoute(a, b) { // shortest chain of lanes, smoothed, as map points with running length
  const key = a + '>' + b; if (ROUTES[key]) return ROUTES[key];
  const adj = {}; for (const [u, v] of LANES) { (adj[u] = adj[u] || []).push(v); (adj[v] = adj[v] || []).push(u); }
  const dist = { [a]: 0 }, prev = {}, todo = new Set([a]);
  const d2 = (u, v) => { const [x1, y1] = LL(u), [x2, y2] = LL(v); return Math.hypot((x2 - x1) * Math.cos(15 * Math.PI / 180), y2 - y1); };
  while (todo.size) { let u = null; for (const n of todo) if (u === null || dist[n] < dist[u]) u = n; todo.delete(u); if (u === b) break;
    for (const v of adj[u] || []) { if (v !== b && E.P[v] && v !== a) continue; const nd = dist[u] + d2(u, v); if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; todo.add(v); } } }
  let chain = [b]; while (chain[0] !== a && prev[chain[0]]) chain.unshift(prev[chain[0]]);
  if (chain[0] !== a) chain = [a, b];
  const pts = chain.map(id => xy({ lon: LL(id)[0], lat: LL(id)[1] }));
  const out = []; // Catmull-Rom through the points
  for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    for (let k = 0; k < 12; k++) { const t = k / 12, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(j => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3))); } }
  out.push(pts[pts.length - 1]);
  const len = [0]; for (let i = 1; i < out.length; i++) len.push(len[i - 1] + Math.hypot((out[i][0] - out[i - 1][0]) * 1.4147, out[i][1] - out[i - 1][1]));
  return ROUTES[key] = { pts: out, len, total: len[len.length - 1] };
}
function routePoint(a, b, t) {
  const r = seaRoute(a, b), want = Math.max(0, Math.min(1, t)) * r.total;
  let i = 1; while (i < r.len.length - 1 && r.len[i] < want) i++;
  const f = (want - r.len[i - 1]) / ((r.len[i] - r.len[i - 1]) || 1), p = r.pts[i - 1], q = r.pts[i];
  return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
}
const routeD = (a, b) => 'M' + seaRoute(a, b).pts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L');

// where a ship is: in port, or a fraction of the way along its route
const legOf = pl => pl.dest ? [pl.from || pl.port, pl.dest] : null;
const fracOf = (g, pl) => Math.min(.85, Math.max(.15, (g.month - (pl.left ?? g.month) + .5) / Math.max(1, pl.eta - (pl.left ?? g.month))));
function tokenPos(g, pl) {
  if (pl.dest) { const [a, b] = legOf(pl); return routePoint(a, b, fracOf(g, pl)); }
  let [x, y] = xy(E.P[pl.port]);
  const same = g.players.filter(q => !q.dest && q.port === pl.port); const k = same.indexOf(pl);
  if (k > 0) { x += k * 2.4; y -= k * 1.2; }
  return [x, y];
}
const tokColor = id => { const p = st.players[id] || {}; return AN[p.animal] ? AN[p.animal][3] : '#c9b07c'; };
const tokChar = id => { const p = st.players[id] || {}; return AN[p.animal] ? AN[p.animal][1] : '?'; };
const lantern = (on, big) => `<svg class="lantern ${on ? 'g' : 'y'} ${big ? 'big' : ''}" viewBox="0 0 40 62" aria-hidden="true"><line x1="20" y1="0" x2="20" y2="8" stroke="#3b2a14" stroke-width="2"/><rect x="11" y="7" width="18" height="6" rx="1.5" fill="#3b2a14"/><ellipse cx="20" cy="31" rx="17" ry="18.5" fill="currentColor"/><path d="M20 13Q9 31 20 49M20 13Q31 31 20 49M20 13Q1 31 20 49M20 13Q39 31 20 49" stroke="rgba(59,42,20,.4)" stroke-width="1.2" fill="none"/><rect x="11" y="48" width="18" height="6" rx="1.5" fill="#3b2a14"/><path d="M17 54h6l-1 8h-4z" fill="#9b2d20"/></svg>`;
const JUNK = sail => `<svg viewBox="0 0 44 40" aria-hidden="true"><path d="M3 27h38l-6 8H9z" fill="#2a1d0e"/><path d="M15 4v23M29 8v19" stroke="#2a1d0e" stroke-width="1.6"/><path d="M15 5c6 2 9 9 9 20H15z" fill="${sail}"/><path d="M29 9c5 2 8 8 8 16h-8z" fill="${sail}"/><path d="M15 11h8M15 17h9M15 22h9M29 14h6M29 19h7" stroke="rgba(243,231,198,.35)" stroke-width="1"/><path d="M15 4l-5 2 5 1z" fill="#9b2d20"/></svg>`;
const STORM = `<svg viewBox="0 0 60 50" aria-hidden="true"><path d="M14 30a10 10 0 0 1 2-19 13 13 0 0 1 25 2 9 9 0 0 1 4 17z" fill="#4b5560" stroke="#2a2f35" stroke-width="1.5"/><path d="M30 30l-6 10h6l-4 9 11-13h-6l4-6z" fill="#f0b632"/><path d="M16 36l-3 7M22 36l-3 7M40 36l-3 7" stroke="#6f8aa0" stroke-width="2" stroke-linecap="round"/></svg>`;

function renderTv() {
  const g = st.game, lobby = $('tvlobby'), win = $('winner'), side = $('side'), pm = $('portmode');
  const playing = st.phase !== 'lobby' && g;
  if (st.phase === 'qual' && g && g.qual) { $('tv').classList.remove('sailing'); return renderQualTv(); }
  $('mapbox').style.transform = '';
  if (playing && !st.anim) maybeAnimate(g);
  renderLiveTv(playing ? g : null);
  { let d = $('mapDate'); if (!d) { d = document.createElement('div'); d.id = 'mapDate'; $('mapbox').appendChild(d); }
    const m = playing ? (st.anim && st.anim.month != null ? st.anim.month : g.month) : null, t = m == null ? '' : monthName(m);
    d.hidden = !t; if (d.textContent !== t) d.textContent = t; }
  lobby.hidden = !!playing; win.hidden = st.phase !== 'end' || !!st.anim;
  if (!st.anim) {
    $('toks').innerHTML = playing ? g.players.map(pl => { const [x, y] = tokenPos(g, pl); return `<span class="seal tok ${pl.dest ? 'sea' : ''}" style="left:${x}%;top:${y}%;background:${tokColor(pl.id)}" title="${esc(pname(pl.id))}">${tokChar(pl.id)}</span>`; }).join('') : '';
    $('routes').innerHTML = playing ? routesSvg(g, null) : '';
  }
  const tsize = `<div class="tsize small"><span class="grow muted">Text size <span id="tzval">${Math.round((ls.tvz || 1.8) * 100)}%</span></span><button data-tz="-0.2" aria-label="Smaller text">A−</button><button data-tz="0.2" aria-label="Larger text">A+</button></div>`;
  const host = st.isOwner ? `<div class="host">${st.phase === 'lobby' ? (Object.values(st.players).some(p => p.ready && p.name) ? `<div class="small muted">Qualification rounds in Canton</div><div class="seg" style="grid-template-columns:repeat(3,1fr)">${[[3, '3 rounds'], [5, '5 rounds'], [0, 'Skip']].map(([k, n]) => `<button data-qr="${k}" class="${(ls.qrounds ?? 3) === k ? 'on' : ''}" style="min-height:34px;font-size:14px">${n}</button>`).join('')}</div><button class="dark" id="startGame">Start the game</button>` : `<button class="dark" disabled>Start the game</button><div class="small muted it">Becomes clickable when at least one player has pressed "I am ready" on their phone.</div>`) : `<button id="forceNext">Sail now, don't wait</button><div class="small muted it">Anyone who hasn't chosen a port stays where they are for a month.</div><button id="resetGame">New game (back to the lobby)</button>`}<button id="sw2" style="border-color:var(--muted);color:var(--muted)">Switch screen</button>${tsize}</div>` : `<button id="sw2">Switch screen</button>${tsize}`;
  const ready = id => { const p = st.players[id]; return !!(p && p.order && g && p.order.month === mkey(g) && p.ready); };
  if (!playing) {
    pm.hidden = true;
    const r = Object.entries(st.players).filter(([, p]) => p.name && !p.kicked).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
    lobby.innerHTML = `<div class="sc muted" style="font-size:22px">Canton · 1760</div><h1>Sign on!</h1><div class="it muted" style="font-size:22px">Open the link on your phone and choose "Player".</div><div id="tvlobbylist">${r.map(([id, p]) => `<div class="card">${seal(p.animal)}<div style="text-align:left"><div>${esc(p.name)}</div><div class="small muted">${esc(p.house || '')} · <span style="color:${p.ready ? 'var(--green)' : 'var(--red)'}">${p.ready ? 'ready' : 'waiting'}</span>${st.online.has(id) ? '' : ' · away'}${leaderId() === id ? ' · ⚑ leads' : ''}</div></div></div>`).join('')}</div>`;
    side.innerHTML = `<h1>Taipan</h1><div class="it muted">Goal: ${E.CFG.goalKg} kg of gold in the vault in Canton.</div><div class="note">${r.length} trading ${r.length === 1 ? 'house' : 'houses'} in the book, ${r.filter(([, p]) => p.ready).length} ready.</div>${host}<details class="small"><summary>Technical</summary>${diagHtml()}</details>`;
  } else {
    const inPort = g.players.filter(p => !p.dest);
    pm.hidden = !!st.anim || st.phase === 'end' || !inPort.length;
    if (!pm.hidden) {
      const atSea = g.players.filter(p => p.dest);
      const greens = inPort.filter(p => ready(p.id)).length;
      pm.innerHTML = `<div class="sc muted" style="font-size:22px">${esc(cap(monthName(g.month)))} · in port</div><h1>${greens === inPort.length ? 'The fleet is ready' : 'The merchants are trading'}</h1>
        <div class="pmgrid">${inPort.map(pl => { const p = st.players[pl.id] || {}; const on = ready(pl.id); return `<div class="pmcard ${on ? 'on' : ''}">${lantern(on, true)}${seal(p.animal)}<div class="nm">${esc(p.name || pl.name)}</div><div class="small muted">in ${esc(E.P[pl.port].name)}</div>${placeHtml(g, pl, p, on)}<div class="st">${on ? (p.order && p.order.job ? 'Staying to work' : 'Ready to sail') : esc(p.stepMonth === mkey(g) && p.step ? p.step : 'Arriving in port')}${st.online.has(pl.id) ? '' : ' · away'}${leaderId() === pl.id ? ' · ⚑' : ''}</div></div>`; }).join('')}</div>
        <div class="it" style="font-size:22px">${greens === inPort.length ? (goSignal(g) ? 'Hoisting the sails…' : 'All lanterns are green. Press "To new adventures!" on any phone.') : `The fleet sails when every lantern is green (${greens} of ${inPort.length}).${leaderId() ? ` Stuck? ${esc(pname(leaderId()))} can push on from the ⚑ Lead menu.` : ''}`}</div>${greens === inPort.length && !goSignal(g) ? '<button class="main" id="tvGo" style="width:auto;padding:0 36px;text-shadow:none">To new adventures!</button>' : ''}
        ${atSea.length ? `<div class="small muted" style="font-size:17px">At sea: ${atSea.map(pl => `${esc(pname(pl.id))}, bound for ${esc(E.P[pl.dest].name)}`).join(' · ')}</div>` : ''}`;
    }
    const news = (g.log || []).filter(e => (e.m === g.month && !st.anim) || e.m === g.month - 1).slice(-6).reverse();
    side.innerHTML = `<div><div class="sc muted">Round ${g.month + 1}</div><h1>${esc(cap(monthName(g.month)))}</h1></div>
      <section><h2>The trading houses</h2>${g.players.map(pl => { const p = st.players[pl.id] || {}; const where = pl.dest ? `at sea, bound for ${E.P[pl.dest].name}` : `in ${E.P[pl.port].name}`; return `<div class="tvp">${seal(p.animal)}<div class="grow"><div>${esc(p.name)} <span class="small muted">· ${esc(E.S[pl.ship].name.toLowerCase())}</span></div><div class="small muted">${esc(where)}</div>${pl.dest ? '' : ready(pl.id) ? `<div class="lamp g">${lantern(true)}ready to sail</div>` : `<div class="lamp y">${lantern(false)}${esc(p.stepMonth === mkey(g) && p.step ? p.step.toLowerCase() : 'in port')}</div>`}</div></div>`; }).join('')}</section>
      <section><h2>News from the seas</h2><div class="news">${news.length ? news.map(e => `<div>${e.who ? esc(pname(e.who)) + ': ' : ''}${esc(e.text)}${e.chance != null ? ` <span class="muted">(${Math.round(e.chance * 100)}%)</span>` : ''}</div>`).join('') : '<div class="muted" style="border:0">All quiet on the seas.</div>'}</div></section>${host}`;
    if (st.phase === 'end' && !st.anim) {
      const ranked = [...g.players].sort((a, b) => b.gold - a.gold || E.netWorth(g, b) - E.netWorth(g, a));
      win.innerHTML = `${seal((st.players[g.winner] || {}).animal)}<h1>${esc(pname(g.winner))} is Tai-pan!</h1><div class="it" style="font-size:24px;color:#e8c987">${esc(cap(monthName(g.month)))}, after ${g.month} months.</div><div style="display:flex;flex-direction:column;gap:8px;font-size:24px">${ranked.map((pl, i) => `<div>${i + 1}. ${esc(pname(pl.id))} · ${pl.gold} kg gold · ${fmt(pl.cash)} taels${E.itemsWorth(pl) ? ` · valuables ${fmt(E.itemsWorth(pl))}` : ''} · ${esc(E.S[pl.ship].name.toLowerCase())}</div>`).join('')}</div>`;
      win.querySelector('.seal').style.cssText += ';width:110px;height:110px;font-size:70px';
    }
  }
  if ($('startGame')) $('startGame').onclick = startGame;
  for (const b of document.querySelectorAll('[data-qr]')) b.onclick = () => { ls.qrounds = +b.dataset.qr; save(); render(); };
  if ($('tvGo')) $('tvGo').onclick = () => { st.goLocal = mkey(g); if (st.players[st.uid]) writeMine({ go: mkey(g) }); render(); hostStep(false); };
  if ($('forceNext')) $('forceNext').onclick = () => hostStep(true);
  if ($('resetGame')) $('resetGame').onclick = async () => { stopAnim(); for (const id of Object.keys(st.players)) await writeDoc('players/' + id, { ...st.players[id], ready: !!st.players[id].name, order: null, step: null, stepMonth: null }); writeGame('lobby', null); };
  $('sw2').onclick = backToStart;
  for (const b of document.querySelectorAll('[data-tz]')) b.onclick = () => { ls.tvz = Math.round(Math.min(3, Math.max(.8, (ls.tvz || 1.8) + +b.dataset.tz)) * 10) / 10; save(); applyTvz(); };
}
function applyTvz() { $('tv').style.setProperty('--tvz', ls.tvz || 1.8); const l = $('tzval'); if (l) l.textContent = Math.round((ls.tvz || 1.8) * 100) + '%'; }

// dashed routes for everyone at sea (or about to arrive)
function routesSvg(g, from) {
  const lines = [];
  for (const pl of g.players) {
    const prev = from && from.players.find(q => q.id === pl.id);
    const a = pl.dest ? (pl.from || pl.port) : prev ? (prev.dest ? (prev.from || prev.port) : prev.port) : pl.port, b = pl.dest || pl.port;
    if (a === b) continue;
    const [x2, y2] = xy(E.P[b]);
    lines.push(`<path d="${routeD(a, b)}" fill="none" stroke="${tokColor(pl.id)}" class="${from ? 'draw' : ''}"/><circle cx="${x2}" cy="${y2}" r=".7" fill="none" stroke="${tokColor(pl.id)}" stroke-width=".35"/>`);
  }
  return lines.join('');
}

// ---------- the month at sea, animated ----------
function maybeAnimate(g) {
  const last = st.shown; st.shown = g;
  if (!last || last.seed !== g.seed || g.month !== last.month + 1 || st.view !== 'tv') return;
  startAnim(last, g);
}
function stopAnim() { if ($('auctionRes')) $('auctionRes').remove(); if ($('bpanels')) $('bpanels').remove(); $('tv').classList.remove('sailing'); if (st.anim) { cancelAnimationFrame(st.anim.raf); st.anim = null; } $('fx').innerHTML = ''; }
const BATTLE_KINDS = ['pirates', 'liyuen', 'prize', 'order', 'flee', 'letgo', 'volley', 'hit', 'standoff', 'lost', 'booty'];
// The month on the TV: ships sail halfway, battles are fought live (the player decides each round),
// then storms are replayed and the ships finish their voyages.
// the hammer fell in the auction houses: who bought what. Only buyers who were there in person show their seal.
function auctionPanel(g, m) {
  if ($('auctionRes')) $('auctionRes').remove();
  const a = g.auctions; if (!a || a.m !== m) return;
  const list = a.list.filter(x => x.who || x.agent || x.seller || x.contested); if (!list.length) return;
  const el = document.createElement('div'); el.id = 'auctionRes';
  el.innerHTML = `<h3>The auction houses</h3>${list.slice(0, 6).map((x, i) => `<div class="ar" style="animation-delay:${.6 + i * .5}s">${x.who ? seal((st.players[x.who] || {}).animal) : '<span class="seal" style="background:#8a7a5c">?</span>'}<span class="grow"><b>${esc(x.name)}</b><br><span class="small">${esc(E.P[x.port].name)} · ${fmt(x.price)} taels · ${x.who ? esc(pname(x.who)) : x.agent ? 'an agent' : 'a collector'}</span></span></div>`).join('')}`;
  $('mapwrap').appendChild(el);
}
function startAnim(from, to) {
  const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const sp = REDUCED ? .35 : 1, tA = 2200 * sp, tC = 2200 * sp, hold = 1600 * sp;
  const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const pos = {};
  for (const pl of to.players) { const q = from.players.find(x => x.id === pl.id) || pl, leg = legOf(pl) || legOf(q) || (q.port !== pl.port ? [q.port, pl.port] : null);
    if (leg) { const f0 = q.dest ? fracOf(from, q) : 0, f1 = pl.dest ? fracOf(to, pl) : 1; pos[pl.id] = { leg, f0, fmid: (f0 + f1) / 2, f1: null }; }
    else { const p0 = tokenPos(from, q); pos[pl.id] = { p0, mid: lerp(p0, tokenPos(to, pl), .5), end: null }; } }
  $('portmode').hidden = true; $('winner').hidden = true; $('tv').classList.add('sailing');
  $('routes').innerHTML = routesSvg(to, from);
  $('toks').innerHTML = to.players.map(pl => `<span class="seal tok anim ${pl.dest || (from.players.find(x => x.id === pl.id) || {}).dest ? 'sea' : ''}" id="tok-${pl.id}" style="background:${tokColor(pl.id)}">${tokChar(pl.id)}</span>`).join('');
  const bannerHtml = `<div id="banner"><div class="sc">${esc(cap(monthName(from.month)))} → ${esc(cap(monthName(to.month)))}</div><div class="bt">${to.players.some(pl => { const q = from.players.find(x => x.id === pl.id); return q && (q.dest || pl.dest || q.port !== pl.port); }) ? 'The fleet sails' : 'A month passes in port'}</div></div>`;
  $('fx').innerHTML = bannerHtml;
  auctionPanel(to, from.month);
  const a = st.anim = { start: performance.now(), raf: 0, cur: -1, phase: 'out', live: false, groups: null, t1: 0, month: from && from.month != null ? from.month : null };
  const place = (id, f) => { const P = pos[id], el = $('tok-' + id); if (!el) return [0, 0];
    const [x, y] = P.leg ? routePoint(P.leg[0], P.leg[1], f <= .5 ? P.f0 + (P.fmid - P.f0) * f * 2 : P.fmid + ((P.f1 ?? P.fmid) - P.fmid) * (f - .5) * 2) : f <= .5 ? lerp(P.p0, P.mid, f * 2) : lerp(P.mid, P.end || P.mid, (f - .5) * 2);
    el.style.left = x + '%'; el.style.top = y + '%'; return [x, y]; };
  const frame = now => {
    if (st.anim !== a) return;
    const el = now - a.start, g = st.game, at = {};
    if (a.phase === 'out') { for (const pl of to.players) at[pl.id] = place(pl.id, .5 * ease(Math.min(1, el / tA))); if (el >= tA) a.phase = 'sea'; }
    else for (const pl of to.players) at[pl.id] = place(pl.id, a.phase === 'home' ? .5 + .5 * ease(Math.min(1, (el - a.t1) / tC)) : .5);
    if (a.phase === 'sea') {
      const bl = g && g.month === to.month && g.battles && g.battles.length ? g.battles : null;
      if (bl) { a.live = true; liveBattles(bl, at, g); }
      else if (g && g.month === to.month && !g.battles) { // the month is finished: replay what was not shown live, then sail home
        const fin = g; for (const pl of fin.players) { const P = pos[pl.id]; if (P.leg) P.f1 = pl.dest ? fracOf(fin, pl) : 1; else P.end = tokenPos(fin, pl); }
        $('routes').innerHTML = routesSvg(fin, from);
        a.groups = [];
        for (const pl of fin.players) {
          const ev = (fin.log || []).filter(e => e.m === fin.month && e.who === pl.id && EV.includes(e.kind) && (!a.live || e.kind === 'storm' || e.kind === 'job'));
          let cur = null; for (const e of ev) { if (!cur || ['pirates', 'liyuen', 'prize', 'storm', 'job'].includes(e.kind)) a.groups.push(cur = { id: pl.id, ev: [] }); cur.ev.push(e); }
        }
        let t = el; for (const gr of a.groups) { gr.dur = (1400 + Math.min(8, gr.ev.length) * 900) * sp; gr.t0 = t; t += gr.dur; }
        a.t1 = t; a.phase = 'replay'; a.liveId = null; if ($('bpanels')) $('bpanels').remove(); $('fx').innerHTML = a.live ? '' : bannerHtml;
      }
    }
    if (a.phase === 'replay') {
      const gi = a.groups.findIndex(gr => el >= gr.t0 && el < gr.t0 + gr.dur);
      if (gi !== a.cur) { a.cur = gi; showEvent(gi >= 0 ? a.groups[gi] : null, at); }
      if (gi >= 0) tickEvent(a.groups[gi], el - a.groups[gi].t0);
      if (el >= a.t1) { a.phase = 'home'; showEvent(null, at); }
    }
    if (a.phase === 'home' && el >= a.t1 + tC + hold) { st.anim = null; $('tv').classList.remove('sailing'); st.shown = st.game; $('fx').innerHTML = ''; render(); setTimeout(() => hostStep(false), 1200); return; }
    a.raf = requestAnimationFrame(frame);
  };
  a.raf = requestAnimationFrame(frame);
}
// all of this month's battles at once: a ring on the map for each ship, and a panel per battle
function liveBattles(list, at, g) {
  const a = st.anim, fx = $('fx'), key = list.map(b => b.id).join();
  if (a.liveKey !== key) { a.liveKey = key; fx.innerHTML = list.map(b => { const [x, y] = at[b.pid] || [50, 50]; return `<div class="ring" style="left:${x}%;top:${y}%"></div>`; }).join(''); }
  let el = $('bpanels'); if (!el) { el = document.createElement('div'); el.id = 'bpanels'; $('mapwrap').appendChild(el); }
  a.vol = a.vol || {};
  const now = Date.now(), parts = list.map(b => {
    const lines = (g.log || []).filter(e => e.m === g.month && e.who === b.pid && BATTLE_KINDS.includes(e.kind));
    const vols = lines.filter(e => e.kind === 'volley' || (e.kind === 'hit' && e.data && e.data.dmg > 0)).length;
    if ((a.vol[b.id] ?? vols) < vols && at[b.pid]) puff({ xy: at[b.pid] }, 'volley'); a.vol[b.id] = vols;
    const pl = g.players.find(p => p.id === b.pid) || {}, d = st.players[b.pid] || {}, answered = d.battle && d.battle.id === b.id && d.battle.round === b.round;
    const left = Math.max(0, Math.ceil((BATTLE_WAIT - (now - (b.askedAt || now))) / 1000)), sail = b.kind === 'liyuen' ? '#9b2d20' : b.kind === 'prize' ? '#d8c08a' : '#1f1a14';
    const foes = E.foesOf(clone(b));
    return `<div class="bpanel"><div class="row" style="gap:8px">${seal((st.players[b.pid] || {}).animal)}<div class="grow"><div class="nm">${esc(pname(b.pid))}</div><div class="small muted">${b.kind === 'liyuen' ? "meets Li Yuen's fleet" : b.kind === 'prize' ? 'goes after a prize' : 'is attacked by pirates'} · round ${b.round + 1}</div></div></div>
      <div class="bfoes">${foes.map(f => `<span class="${f.hp <= 0 ? 'down' : ''} ${f.max > 1 ? 'big' : ''}">${JUNK(sail)}</span>`).join('')}</div>
      <div class="small">Hull ${pl.hull ?? '?'}%</div><div class="bar"><i style="width:${pl.hull || 0}%;background:${pl.hull < 50 ? 'var(--red)' : 'var(--ink)'}"></i></div>
      <div class="blines">${lines.slice(-3).map(e => `<div class="${e.kind === 'booty' || (e.kind === 'volley' && e.data && e.data.sunk) || (e.kind === 'flee' && e.ok) ? 'good' : e.kind === 'lost' || (e.kind === 'hit' && e.data && e.data.dmg) || (e.kind === 'flee' && !e.ok) ? 'bad' : ''}">${esc(e.text)}</div>`).join('')}</div>
      <div class="small it muted">${answered ? 'Orders received…' : `Waiting for orders · ${left} s`}</div></div>`; });
  const html = parts.join(''); if (el._h !== html) { el.innerHTML = html; el._h = html; }
}
// one battle, live, on the TV
function liveBattle(b, xy, g) {
  const fx = $('fx'), lines = (g.log || []).filter(e => e.m === g.month && e.who === b.pid && BATTLE_KINDS.includes(e.kind));
  const k = b.id; if (st.anim.liveId !== k) { // new battle: draw the enemy fleet around the ship
    st.anim.liveId = k; st.anim.liveLines = 0;
    const [x, y] = xy, n = Math.min(8, b.ships0), sail = b.kind === 'liyuen' ? '#9b2d20' : b.kind === 'prize' ? '#d8c08a' : '#1f1a14';
    let html = '';
    for (let i = 0; i < n; i++) { const ang = Math.PI * (.12 + .76 * (n === 1 ? .5 : i / (n - 1))), r = 7; html += `<div class="foe" id="foe${i}" style="left:${x + Math.cos(ang) * r * (x > 70 ? -1 : 1)}%;top:${y - Math.sin(ang) * r * .9}%;animation-delay:${-i * .37}s">${JUNK(sail)}</div>`; }
    html += `<div class="ring" style="left:${x}%;top:${y}%"></div><div id="caption" class="${x < 55 ? 'r' : 'l'}"><div class="row">${seal((st.players[b.pid] || {}).animal)}<div><div class="nm">${esc(pname(b.pid))}</div><div class="small muted">${b.kind === 'liyuen' ? "meets Li Yuen's fleet" : b.kind === 'prize' ? 'goes after a prize' : 'meets pirates'}</div></div></div><div id="caplines"></div><div id="capwait" class="small it"></div></div>`;
    fx.innerHTML = html;
  }
  const gr = { xy, n: Math.min(8, b.ships0) };
  while (st.anim.liveLines < lines.length) {
    const e = lines[st.anim.liveLines++], box = $('caplines'); if (!box) break;
    const good = e.kind === 'booty' || (e.kind === 'job' && e.ok) || (e.kind === 'flee' && e.ok) || (e.kind === 'volley' && e.data && e.data.sunk > 0);
    const bad = e.kind === 'lost' || (e.kind === 'hit' && e.data && e.data.dmg > 0) || (e.kind === 'flee' && !e.ok);
    const d = document.createElement('div'); d.className = 'cl ' + (good ? 'good' : bad ? 'bad' : ''); d.innerHTML = `${esc(e.text)}${e.chance != null && !['pirates', 'liyuen', 'prize'].includes(e.kind) ? ` <span class="muted">(${Math.round(e.chance * 100)}%)</span>` : ''}`; box.appendChild(d);
    while (box.children.length > 6) box.firstChild.remove();
    if (e.kind === 'volley' || (e.kind === 'hit' && e.data && e.data.dmg > 0)) puff(gr, e.kind);
  }
  const sunk = Math.min(gr.n, b.ships0 - b.ships); for (let i = 0; i < sunk; i++) { const f = $('foe' + (gr.n - 1 - i)); if (f && !f.classList.contains('sunk')) f.classList.add('sunk'); }
  const w = $('capwait'); if (w) { const d = st.players[b.pid] || {}, answered = d.battle && d.battle.id === b.id && d.battle.round === b.round; const left = Math.max(0, Math.ceil((BATTLE_WAIT - (Date.now() - (b.askedAt || Date.now()))) / 1000)); w.textContent = answered ? 'Orders received…' : `Waiting for ${pname(b.pid)}'s orders… ${left} s (then the captain decides)`; }
}
function showEvent(gr, at) {
  const fx = $('fx'); const banner = $('banner'); fx.innerHTML = ''; if (banner && !gr) fx.appendChild(banner);
  if (!gr) return;
  const [x, y] = at[gr.id], first = gr.ev[0];
  const kind = ['liyuen', 'storm', 'job', 'prize'].includes(first.kind) ? first.kind : 'pirates';
  const n = kind === 'storm' || kind === 'job' ? 0 : Math.min(6, (first.data && first.data.ships) || 3);
  let html = '';
  if (kind === 'storm') html += `<div class="foe storm" style="left:${x}%;top:${y - 6}%">${STORM}</div>`;
  for (let i = 0; i < n; i++) { const ang = Math.PI * (.15 + .7 * (n === 1 ? .5 : i / (n - 1))), r = 6.5; html += `<div class="foe" id="foe${i}" style="left:${x + Math.cos(ang) * r * (x > 70 ? -1 : 1)}%;top:${y - Math.sin(ang) * r * .9}%;animation-delay:${-i * .37}s">${JUNK(kind === 'liyuen' ? '#9b2d20' : kind === 'prize' ? '#d8c08a' : '#1f1a14')}</div>`; }
  html += `<div class="ring" style="left:${x}%;top:${y}%"></div>`;
  const right = x < 55;
  html += `<div id="caption" class="${right ? 'r' : 'l'}"><div class="row">${seal((st.players[gr.id] || {}).animal)}<div><div class="nm">${esc(pname(gr.id))}</div><div class="small muted">${kind === 'storm' ? 'caught in a storm' : kind === 'job' ? 'works in port' : kind === 'prize' ? 'goes after a prize' : kind === 'liyuen' ? "meets Li Yuen's fleet" : 'meets pirates'}</div></div></div><div id="caplines"></div></div>`;
  fx.innerHTML = html; gr.shownLines = 0; gr.sunk = 0; gr.n = n; gr.xy = [x, y];
}
function tickEvent(gr, el) {
  const k = Math.min(gr.ev.length, Math.floor((el - 600 * (REDUCED ? .35 : 1)) / (900 * (REDUCED ? .35 : 1))) + 1);
  while (gr.shownLines < k) {
    const e = gr.ev[gr.shownLines++], box = $('caplines'); if (!box) return;
    const good = e.kind === 'booty' || (e.kind === 'job' && e.ok) || (e.kind === 'flee' && e.ok) || (e.kind === 'volley' && e.data && e.data.sunk > 0);
    const bad = e.kind === 'lost' || e.kind === 'storm' || (e.kind === 'job' && !e.ok) || (e.kind === 'hit' && e.data && e.data.dmg > 0) || (e.kind === 'flee' && !e.ok);
    const d = document.createElement('div'); d.className = 'cl ' + (good ? 'good' : bad ? 'bad' : '');
    d.innerHTML = `${esc(e.text)}${e.chance != null ? ` <span class="muted">(${Math.round(e.chance * 100)}%)</span>` : ''}`; box.appendChild(d);
    if (e.kind === 'volley' || (e.kind === 'hit' && e.data && e.data.dmg > 0)) puff(gr, e.kind);
    if (e.kind === 'volley' && e.data && e.data.sunk) for (let i = 0; i < e.data.sunk && gr.sunk < gr.n; i++) { const f = $('foe' + (gr.n - 1 - gr.sunk++)); if (f) f.classList.add('sunk'); }
    if ((e.kind === 'flee' && e.ok) || e.kind === 'lost') document.querySelectorAll('#fx .foe:not(.storm)').forEach(f => f.classList.add('gone'));
  }
}
function puff(gr, kind) {
  const fx = $('fx'), spots = [];
  if (kind === 'volley') { spots.push([gr.xy[0], gr.xy[1], 'flash']); document.querySelectorAll('#fx .foe:not(.sunk):not(.gone):not(.storm)').forEach((f, i) => { if (i < 4) spots.push([parseFloat(f.style.left), parseFloat(f.style.top), 'puff']); }); }
  else spots.push([gr.xy[0] + 1, gr.xy[1] - 1, 'puff'], [gr.xy[0] - 1.2, gr.xy[1] + .6, 'puff']);
  spots.forEach(([x, y, c], i) => { const p = document.createElement('div'); p.className = c; p.style.left = x + '%'; p.style.top = y + '%'; p.style.animationDelay = i * 90 + 'ms'; fx.appendChild(p); setTimeout(() => p.remove(), 1200); });
}

// ===== qualification rounds in Canton =====
const qkey = g => `${g.seed}:q${g.qual.round}`;
const REVEAL_EACH = 2600;
const revealMs = g => g.qual && g.qual.last ? 1200 + g.qual.last.results.length * REVEAL_EACH : 0;
const RISKQ = [['safe', 'var(--green)'], ['some risk', 'var(--gold)'], ['high risk', 'var(--red)']];
function renderQualPhone(head, body, foot) {
  const g = st.game, q = g.qual, pl = me(g), mine = st.players[st.uid] || {};
  const lastMine = q.last && q.last.results.find(r => r.pid === st.uid);
  head.innerHTML = `<div class="row"><div class="grow"><div class="small muted sc">Canton · ${q.round >= q.rounds ? 'qualified' : `round ${q.round + 1} of ${q.rounds}`}</div><h1>${q.round >= q.rounds ? 'Your junk awaits' : esc(E.qualPlace(g).name)}</h1></div><div style="text-align:right"><div class="small muted sc">Saved</div><div style="font-family:'Pirata One',serif;font-size:30px">${fmt(pl.cash)}</div><div class="small muted">taels</div></div></div>`;
  const lastHtml = lastMine ? `<div class="card" style="border-color:${lastMine.ok ? 'var(--green)' : 'var(--red)'}"><div class="small muted sc">Last round</div><div>${esc(lastMine.text)}</div><div class="small muted">${Math.round(lastMine.p * 100)}% chance${lastMine.auto ? ' · you did not choose, so you took the first job' : ''}</div></div>` : '';
  if (q.done || q.round >= q.rounds) {
    body.innerHTML = lastHtml + `<div class="note">Every merchant gets a junk and ${E.QBASE} taels. Your savings come on top. Watch the TV…</div>`;
    foot.innerHTML = ''; return;
  }
  const place = E.qualPlace(g), key = qkey(g), picked = mine.qpick && mine.qpick.key === key ? mine.qpick : null;
  if (!st.qdraft || st.qdraft.key !== key) st.qdraft = { key, job: picked ? picked.job : null, opt: picked ? picked.opt : null };
  const d = st.qdraft;
  body.innerHTML = lastHtml + `<div class="it muted">${esc(place.sub)}</div><h2>Choose a job tonight</h2>` + place.jobs.map(j => `<div class="card job ${d.job === j.id ? 'on' : ''}"><div class="row small"><b class="sc" style="color:${RISKQ[j.tier][1]}">${RISKQ[j.tier][0]}</b><span class="grow"></span><span>${j.pay[0]}–${j.pay[1]} taels</span></div><div>${esc(j.name)}</div>
      ${j.opts ? `<div class="choices">${j.opts.map(o => `<button data-qjob="${j.id}" data-qopt="${o.id}" class="${d.job === j.id && d.opt === o.id ? 'on' : ''}" ${picked ? 'disabled' : ''}>${esc(o.label)}${o.cost ? ` (−${o.cost} taels)` : ''} · ${Math.round(o.p * 100)}%</button>`).join('')}</div>` : `<button data-qjob="${j.id}" class="${d.job === j.id ? 'on' : ''}" ${picked ? 'disabled' : ''}>${d.job === j.id ? 'Chosen' : 'Choose'} · ${Math.round(j.p * 100)}% chance</button>`}
      <div class="small muted it">If it goes wrong: ${esc(j.fail)}</div></div>`).join('') + `<div class="small muted it">After ${q.rounds} rounds everyone gets a junk and ${E.QBASE} taels. What you save comes on top: your first cargo and guns.</div>`;
  const waiting = g.players.filter(p => { const x = st.players[p.id]; return !(x && x.qpick && x.qpick.key === key); }).map(p => pname(p.id));
  foot.innerHTML = picked
    ? `<button class="main" id="qunpick" style="background:var(--ink)">Change my mind</button><div class="small muted it" style="text-align:center">${waiting.length ? 'Waiting for ' + esc(waiting.join(', ')) : 'Everyone has chosen. Watch the TV!'}</div>`
    : `<button class="main" id="qpick" ${d.job ? '' : 'disabled'}>${d.job ? 'Take the job' : 'Choose a job above'}</button><div class="small muted it" style="text-align:center">The outcome is shown on the TV when everyone has chosen.</div>`;
  for (const b of body.querySelectorAll('[data-qjob]')) b.onclick = () => { const j = place.jobs.find(x => x.id === b.dataset.qjob); d.job = j.id; d.opt = b.dataset.qopt || null; if (j.opts && !d.opt) d.opt = j.opts[0].id; render(); };
  if ($('qpick')) $('qpick').onclick = () => { writeMine({ qpick: { key, job: d.job, opt: d.opt } }); render(); hostStep(false); };
  if ($('qunpick')) $('qunpick').onclick = () => writeMine({ qpick: null });
}
function renderQualTv() {
  const g = st.game, q = g.qual, pm = $('portmode'), side = $('side');
  $('tvlobby').hidden = true; $('winner').hidden = true; $('toks').innerHTML = ''; $('routes').innerHTML = ''; $('fx').innerHTML = '';
  const [cx, cy] = xy(E.P.kanton); const mb = $('mapbox'); mb.style.transformOrigin = `${cx}% ${cy}%`; mb.style.transform = 'scale(3.2)';
  pm.hidden = false;
  const since = Date.now() - (q.at || 0), revealing = q.last && since < revealMs(g);
  if (revealing || q.done) {
    const shown = q.done && !revealing ? q.last.results.length : Math.max(0, Math.floor((since - 600) / REVEAL_EACH) + 1);
    const lastPlace = E.QUAL.find(x => x.id === q.last.place);
    pm.innerHTML = `<div class="sc muted" style="font-size:16px">Round ${q.last.round + 1} of ${q.rounds} · ${esc(lastPlace.name)}</div><h1>${q.done && !revealing ? 'The junks are ready' : 'How did it go?'}</h1>
      <div class="pmgrid">${q.last.results.slice(0, shown).map(r => `<div class="pmcard qres ${r.ok ? 'on' : 'bad'}">${seal((st.players[r.pid] || {}).animal)}<div class="nm">${esc(pname(r.pid))}</div><div class="small">${esc(r.job)}${r.opt ? ` · ${esc(r.opt.toLowerCase())}` : ''}</div><div class="small muted">${Math.round(r.p * 100)}% chance</div><div class="st">${r.ok ? `+${fmt(r.delta)} taels` : r.delta ? `${fmt(r.delta)} taels` : 'Nothing'}</div></div>`).join('')}</div>
      ${q.done && !revealing ? `<div class="it" style="font-size:17px">Every merchant gets a junk and ${E.QBASE} taels, plus what they saved. To sea!</div>` : ''}`;
  } else {
    const place = E.qualPlace(g), key = qkey(g);
    const chosen = id => { const x = st.players[id]; return !!(x && x.qpick && x.qpick.key === key); };
    const n = g.players.filter(p => chosen(p.id)).length;
    pm.innerHTML = `<div class="sc muted" style="font-size:16px">Canton · qualification round ${q.round + 1} of ${q.rounds}</div><h1>${esc(place.name)}</h1><div class="it" style="font-size:17px;max-width:640px">${esc(place.sub)}</div>
      <div class="pmgrid">${g.players.map(pl => { const on = chosen(pl.id), p = st.players[pl.id] || {}; return `<div class="pmcard ${on ? 'on' : ''}">${lantern(on, true)}${seal(p.animal)}<div class="nm">${esc(p.name || pl.name)}</div><div class="st">${on ? 'Has chosen' : 'Choosing a job'}</div></div>`; }).join('')}</div>
      <div class="it" style="font-size:17px">${q.round === 0 ? 'Everyone starts at the bottom, in Canton. Do you have what it takes to even get out to sea?' : `The night's work begins when all have chosen (${n} of ${g.players.length}).`}</div>`;
  }
  side.innerHTML = `<div><div class="sc muted">Canton · 1760</div><h1>Qualification</h1></div><section><h2>The hopefuls</h2>${g.players.map(pl => `<div class="tvp">${seal((st.players[pl.id] || {}).animal)}<div class="grow"><div>${esc(pname(pl.id))}</div><div class="small muted">${esc((st.players[pl.id] || {}).house || '')}</div></div></div>`).join('')}</section>
    ${st.isOwner ? `<div class="host"><button id="forceQual">Go on without waiting</button><button id="resetGame">New game (back to the lobby)</button><button id="sw2" style="border-color:var(--muted);color:var(--muted)">Switch screen</button></div>` : '<button id="sw2">Switch screen</button>'}`;
  if ($('forceQual')) $('forceQual').onclick = () => hostStep(true);
  if ($('resetGame')) $('resetGame').onclick = async () => { stopAnim(); for (const id of Object.keys(st.players)) await writeDoc('players/' + id, { ...st.players[id], ready: !!st.players[id].name, order: null, qpick: null, step: null, stepMonth: null }); writeGame('lobby', null); };
  $('sw2').onclick = backToStart;
  clearTimeout(st.qtick); if (revealing) st.qtick = setTimeout(render, 500);
}
function hostQual(force) {
  const g = st.game, q = g.qual; if (!q) return;
  clearTimeout(st.qhost);
  const wait = revealMs(g) - (Date.now() - (q.at || 0));
  if (wait > 0) { st.qhost = setTimeout(() => hostStep(false), wait + 100); return; } // let the TV show the results first
  if (q.round >= q.rounds) { // all rounds done: hand out the junks
    if (!q.done) { const next = clone(g); E.finishQual(next); next.qual.at = Date.now(); st.busy = true; writeGame('qual', next).then(() => { st.busy = false; render(); hostStep(false); }); return; }
    if (Date.now() - q.at < 4000) { st.qhost = setTimeout(() => hostStep(false), 4100 - (Date.now() - q.at)); return; }
    st.busy = true; const next = clone(g); delete next.qual.last; writeGame('play', next).then(() => { st.busy = false; st.shown = null; render(); }); return;
  }
  const key = qkey(g), picks = {};
  for (const p of g.players) { const d = st.players[p.id]; if (d && d.qpick && d.qpick.key === key) picks[p.id] = d.qpick; }
  if (!force && Object.keys(picks).length < g.players.length) return;
  st.busy = true; const next = clone(g); E.qualRound(next, picks); next.qual.at = Date.now();
  writeGame('qual', next).then(() => { st.busy = false; render(); hostStep(false); });
}

// ---------- the host computes ----------
function startGame() {
  const ps = Object.entries(st.players).filter(([, p]) => p.ready && p.name && !p.kicked).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const game = E.newGame({ seed: (Date.now() % 1e9) | 0, players: ps.map(([id, p]) => ({ id, name: p.name })) });
  st.shown = null; stopAnim();
  const rounds = ls.qrounds ?? 3;
  if (rounds > 0) { E.startQual(game, rounds); game.qual.at = Date.now(); writeGame('qual', game); } else writeGame('play', game);
}
const BATTLE_WAIT = 30000, ROUND_GAP = 2400;
function hostStep(force) {
  if (!st.isOwner || (st.view !== 'tv' && (st.view !== 'phone' || st.tvOpen)) || !st.game || st.busy) return;
  if (st.phase === 'qual') return hostQual(force);
  if (st.phase !== 'play') return;
  const g = st.game;
  if (g.battles && g.battles.length) return hostBattle(force);
  if (g.live) return hostLive(force);
  if (st.anim) return;
  const inPort = g.players.filter(p => !p.dest);
  const ready = p => { const d = st.players[p.id]; return d && d.ready && d.order && d.order.month === mkey(g); };
  if (!force && inPort.some(p => !ready(p))) return;
  if (!force && inPort.length && !goSignal(g)) return; // wait for someone to give the signal
  if (!force && !inPort.length && Date.now() - (st.lastAdvance || 0) < 2500) { setTimeout(() => hostStep(false), 2600); return; }
  st.busy = true; st.lastAdvance = Date.now();
  const next = clone(g);
  for (const p of inPort) { const d = st.players[p.id]; if (ready(p)) applyOrder(next, p.id, d.order, g); }
  for (const p of next.players) { const d = st.players[p.id]; if (p.dest && d && d.hunt && d.hunt.month === mkey(g)) p.hunt = !!d.hunt.on; } // changed at sea
  const jobPids = inPort.filter(ready).map(p => p.id);
  if (!next.winner) { const present = Object.fromEntries(inPort.map(p => [p.id, p.port])), L = E.startLive(next, present);
    if (L) { next.live = { ...L, last: 0 }; next.liveJobs = jobPids; return writeGame('play', next).then(() => { st.busy = false; render(); liveLater(800); }); } }
  hostAdvance(next, jobPids);
}
// the month begins: battles at sea, work in port
function hostAdvance(next, jobPids) {
  st.busy = true; delete next.liveJobs;
  if (next.winner) E.advance(next, E.captainChoice);
  else { E.startMonth(next);
    for (const pid of jobPids) { const d = st.players[pid], o = d && d.order; if (o && o.dest === 'stay' && o.job && !E.jailed(next, next.players.find(x => x.id === pid)) && E.jobsFor(next, pid).some(j => j.id === o.job.id)) E.work(next, pid, o.job.id, o.job.opt); }
    if (next.battles.length) next.battles.forEach(b => { b.askedAt = Date.now(); }); else E.finishMonth(next); }
  const phase = next.winner ? 'end' : 'play';
  writeGame(phase, next).then(() => { st.busy = false; render(); hostStep(false); });
}
// a battle is under way: wait for the player's orders (or the clock), then play one round
function hostBattle(force) { // every battle runs at its own pace: a round is played when its player has answered (or the 30 s are up)
  const g = st.game, now = Date.now(), due = [];
  let wake = Infinity;
  for (const b of g.battles) {
    const d = st.players[b.pid] || {}, ans = d.battle && d.battle.id === b.id && d.battle.round === b.round ? d.battle : null, waited = now - (b.askedAt || 0);
    if (force || (waited >= ROUND_GAP && (ans || waited >= BATTLE_WAIT))) due.push([b, ans]);
    else wake = Math.min(wake, (b.askedAt || 0) + (ans ? ROUND_GAP : BATTLE_WAIT));
  }
  clearTimeout(st.battleTimer);
  if (!due.length) { st.battleTimer = setTimeout(() => hostStep(false), Math.max(50, wake - now + 50)); return; }
  st.busy = true;
  const next = clone(g);
  for (const [b, ans] of due) { const nb = next.battles.find(x => x.id === b.id), pl = next.players.find(p => p.id === b.pid); if (!nb) continue;
    E.battleRound(next, ans ? { act: ans.choice, target: ans.target, aim: ans.aim } : E.captainChoice(pl, nb), ans ? 'player' : 'captain', b.id);
    const still = next.battles.find(x => x.id === b.id); if (still) still.askedAt = Date.now(); }
  if (!next.battles.length) E.finishMonth(next);
  writeGame('play', next).then(() => { st.busy = false; render(); hostStep(false); });
}

// ---------- connection ----------
function presence() { if (st.room && st.uid) try { st.room.presence({ uid: st.uid, role: st.view, tab: TAB }); } catch (e) {} }
async function boot() {
  const c = window.claude; if (!c || !c.use) { render(); return; }
  c.use('user').then(async u => {
    if (!u) return;
    try { st.uid = await u.id(); } catch (e) {}
    try { st.isOwner = !!(await u.isOwner()); } catch (e) {}
    try { st.canWrite = await u.can('data.write'); } catch (e) {}
    try { const m = await u.me(); if (m && m.name && !ls.name) { ls.name = m.name.split(' ')[0]; save(); } } catch (e) {}
    presence(); render();
  });
  c.use('db').then(db => {
    st.db = db; render(); if (!db) return;
    db.collection('players').onSnapshot(snap => { const next = {}; for (const d of snap.docs) next[d.id] = d.data(); st.players = next; render(); hostCmds(); hostStep(false); }, () => {});
    db.doc('game/state').onSnapshot(snap => {
      const d = snap.exists ? snap.data() : null;
      const prevMonth = st.game ? st.game.month : null;
      st.phase = d ? d.phase : 'lobby'; st.game = d && d.game ? clone(d.game) : null;
      if (st.view === 'phone' && st.game && prevMonth !== null && st.game.month !== prevMonth) { const mineNews = st.game.log.filter(e => e.m === st.game.month && e.who === st.uid); if (mineNews.length) toast(mineNews[mineNews.length - 1].text); }
      render(); hostStep(false);
    }, () => {});
  });
  c.use('room').then(room => {
    st.room = room; if (!room) return;
    room.onPeers(peers => { const list = Array.isArray(peers) ? peers : (peers && Array.isArray(peers.peers) ? peers.peers : []); st.tvOpen = list.some(p => p && p.presence && p.presence.role === 'tv' && p.presence.tab !== TAB); st.online = new Set(list.map(p => p && p.presence && p.presence.uid).filter(Boolean)); render(); });
    presence(); render();
  });
}
// ===== How to play: a guided tour of the game, on the TV (with the sea chart) and on the phone (as cards) =====
// Shown only on the device that opened it; nothing is written to the shared game.

// ---------- one round, end to end, as a wheel you can stop and step through ----------
const WHEEL = [
  { n: 'Tavern', short: 'Gossip, tips and an appraiser', more: 'Buy strangers a drink for prices, pirate waters and coming shortages; one to three drinks make them truthful, more and they ramble. The keeper sells an introduction (an insider deal). The appraiser judges valuables and can be hired as your agent.' },
  { n: 'Market', short: 'Buy cheap, sell dear', more: 'Eleven goods, prices drift every month. Market news shows shortages and gluts that are happening now. Insider deals halve the price of one good in one port. Purchases only happen when you sail, so you can change your mind.' },
  { n: 'Curios', short: 'Back room and auction house', more: 'Buy valuables cheaply in the back room (many are fakes) or have one stolen. Send a runner for the appraiser\'s verdict. Sell to a dealer at once, put a piece up for auction, or leave a bid on a lot to take part in the live auction.' },
  { n: 'Shipyard', short: 'Repairs, guns, ships, bank', more: 'Repair the hull and buy guns in every port. In Canton: bigger ships, Li Yuen\'s protection and gold for the vault. Banks (Canton, Batavia) and money houses appraise valuables for 50 taels and lend on them.' },
  { n: 'Departure', short: 'Sail, or stay and work', more: 'Choose the next port, or stay a month and take a job (safe, some risk, high risk). Choose what your captain does in battle if you don\'t answer, and whether to hunt for prizes on the way. Your lantern turns green.' },
  { n: 'Auction', short: 'The hammer falls', more: 'When everyone is ready, the lots someone has bid on are cried on the TV. Bid live from your phone if you are in that port or have an agent there. Other pieces are sold quietly to collectors.' },
  { n: 'At sea', short: 'Pirates, storms, prizes', more: 'Battles are fought at the same time on every phone: pick a target ship, stop the needle in the gold for a good shot, or flee. Storms damage hulls and valuables in the hold.' },
  { n: 'Arrival', short: 'A new port, new prices', more: 'Prices have moved. Rumours come true, or don\'t. What your agents bought waits for you where they are. Prisoners count the days. Then the round starts again in the tavern.' }
];
function wheelHtml(a = 0, more = false) {
  const n = WHEEL.length, R = 96, r = 46, seg = (i) => { const a0 = (i / n - .25) * 2 * Math.PI + .02, a1 = ((i + 1) / n - .25) * 2 * Math.PI - .02, p = (rr, t) => `${100 + rr * Math.cos(t)} ${100 + rr * Math.sin(t)}`;
    return `M${p(r, a0)} L${p(R, a0)} A${R} ${R} 0 0 1 ${p(R, a1)} L${p(r, a1)} A${r} ${r} 0 0 0 ${p(r, a0)}Z`; };
  const lab = i => { const t = ((i + .5) / n - .25) * 2 * Math.PI; return [100 + 71 * Math.cos(t), 100 + 71 * Math.sin(t)]; };
  const w = WHEEL[a], port = a <= 4;
  return `<div class="wheel" data-a="${a}"><svg viewBox="0 0 200 200" class="wsvg" role="img" aria-label="One round of the game">
    ${WHEEL.map((s, i) => { const [x, y] = lab(i); return `<g data-wseg="${i}" class="wseg ${i === a ? 'on' : ''} ${i <= 4 ? 'port' : 'sea'}"><path d="${seg(i)}"/><text x="${x}" y="${y + 3}" text-anchor="middle">${esc(s.n)}</text></g>`; }).join('')}
    <text x="100" y="94" text-anchor="middle" class="wc1">${port ? 'In port' : 'The fleet sails'}</text><text x="100" y="110" text-anchor="middle" class="wc2">${port ? 'on your phone' : 'on the TV'}</text></svg>
    <div class="wdetail"><div class="row"><button data-wstep="-1" aria-label="Previous step">‹</button><div class="grow"><b>${a + 1}. ${esc(w.n)}</b> · ${esc(w.short)}</div><button data-wstep="1" aria-label="Next step">›</button></div>
    ${more ? `<p class="small">${esc(w.more)}</p>` : `<button class="wmore" data-wmore>More about this step</button>`}</div></div>`;
}
document.addEventListener('click', e => { const t = e.target.closest('[data-wseg],[data-wstep],[data-wmore]'); if (!t) return; const box = t.closest('.wheel'); if (!box) return;
  let a = +box.dataset.a, more = !!box.querySelector('.wdetail p'); if (t.dataset.wseg != null) { a = +t.dataset.wseg; more = true; } else if (t.dataset.wstep) { a = (a + +t.dataset.wstep + WHEEL.length) % WHEEL.length; } else more = true;
  if (st.tour) st.tour.wheelHold = true; box.outerHTML = wheelHtml(a, more); });

const TOUR_MS = REDUCED ? 14000 : 10000;
const TOUR = [
  { id: 'title', zoom: null,
    title: 'Taipan!', sub: 'South China Sea · 1760',
    text: () => `Up to six merchant houses race to become <b>tai-pan</b>, the greatest trader on the China coast. The first to fill the vault in Canton with <b>${E.CFG.goalKg} kg of gold</b> wins.`,
    art: () => `<div class="tseals">${ANIMALS.map(a => `<span class="seal" style="background:${a[3]}">${a[1]}</span>`).join('')}</div><div class="small muted it">A tribute to the 1982 classic by Art Canfil.</div>` },
  { id: 'qual', zoom: ['kanton', 3.2],
    title: 'Everyone starts at the bottom', sub: 'The qualification rounds',
    text: () => `No ship, no money. For three nights you work in Canton: carry cargo at Whampoa, run dice in Hog Lane, or sail one night with a pirate captain. Safe jobs pay little; risky ones can cost you half your savings. What you save, plus ${E.QBASE} taels and a junk, is your start.`,
    art: () => tourJobs() },
  { id: 'ports', zoom: null,
    title: 'Thirteen ports', sub: 'Buy cheap, sell dear',
    text: () => `Every port has goods it sells cheap and goods it pays well for. Tea is cheap in Canton, pepper in Calicut, nutmeg in Banda, opium in Calcutta. Prices drift every month, and now and then a port runs short and prices jump.`,
    art: () => `<div class="tgoods">${E.GOODS.map(g => `<span>${esc(g.name)} <b>~${g.base}</b></span>`).join('')}</div><div class="small muted">Typical taels per chest. A junk holds 20 chests.</div>` },
  { id: 'wheel', zoom: null, hold: true,
    title: 'One round, end to end', sub: 'Every month goes round the wheel',
    text: () => `Five stops in port on your phone, then the fleet sails on the TV. Tap a step to stop the wheel and read more, or step through with the arrows.`,
    art: () => wheelHtml(0) },
  { id: 'month', zoom: null,
    title: 'A month in port', sub: 'On your phone',
    text: () => `Your phone walks you through the <b>tavern</b>, the <b>market</b>, <b>curios & auction</b>, the <b>shipyard</b> and <b>departure</b>. Skip what you don't need. Your lantern on the TV turns green when you're done.`,
    art: () => `<div class="tsteps"><span>Tavern</span>›<span>Market</span>›<span>Curios</span>›<span>Shipyard</span>›<span>Departure</span></div><div class="tlanterns" id="tlant">${[0, 1, 2, 3].map(() => lantern(false, true)).join('')}</div>` },
  { id: 'curios', zoom: null,
    title: 'Treasures and fakes', sub: 'Back rooms, appraisers and auctions',
    text: () => `Porcelain, jade, katanas, sapphires… Buy them cheap in back rooms, but many are fakes, and papers can be forged too. Ask the appraiser, sell to a dealer, or bid against the others when the lot is cried on the TV. A real piece in the right port can make a fortune.`,
    art: () => `<div class="row" style="justify-content:center;gap:8px">${['dragonvase', 'katana', 'jadedisc', 'clock', 'sapphire'].map(k => itemArt({ k }, 64)).join('')}</div>` },
  { id: 'tavern', zoom: null,
    title: 'The tavern', sub: 'Ears are cheap. Mouths cost a drink.',
    text: () => `Every port has its tavern and its keeper. Buy a stranger a drink and you hear where prices are high or where pirates lurk. A few drinks make the story more reliable; too many and they start making things up. The keeper sells insider deals too.`,
    art: () => `<div class="row" style="gap:14px;align-items:center;justify-content:center">${signboard(TAVERNS.macao[2], TAVERNS.macao[0])}<div class="folk" style="text-align:center">${portrait({ ...KEEPERS.macao, n: TAVERNS.macao[1] }, 92)}<div class="nm">${esc(TAVERNS.macao[1])}</div></div></div>` },
  { id: 'sail', zoom: null, route: ['kanton', 'batavia'],
    title: 'To new adventures!', sub: 'The voyage',
    text: () => `Pick a destination. When every lantern is green, press <b>To new adventures!</b> and the fleet sails across the TV. A voyage takes one month or more, depending on distance and your ship.`,
    art: () => `<div class="small muted it">Canton to Batavia: ${E.travelMonths('kanton', 'batavia', 'djonk')} months in a junk.</div>` },
  { id: 'battle', zoom: 'mid', route: ['kanton', 'batavia'], battle: true,
    title: 'Pirates!', sub: "And Li Yuen's war junks",
    text: () => `The sea is not safe. Every round of a battle, your phone asks: <b>Fight</b> or <b>Flee</b>? If you don't answer within 30 seconds, your captain decides. Guns sink ships, and sunk ships pay booty. Pay Li Yuen for protection, or meet his fleet.`,
    art: () => `<div class="tbtns"><span class="f">Fight</span><span>Flee</span></div>` },
  { id: 'work', zoom: null,
    title: 'Never sit idle', sub: 'Jobs in port, prizes at sea',
    text: () => `Staying in port? Take a job: safe work on the docks, or smuggling silver past the customs boat. At sea you can <b>hunt for prizes</b>: fat merchant junks with cash and cargo, but more pirates find you too.`,
    art: () => tourJobs(true) },
  { id: 'gold', zoom: ['kanton', 2.4], vault: true,
    title: 'Gold in the vault', sub: 'How to win',
    text: () => `Profits become gold in the vault in Canton, at the day's gold price. Buy a bigger ship along the way: junk, lorcha, brig, and the mighty East Indiaman. The first house with ${E.CFG.goalKg} kg in the vault is tai-pan.`,
    art: () => `<div class="tvault"><i id="tvaultbar"></i></div><div class="tships">${E.SHIPS.map(s => `<span>${esc(s.name)}<br><b>${s.cargo}</b> chests</span>`).join('')}</div>` },
  { id: 'join', zoom: null,
    title: 'Sign on', sub: 'Ready, merchant?',
    text: () => `Open the game on your phone, write your name in the harbour master's book, and pick an emblem. When everyone has signed on, the host starts the game.`,
    art: () => `<div class="tseals">${ANIMALS.map(a => `<span class="seal" style="background:${a[3]}">${a[1]}</span>`).join('')}</div>` }
];
function tourJobs(work) {
  const jobs = work ? [['Mend nets', 'safe', 'var(--green)'], ['Escort a boat', 'some risk', 'var(--gold)'], ['Smuggle silver', 'high risk', 'var(--red)']]
    : [['Carry cargo', 'safe', 'var(--green)'], ['Taste tea', 'some risk', 'var(--gold)'], ['A night with pirates', 'high risk', 'var(--red)']];
  return `<div class="tjobs">${jobs.map(([n, r, c]) => `<span style="border-color:${c}">${n}<br><i style="color:${c}">${r}</i></span>`).join('')}</div>`;
}

// ---------- TV ----------
function openTour(i = 0) {
  st.tour = { i, t0: performance.now() };
  $('tv').classList.add('touring', 'sailing');
  let el = $('tour'); if (!el) { el = document.createElement('div'); el.id = 'tour'; $('mapwrap').appendChild(el); const fx = document.createElement('div'); fx.id = 'tourfx'; $('mapbox').appendChild(fx); }
  tourScene();
  const step = now => { if (!st.tour) return; tourTick(now); st.tour.raf = requestAnimationFrame(step); };
  st.tour.raf = requestAnimationFrame(step);
  document.addEventListener('keydown', tourKeys);
}
function closeTour() {
  if (!st.tour) return; cancelAnimationFrame(st.tour.raf); st.tour = null;
  $('tv').classList.remove('touring', 'sailing'); $('tour').innerHTML = ''; $('tourfx').innerHTML = ''; $('mapbox').style.transform = '';
  document.removeEventListener('keydown', tourKeys); render();
}
function tourKeys(e) { if (e.key === 'Escape') closeTour(); if (e.key === 'ArrowRight') tourGo(1); if (e.key === 'ArrowLeft') tourGo(-1); }
function tourGo(d) { st.tour.wheelHold = false; const n = st.tour.i + d; if (n < 0) return; if (n >= TOUR.length) return closeTour(); st.tour.i = n; st.tour.t0 = performance.now(); tourScene(); }
function tourScene() {
  const s = TOUR[st.tour.i], mb = $('mapbox');
  if (!s.zoom) { mb.style.transform = ''; }
  else { const [cx, cy] = s.zoom === 'mid' ? routePoint(...s.route, .42) : xy(E.P[s.zoom[0]]); mb.style.transformOrigin = `${cx}% ${cy}%`; mb.style.transform = `scale(${s.zoom === 'mid' ? 2.6 : s.zoom[1]})`; }
  const fx = $('tourfx'); let html = '';
  if (s.id === 'ports') html = E.PORTS.map((p, k) => { const [x, y] = xy(p); return `<div class="tport" style="left:${x}%;top:${y}%;animation-delay:${k * .35}s"><span>${esc(p.name)}</span></div>`; }).join('');
  if (s.id === 'qual' || s.id === 'gold') { const [x, y] = xy(E.P.kanton); html = `<div class="ring" style="left:${x}%;top:${y}%"></div>`; }
  if (s.route) html += `<svg class="troute" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${routeD(...s.route)}" pathLength="1"/></svg><div class="tship" id="tship">${JUNK('#efe0b8')}</div>`;
  if (s.battle) { const [x, y] = routePoint(...s.route, .42); for (let i = 0; i < 4; i++) { const ang = Math.PI * (.15 + .7 * i / 3); html += `<div class="foe" id="tfoe${i}" style="left:${x + Math.cos(ang) * 6}%;top:${y - Math.sin(ang) * 5.4}%;animation-delay:${-i * .37}s">${JUNK('#1f1a14')}</div>`; } html += `<div class="ring" style="left:${x}%;top:${y}%"></div>`; }
  fx.innerHTML = html; fx.dataset.scene = s.id; st.tour.fired = 0;
  const big = s.id === 'title';
  $('tour').innerHTML = `<div class="tcard ${big ? 'big' : ''} ${s.id === 'battle' ? 'side' : ''}"><div class="sc muted">${esc(s.sub)}</div><h1>${esc(s.title)}</h1><p>${s.text()}</p>${s.art()}</div>
    <div class="tnav"><button id="tprev" ${st.tour.i === 0 ? 'disabled' : ''} aria-label="Previous">‹</button><div class="tdots">${TOUR.map((_, k) => `<i class="${k === st.tour.i ? 'on' : k < st.tour.i ? 'done' : ''}" data-ti="${k}"></i>`).join('')}</div><button id="tnext" aria-label="Next">${st.tour.i === TOUR.length - 1 ? 'Done' : '›'}</button><button id="tclose" aria-label="Close the tour">Close</button><div class="tprog"><i id="tprog"></i></div></div>`;
  $('tprev').onclick = () => tourGo(-1); $('tnext').onclick = () => tourGo(1); $('tclose').onclick = closeTour;
  for (const d of document.querySelectorAll('#tour [data-ti]')) d.onclick = () => tourGo(+d.dataset.ti - st.tour.i);
}
function tourTick(now) {
  const s = TOUR[st.tour.i], el = now - st.tour.t0, f = Math.min(1, el / TOUR_MS);
  const pr = $('tprog'); if (pr) pr.style.width = f * 100 + '%';
  if (s.route) { const t = s.battle ? .42 : Math.min(1, el / (TOUR_MS * .8)), [x, y] = routePoint(...s.route, t), sh = $('tship'); if (sh) { sh.style.left = x + '%'; sh.style.top = y + '%'; } }
  if (s.id === 'month') { const n = Math.floor(el / 1700); const ls = document.querySelectorAll('#tlant .lantern'); ls.forEach((l, k) => { l.classList.toggle('g', k < n); l.classList.toggle('y', k >= n); }); }
  if (s.id === 'gold') { const b = $('tvaultbar'); if (b) b.style.width = Math.min(100, 8 + el / TOUR_MS * 110) + '%'; }
  if (s.battle && !REDUCED) { const k = Math.floor((el - 1200) / 1500); while (st.tour.fired <= k && st.tour.fired < 6) { tourVolley(st.tour.fired); st.tour.fired++; } }
  if (s.id === 'wheel' && !st.tour.wheelHold) { const k = Math.floor(el / 2200) % WHEEL.length, box = document.querySelector('#tour .wheel'); if (box && +box.dataset.a !== k) box.outerHTML = wheelHtml(k); }
  if (el >= TOUR_MS && !s.hold) tourGo(1);
}
function tourVolley(k) {
  const fx = $('tourfx'), [x, y] = routePoint(...TOUR.find(s => s.battle).route, .42), alive = [...fx.querySelectorAll('.foe:not(.sunk)')];
  const spots = k % 2 === 0 ? [[x, y, 'flash'], ...alive.slice(0, 3).map(f => [parseFloat(f.style.left), parseFloat(f.style.top), 'puff'])] : [[x + 1, y - 1, 'puff']];
  spots.forEach(([a, b, c], i) => { const p = document.createElement('div'); p.className = c; p.style.left = a + '%'; p.style.top = b + '%'; p.style.animationDelay = i * 90 + 'ms'; fx.appendChild(p); setTimeout(() => p.remove(), 1200); });
  if (k % 2 === 0 && alive.length) setTimeout(() => alive[alive.length - 1].classList.add('sunk'), 500);
}

// ---------- phone: the same story as swipeable cards ----------
function openPhoneTour() {
  let el = $('ptour'); if (!el) { el = document.createElement('div'); el.id = 'ptour'; document.body.appendChild(el); }
  el.hidden = false;
  el.innerHTML = `<div class="ptrack" id="ptrack">${TOUR.map((s, k) => `<section class="pcard"><div class="sc muted">${k + 1} of ${TOUR.length} · ${esc(s.sub)}</div><h1>${esc(s.title)}</h1><p>${s.text()}</p>${s.art()}</section>`).join('')}</div>
    <div class="pnav"><div class="tdots" id="pdots">${TOUR.map((_, k) => `<i class="${k ? '' : 'on'}"></i>`).join('')}</div><button id="pclose" class="dark">Close</button></div>`;
  const tr = $('ptrack');
  tr.onscroll = () => { const k = Math.round(tr.scrollLeft / tr.clientWidth); [...$('pdots').children].forEach((d, i) => d.className = i === k ? 'on' : i < k ? 'done' : ''); };
  $('pclose').onclick = () => { el.hidden = true; };
}

// ---------- invite links ----------
function qrSvg(text) { if (typeof qrcode !== 'function') return ''; const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); }
const inviteText = link => `Join our game of Taipan! Open this on your phone, pick a name and an emblem, and wait for the host to start.${link ? '\n\n' + link : ''}`;
function copyText(t, b) { const done = () => { if (b) { const o = b.textContent; b.textContent = 'Copied ✓'; setTimeout(() => { b.textContent = o; }, 1500); } };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => toast(t)); else toast(t); }

// ---------- the dedication to the original ----------
const DEDICATION = `This game is dedicated to, and based on, <b>Taipan!</b> by Art Canfil, first written for the TRS-80 in 1979 and published for the Apple II in 1982. Steve Wozniak once told him: “Taipan's my favorite game!” Check out the original and play it online at <a href="https://taipangame.com/" target="_blank" rel="noopener">taipangame.com</a>.`;
function addDedication(parent, id) { if (!parent || $(id)) return; const d = document.createElement('div'); d.id = id; d.className = 'dedication it'; d.innerHTML = DEDICATION; parent.appendChild(d); }

// ---------- the leader: one player's phone can start the game, push on and remove players ----------
const activePlayers = () => Object.entries(st.players).filter(([, p]) => p && p.name && !p.kicked).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
function leaderId() { const ps = activePlayers().filter(([id]) => st.phase === 'lobby' || !st.game || st.game.players.some(x => x.id === id)); const m = ps.find(([, p]) => p.lead); return m ? m[0] : ps.length ? ps[0][0] : null; }
const iLead = () => !!st.uid && leaderId() === st.uid;
const isHostTab = () => st.isOwner && (st.view === 'tv' || (st.view === 'phone' && !st.tvOpen));
function sendCmd(k, arg) { if (isHostTab()) return doCmd({ k, arg }); writeMine({ cmd: { k, arg: arg ?? null, id: Math.random().toString(36).slice(2), at: Date.now() } }); toast(k === 'kick' ? 'Removing…' : k === 'lead' ? 'Handing over…' : 'Sent to the host.'); }
function hostCmds() { // the host carries out what the leader asks, once
  if (!isHostTab()) return; st.cmdDone = st.cmdDone || {};
  for (const [id, p] of Object.entries(st.players)) { const c = p && p.cmd; if (!c || c.done || st.cmdDone[c.id]) continue; st.cmdDone[c.id] = 1;
    writeDoc('players/' + id, { ...p, cmd: { ...c, done: true } }); if (id === leaderId()) doCmd(c); }
}
function doCmd(c) {
  if (c.k === 'start' && st.phase === 'lobby') { if (c.arg != null) { ls.qrounds = +c.arg; save(); } if (activePlayers().some(([, p]) => p.ready)) startGame(); }
  else if (c.k === 'force' && (st.phase === 'play' || st.phase === 'qual')) hostStep(true);
  else if (c.k === 'kick') kickPlayer(c.arg);
  else if (c.k === 'lead') for (const [id, p] of Object.entries(st.players)) { if (!!p.lead !== (id === c.arg)) writeDoc('players/' + id, { ...p, lead: id === c.arg }); }
}
function kickPlayer(id) {
  const p = st.players[id]; if (!p) return;
  const g = st.game;
  if (g && st.phase !== 'lobby' && g.players.some(x => x.id === id)) {
    if ((g.battles || []).some(b => b.pid === id) || st.busy) { toast(`${p.name} is in the middle of a battle. Try again in a moment.`); return; }
    const next = clone(g); next.players = next.players.filter(x => x.id !== id);
    addLog(next, null, "left", `${p.name} has left the game.`);
    if (!next.players.length) writeGame('lobby', null); else writeGame(st.phase, next);
  }
  writeDoc('players/' + id, { ...p, kicked: true, ready: false, order: null, qpick: null, lead: false, cmd: null }).then(() => hostStep(false));
}
function addLog(g, who, kind, text) { g.log = g.log || []; g.log.push({ m: g.month, who, kind, text, ok: true }); }
function keptPanel(id, title, cls) { // a fold-out panel that survives re-renders: stays open, and its buttons are only rebuilt when something changed
  st.kept = st.kept || {}; let d = st.kept[id];
  if (!d) { d = document.createElement('details'); d.id = id; d.className = cls; d.innerHTML = `<summary><b>${esc(title)}</b></summary><div class="kbody"></div>`; st.kept[id] = d; }
  const bd = d.querySelector('.kbody'), h = leadHtml(); if (bd.dataset.h !== h) { bd.innerHTML = h; bd.dataset.h = h; }
  return d;
}
function leadHtml() { // the leader's (and the host's) controls
  const lobby = st.phase === 'lobby', g = st.game, me_ = st.uid;
  const status = id => { if (lobby) { const p = st.players[id]; return p.ready ? 'ready' : 'not ready'; }
    const pl = g && g.players.find(x => x.id === id); if (!pl) return 'joins next game'; if (st.phase === 'qual') { const x = st.players[id]; return x.qpick && x.qpick.key === qkey(g) ? 'has chosen' : 'choosing'; }
    if (pl.dest) return `at sea → ${E.P[pl.dest].name}`; const x = st.players[id]; return x.order && x.order.month === mkey(g) && x.ready ? 'ready to sail' : (x.stepMonth === mkey(g) && x.step ? x.step.toLowerCase() : 'in port'); };
  const rows = activePlayers().map(([id, p]) => `<div class="row lrow">${seal(p.animal)}<div class="grow"><div>${esc(p.name)}${id === leaderId() ? ' <span class="small">⚑</span>' : ''}</div><div class="small muted">${esc(status(id))}${st.online.has(id) ? '' : ' · away'}</div></div>${id !== me_ ? `${id !== leaderId() ? `<button data-lcmd="lead" data-arg="${esc(id)}" class="sm">Make leader</button>` : ''}<button data-lcmd="kick" data-arg="${esc(id)}" class="sm warn">${st.kickSure && st.kickSure.id === id && Date.now() - st.kickSure.at < 5000 ? 'Sure? Tap again' : 'Remove'}</button>` : ''}</div>`).join('');
  const rounds = ls.qrounds ?? 3, anyReady = activePlayers().some(([, p]) => p.ready);
  const top = lobby
    ? `<div class="small muted">Qualification rounds</div><div class="seg" style="grid-template-columns:repeat(3,1fr)">${[[3, '3 rounds'], [5, '5 rounds'], [0, 'Skip']].map(([k, n]) => `<button data-lqr="${k}" class="${rounds === k ? 'on' : ''}" style="min-height:34px;font-size:14px">${n}</button>`).join('')}</div><button class="dark" data-lcmd="start" ${anyReady ? '' : 'disabled'} style="width:100%;margin-top:6px">Start the game</button>`
    : `<button class="dark" data-lcmd="force" style="width:100%">Go on without waiting</button><div class="small muted it">Use it when someone is stuck: anyone who hasn't finished stays in port this month, and battles go to the captain.</div>`;
  return `<div class="card leadcard">${top}<h2 style="margin:10px 0 4px">Players</h2>${rows}<div class="small muted it" style="margin-top:6px">Remove someone who has left, so the rest can play on. They can join the next game.</div></div>`;
}
document.addEventListener('click', e => {
  const q = e.target.closest('[data-lqr]'); if (q) { ls.qrounds = +q.dataset.lqr; save(); render(); return; }
  const b = e.target.closest('[data-lcmd]'); if (!b) return;
  const k = b.dataset.lcmd, arg = b.dataset.arg;
  if (k === 'kick' && !(st.kickSure && st.kickSure.id === arg && Date.now() - st.kickSure.at < 5000)) { st.kickSure = { id: arg, at: Date.now() }; setTimeout(render, 0); setTimeout(render, 5100); return; }
  st.kickSure = null;
  sendCmd(k, k === 'start' ? (ls.qrounds ?? 3) : arg);
});
// ---------- on the TV: where each merchant is in port ----------
const PLACE_SVG = {
  market: `<svg viewBox="0 0 48 40"><path d="M4 14h40l-4-9H8z" fill="#9b2d20"/><path d="M4 14q5 5 10 0q5 5 10 0q5 5 10 0q5 5 10 0" fill="#c08a2a"/><rect x="8" y="18" width="32" height="16" fill="#e8d6a8" stroke="#3b2a14" stroke-width="2"/><circle cx="16" cy="26" r="3" fill="#4d6b2f"/><circle cx="24" cy="26" r="3" fill="#c08a2a"/><circle cx="32" cy="26" r="3" fill="#9b2d20"/></svg>`,
  yard: `<svg viewBox="0 0 48 40"><path d="M6 26h36l-6 9H12z" fill="#3b2a14"/><path d="M14 26V12l14 14z" fill="#e8d6a8" stroke="#3b2a14" stroke-width="1.5"/><path d="M32 4l8 8-3 3-8-8z" fill="#6b5536"/><path d="M33 13L20 26" stroke="#6b5536" stroke-width="3"/></svg>`,
  harbour: `<svg viewBox="0 0 48 40"><circle cx="24" cy="9" r="4" fill="none" stroke="#3b2a14" stroke-width="2.5"/><path d="M24 13v20M14 20h20M10 26q2 8 14 8q12 0 14-8" fill="none" stroke="#3b2a14" stroke-width="2.5"/></svg>`
};
function placeHtml(g, pl, p, ready) {
  const s = p.stepMonth === mkey(g) ? (p.step || '') : '', t = TAVERNS[pl.port] || ['The Harbour Inn', '', 'anchor'];
  if (ready || /depart/i.test(s)) return `<div class="place">${PLACE_SVG.harbour}<span>at the harbour office</span></div>`;
  if (/tavern/i.test(s)) return `<div class="place tav">${signboard(t[2], t[0])}<span>in ${esc(t[0])}</span></div>`;
  if (/market/i.test(s)) return `<div class="place">${PLACE_SVG.market}<span>haggling at the market</span></div>`;
  if (/yard/i.test(s)) return `<div class="place">${PLACE_SVG.yard}<span>at the shipyard</span></div>`;
  return '';
}

// ---------- the TV's side panel is a drawer: open in the lobby, tucked away during play ----------
{ const q = new URLSearchParams(location.search); if (q.has('dev')) { ls.dev = q.get('dev') !== '0'; save(); } } // ?dev=1 shows the phone/TV switch online
function sideDrawer() {
  let t = $('sideTab'); if (!t) { t = document.createElement('button'); t.id = 'sideTab'; t.onclick = () => { st.sideFor = st.phase; st.sideOpen = !$('tv').classList.contains('sideopen'); sideDrawer(); }; document.body.appendChild(t); }
  const open = st.sideFor === st.phase ? st.sideOpen : st.phase === 'lobby';
  $('tv').classList.toggle('sideopen', !!open); t.textContent = open ? '✕ Close' : '☰ Menu'; t.hidden = st.view !== 'tv';
}

// ---------- the buttons that open it ----------
{
  const tv0 = renderTv, ph0 = renderPhoneLobby;
  renderTv = function () { // keep the tour's zoom while it runs, and offer it in the lobby
    if (st.tour) { const t = $('mapbox').style.transform; tv0(); $('mapbox').style.transform = t; $('tv').classList.add('sailing'); return; }
    tv0();
    if (st.phase === 'lobby' && window.tpRoom && window.tpRoom() && !$('joinInfo')) { // outside Claude: how the others get in
      const room = window.tpRoom(), link = location.origin + location.pathname + '?g=' + room, hk = window.tpHostKey && window.tpHostKey();
      const d = document.createElement('div'); d.id = 'joinInfo'; d.className = 'card';
      d.innerHTML = `<div class="small muted sc">Invite players · game ${esc(room)}</div>
        <div class="row" style="gap:6px;margin-top:6px"><button class="grow" data-copy="${esc(link)}">Copy link</button><a class="btnlink grow" href="mailto:?subject=${encodeURIComponent('Join our game of Taipan!')}&body=${encodeURIComponent(inviteText(link))}">Email it</a>${navigator.share ? `<button class="grow" id="shareLink">Share…</button>` : ''}</div>
        ${hk && st.isOwner ? `<details class="small" style="margin-top:6px"><summary>Host link for your own phone</summary><div class="row" style="gap:10px;align-items:center;margin-top:4px"><div class="qr">${qrSvg(link + '&host=' + hk)}</div><div class="grow small">Scan this with <b>your</b> phone only: it lets that phone run the game when the TV is off.</div></div></details>` : ''}`;
      const side = $('side'); side.insertBefore(d, side.children[1] || null);
      const lb = $('tvlobby'); if (lb && !$('bigJoin')) { const j = document.createElement('div'); j.id = 'bigJoin';
        j.innerHTML = `<div class="qr">${qrSvg(link)}</div><div><div class="it muted">Scan with your phone's camera, or open</div><div class="lk">${esc(link.replace(/^https?:\/\//, ''))}</div><div class="it muted">Game code</div><div class="cd">${esc(room)}</div></div>`;
        const h = lb.querySelector('h1'); h && h.nextElementSibling ? h.nextElementSibling.replaceWith(j) : lb.appendChild(j); }
      if ($('shareLink')) $('shareLink').onclick = () => navigator.share({ title: 'Taipan!', text: inviteText(''), url: link }).catch(() => {}); }
    if (st.phase === 'lobby' && !$('tvSetup')) { // the steps to get the map onto the TV, with commands ready to copy
      const d = document.createElement('details'); d.id = 'tvSetup'; d.className = 'card small'; if (ls.setupOpen) d.open = true;
      d.innerHTML = `<summary><b>Setting up the TV</b></summary>
        <ol style="padding-left:18px;margin:6px 0">
          <li>Turn on Screen Mirroring on the TV, then start casting from this computer:<div class="cmd"><code>flatpak run org.gnome.NetworkDisplays</code><button data-copy="flatpak run org.gnome.NetworkDisplays">Copy</button></div></li>
          <li>Make this window fill the screen: <button id="goFull">Full screen</button> <span class="muted">(or F11; Esc to leave)</span></li>
          ${window.tpRoom && window.tpRoom() ? `<li>Or open the game straight in kiosk mode (close with Alt+F4):<div class="cmd"><code>chromium --kiosk "${esc(location.origin + location.pathname)}"</code><button data-copy='chromium --kiosk "${esc(location.origin + location.pathname)}"'>Copy</button></div></li>` : ''}
          <li>Adjust the text size with A− / A+ below.</li></ol>`;
      d.ontoggle = () => { ls.setupOpen = d.open; save(); };
      $('side').appendChild(d);
      $('goFull').onclick = () => { const e = document.documentElement; (e.requestFullscreen || e.webkitRequestFullscreen || (() => {})).call(e); }; }
    for (const b of document.querySelectorAll('#side [data-copy]')) b.onclick = () => copyText(b.dataset.copy, b);
    if (st.phase === 'lobby' && !$('openTour')) { const b = document.createElement('button'); b.id = 'openTour'; b.className = 'dark'; b.textContent = 'How to play'; b.onclick = () => openTour(0); const side = $('side'); side.insertBefore(b, side.children[1] || null); }
    if (st.phase === 'lobby' && !$('lobbyTour')) { const lb = $('tvlobby'); if (lb) { const b = document.createElement('button'); b.id = 'lobbyTour'; b.className = 'dark'; b.textContent = 'How to play'; b.onclick = () => openTour(0); const h = lb.querySelector('h1'); h ? h.after(b) : lb.prepend(b); } }
    if (st.phase === 'lobby') addDedication($('tvlobby'), 'dedTv');
    if (st.isOwner && st.phase !== 'end') $('side').appendChild(keptPanel('hostLead', 'Players and control', 'card small'));
    sideDrawer();
  };
  const q0 = renderQualPhone;
  renderQualPhone = function (head, body, foot) { q0(head, body, foot); if (iLead()) body.appendChild(keptPanel('qualLead', '⚑ Lead', 'card')); };
  renderPhoneLobby = function (head, body, foot) {
    ph0(head, body, foot);
    if (window.tpRoom && window.tpRoom() && !$('invitePh')) { const link = location.origin + location.pathname + '?g=' + window.tpRoom(), b = document.createElement('button'); b.id = 'invitePh'; b.textContent = navigator.share ? 'Invite someone…' : 'Copy the invite link'; b.style.cssText = 'width:100%;margin:10px 0 0';
      b.onclick = () => navigator.share ? navigator.share({ title: 'Taipan!', text: inviteText(''), url: link }).catch(() => {}) : copyText(link, b); body.insertBefore(b, body.firstChild); }
    if (iLead()) { let d = $('leadLobby'); if (!d) { d = document.createElement('div'); d.id = 'leadLobby'; body.appendChild(d); } const h = `<h2 style="margin:14px 0 6px">⚑ You lead this game</h2>` + leadHtml(); if (d.dataset.h !== h) { d.innerHTML = h; d.dataset.h = h; } }
    else if ($('leadLobby')) $('leadLobby').remove();
    { const mine = st.players[st.uid] || {}, n = $('kickNote'); if (mine.kicked && !n) { const d = document.createElement('div'); d.id = 'kickNote'; d.className = 'note'; d.textContent = 'You were taken out of the last game. Press "I am ready" to join the next one.'; body.insertBefore(d, body.firstChild); } else if (!mine.kicked && n) n.remove(); }
    addDedication(body, 'dedPh');
    if (!$('openPTour')) { const b = document.createElement('button'); b.id = 'openPTour'; b.textContent = 'How to play'; b.style.cssText = 'width:100%;margin:10px 0'; b.onclick = openPhoneTour; body.insertBefore(b, body.firstChild); }
  };
}

applyTvz();
boot();
}
