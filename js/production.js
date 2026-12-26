'use strict';
/* ==========================================================================
   production.js – tuotantotilan merkinnät: lavapaikat, trukit ja lattiaviivat

   Lattiamerkinnät (floor: true) piirretään muiden kalusteiden alle. Niillä
   color on maalin tai teipin väri. Lattiaviivat ovat oma kohdelajinsa
   (doc.lines), ja ne piirretään piste kerrallaan kuten seinät.
   ========================================================================== */

const MARK_YELLOW = '#f5b800';
const MARK_COLORS = [MARK_YELLOW, '#ffffff', '#d92d20', '#1f6fd6', '#1d9a5b', '#f07a13', '#39434d'];

/** Lattiaviivan tyylit. */
const LINE_STYLES = { solid: 'Yhtenäinen', dashed: 'Katkoviiva', hazard: 'Varoitusraita' };

/** Viivan tai kehyksen piirto annetulla tyylillä; shape on SVG-elementin alku ilman sulkua. */
function markStroke(shape, width, color, style) {
  const dash = (a, b) => ` stroke-dasharray="${n2(a)} ${n2(b)}"`;
  const base = `${shape} fill="none" stroke-linecap="butt" stroke-width="${n2(width)}"`;
  if (style === 'dashed') return `${base} stroke="${color}"${dash(40, 25)}/>`;
  if (style === 'hazard') return `${base} stroke="${color}"/>${base} stroke="#20262e"${dash(width * 1.4, width * 1.4)}/>`;
  return `${base} stroke="${color}"/>`;
}

const frame = (w, h, t) => `<rect x="${n2(t / 2)}" y="${n2(t / 2)}" width="${n2(Math.max(0, w - t))}" height="${n2(Math.max(0, h - t))}"`;
const tint = (w, h, color, opacity) => `<rect width="${n2(w)}" height="${n2(h)}" fill="${color}" fill-opacity="${opacity}" stroke="none"/>`;

/* ---------- Lavat ---------- */

const PALLETS = [['EUR', 800, 1200, 'EUR-lava'], ['FIN', 1000, 1200, 'FIN-lava'], ['PUOLI', 600, 800, 'puolilava']];
/** Vakiokoot valikkoon. margin = merkinnän vara lavan ympärillä (mm). */
const palletModels = margin => PALLETS.map(([code, w, h, name]) =>
  ({ code, w: (w + margin) / 10, h: (h + margin) / 10, label: `${w + margin} × ${h + margin}, ${name}` }));

/** Lavapaikkojen määrä rivissä ja niiden keskipisteet kalusteen omassa koordinaatistossa. */
const slotCount = w => Math.max(1, Math.round(w / 90));
const slotCenters = (w, h) => Array.from({ length: slotCount(w) }, (_, i) => ({ x: w * (i + 0.5) / slotCount(w) - w / 2, y: 0 }));

function drawPallet(w, h) {
  const boards = 5, gap = w * 0.05, bw = (w - gap * (boards - 1)) / boards;
  return `<rect width="${n2(w)}" height="${n2(h)}" fill="#8a6d45" fill-opacity=".35" stroke="none"/>` +
    [0, 0.5, 1].map(k => box(0, (h - 10) * k, w, 10)).join('') + times(boards, i => box(i * (bw + gap), 0, bw, h));
}

function drawLoadedPallet(w, h) {
  const cols = Math.max(1, Math.round(w / 40)), rows = Math.max(1, Math.round(h / 40)), m = 2;
  const cw = (w - 2 * m) / cols, ch = (h - 2 * m) / rows;
  return box(0, 0, w, h) + times(cols * rows, i => {
    const x = m + (i % cols) * cw, y = m + Math.floor(i / cols) * ch;
    return box(x, y, cw, ch) + line(`M${n2(x + cw / 2)} ${n2(y)}v${n2(ch)}`);
  });
}

const drawSlots = (w, h, color) => tint(w, h, color, 0.1) + markStroke(frame(w, h, 5), 5, color) +
  times(slotCount(w) - 1, i => {
    const x = n2(w * (i + 1) / slotCount(w));
    return markStroke(`<path d="M${x} 5V${n2(h - 5)}"`, 5, color);
  });

function drawPalletRack(w, h) {
  const bays = Math.max(1, Math.round(w / 280)), bay = w / bays;
  return tint(w, h, '#1f6fd6', 0.08) + times(bays, b => times(3, i =>
    box(b * bay + 10 + i * (bay - 20) / 3 + 4, h * 0.05, (bay - 20) / 3 - 8, h * 0.9))) +
    `<g fill="#e2632b">${box(0, h * 0.08, w, 5)}${box(0, h * 0.92 - 5, w, 5)}</g>` +
    `<g fill="#1f5fae">${times(bays + 1, i => box(clamp(i * bay - 5, 0, w - 10), 0, 10, h))}</g>`;
}

/* ---------- Trukit (haarukat ylöspäin) ---------- */

function drawForklift(w, h) {
  const fork = h * 0.33, top = fork, body = h - fork;
  const wheel = (x, y, s) => solid(x, y, w * 0.14, s);
  return `<g fill="#c3c9d0">${box(w * 0.2, 0, w * 0.12, fork + 6, 2)}${box(w * 0.68, 0, w * 0.12, fork + 6, 2)}</g>` +
    wheel(-w * 0.02, top + body * 0.12, body * 0.24) + wheel(w * 0.88, top + body * 0.12, body * 0.24) +
    wheel(0, top + body * 0.68, body * 0.18) + wheel(w * 0.86, top + body * 0.68, body * 0.18) +
    `<path d="M${n2(w * 0.06)} ${n2(top + 8)}H${n2(w * 0.94)}V${n2(h - 22)}Q${n2(w * 0.94)} ${n2(h)} ${n2(w * 0.74)} ${n2(h)}H${n2(w * 0.26)}Q${n2(w * 0.06)} ${n2(h)} ${n2(w * 0.06)} ${n2(h - 22)}Z"/>` +
    solid(w * 0.08, top, w * 0.84, 9) +
    light(box(w * 0.14, top + body * 0.16, w * 0.72, body * 0.5, 5)) +
    `<g fill="#39434d">${box(w * 0.32, top + body * 0.4, w * 0.36, body * 0.2, 6)}</g>` + oval(w / 2, top + body * 0.29, w * 0.11);
}

function drawStacker(w, h) {
  const body = h * 0.62;
  return `<g fill="#c3c9d0">${box(w * 0.16, 0, w * 0.22, body + 4, 3)}${box(w * 0.62, 0, w * 0.22, body + 4, 3)}</g>` +
    solid(w * 0.06, body, w * 0.88, 6) + box(0, body + 6, w, h * 0.24, 5) +
    line(`M${n2(w / 2)} ${n2(body + 6 + h * 0.24)}V${n2(h - 4)}M${n2(w * 0.32)} ${n2(h - 4)}H${n2(w * 0.68)}`);
}

function drawPalletTruck(w, h) {
  const fork = h * 0.76;
  return box(0, 0, w * 0.3, fork, 5) + box(w * 0.7, 0, w * 0.3, fork, 5) + box(0, fork - 8, w, h * 0.1, 4) +
    line(`M${n2(w / 2)} ${n2(fork + h * 0.08)}V${n2(h - 4)}M${n2(w * 0.24)} ${n2(h - 4)}H${n2(w * 0.76)}`) + oval(w / 2, fork + h * 0.03, 5);
}

/* ---------- Kalustetyypit ---------- */

const production = (id, name, w, h, color, draw, extra = {}) => { FURNITURE_TYPES[id] = { name, w, h, color, draw, ...extra }; };
const floorMark = { floor: true, colors: MARK_COLORS };
// Aluemerkinnästä voi tarttua vain reunaviivasta, jotta sen sisällä oleviin tavaroihin pääsee käsiksi.
const areaMark = { ...floorMark, edgeHit: true, caption: true };

production('palletSlot', 'Lavapaikka', 90, 130, MARK_YELLOW, drawSlots,
  { ...floorMark, slots: true, generic: true, models: palletModels(100), initial: 'EUR' });
production('palletRow', 'Lavapaikkarivi', 360, 130, MARK_YELLOW, drawSlots,
  { ...floorMark, slots: true, note: 'Paikkojen määrä seuraa leveyttä: yksi lavapaikka noin 90 cm välein.' });
production('pallet', 'Tyhjä lava', 80, 120, '#dcc096', drawPallet, { pallet: true, generic: true, models: palletModels(0), initial: 'EUR' });
production('palletLoaded', 'Lava ja kuorma', 80, 120, '#d9b27c', drawLoadedPallet, { pallet: true, generic: true, models: palletModels(0), initial: 'EUR' });
production('palletRack', 'Kuormalavahylly', 280, 110, '#d9b27c', drawPalletRack);
production('rollCage', 'Rullakko', 72, 80, '#c3c9d0', (w, h) => box(0, 0, w, h, 2) +
  times(5, i => line(`M${n2(w * (i + 1) / 6)} 0V${n2(h)}`)) + line(`M0 ${n2(h / 2)}H${n2(w)}`) + castors(w, h));

const TRUCK_NOTE = 'Mitat ovat tyypillisiä. Tarkista oman trukkisi mitat ja varaa kääntymistila.';
production('forklift', 'Vastapainotrukki', 120, 330, '#ffd21f', drawForklift, { note: TRUCK_NOTE });
production('stacker', 'Pinontavaunu', 80, 195, '#ffd21f', drawStacker, { note: TRUCK_NOTE });
production('palletTruck', 'Haarukkavaunu', 54, 155, '#ffd21f', drawPalletTruck, { note: TRUCK_NOTE });

production('markArea', 'Aluemerkintä', 300, 200, MARK_YELLOW,
  (w, h, color) => tint(w, h, color, 0.08) + markStroke(frame(w, h, 7.5), 7.5, color), areaMark);
production('hazardArea', 'Varoalue', 200, 150, MARK_YELLOW,
  (w, h, color) => tint(w, h, color, 0.12) + markStroke(frame(w, h, 10), 10, color, 'hazard'), areaMark);
production('walkway', 'Kulkuväylä', 120, 400, MARK_YELLOW, (w, h, color) => tint(w, h, color, 0.1) +
  markStroke(`<path d="M3.75 0V${n2(h)}M${n2(w - 3.75)} 0V${n2(h)}"`, 7.5, color) +
  times(Math.max(1, Math.floor(h / 200)), i => {
    const y = h * (i + 0.5) / Math.max(1, Math.floor(h / 200)), m = w / 2, a = Math.min(16, w * 0.14);
    return markStroke(`<path d="M${n2(m)} ${n2(y + 26)}V${n2(y - 24)}M${n2(m - a)} ${n2(y - 24 + a)}L${n2(m)} ${n2(y - 24)}L${n2(m + a)} ${n2(y - 24 + a)}"`, 5, color);
  }), areaMark);

const PRODUCTION_GROUPS = [
  ['Lattiaviivat', Object.keys(LINE_STYLES).map(style => 'line:' + style)],
  ['Alueet', ['markArea', 'hazardArea', 'walkway']],
  ['Lavat', ['palletSlot', 'palletRow', 'pallet', 'palletLoaded', 'palletRack', 'rollCage']],
  ['Trukit', ['forklift', 'stacker', 'palletTruck']]
];

LIBRARIES.production = {
  name: 'Tuotanto', groups: PRODUCTION_GROUPS,
  note: 'Klikkaa viivan tyyliä ja piirrä kulma kerrallaan. Lava asettuu lavapaikan keskelle, kun pudotat sen kohdalle.'
};

/* ---------- Lattiaviiva ---------- */

function floorLineSvg(l, px = 1, editing = false) {
  const d = `M${n2(l.x1)} ${n2(l.y1)}L${n2(l.x2)} ${n2(l.y2)}`;
  // Neliöpäät täyttävät viivojen väliset kulmat; katko- ja varoitusviivassa ne sotkisivat kuvion.
  const drawn = markStroke(`<path d="${d}"`, l.width, l.color, l.style);
  return `<g data-id="${l.id}">${l.style === 'solid' ? drawn.replace('"butt"', '"square"') : drawn}` +
    (editing ? `<path d="${d}" fill="none" stroke="transparent" stroke-width="${n2(Math.max(l.width, 14 * px))}"/>` : '') + '</g>';
}
