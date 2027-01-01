'use strict';
/* ==========================================================================
   geometry.js – seinäverkon laskenta

   Seinien keskilinjoista muodostetaan tasoverkko: seinät katkaistaan
   risteyksissä, ja verkon silmukat ovat huoneita. Samat kulmapisteet
   antavat sekä seinien jiiratut kulmat että huoneiden sisäpinnat, joten
   pinta-ala on todellinen lattia-ala seinien sisäpinnasta mitattuna.
   ========================================================================== */

const JOIN_EPS = 0.5;        // näin lähellä (cm) olevat päätepisteet ovat sama liitos

/* ---------- Perusgeometria ---------- */

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const wallLength = w => dist(w.x1, w.y1, w.x2, w.y2);
const wallDir = w => {
  const L = wallLength(w) || 1;
  return { x: (w.x2 - w.x1) / L, y: (w.y2 - w.y1) / L };
};
/** Kulma asteina 0–360 vastapäivään, 0° = oikealle. */
const angleOf = (x1, y1, x2, y2) => {
  const deg = Math.round(Math.atan2(y1 - y2, x2 - x1) * 1800 / Math.PI) / 10;
  return (deg + 360) % 360;
};

function rotatePoint(x, y, deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: x * c - y * s, y: x * s + y * c };
}

/** Pisteen projektio janalle: t (0–1), lähin piste ja etäisyys. */
function projectToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  const x = x1 + dx * t, y = y1 + dy * t;
  return { t, x, y, d: dist(px, py, x, y) };
}

/** Kahden suoran leikkauspiste (piste + suunta), tai null jos yhdensuuntaiset. */
function lineIntersection(p, d, q, e) {
  const cross = d.x * e.y - d.y * e.x;
  if (Math.abs(cross) < 1e-6) return null;
  const s = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / cross;
  return { x: p.x + d.x * s, y: p.y + d.y * s };
}

/** Monikulman etumerkillinen pinta-ala. */
function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/* ---------- Seinäverkko ---------- */

/**
 * Rakentaa seinistä verkon. Palauttaa:
 *   wallShapes [{ wallId, points }]  seinien täytettävät monikulmiot
 *   faces      [{ poly, holes, area, sides, center }]  suljetut alueet
 *   outlines   [{ sides, closed }]   rakennusten ulkokehät
 *   corners    [{x,y}]               seinäpintojen kulmat (mittajanan tarttuminen)
 */
function buildGeometry(walls) {
  /* 1. Solmut ja seinien katkaisukohdat */
  const nodes = [];
  const nodeAt = (x, y) => {
    let i = nodes.findIndex(n => dist(n.x, n.y, x, y) <= JOIN_EPS);
    if (i < 0) i = nodes.push({ x, y, out: [] }) - 1;
    return i;
  };
  walls.forEach(w => { nodeAt(w.x1, w.y1); nodeAt(w.x2, w.y2); });

  const cuts = walls.map(() => [0, 1]);
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const a = walls[i], b = walls[j];
      const touchCut = (list, seg, x, y) => {
        const p = projectToSegment(x, y, seg.x1, seg.y1, seg.x2, seg.y2);
        if (p.d <= JOIN_EPS) { list.push(p.t); return true; }
        return false;
      };
      // Jokainen neljästä tarkistuksesta on tehtävä, siksi | eikä ||.
      const touching = touchCut(cuts[i], a, b.x1, b.y1) | touchCut(cuts[i], a, b.x2, b.y2) |
                       touchCut(cuts[j], b, a.x1, a.y1) | touchCut(cuts[j], b, a.x2, a.y2);
      if (touching) continue;
      const da = { x: a.x2 - a.x1, y: a.y2 - a.y1 }, db = { x: b.x2 - b.x1, y: b.y2 - b.y1 };
      const cross = da.x * db.y - da.y * db.x;
      if (Math.abs(cross) < 1e-6) continue;
      const t = ((b.x1 - a.x1) * db.y - (b.y1 - a.y1) * db.x) / cross;
      const u = ((b.x1 - a.x1) * da.y - (b.y1 - a.y1) * da.x) / cross;
      if (t > 0 && t < 1 && u > 0 && u < 1) { cuts[i].push(t); cuts[j].push(u); }
    }
  }

  /* 2. Särmät. Päällekkäisistä seinistä jää voimaan paksuin. */
  const edges = [], edgeByKey = new Map();
  walls.forEach((w, i) => {
    const ts = cuts[i].sort((p, q) => p - q);
    let prev = nodeAt(w.x1, w.y1);
    for (const t of ts.slice(1)) {
      const n = nodeAt(w.x1 + (w.x2 - w.x1) * t, w.y1 + (w.y2 - w.y1) * t);
      if (n === prev) continue;
      const key = Math.min(n, prev) + ':' + Math.max(n, prev);
      const old = edgeByKey.get(key);
      const edge = { a: prev, b: n, half: w.thickness / 2, wallId: w.id };
      if (!old) { edgeByKey.set(key, edge); edges.push(edge); }
      else if (old.half < edge.half) Object.assign(old, edge);
      prev = n;
    }
  });

  /* 3. Puolisärmät: särmä k → 2k (a→b) ja 2k+1 (b→a). Vastapari on h ^ 1. */
  const half = [];
  for (const e of edges) {
    for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
      const A = nodes[from], B = nodes[to], L = dist(A.x, A.y, B.x, B.y);
      const d = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
      const h = half.push({
        from, to, d, L, half: e.half, wallId: e.wallId,
        n: { x: -d.y * e.half, y: d.x * e.half },   // siirtymä keskilinjalta pinnalle
        angle: Math.atan2(d.y, d.x), next: -1, start: null, end: null
      }) - 1;
      A.out.push(h);
    }
  }
  for (const node of nodes) {
    node.out.sort((p, q) => half[p].angle - half[q].angle);
    node.out.forEach((h, i) => {
      half[h ^ 1].next = node.out[(i + node.out.length - 1) % node.out.length];
    });
  }

  /* 4. Kulmapisteet jokaisessa solmussa peräkkäisten puolisärmien välillä */
  const patches = [];
  const cornerPoints = (e, f, v) => {
    const p = { x: v.x + e.n.x, y: v.y + e.n.y }, q = { x: v.x + f.n.x, y: v.y + f.n.y };
    const cross = e.d.x * f.d.y - e.d.y * f.d.x, dot = e.d.x * f.d.x + e.d.y * f.d.y;
    if (Math.abs(cross) < 0.01) {
      // Suora jatkos (yksi piste, tai askel jos paksuus vaihtuu) tai seinän vapaa pää.
      return dot > 0 && Math.abs(e.half - f.half) < 0.01 ? [p] : [p, q];
    }
    const c = lineIntersection(p, e.d, q, f.d);
    if (cross < 0 && dist(c.x, c.y, v.x, v.y) > 3 * Math.max(e.half, f.half)) {
      patches.push({ wallId: e.wallId, points: [v, p, q] });    // terävä ulkokulma viistetään
      return [p, q];
    }
    return [c];
  };
  half.forEach(e => {
    const f = half[e.next];
    e.corner = cornerPoints(e, f, nodes[e.to]);
    e.end = e.corner[0];
    f.start = e.corner[e.corner.length - 1];
  });

  /* 5. Seinien muodot */
  const wallShapes = edges.map((e, k) => {
    const l = half[2 * k], r = half[2 * k + 1];
    return { wallId: e.wallId, points: [l.start, l.end, nodes[e.b], r.start, r.end, nodes[e.a]] };
  }).concat(patches);

  /* 6. Silmukat → huoneet ja ulkokehät */
  const component = nodes.map((_, i) => i);
  const root = i => { while (component[i] !== i) i = component[i]; return i; };
  edges.forEach(e => { component[root(e.a)] = root(e.b); });

  const seen = new Set(), faces = [], outlines = [];
  half.forEach((_, first) => {
    if (seen.has(first)) return;
    const loop = [];
    for (let h = first; !seen.has(h); h = half[h].next) { seen.add(h); loop.push(half[h]); }
    const face = {
      axis: loop.map(e => nodes[e.from]),
      poly: loop.flatMap(e => e.corner),
      sides: collectSides(loop),
      comp: root(loop[0].from), holes: []
    };
    (signedArea(face.axis) > 1 ? faces : outlines).push(face);
  });

  /* 7. Huoneen sisällä olevat erilliset seinät ja rakenteet vähennetään alasta */
  for (const o of outlines) {
    o.closed = faces.some(f => f.comp === o.comp);
    const p = o.axis[0];
    const host = faces
      .filter(f => f.comp !== o.comp && pointInPolygon(p.x, p.y, f.axis))
      .sort((a, b) => signedArea(a.axis) - signedArea(b.axis))[0];
    if (host) host.holes.push(o.poly);
  }
  for (const f of faces) {
    f.area = Math.max(0, signedArea(f.poly) - f.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0));
    f.center = labelPoint(f);
  }
  return { wallShapes, faces, outlines, corners: half.flatMap(e => e.corner) };
}

/** Yhdistää silmukan samansuuntaiset peräkkäiset pinnat yhdeksi mitattavaksi sivuksi. */
function collectSides(loop) {
  const sides = [];
  const joins = (a, b) => dist(a.q.x, a.q.y, b.p.x, b.p.y) < 0.1 && a.d.x * b.d.x + a.d.y * b.d.y > 0.9999;
  const merge = (a, b) => { a.q = b.q; b.walls.forEach(w => a.walls.add(w)); };
  for (const e of loop) {
    if (dist(e.start.x, e.start.y, e.end.x, e.end.y) < 0.01) continue;   // paksuuden vaihtumiskohta ei ole oma sivunsa
    const side = { p: e.start, q: e.end, d: e.d, walls: new Set([e.wallId]) };
    const last = sides[sides.length - 1];
    if (last && joins(last, side)) merge(last, side); else sides.push(side);
  }
  if (sides.length > 1 && joins(sides[sides.length - 1], sides[0])) {
    const first = sides.shift();
    merge(sides[sides.length - 1], first);
  }
  sides.forEach(s => { s.length = dist(s.p.x, s.p.y, s.q.x, s.q.y); });
  return sides;
}

/** Paikka tekstille: painopiste, tai alueen sisältä haettu piste jos muoto on kulmikas. */
function labelPoint(face) {
  const inside = (x, y) => pointInPolygon(x, y, face.poly) && !face.holes.some(h => pointInPolygon(x, y, h));
  let cx = 0, cy = 0;
  const A = signedArea(face.poly) || 1;
  face.poly.forEach((a, i) => {
    const b = face.poly[(i + 1) % face.poly.length], k = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * k; cy += (a.y + b.y) * k;
  });
  cx /= 6 * A; cy /= 6 * A;
  if (inside(cx, cy)) return { x: cx, y: cy };

  // Koveran huoneen painopiste voi olla ulkona: haetaan pisteverkosta seinistä kauimmainen.
  const xs = face.poly.map(p => p.x), ys = face.poly.map(p => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  let best = { x: cx, y: cy, d: -1 };
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const x = x0 + w * i / 16, y = y0 + h * j / 16;
    if (!inside(x, y)) continue;
    const d = Math.min(...face.sides.map(s => projectToSegment(x, y, s.p.x, s.p.y, s.q.x, s.q.y).d));
    if (d > best.d) best = { x, y, d };
  }
  return best;
}

/* ---------- Välimuisti ---------- */

let geometryCache = { key: null, value: null };

function geometry() {
  if (geometryCache.key !== docRev) geometryCache = { key: docRev, value: buildGeometry(doc.walls) };
  return geometryCache.value;
}

/** Suljettu alue, jonka sisällä piste on. */
function faceAt(x, y) {
  return geometry().faces.find(f =>
    pointInPolygon(x, y, f.poly) && !f.holes.some(h => pointInPolygon(x, y, h))) || null;
}

/** Parveke tunnistetaan huoneen nimestä, esimerkiksi "Parveke" tai "Lasitettu parveke". */
const isBalcony = room => !!room && /parveke/i.test(room.name);
const roomOf = face => doc.rooms.find(r => faceAt(r.x, r.y) === face);

/** Huonealat yhteensä. Parvekkeet lasketaan erikseen, koska ne eivät kuulu asunnon pinta-alaan. */
function areaTotals() {
  const sum = { rooms: 0, balconies: 0 };
  for (const f of geometry().faces) sum[isBalcony(roomOf(f)) ? 'balconies' : 'rooms'] += f.area;
  return sum;
}

/* ---------- Seinien siirtäminen niin, että liitokset pysyvät kiinni ---------- */

/** Onko seinä kiinni jossain muussa seinässä, joko kulmasta tai T-liitoksella. */
function hasJoints(wall) {
  const endTouches = (a, b) => [[a.x1, a.y1], [a.x2, a.y2]].some(([x, y]) =>
    projectToSegment(x, y, b.x1, b.y1, b.x2, b.y2).d <= JOIN_EPS);
  return doc.walls.some(o => o !== wall && (endTouches(wall, o) || endTouches(o, wall)));
}

/**
 * Selvittää, mitkä seinien päät liikkuvat mukana, kun annettuja päitä
 * siirretään suuntaan dir. Suuntaa vastaan kohtisuorat seinät siirtyvät
 * kokonaisina ja samansuuntaiset venyvät, joten suorat kulmat säilyvät.
 * Pää merkitään merkkijonona "seinänTunnus|1" tai "seinänTunnus|2".
 */
function linkedEnds(startEnds, dir) {
  const moved = new Set(), queue = [...startEnds];
  const across = w => { const d = wallDir(w); return Math.abs(d.x * dir.x + d.y * dir.y) < 0.02; };
  while (queue.length) {
    const ref = queue.pop();
    if (moved.has(ref)) continue;
    moved.add(ref);
    const [id, n] = ref.split('|'), wall = wallById(id);
    const px = wall['x' + n], py = wall['y' + n];
    const rigid = across(wall);
    if (rigid) queue.push(id + '|1', id + '|2');
    for (const o of doc.walls) {
      if (o === wall) continue;
      for (const m of ['1', '2']) {
        const x = o['x' + m], y = o['y' + m];
        const same = dist(x, y, px, py) <= JOIN_EPS;
        const onWall = rigid && projectToSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2).d <= JOIN_EPS;
        if (same || onWall) queue.push(o.id + '|' + m);
      }
      if (across(o) && projectToSegment(px, py, o.x1, o.y1, o.x2, o.y2).d <= JOIN_EPS) {
        queue.push(o.id + '|1', o.id + '|2');
      }
    }
  }
  return moved;
}

/** Pisteessä olevat seinien päät (kulman raahaus). */
function endsAt(x, y) {
  const refs = [];
  for (const w of doc.walls) for (const n of ['1', '2']) {
    if (dist(w['x' + n], w['y' + n], x, y) <= JOIN_EPS) refs.push(w.id + '|' + n);
  }
  return refs;
}

/**
 * Siirtää seinien päitä lähtötilanteesta (base = seinät ja aukot ennen siirtoa).
 * Ovet ja ikkunat pysyvät paikallaan, kun niiden seinä venyy.
 */
function moveEnds(refs, dx, dy, base) {
  for (const orig of base.walls) {
    const wall = wallById(orig.id);
    const m1 = refs.has(orig.id + '|1'), m2 = refs.has(orig.id + '|2');
    if (!wall || (!m1 && !m2)) continue;
    wall.x1 = orig.x1 + (m1 ? dx : 0); wall.y1 = orig.y1 + (m1 ? dy : 0);
    wall.x2 = orig.x2 + (m2 ? dx : 0); wall.y2 = orig.y2 + (m2 ? dy : 0);
    if (!(m1 && m2)) keepOpenings(orig, wall, base);
  }
}

/** Pitää seinän ovet ja ikkunat paikallaan, kun seinän päät ovat siirtyneet. */
function keepOpenings(orig, wall, base) {
  const d = wallDir(orig), L = wallLength(wall);
  for (const op of base.openings.filter(o => o.wallId === orig.id)) {
    const live = doc.openings.find(o => o.id === op.id);
    const p = projectToSegment(orig.x1 + d.x * op.pos, orig.y1 + d.y * op.pos, wall.x1, wall.y1, wall.x2, wall.y2);
    live.pos = clampOpening(p.t * L, op.width, L);
  }
}

const wallBase = () => ({ walls: doc.walls.map(w => ({ ...w })), openings: doc.openings.map(o => ({ ...o })) });

/** Pitää aukon kokonaan seinän sisällä. */
const clampOpening = (pos, width, length) =>
  width >= length ? length / 2 : clamp(pos, width / 2, length - width / 2);

/** Muuttaa seinän pituutta loppupäästä; viereiset seinät seuraavat. */
function setWallLength(wall, length) {
  const d = wallDir(wall), delta = length - wallLength(wall);
  moveEnds(linkedEnds([wall.id + '|2'], d), d.x * delta, d.y * delta, wallBase());
}

/** Seinän eri puolilla olevat huoneet: { 1: [alue], '-1': [alue] }. 1 = seinän suunnasta katsoen oikealla. */
function wallRooms(wall) {
  const d = wallDir(wall), rooms = { 1: [], '-1': [] };
  for (const { face, side } of innerSides(wall)) {
    const list = rooms[side.d.x * d.x + side.d.y * d.y > 0 ? 1 : -1];
    if (!list.includes(face)) list.push(face);
  }
  return rooms;
}

/**
 * Muuttaa seinän paksuutta. keep = puoli (1 tai -1), jonka pinta pysyy paikallaan, 0 = muutos jaetaan tasan.
 * Jos huone on vain toisella puolella, sen sisämitta säilyy aina.
 */
function setWallThickness(wall, thickness, keep = 0) {
  const rooms = wallRooms(wall), base = wallBase();
  const side = rooms[1].length && !rooms[-1].length ? 1 : rooms[-1].length && !rooms[1].length ? -1 : keep;
  const k = -side * (thickness - wall.thickness) / 2;
  const d = wallDir(wall), from = { ...wall };
  /* Huoneen nimi ei saa jäädä paksunevan seinän alle, koska huone tunnistetaan sen paikasta. */
  for (const r of doc.rooms) {
    const x = r.x - from.x1, y = r.y - from.y1, along = x * d.x + y * d.y, off = d.x * y - d.y * x;
    const s = Math.sign(off), short = s * k + thickness / 2 + 5 - Math.abs(off);
    if (short > 0 && along > -thickness && along < wallLength(from) + thickness && rooms[s]?.includes(faceAt(r.x, r.y))) {
      r.x -= d.y * s * short; r.y += d.x * s * short;
    }
  }
  wall.thickness = thickness;
  if (Math.abs(k) < 1e-6) return;

  const line = { x: wall.x1 - d.y * k, y: wall.y1 + d.x * k };      // siirretty keskilinja
  const on = (w, p) => projectToSegment(p.x, p.y, w.x1, w.y1, w.x2, w.y2).d <= JOIN_EPS;
  const parallel = w => { const e = wallDir(w); return Math.abs(d.x * e.y - d.y * e.x) < 0.02; };
  const meet = w => lineIntersection(line, d, { x: w.x1, y: w.y1 }, wallDir(w));
  const endAt = (w, p) => ['1', '2'].find(n => dist(w['x' + n], w['y' + n], p.x, p.y) <= JOIN_EPS);
  const setEnd = (w, n, p) => { w['x' + n] = p.x; w['y' + n] = p.y; };
  const others = doc.walls.filter(w => w !== wall && wallLength(w) > JOIN_EPS), links = [];
  const corners = [{ x: from.x1, y: from.y1 }, { x: from.x2, y: from.y2 }];

  /* Kesken seinää liittyvät väliseinät venyvät tai lyhenevät omassa suunnassaan. */
  const middle = others.filter(w => !parallel(w)).flatMap(w => ['1', '2'].map(n => ({ w, n, p: { x: w['x' + n], y: w['y' + n] } })))
    .filter(({ p }) => on(from, p) && !corners.some(c => dist(c.x, c.y, p.x, p.y) <= JOIN_EPS));
  const moves = middle.map(({ w, n }) => ({ w, n, p: meet(w) }));

  /* Seinän päät. Samalla linjalla jatkuva seinä pysyy paikallaan, jotta sen huoneiden mitat eivät muutu. */
  corners.forEach((c, i) => {
    const touching = others.filter(w => on(w, c)), cross = touching.filter(w => !parallel(w));
    const p = cross.length ? meet(cross[0]) : { x: c.x - d.y * k, y: c.y + d.x * k };
    const ending = cross.filter(w => endAt(w, c));
    if (!touching.some(parallel)) ending.forEach(w => moves.push({ w, n: endAt(w, c), p }));
    else if (!cross.some(w => on(w, p))) {
      if (ending.length) moves.push({ w: ending[0], n: endAt(ending[0], c), p });
      else links.push({ id: newId('w'), x1: c.x, y1: c.y, x2: p.x, y2: p.y, thickness: Math.min(thickness, ...touching.map(w => w.thickness)) });
    }
    moves.push({ w: wall, n: String(i + 1), p });
  });
  moves.forEach(({ w, n, p }) => setEnd(w, n, p));
  for (const w of new Set(moves.map(m => m.w))) keepOpenings(base.walls.find(o => o.id === w.id), w, base);

  const gone = new Set(doc.walls.filter(w => wallLength(w) <= JOIN_EPS).map(w => w.id));     // turhaksi jäänyt liitospala
  doc.walls = doc.walls.filter(w => !gone.has(w.id)).concat(links);
  doc.openings = doc.openings.filter(o => !gone.has(o.wallId));
}

/** Seinän huoneiden puoleiset sisämitat: [{ length, side, face }]. */
function innerSides(wall) {
  return geometry().faces.flatMap(face =>
    face.sides.filter(s => s.walls.has(wall.id)).map(side => ({ face, side, length: side.length })));
}

/* ---------- Seinät huoneen sisäpinnoista ----------
   Sisämittoina piirretty ketju on huoneen näkyvä seinäpinta. Keskilinja saadaan
   siirtämällä pintaa puolen paksuuden verran ulospäin ja jatkamalla kulmat yhteen. */

/** Huoneen puoli ketjusta: 1 = piirtosuunnasta katsoen oikealla, -1 = vasemmalla. Suoralle viivalle valmis seinä ratkaisee. */
function roomSide(points, walls) {
  const area = signedArea(points);
  if (Math.abs(area) > 1) return Math.sign(area);
  return !wallBehind(points[0], points[1], 1, walls) && wallBehind(points[0], points[1], -1, walls) ? -1 : 1;
}

/** Valmis seinä, jonka pintaa pitkin sisäpinta a–b kulkee: { wall, off }, off = etäisyys keskilinjaan. */
function wallBehind(a, b, side, walls) {
  const d = wallDir({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }), L = dist(a.x, a.y, b.x, b.y);
  let best = null, most = 1;
  for (const wall of walls) {
    const ends = [[wall.x1, wall.y1], [wall.x2, wall.y2]].map(([x, y]) => ({
      along: (x - a.x) * d.x + (y - a.y) * d.y, off: ((x - a.x) * d.y - (y - a.y) * d.x) * side }));
    if (ends.some(e => Math.abs(e.off - wall.thickness / 2) > JOIN_EPS)) continue;
    const shared = Math.min(L, Math.max(ends[0].along, ends[1].along)) - Math.max(0, Math.min(ends[0].along, ends[1].along));
    if (shared > most) { most = shared; best = { wall, off: (ends[0].off + ends[1].off) / 2 }; }
  }
  return best;
}

/** Seinät, joiden rungossa piste on. Päihin lasketaan puoli paksuutta, jotta rakennuksen ulkokulmakin osuu. */
const wallsTouching = (p, walls) => walls.filter(w => {
  const d = wallDir(w), t = w.thickness / 2 + JOIN_EPS, x = p.x - w.x1, y = p.y - w.y1, along = x * d.x + y * d.y;
  return Math.abs(x * d.y - y * d.x) <= t && along >= -t && along <= wallLength(w) + t;
});

/**
 * Muuttaa sisäpinnan kulmapisteet seiniksi [{ x1, y1, x2, y2, thickness }].
 * thickness[i] on pisteestä i alkavan seinän paksuus. Valmiin seinän pintaa pitkin
 * kulkeva osuus käyttää sitä seinää, ja avoimen ketjun päät jatketaan kiinni valmiisiin seiniin.
 */
function wallsFromFaces(points, thickness, side, closed, walls) {
  const segs = [], links = [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (dist(a.x, a.y, b.x, b.y) <= JOIN_EPS) continue;
    const d = wallDir({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }), host = wallBehind(a, b, side, walls);
    const t = host ? host.wall.thickness : thickness[i], off = (host ? host.off : t / 2) * side;
    segs.push({ b, d, t, host: host?.wall, p: { x: a.x + d.y * off, y: a.y - d.x * off }, q: { x: b.x + d.y * off, y: b.y - d.x * off } });
  }
  if (!segs.length) return [];

  segs.forEach((s, i) => {
    const u = segs[i + 1] || (closed && segs.length > 2 ? segs[0] : null);
    if (!u) return;
    const c = lineIntersection(s.p, s.d, u.p, u.d), ahead = s.d.x * u.d.x + s.d.y * u.d.y > 0;
    if (c && !(ahead && dist(c.x, c.y, s.b.x, s.b.y) > 3 * Math.max(s.t, u.t))) { s.q = c; u.p = c; }
    else if (dist(s.q.x, s.q.y, u.p.x, u.p.y) <= JOIN_EPS) u.p = s.q;
    else links.push({ p: s.q, q: u.p, t: Math.min(s.t, u.t) });     // paksuus vaihtuu suoralla: keskilinjat yhdistetään
  });

  if (!closed) {
    const last = segs[segs.length - 1];
    for (const [s, key, point] of [[segs[0], 'p', points[0]], [last, 'q', last.b]]) {
      let best = null;
      for (const w of wallsTouching(point, walls)) {
        const e = wallDir(w);
        if (w === s.host || Math.abs(s.d.x * e.y - s.d.y * e.x) < 0.05) continue;
        const c = lineIntersection(s.p, s.d, { x: w.x1, y: w.y1 }, e), on = projectToSegment(c.x, c.y, w.x1, w.y1, w.x2, w.y2);
        if (on.d <= s.t / 2 + w.thickness && (!best || on.d < best.on.d)) best = { c, on, w };
      }
      if (!best) continue;
      s[key] = best.c;
      if (best.on.d > JOIN_EPS) links.push({ p: { x: best.on.x, y: best.on.y }, q: best.c, t: best.w.thickness });
    }
  }

  /* Valmiiden seinien kanssa päällekkäiset osuudet jätetään pois. */
  return [...segs, ...links].flatMap(({ p, q, t }) => {
    const L = dist(p.x, p.y, q.x, q.y), d = wallDir({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
    let free = [[0, L]];
    for (const w of walls) {
      if (w.thickness < t - 0.01) continue;
      const ends = [[w.x1, w.y1], [w.x2, w.y2]].map(([x, y]) => ({ along: (x - p.x) * d.x + (y - p.y) * d.y, off: (x - p.x) * d.y - (y - p.y) * d.x }));
      if (ends.some(e => Math.abs(e.off) > JOIN_EPS)) continue;
      const from = Math.min(ends[0].along, ends[1].along), to = Math.max(ends[0].along, ends[1].along);
      free = free.flatMap(([a, b]) => [[a, Math.min(b, from)], [Math.max(a, to), b]].filter(([m, n]) => n - m > JOIN_EPS));
    }
    return free.map(([a, b]) => ({ x1: p.x + d.x * a, y1: p.y + d.y * a, x2: p.x + d.x * b, y2: p.y + d.y * b, thickness: t }));
  });
}
