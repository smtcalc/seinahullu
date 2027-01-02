'use strict';
/* ==========================================================================
   model.js – suunnitelman tietomalli, kumoa/tee uudelleen ja välitallennus

   Kaikki mitat ovat senttimetrejä. X kasvaa oikealle ja Y alaspäin.
   Suunnitelma (doc) on tavallinen JSON-olio:

   walls      seinä = keskilinja (x1,y1)-(x2,y2) + paksuus
   openings   ovi/ikkuna = viittaus seinään + keskikohdan etäisyys seinän alusta
   rooms      huone = nimi + piste; pinta-ala lasketaan aina seinistä
   furniture  kaluste = keskipiste, leveys, pituus ja kiertokulma asteina
   texts      muistiinpano
   dims       mittajana; offset = janan sivusiirtymä mitattavista pisteistä
   lines      lattiaviiva = päätepisteet, leveys, väri ja tyyli
   ========================================================================== */

const KINDS = ['walls', 'openings', 'rooms', 'furniture', 'texts', 'dims', 'lines'];
const MAX_ITEM_SIZE = 10000;     // kalusteen tai aluemerkinnän suurin sivu, cm
const STORAGE_DOC = 'seinahullu.projekti';
const STORAGE_PREFS = 'seinahullu.asetukset';
const DOC_VERSION = 2;           // 2: pöydän mitat ovat pöytälevyn mitat, versiossa 1 mukana olivat myös tuolit
const HISTORY_LIMIT = 100;
const GRID_SIZES = [5, 10, 25, 50, 100];

/* ---------- Pienet apurit ---------- */

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = v => Math.round(v * 10) / 10;
const newId = prefix => prefix + Math.random().toString(36).slice(2, 10);

/* ---------- Suunnitelman luonti ja tarkistus ---------- */

function emptyDoc() {
  return {
    format: 'seinahullu', version: DOC_VERSION, name: 'Nimetön pohjapiirustus',
    settings: { grid: 10, unit: 'm' },
    walls: [], openings: [], rooms: [], furniture: [], texts: [], dims: [], lines: []
  };
}

/**
 * Muuntaa minkä tahansa luetun JSON-datan turvalliseksi suunnitelmaksi.
 * Vain tunnetut kentät kopioidaan ja jokainen arvo tarkistetaan, joten
 * rikkinäinen tai pahantahtoinen tiedosto ei pääse piirtokoodiin asti.
 */
function normalizeDoc(raw) {
  if (!raw || typeof raw !== 'object' || raw.format !== 'seinahullu' || !Array.isArray(raw.walls)) {
    throw new Error('Tiedosto ei ole Seinähullu-projekti.');
  }
  if (Number(raw.version) > DOC_VERSION) {
    throw new Error('Projekti on tallennettu uudemmalla versiolla. Päivitä sivu ja yritä uudelleen.');
  }
  const doc = emptyDoc();
  const usedIds = new Set();

  const num = (v, fallback, min = -1e6, max = 1e6) =>
    (typeof v === 'number' && Number.isFinite(v)) ? clamp(v, min, max) : fallback;
  const str = (v, fallback, max = 200) => typeof v === 'string' ? v.slice(0, max) : fallback;
  const color = (v, fallback) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  const id = (v, prefix) => {
    const ok = typeof v === 'string' && /^[\w-]{1,40}$/.test(v) && !usedIds.has(v);
    const result = ok ? v : newId(prefix);
    usedIds.add(result);
    return result;
  };
  const list = key => Array.isArray(raw[key])
    ? raw[key].filter(o => o && typeof o === 'object').slice(0, 5000) : [];

  doc.name = str(raw.name, doc.name, 80);
  const settings = raw.settings || {};
  if (GRID_SIZES.includes(settings.grid)) doc.settings.grid = settings.grid;
  if (settings.unit === 'cm') doc.settings.unit = 'cm';

  for (const w of list('walls')) {
    const wall = {
      id: id(w.id, 'w'), x1: num(w.x1, 0), y1: num(w.y1, 0), x2: num(w.x2, 0), y2: num(w.y2, 0),
      thickness: num(w.thickness, 10, 2, 100)
    };
    if (wallLength(wall) >= 1) doc.walls.push(wall);
  }
  for (const o of list('openings')) {
    const wall = doc.walls.find(w => w.id === o.wallId);
    if (!wall || !Object.hasOwn(OPENING_TYPES, o.type)) continue;
    doc.openings.push({
      id: id(o.id, 'o'), type: o.type, wallId: wall.id, pos: num(o.pos, 0, 0),
      width: num(o.width, 90, 20, 1000), flipX: o.flipX === true, flipY: o.flipY === true
    });
  }
  for (const r of list('rooms')) {
    doc.rooms.push({
      id: id(r.id, 'r'), name: str(r.name, 'Huone', 60), x: num(r.x, 0), y: num(r.y, 0),
      color: color(r.color, ROOM_COLORS[0])
    });
  }
  for (const f of list('furniture')) {
    if (!Object.hasOwn(FURNITURE_TYPES, f.type)) continue;
    const type = FURNITURE_TYPES[f.type];
    const code = type.models?.some(m => m.code === f.code) ? { code: f.code } : {};
    doc.furniture.push({
      id: id(f.id, 'f'), type: f.type, name: str(f.name, type.name, 60), x: num(f.x, 0), y: num(f.y, 0),
      w: num(f.w, type.w, 5, MAX_ITEM_SIZE), h: num(f.h, type.h, 5, MAX_ITEM_SIZE),
      rot: ((num(f.rot, 0) % 360) + 360) % 360, color: color(f.color, type.color), ...code
    });
    if (!(Number(raw.version) >= 2)) tableTopSize(doc.furniture.at(-1));
    if (type.custom) Object.assign(doc.furniture.at(-1), customFields(f, type, num, str));
    if (type.machine && isInline(doc.furniture.at(-1)) && typeof f.rail === 'number') doc.furniture.at(-1).rail = num(f.rail, 0, 0, MAX_ITEM_SIZE);
    if (type.inline && f.mirror === true) doc.furniture.at(-1).mirror = true;
    if (type.machine && f.service && typeof f.service === 'object') {
      doc.furniture.at(-1).service = Object.fromEntries(Object.keys(SERVICE_SIDES)
        .filter(k => Object.hasOwn(f.service, k)).map(k => [k, num(f.service[k], 0, 0, 1000)]));
    }
  }
  for (const t of list('texts')) {
    doc.texts.push({
      id: id(t.id, 't'), x: num(t.x, 0), y: num(t.y, 0),
      text: str(t.text, '', 1000), size: num(t.size, 18, 5, 200)
    });
  }
  for (const d of list('dims')) {
    doc.dims.push({
      id: id(d.id, 'd'), x1: num(d.x1, 0), y1: num(d.y1, 0), x2: num(d.x2, 0), y2: num(d.y2, 0),
      offset: num(d.offset, 0, -5000, 5000)
    });
  }
  for (const l of list('lines')) {
    doc.lines.push({
      id: id(l.id, 'l'), x1: num(l.x1, 0), y1: num(l.y1, 0), x2: num(l.x2, 0), y2: num(l.y2, 0),
      width: num(l.width, 7.5, 1, 50), color: color(l.color, MARK_YELLOW),
      style: typeof l.style === 'string' && Object.hasOwn(LINE_STYLES, l.style) ? l.style : 'solid'
    });
  }
  return doc;
}

/* ---------- Tila ---------- */

let doc = emptyDoc();
let docRev = 0;              // kasvaa jokaisessa muutoksessa; mitätöi geometriavälimuistin
let selection = [];          // valittujen kohteiden tunnisteet

const history_ = { past: [], future: [], current: '' };

/** Näyttöasetukset. Eivät kuulu projektiin eivätkä kumoamishistoriaan. */
const prefs = {
  theme: 'light', showGrid: true, showDims: true, showAreas: true,
  showFurniture: true, showNames: false, showFloor: true, dimMode: 'faces', wallThickness: 20, wallMeasure: 'inner', library: 'home', lineStyle: 'solid',
  toolsCompact: false, propsOpen: true, roomsOpen: false, checksOpen: true
};

/** Etsii kohteen tunnisteella: { kind, item } tai null. */
function findItem(id) {
  for (const kind of KINDS) {
    const item = doc[kind].find(o => o.id === id);
    if (item) return { kind, item };
  }
  return null;
}
const wallById = id => doc.walls.find(w => w.id === id);
const isEmptyDoc = () => KINDS.every(kind => doc[kind].length === 0);

/** Ilmoittaa, että suunnitelma on muuttunut (myös kesken raahauksen). */
function touch() {
  docRev++;
  requestRender();
}

/** Kirjaa valmiin muutoksen historiaan ja välitallennukseen. */
function commit() {
  const snapshot = JSON.stringify(doc);
  if (snapshot !== history_.current) {
    history_.past.push(history_.current);
    if (history_.past.length > HISTORY_LIMIT) history_.past.shift();
    history_.future = [];
    history_.current = snapshot;
    saveDoc();
  }
  touch();
  refreshUi();
}

function restoreSnapshot(snapshot) {
  history_.current = snapshot;
  doc = JSON.parse(snapshot);
  selection = selection.filter(id => findItem(id));
  saveDoc();
  touch();
  refreshUi();
}

function undo() {
  if (draft?.points && !gesture) { undoFacePoint(); return; }
  cancelGesture();
  if (!history_.past.length) return;
  history_.future.push(history_.current);
  restoreSnapshot(history_.past.pop());
}

function redo() {
  cancelGesture();
  if (!history_.future.length) return;
  history_.past.push(history_.current);
  restoreSnapshot(history_.future.pop());
}

/** Vaihtaa koko suunnitelman (avaus, esimerkki, tyhjennys). Voi kumota. */
function replaceDoc(next) {
  cancelGesture();
  doc = next;
  selection = [];
  commit();
}

/* ---------- Välitallennus selaimen localStorageen ---------- */

let saveState = 'ok';        // 'ok' | 'error'

function saveDoc() {
  try {
    localStorage.setItem(STORAGE_DOC, history_.current);
    saveState = 'ok';
  } catch (err) {            // muisti täynnä tai estetty yksityisessä ikkunassa
    saveState = 'error';
  }
}

function savePrefs() {
  try { localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs)); } catch (err) { /* ei kriittinen */ }
}

function loadFromStorage() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_PREFS) || '{}');
    for (const key of Object.keys(prefs)) {
      if (typeof stored[key] === typeof prefs[key]) prefs[key] = stored[key];
    }
  } catch (err) { /* käytetään oletuksia */ }
  prefs.wallThickness = clamp(prefs.wallThickness || 20, 2, 100);
  try {
    const stored = localStorage.getItem(STORAGE_DOC);
    if (stored) doc = normalizeDoc(JSON.parse(stored));
  } catch (err) {
    // Lukukelvoton tallennus jätetään talteen toiselle avaimelle, ei tuhota.
    try { localStorage.setItem(STORAGE_DOC + '.rikki', localStorage.getItem(STORAGE_DOC)); } catch (e) { /* – */ }
  }
  history_.current = JSON.stringify(doc);
}

/* ---------- Mittojen muotoilu ja luku ---------- */

/** 345 → "3,45 m" tai "345 cm" projektin asetuksen mukaan. */
function formatLength(cm) {
  return doc.settings.unit === 'cm'
    ? String(round1(cm)).replace('.', ',') + ' cm'
    : (cm / 100).toFixed(2).replace('.', ',') + ' m';
}
const formatArea = (cm2, digits = 1) => (cm2 / 10000).toFixed(digits).replace('.', ',') + ' m²';

/** Lukee käyttäjän syöttämän luvun; hyväksyy sekä pilkun että pisteen. */
function parseNumber(text) {
  const value = Number(String(text).trim().replace(',', '.'));
  return String(text).trim() !== '' && Number.isFinite(value) ? value : null;
}
