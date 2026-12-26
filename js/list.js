'use strict';
/* ==========================================================================
   list.js – laiteluettelo CSV-tiedostona

   Samanlaiset kohteet yhdistetään yhdeksi riviksi. Lattiamerkinnät eivät ole
   mukana. Tiedosto on suomalaisen Excelin muotoa: erotin on puolipiste ja
   alussa on UTF-8-tunniste, jotta ääkköset näkyvät oikein.
   ========================================================================== */

const LIST_COLUMNS = ['Ryhmä', 'Nimi', 'Malli tai tuotekoodi', 'Kpl', 'Leveys mm', 'Syvyys mm', 'Korkeus mm', 'Paino kg/kpl',
  'Kuljettimen korkeus mm', 'Sähkö', 'Paineilma', 'Poisto', 'Muut tiedot', 'Huoltotila mm', 'Lisätiedot'];
const LIST_GROUPS = ['Koneet', 'Treston ESD', 'Lavat ja trukit', 'Kalusteet'];
const COUNT = LIST_COLUMNS.indexOf('Kpl');
const UNKNOWN = 'ei tiedossa';       // koneen puuttuva tieto; tyhjän voisi lukea niin, ettei liitäntää tarvita

function listGroup(type) {
  if (FURNITURE_TYPES[type].machine) return LIST_GROUPS[0];
  const has = key => LIBRARIES[key].groups.some(([, types]) => types.includes(type));
  return has('treston') ? LIST_GROUPS[1] : has('production') ? LIST_GROUPS[2] : LIST_GROUPS[3];
}

/** Mallin nimestä se osa, joka ei toista mittoja eikä tuotekoodia, esim. "kuusiokolosäätö". */
const modelText = m => m.label.replace(`(${m.code})`, '').split(',').map(s => s.trim())
  .filter(s => s && s !== m.code && !/^\d+ × \d+$/.test(s)).join(', ');

/** Pelkistä numeroista koostuvan tuotekoodin eteen valmistaja, jottei taulukkolaskenta tulkitse koodia luvuksi. */
const codeText = m => (!m ? '' : /^[\d\s-]+$/.test(m.code) ? `Treston ${m.code}` : m.code);

function listRow(f) {
  const type = FURNITURE_TYPES[f.type], model = modelOf(f), mm = cm => Math.round(cm * 10);
  const facts = new Map(type.machine && model ? machineInfo(type, model) : []);
  if (type.custom) {
    for (const [key, name] of DETAILS) if (key !== 'note' && f.details?.[key]) facts.set(name, f.details[key]);
  }
  const take = (name, unit = '') => {
    const value = facts.get(name) ?? '';
    facts.delete(name);
    const plain = String(value).replace(new RegExp(`${unit}$`), '').trim();
    return unit && /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : plain;
  };
  const known = value => (value === '' && type.machine ? UNKNOWN : value);
  const height = known(take('Korkeus', 'mm')), weight = known(take('Paino', 'kg')), level = take('Kuljetinkorkeus', 'mm');
  const power = known(take('Sähkö')), air = known(take('Paineilma')), exhaust = known(take('Poisto'));
  const service = type.machine ? serviceOf(f) : {};
  const notes = [
    !type.custom && f.name !== type.name && type.name,
    f.shape && f.shape !== 'rect' && SHAPES[f.shape],
    type.models && !model && 'Kokoa muutettu, malli ei ole tiedossa',
    type.machine ? model && type.note : model && modelText(model),
    f.details?.note
  ];
  return [
    listGroup(f.type), f.name, codeText(model), 1, mm(f.w), mm(f.h), height, weight,
    isInline(f) ? known(level) : level, power, air, exhaust,
    [...facts].map(([name, value]) => `${name}: ${value}`).join(', '),
    Object.keys(SERVICE_SIDES).filter(k => service[k] > 0).map(k => `${SERVICE_SIDES[k].toLowerCase()} ${mm(service[k])}`).join(', '),
    notes.filter(Boolean).join('. ').replace(/\.\. /g, '. ')
  ];
}

/** Luettelon rivit. Linjakoneet ovat piirilevyn kulkujärjestyksessä, muut lisäysjärjestyksessä. */
function equipmentList() {
  const inLine = checks().lines.flatMap(l => (flowOf(l.items[0]) === 'left' ? [...l.items].reverse() : l.items));
  const rows = new Map();
  for (const f of new Set([...inLine, ...doc.furniture])) {
    if (FURNITURE_TYPES[f.type].floor) continue;
    const row = listRow(f), key = JSON.stringify(row);
    if (rows.has(key)) rows.get(key)[COUNT]++;
    else rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => LIST_GROUPS.indexOf(a[0]) - LIST_GROUPS.indexOf(b[0]));
}

/** Teksti, jonka taulukkolaskenta tulkitsisi kaavaksi, saa eteensä heittomerkin. */
function csvCell(value) {
  if (typeof value === 'number') return String(value).replace('.', ',');
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const listCsv = rows => '\ufeff' + [LIST_COLUMNS, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n') + '\r\n';

function exportList() {
  download(new Blob([listCsv(equipmentList())], { type: 'text/csv;charset=utf-8' }), 'csv', `${doc.name}-laiteluettelo`);
}
