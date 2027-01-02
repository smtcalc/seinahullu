'use strict';
/* ==========================================================================
   custom.js – omat kalusteet ja koneet sekä Omat-kirjasto

   Oma kohde on tavallinen kaluste, jolla on lisäksi:
     shape    'rect' | 'L' | 'round'
     corner   L-muodon puuttuva kulma: b/f = takana/edessä, l/r = vasen/oikea
     notch    puuttuvan kulman koko { w, h } (cm)
     flow     koneen levyn kulkusuunta: 'none' | 'right' | 'left'
     details  vapaaehtoiset tiedot, ks. DETAILS

   Omat-kirjasto on selaimen localStoragessa omalla avaimellaan, joten se on
   käytettävissä kaikissa piirustuksissa. Kirjastoon voi tallentaa minkä
   tahansa kalusteen, myös valmiin koneen omine huoltotiloineen.
   ========================================================================== */

const SHAPES = { rect: 'Suorakaide', L: 'L-muoto', round: 'Ympyrä tai soikio' };
const CORNERS = { fr: 'Edessä oikealla', fl: 'Edessä vasemmalla', br: 'Takana oikealla', bl: 'Takana vasemmalla' };
const FLOWS = { none: 'Ei linjakone', right: 'Vasemmalta oikealle', left: 'Oikealta vasemmalle' };

/** Koneen tiedot: [avain, nimi, yksikkö ja enimmäisarvo]. Ilman yksikköä kenttä on tekstiä. */
const DETAILS = [
  ['weight', 'Paino', 'kg', 100000], ['height', 'Korkeus', 'mm', 20000], ['level', 'Kuljetinkorkeus', 'mm', 5000],
  ['power', 'Sähkö'], ['air', 'Paineilma'], ['exhaust', 'Poisto'], ['note', 'Lisätiedot']
];

/* ---------- Symboli ---------- */

/** Puuttuvan kulman todellinen koko; kohteesta jää aina vähintään 5 cm jäljelle. */
const notchOf = f => ({ w: clamp(f.notch?.w ?? f.w / 2, 0, Math.max(0, f.w - 5)), h: clamp(f.notch?.h ?? f.h / 2, 0, Math.max(0, f.h - 5)) });

/** Kohteen vasen ja oikea reuna korkeudella y. */
function spanAt(f, y) {
  if (f.shape !== 'L') return [0, f.w];
  const n = notchOf(f), cut = f.corner[0] === 'b' ? y < n.h : y > f.h - n.h;
  if (!cut) return [0, f.w];
  return f.corner[1] === 'l' ? [n.w, f.w] : [0, f.w - n.w];
}

function outline(f) {
  const { w, h } = f;
  if (f.shape === 'round') return oval(w / 2, h / 2, w / 2, h / 2);
  if (f.shape !== 'L') return box(0, 0, w, h, 3);
  const n = notchOf(f), back = f.corner[0] === 'b', left = f.corner[1] === 'l';
  const x = left ? n.w : w - n.w, y = back ? n.h : h - n.h;       // sisäkulma
  const cx = left ? 0 : w, cy = back ? 0 : h;                     // puuttuva ulkokulma
  const ring = [[w - cx, cy], [x, cy], [x, y], [cx, y], [cx, h - cy], [w - cx, h - cy]];
  return `<path d="${pathOf(ring.map(([px, py]) => ({ x: px, y: py })))}"/>`;
}

const drawCustom = (w, h, color, f) => outline({ ...f, w, h });

/** Koneessa näkyvät lisäksi käyttäjän puoli (tumma palkki edessä) ja levyn kulkusuunta. */
function drawCustomMachine(w, h, color, item) {
  const f = { ...item, w, h }, [a, b] = spanAt(f, h - 1), panel = Math.min(26, (b - a) * 0.5);
  let svg = outline(f) + solid((a + b) / 2 - panel / 2, h - 5, panel, 5);
  if (f.flow !== 'none') {                // takareunassa, jotta nuoli ei jää nimen alle
    const r = h - railOf(f), [r0, r1] = spanAt(f, r);
    svg += `<path d="M${n2(r0)} ${n2(r)}h8M${n2(r1)} ${n2(r)}h-8" fill="none" stroke="#1f6fd6" stroke-width="3"/>`;     // kisko koneen päissä
    const y = Math.min(13, h * 0.2), [x0, x1] = spanAt(f, y), len = Math.min(46, (x1 - x0) * 0.5);
    svg += `<path transform="translate(${n2((x0 + x1) / 2)} ${n2(y)})${f.flow === 'left' ? ' scale(-1 1)' : ''}" ` +
      `d="M${n2(-len / 2)} 0h${n2(len)}m-8 -6l8 6l-8 6" fill="none" stroke="#1f6fd6" stroke-width="3"/>`;
  }
  return svg;
}

/** Kohteen nimi sen päällä: pienenee ja kääntyy tarvittaessa, jotta se mahtuu. */
function customLabel(f, size, theme) {
  let area = { x: 0, y: 0, w: f.w, h: f.h };
  if (f.shape === 'L') {                  // nimi L:n suurempaan haaraan, ei puuttuvaan kulmaan
    const n = notchOf(f), sx = f.corner[1] === 'l' ? 1 : -1, sy = f.corner[0] === 'b' ? 1 : -1;
    area = (f.w - n.w) * f.h > (f.h - n.h) * f.w
      ? { x: sx * n.w / 2, y: 0, w: f.w - n.w, h: f.h } : { x: 0, y: sy * n.h / 2, w: f.w, h: f.h - n.h };
  }
  const at = rotatePoint(area.x, area.y, f.rot), turned = Math.round(f.rot / 90) % 2 !== 0;
  const w = turned ? area.h : area.w, h = turned ? area.w : area.h;
  const need = f.name.length * size * 0.56 + 4, upright = need > w && h > w;
  const fit = clamp(size * (upright ? h : w) / need, size * 0.55, size);
  return label(f.x + at.x, f.y + at.y, f.name, fit, theme.ink, theme, { weight: 600, rot: upright ? -90 : 0 });
}

/* ---------- Kalustetyypit ja tietojen tarkistus ---------- */

const CUSTOM = { custom: true, defaults: { shape: 'rect' } };
FURNITURE_TYPES.customItem = { name: 'Oma kaluste', w: 100, h: 60, color: '#dbe4ea', draw: drawCustom, ...CUSTOM };
FURNITURE_TYPES.customMachine = {
  name: 'Oma kone', w: 120, h: 100, color: MACHINE_GREY, draw: drawCustomMachine, machine: true, ...CUSTOM, defaults: { shape: 'rect', flow: 'none' }
};

/** Poimii tuntemattomasta datasta vain oman kohteen sallitut kentät. num ja str tulevat normalizeDocista. */
function customFields(f, type, num, str) {
  const pick = (value, options, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const out = { shape: pick(f.shape, SHAPES, 'rect') };
  if (out.shape === 'L') {
    out.corner = pick(f.corner, CORNERS, 'fr');
    out.notch = { w: num(f.notch?.w, 50, 1, MAX_ITEM_SIZE), h: num(f.notch?.h, 30, 1, MAX_ITEM_SIZE) };
  }
  if (!type.machine) return out;
  out.flow = pick(f.flow, FLOWS, 'none');
  const details = {};
  for (const [key, , unit, max] of DETAILS) {
    const value = unit ? num(f.details?.[key], 0, 0, max) : str(f.details?.[key], '', key === 'note' ? 300 : 60);
    if (value) details[key] = value;
  }
  if (Object.keys(details).length) out.details = details;
  return out;
}

/* ---------- Omat-kirjasto ---------- */

const STORAGE_OWN = 'seinahullu.kirjasto', OWN_FORMAT = 'seinahullu-kirjasto';
let ownItems = [];
let ownRev = 0;                // kasvaa muutoksissa, jolloin kirjaston laatat piirretään uudelleen

/** Kohteen tiedot ilman paikkaa ja tunnistetta. */
function ownFields({ id, x, y, rot, ...fields }) {
  return JSON.parse(JSON.stringify(fields));
}
/** Vertailuavain, joka ei riipu kenttien järjestyksestä. */
const ownKey = item => JSON.stringify(ownFields(item), (k, v) =>
  (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** Tarkistaa kirjastotiedoston sisällön samoilla säännöillä kuin projektin kalusteet. */
function normalizeOwn(raw) {
  if (!raw || raw.format !== OWN_FORMAT || !Array.isArray(raw.items)) throw new Error('Tiedosto ei ole Seinähullu-kirjasto.');
  if (Number(raw.version) > DOC_VERSION) throw new Error('Kirjasto on tallennettu uudemmalla versiolla. Päivitä sivu ja yritä uudelleen.');
  return normalizeDoc({ format: 'seinahullu', version: raw.version, walls: [], furniture: raw.items }).furniture.map(f => ({ id: f.id, ...ownFields(f) }));
}

const ownFile = items => ({ format: OWN_FORMAT, version: DOC_VERSION, items });

function loadOwn() {
  let stored = null;
  try {
    stored = localStorage.getItem(STORAGE_OWN);
    ownItems = stored ? normalizeOwn(JSON.parse(stored)) : [];
  } catch (err) {
    ownItems = [];
    // Lukukelvoton kirjasto jätetään talteen toiselle avaimelle, ei tuhota.
    try { if (stored) localStorage.setItem(STORAGE_OWN + '.rikki', stored); } catch (e) { /* – */ }
  }
  ownRev++;
}

/** Muuttaa kirjastoa. Luetaan ensin tuorein versio, koska toinen välilehti on voinut muuttaa sitä. */
function changeOwn(fn) {
  loadOwn();
  const next = fn(ownItems);
  try {
    localStorage.setItem(STORAGE_OWN, JSON.stringify(ownFile(next)));
  } catch (err) {
    toast('Kirjastoon tallentaminen ei onnistunut. Selaimen muisti on täynnä tai estetty.');
    refreshUi();
    return false;
  }
  ownItems = next;
  ownRev++;
  refreshUi();
  return true;
}

/** Tallentaa kalusteen kirjastoon. Samanniminen korvataan vain, jos käyttäjä niin valitsee. */
async function saveToOwn(item) {
  const fields = ownFields(item);
  fields.name = fields.name.trim() || FURNITURE_TYPES[item.type].name;
  loadOwn();
  const same = ownItems.filter(o => o.name.toLowerCase() === fields.name.toLowerCase());
  if (same.some(o => ownKey(o) === ownKey(fields))) { toast(`${fields.name} on jo Omat-kirjastossa.`); refreshUi(); return; }
  let answer = 'new';
  if (same.length) {
    answer = await ask('Kirjastossa on jo samanniminen kohde', `Korvataanko ”${same[0].name}” vai tallennetaanko tämä uutena?`,
      [['new', 'Tallenna uutena'], ['replace', 'Korvaa']]);
  }
  if (answer === 'new') {
    fields.name = freeName(fields.name, ownItems);
    if (changeOwn(items => [...items, { id: newId('f'), ...fields }])) toast(`${fields.name} on nyt Omat-kirjastossa.`);
  } else if (answer === 'replace') {
    if (changeOwn(items => items.map(o => (o.id === same[0].id ? { id: o.id, ...fields } : o)))) toast(`${fields.name} päivitettiin kirjastoon.`);
  }
}

/** "Uuni" → "Uuni (2)", jos nimi on jo käytössä. */
function freeName(name, items) {
  const used = new Set(items.map(o => o.name.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const base = name.replace(/ \(\d+\)$/, '').slice(0, 52);
  let n = 2;
  while (used.has(`${base} (${n})`.toLowerCase())) n++;
  return `${base} (${n})`;
}

async function removeOwn(item) {
  const answer = await ask(`Poistetaanko ”${item.name}” kirjastosta?`, 'Piirustuksiin jo lisätyt kappaleet säilyvät.', [['ok', 'Poista']]);
  if (answer === 'ok') changeOwn(items => items.filter(o => o.id !== item.id));
}

function exportOwn() {
  loadOwn();
  if (!ownItems.length) { toast('Kirjasto on tyhjä.'); return; }
  download(new Blob([JSON.stringify(ownFile(ownItems), null, 2)], { type: 'application/json' }), 'json', 'seinahullu-kirjasto');
}

/** Lisää tiedoston kohteet kirjastoon. Täysin samat ohitetaan, eikä mitään korvata. */
function importOwn(data) {
  const incoming = normalizeOwn(data);
  let added = 0;
  const ok = changeOwn(items => {
    // Verrataan ilman nimen perään lisättyä numeroa, jotta saman tiedoston voi tuoda toistamiseen.
    const key = o => ownKey({ ...o, name: o.name.replace(/ \(\d+\)$/, '') });
    const next = [...items], known = new Set(items.map(key));
    for (const o of incoming) {
      if (known.has(key(o))) continue;
      known.add(key(o));
      next.push({ ...o, id: newId('f'), name: freeName(o.name.trim() || FURNITURE_TYPES[o.type].name, next) });
      added++;
    }
    return next;
  });
  if (!ok) return;
  prefs.library = 'own';
  savePrefs();
  showLibrary('furniture');
  toast(added ? `Kirjastoon lisättiin ${added} ${added === 1 ? 'kohde' : 'kohdetta'}.` : 'Tiedoston kohteet ovat jo kirjastossa.');
}

LIBRARIES.own = {
  name: 'Omat',
  get groups() { return [['Tyhjät pohjat', ['customItem', 'customMachine']], ['Tallennetut', ownItems.map(o => 'own:' + o.id)]]; },
  note: 'Lisää pohja ja anna sille nimi ja mitat. Valitun kalusteen tai koneen saat talteen Tallenna kirjastoon -painikkeella.'
};

// Toisessa välilehdessä tehty muutos näkyy heti täälläkin.
window.addEventListener('storage', e => { if (e.key === STORAGE_OWN) { loadOwn(); refreshUi(); } });
