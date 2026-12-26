'use strict';
/* ==========================================================================
   treston.js – Treston ESD -kalusteet

   Mitat ja tuotekoodit: Trestonin ESD-kuvasto 06/2026. Symbolit on piirretty
   itse, kuvaston kuvia ei käytetä. Jokainen tuotesarja on yksi kaluste, ja
   sen koot ovat listassa models: { code, w, h, label } (cm).

   Uusi koko: lisää sarjan taulukkoon rivi [koodi, leveys mm, syvyys mm, lisätieto].
   ========================================================================== */

const TRESTON_GREY = '#dadfdf', TRESTON_BLACK = '#8d98a3';

/** Rekisteröi tuotesarjan kalustetyypiksi. initial = oletuskoon koodi. */
function treston(id, name, rows, draw, { initial = rows[0][0], color = TRESTON_GREY, note = '' } = {}) {
  const models = rows.map(([code, w, h, extra]) =>
    ({ code, w: w / 10, h: h / 10, label: `${w} × ${h}${extra ? ', ' + extra : ''} (${code})` }));
  const { w, h } = models.find(m => m.code === initial);
  FURNITURE_TYPES[id] = { name, w, h, color, draw, models, initial, note };
}

/* ---------- Symbolit (selkäpuoli ylhäällä, käyttäjä alhaalla) ---------- */

const solid = (x, y, w, h) => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="#39434d"/>`;
/** Vaunun pyörät kulmissa. */
const castors = (w, h) => [[5, 5], [w - 5, 5], [5, h - 5], [w - 5, h - 5]].map(([x, y]) => oval(x, y, 3.2)).join('');

/** Pöytälevy, etureunan viiva ja halutessa pystyputket takareunassa. */
const bench = uprights => (w, h) => box(0, 0, w, h, 1.5) + line(`M0 ${n2(h - 4)}H${n2(w)}`) +
  (uprights ? solid(6, 2, 4, 6) + solid(w - 10, 2, 4, 6) : '');

const benchWithShelf = (w, h) => bench(false)(w, h) + light(box(0, 0, w, Math.min(31, h * 0.6))) +
  solid(2, 2, 3, 6) + solid(w - 5, 2, 3, 6);

/** Sähköpöytä: säätöpainikkeet oikeassa etukulmassa. */
const electricBench = (w, h) => bench(false)(w, h) + solid(w - 24, h - 11, 14, 4);

/** Kulmapöytä: sisäkulma viistetty 40 cm, jolloin etureuna on kuvaston 565 mm. */
const cornerBench = (w, h) => {
  const c = Math.min(40, w / 2, h / 2);
  return `<path d="M0 0H${n2(w)}V${n2(h - c)}L${n2(w - c)} ${n2(h)}H0Z"/>` +
    line(`M${n2(w - 4)} 0V${n2(h - c - 1.7)}L${n2(w - c - 1.7)} ${n2(h - 4)}H0`);
};

const mobileBench = (w, h) => castors(w, h) + box(0, 0, w, h, 5) + line(`M0 ${n2(h - 4)}H${n2(w)}`) + oval(w / 2, h * 0.4, 5);

/** Hyllyvaunu: tasot ja työntökahva oikeassa päässä. */
const shelfTrolley = (w, h) => castors(w, h) + box(0, 2, w, h - 4, 3) + light(box(5, 6, w - 14, h - 12, 1)) +
  line(`M${n2(w - 4)} 7V${n2(h - 7)}`);

/** Kaksipuolinen vaunu: pystyrunko keskellä, tasot molemmin puolin. */
const doubleTrolley = (w, h) => castors(w, h) + box(0, 0, w, h, 2) + light(box(3, 4, w - 6, h * 0.36)) +
  light(box(3, h * 0.6, w - 6, h * 0.36)) + solid(0, h / 2 - 2, w, 4);

/** Yksipuolinen Multi-vaunu: pystyputket takana, hyllyt edessä. */
const multiTrolley = (w, h) => castors(w, h) + box(0, 0, w, h, 2) + solid(2, 8, 4, 6) + solid(w - 6, 8, 4, 6) +
  light(box(4, 11, w - 8, h - 14));

const drawerTrolley = (w, h) => castors(w, h) + box(0, 0, w, h, 2) + line(`M${n2(w / 2)} ${n2(h - 7)}V${n2(h)}M0 ${n2(h - 7)}H${n2(w)}`) +
  line(`M${n2(w * 0.12)} ${n2(h - 3.5)}H${n2(w * 0.38)}M${n2(w * 0.62)} ${n2(h - 3.5)}H${n2(w * 0.88)}`);

const reelTrolley = (w, h) => shelfTrolley(w, h) + times(Math.max(1, Math.floor((w - 20) / 8)), i =>
  line(`M${n2(9 + i * 8)} ${n2(h * 0.22)}V${n2(h * 0.78)}`));

/** Avohylly: kulmatolpat ja ristikkäiset vedot. */
const openShelf = (w, h) => box(0, 0, w, h) + line(`M3 3L${n2(w - 3)} ${n2(h - 3)}M${n2(w - 3)} 3L3 ${n2(h - 3)}`) +
  solid(0, 0, 4, 4) + solid(w - 4, 0, 4, 4) + solid(0, h - 4, 4, 4) + solid(w - 4, h - 4, 4, 4);

/** Pariovikaappi. */
const doorCabinet = (w, h) => box(0, 0, w, h) + line(`M0 ${n2(h - 4)}H${n2(w)}M${n2(w / 2)} ${n2(h - 4)}V${n2(h)}`) +
  solid(w / 2 + 3, h - 3, 6, 2);

const flowRack = (w, h) => box(0, 0, w, h) + times(4, i => line(`M${n2(w * (i + 1) / 5)} 4V${n2(h - 12)}`)) +
  line(`M${n2(w / 2)} ${n2(h * 0.3)}V${n2(h * 0.7)}m-6 -7l6 7l6 -7`) + line(`M0 ${n2(h - 8)}H${n2(w)}`);

const binCabinet = (w, h) => box(0, 0, w, h) + times(3, i => line(`M${n2(w * (i + 1) / 4)} ${n2(h * 0.55)}V${n2(h)}`)) +
  line(`M0 ${n2(h * 0.55)}H${n2(w)}`);

const spacemiser = (w, h) => box(0, 0, w, h, 3) + oval(w / 2, h / 2, w * 0.46, h * 0.46) +
  line(`M${n2(w / 2)} ${n2(h * 0.04)}V${n2(h * 0.96)}M${n2(w * 0.04)} ${n2(h / 2)}H${n2(w * 0.96)}`);

const taskChair = (w, h) => box(0, 0, w, h, 11) + light(box(w * 0.08, 0, w * 0.84, h * 0.2, 5));
const roundStool = (w, h) => oval(w / 2, h / 2, w / 2, h / 2) + oval(w / 2, h / 2, w * 0.36, h * 0.36);
const saddleSeat = (w, h) =>
  `<path d="M${n2(w * 0.12)} 0H${n2(w * 0.88)}Q${n2(w)} ${n2(h * 0.45)} ${n2(w * 0.68)} ${n2(h)}H${n2(w * 0.32)}Q0 ${n2(h * 0.45)} ${n2(w * 0.12)} 0Z"/>` +
  line(`M${n2(w / 2)} ${n2(h * 0.2)}V${n2(h * 0.85)}`);

/* ---------- Työpöydät ----------
   Leveys on pöytälevyn todellinen leveys: 1800-rungon levy on 1806 mm ja
   QuatreX-rungon levy 5–11 mm runkoa leveämpi. Koodi on rungon koodi. */

const conceptTop = w => (w === 1800 ? 1806 : w);

treston('trConceptErgo', 'Concept Ergo',
  [['', 'kuusiokolosäätö'], ['EL', 'sähkö']].flatMap(([suffix, drive]) =>
    [1000, 1200, 1500, 1800, 2000].flatMap(w => [600, 750, 900].map(d =>
      [`CE${w / 10}${d / 10}${suffix}-49`, conceptTop(w), d, drive]))),
  bench(true), { initial: 'CE15075EL-49', note: 'Koodi on rungon koodi. Pöytälevy tilataan erikseen.' });

treston('trConceptCrank', 'Concept, kampisäätö', [
  ['101 49 015', 1000, 600], ['101 49 030', 1000, 750], ['101 49 062', 1000, 900],
  ['101 49 016', 1200, 600], ['101 49 031', 1200, 750], ['101 49 063', 1200, 900],
  ['101 49 017', 1500, 600], ['101 49 032', 1500, 750], ['101 49 064', 1500, 900],
  ['101 49 018', 1806, 600], ['101 49 033', 1806, 750], ['101 49 065', 1806, 900]
], bench(true), { initial: '101 49 032', note: 'Koodi on rungon koodi. Pöytälevy tilataan erikseen.' });

treston('trWB', 'WB-työpöytä', [
  ['WB811 ESD', 1073, 800, 'kuusiokolosäätö'], ['WB815 ESD', 1500, 800, 'kuusiokolosäätö'], ['WB818 ESD', 1800, 800, 'kuusiokolosäätö'],
  ['WB811 EL ESD', 1073, 800, 'sähkö'], ['WB815 EL ESD', 1500, 800, 'sähkö'], ['WB818 EL ESD', 1800, 800, 'sähkö'],
  ['WB811 C ESD', 1073, 800, 'kampi'], ['WB815 C ESD', 1500, 800, 'kampi'], ['WB818 C ESD', 1800, 800, 'kampi']
], bench(false), { initial: 'WB815 EL ESD' });

treston('trQuatreX', 'QuatreX-sähköpöytä',
  [750, 900].flatMap(d => [[103, 1030], [123, 1230], [153, 1530], [183, 1836], [203, 2030]].map(([c, w]) => [`QX${c}${d / 10}-41`, w, d])),
  electricBench, { initial: 'QX15375-41', note: 'Koodi on rungon koodi. Pöytälevy ja ESD-maadoitussarja QX-ESD tilataan erikseen.' });

treston('trTED', 'TED-sähköpöytä',
  [['TED809-49', 900, 800], ['TED811-49', 1100, 800], ['TED815-49', 1500, 800], ['TED818-49', 1800, 800]],
  electricBench, { initial: 'TED815-49' });

treston('trTP', 'TP-työpöytä', [
  ['TP507 ESD', 700, 500], ['TP510 ESD', 1000, 500], ['TP515 ESD', 1500, 500], ['TP710 ESD', 1000, 700], ['TP712 ESD', 1200, 700],
  ['TP715 ESD', 1500, 700], ['TP718 ESD', 1800, 700], ['TP915 ESD', 1500, 900], ['TP918 ESD', 1800, 900]
], bench(false), { initial: 'TP715 ESD' });

treston('trTPH', 'TPH-pöytä hyllyllä', [
  ['TPH712 ESD', 1200, 700], ['TPH715 ESD', 1500, 700], ['TPH718 ESD', 1800, 700], ['TPH915 ESD', 1500, 900], ['TPH918 ESD', 1800, 900]
], benchWithShelf, { initial: 'TPH715 ESD' });

treston('trTPHcorner', 'TPH KK -kulmapöytä',
  [['TPH707 KK ESD', 1100, 1100, '700-pöydille'], ['TPH909 KK ESD', 1300, 1300, '900-pöydille']], cornerBench);

treston('trQuickEdge', 'Quick Edge', [['TQEW712-41', 1200, 700]], bench(true),
  { note: 'ESD-käyttöön tarvitaan maadoitussarja TQE-ESD.' });

treston('trPowerX', 'PowerX, liikuteltava', [
  ['TPXMO8060-49', 800, 600, 'Move, virta-asema'], ['TPXMO8060L-49', 800, 600, 'Move, akku'],
  ['TPXTED809-49', 900, 800, 'TED'], ['TPXQX10375-49', 1030, 750, 'QuatreX']
], mobileBench);

/* ---------- Hyllyt ja kaapit ---------- */

const HEIGHT_200 = 'korkeus 2000', HEIGHT_240 = 'korkeus 2400';

treston('trShelf', 'Hylly, perusosa', [
  ['C 313 49 001P', 824, 300, HEIGHT_200], ['C 314 49 001P', 824, 400, HEIGHT_200], ['C 313 49 002P', 1024, 300, HEIGHT_200],
  ['C 314 49 003P', 1024, 400, HEIGHT_200], ['C 315 49 001P', 1024, 500, HEIGHT_200], ['C 316 49 001P', 1024, 600, HEIGHT_200],
  ['C 314 49 002P', 824, 400, HEIGHT_240], ['C 314 49 004P', 1024, 400, HEIGHT_240], ['C 315 49 002P', 1024, 500, HEIGHT_240],
  ['C 316 49 002P', 1024, 600, HEIGHT_240]
], openShelf, { initial: 'C 314 49 003P' });

treston('trShelfExt', 'Hylly, jatko-osa', [
  ['C 323 49 001P', 804, 300, HEIGHT_200], ['C 324 49 001P', 804, 400, HEIGHT_200], ['C 323 49 002P', 1004, 300, HEIGHT_200],
  ['C 324 49 003P', 1004, 400, HEIGHT_200], ['C 325 49 001P', 1004, 500, HEIGHT_200], ['C 326 49 001P', 1004, 600, HEIGHT_200],
  ['C 324 49 002P', 804, 400, HEIGHT_240], ['C 324 49 004P', 1004, 400, HEIGHT_240], ['C 325 49 002P', 1004, 500, HEIGHT_240],
  ['C 326 49 002P', 1004, 600, HEIGHT_240]
], openShelf, { initial: 'C 324 49 003P', note: 'Jatko-osa kiinnitetään perusosan kylkeen.' });

treston('trFlowRack', 'FiFo-läpivirtaushylly', [
  ['TFR900-49', 933, 805], ['TFR1350-49', 1385, 805], ['TFR900RE-49', 933, 735, 'takajatko'], ['TFR1350RE-49', 1385, 735, 'takajatko'],
  ['TFR900SE-49', 933, 805, 'sivujatko'], ['TFR1350SE-49', 1385, 805, 'sivujatko'],
  ['TFR900SRE-49', 933, 735, 'sivu- ja takajatko'], ['TFR1350SRE-49', 1385, 735, 'sivu- ja takajatko'],
  ['TFR900SS-49', 933, 805, 'teräshyllyt'], ['TFR1350SS-49', 1385, 805, 'teräshyllyt']
], flowRack);

treston('trShelvingCabinet', 'Hyllykaappi', [
  ['SC10040100-49', 1030, 430, 'korkeus 1040'], ['SC10050100-49', 1030, 530, 'korkeus 1040'], ['SC10040200-49', 1030, 430, 'korkeus 2010'],
  ['SC10050200-49', 1030, 530, 'korkeus 2010'], ['SC10060200-49', 1030, 630, 'korkeus 2010'], ['C 344 49 001', 1030, 430, 'korkeus 2010, 1000 kg']
], doorCabinet, { initial: 'SC10040200-49' });

treston('trIndustrialCabinet', 'Teollisuuskaappi', [
  ['C 305 49 001', 800, 425, 'korkeus 1000'], ['C 307 49 001', 800, 425, 'korkeus 1600'], ['C 309 49 001', 800, 425, 'korkeus 2000']
], doorCabinet, { initial: 'C 309 49 001' });

treston('trBinCabinet', 'Laatikkokaappi', [['2440 ESD', 605, 410, '24 laatikkoa'], ['4840 ESD', 605, 410, '48 laatikkoa']], binCabinet);

treston('trSpacemiser', 'Spacemiser-karuselli', [['16-300 ESD', 700, 700], ['16-400 ESD', 800, 800]], spacemiser);

/* ---------- Tuolit ---------- */

const SEAT_NOTE = 'Mitat ovat kuvaston istuinmittoja. Jalkaristi vie enemmän lattiatilaa, mutta sen mittaa ei ole kuvastossa.';
const chairStyle = { color: TRESTON_BLACK, note: SEAT_NOTE };

treston('trErgo', 'Treston Ergo -tuoli', [
  ['C20PU-ESD', 440, 410, 'polyuretaani'], ['C25PU-ESD', 440, 410, 'polyuretaani, korkea'], ['C30AL-ESD', 460, 470, 'keinonahka'],
  ['C30BL-ESD', 460, 470, 'kangas'], ['C35BL-ESD', 460, 470, 'kangas, korkea']
], taskChair, { ...chairStyle, initial: 'C30BL-ESD' });
treston('trPlus', 'Treston Plus -tuoli', [['C40AL-ESD', 460, 470, 'keinonahka'], ['C40BL-ESD', 460, 470, 'kangas']], taskChair, chairStyle);
treston('trNeon', 'Neon-tuoli', [['C50BL-G-ESD', 470, 480, 'kangas']], taskChair, chairStyle);
treston('trFlex', 'Flex-seisomatuki', [['C19PU-ESD', 360, 380]], taskChair, chairStyle);
treston('trStool', 'Jakkara', [['C15AL-ESD', 400, 400]], roundStool, chairStyle);
treston('trSaddle', 'Satulatuoli', [['SADDLE G ESD', 420, 350, 'kangas'], ['SADDLE AL ESD', 420, 350, 'keinonahka']], saddleSeat, chairStyle);

/* ---------- Vaunut ---------- */

treston('trWTR', 'Yleisvaunu WTR', [['WTR140 ESD', 660, 650]], shelfTrolley);

treston('trMulti', 'Multi-vaunu', [
  ...[['H', 'korkea'], ['L', 'matala']].flatMap(([size, height]) =>
    [['002', 'säädettävät hyllyt'], ['001', 'kiinteät hyllyt']].flatMap(([kind, shelves]) =>
      [[5, 540], [7, 790], [9, 943]].map(([m, w]) => [`TMT${size}${m}-${kind}-49`, w, 760, `${height}, ${shelves}`]))),
  ['TMTH7-005-49', 790, 760, 'reikälevyt'], ['TMTH9-005-49', 943, 760, 'reikälevyt'], ['TMTA-49', 820, 760, 'kallistetut reikälevyt']
], multiTrolley, { initial: 'TMTH7-002-49' });

treston('trTRTA', 'Hyllyvaunu TRTA', [
  ['TRTA4082 ESD', 890, 530, '2 hyllyä'], ['TRTA4102 ESD', 1090, 530, '2 hyllyä'], ['TRTA5082 ESD', 890, 630, '2 hyllyä'],
  ['TRTA5102 ESD', 1090, 630, '2 hyllyä'], ['TRTA4104 ESD', 1090, 530, '4 hyllyä'], ['TRTA5104 ESD', 1090, 630, '4 hyllyä']
], shelfTrolley, { initial: 'TRTA4104 ESD' });

treston('trRRT', 'Kelavaunu RRT', [['RRT ESD', 1100, 530]], reelTrolley, { note: 'SMD-kelatelineet RR ESD-Z tilataan erikseen.' });
treston('trBinTrolley', 'Ottolaatikkovaunu', [['BT-170B ESD', 790, 760]], doubleTrolley);
treston('trCabinetTrolley', 'Pienosakaappivaunu', [['BT-550B ESD', 790, 760]], doubleTrolley);
treston('trToolTrolley', 'Työkaluvaunu', [
  ['TWIN45-201-49', 910, 525, '5 laatikkoa + kaappi'], ['TWIN45-202-49', 910, 525, '2 laatikkoa + 2 kaappia'], ['TWIN45-203-49', 910, 525, '8 laatikkoa'],
  ['TWIN45-204-49', 910, 525, '9 laatikkoa'], ['TWIN45-205-49', 910, 525, '4 laatikkoa + 2 hyllyä']
], drawerTrolley);
treston('trSapel', 'SAPEL-sähkövaunu', [['SAPEL50752L-49', 500, 750, '2-jalkainen'], ['SAPEL50754L-49', 500, 750, '4-jalkainen']], mobileBench,
  { note: 'Akku BSC001 tilataan erikseen.' });
treston('trMLC', 'Liikuteltava työpiste', [['MLC 405PG ESD', 590, 540, 'MLC'], ['MLCT 605PG ESD', 600, 500, 'MLCT']], mobileBench);
treston('trSap', 'Apupöytävaunu', [
  ['SAP507 ESD', 700, 500, 'SAP'], ['SAP710 ESD', 1000, 700, 'SAP'], ['CONT705-49', 500, 700, 'Concept']
], mobileBench);
treston('trStorageTrolley', 'Varastovaunu', [['852 773-49', 650, 450]], shelfTrolley);

/* ---------- Kirjaston ryhmät ---------- */

const TRESTON_GROUPS = [
  ['Työpöydät', ['trConceptErgo', 'trConceptCrank', 'trWB', 'trQuatreX', 'trTED', 'trTP', 'trTPH', 'trTPHcorner', 'trQuickEdge', 'trPowerX']],
  ['Hyllyt ja kaapit', ['trShelf', 'trShelfExt', 'trFlowRack', 'trShelvingCabinet', 'trIndustrialCabinet', 'trBinCabinet', 'trSpacemiser']],
  ['Tuolit', ['trErgo', 'trPlus', 'trNeon', 'trFlex', 'trStool', 'trSaddle']],
  ['Vaunut', ['trWTR', 'trMulti', 'trTRTA', 'trRRT', 'trBinTrolley', 'trCabinetTrolley', 'trToolTrolley', 'trSapel', 'trMLC', 'trSap', 'trStorageTrolley']]
];

/** Kalustekirjaston osiot: tunnus → { name, groups, note }. */
const LIBRARIES = {
  home: { name: 'Koti', groups: FURNITURE_GROUPS },
  treston: { name: 'Treston ESD', groups: TRESTON_GROUPS, note: 'Mitat Trestonin ESD-kuvastosta 06/2026. Koon ja mallin valitset pudotuksen jälkeen. Tarkista ajantasaiset tiedot valmistajalta.' }
};

/** Kalusteen tuotemalli, tai null jos kokoa on muutettu käsin tai mallia ei ole. */
function modelOf(f) {
  const model = FURNITURE_TYPES[f.type].models?.find(m => m.code === f.code);
  return model && Math.abs(model.w - f.w) < 0.05 && Math.abs(model.h - f.h) < 0.05 ? model : null;
}

/** Vaihtaa mallin niin, että kalusteen selkäpuoli pysyy paikallaan. */
function applyModel(f, code) {
  const model = FURNITURE_TYPES[f.type].models.find(m => m.code === code);
  if (!model) return;
  const shift = rotatePoint(0, (model.h - f.h) / 2, f.rot);
  f.x += shift.x; f.y += shift.y;
  f.w = model.w; f.h = model.h; f.code = model.code;
}
