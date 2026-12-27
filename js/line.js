'use strict';
/* ==========================================================================
   line.js – tuotantolinjat: koneiden kohdistus kuljettimeen ja tarkistukset

   Linjakoneet kohdistetaan kiinteän kiskon mukaan. rail = kiskon etäisyys
   koneen etureunasta (cm). Ellei käyttäjä ole antanut sitä, käytetään
   valmistajan mittaa tai sen puuttuessa symbolin kuljettimen paikkaa, joka on vain arvio.

   Laskut tehdään linjan omassa suunnassa: u kasvaa linjaa pitkin koneen
   vasemmalta oikealle ja v takaa eteen, olipa linja piirustuksessa missä
   asennossa tahansa.

   Linja päätellään aina sijainneista, eikä sitä tallenneta: samansuuntaiset
   koneet, joiden kiskot ovat samalla viivalla ja välit enintään LINE_GAP.
   ========================================================================== */

const LINE_GAP = 50;           // suurin väli, jolla koneet kuuluvat vielä samaan linjaan (cm)
const TOLERANCE = 1;           // tätä pienempiä eroja ei huomauteta (cm)

const flowOf = f => {
  const type = FURNITURE_TYPES[f.type];
  if (type.inline) return f.mirror ? 'left' : 'right';
  return type.machine && type.custom && f.flow !== 'none' ? f.flow : null;
};
const isInline = f => flowOf(f) !== null;
const railOf = f => clamp(f.rail ?? defaultRail(f), 0, f.h);
const nameOf = f => f.name || FURNITURE_TYPES[f.type].name;

/** Valmistajan ilmoittama kiskon mitta tai kuljettimen paikka symbolissa: track = [keskilinja osuutena syvyydestä, kiskojen väli]. */
function defaultRail(f) {
  const { rail, track } = FURNITURE_TYPES[f.type];
  if (rail !== undefined) return rail;
  const [at, gap] = track || [0.45, 0];
  return round1(f.h * (1 - at) - gap / 2);
}

/** Koneen paikka linjan suunnassa; v on kiinteän kiskon kohta. */
function linePlace(f, rot = f.rot) {
  const p = rotatePoint(f.x, f.y, -rot);
  return { u: p.x, v: p.y + f.h / 2 - railOf(f) };
}
function setLinePlace(f, u, v, rot = f.rot) {
  const p = rotatePoint(u, v - f.h / 2 + railOf(f), rot);
  f.x = n2(p.x); f.y = n2(p.y);
}
const sameTurn = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180) < 0.05;

/* ---------- Tarttuminen ---------- */

/**
 * Linjakoneen tarttuminen toiseen: ensisijaisesti kiinni koneen päähän, muuten
 * vain samalle kuljetinlinjalle. Palauttaa { x, y, d, to } tai null.
 */
function snapToLine(f, x, y) {
  if (!isInline(f)) return null;
  const reach = clamp(2 * SNAP_PX * pxSize(), 20, 80);
  const others = doc.furniture.filter(o => o.id !== f.id && isInline(o) && sameTurn(o.rot, f.rot))
    .map(o => ({ o, ...linePlace(o) }));
  const me = linePlace({ ...f, x, y });
  let best = null;
  const offer = (u, v, d, to) => {
    if (best && d >= best.d) return;
    const at = { ...f };
    setLinePlace(at, u, v);
    best = { x: at.x, y: at.y, d, to };
  };
  const near = others.filter(p => Math.abs(p.v - me.v) < reach);
  const taken = (u, v) => near.some(p => Math.abs(p.v - v) < TOLERANCE && Math.abs(p.u - u) < (p.o.w + f.w) / 2 - TOLERANCE);
  for (const p of near) for (const side of [-1, 1]) {
    const u = p.u + side * (p.o.w + f.w) / 2, d = Math.hypot(u - me.u, p.v - me.v);
    if (Math.abs(u - me.u) < reach && !taken(u, p.v)) offer(u, p.v, d, p.o);
  }
  if (best) return best;
  for (const p of near) {
    if (Math.abs(p.u - me.u) - (p.o.w + f.w) / 2 > LINE_GAP) continue;
    offer(snapToGrid(me.u - f.w / 2) + f.w / 2, p.v, Math.abs(p.v - me.v), p.o);
  }
  return best;
}

/** Kirjastosta tuotava kone ottaa linjan asennon ja kulkusuunnan. Palauttaa true, jos se tarttui. */
function joinLine(f, x, y) {
  if (!isInline(f)) return false;
  let best = null;
  for (const rot of new Set(doc.furniture.filter(isInline).map(o => o.rot))) {
    const s = snapToLine({ ...f, rot }, x, y);
    if (s && (!best || s.d < best.d)) best = { ...s, rot };
  }
  if (!best) return false;
  Object.assign(f, { x: best.x, y: best.y, rot: best.rot });
  const flow = flowOf(best.to);
  if (FURNITURE_TYPES[f.type].custom) f.flow = flow;
  else if (flow === 'left') f.mirror = true;
  else delete f.mirror;
  return true;
}

/* ---------- Linjat ---------- */

/** Kaikki vähintään kahden koneen linjat: [{ items, rot, v, from, to }], koneet vasemmalta oikealle. */
function findLines() {
  const rows = [];
  for (const f of doc.furniture) {
    if (!isInline(f)) continue;
    const near = rows.find(r => sameTurn(r.rot, f.rot) && Math.abs(r.v - linePlace(f, r.rot).v) < TOLERANCE);
    if (near) near.items.push(f);
    else rows.push({ rot: f.rot, v: linePlace(f).v, items: [f] });
  }
  const lines = [];
  for (const row of rows) {
    const placed = row.items.map(f => ({ f, u: linePlace(f, row.rot).u })).sort((a, b) => a.u - b.u);
    let line = null;
    for (const { f, u } of placed) {
      if (!line || u - f.w / 2 - line.to > LINE_GAP) {
        line = { rot: row.rot, v: row.v, items: [], from: u - f.w / 2, to: -Infinity, gaps: [] };
        lines.push(line);
      } else line.gaps.push(u - f.w / 2 - line.to);
      line.items.push(f);
      line.to = Math.max(line.to, u + f.w / 2);
    }
  }
  return lines.filter(l => l.items.length > 1);
}

/** Asettaa koneet peräkkäin samalle kiskolle. Linjan alkupään kone pysyy paikallaan. */
function packLine(items) {
  const rot = items[0].rot;
  const order = items.map(f => ({ f, ...linePlace(f, rot) }));
  if (flowOf(items[0]) === 'left') order.reverse();
  const step = flowOf(items[0]) === 'left' ? -1 : 1;
  let edge = order[0].u - step * order[0].f.w / 2;
  for (const { f } of order) {
    f.rot = rot;
    setLinePlace(f, edge + step * f.w / 2, order[0].v);
    edge += step * f.w;
  }
}

/** Tekee valituista koneista linjan niiden nykyisessä järjestyksessä. */
function alignLine(items) {
  const rot = items[0].rot;
  packLine([...items].sort((a, b) => linePlace(a, rot).u - linePlace(b, rot).u));
  commit();
}

/** Muuttaa koneen mittoja niin, että se pysyy linjassaan ja yhtenäinen linja pysyy yhtenäisenä. */
function keepLine(f, fn) {
  const line = isInline(f) && findLines().find(l => l.items.includes(f));
  const before = line && linePlace(f);
  fn();
  if (!line) return;
  setLinePlace(f, before.u, before.v);
  if (line.gaps.every(g => Math.abs(g) < TOLERANCE)) packLine(line.items);
}

/* ---------- Tarkistukset ---------- */

/** Kuljetinkorkeuden säätöalue millimetreinä [pienin, suurin], tai null jos sitä ei tiedetä. */
const levelOf = f => FURNITURE_TYPES[f.type].level || (f.details?.level ? [f.details.level, f.details.level] : null);

function inspectLine(line) {
  const { items } = line, issues = [], notes = [];
  line.length = line.to - line.from;
  line.gaps.forEach((gap, i) => {
    const pair = `${nameOf(items[i])} – ${nameOf(items[i + 1])}`;
    if (gap <= -TOLERANCE) issues.push(`Päällekkäin ${decimal(-gap)} cm: ${pair}`);
    else if (gap >= TOLERANCE) notes.push(`Väli ${decimal(gap)} cm: ${pair}`);
  });
  if (new Set(items.map(flowOf)).size > 1) {
    const right = items.filter(f => flowOf(f) === 'right'), left = items.filter(f => flowOf(f) === 'left');
    issues.push(`Levy kulkee eri suuntaan: ${(right.length < left.length ? right : left).map(nameOf).join(', ')}`);
  }
  const known = items.filter(levelOf);
  if (known.length) {
    const highest = known.reduce((a, b) => (levelOf(b)[0] > levelOf(a)[0] ? b : a));
    const lowest = known.reduce((a, b) => (levelOf(b)[1] < levelOf(a)[1] ? b : a));
    line.level = [levelOf(highest)[0], levelOf(lowest)[1]];
    if (line.level[0] > line.level[1]) {
      issues.push(`Kuljetinkorkeudet eivät kohtaa: ${nameOf(lowest)} enintään ${line.level[1]} mm, ${nameOf(highest)} vähintään ${line.level[0]} mm`);
      line.level = null;
    }
  }
  const unknown = items.length - known.length;
  if (unknown) notes.push(`Kuljetinkorkeus ei ole tiedossa: ${unknown} / ${items.length} konetta.`);
  return Object.assign(line, { issues, notes });
}

/** Kohteen pohja kuperina monikulmioina. */
function footprint(f) {
  const place = pts => pts.map(([x, y]) => {
    const r = rotatePoint(x - f.w / 2, y - f.h / 2, f.rot);
    return { x: f.x + r.x, y: f.y + r.y };
  });
  const rect = (x0, y0, x1, y1) => place([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  if (f.shape === 'round') {
    return [place(Array.from({ length: 24 }, (_, i) => [f.w / 2 * (1 + Math.cos(i * Math.PI / 12)), f.h / 2 * (1 + Math.sin(i * Math.PI / 12))]))];
  }
  if (f.shape !== 'L') return [rect(0, 0, f.w, f.h)];
  const n = notchOf(f), back = f.corner[0] === 'b', left = f.corner[1] === 'l';
  return [back ? rect(0, n.h, f.w, f.h) : rect(0, 0, f.w, f.h - n.h), left ? rect(n.w, 0, f.w, f.h) : rect(0, 0, f.w - n.w, f.h)];
}

/** Ovatko kuperat monikulmiot päällekkäin enemmän kuin toleranssin verran (erottavan akselin menetelmä). */
function polygonsOverlap(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], L = dist(p.x, p.y, q.x, q.y);
      if (L < 0.01) continue;
      const nx = (q.y - p.y) / L, ny = (p.x - q.x) / L;
      const range = pts => { const d = pts.map(o => o.x * nx + o.y * ny); return [Math.min(...d), Math.max(...d)]; };
      const [a0, a1] = range(a), [b0, b1] = range(b);
      if (Math.min(a1, b1) - Math.max(a0, b0) <= TOLERANCE) return false;
    }
  }
  return true;
}

/** Huoltotilan kaistat koneen sivuilla: [[sivu, monikulmio]]. */
function serviceStrips(f) {
  const s = serviceOf(f), x = f.w / 2, y = f.h / 2;
  const strip = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([px, py]) => {
    const r = rotatePoint(px, py, f.rot);
    return { x: f.x + r.x, y: f.y + r.y };
  });
  return [
    ['front', strip(-x - s.left, y, x + s.right, y + s.front)], ['back', strip(-x - s.left, -y - s.back, x + s.right, -y)],
    ['left', strip(-x - s.left, -y, -x, y)], ['right', strip(x, -y, x + s.right, y)]
  ].filter(([side]) => s[side] > 0);
}

// Matot, lattiamerkinnät ja tuolit eivät estä huoltoa.
const SEATS = new Set(['chair', ...TRESTON_GROUPS.find(([name]) => name === 'Tuolit')[1]]);
const blocksService = f => !FURNITURE_TYPES[f.type].floor && f.type !== 'rug' && !SEATS.has(f.type);
/** Koneet, jotka valmistaja on tarkoittanut kiinni toisiinsa. */
const joined = (a, b) => [[a, b], [b, a]].some(([p, q]) => FURNITURE_TYPES[p.type].joins?.includes(q.type));

let checksCache = { rev: -1 };
/** Linjat ja huomiot koko suunnitelmasta: { lines, service: Map(id → [teksti]), list: [{ text, ids }] }. */
function checks() {
  if (checksCache.rev === docRev) return checksCache;
  const lines = findLines().map(inspectLine), service = new Map(), list = [];
  for (const line of lines) for (const text of line.issues) list.push({ text, ids: line.items.map(f => f.id) });
  const machines = doc.furniture.filter(f => FURNITURE_TYPES[f.type].machine && Object.values(serviceOf(f)).some(v => v > 0));
  if (machines.length) {
    const things = doc.furniture.filter(blocksService).map(f => ({ f, name: nameOf(f), r: Math.hypot(f.w, f.h) / 2, parts: footprint(f) }));
    const walls = geometry().wallShapes.map(s => s.points);
    for (const m of machines) {
      const found = [], s = serviceOf(m);
      // Kaukana olevat karsitaan ensin pelkän etäisyyden perusteella.
      const reach = Math.hypot(m.w / 2 + Math.max(s.left, s.right), m.h / 2 + Math.max(s.front, s.back));
      const near = things.filter(t => t.f !== m && Math.hypot(t.f.x - m.x, t.f.y - m.y) < reach + t.r && !joined(m, t.f));
      for (const [side, strip] of serviceStrips(m)) {
        const names = near.filter(t => t.parts.some(p => polygonsOverlap(strip, p))).map(t => t.name);
        if (walls.some(w => polygonsOverlap(strip, w))) names.push('seinä');
        if (names.length) found.push(`${SERVICE_SIDES[side]} ${[...new Set(names)].join(', ')}`);
      }
      if (!found.length) continue;
      service.set(m.id, found);
      list.push({ text: `${nameOf(m)}, huoltotilassa: ${found.join('; ').replace(/^./, c => c.toLowerCase())}`, ids: [m.id] });
    }
  }
  checksCache = { rev: docRev, lines, service, list };
  return checksCache;
}

const lineOf = f => checks().lines.find(l => l.items.some(o => o.id === f.id));

/** Valitun koneen linja piirtoalueella: kiskoviiva ja kokonaispituus. */
function lineOverlay(line, px, theme) {
  const at = (u, v) => rotatePoint(u, v, line.rot);
  const a = at(line.from, line.v), b = at(line.to, line.v);
  const back = Math.min(...line.items.map(f => linePlace(f, line.rot).v + railOf(f) - f.h));
  const c = at((line.from + line.to) / 2, back - 50 * px);
  return `<g pointer-events="none"><path d="M${n2(a.x)} ${n2(a.y)}L${n2(b.x)} ${n2(b.y)}" fill="none" stroke="${ACCENT}" stroke-width="${n2(2 * px)}" stroke-dasharray="${n2(8 * px)} ${n2(5 * px)}"/>` +
    label(c.x, c.y, `Linja ${formatLength(line.length)}`, 13 * px, ACCENT, theme, { rot: uprightAngle(line.rot), weight: 600 }) + '</g>';
}
