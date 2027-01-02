'use strict';
/* ==========================================================================
   ui.js – yläpalkki, työkalut, kirjasto, ominaisuuspaneeli ja käynnistys
   ========================================================================== */

const $ = id => document.getElementById(id);

/** Pieni apuri DOM-elementtien luontiin. Teksti lisätään aina tekstinä, ei HTML:nä. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

const ICONS = {
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3', redo: 'm15 5 5 5-5 5M20 10H10a6 6 0 0 0 0 12h3',
  layers: 'm12 3 9 5-9 5-9-5 9-5M3 12.5l9 5 9-5M3 17l9 5 9-5', open: 'M3 19V5h6l2 3h10v11z', save: 'M12 3v12m-5-5 5 5 5-5M4 20h16',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9h.01',
  minus: 'M5 12h14', plus: 'M5 12h14M12 5v14', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  select: 'M5 3l14 8-6 2-2 6z', wall: 'M3 21V3h18v5H8v13z', room: 'M4 4h16v16H4zM9 15l3-7 3 7M10 13h4',
  text: 'M5 7V4h14v3M12 4v16M9 20h6', dim: 'M3 12h18M3 7v10M21 7v10M7 9l-4 3 4 3M17 9l4 3-4 3',
  openings: 'M4 20V5M4 20h16M4 5a15 15 0 0 1 15 15', furniture: 'M6 11V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4M3 11h3v4h12v-4h3v7H3zM5 18v2M19 18v2',
  rotate: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7', copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  flipX: 'M12 3v18M9 7 3 17h6zM15 7l6 10h-6z', flipY: 'M3 12h18M7 9 17 3v6zM7 15l10 6v-6z',
  front: 'M12 19V5M6 11l6-6 6 6', back: 'M12 5v14M6 13l6 6 6-6',
  line: 'M2 9h5v6H2zM9.5 9h5v6h-5zM17 9h5v6h-5zM7 12h2.5M14.5 12H17', pack: 'M3 5v14M21 5v14M5 12h5m-3-3 3 3-3 3M19 12h-5m3-3-3 3 3 3',
  bookmark: 'M6 3h12v18l-6-5-6 5z', close: 'M6 6l12 12M18 6 6 18',
  collapse: 'M4 4h16v16H4zM9 4v16M16 9l-3 3 3 3', chevron: 'm6 9 6 6 6-6'
};

/** Kuvake on vakiomerkkijono, joten innerHTML on tässä turvallinen. */
function icon(name) {
  const span = el('span', { className: 'icon' });
  span.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  return span;
}

const iconButton = (name, text, onclick, title = text) =>
  el('button', { type: 'button', title, onclick }, icon(name), el('span', {}, text));

/* ---------- Ilmoitukset ---------- */

let toastTimer = 0;
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}

/** Kysymysikkuna. Palauttaa valitun painikkeen arvon, tai '' jos käyttäjä peruu. */
function ask(title, text, choices) {
  const dialog = $('dialog-ask');
  $('ask-title').textContent = title;
  $('ask-text').textContent = text;
  $('ask-buttons').replaceChildren(el('button', { value: '' }, 'Peruuta'),
    ...choices.map(([value, name], i) => el('button', { value, className: i === choices.length - 1 ? 'primary' : '' }, name)));
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
}

/* ---------- Työkalut ja kirjasto ---------- */

let libraryTab = null;         // null | 'openings' | 'furniture'

const TOOLS = [
  { id: 'select', name: 'Valitse ja siirrä', short: 'Valitse', key: 'V', run: () => showLibrary(null) },
  { id: 'wall', name: 'Piirrä seinä', short: 'Seinä', key: 'S', run: () => setTool('wall') },
  { id: 'openings', name: 'Ovet ja ikkunat', short: 'Ovet', key: 'O', run: () => toggleLibrary('openings') },
  { id: 'furniture', name: 'Kalusteet', short: 'Kalusteet', key: 'K', run: () => toggleLibrary('furniture') },
  { id: 'room', name: 'Nimeä huone', short: 'Huone', key: 'H', run: () => setTool('room') },
  { id: 'dim', name: 'Mittajana', short: 'Mitta', key: 'M', run: () => setTool('dim') },
  { id: 'text', name: 'Muistiinpano', short: 'Teksti', key: 'T', run: () => setTool('text') }
];

function buildTools() {
  $('tools').append(...TOOLS.map(t => el('button', { type: 'button', title: `${t.name} (${t.key})`, onclick: t.run, 'data-tool': t.id },
    icon(t.id), el('span', { className: 'long' }, t.name), el('span', { className: 'short' }, t.short), el('kbd', {}, t.key))),
    el('button', { type: 'button', id: 'btn-compact', onclick: () => setCompact(!prefs.toolsCompact) },
      icon('collapse'), el('span', { className: 'long' }, 'Pienennä paneeli'), el('kbd', {}, 'P')));
}

/** Pienennetty työkalupaneeli näyttää vain kuvakkeet; kirjasto aukeaa niiden viereen. */
function setCompact(compact) {
  prefs.toolsCompact = compact;
  savePrefs();
  refreshUi();
  requestRender();
}

/** P-näppäin: pienentää molemmat paneelit tai palauttaa ne. */
function togglePanels() {
  prefs.propsOpen = prefs.toolsCompact;
  setCompact(!prefs.toolsCompact);
}

function showLibrary(tab) {
  libraryTab = tab;
  setTool('select');
}

/** Avoimen kirjaston painike sulkee kirjaston. */
function toggleLibrary(tab) {
  const open = libraryTab === tab && ['select', 'place', 'line'].includes(tool);
  showLibrary(open ? null : tab);
}

/** Lattiaviivan piirto annetulla tyylillä. */
function startLineTool(style) {
  prefs.lineStyle = style;
  prefs.library = 'production';
  savePrefs();
  libraryTab = 'furniture';
  setTool('line');
}

function lineTile(style) {
  const tile = el('button', { type: 'button', className: 'tile', 'data-type': 'line:' + style, title: `${LINE_STYLES[style]}: klikkaa ja piirrä lattiaan`, onclick: () => startLineTool(style) });
  tile.innerHTML = `<svg viewBox="0 0 160 60" aria-hidden="true">${markStroke('<path d="M12 46L62 14H148"', style === 'hazard' ? 11 : 8, MARK_YELLOW, style)}</svg>`;
  tile.append(el('span', {}, LINE_STYLES[style]));
  return tile;
}

const THICKNESSES = [['Ulkoseinä', 20], ['Kantava seinä', 15], ['Väliseinä', 10]];

/** Kirjastolaatta: raahaa piirustukseen, tai klikkaa ja osoita paikka. */
function libraryTile(kind, type, preset = null) {
  const base = (kind === 'openings' ? OPENING_TYPES : FURNITURE_TYPES)[type];
  const def = preset ? { ...base, ...preset } : { ...base, ...base.defaults, type };
  const tile = el('button', { type: 'button', className: 'tile', 'data-type': preset ? 'own:' + preset.id : type, title: `${def.name}: raahaa piirustukseen tai klikkaa ja osoita paikka` });
  const arm = () => setTool('place', { kind, type, preset });

  const area = kind === 'furniture' && drawnBox(def);
  const art = kind === 'openings'
    ? { box: `${-def.width / 2 - 8} -16 ${def.width + 16} ${Math.max(60, type === 'door' ? 118 : 100)}`,
        svg: `<path d="M${-def.width / 2 - 8} -10H${def.width / 2 + 8}V10H${-def.width / 2 - 8}Z" fill="var(--ink)"/>` +
          `<g fill="var(--panel)" stroke="var(--ink)" stroke-width="2.4"><rect x="${-def.width / 2}" y="-11" width="${def.width}" height="22" stroke="none"/>${def.draw(def.width, 20)}</g>` }
    : { box: `${n2(area.x0 + def.w / 2 - 4)} ${n2(area.y0 + def.h / 2 - 4)} ${n2(area.x1 - area.x0 + 8)} ${n2(area.y1 - area.y0 + 8)}`,
        svg: `<g fill="${def.color}" stroke="#39434d" stroke-width="${n2(Math.max(area.x1 - area.x0, area.y1 - area.y0) / 60)}" stroke-linejoin="round">${symbolSvg(def)}</g>` };
  tile.innerHTML = `<svg viewBox="${art.box}" aria-hidden="true">${art.svg}</svg>`;
  // Pehmeä tavuviiva yhdyssanan saumaan, jotta pitkä nimi katkeaa siististi.
  tile.append(el('span', {}, def.name.replace(/(\p{L}{3})(?=vaunu|kaappi|hylly|pöytä|karuselli|kuljetin)/gu, '$1\u00ad')));

  tile.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (tile.hasPointerCapture(e.pointerId)) tile.releasePointerCapture(e.pointerId);
    libraryDrag = { cx: e.clientX, cy: e.clientY };
    arm();
  });
  tile.addEventListener('click', e => {
    if (e.detail !== 0) return;            // näppäimistöllä: kaluste näkymän keskelle
    arm();
    if (kind === 'furniture') placeItem(visibleCenter());
  });
  return tile;
}

/** Omat-kirjaston laatta: kohde ja poistopainike. */
function ownTile(id) {
  const item = ownItems.find(o => o.id === id), remove = `Poista kirjastosta: ${item.name}`;
  return el('div', { className: 'own-tile' }, libraryTile('furniture', item.type, item),
    el('button', { type: 'button', className: 'remove', title: remove, 'aria-label': remove, onclick: () => removeOwn(item) }, icon('close')));
}

const furnitureTile = t => (t.startsWith('line:') ? lineTile(t.slice(5)) : t.startsWith('own:') ? ownTile(t.slice(4)) : libraryTile('furniture', t));

let libraryKey = '';
function refreshLibrary() {
  if (tool === 'wall') libraryTab = null;
  const mode = tool === 'wall' ? 'wall' : libraryTab;
  const key = mode === 'wall' ? 'wall' + prefs.wallThickness + prefs.wallMeasure : mode === 'furniture' ? 'furniture' + prefs.library + (prefs.library === 'own' ? ownRev : '') : String(mode);
  if (key !== libraryKey) {                // laatat rakennetaan vain, kun sisältö vaihtuu
    libraryKey = key;
    const box_ = $('library');
    box_.replaceChildren();
    if (mode === 'wall') {
      const set = v => { prefs.wallThickness = v; savePrefs(); refreshUi(); requestRender(); };
      const inner = innerMode();
      const measure = (id, name) => el('button', { type: 'button', className: inner === (id === 'inner') ? 'on' : '', 'aria-pressed': inner === (id === 'inner'),
        onclick: () => { cancelGesture(); prefs.wallMeasure = id; savePrefs(); refreshUi(); } }, name);
      box_.append(el('h2', {}, 'Piirretään'),
        el('div', { className: 'segmented', role: 'group', 'aria-label': 'Seinän mitta' }, measure('inner', 'Sisämitta'), measure('center', 'Keskilinja')),
        el('p', { className: 'note' }, inner ? 'Piirrä huoneen sisäpintaa. Paksuus lisätään ulkopuolelle.' : 'Mitta on seinän keskeltä keskelle.'));
      if (inner) box_.append(el('div', { className: 'actions' }, iconButton('flipY', 'Vaihda puoli', flipFaces, 'Seinä piirretyn pinnan toiselle puolelle (R)')));
      box_.append(el('h2', {}, 'Seinän paksuus'),
        el('div', { className: 'presets' }, THICKNESSES.map(([name, cm]) =>
          el('button', { type: 'button', className: prefs.wallThickness === cm ? 'on' : '', onclick: () => set(cm) }, el('span', {}, name), el('b', {}, `${cm} cm`)))),
        numberField('thickness-new', 'Muu paksuus', prefs.wallThickness, 'cm', 2, 100, set));
    } else if (mode === 'openings') {
      box_.append(el('h2', {}, 'Ovet ja ikkunat'), el('div', { className: 'tiles' }, Object.keys(OPENING_TYPES).map(t => libraryTile('openings', t))));
    } else if (mode === 'furniture') {
      if (!Object.hasOwn(LIBRARIES, prefs.library)) prefs.library = 'home';
      const library = LIBRARIES[prefs.library];
      box_.append(el('div', { className: 'segmented library-switch', role: 'group', 'aria-label': 'Kalustekirjasto' }, Object.entries(LIBRARIES).map(([id, l]) =>
        el('button', { type: 'button', className: id === prefs.library ? 'on' : '', 'aria-pressed': id === prefs.library,
          onclick: () => { prefs.library = id; savePrefs(); setTool('select'); } }, l.name))));
      if (library.note) box_.append(el('p', { className: 'note' }, library.note));
      for (const [name, types] of library.groups) {
        box_.append(el('h2', {}, name), types.length ? el('div', { className: 'tiles' }, types.map(furnitureTile)) : el('p', { className: 'note' }, 'Ei vielä tallennettuja kohteita.'));
      }
      if (prefs.library === 'own') {
        box_.append(el('div', { className: 'actions' }, iconButton('open', 'Tuo', openLibraryFile, 'Tuo kirjasto .json-tiedostosta'),
          iconButton('save', 'Vie', exportOwn, 'Tallenna kirjasto .json-tiedostoon')));
      }
    }
    box_.scrollTop = 0; box_.scrollLeft = 0;
  }
  document.querySelector('.left').classList.toggle('compact', prefs.toolsCompact);
  const compactTitle = prefs.toolsCompact ? 'Laajenna paneeli (P)' : 'Pienennä paneeli (P)';
  $('btn-compact').title = compactTitle;
  $('btn-compact').setAttribute('aria-label', compactTitle);
  $('btn-compact').setAttribute('aria-expanded', !prefs.toolsCompact);
  for (const b of $('tools').querySelectorAll('[data-tool]')) {
    const id = b.dataset.tool;
    const on = tool === 'place' ? id === placing.kind
      : tool === 'line' ? id === 'furniture'
      : tool === 'select' && libraryTab ? id === libraryTab : id === tool;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  }
  for (const t of $('library').querySelectorAll('.tile')) t.classList.toggle('on', t.dataset.type === (tool === 'line' ? 'line:' + prefs.lineStyle : tool === 'place' && (placing.preset ? 'own:' + placing.preset.id : placing.type)));
}

/* ---------- Lomakekentät ---------- */

const decimal = v => String(round1(v)).replace('.', ',');

/** optional: kentän saa jättää tyhjäksi, jolloin arvo on null. */
function numberField(key, name, value, unit, min, max, apply, optional = false) {
  const input = el('input', { type: 'text', inputMode: 'decimal', value: value === null ? '' : decimal(value), 'data-key': key, autocomplete: 'off' });
  // Enter, kentästä poistuminen ja change voivat kaikki laueta samasta syötteestä: kirjataan vain kerran.
  let applied = input.value;
  const submit = () => {
    if (input.value === applied) return;
    const v = parseNumber(input.value);
    if (optional && !input.value.trim()) { applied = input.value; apply(null); return; }
    if (v === null) { input.value = applied; toast('Kirjoita mitta numeroina, esimerkiksi 345.'); return; }
    applied = input.value;
    apply(clamp(v, min, max));
  };
  input.addEventListener('change', submit);
  input.addEventListener('blur', submit);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') submit();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const v = parseNumber(input.value) ?? value;
      input.value = decimal(clamp(v + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1), min, max));
    }
  });
  input.addEventListener('focus', () => input.select());
  return el('label', { className: 'field number' }, el('span', {}, name), el('span', { className: 'with-unit' }, input, el('i', {}, unit)));
}

function textField(key, name, value, apply, { multiline = false, list = null, max = 60 } = {}) {
  const input = el(multiline ? 'textarea' : 'input', { value, 'data-key': key, maxLength: max, autocomplete: 'off' });
  if (multiline) input.rows = 4;
  input.addEventListener('change', () => apply(input.value));
  if (!multiline) input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  if (!list) return el('label', { className: 'field' }, el('span', {}, name), input);
  // Tavallinen valikko eikä datalist: selain piilottaisi siitä nimet, jotka eivät sisällä kentän nykyistä tekstiä.
  const known = list.includes(value);
  const pick = el('select', { title: 'Valmiit nimet', 'aria-label': 'Valmiit nimet', onchange: e => apply(e.target.value) },
    known ? null : el('option', { value: '', selected: true, disabled: true, hidden: true }, ''),
    list.map(n => el('option', { value: n, selected: n === value }, n)));
  input.setAttribute('aria-label', name);
  return el('div', { className: 'field' }, el('span', {}, name), el('span', { className: 'with-unit with-list' }, input, pick, el('i', {}, '▾')));
}

function selectField(name, options, value, apply) {
  return el('label', { className: 'field' }, el('span', {}, name),
    el('select', { onchange: e => apply(e.target.value) }, options.map(([v, t]) => el('option', { value: v, selected: String(v) === String(value) }, t))));
}

function colorField(value, colors, apply) {
  return el('div', { className: 'field' }, el('span', {}, 'Väri'), el('div', { className: 'swatches' },
    colors.map(c => {
      const b = el('button', { type: 'button', className: c === value ? 'on' : '', title: c, 'aria-label': `Väri ${c}`, onclick: () => apply(c) });
      b.style.background = c;
      return b;
    }),
    el('input', { type: 'color', value, title: 'Oma väri', 'aria-label': 'Oma väri', onchange: e => apply(e.target.value) })));
}

const row = (...nodes) => el('div', { className: 'row' }, nodes);
const info = (name, value) => el('div', { className: 'info' }, el('span', {}, name), el('b', {}, value));

/* ---------- Ominaisuuspaneeli ---------- */

const KIND_NAMES = { walls: 'Seinä', rooms: 'Huone', texts: 'Muistiinpano', dims: 'Mittajana', lines: 'Lattiaviiva' };
const ROOM_NAMES = ['Olohuone', 'Keittiö', 'Makuuhuone', 'Kylpyhuone', 'WC', 'Sauna', 'Eteinen', 'Työhuone', 'Vaatehuone', 'Kodinhoitohuone', 'Varasto', 'Tekninen tila', 'Parveke'];

/** Muutos kohteeseen: haetaan elävä olio, koska kumoaminen vaihtaa olioita. */
const change = (id, fn) => value => {
  const found = findItem(id);
  if (!found) return;
  fn(found.item, value);
  commit();
};

let keepRoom = { id: null, side: 0 };     // huone, jonka sisämitta säilyy väliseinän paksuutta muutettaessa

function panelContent() {
  const found = selection.map(findItem).filter(Boolean);
  if (!found.length) return projectSummary();
  const actions = [];
  const { kind, item } = found[0], single = found.length === 1;

  if (found.some(f => f.kind === 'furniture')) actions.push(iconButton('rotate', 'Käännä 90°', () => rotateSelection(), 'Käännä 90° (R)'));
  if (!(single && kind === 'rooms')) actions.push(iconButton('copy', 'Kopioi', duplicateSelection, 'Kopioi (Ctrl+D)'));
  actions.push(iconButton('trash', 'Poista', deleteSelection, 'Poista (Delete)'));
  const actionRow = el('div', { className: 'actions' }, actions);
  if (!single) {
    const out = [panelHead(`${found.length} kohdetta valittu`, 'propsOpen')], machines = found.filter(f => f.kind === 'furniture' && isInline(f.item)).map(f => f.item);
    const line = machines.length === found.length && lineOf(machines[0]);
    if (line && machines.every(f => line.items.includes(f))) out.push(...linePanel(line));
    else if (machines.length > 1) out.push(el('div', { className: 'actions' }, iconButton('line', 'Tee linjaksi', () => alignLine(machines), 'Asettaa valitut linjakoneet peräkkäin samalle kuljetinlinjalle')));
    return [...out, actionRow];
  }

  const id = item.id;
  const set = key => change(id, (o, v) => { o[key] = v; });
  const title = kind === 'openings' ? OPENING_TYPES[item.type].name : kind === 'furniture' ? FURNITURE_TYPES[item.type].name : KIND_NAMES[kind];
  const out = [panelHead(title, 'propsOpen')];

  if (kind === 'walls') {
    out.push(numberField('length', 'Pituus (keskilinja)', wallLength(item), 'cm', 5, 100000, change(id, (w, v) => setWallLength(w, v))));
    // Sisämittaa voi muokata, kun seinän sillä puolella on tasan yksi oma pinta.
    innerSides(item).forEach((s, i) => {
      const room = doc.rooms.find(r => faceAt(r.x, r.y) === s.face);
      const name = `Sisämitta${room ? ', ' + room.name : ''}`;
      const sameSide = innerSides(item).filter(o => o.side.d.x * s.side.d.x + o.side.d.y * s.side.d.y > 0);
      if (s.side.walls.size === 1 && sameSide.length === 1) {
        out.push(numberField('inner' + i, name, s.length, 'cm', 5, 100000,
          change(id, (w, v) => setWallLength(w, Math.max(5, wallLength(w) + v - s.length)))));
      } else out.push(info(name, formatLength(s.length)));
    });
    // Kahden huoneen välissä käyttäjä valitsee, kumman mitta säilyy. Ulkoseinä kasvaa aina ulospäin.
    const rooms = wallRooms(item), between = rooms[1].length && rooms[-1].length;
    const keep = between && keepRoom.id === id ? keepRoom.side : 0;
    const setThickness = change(id, (w, v) => setWallThickness(w, v, keep));
    const names = side => rooms[side].map(f => roomOf(f)?.name || 'nimetön tila').join(', ');
    out.push(numberField('thickness', 'Paksuus', item.thickness, 'cm', 2, 100, setThickness),
      el('div', { className: 'presets' }, THICKNESSES.map(([name, cm]) =>
        el('button', { type: 'button', className: item.thickness === cm ? 'on' : '', onclick: () => setThickness(cm) }, el('span', {}, name), el('b', {}, `${cm} cm`)))));
    if (between) out.push(selectField('Paksuutta muutettaessa', [[0, 'Jaa muutos tasan'], [1, `Säilytä: ${names(1)}`], [-1, `Säilytä: ${names(-1)}`]], keep,
      v => { keepRoom = { id, side: Number(v) }; refreshPanelSoon(); }));
    else if (rooms[1].length || rooms[-1].length) out.push(el('p', { className: 'note' }, 'Paksuus muuttuu ulospäin, sisämitta säilyy.'));
    out.push(
      info('Kulma', `${decimal(angleOf(item.x1, item.y1, item.x2, item.y2))}°`));
  } else if (kind === 'openings') {
    const L = wallLength(wallById(item.wallId));
    out.push(
      numberField('width', 'Leveys', item.width, 'cm', 20, Math.max(20, Math.floor(L)), change(id, (o, v) => { o.width = v; o.pos = clampOpening(o.pos, v, L); })),
      numberField('edge', 'Etäisyys seinän alusta', Math.max(0, item.pos - item.width / 2), 'cm', 0, L, change(id, (o, v) => { o.pos = clampOpening(v + o.width / 2, o.width, L); })));
    if (OPENING_TYPES[item.type].flips) {
      out.push(el('div', { className: 'actions' },
        iconButton('flipX', 'Vaihda kätisyys', () => set('flipX')(!item.flipX)), iconButton('flipY', 'Vaihda puoli', () => set('flipY')(!item.flipY))));
    }
  } else if (kind === 'furniture') {
    const { models, note, generic, caption, custom, colors, machine, inline } = FURNITURE_TYPES[item.type], model = modelOf(item);
    out.push(textField('name', caption || custom ? 'Nimi, näkyy piirustuksessa' : 'Nimi', item.name, set('name')));
    if (models) {
      const options = models.map(m => [m.code, m.label]);
      if (!model) options.unshift(['', generic ? 'Oma koko' : 'Oma koko, ei tuotekoodia']);
      out.push(selectField('Malli, leveys × syvyys mm', options, model ? model.code : '', change(id, (f, v) => keepLine(f, () => applyModel(f, v)))));
      if (model && !generic) out.push(info('Tuotekoodi', model.code));
    }
    if (note) out.push(el('p', { className: 'note' }, note));
    if (machine && model) out.push(...machineInfo(FURNITURE_TYPES[item.type], model).map(([name, value]) => info(name, value)));
    if (inline) {
      out.push(selectField('Levyn kulkusuunta', [['', 'Vasemmalta oikealle'], ['1', 'Oikealta vasemmalle']], item.mirror ? '1' : '',
        change(id, (o, v) => { if (v) o.mirror = true; else delete o.mirror; })));
    }
    if (custom) out.push(...customPanel(id, item));
    if (isInline(item)) {
      out.push(numberField('rail', 'Kiinteä kisko etureunasta', railOf(item), 'cm', 0, item.h, change(id, (f, v) => keepLine(f, () => { f.rail = v; }))));
      if (item.rail === undefined && FURNITURE_TYPES[item.type].rail === undefined) out.push(el('p', { className: 'note' }, 'Kiskon paikka on arvio. Mittaa se koneesta, niin linja menee oikein.'));
      const line = lineOf(item);
      if (line) out.push(...linePanel(line));
    }
    if (machine) {
      const service = serviceOf(item);
      const side = key => numberField('service-' + key, SERVICE_SIDES[key], service[key], 'cm', 0, 1000, change(id, (o, v) => { o.service = { ...serviceOf(o), [key]: v }; }));
      out.push(el('h3', {}, 'Huoltotila koneen ympärillä'), row(side('front'), side('back')), row(side('left'), side('right')));
      for (const text of checks().service.get(id) || []) out.push(el('p', { className: 'note warn' }, `Huoltotilassa on jotain: ${text.replace(/^./, c => c.toLowerCase())}`));
    }
    const size = key => change(id, (f, v) => keepLine(f, () => { f[key] = v; }));
    if (custom && machine) out.push(...detailsPanel(id, item));
    if (custom) out.push(el('h3', {}, 'Koko ja väri'));
    out.push(row(numberField('w', 'Leveys', item.w, 'cm', 5, MAX_ITEM_SIZE, size('w')), numberField('h', 'Pituus', item.h, 'cm', 5, MAX_ITEM_SIZE, size('h'))),
      numberField('rot', 'Kiertokulma', item.rot, '°', -360, 360, change(id, (o, v) => { o.rot = (v + 360) % 360; })),
      colorField(item.color, colors || FURNITURE_COLORS, set('color')),
      el('div', { className: 'actions' }, iconButton('front', 'Eteen', () => restack(id, true), 'Tuo päällimmäiseksi'), iconButton('back', 'Taakse', () => restack(id, false), 'Vie alimmaiseksi'),
        iconButton('bookmark', 'Tallenna kirjastoon', () => saveToOwn(findItem(id).item), 'Tallenna Omat-kirjastoon, josta sen saa kaikkiin piirustuksiin')));
  } else if (kind === 'rooms') {
    const face = faceAt(item.x, item.y);
    out.push(textField('name', 'Nimi', item.name, change(id, (o, v) => { o.name = v.trim() || 'Huone'; }), { list: ROOM_NAMES }));
    if (face) {
      out.push(info('Pinta-ala', formatArea(face.area, 2)),
        info('Piiri', formatLength(face.sides.reduce((s, e) => s + e.length, 0))));
    } else out.push(el('p', { className: 'note warn' }, 'Nimi ei ole suljetun alueen sisällä, joten pinta-alaa ei voi laskea. Siirrä nimi huoneeseen tai sulje seinät.'));
    out.push(colorField(item.color, ROOM_COLORS, set('color')));
  } else if (kind === 'texts') {
    out.push(textField('text', 'Teksti', item.text, change(id, (o, v) => {
      if (v.trim()) o.text = v; else doc.texts = doc.texts.filter(t => t.id !== id);
    }), { multiline: true, max: 1000 }), numberField('size', 'Tekstin korkeus piirustuksessa', item.size, 'cm', 5, 200, set('size')));
  } else if (kind === 'lines') {
    out.push(numberField('length', 'Pituus', wallLength(item), 'cm', 5, 100000, change(id, (l, v) => {
      const d = wallDir(l);
      l.x2 = l.x1 + d.x * v; l.y2 = l.y1 + d.y * v;
    })), numberField('lineWidth', 'Viivan leveys', item.width, 'cm', 1, 50, set('width')),
    selectField('Tyyli', Object.entries(LINE_STYLES), item.style, set('style')), colorField(item.color, MARK_COLORS, set('color')));
  } else if (kind === 'dims') {
    out.push(info('Pituus', formatLength(dist(item.x1, item.y1, item.x2, item.y2))),
      numberField('offset', 'Etäisyys mitattavasta', item.offset, 'cm', -5000, 5000, set('offset')));
  }
  out.push(actionRow);
  return out;
}

/** Tuotantolinjan tiedot, huomiot ja toiminnot. */
function linePanel(line) {
  const whole = selection.length === line.items.length;
  return [el('h3', {}, 'Linja'), info('Koneita', String(line.items.length)), info('Kokonaispituus', formatLength(line.length)),
    line.level && info('Yhteinen kuljetinkorkeus', `${[...new Set(line.level)].join('\u2060–\u2060')}\u00a0mm`),
    ...line.issues.map(text => el('p', { className: 'note warn' }, text)), ...line.notes.map(text => el('p', { className: 'note' }, text)),
    el('div', { className: 'actions' },
      !whole && iconButton('line', 'Valitse linja', () => { selection = line.items.map(f => f.id); refreshUi(); requestRender(); }, 'Valitse kaikki linjan koneet, esimerkiksi siirtoa varten'),
      line.gaps.some(g => Math.abs(g) >= 0.1) && iconButton('pack', 'Tiivistä linja', () => alignLine(line.items.map(f => findItem(f.id).item)), 'Poistaa välit ja päällekkäisyydet. Linjan alkupään kone pysyy paikallaan.'))
  ].filter(Boolean);
}

/** Oman kohteen muoto ja koneen kulkusuunta. */
function customPanel(id, item) {
  const out = [selectField('Muoto', Object.entries(SHAPES), item.shape, change(id, (f, v) => {
    f.shape = v;
    if (v === 'L') Object.assign(f, { corner: 'fr', notch: { w: round1(f.w / 2), h: round1(f.h / 2) } });
    else { delete f.corner; delete f.notch; }
  }))];
  if (item.shape === 'L') {
    const n = notchOf(item);
    const side = (key, name, size) => numberField('notch-' + key, name, n[key], 'cm', 1, Math.max(1, size - 5), change(id, (f, v) => { f.notch = { ...notchOf(f), [key]: v }; }));
    out.push(selectField('Puuttuva kulma', Object.entries(CORNERS), item.corner, change(id, (f, v) => { f.corner = v; })),
      row(side('w', 'Kulman leveys', item.w), side('h', 'Kulman pituus', item.h)));
  }
  if (item.flow) out.push(selectField('Levyn kulkusuunta', Object.entries(FLOWS), item.flow, change(id, (f, v) => { f.flow = v; })));
  return out;
}

/** Oman koneen vapaaehtoiset tiedot. */
function detailsPanel(id, item) {
  const apply = key => change(id, (f, v) => {
    const { [key]: old, ...rest } = f.details || {};
    const value = typeof v === 'string' ? v.trim() : v;
    if (value) rest[key] = value;
    if (Object.keys(rest).length) f.details = rest; else delete f.details;
  });
  return [el('h3', {}, 'Tiedot, voit jättää tyhjäksi'), ...DETAILS.map(([key, name, unit, max]) => (unit
    ? numberField('detail-' + key, name, item.details?.[key] ?? null, unit, 0, max, apply(key), true)
    : textField('detail-' + key, name, item.details?.[key] ?? '', apply(key), key === 'note' ? { multiline: true, max: 300 } : {})))];
}

/** Paneeli, kun mitään ei ole valittu: huoneet ja huomiot. */
function projectSummary() {
  return [...roomSummary(), ...checkSummary()];
}

/** Koko suunnitelman huomiot. Klikkaus valitsee kohteet. */
function checkSummary() {
  const { list } = checks();
  if (!list.length) return [];
  const head = panelHead('Huomiot', 'checksOpen', String(list.length));
  head.classList.add('warn');
  return [head, prefs.checksOpen && el('div', { className: 'check-list' }, list.map(({ text, ids }) =>
    el('button', { type: 'button', title: 'Näytä kohde', onclick: () => { setTool('select'); selection = [...ids]; refreshUi(); requestRender(); } }, text)))].filter(Boolean);
}

function roomSummary() {
  // Parvekkeet listan loppuun, koska ne eivät ole mukana summassa.
  const all = geometry().faces.map(face => ({ face, room: roomOf(face) }));
  if (!all.length) return [];
  const faces = [...all.filter(f => !isBalcony(f.room)), ...all.filter(f => isBalcony(f.room))];
  return [
    panelHead('Huoneet', 'roomsOpen', formatArea(areaTotals().rooms)),
    el('div', { className: 'room-list' }, faces.map(({ face, room }) => {
      return el('button', { type: 'button', title: room ? 'Valitse huone' : 'Anna huoneelle nimi', onclick: () => (room
        ? (setTool('select'), selection = [room.id], refreshUi(), requestRender()) : addRoom(face.center)) },
      el('span', { className: room ? '' : 'unnamed' }, room ? room.name + (isBalcony(room) ? ' (ei summassa)' : '') : 'Nimeä huone'), el('b', {}, formatArea(face.area)));
    }))
  ];
}

/** Kelluvan paneelin otsikko, josta paneelin saa auki ja kiinni. pref = asetus, joka muistaa tilan. */
function panelHead(title, pref, value = '') {
  const open = prefs[pref];
  return el('h2', { className: 'panel-head' }, el('button', {
    type: 'button', 'aria-expanded': open, title: open ? 'Piilota' : 'Näytä', 'data-key': 'head',
    onclick: () => { prefs[pref] = !open; savePrefs(); refreshPanelSoon(); requestRender(); }
  }, el('span', {}, title), value && el('b', {}, value), icon('chevron')));
}

function restack(id, front) {
  const item = findItem(id).item, rest = doc.furniture.filter(f => f !== item);
  doc.furniture = front ? [...rest, item] : [item, ...rest];
  commit();
}

let panelQueued = false;
let panelPressed = false;      // painallus paneelin painikkeessa on kesken
/** Paneeli rakennetaan tapahtuman jälkeen, jotta Tab-siirtymä kentästä toiseen toimii. */
function refreshPanelSoon() {
  if (panelQueued) return;
  panelQueued = true;
  setTimeout(() => {
    panelQueued = false;
    if (panelPressed) return;               // painike ei saa vaihtua ennen kuin klikkaus on valmis
    const panel = $('properties'), key = panel.contains(document.activeElement) && document.activeElement.dataset.key;
    panel.replaceChildren(...panelContent());
    panel.classList.toggle('has-selection', selection.length > 0);
    panel.classList.toggle('collapsed', !(selection.length ? prefs.propsOpen : prefs.roomsOpen));
    panel.classList.toggle('blank', !panel.childElementCount);
    if (key) panel.querySelector(`[data-key="${key}"]`)?.focus();
  }, 0);
}

/** Siirtää kohdistuksen paneelin kenttään, esim. uuden huoneen nimeen. */
function focusField(key) {
  prefs.propsOpen = true;
  setTimeout(() => {
    const field = $('properties').querySelector(`[data-key="${key}"]`);
    if (field) { field.focus(); field.select(); }
  }, 30);
}

/* ---------- Näkymä-valikko ---------- */

function buildViewMenu() {
  const toggle = (key, name) => el('label', { className: 'check' },
    el('input', { type: 'checkbox', checked: prefs[key], onchange: e => { prefs[key] = e.target.checked; savePrefs(); requestRender(); } }), name);
  $('view-menu').replaceChildren(
    toggle('showGrid', 'Ruudukko'), toggle('showDims', 'Mitat'), toggle('showAreas', 'Pinta-alat'),
    toggle('showFurniture', 'Kalusteet'), toggle('showFloor', 'Lattiamerkinnät'), toggle('showNames', 'Kalusteiden nimet'), el('hr'),
    selectField('Ruudun koko', GRID_SIZES.map(g => [g, `${g} cm`]), doc.settings.grid, v => { doc.settings.grid = Number(v); commit(); }),
    selectField('Mittayksikkö', [['m', 'Metrit (3,45 m)'], ['cm', 'Senttimetrit (345 cm)']], doc.settings.unit, v => { doc.settings.unit = v; commit(); }),
    selectField('Seinämitat', [['faces', 'Sisä- ja ulkomitat'], ['center', 'Seinien keskilinjat']], prefs.dimMode, v => { prefs.dimMode = v; savePrefs(); requestRender(); }),
    selectField('Teema', [['light', 'Vaalea'], ['dark', 'Tumma']], prefs.theme, v => { prefs.theme = v; savePrefs(); applyTheme(); }),
    el('a', { href: 'ohje.html', target: '_blank', rel: 'noopener' }, 'Käyttöohje'));
}

function closePopovers() {
  const menu = $('view-menu');
  if (menu.hidden) return false;
  menu.hidden = true;
  $('btn-view').setAttribute('aria-expanded', 'false');
  return true;
}

function toggleViewMenu() {
  if (closePopovers()) return;
  buildViewMenu();
  const menu = $('view-menu'), r = $('btn-view').getBoundingClientRect();
  menu.hidden = false;
  menu.style.top = `${r.bottom + 6}px`;
  menu.style.left = `${clamp(r.left, 8, innerWidth - menu.offsetWidth - 8)}px`;
  $('btn-view').setAttribute('aria-expanded', 'true');
}

function applyTheme() {
  if (!Object.hasOwn(THEMES, prefs.theme)) prefs.theme = 'light';
  document.documentElement.dataset.theme = prefs.theme;
  requestRender();
}

/* ---------- Vientivalintaikkuna ---------- */

function exportOptions() {
  const f = $('dialog-export').querySelector('form').elements;
  return {
    format: f.format.value, size: Number(f.size.value), scale: Number(f.scale.value),
    dims: f.dims.checked, areas: f.areas.checked, furniture: f.furniture.checked, floor: f.floor.checked, grid: f.grid.checked, title: f.title.checked
  };
}

function refreshExport() {
  const o = exportOptions(), print = o.format === 'print', list = o.format === 'list';
  for (const n of $('dialog-export').querySelectorAll('[data-for]')) n.hidden = n.dataset.for !== o.format;
  $('export-layers').hidden = list;
  $('export-preview').classList.toggle('list', list);
  $('export-ok').disabled = false;
  $('export-ok').textContent = print ? 'Tulosta' : 'Lataa';
  if (list) { previewList(); return; }
  const layout = print ? layoutPrint(o, o.scale) : null;
  $('export-preview').innerHTML = (layout ? layout.e : buildExport(o, imagePx())).svg('100%', '100%');
  $('export-note').textContent = !print ? '' : !layout.fits
    ? `Piirustus ei mahdu A4-arkille mittakaavassa 1:${o.scale}. Valitse pienempi mittakaava tai sovita sivulle.`
    : 'PDF:n saat valitsemalla tulostimeksi ”Tallenna PDF-muodossa”.' + (o.scale ? ' Pidä tulostusikkunan skaalaus 100 prosentissa.' : '');
  $('export-note').classList.toggle('warn', print && !layout.fits);
}

/** Laiteluettelo taulukkona ennen latausta. */
function previewList() {
  const rows = equipmentList(), total = rows.reduce((s, r) => s + r[COUNT], 0);
  $('export-ok').disabled = !rows.length;
  $('export-preview').replaceChildren(el('table', {},
    el('thead', {}, el('tr', {}, LIST_COLUMNS.map(name => el('th', {}, name)))),
    el('tbody', {}, rows.map(row => el('tr', {}, row.map(value => el('td', {}, String(value))))))));
  $('export-note').classList.remove('warn');
  $('export-note').textContent = !rows.length ? 'Piirustuksessa ei ole vielä koneita eikä kalusteita.'
    : `${rows.length} riviä, ${total} kohdetta. CSV-tiedosto aukeaa Excelissä. Lattiamerkinnät eivät ole mukana. ”${UNKNOWN[0].toUpperCase()}${UNKNOWN.slice(1)}” tarkoittaa, että koneen tieto pitää kysyä toimittajalta.`;
}

function openExport() {
  cancelGesture();
  if (isEmptyDoc()) { toast('Piirrä ensin jotain vietävää.'); return; }
  refreshExport();
  $('dialog-export').returnValue = '';
  $('dialog-export').showModal();
}

async function runExport() {
  const o = exportOptions();
  try {
    if (o.format === 'svg') exportSvg(o);
    else if (o.format === 'list') exportList();
    else if (o.format === 'print') printPlan(o, o.scale);
    else await exportPng(o, o.size);
  } catch (err) {
    toast('Kuvan luominen ei onnistunut. Kokeile pienempää kokoa tai SVG-muotoa.');
  }
}

/* ---------- Tilarivi ja yläpalkki ---------- */

const HINTS = {
  select: 'Klikkaa valitaksesi, raahaa siirtääksesi. Shift + klikkaus valitsee useita. Välilyönti + raahaus siirtää näkymää.',
  wall: 'Vedä seinä tai klikkaa kulma kerrallaan. Shift lukitsee 45° välein, Esc lopettaa.',
  wallInner: 'Klikkaa huoneen sisäkulmat järjestyksessä. Seinän paksuus kasvaa ulospäin. Esc lopettaa.',
  drawingInner: 'Kirjoita sisämitta ja paina Enter. R vaihtaa seinän puolta, Shift lukitsee suunnan, Esc lopettaa.',
  drawing: 'Kirjoita tarkka pituus ja paina Enter. Shift lukitsee suunnan, Esc lopettaa.',
  line: 'Vedä viiva tai klikkaa kulma kerrallaan. Tarttuu ruudukkoon, seinien kulmiin ja toisiin viivoihin. Esc lopettaa.',
  room: 'Klikkaa suljettua aluetta antaaksesi huoneelle nimen.',
  dim: 'Vedä mittajana pisteestä toiseen. Tarttuu seinien kulmiin, Alt ohittaa tarttumisen.',
  text: 'Klikkaa paikkaa, johon muistiinpano tulee.',
  openings: 'Klikkaa seinää. Ovi avautuu sille puolelle, jolla osoitin on.',
  furniture: 'Klikkaa paikkaa. Kaluste tarttuu seiniin ja toisiin kalusteisiin, linjakone linjan päähän. Alt ohittaa tarttumisen.'
};

function updateStatus() {
  $('hint').textContent = HINTS[tool === 'place' ? placing.kind : draft?.points ? 'drawingInner' : draft && draft.kind !== 'dims' ? 'drawing' : tool === 'wall' && innerMode() ? 'wallInner' : tool];
  $('coords').textContent = pointer ? `x ${formatLength(pointer.x)}   y ${formatLength(pointer.y)}` : '';
  $('zoom-value').textContent = `${Math.round(view.zoom * 100)} %`;
  const { left, right } = panelInsets();
  board.parentNode.style.setProperty('--left', `${left}px`);
  board.parentNode.style.setProperty('--right', `${right}px`);
  $('empty').hidden = !isEmptyDoc() || !!draft;
  // Mittakaavajana: pyöreä pituus, joka on ruudulla 60–160 px.
  const cm = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(v => v * view.zoom >= 60) || 5000;
  $('scale-line').style.width = `${cm * view.zoom}px`;
  $('scale-text').textContent = cm < 100 ? `${cm} cm` : `${cm / 100} m`;
}

function refreshUi() {
  $('btn-undo').disabled = !history_.past.length && !draft?.points;
  $('btn-redo').disabled = !history_.future.length;
  if (document.activeElement !== $('project-name')) $('project-name').value = doc.name;
  $('save-state').textContent = saveState === 'ok' ? 'Tallennettu selaimeen' : 'Välitallennus ei toimi, tallenna tiedostoon';
  $('save-state').classList.toggle('warn', saveState !== 'ok');
  refreshLibrary();
  refreshPanelSoon();
}

/* ---------- Käynnistys ---------- */

function start() {
  loadFromStorage();
  loadOwn();
  for (const b of document.querySelectorAll('[data-icon]')) b.prepend(icon(b.dataset.icon));
  buildTools();

  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('btn-undo', undo); on('btn-redo', redo); on('btn-view', toggleViewMenu);
  on('btn-open', openProjectFile); on('btn-save', saveProjectFile); on('btn-export', openExport);
  on('btn-clear', () => {
    if (isEmptyDoc()) return;
    $('dialog-clear').returnValue = '';
    $('dialog-clear').showModal();
  });
  on('zoom-in', () => zoomCenter(1.25)); on('zoom-out', () => zoomCenter(0.8));
  on('zoom-value', () => zoomCenter(1 / view.zoom)); on('zoom-fit', zoomToFit);
  on('btn-sample', () => { replaceDoc(sampleDoc()); setTool('select'); zoomToFit(); });

  $('dialog-clear').addEventListener('close', e => {
    if (e.target.returnValue !== 'ok') return;
    const { settings } = doc;
    replaceDoc({ ...emptyDoc(), settings });
    setTool('wall');
    zoomToFit();
  });
  $('dialog-export').addEventListener('change', refreshExport);
  $('dialog-export').addEventListener('close', e => { if (e.target.returnValue === 'ok') runExport(); });

  $('project-name').addEventListener('change', e => { doc.name = e.target.value.trim() || 'Nimetön pohjapiirustus'; commit(); });
  $('project-name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

  $('properties').addEventListener('pointerdown', e => { panelPressed = !!e.target.closest('button'); });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, () => { if (panelPressed) { panelPressed = false; refreshPanelSoon(); } }, true);
  }
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#view-menu, #btn-view')) closePopovers();
  });
  // Hiirellä klikattu painike ei jää kohdistetuksi, jotta välilyönti siirtää näkymää.
  document.addEventListener('click', e => { if (e.detail > 0) e.target.closest('button')?.blur(); });

  // Vasta täällä, jotta piirto ei käynnisty ennen kuin kaikki skriptit on ladattu.
  new ResizeObserver(requestRender).observe(board);
  applyTheme();
  setTool(isEmptyDoc() ? 'wall' : 'select');
  zoomToFit();
}

start();
