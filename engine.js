// Taipan – spelmotor v0.1. Ren logik utan grafik. Fungerar i webbläsare och Node.
(function (root) {
'use strict';

// ---------- slump med frö (samma frö ger samma spel, så loggen kan spelas upp igen) ----------
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { next, range: (lo, hi) => lo + (hi - lo) * next(), chance: p => next() < p, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: arr => arr[Math.floor(next() * arr.length)], state: () => a, setState: s => { a = s; } };
}

// ---------- data ----------
const GOODS = [ // taels per kista, ungefärligt medelpris
  { id: 'te', name: 'Tea', base: 14 },
  { id: 'peppar', name: 'Pepper', base: 30 },
  { id: 'vapen', name: 'Arms', base: 42 },
  { id: 'koppar', name: 'Copper', base: 48 },
  { id: 'kanel', name: 'Cinnamon', base: 65 },
  { id: 'muskot', name: 'Nutmeg', base: 120 },
  { id: 'siden', name: 'Silk', base: 160 },
  { id: 'opium', name: 'Opium', base: 520 }
];
const G = Object.fromEntries(GOODS.map(g => [g.id, g]));

// faktor < 1: varan produceras här och är billig. faktor > 1: den efterfrågas och är dyr.
const PORTS = [
  { id: 'kanton', name: 'Canton', lon: 113.3, lat: 23.1, sea: 'skj', f: { te: .55, siden: .65, opium: 1.7, peppar: 1.25, muskot: 1.3, kanel: 1.25, vapen: 1.2 }, home: true },
  { id: 'macao', name: 'Macao', lon: 113.5, lat: 22.2, sea: 'skj', f: { opium: 1.45, vapen: .85, te: .8 } },
  { id: 'amoy', name: 'Amoy', lon: 118.1, lat: 24.5, sea: 'skj', f: { te: .5, siden: .85, peppar: 1.3 } },
  { id: 'ningbo', name: 'Ningbo', lon: 121.6, lat: 29.9, sea: 'okj', f: { siden: .55, te: .75, koppar: 1.35, kanel: 1.3 } },
  { id: 'nagasaki', name: 'Nagasaki', lon: 129.9, lat: 32.7, sea: 'okj', f: { koppar: .5, siden: 1.55, te: 1.3, muskot: 1.35, opium: .9 } },
  { id: 'manila', name: 'Manila', lon: 121.0, lat: 14.6, sea: 'skj', f: { vapen: .85, siden: 1.45, koppar: 1.3, te: 1.35, kanel: 1.2 } },
  { id: 'malacka', name: 'Malacca', lon: 102.2, lat: 2.2, sea: 'mal', f: { peppar: .8, vapen: 1.25, opium: 1.3, te: 1.3 } },
  { id: 'batavia', name: 'Batavia', lon: 106.8, lat: -6.1, sea: 'jav', f: { peppar: .7, muskot: .8, te: 1.45, opium: 1.35, siden: 1.3 } },
  { id: 'banda', name: 'Banda', lon: 129.9, lat: -4.5, sea: 'jav', f: { muskot: .4, vapen: 1.5, te: 1.4, koppar: 1.3 } },
  { id: 'colombo', name: 'Colombo', lon: 79.9, lat: 6.9, sea: 'ind', f: { kanel: .4, peppar: .9, koppar: 1.3, siden: 1.3 } },
  { id: 'calicut', name: 'Calicut', lon: 75.8, lat: 11.3, sea: 'ind', f: { peppar: .5, kanel: .8, koppar: 1.35, te: 1.3 } },
  { id: 'calcutta', name: 'Calcutta', lon: 88.4, lat: 22.6, sea: 'ind', f: { opium: .45, siden: 1.3, te: 1.45, muskot: 1.3, koppar: 1.2 } },
  { id: 'jingdezhen', name: 'Jingdezhen', lon: 117.2, lat: 29.3, sea: 'flod', inland: true, f: { te: .6, siden: .6, peppar: 1.35, muskot: 1.4, opium: 1.6 } }
];
const P = Object.fromEntries(PORTS.map(p => [p.id, p]));

const SHIPS = [
  { id: 'djonk', name: 'Junk', cargo: 20, guns: 1, maxGuns: 3, speed: 1.0, price: 0, river: true },
  { id: 'lorcha', name: 'Lorcha', cargo: 60, guns: 3, maxGuns: 6, speed: 0.7, price: 4000, river: true },
  { id: 'brigg', name: 'Brig', cargo: 120, guns: 6, maxGuns: 10, speed: 0.85, price: 12000, river: false },
  { id: 'ostindiefarare', name: 'East Indiaman', cargo: 250, guns: 12, maxGuns: 18, speed: 1.0, price: 32000, river: false }
];
const S = Object.fromEntries(SHIPS.map(s => [s.id, s]));

const CFG = {
  goalKg: 100,
  goldPrice: [250, 400],        // taels per kg i Kanton
  gunPrice: 450, gunSpace: 5,   // en kanon tar plats för 5 kistor
  repairPerPct: 12,             // taels per procent skrov
  tradeIn: 0.5,                 // gamla skeppet tas i byte för halva priset
  spread: 0.5,                 // hur stora skillnaderna mellan hamnar är (1 = som i tabellen)
  priceSwing: [0.8, 1.25],      // slumpad svängning per besök
  priceDrift: 0.15,             // how far a price wanders per month
  pricePull: 0.3,               // how strongly it returns to normal per month
  eventChance: 0.45,            // chance per month that a surge or crash is planned
  kmPerMonth: 2000,             // djonkens fart
  pirates: { skj: .14, okj: .10, mal: .16, jav: .12, ind: .08, flod: .03 },
  liYuen: { skj: .10, okj: .05 },   // bara i kinesiska vatten
  storm: .07,
  tribute: 1200, tributeMonths: 6
};

// ---------- hjälp ----------
function km(a, b) { const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) * 1.35; } // 1.35: man seglar inte fågelvägen
function travelMonths(from, to, shipId) {
  if (P[to].inland || P[from].inland) { const other = P[to].inland ? from : to; return other === 'kanton' ? 2 : 2 + travelMonths(other, 'kanton', shipId); } // via Kanton, floden och passet
  return Math.max(1, Math.round(km(P[from], P[to]) * S[shipId].speed / CFG.kmPerMonth));
}
function canReach(port, shipId) { return !P[port].inland || S[shipId].river; }
function cargoUsed(pl) { return Object.values(pl.hold).reduce((a, b) => a + b, 0) + pl.guns * CFG.gunSpace + (pl.items || []).filter(i => !i.at && CAT[i.k] && CAT[i.k].size === 'cargo').length * ITEM_SPACE; }
function cargoFree(pl) { return S[pl.ship].cargo - cargoUsed(pl); }
function factor(port, good) { const f = P[port].f[good] || 1; return 1 + (f - 1) * CFG.spread; }

// ---------- spelets tillstånd ----------
function newGame({ seed = 1, players = [], goalKg = CFG.goalKg, startCash = 800 } = {}) {
  const r = rng(seed);
  const game = {
    v: 1, seed, month: 0, goalKg, rngState: r.state(), log: [], winner: null,
    players: players.map((p, i) => ({ id: p.id || 'p' + i, name: p.name || 'Player ' + (i + 1), cash: p.cash ?? startCash, gold: 0, ship: 'djonk', guns: 1, hull: 100, hold: {}, port: 'kanton', dest: null, eta: 0, tributeUntil: -1, stats: { sunk: 0, fled: 0, robbed: 0, bestDeal: 0, trades: 0 } })),
    prices: {}
  };
  for (const p of PORTS) game.prices[p.id] = rollPrices(r, p.id, game, null);
  game.rngState = r.state();
  return game;
}

function rollPrices(r, port, game, who) {
  // first time: a fresh roll. After that prices drift from where they were and are pulled back towards
  // the port's normal level (or towards a surge/crash level while one is on), more so the longer since the last look.
  const old = game && game.prices && game.prices[port], out = {};
  const steps = game && old ? Math.max(1, game.month - ((game.priceAt || {})[port] ?? game.month - 1)) : 0;
  for (const g of GOODS) {
    const normal = g.base * factor(port, g.id);
    if (!old || !old[g.id]) { out[g.id] = Math.max(1, Math.round(normal * r.range(...CFG.priceSwing))); continue; }
    const ev = game && activeEvent(game, port, g.id), anchor = normal * (ev ? ev.factor : 1);
    const far = old[g.id] / anchor > 1.8 || old[g.id] / anchor < .55; // a surge just started or ended: jump most of the way
    const k = far ? .85 : 1 - Math.pow(1 - CFG.pricePull, steps), wob = Math.min(.25, CFG.priceDrift * Math.sqrt(steps));
    let price = old[g.id] * r.range(1 - wob, 1 + wob) * (1 - k) + anchor * r.range(.88, 1.12) * k;
    if (!ev) price = Math.min(normal * CFG.priceSwing[1] * 1.1, Math.max(normal * CFG.priceSwing[0] * .9, price));
    out[g.id] = Math.max(1, Math.round(price));
  }
  if (game) { game.priceAt = game.priceAt || {}; game.priceAt[port] = game.month; }
  return out;
}
// surges and crashes are planned a month or two ahead (so the taverns can hear of them) and last a couple of months
function activeEvent(game, port, good) { return (game.events || []).find(e => e.port === port && e.good === good && e.from <= game.month && game.month <= e.until); }
function planEvents(game, r) {
  game.events = (game.events || []).filter(e => e.until >= game.month - 1);
  for (const e of game.events) {
    if (e.from === game.month || e.until + 1 === game.month) { // starts or ends now: the port's price moves at once
      const nm = G[e.good].name, start = e.from === game.month, normal = G[e.good].base * factor(e.port, e.good);
      if (game.prices[e.port]) game.prices[e.port][e.good] = Math.max(1, Math.round(normal * (start ? e.factor : 1) * r.range(.92, 1.08)));
      log(game, null, 'shock', { port: e.port, good: e.good, up: e.up, start }, null, true, start ? (e.up ? `${nm} shortage in ${P[e.port].name}: prices soar` : `${nm} glut in ${P[e.port].name}: prices collapse`) : `${nm} prices in ${P[e.port].name} are back to normal`);
    }
  }
  if (r.chance(CFG.eventChance)) {
    const port = r.pick(PORTS), g = r.pick(GOODS), up = r.chance(.55);
    if (!game.events.some(e => e.port === port.id && e.good === g.id)) {
      const from = game.month + r.int(1, 2);
      game.events.push({ port: port.id, good: g.id, up, factor: up ? r.range(2.2, 3.5) : r.range(.25, .45), from, until: from + r.int(1, 2) });
    }
  }
}

function log(game, who, kind, data, chance, happened, text) {
  game.log.push({ m: game.month, who, kind, at: data.port || data.at || null, chance, ok: happened, text, data });
}

// ---------- handlingar i hamn ----------
function buy(game, pid, good, qty) {
  const pl = game.players.find(p => p.id === pid), price = dealPrice(game, pl, good);
  qty = Math.min(qty, cargoFree(pl), Math.floor(pl.cash / price));
  if (qty <= 0) return 0;
  pl.cash -= qty * price; pl.hold[good] = (pl.hold[good] || 0) + qty; pl.paid = pl.paid || {}; pl.paid[good] = ((pl.paid[good] || 0) + qty * price);
  pl.stats.trades++;
  const ci = (pl.cards || []).findIndex(c => c.port === pl.port && c.good === good); if (ci >= 0) pl.cards.splice(ci, 1); // the deal is used up
  return qty;
}
function sell(game, pid, good, qty) {
  const pl = game.players.find(p => p.id === pid), price = game.prices[pl.port][good];
  qty = Math.min(qty ?? Infinity, pl.hold[good] || 0);
  if (qty <= 0) return 0;
  pl.cash += qty * price;
  const have = pl.hold[good], cost = pl.paid && pl.paid[good] ? pl.paid[good] * qty / have : 0;
  pl.stats.bestDeal = Math.max(pl.stats.bestDeal, Math.round(qty * price - cost));
  if (pl.paid && pl.paid[good]) pl.paid[good] -= cost;
  pl.hold[good] -= qty; if (!pl.hold[good]) delete pl.hold[good];
  pl.stats.trades++;
  return qty;
}
function buyGold(game, pid, kg) {
  const pl = game.players.find(p => p.id === pid); if (pl.port !== 'kanton') return 0;
  const price = game.goldPriceNow || (game.goldPriceNow = Math.round((CFG.goldPrice[0] + CFG.goldPrice[1]) / 2));
  kg = Math.min(kg, Math.floor(pl.cash / price)); if (kg <= 0) return 0;
  pl.cash -= kg * price; pl.gold += kg;
  if (pl.gold >= game.goalKg && !game.winner) game.winner = pl.id;
  return kg;
}
// the shipyard: every port repairs and sells guns, but far from Canton it costs more
const YARD = { kanton: 1, macao: 1.1, amoy: 1.2, ningbo: 1.25, manila: 1.3, nagasaki: 1.4, malacka: 1.35, batavia: 1.3, calcutta: 1.3, colombo: 1.45, calicut: 1.5, banda: 1.7, jingdezhen: 1.6 };
const yard = port => YARD[port] || 1.4;
const repairCost = port => Math.round(CFG.repairPerPct * yard(port));
const gunCost = port => Math.round(CFG.gunPrice * yard(port) / 10) * 10;
function repair(game, pid) { const pl = game.players.find(p => p.id === pid); const c = repairCost(pl.port), need = 100 - pl.hull, pct = Math.min(need, Math.floor(pl.cash / c)); pl.cash -= pct * c; pl.hull += pct; return pct; }
function buyGun(game, pid) { const pl = game.players.find(p => p.id === pid), c = gunCost(pl.port); if (pl.cash < c || pl.guns >= S[pl.ship].maxGuns || cargoFree(pl) < CFG.gunSpace) return false; pl.cash -= c; pl.guns++; return true; }
// the tavern: information is paid for at once; an insider deal is a card kept until used
function payTavern(game, pid, cost, card, note) {
  const pl = game.players.find(p => p.id === pid); if (pl.cash < cost) return false;
  pl.cash -= cost; pl.notes = pl.notes || []; pl.cards = pl.cards || [];
  if (card) pl.cards.push(card);
  if (note) { pl.notes.push({ m: game.month, port: pl.port, ...note }); if (pl.notes.length > 12) pl.notes.shift(); }
  return true;
}
function dealPrice(game, pl, good) { const price = game.prices[pl.port][good], c = (pl.cards || []).find(c => c.port === pl.port && c.good === good); return c ? Math.max(1, Math.round(price * c.factor)) : price; }
function buyShip(game, pid, ship) {
  const pl = game.players.find(p => p.id === pid), cost = S[ship].price - Math.round(S[pl.ship].price * CFG.tradeIn);
  if (pl.cash < cost || cargoUsed(pl) - pl.guns * CFG.gunSpace > S[ship].cargo) return false;
  pl.cash -= cost; pl.ship = ship; pl.hull = 100; pl.guns = Math.max(pl.guns, S[ship].guns); return true;
}
function payTribute(game, pid) { const pl = game.players.find(p => p.id === pid); if (pl.cash < CFG.tribute) return false; pl.cash -= CFG.tribute; pl.tributeUntil = game.month + CFG.tributeMonths; return true; }

// ---------- resa och strid ----------
function setSail(game, pid, dest) { const pl = game.players.find(p => p.id === pid); if (jailed(game, pl) || !canReach(dest, pl.ship) || dest === pl.port) return false; pl.from = pl.port; pl.left = game.month; pl.dest = dest; pl.eta = game.month + travelMonths(pl.port, dest, pl.ship); return true; }


// ---------- work in port: something to do for those who stay ----------
const JOBS = [
  { id: 'lighter', tier: 0, name: 'Carry cargo on the lighters', pay: [40, 70], p: .95, fail: 'The lighter tipped over. No pay this month.' },
  { id: 'nets', tier: 0, name: 'Mend nets with the fishermen', pay: [30, 60], p: .97, fail: 'The fishermen paid you in fish.' },
  { id: 'ledger', tier: 0, name: 'Keep the ledger for a warehouse', pay: [45, 75], p: .92, fail: 'The warehouse owner skipped town. No pay.' },
  { id: 'interpret', tier: 1, name: 'Interpret for a supercargo', pay: [90, 160], p: .75, fail: 'He found a cheaper interpreter. No pay.', bonus: 'gossip' },
  { id: 'escort', tier: 1, name: 'Escort a merchant boat along the coast', pay: [160, 280], p: .7, fail: 'Bandits on the shore. Hull −10%, no pay.', hull: 10 },
  { id: 'cards', tier: 1, name: 'Play cards with the ship captains', pay: [80, 240], p: .55, fail: 'Lost at cards: −80 taels.', fine: 80 },
  { id: 'smuggle', tier: 2, name: 'Smuggle silver past the customs boat', pay: [450, 900], p: .45, fail: 'Caught by the customs boat! Fined 150 taels.', fine: 150, opts: [{ id: 'bribe', label: 'Bribe the customs man', cost: 60, p: .7 }, { id: 'row', label: 'Row for your life', cost: 0, p: .45 }] },
  { id: 'opium', tier: 2, name: 'Run a chest of opium ashore at night', pay: [380, 750], p: .5, fail: 'The chest was seized. Fined 200 taels.', fine: 200 },
  { id: 'salvage', tier: 2, name: 'Dive on a wreck outside the harbour', pay: [220, 650], p: .55, fail: 'Nothing but sand and a bad cut. The doctor took 60 taels.', fine: 60 }
,
  // inland: no harbour, no lighters, but kilns, caravans and the river
  { id: 'kiln', land: 1, tier: 0, name: 'Stoke the dragon kilns through the night', pay: [40, 70], p: .95, fail: 'You dozed off and a whole firing cracked. No pay.' },
  { id: 'crates', land: 1, tier: 0, name: 'Pack porcelain in straw and tea crates', pay: [35, 65], p: .96, fail: 'You broke a stack of bowls. The cost came out of your pay.' },
  { id: 'chair', land: 1, tier: 0, name: 'Carry a sedan chair for a kiln master', pay: [45, 75], p: .92, fail: 'The kiln master was too heavy and too stingy. No pay.' },
  { id: 'patterns', land: 1, tier: 1, name: 'Copy glaze patterns for a rival kiln', pay: [100, 170], p: .7, fail: 'Caught sketching. You were thrown out with nothing.', bonus: 'gossip' },
  { id: 'caravan', land: 1, tier: 1, name: 'Guard a porcelain caravan to the river', pay: [150, 270], p: .7, fail: 'Bandits in the hills. The doctor took 70 taels.', fine: 70 },
  { id: 'crickets', land: 1, tier: 1, name: 'Bet on the cricket fights', pay: [80, 240], p: .55, fail: 'Your cricket ran away: −80 taels.', fine: 80 },
  { id: 'imperial', land: 1, tier: 2, name: 'Smuggle imperial-grade porcelain out of the imperial kiln', pay: [450, 900], p: .45, fail: 'The kiln guards caught you. Fined 160 taels.', fine: 160, opts: [{ id: 'bribe', label: 'Bribe the gate guard', cost: 60, p: .7 }, { id: 'wall', label: 'Over the wall at night', cost: 0, p: .45 }] },
  { id: 'rapids', land: 1, tier: 2, name: 'Raft a cargo down the rapids', pay: [380, 750], p: .5, fail: 'The raft broke up on the rocks. You paid 150 taels for the lost cargo.', fine: 150 },
  { id: 'seconds', land: 1, tier: 2, name: 'Buy up a misfired kiln batch and sell it as perfect', pay: [220, 650], p: .55, fail: 'The buyer saw the cracks. You had to pay him back 60 taels.', fine: 60 }
];
const JOB = Object.fromEntries(JOBS.map(j => [j.id, j]));
function jobsFor(game, pid) { // three offers this month: one safe, one middling, one risky
  const pl = game.players.find(p => p.id === pid); let h = (game.seed ^ (game.month * 7919)) >>> 0; for (const c of pid + pl.port) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const r = rng(h); const land = !!P[pl.port].inland; return [0, 1, 2].map(t => r.pick(JOBS.filter(j => j.tier === t && !j.land === !land)));
}
function work(game, pid, jobId, optId) {
  const pl = game.players.find(p => p.id === pid), j = JOB[jobId]; if (!j) return;
  const r = rng(0); r.setState(game.rngState);
  const opt = j.opts && j.opts.find(o => o.id === optId), p = opt ? opt.p : j.p;
  if (opt && opt.cost) pl.cash = Math.max(0, pl.cash - opt.cost);
  const ok = r.chance(p);
  if (ok) { const pay = r.int(j.pay[0], j.pay[1]); pl.cash += pay; log(game, pid, 'job', { at: pl.port, job: j.id }, p, true, `${j.name}${opt ? ' (' + opt.label.toLowerCase() + ')' : ''}: earned ${pay} taels`);
    if (j.bonus === 'gossip') { const port = r.pick(PORTS.filter(x => x.id !== pl.port)), g = r.pick(GOODS); payTavern(game, pid, 0, null, { text: `Overheard while interpreting: ${g.name.toLowerCase()} fetches about ${game.prices[port.id][g.id]} taels in ${port.name}.`, kind: 'hearsay' }); } }
  else { if (j.fine) pl.cash = Math.max(0, pl.cash - j.fine); if (j.hull) pl.hull = Math.max(10, pl.hull - j.hull); log(game, pid, 'job', { at: pl.port, job: j.id }, p, false, `${j.name}: ${j.fail}`); }
  game.rngState = r.state();
}


// ---------- qualification: everyone starts at the bottom, in Canton ----------
const QUAL = [
  { id: 'harbour', name: 'The anchorage at Whampoa', sub: 'The great ships anchor here. Everything bound for Canton goes up by lighter.', jobs: [
    { id: 'carry', tier: 0, name: 'Carry cargo on a lighter', pay: [40, 70], p: .95, fail: 'The lighter capsized. You swam ashore with nothing.' },
    { id: 'interpret', tier: 1, name: 'Interpret for a supercargo', pay: [90, 160], p: .75, fail: 'He found a cheaper interpreter.', bonus: 'gossip' },
    { id: 'silver', tier: 2, name: 'Smuggle silver past the Hoppo', pay: [300, 600], p: .45, fail: 'The Hoppo’s men caught you. Half your savings went in fines.', lose: .5, opts: [{ id: 'bribe', label: 'Bribe the customs man', cost: 60, p: .7 }, { id: 'row', label: 'Row for your life', cost: 0, p: .45 }] } ] },
  { id: 'city', name: 'The Thirteen Factories', sub: 'Flags of every nation along the waterfront. Behind them, Hog Lane never sleeps.', jobs: [
    { id: 'clerk', tier: 0, name: 'Copy letters for a Danish factor', pay: [50, 80], p: .95, fail: 'Ink everywhere. He would not pay.' },
    { id: 'tea', tier: 1, name: 'Taste tea for an English buyer', pay: [100, 180], p: .7, fail: 'You praised a chest of floor sweepings. Dismissed.' },
    { id: 'dice', tier: 2, name: 'Run the dice table in Hog Lane', pay: [200, 520], p: .5, fail: 'A sailor accused you of loaded dice. You lost a third of your savings.', lose: .34, opts: [{ id: 'fair', label: 'Play it fair', cost: 0, p: .5 }, { id: 'loaded', label: 'Use loaded dice', cost: 0, p: .65 }] } ] },
  { id: 'river', name: 'The Bocca Tigris', sub: 'The Tiger’s Mouth, where the river meets the sea. The forts watch every boat.', jobs: [
    { id: 'pilot', tier: 0, name: 'Guide a pilot boat through the shallows', pay: [45, 75], p: .93, fail: 'Stuck on a sandbank all night. No pay.' },
    { id: 'rescue', tier: 1, name: 'Salvage cargo from a wreck', pay: [80, 220], p: .65, fail: 'The wreck held nothing but crabs.' },
    { id: 'pirates', tier: 2, name: 'Sail with a pirate captain for one night', pay: [450, 1000], p: .4, fail: 'The war junks came. You lost half your savings escaping.', lose: .5 } ] },
  { id: 'honam', name: 'Honam Island', sub: 'Across the river: temples, warehouses and the hongs of the great merchants.', jobs: [
    { id: 'porter', tier: 0, name: 'Carry porcelain for a hong merchant', pay: [40, 70], p: .95, fail: 'You dropped a vase. Your pay went to the shards.' },
    { id: 'monk', tier: 1, name: 'Keep the temple accounts', pay: [90, 150], p: .8, fail: 'The abbot found a mistake. No pay.', bonus: 'gossip' },
    { id: 'forge', tier: 2, name: 'Forge a Company chop on a cargo pass', pay: [250, 550], p: .45, fail: 'The seal was wrong. You paid half your savings to stay out of jail.', lose: .5 } ] },
  { id: 'hoglane', name: 'Hog Lane at night', sub: 'Grog shops, card tables and men who sell anything.', jobs: [
    { id: 'pour', tier: 0, name: 'Pour grog behind the bar', pay: [35, 65], p: .97, fail: 'The owner kept your pay for broken cups.' },
    { id: 'collect', tier: 1, name: 'Collect a debt for a moneylender', pay: [100, 200], p: .65, fail: 'The debtor had bigger friends than you.' },
    { id: 'cards', tier: 2, name: 'Sit down at the captains’ card table', pay: [200, 600], p: .45, fail: 'You lost a third of your savings.', lose: .34 } ] }
];
const QUAL_ORDER = { 3: ['harbour', 'city', 'river'], 5: ['harbour', 'city', 'honam', 'hoglane', 'river'] };
const QBASE = 400; // what everyone gets with their junk; the savings come on top
function startQual(game, rounds) {
  game.qual = { round: 0, rounds, places: QUAL_ORDER[rounds] || QUAL_ORDER[3], last: null, history: [] };
  for (const pl of game.players) { pl.cash = 0; pl.hold = {}; }
}
const qualPlace = game => QUAL.find(q => q.id === game.qual.places[game.qual.round]);
function qualRound(game, picks) { // picks: { pid: { job, opt } }
  const r = rng(0); r.setState(game.rngState); const place = qualPlace(game), last = [];
  for (const pl of game.players) {
    const pk = picks[pl.id] || { job: place.jobs[0].id }, j = place.jobs.find(x => x.id === pk.job) || place.jobs[0], opt = j.opts && j.opts.find(o => o.id === pk.opt);
    const p = opt ? opt.p : j.p; if (opt && opt.cost) pl.cash = Math.max(0, pl.cash - opt.cost);
    const ok = r.chance(p); let text, delta = 0;
    if (ok) { delta = r.int(j.pay[0], j.pay[1]); pl.cash += delta; text = `${j.name}${opt ? ' (' + opt.label.toLowerCase() + ')' : ''}: earned ${delta} taels`;
      if (j.bonus === 'gossip') { const port = r.pick(PORTS.filter(x => x.id !== 'kanton')), g = r.pick(GOODS); payTavern(game, pl.id, 0, null, { text: `Overheard: ${g.name.toLowerCase()} fetches about ${game.prices[port.id][g.id]} taels in ${port.name}.`, kind: 'hearsay' }); } }
    else { if (j.lose) { delta = -Math.round(pl.cash * j.lose); pl.cash += delta; } text = `${j.name}: ${j.fail}`; }
    log(game, pl.id, 'qjob', { at: 'kanton', round: game.qual.round, job: j.id }, p, ok, text);
    last.push({ pid: pl.id, job: j.name, opt: opt ? opt.label : null, p, ok, delta, text, saved: pl.cash, auto: !picks[pl.id] });
  }
  game.qual.last = { round: game.qual.round, place: place.id, results: last }; game.qual.history.push(game.qual.last);
  game.qual.round++;
  game.rngState = r.state();
}
function finishQual(game) { for (const pl of game.players) { pl.savings = pl.cash; pl.cash += QBASE; } game.qual.done = true; }

// ---------- battles, one round at a time ----------
// A month at sea runs in three steps: startMonth rolls who meets whom, battleRound plays one round
// of the first battle in the queue (the player chooses each time), finishMonth does storms and arrivals.
function fleeChance(pl, ships) { return Math.min(.85, .35 + .25 * S[pl.ship].speed ** -1 - ships * .02); }
// Each enemy ship is its own target: small ones sink with one hit, big ones (war junks) take two.
// You choose which ship your guns fire at, and how well you aim (0–1, from the phone's timing meter):
// aim moves each gun's hit chance between 30% and 50% (40% for an average shot, or when the captain decides).
function foesOf(b) { if (!b.foes) b.foes = Array.from({ length: b.ships0 }, (_, i) => ({ hp: i < b.ships ? (b.toughness || 1) : 0, max: b.toughness || 1 })); return b.foes; }
const hitChance = aim => .4 + .2 * (Math.max(0, Math.min(1, aim ?? .5)) - .5);
const foeName = f => f.max > 1 ? 'the big junk' : 'a small junk';
function battleRound(game, choice, by, id) {
  const b = game.battles && (id ? game.battles.find(x => x.id === id) : game.battles[0]); if (!b) return null;
  const r = rng(0); r.setState(game.rngState);
  const pl = game.players.find(p => p.id === b.pid), name = b.name, foes = foesOf(b);
  const c = typeof choice === 'string' ? { act: choice } : (choice || { act: 'fight' }), act = c.act === 'flee' ? 'flee' : 'fight';
  b.round++;
  const who = by === 'player' ? 'Your orders: ' : by === 'captain' ? 'The captain decides: ' : 'Orders: ';
  if (act !== b.last && !(b.kind === 'prize' && act === 'flee')) { b.last = act; log(game, pl.id, 'order', { at: pl.dest, choice: act, guns: pl.guns, ships: b.ships, by }, null, true, who + (act === 'fight' ? `fight! ${pl.guns} ${pl.guns === 1 ? 'gun' : 'guns'} against ${b.ships} ${b.ships === 1 ? 'ship' : 'ships'}` : `run for it!`)); }
  let over = false;
  if (act === 'flee' && b.kind === 'prize') { over = 'letgo'; log(game, pl.id, 'letgo', { at: pl.dest }, null, true, `You let ${name} sail on`); }
  else if (act === 'flee') {
    const p = fleeChance(pl, b.ships), ok = r.chance(p);
    log(game, pl.id, 'flee', { at: pl.dest, enemy: b.kind, round: b.round }, p, ok, ok ? `Escaped from ${name}` : `Tried to flee, but ${name} caught up`);
    if (ok) { pl.stats.fled++; over = 'fled'; }
  } else {
    const alive = foes.map((f, i) => i).filter(i => foes[i].hp > 0);
    let tgt = alive.includes(+c.target) ? +c.target : alive.sort((a, b) => foes[a].hp - foes[b].hp)[0]; // the captain goes for the weakest
    const p = hitChance(by === 'player' ? c.aim : .5); let hits = 0; for (let i = 0; i < pl.guns; i++) if (r.chance(p)) hits++;
    let left = hits, sunk = 0; const first = foes[tgt];
    const order = [tgt, ...foes.map((f, i) => i).filter(i => i !== tgt && foes[i].hp > 0).sort((a, b) => foes[a].hp - foes[b].hp)];
    for (const i of order) { while (left > 0 && foes[i].hp > 0) { foes[i].hp--; left--; if (!foes[i].hp) sunk++; } if (!left) break; }
    b.ships = foes.filter(f => f.hp > 0).length; pl.stats.sunk += sunk;
    const aimTxt = by === 'player' && c.aim != null ? (c.aim > .8 ? ', a fine shot' : c.aim < .3 ? ', a poor shot' : '') : '';
    log(game, pl.id, 'volley', { at: pl.dest, round: b.round, guns: pl.guns, hits, sunk, target: tgt }, p, hits > 0, `Your ${pl.guns} ${pl.guns === 1 ? 'gun' : 'guns'} fired at ${foeName(first)}${aimTxt}: ${hits} ${hits === 1 ? 'hit' : 'hits'}, ${sunk} sunk`);
  }
  if (!over && b.ships > 0) {
    let dmg = 0; for (const f of foes) if (f.hp > 0 && r.chance(b.aim + (f.max > 1 ? .05 : 0))) dmg += r.int(2, 6) + (f.max > 1 ? 1 : 0);
    dmg = Math.round(dmg * (S[pl.ship].cargo >= 250 ? .6 : 1));
    pl.hull = Math.max(0, pl.hull - dmg);
    log(game, pl.id, 'hit', { at: pl.dest, round: b.round, dmg }, b.aim, dmg > 0, dmg > 0 ? `Enemy fire: hull −${dmg}%` : 'Enemy fire missed');
  }
  const worth = list => list.reduce((a, f) => a + b.booty * (f.max > 1 ? 1.6 : 1) / (b.toughness > 1 ? 1.6 : 1), 0);
  if (!over) {
    if (pl.hull <= 0) { const gone = (pl.items || []).filter(i => !i.at && CAT[i.k].size === 'cargo'); if (gone.length) { pl.items = pl.items.filter(i => !gone.includes(i)); log(game, pl.id, 'curio', { at: pl.dest }, null, false, `They also took the ${gone.map(i => CAT[i.k].name.toLowerCase()).join(' and the ')}`); } pl.hold = {}; pl.paid = {}; pl.hull = 20; pl.stats.robbed++; over = 'lost'; log(game, pl.id, 'lost', { at: pl.dest }, null, true, `${name[0].toUpperCase() + name.slice(1)} took the whole cargo`); }
    else if (b.ships === 0) { const booty = Math.round(worth(foes) * (.6 + r.next() * .8)); pl.cash += booty; over = 'won';
      if (b.kind === 'prize') { const g = r.pick(GOODS.filter(x => x.base < 200)), q = Math.min(cargoFree(pl), r.int(3, 8) * b.ships0); if (q > 0) pl.hold[g.id] = (pl.hold[g.id] || 0) + q;
        log(game, pl.id, 'booty', { at: pl.dest, booty }, null, true, `Prize taken! ${booty} taels${q > 0 ? ` and ${q} chests of ${g.name.toLowerCase()}` : ''}`); }
      else log(game, pl.id, 'booty', { at: pl.dest, booty }, null, true, `Victory! Booty from ${name}: ${booty} taels`); }
    else if (b.round >= 8) { over = 'standoff'; log(game, pl.id, 'standoff', { at: pl.dest }, null, true, `The ${b.kind === 'liyuen' ? 'war junks' : 'pirates'} broke off. Hull at ${pl.hull}%`); }
  }
  const down = foes.filter(f => f.hp <= 0);
  if (over && over !== 'won' && over !== 'lost' && down.length) { // ships you sank still pay, even if you broke off
    const salv = Math.round(worth(down) * .5 * (.6 + r.next() * .8)); pl.cash += salv;
    log(game, pl.id, 'booty', { at: pl.dest, booty: salv }, null, true, `Salvage from ${down.length} sunk ${down.length === 1 ? 'ship' : 'ships'}: ${salv} taels`); }
  if (over) { b.over = over; game.battles = game.battles.filter(x => x !== b); }
  game.rngState = r.state();
  return over;
}

function enemyFor(kind, r, pl) { const en = enemyBase(kind, r, pl), big = kind === 'liyuen' ? 1 : kind === 'prize' ? 0 : .3;
  en.foes = Array.from({ length: en.ships }, () => { const m = r.chance(big) ? 2 : 1; return { hp: m, max: m }; }); return en; }
function enemyBase(kind, r, pl) {
  const size = S[pl.ship].cargo;
  if (kind === 'liyuen') return { kind, name: "Li Yuen's fleet", ships: r.int(6, 12) + Math.round(size / 60), toughness: 2, aim: .35, booty: 180 };
  if (kind === 'prize') { const n = r.int(1, 2); return { kind, name: n > 1 ? 'the merchantmen' : 'the merchant junk', ships: n, toughness: 1, aim: .12, booty: 200 }; }
  return { kind, name: 'the pirates', ships: r.int(2, 5) + Math.round(size / 120), toughness: 1, aim: .3, booty: 110 };
}

function startMonth(game) {
  const r = rng(0); r.setState(game.rngState);
  resolveAuctions(game, r); expirePawns(game);
  game.month++; game.battles = []; let seq = 0;
  for (const pl of game.players) if (pl.jail != null && game.month >= pl.jail) { pl.jail = null; log(game, pl.id, 'free', { at: pl.port }, null, true, 'Released from prison.'); }
  for (const pl of game.players) {
    if (!pl.dest) continue;
    const sea = P[pl.dest].sea;
    const pp = (CFG.pirates[sea] || .1) * (pl.hunt ? 1.4 : 1);
    if (pl.hunt && r.chance(.4)) { const en = enemyFor('prize', r, pl); log(game, pl.id, 'prize', { at: pl.dest, ships: en.ships }, .4, true, en.ships > 1 ? 'Two fat merchant junks on the horizon!' : 'A fat merchant junk on the horizon!'); game.battles.push({ ...en, pid: pl.id, ships0: en.ships, round: 0, last: null, id: `${game.month}.${seq++}` }); }
    if (r.chance(pp)) { const en = enemyFor('pirates', r, pl); log(game, pl.id, 'pirates', { at: pl.dest, ships: en.ships }, pp, true, `Pirates sighted: ${en.ships} ships!`); game.battles.push({ ...en, pid: pl.id, ships0: en.ships, round: 0, last: null, id: `${game.month}.${seq++}` }); }
    const ly = CFG.liYuen[sea] || 0;
    if (ly && pl.tributeUntil < game.month && r.chance(ly)) { const en = enemyFor('liyuen', r, pl); log(game, pl.id, 'liyuen', { at: pl.dest, ships: en.ships }, ly, true, `Li Yuen's fleet: ${en.ships} war junks!`); game.battles.push({ ...en, pid: pl.id, ships0: en.ships, round: 0, last: null, id: `${game.month}.${seq++}` }); }
  }
  game.rngState = r.state();
}
function finishMonth(game) {
  const r = rng(0); r.setState(game.rngState);
  for (const pl of game.players) {
    if (!pl.dest) continue;
    if (r.chance(CFG.storm)) { const d = r.int(5, 20); pl.hull = Math.max(10, pl.hull - d); log(game, pl.id, 'storm', { at: pl.dest, dmg: d }, CFG.storm, true, `Storm: hull −${d}%`);
      for (const it of (pl.items || []).filter(i => !i.at && CAT[i.k].size === 'cargo' && !i.cracked)) if (r.chance(.25)) { it.cracked = true; it.real = Math.round(it.real / 2); log(game, pl.id, 'curio', { at: pl.dest }, .25, false, `The ${CAT[it.k].name.toLowerCase()} was damaged in the storm`); } }
    if (game.month >= pl.eta) { pl.port = pl.dest; pl.dest = null; pl.arrived = game.month; game.prices[pl.port] = rollPrices(r, pl.port, game, pl.id); }
  }
  planEvents(game, r);
  delete game.battles;
  game.goldPriceNow = Math.round(r.range(...CFG.goldPrice));
  if (game.log.length > 400) game.log = game.log.slice(-400);
  game.rngState = r.state();
}
// the whole month in one go (simulator, and "captain decides" for everyone)
function advance(game, choose) {
  startMonth(game);
  while (game.battles.length) { const b = game.battles[0], pl = game.players.find(p => p.id === b.pid); battleRound(game, choose ? choose(pl, b) : (pl.guns * 2 >= b.ships ? 'fight' : 'flee'), 'captain'); }
  finishMonth(game);
}
const captainChoice = (pl, b) => b.kind === 'prize' ? (pl.guns >= b.ships ? 'fight' : 'flee') : pl.stance === 'fight' ? 'fight' : pl.stance === 'flee' ? 'flee' : (pl.guns * 2 >= b.ships ? 'fight' : 'flee');

function netWorth(game, pl) { // i taels, med lasten värderad till medelpris
  return pl.cash + pl.gold * (CFG.goldPrice[0] + CFG.goldPrice[1]) / 2 + Object.entries(pl.hold).reduce((a, [g, q]) => a + q * G[g].base, 0) + Math.round(S[pl.ship].price * CFG.tradeIn) + itemsWorth(pl) + Object.values(pl.agents || {}).reduce((a, x) => a + x.budget, 0);
}

// ---------- valuables: back rooms, appraisers, auction houses, banks and prison ----------
// An item's claim is what it is said to be worth; real is what it is worth to a collector who knows.
// Fakes come in three kinds: a copy (almost worthless), a forged seal (a real old piece, but not what it claims), and a repaired piece.
const IT = (typeof module !== 'undefined' && module.exports ? require('./items.js') : root.TaipanItems || { ITEMS: [] }).ITEMS;
const CAT = Object.fromEntries(IT.map(c => [c.k, c]));
const FAKE = { copy: .05, seal: .3, repaired: .5 };
const ITEM_SPACE = 4; // a cargo item takes the room of four chests
const THIEVES = {
  boy: { name: 'a street boy', cost: () => 30, p: .35 },
  pro: { name: 'a professional thief', cost: it => Math.round(it.claim * .15 / 10) * 10, p: .6 },
  master: { name: 'a master thief', cost: it => Math.round(it.claim * .3 / 10) * 10, p: .85 }
};
const BANKS = { kanton: 'The Canton bank', batavia: 'Bank van Leening' };
const HOUSE_NAME = { ningbo: 'qianzhuang', amoy: 'qianzhuang', macao: 'qianzhuang', nagasaki: 'ryōgae money changer', calcutta: 'shroff', calicut: 'shroff' };
const lender = port => BANKS[port] ? { bank: true, name: BANKS[port], pct: .3, rate: .05, sure: 1 } : { bank: false, name: 'The ' + (HOUSE_NAME[port] || 'pawnbroker'), pct: .2, rate: .15, sure: .85 };
const APPRAISE_FEE = 50, AUCTION_FEE = .1, AGENT_FEE = 100, AGENT_CUT = .1, PAWN_MONTHS = 24;
function hash(t) { let h = 2166136261; t = String(t); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; }
const mix = h => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
const roll = (...k) => { const r = rng(mix(hash(k.join('|')))); r.next(); return r.next(); }; // a fixed coin for a fixed question: asking again gives the same answer // a fixed coin for a fixed question: asking again gives the same answer
const r50 = v => Math.max(50, Math.round(v / 50) * 50);
function mkItem(r, k, id, src) {
  const c = CAT[k], claim = r50(r.range(c.v[0], c.v[1]) * (r.chance(.15) ? 1.6 : 1));
  const fake = r.chance(src === 'back' ? .4 : src === 'lot' ? .15 : .25) ? r.pick(['copy', 'seal', 'seal', 'repaired']) : null;
  const real = Math.round(claim * (fake ? FAKE[fake] * r.range(.8, 1.2) : r.range(.85, 1.3)));
  return { id, k, claim, real, fake, at: null, src };
}
function pickKind(r, port) { const local = IT.filter(c => c.from.includes(port)); return (local.length && r.chance(.6) ? r.pick(local) : r.pick(IT)).k; }
function backroomFor(game, port) { // two or three pieces in the back room this month; nobody asks where they came from
  const r = rng(hash(`${game.seed}|${game.month}|${port}|back`)), n = r.int(2, 3), out = [];
  for (let i = 0; i < n; i++) { const it = mkItem(r, pickKind(r, port), `b${game.month}.${port}.${i}.${game.seed % 100000}`, 'back'); it.ask = Math.round(it.claim * r.range(.35, .6) / 10) * 10; if (!(game.taken || {})[it.id]) out.push(it); }
  return out;
}
function lotsFor(game, port) { // the auction house: a few pieces of its own, plus whatever merchants have consigned
  const r = rng(hash(`${game.seed}|${game.month}|${port}|lots`)), n = r.int(2, 3), out = [];
  for (let i = 0; i < n; i++) { const it = mkItem(r, pickKind(r, port), `a${game.month}.${port}.${i}.${game.seed % 100000}`, 'lot'); it.reserve = r50(it.claim * .4); out.push(it); }
  for (const pl of game.players) for (const it of pl.items || []) if (it.at === port && it.consign && !it.pawn) out.push({ ...it, reserve: it.consign, owner: pl.id });
  return out;
}
const itemValue = (it, port) => Math.round(it.real * (port && CAT[it.k].likes.includes(port) ? 1.5 : 1));
// what a judge of curios believes: reliability 0–1. A wrong judge mistakes fakes for real and real for fakes, and misjudges the price.
function judge(it, who, rel) {
  const wrong = roll(it.id, who, 'v') > rel, genuine = wrong ? !!it.fake : !it.fake;
  const base = genuine ? (it.fake ? it.claim * (.8 + roll(it.id, who, 'p') * .4) : it.real) : (it.fake ? it.real : it.real * .3);
  const spread = .1 + (1 - rel) * .5, mid = base * (1 + (roll(it.id, who, 'm') - .5) * (1 - rel));
  return { genuine, lo: r50(mid * (1 - spread)), hi: r50(mid * (1 + spread)), kind: genuine ? null : it.fake || 'copy', rel };
}
function merchantOffer(game, port, it) { // a dealer pays half of what he thinks it is worth, and dealers are not often fooled
  const fooled = it.fake && roll(it.id, port, game.month, 'merchant') < (it.fake === 'seal' ? .3 : .1);
  return Math.max(10, Math.round((fooled ? it.claim * .6 : itemValue(it, port)) * .5 / 10) * 10);
}
const plOf = (game, pid) => game.players.find(p => p.id === pid);
const itemOf = (pl, id) => (pl.items || []).find(i => i.id === id);
const jailed = (game, pl) => pl.jail != null && game.month < pl.jail;
function buyItem(game, pid, id) {
  const pl = plOf(game, pid), it = backroomFor(game, pl.port).find(i => i.id === id); if (!it || jailed(game, pl)) return false;
  if (pl.cash < it.ask || (CAT[it.k].size === 'cargo' && cargoFree(pl) < ITEM_SPACE)) return false;
  pl.cash -= it.ask; (game.taken = game.taken || {})[id] = 1; pl.items = pl.items || []; pl.items.push({ ...it, paid: it.ask, got: game.month });
  log(game, pid, 'curio', { at: pl.port }, null, true, `Bought ${CAT[it.k].name.toLowerCase()} in the back room for ${it.ask} taels`); return true;
}
function stealItem(game, pid, id, thief, preview) { // the outcome is known next month
  const pl = plOf(game, pid), it = backroomFor(game, pl.port).find(i => i.id === id), t = THIEVES[thief]; if (!it || !t || jailed(game, pl)) return false;
  let cost = t.cost(it); if (pl.thiefDeal && thief !== 'boy') cost = Math.round(cost / 2); if (pl.cash < cost) return false;
  pl.cash -= cost; if (preview) return true;
  if (thief !== 'boy') pl.thiefDeal = false;
  const r = rng(0); r.setState(game.rngState); (game.taken = game.taken || {})[id] = 1;
  const p = t.p + (pl.eye || 0) * .02;
  if (r.chance(p)) { pl.items = pl.items || []; pl.items.push({ ...it, paid: cost, got: game.month, hot: game.month + 4, hotAt: pl.port });
    log(game, pid, 'theft', { at: pl.port }, p, true, `${t.name[0].toUpperCase() + t.name.slice(1)} got you the ${CAT[it.k].name.toLowerCase()}. Keep it out of sight here for a while.`); }
  else { const fine = Math.min(pl.cash, Math.max(100, r50(it.claim * .1))), months = Math.min(6, Math.max(1, Math.round(it.claim / 2000)) + (thief === 'master' ? 1 : 0));
    pl.cash -= fine; pl.jail = game.month + 1 + months;
    log(game, pid, 'caught', { at: pl.port }, p, false, `Caught! ${t.name[0].toUpperCase() + t.name.slice(1)} talked. Fined ${fine} taels and ${months} ${months === 1 ? 'month' : 'months'} in prison.`); }
  game.rngState = r.state(); return true;
}
function sellItem(game, pid, id) {
  const pl = plOf(game, pid), it = itemOf(pl, id); if (!it || it.at || it.pawn) return false;
  const pay = merchantOffer(game, pl.port, it); pl.cash += pay; pl.items = pl.items.filter(i => i !== it);
  log(game, pid, 'curio', { at: pl.port }, null, true, `Sold the ${CAT[it.k].name.toLowerCase()} to a dealer for ${pay} taels`); return true;
}
function consign(game, pid, id, reserve) { // leave it with the auction house; it is sold to the best bid above your reserve, even after you have sailed
  const pl = plOf(game, pid), it = itemOf(pl, id); if (!it || it.pawn || (it.at && it.at !== pl.port)) return false;
  if (it.hot > game.month && it.hotAt === pl.port) return false;
  it.at = pl.port; it.consign = Math.max(50, reserve || r50(it.claim * .6)); return true;
}
function withdraw(game, pid, id) { const pl = plOf(game, pid), it = itemOf(pl, id); if (!it || it.at !== pl.port || it.pawn) return false; it.at = null; it.consign = null; return true; }
function bid(game, pid, lotId, max) {
  const pl = plOf(game, pid); if (!lotsFor(game, pl.port).some(l => l.id === lotId && l.owner !== pid) || !(max > 0)) return false;
  game.bids = (game.bids || []).filter(b => !(b.pid === pid && b.lot === lotId)); game.bids.push({ lot: lotId, port: pl.port, pid, max: Math.round(max) }); return true;
}
function hireAgent(game, pid, budget) { // the appraiser bids for you here every month, within the money you leave with him
  const pl = plOf(game, pid); pl.agents = pl.agents || {}; const has = !!pl.agents[pl.port], cost = budget + (has ? 0 : AGENT_FEE);
  if (pl.cash < cost || budget < 0) return false; pl.cash -= cost; pl.agents[pl.port] = { budget: (has ? pl.agents[pl.port].budget : 0) + budget, since: game.month }; return true;
}
function recallAgent(game, pid) { const pl = plOf(game, pid), a = pl.agents && pl.agents[pl.port]; if (!a) return false; pl.cash += a.budget; delete pl.agents[pl.port]; return true; }
function collect(game, pid) { // what an agent bought for you here comes aboard when you are in port
  const pl = plOf(game, pid); let n = 0; for (const it of pl.items || []) if (it.at === pl.port && !it.consign && !it.pawn) { it.at = null; n++; } return n;
}
function bankAppraise(game, pid, id) {
  const pl = plOf(game, pid), it = itemOf(pl, id), L = lender(pl.port); if (!it || pl.cash < APPRAISE_FEE) return null;
  pl.cash -= APPRAISE_FEE; const j = judge(it, 'lender' + pl.port, L.sure); it.known = { by: L.name, m: game.month, ...j }; return j;
}
function pawnOffer(game, port, it) { const L = lender(port), j = judge(it, 'lender' + port, L.sure); if (!j.genuine) return 0; return Math.round((j.lo + j.hi) / 2 * L.pct / 10) * 10; }
function pawn(game, pid, id) {
  const pl = plOf(game, pid), it = itemOf(pl, id); if (!it || it.at || it.pawn) return false;
  const loan = pawnOffer(game, pl.port, it); if (!loan) return false; const L = lender(pl.port);
  pl.cash += loan; it.at = pl.port; it.pawn = { loan, m: game.month, rate: L.rate }; return true;
}
const redeemCost = (game, it) => Math.round(it.pawn.loan * (1 + it.pawn.rate * Math.max(1, game.month - it.pawn.m) / 12));
function redeem(game, pid, id) { const pl = plOf(game, pid), it = itemOf(pl, id); if (!it || !it.pawn || it.at !== pl.port) return false; const c = redeemCost(game, it); if (pl.cash < c) return false; pl.cash -= c; it.pawn = null; it.at = null; return true; }
// prison: you can still talk, bribe or try the wall
function bribeCost(game, pl) { return 400 * Math.max(1, pl.jail - game.month - 1); }
function bribeOut(game, pid) { const pl = plOf(game, pid), c = bribeCost(game, pl); if (!jailed(game, pl) || pl.cash < c) return false; pl.cash -= c; pl.jail = game.month + 1; log(game, pid, 'free', { at: pl.port }, null, true, `The guard counted the silver twice. You walk out next month.`); return true; }
function escape(game, pid, preview) {
  const pl = plOf(game, pid); if (!jailed(game, pl) || preview) return true;
  const r = rng(0), p = .4; r.setState(game.rngState);
  if (r.chance(p)) { pl.jail = game.month + 1; log(game, pid, 'free', { at: pl.port }, p, true, 'Over the wall! You are free next month.'); }
  else { pl.jail = Math.min(pl.jail + 2, game.month + 7); log(game, pid, 'caught', { at: pl.port }, p, false, 'Caught at the wall. Two more months.'); }
  game.rngState = r.state(); return true;
}
function settleLot(game, port, lot, sold, bidders, results) { // the hammer has fallen (sold = { pid, via, price } or null): pay the seller, hand over the piece, tell everyone
    const seller = lot.owner && plOf(game, lot.owner), name = CAT[lot.k].name;
    for (const b of bidders) if (b.pid && b.via === 'self' && (!sold || sold.pid !== b.pid)) log(game, b.pid, 'auction', { port }, null, false, sold ? `Outbid for the ${name.toLowerCase()} in ${P[port].name}: it went for ${sold.price} taels` : `The ${name.toLowerCase()} in ${P[port].name} did not sell`);
    if (!sold) { if (seller) log(game, seller.id, 'auction', { port }, null, false, `No bid above your reserve for the ${name.toLowerCase()} in ${P[port].name}. It stays on offer.`); return; }
    if (seller) { const net = Math.round(sold.price * (1 - AUCTION_FEE)); seller.cash += net; seller.items = seller.items.filter(i => i.id !== lot.id);
      log(game, seller.id, 'auction', { port }, null, true, `Your ${name.toLowerCase()} sold in ${P[port].name} for ${sold.price} taels (${net} after the house's cut)`); }
    if (sold.pid) { const pl = plOf(game, sold.pid), { owner, reserve, consign: _c, ...clean } = lot; pl.items = pl.items || [];
      pl.items.push({ ...clean, at: sold.via === 'agent' ? port : null, consign: null, paid: sold.price, got: game.month }); // in person: you waited for the hammer, then sailed with it
      log(game, pl.id, 'auction', { port }, null, true, sold.via === 'agent' ? `Your agent in ${P[port].name} bought the ${name.toLowerCase()} for ${sold.price} taels (+${Math.round(sold.price * AGENT_CUT)} commission). It waits for you there.` : `You won the ${name.toLowerCase()} for ${sold.price} taels`); }
    results.push({ port, k: lot.k, name, price: sold.price, who: sold.via === 'self' ? sold.pid : null, agent: sold.via === 'agent', seller: lot.owner || null, contested: bidders.some(b => b.pid) });
}
// the hammer falls: at the end of the month every auction house sells to its best bid (second price plus a step)
function resolveAuctions(game, r) {
  const results = [], ports = new Set([...(game.bids || []).map(b => b.port)]);
  for (const pl of game.players) { for (const it of pl.items || []) if (it.consign && !it.pawn && it.at) ports.add(it.at); for (const p of Object.keys(pl.agents || {})) ports.add(p); }
  for (const port of ports) for (const lot of lotsFor(game, port).filter(l => !(game.liveDone || []).includes(l.id))) {
    const bidders = [];
    for (const b of (game.bids || []).filter(b => b.lot === lot.id)) bidders.push({ pid: b.pid, via: 'self', max: b.max });
    for (const pl of game.players) { const a = pl.agents && pl.agents[port]; if (!a || pl.id === lot.owner || bidders.some(b => b.pid === pl.id)) continue;
      const j = judge(lot, 'agent' + port, .9); if (j.genuine) { const max = Math.round(Math.min(a.budget / (1 + AGENT_CUT), (j.lo + j.hi) / 2 * .85) / 10) * 10; if (max >= lot.reserve) bidders.push({ pid: pl.id, via: 'agent', max }); } }
    const n = r.int(1, 3); for (let i = 0; i < n; i++) { const est = (r.chance(.75) ? itemValue(lot, port) : lot.claim * .9) * r.range(.55, 1); bidders.push({ pid: null, via: 'npc', max: Math.round(est * .9) }); }
    bidders.sort((a, b) => b.max - a.max);
    let sold = null;
    for (let i = 0; i < bidders.length; i++) {
      const w = bidders[i], second = bidders.slice(i + 1).find(x => x.pid !== w.pid), step = r50(lot.claim * .05);
      const price = Math.min(w.max, Math.max(lot.reserve, second ? second.max + step : lot.reserve)); if (price < lot.reserve || w.max < lot.reserve) break;
      if (w.pid) { const pl = plOf(game, w.pid), a = pl.agents && pl.agents[port];
        if (w.via === 'self') { if (pl.cash < price) continue; pl.cash -= price; }
        else { const c = Math.round(price * (1 + AGENT_CUT)); if (!a || a.budget < c) continue; a.budget -= c; } }
      sold = { ...w, price }; break;
    }
    settleLot(game, port, lot, sold, bidders, results);
  }
  const prev = game.auctions && game.auctions.m === game.month ? game.auctions.list : [];
  game.auctions = { m: game.month, list: [...prev, ...results] }; game.bids = []; game.taken = {}; game.liveDone = [];
}
// papers that come with a piece: they can be as false as the piece itself
const PAPERS = { receipt: "a dealer's receipt", temple: 'a temple inventory record', company: 'a Company certificate', imperial: 'a palace inventory seal' };
function papersOf(it) {
  const u = roll(it.id, 'pap'), k = roll(it.id, 'papk'), f = roll(it.id, 'papf');
  if (it.fake) { if (u > .75) return null; return { kind: k < .35 ? 'imperial' : k < .7 ? 'company' : k < .85 ? 'temple' : 'receipt', forged: f < .85 }; }
  if (u > .5) return null; return { kind: k < .1 ? 'imperial' : k < .35 ? 'company' : k < .65 ? 'temple' : 'receipt', forged: f < .12 };
}
// ---------- the live auction: the month's interesting lots are cried on the TV and bid for from the phones ----------
const COLLECTORS = ['a Hong merchant', 'the Dutch factor', 'a Parsee collector', "a daimyo's steward", 'an Armenian jeweller', 'a Jesuit father', 'a salt merchant from Yangzhou', 'an English nabob'];
const lotStep = lot => Math.max(50, r50(lot.claim * .05));
// which lots to cry live: those in ports where a merchant was this month, or where someone has a bid, an agent or a consignment
function startLive(game, present) {
  const want = new Set(Object.values(present)); for (const b of game.bids || []) want.add(b.port);
  for (const pl of game.players) { for (const it of pl.items || []) if (it.consign && !it.pawn && it.at) want.add(it.at); for (const p of Object.keys(pl.agents || {})) want.add(p); }
  const lots = []; for (const port of want) for (const lot of lotsFor(game, port)) lots.push({ port, lot });
  const score = x => (x.lot.owner ? 3 : 0) + (game.bids || []).filter(b => b.lot === x.lot.id).length * 2 + Object.values(present).filter(p => p === x.port).length;
  lots.sort((a, b) => score(b) - score(a)); const pick = lots.slice(0, 5); if (!pick.length) return null;
  const r = rng(0); r.setState(game.rngState);
  const queue = pick.map(({ port, lot }) => { const n = r.int(1, 3), npcs = [];
    for (let i = 0; i < n; i++) { const est = (r.chance(.75) ? itemValue(lot, port) : lot.claim * .9) * r.range(.55, 1); npcs.push({ name: r.pick(COLLECTORS), max: Math.round(est * .9 / 10) * 10 }); }
    return { port, lot, npcs }; });
  game.rngState = r.state();
  return { queue, i: 0, price: queue[0].lot.reserve, lead: null, last: 0, phase: 'open', present, results: [] };
}
// can this merchant bid this much here? in person with cash, or through an agent's budget
function liveCan(game, pid, amt) {
  const L = game.live, q = L.queue[L.i], pl = plOf(game, pid); if (!pl || q.lot.owner === pid) return null;
  if (L.present[pid] === q.port && pl.cash >= amt) return 'self';
  const a = pl.agents && pl.agents[q.port]; if (a && a.budget >= Math.round(amt * (1 + AGENT_CUT))) return 'agent';
  return null;
}
function liveBid(game, pid, amt, now) { const L = game.live, via = liveCan(game, pid, amt), next = L.lead ? L.price + lotStep(L.queue[L.i].lot) : L.price;
  if (!via || amt < next || (L.lead && L.lead.pid === pid)) return false; L.price = amt; L.lead = { pid, via }; L.last = now; return true; }
// the room bids by itself: sealed bids and agents act as proxies, collectors up to their limit
function liveProxy(game, now) {
  const L = game.live, q = L.queue[L.i], step = lotStep(q.lot), next = L.lead ? L.price + step : L.price, cands = [];
  for (const b of (game.bids || []).filter(b => b.lot === q.lot.id)) if (b.max >= next && liveCan(game, b.pid, next)) cands.push({ pid: b.pid, via: liveCan(game, b.pid, next) });
  for (const pl of game.players) { const a = pl.agents && pl.agents[q.port]; if (!a || pl.id === q.lot.owner || cands.some(c => c.pid === pl.id)) continue;
    const j = judge(q.lot, 'agent' + q.port, .9); if (j.genuine && (j.lo + j.hi) / 2 * .85 >= next && a.budget >= next * (1 + AGENT_CUT)) cands.push({ pid: pl.id, via: 'agent' }); }
  q.npcs.forEach((n, i) => { if (n.max >= next) cands.push({ pid: null, npc: i, via: 'npc' }); });
  const others = cands.filter(c => !(L.lead && ((c.pid && c.pid === L.lead.pid) || (c.npc != null && c.npc === L.lead.npc))));
  if (!others.length) return false; const c = others[Math.floor(Math.random() * others.length)];
  L.price = next; L.lead = c; L.last = now; return true;
}
// the hammer falls on the current lot; true when the whole sale is over
function liveHammer(game) {
  const L = game.live, q = L.queue[L.i], { lot, port } = q;
  let sold = null; if (L.lead && L.price >= lot.reserve) { sold = { ...L.lead, price: L.price };
    if (sold.pid) { const pl = plOf(game, sold.pid); if (sold.via === 'self') pl.cash -= sold.price; else pl.agents[port].budget -= Math.round(sold.price * (1 + AGENT_CUT)); } }
  const bidders = (game.bids || []).filter(b => b.lot === lot.id).map(b => ({ pid: b.pid, via: 'self' }));
  for (const pid of Object.keys(L.present)) if (L.present[pid] === port && !bidders.some(b => b.pid === pid) && L.bidders && L.bidders[lot.id + pid]) bidders.push({ pid, via: 'self' });
  const res = []; settleLot(game, port, lot, sold, bidders, res);
  if (sold && !sold.pid) res.length = 0, res.push({ port, k: lot.k, name: CAT[lot.k].name, price: sold.price, who: null, agent: false, seller: lot.owner || null, contested: true, npc: q.npcs[sold.npc] && q.npcs[sold.npc].name });
  L.results.push(...res.map(x => ({ ...x, live: true })));
  game.liveDone = [...(game.liveDone || []), lot.id]; game.bids = (game.bids || []).filter(b => b.lot !== lot.id);
  L.i++; if (L.i >= L.queue.length) { game.auctions = { m: game.month, list: L.results }; delete game.live; return true; }
  L.price = L.queue[L.i].lot.reserve; L.lead = null; L.last = 0; L.phase = 'open'; return false;
}
// pawned items the owner never fetched are sold by the lender
function expirePawns(game) { for (const pl of game.players) for (const it of (pl.items || []).slice()) if (it.pawn && game.month - it.pawn.m >= PAWN_MONTHS) { pl.items = pl.items.filter(i => i !== it); log(game, pl.id, 'curio', { at: it.at }, null, false, `${lender(it.at).name} sold your pawned ${CAT[it.k].name.toLowerCase()}`); } }
const itemsWith = pl => (pl.items || []).filter(i => !i.at);
const itemsWorth = pl => (pl.items || []).reduce((a, i) => a + (i.pawn ? Math.max(0, i.real - i.pawn.loan) : i.real), 0);

const api = { ITEMS: IT, CAT, FAKE, ITEM_SPACE, THIEVES, BANKS, lender, APPRAISE_FEE, AUCTION_FEE, AGENT_FEE, AGENT_CUT, hash, roll, backroomFor, lotsFor, itemValue, judge, merchantOffer, jailed, buyItem, stealItem, sellItem, consign, withdraw, bid, hireAgent, recallAgent, collect, bankAppraise, pawnOffer, pawn, redeem, redeemCost, bribeCost, bribeOut, escape, resolveAuctions, PAPERS, papersOf, startLive, liveCan, liveBid, liveProxy, liveHammer, lotStep, COLLECTORS, itemsWith, itemsWorth, activeEvent, hitChance, foesOf, QUAL, QBASE, startQual, qualPlace, qualRound, finishQual, JOBS, JOB, jobsFor, work, startMonth, battleRound, finishMonth, fleeChance, captainChoice, YARD, yard, repairCost, gunCost, payTavern, dealPrice, rng, GOODS, PORTS, SHIPS, CFG, G, P, S, newGame, buy, sell, buyGold, repair, buyGun, buyShip, payTribute, setSail, advance, travelMonths, canReach, cargoFree, cargoUsed, netWorth, factor, km };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TaipanEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
