'use strict';
/* ==========================================================================
   machines.js – elektroniikkatuotannon koneet

   Mitat ja liitäntätiedot ovat valmistajien datalehdistä ja esitteistä.
   Symbolit on piirretty itse, eikä valmistajien kuvia käytetä. Koneen
   takaosa on ylhäällä ja käyttäjä alhaalla. Linjakoneissa levy kulkee
   vasemmalta oikealle; mirror: true kääntää kulkusuunnan.

   Uusi koko: lisää koneen riveihin [malli, leveys mm, syvyys mm, paino, korkeus mm].
   Tietoa, jota datalehdessä ei ole, ei arvata: jätä kohta pois.
   ========================================================================== */

const MACHINE_GREY = '#e3e8eb';

/**
 * Rekisteröi koneen kalustetyypiksi.
 *   inline   levy kulkee koneen läpi: piirretään nuoli ja tarjotaan kulkusuunta
 *   arrow    nuolen paikka kuljettimella osuutena leveydestä; oletuksena nuoli on etureunan keskellä
 *   track    kuljettimen paikka [keskilinja osuutena syvyydestä, kiskojen väli cm]; piirtäjä saa keskilinjan kolmantena arvona
 *   rail     kiinteän kiskon mitta etureunasta (cm), jos valmistaja ilmoittaa sen; muuten paikka arvioidaan trackista
 *   level    kuljetinkorkeuden säätöalue [pienin, suurin] (mm)
 *   joins    tyypit, joihin kone on tarkoitus asentaa kiinni
 *   specs    [[nimi, arvo]] ominaisuuspaneeliin, arvo voi olla funktio mallista
 *   service  valmistajan ilmoittama huoltotila { front, back, left, right } (cm)
 */
function machine(id, name, rows, draw, { inline = false, arrow, track = [0.44, 40], rail, level, joins, specs = [], service = {}, note = '', color = MACHINE_GREY } = {}) {
  const models = rows.map(([code, w, h, weight, height]) =>
    ({ code, w: w / 10, h: h / 10, weight, height, label: `${code}, ${w} × ${h}` }));
  FURNITURE_TYPES[id] = {
    name, w: models[0].w, h: models[0].h, color, models, initial: models[0].code, generic: true, machine: true,
    inline, specs, service, note, level, joins,
    ...(inline && { track, rail }),
    draw: !inline ? draw : (w, h, c, f) => {
      const y = h - railOf({ type: id, h, rail: f?.rail }) - track[1] / 2;
      return draw(w, h, y, f) + flowArrow(w, h, arrow && [arrow, y]);
    }
  };
}

/** Ominaisuuspaneelin tietorivit valitulle mallille. */
function machineInfo(type, model) {
  const rows = [];
  if (model.weight) rows.push(['Paino', `${model.weight} kg`]);
  if (model.height) rows.push(['Korkeus', `${model.height} mm`]);
  for (const [name, value] of type.specs) rows.push([name, typeof value === 'function' ? value(model.code) : value]);
  return rows;
}

/* ---------- Huoltotila ---------- */

const SERVICE_SIDES = { front: 'Edessä', back: 'Takana', left: 'Vasemmalla', right: 'Oikealla' };

/** Koneen huoltotila: omat arvot tai valmistajan ilmoittamat. */
const serviceOf = f => ({ front: 0, back: 0, left: 0, right: 0, ...FURNITURE_TYPES[f.type].service, ...f.service });

/** Huoltotilan ulkokulmat piirustuksessa. */
function servicePoints(f) {
  const s = serviceOf(f), x0 = -f.w / 2 - s.left, x1 = f.w / 2 + s.right, y0 = -f.h / 2 - s.back, y1 = f.h / 2 + s.front;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => {
    const r = rotatePoint(x, y, f.rot);
    return { x: f.x + r.x, y: f.y + r.y };
  });
}

/** blocked = huoltotilassa on jotain, korostetaan vain piirtoalueella. */
function serviceSvg(f, blocked = false) {
  if (!Object.values(serviceOf(f)).some(v => v > 0)) return '';
  return `<path class="service" d="${pathOf(servicePoints(f))}" pointer-events="none" ${blocked
    ? 'fill="#d92d20" fill-opacity=".22" stroke="#d92d20" stroke-width="3"' : 'fill="#e2632b" fill-opacity=".08" stroke="#e2632b" stroke-width="1.6"'} stroke-dasharray="9 6"/>`;
}

/* ---------- Symbolien osat ---------- */

/** Levyn kulkusuunta. */
function flowArrow(w, h, at) {
  const len = Math.min(46, w * 0.4), y = at ? at[1] : h - Math.min(14, h * 0.12), x = w * (at ? at[0] : 0.5) - len / 2;
  return `<path d="M${n2(x)} ${n2(y)}h${n2(len)}m-8 -6l8 6l-8 6" fill="none" stroke="#1f6fd6" stroke-width="3"/>`;
}
/** Kuljettimen kiskot; y on kuljettimen keskilinja, väli noin 40 cm. */
const rails = (x0, x1, y, gap = 40) => line(`M${n2(x0)} ${n2(y - gap / 2)}H${n2(x1)}M${n2(x0)} ${n2(y + gap / 2)}H${n2(x1)}`);
const screen = (x, y, w = 26) => solid(x, y, w, 5);
const glass = (x, y, w, h) => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" rx="2" fill="#b9cbd6"/>`;
const signal = (x, y) => `<g fill="#f5b800">${oval(x, y, 4)}</g>`;

/** Ladontakone: syöttimet edessä ja halutessa takana, kansi keskellä. */
const mounter = rear => (w, h, y) => {
  const feeders = top => times(Math.floor((w - 40) / 9), i => line(`M${n2(22 + i * 9)} ${n2(top)}v${n2(h * 0.13)}`));
  return box(0, 0, w, h, 4) + glass(w * 0.08, h * 0.24, w * 0.84, h * 0.4) + rails(0, w, y) +
    line(`M${n2(w * 0.45)} ${n2(h * 0.24)}v${n2(h * 0.4)}m${n2(w * 0.1)} 0v${n2(-h * 0.4)}`) +
    feeders(h * 0.69) + (rear ? feeders(h * 0.05) : '') + signal(9, 9);
};

/** Tarkastuskone: kuvausalue ja näyttö. */
const inspector = (w, h, y) => box(0, 0, w, h, 4) + rails(0, w, y) + glass(w * 0.2, h * 0.27, w * 0.6, h * 0.36) +
  oval(w / 2, y, Math.min(w, h) * 0.11) + screen(w - 36, h * 0.72) + signal(9, 9);

/** Pitkä prosessikone: lohkot, ikkunat ja läpikulkeva kuljetin. zones = lohkojen värit. */
const tunnel = zones => (w, h, y) => {
  const m = Math.min(24, w * 0.05), zw = (w - 2 * m) / zones.length;
  return box(0, 0, w, h, 3) + zones.map((c, i) => `<rect x="${n2(m + i * zw)}" y="${n2(h * 0.14)}" width="${n2(zw)}" height="${n2(h * 0.56)}" fill="${c}" fill-opacity=".45"/>`).join('') +
    rails(0, w, y) + screen(w - 50, h * 0.77, 32) + signal(9, 9);
};
const TUNNEL = [0.42, 40], INSPECTOR = [0.45, 40];
const HOT = '#e8835a', WARM = '#f2b98c', COOL = '#9cc4e4', FLUX = '#cfe3c2', SOLDER = '#c3c9d0';

/** Pastapainokone: stensiili keskellä, pyyhkijät sen päällä ja näyttö varren päässä oikean etukulman ulkopuolella kulkusuunnasta riippumatta. */
const printer = (w, h, y, f) => {
  const s = Math.min(74, w * 0.62), x = (w - s) / 2;
  const fixed = svg => (f?.mirror ? `<g transform="translate(${n2(w)} 0) scale(-1 1)">${svg}</g>` : svg);
  return fixed(line(`M${n2(w - 4)} ${n2(h - 12)}h24`) + `<g transform="rotate(-12 ${n2(w + 20)} ${n2(h)})">${screen(w + 3, h - 3, 34)}</g>`) +
    box(0, 0, w, h, 4) + line(`M0 ${n2(h * 0.13)}H${n2(w)}M0 ${n2(h * 0.87)}H${n2(w)}`) + rails(0, w, y, 50) +
    glass(x, y - s / 2, s, s) + light(box(x + s * 0.2, y - s * 0.3, s * 0.6, s * 0.6, 1)) +
    solid(x + s * 0.12, y - 7, s * 0.76, 4) + solid(x + s * 0.12, y + 3, s * 0.76, 4) + fixed(signal(w - 9, 9));
};

/**
 * Ersan reflow-uuni: näyttö syöttöpäässä, lämmitys- ja jäähdytysalue esitteen pituuksilla (m).
 * zones = { malli: [koneen pituus, lämmitys, jäähdytys, tyhjiökammio] }. Kammio sisältyy lämmityspituuteen.
 * Esite ei kerro alueiden alkukohtaa, joten loppupituus jaetaan tasan syöttö- ja poistopäälle.
 */
const ersaOven = zones => (w, h, y, f) => {
  const [length, heat, cool, vacuum = 0] = zones[f?.code] || Object.values(zones)[0], m = w / length;
  const x0 = (length - heat - cool) / 2, peak = heat * 0.25, top = h * 0.14, deep = h * 0.56;
  const zone = (x, len, c) => `<rect x="${n2(x * m)}" y="${n2(top)}" width="${n2(len * m)}" height="${n2(deep)}" fill="${c}" fill-opacity=".45"/>`;
  const hot = heat - vacuum;
  return box(0, 0, w, h, 3) + zone(x0, hot - peak, WARM) + zone(x0 + hot - peak, peak, HOT) + (vacuum ? zone(x0 + hot, vacuum, SOLDER) : '') +
    zone(x0 + heat, cool, COOL) + rails(0, w, y) +
    (vacuum ? `<g fill-opacity=".6">${box((x0 + hot) * m, h * 0.08, vacuum * m, h * 0.68, 3)}</g>` : '') + screen(10, h * 0.8, 40) + signal(9, 9);
};

/** Pesukone: kammio ja luukku edessä. */
const washer = (chambers, cart = 0) => (w, h) => {
  const body = h * (1 - cart), cw = (w - 20) / chambers;
  return box(0, 0, w, body, 4) + times(chambers, i => glass(10 + i * cw + 3, body * 0.42, cw - 6, body * 0.4)) +
    line(`M0 ${n2(body - 5)}H${n2(w)}`) + screen(8, body - 13) + signal(9, 9) +
    (cart ? box(w * 0.14, body, w * 0.72, h - body, 3) + line(`M${n2(w * 0.3)} ${n2(body + 6)}V${n2(h - 6)}M${n2(w * 0.7)} ${n2(body + 6)}V${n2(h - 6)}`) : '');
};

/** Kelavarasto: hyllypaikat reunoilla ja robotin käytävä keskellä. */
const reelStore = windows => (w, h) => {
  const n = Math.floor((w - 16) / 14), row = y => times(n, i => oval(15 + i * 14, y, 5));
  return box(0, 0, w, h, 2) + row(h * 0.13) + row(h * 0.27) + light(box(8, h * 0.38, w - 16, h * 0.24)) + row(h * 0.73) +
    (windows ? solid(w * 0.18, h - 7, w * 0.22, 7) + solid(w * 0.6, h - 7, w * 0.22, 7) : row(h * 0.87));
};

/** Makasiinisyöttö: hissi makasiineineen vasemmalla, kuljetin oikealla. */
const loader = (w, h, y) => {
  const lift = w * 0.42;
  return box(lift, 0, w - lift, h * 0.6, 3) + glass(lift + 14, h * 0.13, w - lift - 28, h * 0.3) + rails(lift, w, y, 24) +
    box(0, 0, lift, h, 3) + times(2, i => light(box(6, h * (0.34 + i * 0.32), lift - 12, h * 0.27, 1)) +
      times(5, k => line(`M9 ${n2(h * (0.38 + i * 0.32 + k * 0.045))}H${n2(lift - 9)}`))) + screen(w - 40, h * 0.6 - 6) + signal(8, 8);
};
const lightLoader = (w, h, y) => {
  const lift = w * 0.43;
  return box(0, h * 0.12, lift, h * 0.66) + times(6, k => line(`M5 ${n2(h * (0.2 + k * 0.1))}H${n2(lift - 5)}`)) +
    box(lift, 0, w - lift, h * 0.9, 3) + glass(lift + 9, h * 0.2, w - lift - 18, h * 0.46) + rails(lift, w, y, 24) + screen(w * 0.62, h * 0.9, 24) + signal(w - 8, 8);
};
/** Piirtää syöttölaitteesta vastaanottolaitteen: makasiinit linjan loppupäähän. */
const flipped = draw => (w, h, y) => `<g transform="translate(${n2(w)} 0) scale(-1 1)">${draw(w, h, y)}</g>`;

/* ---------- SMT-linja ---------- */

const ED_RANGE = [910, 970], ED_LEVEL = ['Kuljetinkorkeus', '940 ± 30 mm'], MAGAZINE = [ED_LEVEL, ['Sähkö', '200–240 V, 0,8 kW'], ['Paineilma', '5–10 bar, 600 l/h']];
machine('mcAutoLoader', 'Automaattinen syöttölaite', [['Automatic Loader', 1340, 1370, , 1650]], loader, { inline: true, level: ED_RANGE, track: [0.28, 24], arrow: 0.71, specs: MAGAZINE, note: 'Electro Design K-017-0561.' });
machine('mcAutoUnloader', 'Automaattinen vastaanottolaite', [['Automatic Unloader', 1340, 1370, , 1650]], flipped(loader), { inline: true, level: ED_RANGE, track: [0.28, 24], arrow: 0.29, specs: MAGAZINE, note: 'Electro Design K-017-0562.' });
machine('mcLightLoader', 'Kevyt syöttölaite', [['Light Loader', 1230, 913, , 1050]], lightLoader, { inline: true, level: ED_RANGE, track: [0.43, 24], arrow: 0.71, specs: MAGAZINE, note: 'Electro Design K-017-0764.' });
machine('mcLightUnloader', 'Kevyt vastaanottolaite', [['Light Unloader', 1230, 913, , 1050]], flipped(lightLoader), { inline: true, level: ED_RANGE, track: [0.43, 24], arrow: 0.29, specs: MAGAZINE, note: 'Electro Design K-017-0765.' });
machine('mcDestacker', 'Levypinon syöttölaite', [['Destacker', 600, 900, , 1211]],
  (w, h, y) => box(0, 0, w, h, 3) + rails(0, w, y) + light(box(w * 0.18, h * 0.24, w * 0.64, h * 0.42)) + screen(w - 32, h - 22, 22) + signal(8, 8),
  { inline: true, level: ED_RANGE, track: [0.45, 40], specs: [ED_LEVEL, ['Sähkö', '100–240 V, 0,4 kW'], ['Paineilma', '6–10 bar, 500 l/h']], note: 'Electro Design K-017-2005.' });
machine('mcEDStation', 'Linjatyöpiste', [['ED1200', 1200, 900, , 950], ['ED1800', 1800, 900, , 950]],
  (w, h, y) => `<g fill="#39434d">${box(w * 0.1, h - 2, w * 0.2, 25, 5)}${box(w * 0.7, h - 2, w * 0.2, 25, 5)}</g>` + box(0, 0, w, h, 2) + rails(0, w, y, 50) + screen(w - 34, h * 0.88, 20),
  { inline: true, level: ED_RANGE, track: [0.5, 50], specs: [ED_LEVEL, ['Sähkö', '100–240 V, 0,5 kW']], note: 'Electro Design. Syvyys on ilman käsinojia. Ne ulottuvat piirroksen mukaan noin 23 cm etureunan yli.' });
machine('mcGate', 'Porttikuljetin', [['Manual Gate 700', 1500, 950, , 1000], ['Manual Gate 1000', 1800, 950, , 1000]],
  (w, h, y) => {
    const base = Math.min(80, w * 0.6);
    return `<g fill="#fff" fill-opacity=".7" stroke-dasharray="7 5">${box(base, h * 0.1, w - base, h * 0.8)}</g>` + box(0, 0, base, h, 2) + rails(0, w, y, 46) + screen(10, h - 12, 18);
  }, { inline: true, level: ED_RANGE, track: [0.45, 46], specs: [ED_LEVEL, ['Kulkuaukko', code => (code.endsWith('1000') ? '1000 mm' : '700 mm')], ['Sähkö', '100–240 V, 0,4 kW']], note: 'Electro Design. Katkoviivoitettu osa nousee ylös, jolloin linjan läpi pääsee kulkemaan.' });

const MYPRO = [['Kuljetinkorkeus', '880–975 mm'], ['Sähkö', '3-vaihe, 6,6 kVA (ka. 1,5 kW)'], ['Paineilma', 'Ei tarvita']];
machine('mcA40', 'Mycronic MYPro A40', [['A40DX/SX-13', 2809, 1632, 1600, 1867], ['A40DX/SX-17', 3530, 1632, 2200, 1867]], mounter(false), { inline: true, level: [880, 975], specs: MYPRO, note: 'Paino ilman makasiineja. Korkeus merkkivalon kanssa.' });
machine('mcA41', 'Mycronic MYPro A41', [['A41DX/SX', 3530, 1832, 2200, 1867]], mounter(false), { inline: true, level: [880, 975], specs: MYPRO.slice(0, 2), note: 'Paino ilman makasiineja. Korkeus merkkivalon kanssa.' });
machine('mcRS2', 'Juki RS-2', [['RS-2', 1500, 1686, 1630, 1450]], mounter(true), { inline: true, specs: [['Sähkö', '3 × 200–415 V, 2,2 kVA'], ['Paineilma', '5 bar, 50–200 l/min']], note: 'Syvyys ilman etunäyttöä, korkeus ilman merkkivaloa.' });
machine('mcRV2', 'Juki RV-2 AOI', [['RV-2-3DH', 940, 1276, 1000, 1530], ['RV-2-3DHL', 940, 1800, 1250, 1530]], inspector, { inline: true, track: INSPECTOR, specs: [['Sähkö', '3 × 200–230 V, 2,0 kVA'], ['Paineilma', '5 bar, 10 l/min']] });
machine('mcZenith', 'Koh Young Zenith 2', [
  ['L, yksi rata', 1000, 1530, 750], ['L, kaksi rataa', 1000, 1710, 800], ['XL, yksi rata', 1200, 1710, 800],
  ['XL, yksi rata, sivukamera', 1200, 1530, 750], ['XL, kaksi rataa', 1200, 1710, 800]
], inspector, { inline: true, track: INSPECTOR, specs: [['Sähkö', '220 V, 1-vaihe'], ['Paineilma', '4,5 bar']] });
machine('mcVersaprint', 'Ersa VERSAPRINT 2 ELITE', [['VERSAPRINT 2 ELITE', 1225, 1855, 860, '1462–1617']], printer, {
  inline: true, level: [820, 975], track: [0.59, 50], rail: 51.5, service: { back: 40.1 },
  specs: [['Kuljetinkorkeus', '820–975 mm'], ['Piirilevy', '80 × 50 – 680 × 500 mm'], ['Stensiili', '450 × 450 – 737 × 737 mm']],
  note: 'Pastapainokone. Kansi avattuna korkeus on 2105–2260 mm. Näyttö ulottuu 387 mm rungon oikean kyljen yli. Takana on varattu tila takaluukun avaamiseen. Esitteessä ei ole liitäntätietoja.'
});
machine('mcReflow', 'Juki RS-II reflow-uuni', [
  ['RS600II', 4225, 1320, '1850–1950', 1490], ['RS800II', 5378, 1320, '2300–2400', 1490], ['RS1000II', 6160, 1320, '2615–2700', 1490],
  ['RS600II, 610 mm', 4225, 1550, '2650–2750', 1490], ['RS800II, 610 mm', 5378, 1550, '3100–3200', 1490], ['RS1000II, 610 mm', 6160, 1550, '3415–3500', 1490]
], tunnel([WARM, WARM, WARM, WARM, HOT, HOT, COOL]), { inline: true, level: [930, 970], track: TUNNEL, specs: [
  ['Kuljetinkorkeus', '950 ± 20 mm'], ['Sähkö', '3 × 480 V, muuntaja mukana'],
  ['Typpi (N2-malli)', code => ({ RS600II: '20 m³/h', RS800II: '22 m³/h', RS1000II: '24 m³/h' })[code.split(',')[0]]]
], note: 'Vakiona 460 mm:n kuljetin. Typpiuuni tarvitsee lisäksi erillisen vedenjäähdyttimen.' });

const ERSA_LEVEL = { inline: true, level: [820, 980], track: TUNNEL }, ERSA_RAIL = ['Kuljetinkorkeus', '820–980 mm'];
const ersaPower = (fuse, kw) => [['Sähkö', code => `3 × 400 V, N, PE, sulake 3 × ${fuse[code] || fuse} A`], ['Rajoitettu teho', code => `alkaen ${kw[code] || kw} kW`]];
const ERSA_N2 = [['Typpi', '6–12 bar'], ['Jäähdytys', 'Vesi, sisäinen jäähdytin tai ulkoinen vesi'], ['Poisto', '2 × 400 m³/h, Ø 150 mm']];
machine('mcHotflowOne', 'Ersa HOTFLOW ONE', [['HOTFLOW ONE 14', 4770, 1350, 1450, '1380–1540'], ['HOTFLOW ONE 20', 6270, 1350, 1900, '1380–1540']],
  ersaOven({ 'HOTFLOW ONE 14': [4.77, 2.61, 0.74], 'HOTFLOW ONE 20': [6.27, 3.73, 1.12] }), { ...ERSA_LEVEL, specs: [
    ERSA_RAIL, ['Kuljettimen leveys', '50–516 mm'], ...ersaPower({ 'HOTFLOW ONE 14': 80, 'HOTFLOW ONE 20': 100 }, { 'HOTFLOW ONE 14': 33, 'HOTFLOW ONE 20': 44 }),
    ['Jäähdytys', 'Ilma'], ['Poisto', '300 + 400 m³/h, Ø 150 mm']
  ], note: 'Reflow-uuni ilman typpeä. Kansi avattuna korkeus on 1710–1870 mm.' });
machine('mcHotflowThree', 'Ersa HOTFLOW THREE', [
  ['HOTFLOW THREE 16', 5650, 1770, 3500, '1510–1670'], ['HOTFLOW THREE 20', 6600, 1770, 4000, '1510–1670'],
  ['HOTFLOW THREE 26', 7730, 1770, 4500, '1510–1670'], ['HOTFLOW THREE 32', 9400, 1870, 5000, 1650]
], ersaOven({ 'HOTFLOW THREE 16': [5.65, 3, 1.17], 'HOTFLOW THREE 20': [6.6, 3.8, 1.38], 'HOTFLOW THREE 26': [7.73, 5, 1.38], 'HOTFLOW THREE 32': [9.4, 6.2, 1.7] }), { ...ERSA_LEVEL, specs: [
  ERSA_RAIL, ['Kuljettimen leveys', code => (code.endsWith('32') ? '50–686 mm' : '50–510/650 mm')],
  ...ersaPower({ 'HOTFLOW THREE 16': 80, 'HOTFLOW THREE 20': 100, 'HOTFLOW THREE 26': 100, 'HOTFLOW THREE 32': 160 }, { 'HOTFLOW THREE 16': 28, 'HOTFLOW THREE 20': 32, 'HOTFLOW THREE 26': 44, 'HOTFLOW THREE 32': 44 }), ...ERSA_N2
], note: 'Reflow-uuni typellä tai ilman. Kansi avattuna korkeus on 2120–2280 mm.' });
machine('mcHotflowVacuum', 'Ersa HOTFLOW THREE VACUUM', [['HOTFLOW THREE VACUUM 26/850', 9140, 1870, 6500, '1590–1700']],
  ersaOven({ 'HOTFLOW THREE VACUUM 26/850': [9.14, 5.6, 1.4, 0.85] }), { ...ERSA_LEVEL, specs: [
    ERSA_RAIL, ['Kuljettimen leveys', '50–686 mm'], ['Piirilevyn pituus', 'enint. 850 mm'], ...ersaPower(160, 55), ...ERSA_N2
  ], note: 'Reflow-uuni tyhjiökammiolla, typellä tai ilman. Kansi avattuna korkeus on 2120–2280 mm.' });
machine('mcExos', 'Ersa EXOS 10/26', [['EXOS, kammio 400 mm', 7880, 2200, 5000, '1590–1700'], ['EXOS, kammio 600 mm', 8060, 2200, 5000, '1590–1700']],
  ersaOven({ 'EXOS, kammio 400 mm': [7.88, 4.6, 1.4, 0.4], 'EXOS, kammio 600 mm': [8.06, 4.75, 1.4, 0.6] }), { ...ERSA_LEVEL, specs: [
    ERSA_RAIL, ['Kuljettimen leveys', '50–630 mm'], ['Piirilevyn pituus', code => `enint. ${code.includes('600') ? 600 : 400} mm`], ...ersaPower(100, 55), ...ERSA_N2
  ], note: 'Reflow-uuni tyhjiökammiolla, typellä tai ilman. Kansi avattuna korkeus on 1970–2080 mm.' });

/* ---------- Läpiladonta ja juotos ---------- */

machine('mcVersaflow', 'Ersa VERSAFLOW ONE', [['ONE F', 2771, 1791, , 1577], ['ONE FF', 3871, 1791, , 1577], ['ONE X', 4430, 1791, , 1577], ['ONE XX', 6030, 1791, , 1577]],
  tunnel([FLUX, WARM, SOLDER]), { inline: true, track: TUNNEL, note: 'Selektiivijuotos. Esitteessä ei ole painoa eikä liitäntätietoja.' });
const wave = tunnel([FLUX, WARM, WARM, WARM, SOLDER]);
const WAVE_AIR = ['Paineilma', '6 bar, 5–10 m³/h'];
machine('mcPfOne', 'Ersa POWERFLOW ONE', [['POWERFLOW ONE', 2900, 1481, 1500, 1590]], wave, { inline: true, track: TUNNEL, specs: [['Sähkö', '3 × 400 V, 63 A'], WAVE_AIR, ['Typpi', 'n. 8 m³/h'], ['Poisto', '1000 m³/h']], note: 'Aaltojuotos.' });
machine('mcPfPro', 'Ersa POWERFLOW PRO', [['PRO, 3 esilämmitintä', 3900, 1425, 1600, 1580], ['PRO, 4 esilämmitintä', 4650, 1425, 1800, 1580]], wave, { inline: true, track: TUNNEL, specs: [['Sähkö', '3 × 400 V, 80 A, 46 kW'], WAVE_AIR, ['Typpi', 'n. 15 m³/h'], ['Poisto', '800 + 2 × 200 m³/h']], note: 'Aaltojuotos.' });
machine('mcPf', 'Ersa POWERFLOW', [['3 esilämmitintä', 4200, 1510, 2200, 1565], ['4 esilämmitintä', 4950, 1510, 3000, 1565]], wave, { inline: true, track: TUNNEL, specs: [['Sähkö', '3 × 400 V, 125 A, 80 kW'], ['Paineilma', '5–10 m³/h'], ['Poisto', '800 + 2 × 200 m³/h']], note: 'Aaltojuotos.' });
machine('mcPfUltra', 'Ersa POWERFLOW ULTRA', [['ULTRA', 5700, 1400, 2800, 1580], ['ULTRA XL', 5700, 1513, , 1580], ['ULTRA XXL', 5700, 1613, 2850, 1580]], wave, { inline: true, track: TUNNEL, specs: [['Sähkö', '3 × 400 V, 125 A, 79 kW'], WAVE_AIR, ['Typpi', '16–20 m³/h'], ['Poisto', '800 + 2 × 200 m³/h']], note: 'Aaltojuotos, peruskone kolmella esilämmittimellä. Kuljettimineen pituus on 6425 mm.' });
machine('mcPfFive', 'Ersa POWERFLOW FIVE', [
  ['FIVE, 3 esilämmitintä', 5830, 1760, 2400, 1580], ['FIVE, 4 esilämmitintä', 6580, 1760, 2400, 1580],
  ['FIVE XL, 3 esilämmitintä', 5830, 1760, 2600, 1580], ['FIVE XL, 4 esilämmitintä', 6580, 1760, 2600, 1580], ['FIVE XXL, 4 esilämmitintä', 6580, 1845, 3100, 1630]
], wave, { inline: true, track: TUNNEL, specs: [
  ['Sähkö', code => (code.includes('XXL') ? '3 × 400 V, 160 A' : '3 × 400 V, 125 A')], ['Liitäntäteho', code => (code.includes('XXL') ? '44–115 kW' : '31–83 kW')],
  WAVE_AIR, ['Typpi', code => (code.includes('XXL') ? 'n. 30 m³/h' : 'n. 25 m³/h')], ['Poisto', '1200 m³/h']
], note: 'Aaltojuotos.' });

/* ---------- Pesu ja lakkaus ---------- */

const DOOR = 'Korkeus on luukku avattuna. Paino ilman nestettä.';
machine('mcHyperSwash', 'PBT HyperSWASH', [['HyperSWASH Twingo', 2010, 2075, 1000, 2615], ['HyperSWASH Combo', 2010, 2075, 1000, 2615]], washer(2), { note: DOOR, specs: [['Pesuneste', '80 l']] });
machine('mcHyperClean', 'PBT HyperCLEAN', [['HyperCLEAN Short', 1700, 3200, '1200–1500', 2500], ['HyperCLEAN Long', 1700, 3510, '1200–1500', 2500]], washer(1, 0.36), { note: DOOR + ' Syvyys sisältää työntövaunun.', specs: [['Pesuneste', '114 l']] });
machine('mcSuperSwash', 'PBT SuperSWASH', [['SuperSWASH Single', 1700, 1500, '570–630', 2450], ['SuperSWASH Twingo', 1700, 1500, '570–630', 2450]], washer(1), { note: DOOR, specs: [['Pesuneste', '80 l (II), 57 l (III)']] });
machine('mcCompaClean', 'PBT CompaCLEAN', [['CompaCLEAN', 1100, 1700, '455–485', 2220]], washer(1), { note: DOOR, specs: [['Pesuneste', '71 l']] });
machine('mcMiniSwash', 'PBT MiniSWASH', [['MiniSWASH, avoin kierto', 1600, 850, '250–450', '1200/1600'], ['MiniSWASH, suljettu kierto', 1600, 1400, '250–450', '1200/1600']], washer(1), { note: 'Suurempi korkeus on merkkivalon kanssa. Paino ilman nestettä.', specs: [['Pesuneste', '62 l']] });
machine('mcFluxClean', 'PBT FluxCLEAN', [['FluxCLEAN PP 850', 1800, 1210, '175–215', 1150], ['FluxCLEAN PP 1200', 1800, 1560, '175–215', 1150]],
  (w, h) => box(0, 0, w, h, 4) + times(2, i => glass(10 + i * (w - 20) / 2 + 4, h * 0.12, (w - 20) / 2 - 8, h * 0.68)) + line(`M0 ${n2(h - 8)}H${n2(w)}`),
  { note: 'Pesuallas juotoskehyksille ja suodattimille. Paino ilman nestettä.', specs: [['Pesuneste', code => (code.endsWith('1200') ? '425 l' : '310 l')]] });
machine('mcMYC50', 'Mycronic MYC50', [['MYC50', 1290, 1364, 900, '1638 ± 50']], inspector, { inline: true, track: INSPECTOR, specs: [['Sähkö', '220 V, 2,5 kW, 16 A'], ['Paineilma', '5,5 bar'], ['Poisto', '≥ 13 m³/min, Ø 200 mm']], note: 'Suojalakkaus.' });

/* ---------- Komponenttivarasto ---------- */

machine('mcISM500', 'Juki ISM500', [['ISM500', 1754, 800, '350–850', '2200–2260']],
  (w, h) => box(0, 0, w, h) + times(2, i => light(box(4 + i * (w - 8) / 2 + 2, 6, (w - 8) / 2 - 4, h - 16))) + line(`M0 ${n2(h - 5)}H${n2(w)}`) + solid(w / 2 - 12, h - 3, 8, 3) + solid(w / 2 + 4, h - 3, 8, 3),
  { specs: [['Sähkö', '110–230 V, enint. 0,8 kW'], ['Kosteus', 'alle 5 %']], note: 'Kuivakaappi.' });
machine('mcUF3600', 'Essegi UltraFlex 3600', [['UltraFlex 3600', 2570, 1670, 1133, 2536]], reelStore(true), { joins: ['mcUF3900'], service: { left: 34.1, right: 34.1 }, specs: [['Paino täynnä', '2047 kg'], ['Sähkö', '3 × 400 V, 1,6 kW'], ['Kelapaikkoja (7")', '3620']], note: 'Kelavarastoautomaatti. Kuivaimen kanssa korkeus on 2722 mm.' });
machine('mcUF3900', 'Essegi UltraFlex 3900', [['UltraFlex 3900', 2584, 1392, 1090, 2536]], reelStore(false), { joins: ['mcUF3900'], service: { left: 37.8, right: 37.8 }, specs: [['Paino täynnä', '2090 kg'], ['Sähkö', '3 × 400 V, 1,5 kW'], ['Kelapaikkoja (7")', '3840']], note: 'Toimii vain UltraFlex 3600:n jatkeena. Kuivaimen kanssa korkeus on 2722 mm.' });

LIBRARIES.machines = {
  name: 'Koneet',
  groups: [
    ['SMT-linja', ['mcAutoLoader', 'mcLightLoader', 'mcDestacker', 'mcEDStation', 'mcGate', 'mcVersaprint', 'mcA40', 'mcA41', 'mcRS2', 'mcZenith', 'mcRV2', 'mcReflow', 'mcHotflowOne', 'mcHotflowThree', 'mcHotflowVacuum', 'mcExos', 'mcAutoUnloader', 'mcLightUnloader']],
    ['Selektiivi- ja aaltojuotos', ['mcVersaflow', 'mcPfOne', 'mcPfPro', 'mcPf', 'mcPfUltra', 'mcPfFive']],
    ['Pesu ja lakkaus', ['mcHyperSwash', 'mcHyperClean', 'mcSuperSwash', 'mcCompaClean', 'mcMiniSwash', 'mcFluxClean', 'mcMYC50']],
    ['Komponenttivarasto', ['mcISM500', 'mcUF3600', 'mcUF3900']]
  ],
  note: 'Mitat valmistajien datalehdistä. Koon, kulkusuunnan ja huoltotilan valitset pudotuksen jälkeen. Tarkista tiedot aina toimittajalta.'
};
