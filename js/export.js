'use strict';
/* ==========================================================================
   export.js – projektitiedosto (.json), kuvat (.png/.svg) ja tulostus
   ========================================================================== */

function download(blob, extension, name = doc.name) {
  const base = name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '-') || 'pohjapiirustus';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${base}.${extension}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* ---------- Projektitiedosto ---------- */

function saveProjectFile() {
  cancelGesture();
  download(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), 'json');
  toast('Projekti tallennettu tiedostoon.');
}

const fileInput = document.getElementById('file-input');
let wantLibrary = false;       // avattiinko tiedostovalinta kirjaston Tuo-painikkeesta
const openProjectFile = () => { wantLibrary = false; fileInput.click(); };
const openLibraryFile = () => { wantLibrary = true; fileInput.click(); };

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  try {
    let data;
    try { data = JSON.parse(await file.text()); }
    catch (err) { throw new Error('Tiedosto ei ole kelvollista JSON-muotoa.'); }
    if (wantLibrary || data?.format === OWN_FORMAT) { importOwn(data); return; }
    replaceDoc(normalizeDoc(data));
    setTool('select');
    zoomToFit();
    toast(`Avattu: ${doc.name}. Edellisen työn saat takaisin Kumoa-painikkeella.`);
  } catch (err) {
    toast(`Avaaminen ei onnistunut. ${err.message}`);
  }
});

/* ---------- Kuvan muodostus ---------- */

/**
 * Itsenäinen SVG-kuva koko suunnitelmasta. Mitat senttimetreinä.
 * px määrää tekstien vähimmäiskoon (ks. renderScene).
 */
function buildExport(options, px) {
  const theme = THEMES.light;
  const shown = (kind, o) => {
    if (kind === 'dims') return options.dims;
    if (kind === 'lines') return options.floor;
    return kind !== 'furniture' || (FURNITURE_TYPES[o.type].floor ? options.floor : options.furniture);
  };
  const b = docBounds(shown) || { x: 0, y: 0, w: 100, h: 100 };
  const pad = 32 * px, footer = options.title ? 46 * px : 0;
  const v = { x: b.x - pad, y: b.y - pad, w: Math.max(b.w + 2 * pad, options.title ? 420 * px : 0), h: b.h + 2 * pad + footer };
  const layers = { showDims: options.dims, showAreas: options.areas, showFurniture: options.furniture, showFloor: options.floor, showNames: prefs.showNames, dimMode: prefs.dimMode };
  const body = `<rect x="${n2(v.x)}" y="${n2(v.y)}" width="${n2(v.w)}" height="${n2(v.h)}" fill="${theme.paper}"/>` +
    (options.grid ? renderGrid(v.x, v.y, v.w, v.h, px, theme, 'e-') : '') +
    renderScene({ px, theme, layers }) +
    (options.title ? titleBlock(v, px, theme) : '');
  return { ...v, svg: (width, height) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(v.x)} ${n2(v.y)} ${n2(v.w)} ${n2(v.h)}" width="${width}" height="${height}" ${FONT}>${body}</svg>` };
}

/** Alareunan otsikko, kokonaisala ja graafinen mittakaava. */
function titleBlock(v, px, theme) {
  const x = v.x + 32 * px, y = v.y + v.h - 44 * px, { rooms, balconies } = areaTotals();
  const areas = [rooms && `Huonealat yhteensä ${formatArea(rooms)}`, balconies && `${rooms ? 'parveke' : 'Parveke'} ${formatArea(balconies)}`].filter(Boolean).join(', ');
  const metre = [1, 2, 5, 10, 20].find(m => m * 100 >= 90 * px) || 50, unit = metre * 100 / 2;
  const right = v.x + v.w - 48 * px, left = right - unit * 2, bar = 5 * px;
  const name = doc.name.length > 34 ? doc.name.slice(0, 33) + '…' : doc.name;
  return `<g>${label(x, y, name, 17 * px, theme.ink, theme, { weight: 700, anchor: 'start' })}` +
    (areas ? label(x, y + 19 * px, areas, 12 * px, theme.muted, theme, { anchor: 'start' }) : '') +
    `<g stroke="${theme.ink}" stroke-width="${n2(px)}"><rect x="${n2(left)}" y="${n2(y)}" width="${n2(unit)}" height="${n2(bar)}" fill="${theme.ink}"/>` +
    `<rect x="${n2(left + unit)}" y="${n2(y)}" width="${n2(unit)}" height="${n2(bar)}" fill="#fff"/></g>` +
    label(left, y + 17 * px, '0', 11 * px, theme.ink, theme) + label(right, y + 17 * px, `${metre} m`, 11 * px, theme.ink, theme) + '</g>';
}

/** Tekstikoko, jolla mitat näkyvät koko kuvassa järkevän kokoisina. */
function imagePx() {
  const b = docBounds() || { w: 100, h: 100 };
  return Math.max(1, Math.max(b.w, b.h) / 1000);
}

function exportSvg(options) {
  const e = buildExport(options, imagePx());
  download(new Blob([e.svg(Math.round(e.w), Math.round(e.h))], { type: 'image/svg+xml' }), 'svg');
}

async function exportPng(options, longestSide) {
  const e = buildExport(options, imagePx()), scale = longestSide / Math.max(e.w, e.h);
  const w = Math.max(1, Math.round(e.w * scale)), h = Math.max(1, Math.round(e.h * scale));
  const url = URL.createObjectURL(new Blob([e.svg(w, h)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Selain ei pystynyt muodostamaan näin suurta kuvaa.');
    download(blob, 'png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- Tulostus ---------- */

const PAGE = { long: 277, short: 190 };          // A4 mm, 10 mm marginaalit

/**
 * Tulosteen asettelu. scale = 0 sovittaa sivulle, muuten 1:scale.
 * fits kertoo, mahtuuko piirustus valitussa mittakaavassa yhdelle arkille.
 */
function layoutPrint(options, scale) {
  const b = docBounds() || { w: 100, h: 100 }, landscape = b.w >= b.h;
  const W = landscape ? PAGE.long : PAGE.short, H = (landscape ? PAGE.short : PAGE.long) - 2;
  const mmPerCm = s => 10 / s;
  let s = scale || Math.max(b.w * 10 / W, b.h * 10 / H, 5);
  let e = buildExport(options, s / 45);
  if (!scale) {                                  // marginaalit kasvattavat kuvaa: tarkennetaan
    for (let i = 0; i < 6; i++) {
      s = Math.max(e.w * 10 / W, e.h * 10 / H);
      e = buildExport(options, s / 45);
    }
    s = Math.max(e.w * 10 / W, e.h * 10 / H);
  }
  const w = e.w * mmPerCm(s), h = e.h * mmPerCm(s);
  return { e, w, h, landscape, scale: s, fits: w <= W + 0.5 && h <= H + 0.5 };
}

const printArea = document.getElementById('print-area');

function preparePrint(options, scale) {
  const p = layoutPrint(options, scale);
  document.getElementById('page-style').textContent = `@page { size: A4 ${p.landscape ? 'landscape' : 'portrait'}; margin: 10mm; }`;
  printArea.innerHTML = p.e.svg(`${n2(p.w)}mm`, `${n2(p.h)}mm`);
}

function printPlan(options, scale) {
  preparePrint(options, scale);
  window.print();
}

// Selaimen oma tulostuskomento (Ctrl+P) toimii samoin kuin Tulosta-painike.
window.addEventListener('beforeprint', () => {
  if (!printArea.firstChild) {
    preparePrint({ dims: prefs.showDims, areas: prefs.showAreas, furniture: prefs.showFurniture, floor: prefs.showFloor, grid: false, title: true }, 0);
  }
});
window.addEventListener('afterprint', () => { printArea.replaceChildren(); });
