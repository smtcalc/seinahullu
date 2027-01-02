'use strict';
/* ==========================================================================
   render.js – suunnitelma → SVG

   renderScene() palauttaa pohjapiirustuksen SVG-merkkijonona. Samaa
   funktiota käyttävät piirtoalue, kuvavienti ja tulostus, joten tulos on
   aina sama. Kaikki tyylit ovat elementeissä itsessään, jotta viety
   SVG-tiedosto toimii ilman sivuston tyylitiedostoa.
   ========================================================================== */

const THEMES = {
  light: { paper: '#ffffff', ink: '#20262e', wall: '#2b323b', muted: '#56616c', minor: '#eceff2', major: '#d3d9df', roomOpacity: 0.6 },
  dark: { paper: '#1a1f26', ink: '#e4e9ee', wall: '#c9d1d9', muted: '#a3aeb9', minor: '#232a32', major: '#323b45', roomOpacity: 0.16 }
};
const FONT = `font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"`;
const ACCENT = '#1769e0';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pathOf = points => 'M' + points.map(p => n2(p.x) + ' ' + n2(p.y)).join('L') + 'Z';

/** Pitää seinän suuntaisen tekstin luettavana: ei koskaan ylösalaisin. */
const uprightAngle = deg => {
  const a = ((deg % 360) + 360) % 360;
  return a > 90.01 && a <= 270.01 ? a - 180 : a;
};

/** Teksti, jonka ympärillä on paperin värinen reunus. */
function label(x, y, text, size, color, theme, { rot = 0, weight = 400, anchor = 'middle' } = {}) {
  const turn = rot ? ` transform="rotate(${n2(rot)} ${n2(x)} ${n2(y)})"` : '';
  return `<text x="${n2(x)}" y="${n2(y)}" dy=".35em"${turn} font-size="${n2(size)}" font-weight="${weight}" ` +
    `text-anchor="${anchor}" fill="${color}" stroke="${theme.paper}" stroke-width="${n2(size * 0.22)}" ` +
    `stroke-opacity=".85" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text>`;
}

/** Kalusteen symboli alueella 0..w × 0..h, tarvittaessa peilattuna. */
function symbolSvg(f) {
  const svg = FURNITURE_TYPES[f.type].draw(f.w, f.h, f.color, f);
  return f.mirror ? `<g transform="translate(${n2(f.w)} 0) scale(-1 1)">${svg}</g>` : svg;
}

/**
 * @param {object} o
 *   px      yhden näyttöpikselin koko senttimetreinä; tekstien vähimmäiskoko määräytyy siitä
 *   theme   väriteema
 *   layers  { showDims, showAreas, showFurniture, showFloor, showNames, dimMode }
 *   editing lisää näkymättömät osuma-alueet hiirtä varten
 */
function renderScene({ px, theme, layers, editing = false }) {
  const geo = geometry();
  const out = [];
  const nameSize = clamp(18, 12 * px, 16 * px), smallSize = clamp(13, 10.5 * px, 13 * px);

  /* Huoneiden lattiat */
  const roomFaces = new Map(doc.rooms.map(r => [r, faceAt(r.x, r.y)]));
  for (const [room, face] of roomFaces) {
    if (!face) continue;
    out.push(`<path d="${pathOf(face.poly)}${face.holes.map(pathOf).join('')}" fill="${room.color}" ` +
      `fill-opacity="${theme.roomOpacity}" fill-rule="evenodd"/>`);
  }

  /* Kalusteet. Lattiamerkinnät alimmaksi, sitten matot, muuten lisäysjärjestyksessä. */
  const level = f => (FURNITURE_TYPES[f.type].floor ? 0 : f.type === 'rug' ? 1 : 2);
  const visible = doc.furniture.filter(f => (level(f) === 0 ? layers.showFloor : layers.showFurniture)).sort((a, b) => level(a) - level(b));
  // Huoltotilat ensin, jotta ne eivät peitä viereisiä koneita.
  const drawFurniture = items => {
    for (const f of items) if (FURNITURE_TYPES[f.type].machine) out.push(serviceSvg(f, editing && checks().service.has(f.id)));
    for (const f of items) {
      const type = FURNITURE_TYPES[f.type];
      out.push(`<g data-id="${f.id}" transform="translate(${n2(f.x)} ${n2(f.y)}) rotate(${n2(f.rot)}) translate(${n2(-f.w / 2)} ${n2(-f.h / 2)})" ` +
        `fill="${f.color}" stroke="#39434d" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">` +
        (!editing ? '' : type.custom ? '<g>'      // osuma-ala on kohteen oma muoto, ei L:n puuttuva kulma
          : type.edgeHit
          ? `<rect width="${n2(f.w)}" height="${n2(f.h)}" fill="none" stroke="transparent" stroke-width="${n2(Math.max(20, 16 * px))}"/><g pointer-events="none">`
          : `<rect width="${n2(f.w)}" height="${n2(f.h)}" fill="transparent" stroke="none"/><g>`) +
        symbolSvg(f) + (editing ? '</g></g>' : '</g>'));
    }
  };
  drawFurniture(visible.filter(f => level(f) === 0));
  if (layers.showFloor) for (const l of doc.lines) out.push(floorLineSvg(l, px, editing));
  drawFurniture(visible.filter(f => level(f) > 0));

  /* Seinät yhtenä polkuna, jolloin kulmiin ei jää näkyviä saumoja. */
  out.push(`<path fill="${theme.wall}" d="${geo.wallShapes.map(s => pathOf(s.points)).join('')}"/>`);
  if (editing) {
    out.push('<g stroke="transparent" fill="none">' + doc.walls.map(w =>
      `<path data-id="${w.id}" d="M${n2(w.x1)} ${n2(w.y1)}L${n2(w.x2)} ${n2(w.y2)}" stroke-width="${n2(Math.max(w.thickness, 12 * px))}"/>`
    ).join('') + '</g>');
  }

  /* Ovet ja ikkunat */
  for (const o of doc.openings) out.push(openingSvg(o, wallById(o.wallId), theme, editing, px));

  /* Mitat */
  if (layers.showDims) {
    out.push(wallDimensions(geo, layers.dimMode, smallSize, px, theme));
    for (const d of doc.dims) out.push(dimensionSvg(d, smallSize, px, theme, editing));
  }

  /* Kalusteiden nimet */
  for (const f of visible) {
    const { caption, custom } = FURNITURE_TYPES[f.type];     // aluemerkinnän ja oman kohteen nimi näkyy aina
    if (custom) { if (f.name) out.push(customLabel(f, smallSize, theme)); continue; }
    // Nimi yläreunaan, jotta alueella olevat tavarat eivät jää sen alle.
    const y = caption ? Math.min(f.y, Math.min(...itemPoints('furniture', f).map(p => p.y)) + nameSize * 0.9 + 12) : f.y;
    if (f.name && (caption || layers.showNames)) out.push(label(f.x, y, f.name, caption ? nameSize * 0.9 : smallSize, theme.ink, theme, { weight: caption ? 600 : 400 }));
  }

  /* Huoneiden nimet ja pinta-alat */
  for (const [room, face] of roomFaces) {
    const area = face ? formatArea(face.area) : 'alue ei ole suljettu';
    const showArea = layers.showAreas && (face || editing);
    const lift = showArea ? nameSize * 0.6 : 0, half = Math.max(room.name.length, 7) * nameSize * 0.32;
    out.push(`<g data-id="${room.id}">` +
      (editing ? `<rect x="${n2(room.x - half)}" y="${n2(room.y - nameSize * 1.4)}" width="${n2(half * 2)}" height="${n2(nameSize * 2.8)}" fill="transparent"/>` : '') +
      label(room.x, room.y - lift, room.name, nameSize, theme.ink, theme, { weight: 600 }) +
      (showArea ? label(room.x, room.y + lift, area, nameSize * 0.85, theme.muted, theme) : '') + '</g>');
  }
  if (layers.showAreas) {
    const named = new Set(roomFaces.values());
    for (const f of geo.faces) {
      if (!named.has(f) && f.area > 2500) out.push(label(f.center.x, f.center.y, formatArea(f.area), nameSize * 0.85, theme.muted, theme));
    }
  }

  /* Muistiinpanot */
  for (const t of doc.texts) {
    const lines = (t.text || ' ').split('\n'), b = textBounds(t);
    out.push(`<g data-id="${t.id}">` +
      (editing ? `<rect x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.w)}" height="${n2(b.h)}" fill="transparent"/>` : '') +
      lines.map((s, i) => label(t.x, t.y + (i - (lines.length - 1) / 2) * t.size * 1.25, s, t.size, theme.ink, theme)).join('') + '</g>');
  }
  return out.join('');
}

/** Tekstin arvioitu ala (tarkkaa mittausta ei tarvita osuma-alueeseen). */
function textBounds(t) {
  const lines = (t.text || ' ').split('\n');
  const w = Math.max(3, ...lines.map(s => s.length)) * t.size * 0.56, h = lines.length * t.size * 1.25;
  return { x: t.x - w / 2, y: t.y - h / 2, w, h };
}

/** Aukon keskipiste, suunta ja todellinen leveys seinällä. */
function openingPlacement(o, wall) {
  const L = wallLength(wall), d = wallDir(wall), w = Math.min(o.width, L), pos = clampOpening(o.pos, w, L);
  return { x: wall.x1 + d.x * pos, y: wall.y1 + d.y * pos, w, deg: Math.atan2(d.y, d.x) * 180 / Math.PI };
}

function openingSvg(o, wall, theme, editing = false, px = 1) {
  const t = wall.thickness, p = openingPlacement(o, wall), w = p.w;
  const hit = Math.max(t, 14 * px);
  return `<g data-id="${o.id}" transform="translate(${n2(p.x)} ${n2(p.y)}) rotate(${n2(p.deg)}) scale(${o.flipX ? -1 : 1} ${o.flipY ? -1 : 1})" ` +
    `fill="${theme.paper}" stroke="${theme.ink}" stroke-width="1.4">` +
    `<rect x="${n2(-w / 2)}" y="${n2(-t / 2 - 0.6)}" width="${n2(w)}" height="${n2(t + 1.2)}" stroke="none"/>` +
    OPENING_TYPES[o.type].draw(w, t) +
    line(`M${n2(-w / 2)} ${n2(-t / 2)}V${n2(t / 2)}M${n2(w / 2)} ${n2(-t / 2)}V${n2(t / 2)}`) +
    (editing ? `<rect x="${n2(-w / 2)}" y="${n2(-hit / 2)}" width="${n2(w)}" height="${n2(hit)}" fill="transparent" stroke="none"/>` : '') +
    '</g>';
}

/**
 * Seinien mitat. 'faces': jokaisen huoneen sisämitat ja rakennuksen ulkomitat.
 * 'center': seinien keskilinjojen pituudet. Irrallisille seinille aina keskilinja.
 */
function wallDimensions(geo, mode, size, px, theme) {
  const out = [], labelled = new Set();
  const put = (x1, y1, x2, y2, length, gap, sign) => {
    const text = formatLength(length);
    if (length < 25 || length < text.length * size * 0.6) return;
    const d = { x: (x2 - x1) / length, y: (y2 - y1) / length }, off = (gap + size * 0.75) * sign;
    const deg = Math.atan2(d.y, d.x) * 180 / Math.PI;
    out.push(label((x1 + x2) / 2 - d.y * off, (y1 + y2) / 2 + d.x * off, text, size, theme.muted, theme, { rot: uprightAngle(deg) }));
  };
  if (mode === 'faces') {
    const loops = geo.faces.concat(geo.outlines.filter(o => o.closed));
    // Vastakkaisten yhtä pitkien sivujen mitta näytetään kerran, mieluiten kohdassa jota kaluste ei peitä.
    const covered = s => {
      const off = size * 0.75 + 2 * px;
      const x = (s.p.x + s.q.x) / 2 - s.d.y * off, y = (s.p.y + s.q.y) / 2 + s.d.x * off;
      return doc.furniture.some(f => {
        if (FURNITURE_TYPES[f.type].floor) return false;
        const l = rotatePoint(x - f.x, y - f.y, -f.rot);
        const b = drawnBox(f);
        return l.x > b.x0 - size && l.x < b.x1 + size && l.y > b.y0 - size && l.y < b.y1 + size;
      });
    };
    for (const loop of loops) {
      const shown = [];
      const sides = loop.sides.map(s => ({ s, hidden: covered(s) })).sort((a, b) => a.hidden - b.hidden);
      for (const { s } of sides) {
        s.walls.forEach(id => labelled.add(id));
        if (shown.some(o => Math.abs(o.length - s.length) < 0.5 && o.d.x * s.d.x + o.d.y * s.d.y < -0.999)) continue;
        shown.push(s);
        put(s.p.x, s.p.y, s.q.x, s.q.y, s.length, 2 * px, 1);
      }
    }
  }
  for (const w of doc.walls) {
    if (!labelled.has(w.id)) put(w.x1, w.y1, w.x2, w.y2, wallLength(w), w.thickness / 2 + 2 * px, -1);
  }
  return out.join('');
}

/** Mittajanan päät siirrettyinä sivulle offsetin verran. */
function dimensionLine(d) {
  const L = dist(d.x1, d.y1, d.x2, d.y2) || 1, ux = (d.x2 - d.x1) / L, uy = (d.y2 - d.y1) / L;
  const ox = -uy * d.offset, oy = ux * d.offset;
  return { L, ux, uy, x1: d.x1 + ox, y1: d.y1 + oy, x2: d.x2 + ox, y2: d.y2 + oy, ox, oy };
}

function dimensionSvg(d, size, px, theme, editing = false) {
  const g = dimensionLine(d), k = Math.max(5, 5 * px);
  const tick = (x, y) => {   // arkkitehtipiirustuksen vino päätemerkki
    const tx = (g.ux - g.uy) * k * 0.7, ty = (g.uy + g.ux) * k * 0.7;
    return `M${n2(x - tx)} ${n2(y - ty)}L${n2(x + tx)} ${n2(y + ty)}`;
  };
  const main = `M${n2(g.x1)} ${n2(g.y1)}L${n2(g.x2)} ${n2(g.y2)}`;
  const guides = d.offset ? `M${n2(d.x1)} ${n2(d.y1)}L${n2(g.x1)} ${n2(g.y1)}M${n2(d.x2)} ${n2(d.y2)}L${n2(g.x2)} ${n2(g.y2)}` : '';
  const deg = uprightAngle(Math.atan2(g.uy, g.ux) * 180 / Math.PI);
  return `<g data-id="${d.id}"><g fill="none" stroke="${theme.ink}" stroke-width="${n2(Math.max(1, px))}">` +
    `<path d="${main}${tick(g.x1, g.y1)}${tick(g.x2, g.y2)}"/><path d="${guides}" stroke-opacity=".4"/></g>` +
    (editing ? `<path d="${main}" stroke="transparent" stroke-width="${n2(14 * px)}"/>` : '') +
    label((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2, formatLength(g.L), size, theme.ink, theme, { rot: deg, weight: 600 }) + '</g>';
}

/** Ruudukko kuviona: apuviivat ruudun välein, pääviivat metrin (tai 5 m) välein. */
function renderGrid(x, y, w, h, px, theme, idPrefix) {
  const minor = doc.settings.grid, major = minor >= 100 ? 500 : 100;
  const pattern = (id, step, color) =>
    `<pattern id="${idPrefix}${id}" width="${step}" height="${step}" patternUnits="userSpaceOnUse">` +
    `<path d="M${step} 0H0V${step}" fill="none" stroke="${color}" stroke-width="${n2(px * 2)}"/></pattern>`;
  const fill = id => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="url(#${idPrefix}${id})"/>`;
  const showMinor = minor / px >= 7, showMajor = major / px >= 7;
  return `<defs>${showMinor ? pattern('minor', minor, theme.minor) : ''}${showMajor ? pattern('major', major, theme.major) : ''}</defs>` +
    (showMinor ? fill('minor') : '') + (showMajor ? fill('major') : '');
}

/** Kohteen neljä nurkkaa tai päätepisteet rajojen laskentaan. */
function itemPoints(kind, o) {
  if (kind === 'walls' || kind === 'lines') {
    const d = wallDir(o), h = (kind === 'walls' ? o.thickness : o.width) / 2;
    return [[o.x1, o.y1], [o.x2, o.y2]].flatMap(([x, y]) =>
      [{ x: x - d.y * h, y: y + d.x * h }, { x: x + d.y * h, y: y - d.x * h }]);
  }
  if (kind === 'openings') {
    const wall = wallById(o.wallId), p = openingPlacement(o, wall), t = wall.thickness / 2;
    const reach = { door: p.w, doubleDoor: p.w / 2 }[o.type] || 0, s = o.flipY ? -1 : 1;
    return [[-p.w / 2, -t * s], [p.w / 2, -t * s], [p.w / 2, (t + reach) * s], [-p.w / 2, (t + reach) * s]].map(([x, y]) => {
      const r = rotatePoint(x, y, p.deg);
      return { x: p.x + r.x, y: p.y + r.y };
    });
  }
  if (kind === 'furniture') {
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const r = rotatePoint(sx * o.w / 2, sy * o.h / 2, o.rot);
      return { x: o.x + r.x, y: o.y + r.y };
    });
  }
  if (kind === 'texts') {
    const b = textBounds(o);
    return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
  }
  if (kind === 'dims') {
    const g = dimensionLine(o);
    return [{ x: g.x1, y: g.y1 }, { x: g.x2, y: g.y2 }];
  }
  return [{ x: o.x - 40, y: o.y - 20 }, { x: o.x + 40, y: o.y - 20 }, { x: o.x + 40, y: o.y + 20 }, { x: o.x - 40, y: o.y + 20 }];
}

/** Piirretyn alueen nurkat: pöydillä mukana ovat myös tuolit, jotka eivät kuulu mittoihin. */
function drawnPoints(f) {
  const b = drawnBox(f);
  return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => {
    const r = rotatePoint(x, y, f.rot);
    return { x: f.x + r.x, y: f.y + r.y };
  });
}

/** Suunnitelman rajat, tai null jos mitään ei ole. include rajaa mukaan laskettavat kohteet. */
function docBounds(include = () => true) {
  const pts = KINDS.flatMap(kind => doc[kind].filter(o => include(kind, o)).flatMap(o =>
    (kind === 'furniture' && FURNITURE_TYPES[o.type].machine ? servicePoints(o) : kind === 'furniture' ? drawnPoints(o) : itemPoints(kind, o))));
  if (!pts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
