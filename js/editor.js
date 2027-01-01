'use strict';
/* ==========================================================================
   editor.js – piirtoalue: näkymä, tarttuminen, työkalut, hiiri ja näppäimistö
   ========================================================================== */

const board = document.getElementById('board');
const gridLayer = document.getElementById('layer-grid');
const sceneLayer = document.getElementById('layer-scene');
const overlayLayer = document.getElementById('layer-overlay');

const view = { x: -100, y: -100, zoom: 1 };      // vasen yläkulma (cm) ja px/cm
const ZOOM_MIN = 0.05, ZOOM_MAX = 8, SNAP_PX = 12;

let tool = 'select';           // select | wall | room | text | dim | line | place
let placing = null;            // { kind: 'openings'|'furniture', type, preset }, preset = Omat-kirjaston kohde; kun tool = 'place'
let gesture = null;            // meneillään oleva raahaus
let draft = null;              // keskeneräinen seinä tai mittajana
let typedLength = '';          // seinää piirtäessä näppäilty pituus
let pointer = null;            // viimeisin osoittimen paikka { x, y, shift, alt } (cm)
let spaceDown = false;
let clipboard = null;
const touches = new Map();     // aktiiviset sormet nipistyszoomia varten

/* ---------- Näkymä ---------- */

const pxSize = () => 1 / view.zoom;

function eventPoint(e) {
  const r = board.getBoundingClientRect();
  return { x: view.x + (e.clientX - r.left) / view.zoom, y: view.y + (e.clientY - r.top) / view.zoom };
}

function zoomAt(factor, cx, cy) {
  const z = clamp(view.zoom * factor, ZOOM_MIN, ZOOM_MAX);
  view.x = cx - (cx - view.x) * view.zoom / z;
  view.y = cy - (cy - view.y) * view.zoom / z;
  view.zoom = z;
  requestRender();
}

/** Kelluvien paneelien peittämä leveys piirtoalueen reunoissa (px). Puhelimella paneelit eivät kellu. */
function panelInsets() {
  if (matchMedia('(max-width: 800px)').matches) return { left: 0, right: 0, top: 0 };
  const edge = board.getBoundingClientRect().left;
  const cards = [document.getElementById('tools'), document.getElementById('library')].filter(n => n.childElementCount);
  const left = Math.max(...cards.map(n => n.getBoundingClientRect().right)) - edge;
  const panel = document.getElementById('properties');
  const open = selection.length ? prefs.propsOpen : prefs.roomsOpen && geometry().faces.length > 0;
  // Kiinni oleva Huoneet-kortti vie tilaa vain yläreunasta.
  return { left, right: open ? panel.offsetWidth + 12 : 0, top: !open && geometry().faces.length ? 40 : 0 };
}

/** Paneelien väliin jäävän näkyvän alueen keskipiste (cm). */
function visibleCenter() {
  const { left, right } = panelInsets();
  return { x: view.x + (left + board.clientWidth - right) / 2 / view.zoom, y: view.y + board.clientHeight / 2 / view.zoom };
}

function zoomCenter(factor) {
  const c = visibleCenter();
  zoomAt(factor, c.x, c.y);
}

let panFrame = 0;
/** Liu'uttaa näkymää sivusuunnassa; uusi hiiritoiminto keskeyttää liikkeen. */
function glideX(targetX) {
  cancelAnimationFrame(panFrame);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { view.x = targetX; requestRender(); return; }
  const from = view.x, t0 = performance.now();
  const step = now => {
    const t = clamp((now - t0) / 180, 0, 1);
    view.x = from + (targetX - from) * (1 - (1 - t) ** 3);
    requestRender();
    if (t < 1) panFrame = requestAnimationFrame(step);
  };
  panFrame = requestAnimationFrame(step);
}

/** Siirtää näkymää, jos ainoa valittu kohde jäi ominaisuuspaneelin alle. */
function revealSelection() {
  setTimeout(() => {                   // paneeli on ehtinyt päivittyä
    const found = selection.length === 1 && findItem(selection[0]);
    if (!found || gesture || !panelInsets().right) return;
    const panel = document.getElementById('properties').getBoundingClientRect(), r = board.getBoundingClientRect();
    const pts = itemPoints(found.kind, found.item);
    const xs = pts.map(p => (p.x - view.x) * view.zoom + r.left), ys = pts.map(p => (p.y - view.y) * view.zoom + r.top);
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    if (middle < panel.left || Math.min(...ys) > panel.bottom || Math.max(...ys) < panel.top) return;
    glideX(view.x + (Math.min(Math.max(...xs), middle + 200) + 24 - panel.left) / view.zoom);
  }, 20);
}

/** Sovittaa piirustuksen näkyviin. Tyhjällä pohjalla näytetään noin 10 metrin alue. */
function zoomToFit() {
  const W = board.clientWidth, H = board.clientHeight;
  if (!W || !H) return;
  cancelAnimationFrame(panFrame);
  const b = docBounds() || { x: 0, y: 0, w: 1000, h: 700 };
  const pad = Math.min(60, W * 0.08), { left, right, top } = panelInsets(), free = Math.max(120, W - left - right);
  view.zoom = clamp(Math.min((free - 2 * pad) / Math.max(b.w, 50), (H - top - 2 * pad) / Math.max(b.h, 50)), ZOOM_MIN, 2.5);
  view.x = b.x + b.w / 2 - (left + free / 2) / view.zoom;
  view.y = b.y + b.h / 2 - (H + top) / 2 / view.zoom;
  requestRender();
}

/* ---------- Piirto (enintään kerran ruudunpäivityksessä) ---------- */

let renderQueued = false, renderedKey = '';

function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

function render() {
  const theme = THEMES[prefs.theme] || THEMES.light, px = pxSize();
  const W = board.clientWidth, H = board.clientHeight;
  board.setAttribute('viewBox', `${view.x} ${view.y} ${W * px} ${H * px}`);
  gridLayer.innerHTML = prefs.showGrid ? renderGrid(view.x, view.y, W * px, H * px, px, theme, 'g-') : '';

  // Itse piirustus rakennetaan uudelleen vain, kun jokin siihen vaikuttava muuttuu.
  const key = [docRev, view.zoom, JSON.stringify(prefs)].join('|');
  if (key !== renderedKey) {
    renderedKey = key;
    sceneLayer.innerHTML = renderScene({ px, theme, layers: prefs, editing: true });
  }
  overlayLayer.innerHTML = renderOverlay(px, theme);
  board.dataset.cursor = spaceDown || gesture?.type === 'pan' ? 'pan' : tool === 'select' ? 'select' : 'draw';
  updateStatus();
}

/* ---------- Valinnan kehys, kahvat ja esikatselut ---------- */

function handleSvg(name, x, y, px, round = false) {
  const s = 5 * px;
  return `<rect data-handle="${name}" x="${n2(x - s)}" y="${n2(y - s)}" width="${n2(2 * s)}" height="${n2(2 * s)}" ` +
    `rx="${round ? n2(s) : n2(1.5 * px)}" fill="#fff" stroke="${ACCENT}" stroke-width="${n2(1.6 * px)}"/>` +
    `<circle data-handle="${name}" cx="${n2(x)}" cy="${n2(y)}" r="${n2(11 * px)}" fill="transparent"/>`;
}

/** Kahvat yksittäiselle valitulle kohteelle: [{ name, x, y, round }]. */
function handlesFor({ kind, item }) {
  if (kind === 'walls') return [
    { name: 'end1', x: item.x1, y: item.y1, round: true }, { name: 'end2', x: item.x2, y: item.y2, round: true }];
  if (kind === 'lines') return [
    { name: 'end1', x: item.x1, y: item.y1, round: true }, { name: 'end2', x: item.x2, y: item.y2, round: true }];
  if (kind === 'dims') {
    const g = dimensionLine(item);
    return [{ name: 'end1', x: item.x1, y: item.y1, round: true }, { name: 'end2', x: item.x2, y: item.y2, round: true },
      { name: 'offset', x: g.x1 + g.ux * g.L * 0.25, y: g.y1 + g.uy * g.L * 0.25 }];
  }
  if (kind === 'furniture') {
    const at = (name, lx, ly, round) => {
      const p = rotatePoint(lx, ly, item.rot);
      return { name, x: item.x + p.x, y: item.y + p.y, round };
    };
    const list = [];
    for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) {
      if (!sx && !sy) continue;
      // Kapeilta kalusteilta jätetään sivukahvat pois, etteivät ne peitä kulmia.
      if (!sx && item.w * view.zoom < 44 || !sy && item.h * view.zoom < 44) continue;
      list.push(at(`size:${sx}:${sy}`, sx * item.w / 2, sy * item.h / 2));
    }
    list.push(at('rotate', 0, -item.h / 2 - 26 * pxSize(), true));
    return list;
  }
  return [];
}

function renderOverlay(px, theme) {
  const out = [], stroke = `fill="none" stroke="${ACCENT}" stroke-width="${n2(1.6 * px)}"`;

  /* Valitut kohteet */
  const found = selection.map(findItem).filter(Boolean);
  for (const { kind, item } of found) {
    if (kind === 'walls') {
      geometry().wallShapes.filter(s => s.wallId === item.id).forEach(s =>
        out.push(`<path d="${pathOf(s.points)}" fill="${ACCENT}" fill-opacity=".75"/>`));
    } else {
      out.push(`<path d="${pathOf(itemPoints(kind, item))}" ${stroke}/>`);
    }
  }
  if (found.length && tool === 'select') {
    const line = lineOf(found[0].item);
    if (line && found.every(s => line.items.includes(s.item))) out.push(lineOverlay(line, px, theme));
  }
  if (found.length === 1 && tool === 'select') {
    const hs = handlesFor(found[0]);
    const r = hs.find(h => h.name === 'rotate');
    if (r) {
      const f = found[0].item, p = rotatePoint(0, -f.h / 2, f.rot);
      out.push(`<path d="M${n2(f.x + p.x)} ${n2(f.y + p.y)}L${n2(r.x)} ${n2(r.y)}" ${stroke}/>`);
    }
    hs.forEach(h => out.push(handleSvg(h.name, h.x, h.y, px, h.round)));
    if (found[0].kind !== 'dims' && gesture?.type === 'end') out.push(measurePill(found[0].item, px));
  }

  /* Valintakehys */
  if (gesture?.type === 'marquee') {
    const { start: a, now: b } = gesture;
    out.push(`<rect x="${n2(Math.min(a.x, b.x))}" y="${n2(Math.min(a.y, b.y))}" width="${n2(Math.abs(b.x - a.x))}" ` +
      `height="${n2(Math.abs(b.y - a.y))}" fill="${ACCENT}" fill-opacity=".08" stroke="${ACCENT}" stroke-width="${n2(px)}"/>`);
  }

  /* Työkalujen esikatselut */
  if (draft) {
    if (draft.kind === 'walls') {
      if (draft.points) {              // sisäpinta ohuena viivana, seinän runko sen ulkopuolella
        const { points, thickness, side, closed } = pendingFaces();
        if (points.length > 1) {
          const shapes = buildGeometry(wallsFromFaces(points, thickness, side, closed, doc.walls)).wallShapes;
          out.push(`<path d="${shapes.map(s => pathOf(s.points)).join('')}" fill="${ACCENT}" fill-opacity=".45"/>`,
            `<path d="M${points.map(q => `${n2(q.x)} ${n2(q.y)}`).join('L')}${closed ? 'Z' : ''}" ${stroke}/>`);
        }
      } else {
        out.push(`<path d="M${n2(draft.x1)} ${n2(draft.y1)}L${n2(draft.x2)} ${n2(draft.y2)}" stroke="${ACCENT}" ` +
          `stroke-opacity=".55" stroke-width="${prefs.wallThickness}" stroke-linecap="butt"/>`);
      }
      out.push(`<circle cx="${n2(draft.x1)}" cy="${n2(draft.y1)}" r="${n2(4 * px)}" fill="#fff" ${stroke.replace('fill="none"', '')}/>`);
    } else if (draft.kind === 'lines') {
      out.push(`<g opacity=".75">${floorLineSvg({ ...newLine(draft), id: 'draft' })}</g>`);
    } else {
      out.push(dimensionSvg({ ...draft, id: 'draft', offset: 0 }, 13 * px, px, theme));
    }
    out.push(measurePill(draft, px));
  }
  if (pointer && !gesture && ['wall', 'dim', 'line'].includes(tool)) {
    const s = draft ? { x: draft.x2, y: draft.y2 } : tool === 'wall' && innerMode() ? snapFace(pointer, pointer) : snapPoint(pointer, pointer, { corners: tool !== 'wall' });
    out.push(`<circle cx="${n2(s.x)}" cy="${n2(s.y)}" r="${n2(5 * px)}" fill="${ACCENT}" fill-opacity=".25" stroke="${ACCENT}" stroke-width="${n2(1.5 * px)}"/>`);
  }
  if (pointer && tool === 'room') {
    const face = faceAt(pointer.x, pointer.y);
    if (face) out.push(`<path d="${pathOf(face.poly)}${face.holes.map(pathOf).join('')}" fill="${ACCENT}" fill-opacity=".14" fill-rule="evenodd"/>`);
  }
  if (pointer && tool === 'place') {
    const ghost = makePlacement(pointer);
    if (ghost && placing.kind === 'openings') {
      out.push(`<g opacity=".8">${openingSvg(ghost, wallById(ghost.wallId), theme)}</g>`);
    } else if (ghost) {
      out.push(`<g opacity=".7" fill="${ghost.color}" stroke="${ACCENT}" stroke-width="1.4" transform="translate(${n2(ghost.x)} ${n2(ghost.y)}) rotate(${n2(ghost.rot)}) translate(${n2(-ghost.w / 2)} ${n2(-ghost.h / 2)})">` +
        symbolSvg(ghost) + '</g>');
    }
  }
  return out.join('');
}

/** Tumma mittalappu viivan vieressä: pituus ja kulma. */
function measurePill(l, px) {
  const L = dist(l.x1, l.y1, l.x2, l.y2);
  const text = typedLength && draft
    ? `${typedLength} ${doc.settings.unit}  ↵`
    : `${formatLength(L)}   ${String(angleOf(l.x1, l.y1, l.x2, l.y2)).replace('.', ',')}°`;
  const w = (text.length * 7.6 + 18) * px, h = 26 * px, up = 34 * px;
  const steep = Math.abs(l.y2 - l.y1) > Math.abs(l.x2 - l.x1);
  const x = (l.x1 + l.x2) / 2 + (steep ? w / 2 + 18 * px : 0), y = (l.y1 + l.y2) / 2 - (steep ? 0 : up);
  return `<g pointer-events="none"><rect x="${n2(x - w / 2)}" y="${n2(y - h / 2)}" width="${n2(w)}" height="${n2(h)}" rx="${n2(5 * px)}" fill="#20262e"/>` +
    `<text x="${n2(x)}" y="${n2(y)}" dy=".35em" text-anchor="middle" font-size="${n2(13.5 * px)}" font-weight="600" fill="#ffd21f" xml:space="preserve">${esc(text)}</text></g>`;
}

/* ---------- Tarttuminen ---------- */

const snapToGrid = v => { const g = doc.settings.grid; return Math.round(v / g) * g; };

/**
 * Tarttuva piste. Järjestys: seinien päätepisteet, seinän keskilinja, ruudukko.
 * mod: { alt } ohittaa tarttumisen. skip = seinät ja viivat, joihin ei tartuta.
 * corners: tartutaan seinäpintojen kulmiin ja lattiaviivojen päihin, ei keskilinjaan.
 */
function snapPoint(p, mod = {}, { skip = null, corners = false } = {}) {
  if (mod.alt) return { x: round1(p.x), y: round1(p.y) };
  const reach = SNAP_PX * pxSize();
  const walls = doc.walls.filter(w => !skip || !skip.has(w.id));
  const points = walls.flatMap(w => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]);
  if (corners) {
    points.push(...geometry().corners);
    for (const l of doc.lines) if (!skip || !skip.has(l.id)) points.push({ x: l.x1, y: l.y1 }, { x: l.x2, y: l.y2 });
  }
  let best = null, bestD = reach;
  for (const q of points) {
    const d = dist(p.x, p.y, q.x, q.y);
    if (d < bestD) { best = q; bestD = d; }
  }
  if (best) return { x: best.x, y: best.y };

  const g = { x: snapToGrid(p.x), y: snapToGrid(p.y) };
  if (!corners) {
    const wall = nearestWall(p, reach * 0.6, walls);
    if (wall) {
      const q = projectToSegment(g.x, g.y, wall.x1, wall.y1, wall.x2, wall.y2);
      return { x: q.x, y: q.y };
    }
  }
  return g;
}

/** Lähin seinä, jonka runko on enintään margin cm:n päässä pisteestä. */
function nearestWall(p, margin, walls = doc.walls) {
  let best = null, bestD = Infinity;
  for (const w of walls) {
    const d = projectToSegment(p.x, p.y, w.x1, w.y1, w.x2, w.y2).d;
    if (d <= w.thickness / 2 + margin && d < bestD) { best = w; bestD = d; }
  }
  return best;
}

/** Viivan loppupiste; Shift lukitsee suunnan 45 asteen välein. */
function snapLineEnd(start, p, mod, options) {
  if (!mod.shift) return snapPoint(p, mod, options);
  const { corners } = options || {};
  const a = Math.round(Math.atan2(p.y - start.y, p.x - start.x) / (Math.PI / 4)) * Math.PI / 4;
  const dir = { x: Math.round(Math.cos(a) * 1e6) / 1e6, y: Math.round(Math.sin(a) * 1e6) / 1e6 };
  const along = Math.max(0, (p.x - start.x) * dir.x + (p.y - start.y) * dir.y);
  const raw = { x: start.x + dir.x * along, y: start.y + dir.y * along };
  if (mod.alt) return raw;
  // Osuuko lukittu suunta toisen seinän keskilinjaan?
  const wall = !corners && nearestWall(raw, SNAP_PX * pxSize() * 0.6);
  const hit = wall && lineIntersection(start, dir, { x: wall.x1, y: wall.y1 }, wallDir(wall));
  if (hit && dist(hit.x, hit.y, raw.x, raw.y) < wall.thickness + SNAP_PX * pxSize() &&
      dist(hit.x, hit.y, start.x, start.y) > 1) return hit;
  // Muuten pyöristetään ruudukkoon niin, että suunta säilyy.
  const k = Math.abs(dir.x) > 0.5
    ? (snapToGrid(raw.x) - start.x) / dir.x : (snapToGrid(raw.y) - start.y) / dir.y;
  return { x: start.x + dir.x * Math.max(0, k), y: start.y + dir.y * Math.max(0, k) };
}

/**
 * Tarttuva piste sisäpinnalla: pintojen kulmat, sitten x ja y erikseen seinäpintoihin ja
 * ketjun aiempiin kulmiin, muuten ruudukko. start = edellinen kulma, josta ruudut lasketaan.
 */
function snapFace(p, mod = {}, start = null) {
  if (start && mod.shift) {            // suunta lukittu 45 asteen välein
    const a = Math.round(Math.atan2(p.y - start.y, p.x - start.x) / (Math.PI / 4)), dx = Math.round(Math.cos(a * Math.PI / 4)), dy = Math.round(Math.sin(a * Math.PI / 4));
    const k = Math.hypot(dx, dy), along = Math.max(0, ((p.x - start.x) * dx + (p.y - start.y) * dy) / k);
    const raw = { x: start.x + dx / k * along, y: start.y + dy / k * along };
    if (mod.alt) return raw;
    if (dx && dy) { const L = snapToGrid(along); return { x: start.x + dx / k * L, y: start.y + dy / k * L }; }
    const s = snapFace(raw, {}, start);
    return dx ? { x: s.x, y: start.y } : { x: start.x, y: s.y };
  }
  if (mod.alt) return { x: round1(p.x), y: round1(p.y) };
  const reach = SNAP_PX * pxSize(), chain = draft?.points || [];
  let best = null, bestD = reach;
  for (const q of [...chain, ...geometry().corners]) {
    const d = dist(p.x, p.y, q.x, q.y);
    if (d < bestD) { best = q; bestD = d; }
  }
  if (best) return { x: best.x, y: best.y };

  const xs = chain.map(q => q.x), ys = chain.map(q => q.y), slanted = [];
  for (const w of doc.walls) {
    const t = w.thickness / 2, upright = Math.abs(w.x1 - w.x2) < 0.5, level = Math.abs(w.y1 - w.y2) < 0.5;
    if (!upright && !level) slanted.push(w);
    else if (projectToSegment(p.x, p.y, w.x1, w.y1, w.x2, w.y2).d > t + reach) continue;
    else if (upright) xs.push(w.x1 - t, w.x1 + t);
    else ys.push(w.y1 - t, w.y1 + t);
  }
  const fit = (v, lines, from) => {
    const near = lines.filter(l => Math.abs(l - v) < reach * 0.7).sort((a, b) => Math.abs(a - v) - Math.abs(b - v));
    return near.length ? near[0] : from + snapToGrid(v - from);
  };
  const q = { x: fit(p.x, xs, start ? start.x : 0), y: fit(p.y, ys, start ? start.y : 0) };
  const wall = nearestWall(p, reach * 0.6, slanted);
  if (!wall) return q;
  const d = wallDir(wall), t = wall.thickness / 2 * (d.x * (p.y - wall.y1) - d.y * (p.x - wall.x1) < 0 ? -1 : 1);
  const face = { x: wall.x1 - d.y * t, y: wall.y1 + d.x * t };
  const straight = start && (q.y === start.y ? { x: 1, y: 0 } : q.x === start.x ? { x: 0, y: 1 } : null);
  const along = (p.x - face.x) * d.x + (p.y - face.y) * d.y;
  return straight && lineIntersection(start, straight, face, d) || { x: face.x + d.x * along, y: face.y + d.y * along };
}

/** Kaluste tarttuu seinien pintoihin ja toisten kalusteiden reunoihin, muuten ruudukkoon. */
function snapFurniture(f, x, y, mod = {}) {
  if (mod.alt) return { x: round1(x), y: round1(y) };
  const own = FURNITURE_TYPES[f.type];
  if (own.pallet) {                       // lava asettuu lähimmän lavapaikan keskelle
    let best = null, bestD = Math.max(25, 2 * SNAP_PX * pxSize());
    for (const o of doc.furniture) {
      if (!FURNITURE_TYPES[o.type].slots) continue;
      for (const c of slotCenters(o.w, o.h)) {
        const r = rotatePoint(c.x, c.y, o.rot), d = dist(x, y, o.x + r.x, o.y + r.y);
        if (d < bestD) { best = { x: o.x + r.x, y: o.y + r.y }; bestD = d; }
      }
    }
    if (best) return best;
  }
  const onLine = snapToLine(f, x, y);
  if (onLine) return { x: onLine.x, y: onLine.y };
  if (f.rot % 90 !== 0) return { x: snapToGrid(x), y: snapToGrid(y) };
  const turned = f.rot % 180 !== 0, hw = (turned ? f.h : f.w) / 2, hh = (turned ? f.w : f.h) / 2;
  const reach = SNAP_PX * pxSize(), xs = [], ys = [];
  const near = (a0, a1, b0, b1) => a0 < b1 + reach && a1 > b0 - reach;

  for (const w of doc.walls) {
    const t = w.thickness / 2;
    const [wx0, wx1, wy0, wy1] = [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)];
    if (wx1 - wx0 < 0.5 && near(y - hh, y + hh, wy0, wy1)) xs.push(w.x1 - t, w.x1 + t);
    if (wy1 - wy0 < 0.5 && near(x - hw, x + hw, wx0, wx1)) ys.push(w.y1 - t, w.y1 + t);
  }
  for (const o of doc.furniture) {
    if (o.id === f.id || o.type === 'rug' || f.type === 'rug' || !FURNITURE_TYPES[o.type].floor !== !own.floor || o.rot % 90 !== 0) continue;
    const t = o.rot % 180 !== 0, ow = (t ? o.h : o.w) / 2, oh = (t ? o.w : o.h) / 2;
    if (near(y - hh, y + hh, o.y - oh, o.y + oh)) xs.push(o.x - ow, o.x + ow);
    if (near(x - hw, x + hw, o.x - ow, o.x + ow)) ys.push(o.y - oh, o.y + oh);
  }
  const fit = (center, half, lines) => {
    let best = null, bestD = reach;
    for (const l of lines) for (const c of [l - half, l + half]) {
      if (Math.abs(c - center) < bestD) { best = c; bestD = Math.abs(c - center); }
    }
    return best ?? snapToGrid(center - half) + half;
  };
  return { x: fit(x, hw, xs), y: fit(y, hh, ys) };
}

/* ---------- Työkalut ---------- */

function setTool(next, placement = null) {
  if (draft || gesture) cancelGesture();
  tool = next;
  placing = placement;
  if (next !== 'select') selection = [];
  requestRender();
  refreshUi();
}

/** Peruuttaa keskeneräisen piirron tai raahauksen. Sisämittaketjusta jäävät voimaan jo osoitetut seinät. */
function cancelGesture() {
  const chain = draft?.points?.length > 1 ? draft : null;
  if (gesture && gesture.restore) { doc = JSON.parse(gesture.restore); docRev++; }
  gesture = null;
  draft = null;
  typedLength = '';
  if (chain) commitFaces(chain, false);
  requestRender();
}

/** Uusi ovi/ikkuna tai kaluste osoittimen kohdalle, tai null jos paikka ei kelpaa. */
function makePlacement(p) {
  if (placing.kind === 'openings') {
    const wall = nearestWall(p, 30 * pxSize());
    if (!wall) return null;
    const type = OPENING_TYPES[placing.type], q = snapOnWall(wall, p, type.width, p);
    // Ovi avautuu sille puolelle seinää, jolla osoitin on.
    const d = wallDir(wall), side = d.x * (p.y - wall.y1) - d.y * (p.x - wall.x1);
    return { id: 'ghost', type: placing.type, wallId: wall.id, pos: q, width: type.width, flipX: false, flipY: side < 0 };
  }
  const type = FURNITURE_TYPES[placing.type];
  const f = { id: 'ghost', type: placing.type, name: type.caption ? '' : type.name, w: type.w, h: type.h, rot: 0, color: type.color, x: 0, y: 0, ...type.defaults };
  if (type.models) f.code = type.initial;
  if (placing.preset) {
    delete f.code;
    Object.assign(f, ownFields(placing.preset));
  }
  if (!p.alt && joinLine(f, p.x, p.y)) return f;
  return Object.assign(f, snapFurniture(f, p.x, p.y, p));
}

/** Aukon paikka seinällä: tarttuu ruudukkoon seinän alusta mitattuna. */
function snapOnWall(wall, p, width, mod = {}) {
  const L = wallLength(wall), t = projectToSegment(p.x, p.y, wall.x1, wall.y1, wall.x2, wall.y2).t * L;
  const g = doc.settings.grid;
  const edge = t - width / 2;
  return clampOpening(mod.alt ? round1(t) : Math.round(edge / g) * g + width / 2, width, L);
}

function placeItem(p) {
  const item = makePlacement(p);
  if (!item) {
    toast('Pudota ovi tai ikkuna seinän päälle.');
    return;
  }
  if (placing.kind === 'openings' && wallLength(wallById(item.wallId)) < item.width) {
    toast(`Seinä on liian lyhyt: aukko on ${formatLength(item.width)} leveä.`);
    return;
  }
  const blank = placing.kind === 'furniture' && !placing.preset && FURNITURE_TYPES[placing.type].custom;
  item.id = newId(placing.kind === 'openings' ? 'o' : 'f');
  doc[placing.kind].push(item);
  setTool('select');
  selection = [item.id];
  if (blank) focusField('name');         // tyhjälle pohjalle annetaan heti nimi
  commit();
  revealSelection();
}

function addRoom(p) {
  const face = faceAt(p.x, p.y);
  if (!face) {
    toast('Klikkaa seinien rajaamaa suljettua aluetta. Tarkista, että seinien päät kohtaavat.');
    return;
  }
  let room = doc.rooms.find(r => faceAt(r.x, r.y) === face);
  if (!room) {
    room = { id: newId('r'), name: 'Huone', x: round1(face.center.x), y: round1(face.center.y), color: ROOM_COLORS[doc.rooms.length % ROOM_COLORS.length] };
    doc.rooms.push(room);
  }
  setTool('select');
  selection = [room.id];
  commit();
  focusField('name');
  revealSelection();
}

function addText(p) {
  const text = { id: newId('t'), x: round1(p.x), y: round1(p.y), text: 'Muistiinpano', size: 18 };
  doc.texts.push(text);
  setTool('select');
  selection = [text.id];
  commit();
  focusField('text');
  revealSelection();
}

/* ---------- Seinän ja mittajanan piirtäminen ----------
   Kaksi tapaa: paina ja vedä (yksi seinä) tai klikkaa piste kerrallaan
   (ketju jatkuu, kunnes painetaan Esc tai se kohtaa valmiin seinän). */

/** Uusi lattiaviiva luonnoksesta nykyisellä viivatyylillä. */
const newLine = ({ x1, y1, x2, y2 }) => ({
  id: newId('l'), x1, y1, x2, y2, width: prefs.lineStyle === 'hazard' ? 10 : 7.5, color: MARK_YELLOW, style: prefs.lineStyle
});

/** Piirretäänkö seinät huoneen sisäpintaa vai keskilinjaa pitkin. */
const innerMode = () => prefs.wallMeasure !== 'center';

/** Keskeneräinen sisäpinta osoittimeen asti. closed = viimeinen seinä palaa alkuun. */
function pendingFaces({ points, thickness, side, x2, y2 } = draft) {
  const last = points[points.length - 1], first = points[0];
  const pts = [...points];
  const closed = points.length > 2 && dist(x2, y2, first.x, first.y) <= JOIN_EPS;
  if (!closed && dist(x2, y2, last.x, last.y) > JOIN_EPS) pts.push({ x: x2, y: y2 });
  return { points: pts, thickness: [...thickness, prefs.wallThickness], closed,
    side: pts.length < 2 ? 1 : !closed && side || roomSide(pts, doc.walls) };
}

/** Kirjaa sisäpinnan seininä. Koko ketju on yksi kumottava muutos. */
function commitFaces({ points, thickness, side }, closed) {
  const s = !closed && side || roomSide(points, doc.walls);
  for (const w of wallsFromFaces(points, thickness, s, closed, doc.walls)) doc.walls.push({ id: newId('w'), ...w });
  commit();
}

/** Hyväksyy sisäpinnan seuraavan kulman. Ketju päättyy alkuunsa tai valmiin seinän pintaan. */
function finishFace(keepGoing) {
  const { points, first, x1, y1, x2, y2 } = draft, end = { x: x2, y: y2 };
  const back = dist(x2, y2, first.x, first.y) <= JOIN_EPS;
  if (back && points.length < 3) return false;
  typedLength = '';
  draft.thickness.push(prefs.wallThickness);
  if (!back) points.push(end);
  // Valmiin seinän pintaa pitkin kuljettaessa ketju ei katkea.
  const follows = [1, -1].some(s => wallBehind({ x: x1, y: y1 }, end, s, doc.walls));
  if (back || !keepGoing || (!follows && wallsTouching(end, doc.walls).length)) {
    const chain = draft;
    draft = null;
    commitFaces(chain, back);
  } else {
    Object.assign(draft, { x1: x2, y1: y2, chain: true });
    requestRender();
    refreshUi();
  }
  return true;
}

/** Kumoa kesken piirron: poistaa viimeisen kulman. */
function undoFacePoint() {
  const { points, thickness } = draft;
  typedLength = '';
  if (points.length < 2) { cancelGesture(); refreshUi(); return; }
  points.pop();
  thickness.pop();
  const last = points[points.length - 1];
  draft.x1 = last.x; draft.y1 = last.y;
  if (pointer) updateDraft(pointer); else { draft.x2 = last.x; draft.y2 = last.y; }
  requestRender();
  refreshUi();
}

/** Vaihtaa, kummalle puolelle piirrettyä pintaa seinän runko tulee. */
function flipFaces() {
  if (!draft?.points) { toast('Aloita ensin seinä. Puolen voi vaihtaa piirtämisen aikana.'); return; }
  draft.side = -pendingFaces().side;
  requestRender();
}

function startDraft(p) {
  if (tool === 'wall' && innerMode()) {
    const s = snapFace(p, p);
    draft = { kind: 'walls', x1: s.x, y1: s.y, x2: s.x, y2: s.y, chain: false, first: s, points: [s], thickness: [], side: 0 };
    return;
  }
  const s = snapPoint(p, p, { corners: tool !== 'wall' });
  draft = { kind: { wall: 'walls', dim: 'dims', line: 'lines' }[tool], x1: s.x, y1: s.y, x2: s.x, y2: s.y, chain: false, first: s };
}

function updateDraft(p) {
  const e = draft.points ? snapFace(p, p, { x: draft.x1, y: draft.y1 }) : snapLineEnd({ x: draft.x1, y: draft.y1 }, p, p, { corners: draft.kind !== 'walls' });
  draft.x2 = e.x; draft.y2 = e.y;
}

/** Hyväksyy luonnoksen. Palauttaa false, jos se on liian lyhyt. */
function finishDraft(keepGoing) {
  const { kind, x1, y1, x2, y2, first } = draft;
  if (dist(x1, y1, x2, y2) < 2) return false;
  if (draft.points) return finishFace(keepGoing);
  typedLength = '';
  if (kind === 'dims') {
    const dim = { id: newId('d'), x1, y1, x2, y2, offset: 0 };
    doc.dims.push(dim);
    draft = null;
    setTool('select');
    selection = [dim.id];
    commit();
    return true;
  }
  // Ketju päättyy, kun se palaa alkuunsa tai osuu valmiiseen seinään.
  const closed = dist(x2, y2, first.x, first.y) <= JOIN_EPS ||
    (kind === 'walls' && doc.walls.some(w => projectToSegment(x2, y2, w.x1, w.y1, w.x2, w.y2).d <= JOIN_EPS));
  if (kind === 'lines') doc.lines.push(newLine(draft));
  else doc.walls.push({ id: newId('w'), x1, y1, x2, y2, thickness: prefs.wallThickness });
  draft = keepGoing && !closed ? { kind, x1: x2, y1: y2, x2, y2, chain: true, first } : null;
  commit();
  return true;
}

/** Näppäilty pituus: seinä piirtyy tarkalleen sen mittaiseksi osoittimen suuntaan. */
function finishTyped() {
  const value = parseNumber(typedLength);
  const cm = value === null ? 0 : value * (doc.settings.unit === 'm' ? 100 : 1);
  const L = dist(draft.x1, draft.y1, draft.x2, draft.y2);
  if (cm < 2 || cm > 100000 || L < 0.01) {
    toast('Osoita ensin suunta hiirellä ja kirjoita sitten pituus.');
    typedLength = '';
    return;
  }
  let ux = (draft.x2 - draft.x1) / L, uy = (draft.y2 - draft.y1) / L;
  if (draft.points) {                  // sinne päin osoitettu suunta oikaistaan vaakaan tai pystyyn
    if (Math.abs(uy) < 0.1) { ux = Math.sign(ux); uy = 0; } else if (Math.abs(ux) < 0.1) { ux = 0; uy = Math.sign(uy); }
  }
  draft.x2 = draft.x1 + ux * cm;
  draft.y2 = draft.y1 + uy * cm;
  finishDraft(true);
  gesture = null;
}

/* ---------- Osoitintapahtumat ---------- */

const modsOf = e => ({ shift: e.shiftKey, alt: e.altKey });

board.addEventListener('pointerdown', e => {
  // Kesken oleva kenttä kirjataan ennen kuin valinta vaihtuu.
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  closePopovers();
  cancelAnimationFrame(panFrame);
  board.setPointerCapture(e.pointerId);
  const p = { ...eventPoint(e), ...modsOf(e) };
  pointer = p;

  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { cancelGesture(); gesture = { type: 'pinch', ...pinchState() }; return; }
    if (touches.size > 2) return;
  }
  if (e.button === 1 || (e.button === 0 && spaceDown)) {
    e.preventDefault();
    if (gesture) return;
    gesture = { type: 'pan', cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y };
    requestRender();
    return;
  }
  if (e.button === 2) {            // oikea painike lopettaa seinäketjun
    if (draft) cancelGesture(); else if (tool !== 'select') setTool('select');
    return;
  }
  if (e.button !== 0 || gesture) return;

  if (['wall', 'dim', 'line'].includes(tool)) {
    if (!draft) startDraft(p); else updateDraft(p);
    gesture = { type: 'draw', cx: e.clientX, cy: e.clientY };
    requestRender();
  } else if (tool === 'place') placeItem(p);
  else if (tool === 'room') addRoom(p);
  else if (tool === 'text') addText(p);
  else startSelectGesture(e, p);
});

function startSelectGesture(e, p) {
  const handle = e.target.closest('[data-handle]')?.dataset.handle;
  const id = e.target.closest('[data-id]')?.dataset.id;
  const restore = JSON.stringify(doc);

  if (handle && selection.length === 1) {
    const { kind, item } = findItem(selection[0]);
    const type = handle.startsWith('size') ? 'resize' : handle.startsWith('end') ? 'end' : handle;
    gesture = { type, handle, kind, id: item.id, start: p, restore, orig: { ...item } };
    if (type === 'end' && kind === 'walls') {
      const n = handle.slice(-1);
      gesture.refs = new Set(endsAt(item['x' + n], item['y' + n]));
      gesture.base = wallBase();
    }
    if (type === 'end' && kind === 'lines') {     // samassa kulmassa kohtaavat viivat seuraavat mukana
      const n = handle.slice(-1), x = item['x' + n], y = item['y' + n];
      gesture.joined = doc.lines.flatMap(l => ['1', '2'].filter(m => dist(l['x' + m], l['y' + m], x, y) <= JOIN_EPS).map(m => ({ id: l.id, m })));
    }
    return;
  }
  if (!id) {
    if (e.pointerType === 'touch') {
      gesture = { type: 'pan', cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y, tap: true };
    } else {
      gesture = { type: 'marquee', start: p, now: p, keep: e.shiftKey ? [...selection] : [] };
    }
    if (!e.shiftKey) selection = [];
    requestRender();
    refreshUi();
    return;
  }
  if (e.shiftKey) {
    selection = selection.includes(id) ? selection.filter(s => s !== id) : [...selection, id];
  } else if (!selection.includes(id)) selection = [id];
  refreshUi();
  requestRender();
  if (selection.includes(id)) gesture = startMove(id, p, restore);
}

/** Valmistelee valittujen kohteiden siirron. */
function startMove(id, p, restore) {
  const items = selection.map(findItem).filter(Boolean);
  const g = { type: 'move', id, start: p, restore, items: items.map(({ kind, item }) => ({ kind, id: item.id, orig: { ...item } })) };
  const walls = items.filter(i => i.kind === 'walls').map(i => i.item);
  if (walls.length) {
    g.base = wallBase();
    const ends = walls.flatMap(w => [w.id + '|1', w.id + '|2']);
    if (items.length === 1 && hasJoints(walls[0])) {
      // Kiinnitetty seinä liukuu kohtisuoraan, jolloin huone venyy eikä vinoudu.
      const d = wallDir(walls[0]);
      g.normal = { x: -d.y, y: d.x };
      g.refs = linkedEnds(ends, g.normal);
    } else {
      g.refs = new Set(walls.flatMap(w => [...endsAt(w.x1, w.y1), ...endsAt(w.x2, w.y2)]));
    }
  }
  return g;
}

/** Yhteiset tapahtumat: pointermove kuunnellaan ikkunasta, jotta kirjastosta voi raahata. */
window.addEventListener('pointermove', e => {
  if (!gesture && !board.contains(e.target) && !libraryDrag) {
    if (pointer && !draft) { pointer = null; requestRender(); }
    return;
  }
  const p = { ...eventPoint(e), ...modsOf(e) };
  pointer = libraryDrag && !overBoard(e) ? null : p;

  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  if (gesture) dragGesture(e, p);
  else if (draft) updateDraft(p);
  requestRender();
});

function dragGesture(e, p) {
  const g = gesture, item = g.id && findItem(g.id)?.item;
  switch (g.type) {
    case 'pan':
      view.x = g.vx - (e.clientX - g.cx) / view.zoom;
      view.y = g.vy - (e.clientY - g.cy) / view.zoom;
      return;
    case 'pinch': {
      if (touches.size < 2) return;
      const now = pinchState(), r = board.getBoundingClientRect();
      view.zoom = clamp(g.zoom * now.d / g.d, ZOOM_MIN, ZOOM_MAX);
      view.x = g.wx - (now.cx - r.left) / view.zoom;
      view.y = g.wy - (now.cy - r.top) / view.zoom;
      return;
    }
    case 'draw':
      updateDraft(p);
      return;
    case 'marquee': {
      g.now = p;
      const x0 = Math.min(g.start.x, p.x), x1 = Math.max(g.start.x, p.x), y0 = Math.min(g.start.y, p.y), y1 = Math.max(g.start.y, p.y);
      const inside = KINDS.flatMap(kind => doc[kind].filter(o => {
        const pts = kind === 'rooms' ? [o] : itemPoints(kind, o);
        return pts.every(q => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1);
      }).map(o => o.id));
      selection = [...new Set([...g.keep, ...inside])];
      return;
    }
    case 'move':
      // Pieni kynnys, ettei pelkkä klikkaus siirrä kohdetta.
      if (!g.active && dist(p.x, p.y, g.start.x, g.start.y) < 4 * pxSize()) return;
      g.active = true;
      moveSelection(g, p);
      break;
    case 'end': {
      const other = g.handle === 'end1' ? '2' : '1', n = g.handle.slice(-1);
      const fixed = { x: g.orig['x' + other], y: g.orig['y' + other] };
      if (g.kind === 'walls') {
        const skip = new Set([...g.refs].map(r => r.split('|')[0]));
        const q = snapLineEnd(fixed, p, p, { skip });
        if (dist(q.x, q.y, fixed.x, fixed.y) < 5) return;
        moveEnds(g.refs, q.x - g.orig['x' + n], q.y - g.orig['y' + n], g.base);
      } else {
        const joined = g.joined || [{ id: g.id, m: n }];
        const q = snapLineEnd(fixed, p, p, { corners: true, skip: new Set(joined.map(j => j.id)) });
        if (dist(q.x, q.y, fixed.x, fixed.y) < 2) return;
        for (const j of joined) { const live = findItem(j.id).item; live['x' + j.m] = q.x; live['y' + j.m] = q.y; }
      }
      break;
    }
    case 'offset': {
      const l = dimensionLine(g.orig);
      const off = (p.x - g.orig.x1) * -l.uy + (p.y - g.orig.y1) * l.ux;
      item.offset = p.alt ? round1(off) : snapToGrid(off);
      break;
    }
    case 'rotate': {
      const deg = Math.atan2(p.y - item.y, p.x - item.x) * 180 / Math.PI + 90;
      const step = p.alt ? 1 : 15;
      item.rot = (Math.round(deg / step) * step + 360) % 360;
      break;
    }
    case 'resize': resizeFurniture(g, item, p); break;
  }
  touch();
  refreshPanelSoon();
}

function moveSelection(g, p) {
  let dx = p.x - g.start.x, dy = p.y - g.start.y;
  const lead = g.items.find(i => i.id === g.id) || g.items[0];

  if (g.items.length === 1 && lead.kind === 'openings') {      // liukuu seinää pitkin ja vaihtaa seinää
    const live = findItem(lead.id).item, wall = nearestWall(p, 40 * pxSize()) || wallById(live.wallId);
    if (wallLength(wall) >= live.width || wall.id === live.wallId) {
      live.wallId = wall.id;
      live.pos = snapOnWall(wall, p, live.width, p);
    }
    return;
  }
  if (g.normal) {
    let k = dx * g.normal.x + dy * g.normal.y;
    if (!p.alt) {
      const o = lead.orig, axis = Math.abs(g.normal.x) > 0.9999 ? 'x' : Math.abs(g.normal.y) > 0.9999 ? 'y' : null;
      k = axis ? (snapToGrid(o[axis + 1] + k * g.normal[axis]) - o[axis + 1]) / g.normal[axis] : snapToGrid(k);
    }
    dx = g.normal.x * k; dy = g.normal.y * k;
  } else if (lead.kind === 'furniture') {
    const s = snapFurniture(lead.orig, lead.orig.x + dx, lead.orig.y + dy, g.items.length > 1 ? { alt: true } : p);
    dx = s.x - lead.orig.x; dy = s.y - lead.orig.y;
    if (g.items.length > 1 && !p.alt) { dx = snapToGrid(dx); dy = snapToGrid(dy); }
  } else if (lead.kind === 'rooms' || lead.kind === 'texts') {
    dx = Math.round(dx); dy = Math.round(dy);
  } else if (!p.alt) {
    const ax = lead.orig.x1 ?? 0, ay = lead.orig.y1 ?? 0;
    dx = snapToGrid(ax + dx) - ax; dy = snapToGrid(ay + dy) - ay;
  }
  applyMove(g, dx, dy);
}

/** Siirtää kohteita lähtöpaikastaan. Käytössä raahauksessa ja nuolinäppäimissä. */
function applyMove(g, dx, dy) {
  if (g.refs) moveEnds(g.refs, dx, dy, g.base);
  for (const { kind, id, orig } of g.items) {
    const live = findItem(id).item;
    if (kind === 'dims' || kind === 'lines') {
      live.x1 = orig.x1 + dx; live.y1 = orig.y1 + dy; live.x2 = orig.x2 + dx; live.y2 = orig.y2 + dy;
    } else if (kind !== 'walls' && kind !== 'openings') {
      live.x = orig.x + dx; live.y = orig.y + dy;
    }
  }
}

function resizeFurniture(g, f, p) {
  const [, sx, sy] = g.handle.split(':').map(Number), o = g.orig;
  const a = rotatePoint(-sx * o.w / 2, -sy * o.h / 2, o.rot), anchor = { x: o.x + a.x, y: o.y + a.y };
  const l = rotatePoint(p.x - anchor.x, p.y - anchor.y, -o.rot);
  const size = v => clamp(p.alt ? Math.round(v) : Math.max(doc.settings.grid, snapToGrid(v)), 5, MAX_ITEM_SIZE);
  if (sx) f.w = size(l.x * sx);
  if (sy) f.h = size(l.y * sy);
  const c = rotatePoint(sx * f.w / 2, sy * f.h / 2, o.rot);
  f.x = anchor.x + c.x; f.y = anchor.y + c.y;
}

function pinchState() {
  const [a, b] = [...touches.values()], r = board.getBoundingClientRect();
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  return { d: Math.max(10, dist(a.x, a.y, b.x, b.y)), cx, cy, zoom: view.zoom,
    wx: view.x + (cx - r.left) / view.zoom, wy: view.y + (cy - r.top) / view.zoom };
}

window.addEventListener('pointerup', e => {
  touches.delete(e.pointerId);
  if (libraryDrag) { finishLibraryDrag(e); return; }
  if (!gesture) return;
  const g = gesture;
  if (g.type === 'pinch' && touches.size > 0) return;
  gesture = null;
  if (g.type === 'draw') {
    const dragged = Math.hypot(e.clientX - g.cx, e.clientY - g.cy) > 6;
    // Vetämällä syntyy yksi seinä; klikkaamalla ketju jatkuu seuraavaan pisteeseen.
    if (dragged) { if (!finishDraft(draft.chain)) cancelGesture(); }
    else if (!finishDraft(true)) {
      // Klikkaus samaan pisteeseen: ensimmäinen aloittaa ketjun, toinen lopettaa sen.
      if (draft.chain) cancelGesture(); else draft.chain = true;
    }
    requestRender();
  } else if (['move', 'end', 'resize', 'rotate', 'offset'].includes(g.type)) { commit(); revealSelection(); }
  else { requestRender(); refreshUi(); }
});

window.addEventListener('pointercancel', e => {
  touches.delete(e.pointerId);
  libraryDrag = null;
  if (gesture) cancelGesture();
});

board.addEventListener('contextmenu', e => e.preventDefault());
board.addEventListener('wheel', e => {
  e.preventDefault();
  cancelAnimationFrame(panFrame);
  const p = eventPoint(e), unit = e.deltaMode === 1 ? 30 : 1;
  zoomAt(Math.exp(-clamp(e.deltaY * unit, -300, 300) * (e.ctrlKey ? 0.01 : 0.0015)), p.x, p.y);
}, { passive: false });

/* ---------- Raahaus kirjastosta piirtoalueelle ---------- */

let libraryDrag = null;

function overBoard(e) {
  const r = board.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom &&
    !document.elementFromPoint(e.clientX, e.clientY)?.closest('.panel');
}

function finishLibraryDrag(e) {
  const started = libraryDrag;
  libraryDrag = null;
  if (Math.hypot(e.clientX - started.cx, e.clientY - started.cy) > 8 && overBoard(e)) {
    placeItem({ ...eventPoint(e), ...modsOf(e) });
  }
}

/* ---------- Valinnan toiminnot ---------- */

function deleteSelection() {
  if (!selection.length) return;
  const gone = new Set(selection);
  for (const kind of KINDS) doc[kind] = doc[kind].filter(o => !gone.has(o.id) && !(kind === 'openings' && gone.has(o.wallId)));
  selection = [];
  commit();
}

/** Kopio valinnasta omana datanaan. Seinän mukana tulevat sen ovet ja ikkunat. */
function copySelection() {
  const picked = {};
  for (const kind of KINDS) {
    picked[kind] = doc[kind].filter(o => selection.includes(o.id) || (kind === 'openings' && selection.includes(o.wallId)));
  }
  return JSON.parse(JSON.stringify(picked));
}

function pasteItems(source, shift = 30) {
  const wallIds = new Map(), added = [];
  for (const kind of KINDS) for (const src of source[kind]) {
    const o = { ...src, id: newId(kind[0]) };
    if (kind === 'walls') wallIds.set(src.id, o.id);
    if (kind === 'openings') {
      if (wallIds.has(o.wallId)) o.wallId = wallIds.get(o.wallId);
      else {
        const wall = wallById(o.wallId);
        if (!wall) continue;
        const L = wallLength(wall), next = o.pos + o.width + 10;
        o.pos = clampOpening(next + o.width / 2 <= L ? next : o.pos - o.width - 10, o.width, L);
      }
    }
    for (const key of ['x', 'y', 'x1', 'y1', 'x2', 'y2']) if (key in o) o[key] += shift;
    doc[kind].push(o);
    added.push(o.id);
  }
  if (!added.length) return;
  selection = added;
  commit();
}

const duplicateSelection = () => pasteItems(copySelection());

/** Kääntää kalusteita; ovella vaihtaa avautumistavan järjestyksessä. */
function rotateSelection(deg = 90) {
  for (const { kind, item } of selection.map(findItem)) {
    if (kind === 'furniture') item.rot = (item.rot + deg + 360) % 360;
    if (kind === 'openings') { if (item.flipX) item.flipY = !item.flipY; item.flipX = !item.flipX; }
  }
  commit();
}

function nudgeSelection(dx, dy) {
  const g = startMove(selection[0], { x: 0, y: 0 });
  if (g.normal) {                      // kiinnitetty seinä liikkuu vain kohtisuoraan
    const k = dx * g.normal.x + dy * g.normal.y;
    dx = g.normal.x * k; dy = g.normal.y * k;
  }
  const only = g.items.length === 1 && g.items[0];
  if (only && only.kind === 'openings') {
    const o = findItem(only.id).item, wall = wallById(o.wallId), d = wallDir(wall);
    o.pos = clampOpening(o.pos + dx * d.x + dy * d.y, o.width, wallLength(wall));
  } else applyMove(g, dx, dy);
  commit();
}

/* ---------- Näppäimistö ---------- */

const isTyping = el => el && (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=color]), textarea, select'));

window.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  const typing = isTyping(e.target), key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;

  if (ctrl && key === 's') { e.preventDefault(); if (typing) e.target.blur(); saveProjectFile(); return; }
  if (ctrl && key === 'o') { e.preventDefault(); openProjectFile(); return; }
  if (typing) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (ctrl) {
    const actions = {
      z: () => (e.shiftKey ? redo() : undo()), y: redo, d: duplicateSelection,
      a: () => { setTool('select'); selection = KINDS.flatMap(k => doc[k].map(o => o.id)); refreshUi(); requestRender(); },
      c: () => { if (selection.length) clipboard = copySelection(); },
      v: () => { if (clipboard) { setTool('select'); pasteItems(clipboard); } }
    };
    if (actions[key]) { e.preventDefault(); if (!gesture) actions[key](); }
    return;
  }

  if (draft && draft.kind !== 'dims') {       // pituuden näppäily kesken piirron
    if (/^[0-9]$/.test(e.key) || ((e.key === ',' || e.key === '.') && !/[,.]/.test(typedLength))) {
      typedLength = (typedLength + e.key).replace('.', ',').slice(0, 8);
      e.preventDefault(); requestRender(); return;
    }
    if (e.key === 'Backspace') { typedLength = typedLength.slice(0, -1); e.preventDefault(); requestRender(); return; }
    if (key === 'r' && draft.points) { e.preventDefault(); flipFaces(); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (typedLength) finishTyped(); else cancelGesture(); return; }
  }

  if (e.key === ' ') {
    if (e.target.closest?.('button, summary, label')) return;
    e.preventDefault();
    if (!spaceDown) { spaceDown = true; requestRender(); }
    return;
  }
  if (e.key === 'Escape') {
    if (closePopovers()) return;
    if (draft || gesture) cancelGesture();
    else if (tool !== 'select') setTool('select');
    else { selection = []; refreshUi(); requestRender(); }
    return;
  }
  if (e.key === 'Shift' && draft && pointer) { pointer.shift = true; updateDraft(pointer); requestRender(); return; }
  if (gesture) return;

  if (e.key.startsWith('Arrow') && selection.length && !e.target.closest?.('.popover')) {
    e.preventDefault();
    const s = e.shiftKey ? 1 : doc.settings.grid;
    const [dx, dy] = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    nudgeSelection(dx, dy);
    return;
  }
  const shortcuts = {
    v: () => showLibrary(null), p: togglePanels, s: () => setTool('wall'), h: () => setTool('room'), t: () => setTool('text'),
    m: () => setTool('dim'), l: () => startLineTool(prefs.lineStyle), o: () => showLibrary('openings'), k: () => showLibrary('furniture'),
    r: () => selection.length && rotateSelection(e.shiftKey ? -90 : 90),
    delete: deleteSelection, backspace: deleteSelection,
    '+': () => zoomCenter(1.25), '-': () => zoomCenter(0.8), 0: zoomToFit
  };
  if (shortcuts[key]) { e.preventDefault(); shortcuts[key](); }
});

window.addEventListener('keyup', e => {
  if (e.key === ' ') { spaceDown = false; requestRender(); }
  if (e.key === 'Shift' && draft && pointer) { pointer.shift = false; updateDraft(pointer); requestRender(); }
});
window.addEventListener('blur', () => { spaceDown = false; });
window.addEventListener('pagehide', () => { if (draft) cancelGesture(); });   // keskeneräinen ketju talteen
