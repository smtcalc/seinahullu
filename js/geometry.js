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
    if (m1 && m2) continue;
    const d = wallDir(orig), L = wallLength(wall);
    for (const op of base.openings.filter(o => o.wallId === orig.id)) {
      const live = doc.openings.find(o => o.id === op.id);
      const p = projectToSegment(orig.x1 + d.x * op.pos, orig.y1 + d.y * op.pos, wall.x1, wall.y1, wall.x2, wall.y2);
      live.pos = clampOpening(p.t * L, op.width, L);
    }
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

/** Seinän huoneiden puoleiset sisämitat: [{ length, side, face }]. */
function innerSides(wall) {
  return geometry().faces.flatMap(face =>
    face.sides.filter(s => s.walls.has(wall.id)).map(side => ({ face, side, length: side.length })));
}
