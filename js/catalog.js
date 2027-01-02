'use strict';
/* ==========================================================================
   catalog.js – ovet, ikkunat ja kalusteet

   Kalustesymbolit piirretään oikeissa mitoissa (cm) alueelle 0..w × 0..h,
   joten viivat ja pyöristykset eivät veny, kun kokoa muutetaan.
   Kalusteen selkäpuoli (seinää vasten) on aina ylhäällä, y = 0.
   Uusi kaluste: lisää rivi FURNITURE_TYPES-olioon ja tunnus ryhmään.
   ========================================================================== */

const ROOM_COLORS = ['#dfe9f2', '#f6ecc9', '#dcebdc', '#f4dfd6', '#e6e0f0', '#e4e6e8'];
const FURNITURE_COLORS = ['#ffffff', '#dbe4ea', '#ead9c2', '#c9b08f', '#cfdccb', '#e8cdc4', '#c3c9d0', '#8d98a3'];

/* ---------- SVG-perusmuodot ---------- */

const n2 = v => Math.round(v * 100) / 100;
/** Runko: täytetään kalusteen värillä. */
const box = (x, y, w, h, r = 0) =>
  `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(Math.max(0, w))}" height="${n2(Math.max(0, h))}" rx="${n2(Math.max(0, Math.min(r, w / 2, h / 2)))}"/>`;
/** Vaalea yksityiskohta, esim. tyyny tai allas. */
const light = shape => shape.replace('/>', ' fill="#fff" fill-opacity=".6"/>');
const line = d => `<path d="${d}" fill="none"/>`;
const oval = (cx, cy, rx, ry = rx) =>
  `<ellipse cx="${n2(cx)}" cy="${n2(cy)}" rx="${n2(Math.max(0, rx))}" ry="${n2(Math.max(0, ry))}"/>`;
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');

/** Tuoli keskipisteessä; back kertoo selkänojan suunnan (n/s/e/w). */
function chairAt(cx, cy, s, back) {
  const t = s * 0.16, h = s / 2;
  const rest = {
    n: box(cx - h, cy - h, s, t, 2), s: box(cx - h, cy + h - t, s, t, 2),
    w: box(cx - h, cy - h, t, s, 2), e: box(cx + h - t, cy - h, t, s, 2)
  }[back];
  return box(cx - h, cy - h, s, s, s * 0.18) + rest;
}

/* Pöydän mitat ovat pelkän pöytälevyn mitat. Tuolit piirretään osittain levyn alle
   ja osittain alueen 0..w × 0..h ulkopuolelle. chairs(w, h) kertoo, kuinka paljon ne
   ulottuvat yli: [sivuilla, takana, edessä]. */
const CHAIR_OUT = 0.77;        // osuus tuolista, joka jää näkyviin levyn reunan ulkopuolelle
const TABLE_NOTE = 'Mitat ovat pöytälevyn mitat ilman tuoleja.';

const rowChair = (w, h, perSide) => Math.min(45, w / perSide * 0.8, h * 2);
const roundChair = (w, h) => Math.min(45, Math.min(w, h) * 0.4);
const deskChair = (w, h) => Math.min(50, w * 0.8, h * 2);

/** Suorakaidepöytä, jossa tuolit pitkillä sivuilla. */
function tableWithChairs(w, h, perSide) {
  const s = rowChair(w, h, perSide), c = s * (CHAIR_OUT - 0.5);
  return times(perSide, i => {
    const cx = w * (i + 0.5) / perSide;
    return chairAt(cx, -c, s, 'n') + chairAt(cx, h + c, s, 's');
  }) + box(0, 0, w, h, 3);
}
const rowChairs = perSide => (w, h) => { const out = rowChair(w, h, perSide) * CHAIR_OUT; return [0, out, out]; };

/** Kalusteen piirretty alue keskipisteestä mitattuna, tuolit mukaan lukien. */
function drawnBox(f) {
  const [side, back, front] = FURNITURE_TYPES[f.type].chairs?.(f.w, f.h) || [0, 0, 0];
  return { x0: -f.w / 2 - side, y0: -f.h / 2 - back, x1: f.w / 2 + side, y1: f.h / 2 + front };
}

/**
 * Tiedostoversiossa 1 pöydän mittoihin laskettiin myös tuolit. Muuttaa mitat
 * pöytälevyn mitoiksi niin, että levy pysyy piirustuksessa paikallaan.
 */
function tableTopSize(f) {
  const { w, h } = f, size = v => Math.max(5, round1(v));
  if (f.type === 'dining4' || f.type === 'dining6') f.h = size(h - 1.6 * Math.min(45, h * 0.27));
  else if (f.type === 'roundTable') {
    const edge = 1.56 * 0.24 * Math.min(w, h);
    f.w = size(w - edge);
    f.h = size(h - edge);
  } else if (f.type === 'desk') {
    f.h = size(h - 0.75 * Math.min(50, h * 0.45));
    const move = rotatePoint(0, (f.h - h) / 2, f.rot);      // takareuna pysyy seinässä
    f.x += move.x;
    f.y += move.y;
  }
}

function bed(w, h, pillows) {
  const m = 6, pw = (w - m * (pillows + 1)) / pillows, fold = Math.min(65, h * 0.33);
  return box(0, 0, w, h, 4) + line(`M0 5H${n2(w)}`) +
    times(pillows, i => light(box(m + i * (pw + m), 10, pw, Math.min(38, h * 0.2), 7))) +
    line(`M0 ${n2(fold)}H${n2(w)}M0 ${n2(fold + 14)}H${n2(w)}`);
}

function sofa(w, h, seats) {
  const arm = Math.min(18, w * 0.12), back = Math.min(22, h * 0.26), sw = (w - 2 * arm) / seats;
  return box(0, 0, w, h, 9) + box(arm, back, w - 2 * arm, h - back, 4) +
    times(seats - 1, i => line(`M${n2(arm + sw * (i + 1))} ${n2(back)}V${n2(h)}`)) +
    line(`M${n2(arm)} ${n2(back)}V${n2(h)}M${n2(w - arm)} ${n2(back)}V${n2(h)}`);
}

/* ---------- Kalusteet ---------- */

const FURNITURE_TYPES = {
  /* Olohuone */
  sofa: { name: 'Sohva', w: 210, h: 90, color: '#dbe4ea', draw: (w, h) => sofa(w, h, 3) },
  sofa2: { name: 'Kahden istuttava', w: 160, h: 85, color: '#dbe4ea', draw: (w, h) => sofa(w, h, 2) },
  cornerSofa: {
    name: 'Kulmasohva', w: 260, h: 180, color: '#dbe4ea',
    draw: (w, h) => {
      const d = Math.min(90, w * 0.45, h * 0.6), b = d * 0.24;
      return `<path d="M8 0H${n2(w - 8)}Q${n2(w)} 0 ${n2(w)} 8V${n2(d - 6)}Q${n2(w)} ${n2(d)} ${n2(w - 6)} ${n2(d)}H${n2(d)}V${n2(h - 6)}Q${n2(d)} ${n2(h)} ${n2(d - 6)} ${n2(h)}H6Q0 ${n2(h)} 0 ${n2(h - 6)}V8Q0 0 8 0Z"/>` +
        line(`M${n2(w)} ${n2(b)}H${n2(b)}V${n2(h)}M${n2(d)} ${n2(b)}V${n2(d)}H${n2(b)}M${n2((w + d) / 2)} ${n2(b)}V${n2(d)}`);
    }
  },
  armchair: { name: 'Nojatuoli', w: 85, h: 85, color: '#dbe4ea', draw: (w, h) => sofa(w, h, 1) },
  coffeeTable: {
    name: 'Sohvapöytä', w: 110, h: 60, color: '#ead9c2',
    draw: (w, h) => box(0, 0, w, h, 5) + line(`M8 8H${n2(w - 8)}V${n2(h - 8)}H8Z`)
  },
  tv: {
    name: 'TV-taso', w: 160, h: 40, color: '#ead9c2',
    draw: (w, h) => box(0, 0, w, h, 2) +
      `<rect x="${n2(w * 0.14)}" y="${n2(h * 0.3)}" width="${n2(w * 0.72)}" height="${n2(h * 0.16)}" fill="#39434d"/>`
  },
  bookshelf: {
    name: 'Kirjahylly', w: 80, h: 30, color: '#ead9c2',
    draw: (w, h) => box(0, 0, w, h) + times(Math.max(1, Math.round(w / 9)) - 1, i => {
      const x = (i + 1) * w / Math.max(1, Math.round(w / 9));
      return line(`M${n2(x)} ${n2(h * 0.25)}V${n2(h)}`);
    }) + line(`M0 ${n2(h * 0.25)}H${n2(w)}`)
  },
  rug: {
    name: 'Matto', w: 200, h: 140, color: '#e8cdc4',
    draw: (w, h) => box(0, 0, w, h, 2) + line(`M10 10H${n2(w - 10)}V${n2(h - 10)}H10Z`)
  },
  fireplace: {
    name: 'Takka', w: 100, h: 60, color: '#c3c9d0',
    draw: (w, h) => box(0, 0, w, h) + light(`<path d="M${n2(w * 0.2)} ${n2(h)}V${n2(h * 0.4)}H${n2(w * 0.8)}V${n2(h)}Z"/>`)
  },

  /* Makuuhuone */
  doubleBed: { name: 'Parisänky', w: 160, h: 205, color: '#cfdccb', draw: (w, h) => bed(w, h, 2) },
  singleBed: { name: 'Sänky', w: 90, h: 205, color: '#cfdccb', draw: (w, h) => bed(w, h, 1) },
  nightstand: {
    name: 'Yöpöytä', w: 45, h: 40, color: '#ead9c2',
    draw: (w, h) => box(0, 0, w, h, 2) + oval(w / 2, h / 2, Math.min(w, h) * 0.25)
  },
  wardrobe: {
    name: 'Vaatekaappi', w: 120, h: 60, color: '#ead9c2',
    draw: (w, h) => {
      const doors = Math.max(1, Math.round(w / 60));
      return box(0, 0, w, h) + line(`M0 ${n2(h * 0.48)}H${n2(w)}M0 ${n2(h - 4)}H${n2(w)}`) +
        times(Math.floor((w - 8) / 9), i => line(`M${n2(8 + i * 9)} ${n2(h * 0.2)}l3 ${n2(h * 0.56)}`)) +
        times(doors - 1, i => line(`M${n2(w * (i + 1) / doors)} ${n2(h - 4)}V${n2(h)}`));
    }
  },
  cabinet: {
    name: 'Kaappi', w: 60, h: 60, color: '#ead9c2',
    draw: (w, h) => box(0, 0, w, h) + line(`M0 0L${n2(w)} ${n2(h)}M${n2(w)} 0L0 ${n2(h)}`)
  },

  /* Ruokailu ja työ */
  dining4: {
    name: 'Ruokapöytä + 4 tuolia', w: 130, h: 90, color: '#ead9c2', note: TABLE_NOTE, chairs: rowChairs(2),
    draw: (w, h) => tableWithChairs(w, h, 2)
  },
  dining6: {
    name: 'Ruokapöytä + 6 tuolia', w: 190, h: 90, color: '#ead9c2', note: TABLE_NOTE, chairs: rowChairs(3),
    draw: (w, h) => tableWithChairs(w, h, 3)
  },
  roundTable: {
    name: 'Pyöreä pöytä + 4 tuolia', w: 110, h: 110, color: '#ead9c2', note: TABLE_NOTE,
    chairs: (w, h) => Array(3).fill(roundChair(w, h) * CHAIR_OUT),
    draw: (w, h) => {
      const s = roundChair(w, h), c = s * (CHAIR_OUT - 0.5);
      return chairAt(w / 2, -c, s, 'n') + chairAt(w / 2, h + c, s, 's') +
        chairAt(-c, h / 2, s, 'w') + chairAt(w + c, h / 2, s, 'e') + oval(w / 2, h / 2, w / 2, h / 2);
    }
  },
  chair: { name: 'Tuoli', w: 45, h: 48, color: '#ead9c2', draw: (w, h) => box(0, 0, w, h, 7) + box(0, 0, w, h * 0.17, 2) },
  desk: {
    name: 'Työpöytä', w: 140, h: 70, color: '#ead9c2', note: TABLE_NOTE,
    chairs: (w, h) => [0, 0, deskChair(w, h) * CHAIR_OUT],
    draw: (w, h) => {
      const s = deskChair(w, h), screen = Math.min(56, w * 0.8);
      return chairAt(w / 2, h + s * (CHAIR_OUT - 0.5), s, 's') + box(0, 0, w, h, 2) +
        `<rect x="${n2((w - screen) / 2)}" y="${n2(Math.min(10, h * 0.2))}" width="${n2(screen)}" height="${n2(Math.min(5, h * 0.2))}" fill="#39434d"/>`;
    }
  },

  /* Keittiö */
  counter: {
    name: 'Keittiötaso', w: 120, h: 60, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h) + line(`M0 ${n2(h - 4)}H${n2(w)}`)
  },
  stove: {
    name: 'Liesi', w: 60, h: 60, color: '#ffffff',
    draw: (w, h) => {
      const r = Math.min(w, h) * 0.15;
      return box(0, 0, w, h) + line(`M0 ${n2(h - 5)}H${n2(w)}`) +
        [[0.28, 0.28, 1], [0.72, 0.28, 0.8], [0.28, 0.68, 0.8], [0.72, 0.68, 1]]
          .map(([x, y, k]) => oval(w * x, h * y, r * k) + oval(w * x, h * y, r * k * 0.45)).join('');
    }
  },
  sink: {
    name: 'Tiskiallas', w: 80, h: 60, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h) + light(box(w * 0.08, h * 0.24, w * 0.44, h * 0.6, 5)) +
      light(box(w * 0.58, h * 0.24, w * 0.34, h * 0.6, 5)) + oval(w * 0.3, h * 0.54, 3) +
      oval(w * 0.75, h * 0.54, 3) + line(`M${n2(w * 0.55)} ${n2(h * 0.1)}V${n2(h * 0.42)}`)
  },
  fridge: {
    name: 'Jääkaappi', w: 60, h: 65, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h, 2) + line(`M0 ${n2(h - 6)}H${n2(w)}`) +
      line(`M${n2(w / 2)} ${n2(h * 0.2)}V${n2(h * 0.7)}M${n2(w * 0.28)} ${n2(h * 0.32)}L${n2(w * 0.72)} ${n2(h * 0.58)}M${n2(w * 0.72)} ${n2(h * 0.32)}L${n2(w * 0.28)} ${n2(h * 0.58)}`)
  },

  /* Kylpyhuone ja sauna */
  toilet: {
    name: 'WC-istuin', w: 38, h: 66, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h * 0.28, 3) + oval(w / 2, h * 0.63, w * 0.47, h * 0.37) +
      oval(w / 2, h * 0.64, w * 0.32, h * 0.26)
  },
  washbasin: {
    name: 'Pesuallas', w: 60, h: 45, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h, 5) + light(oval(w / 2, h * 0.57, w * 0.38, h * 0.32)) +
      oval(w / 2, h * 0.57, 2.2) + line(`M${n2(w / 2)} ${n2(h * 0.07)}V${n2(h * 0.38)}`)
  },
  shower: {
    name: 'Suihku', w: 90, h: 90, color: '#e6f0f5',
    draw: (w, h) => box(0, 0, w, h) + line(`M0 0L${n2(w)} ${n2(h)}M${n2(w)} 0L0 ${n2(h)}`) +
      oval(w / 2, h / 2, 6) + light(oval(14, 14, 8))
  },
  bathtub: {
    name: 'Kylpyamme', w: 160, h: 70, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h, 4) + light(box(7, 7, w - 14, h - 14, Math.min(26, h * 0.38))) + oval(22, h / 2, 3)
  },
  washer: {
    name: 'Pesukone', w: 60, h: 60, color: '#ffffff',
    draw: (w, h) => box(0, 0, w, h, 2) + line(`M0 ${n2(h * 0.18)}H${n2(w)}`) + oval(w / 2, h * 0.58, Math.min(w, h) * 0.3)
  },
  saunaBench: {
    name: 'Lauteet', w: 200, h: 110, color: '#ead9c2',
    draw: (w, h) => box(0, 0, w, h) + times(9, i => line(`M0 ${n2(h * (i + 1) / 10)}H${n2(w)}`)) +
      line(`M0 ${n2(h * 0.6 - 2)}H${n2(w)}`)
  },
  saunaStove: {
    name: 'Kiuas', w: 45, h: 45, color: '#c3c9d0',
    draw: (w, h) => box(0, 0, w, h, 3) + [[0.3, 0.3], [0.65, 0.28], [0.47, 0.52], [0.25, 0.68], [0.72, 0.68]]
      .map(([x, y]) => oval(w * x, h * y, w * 0.14, h * 0.12)).join('')
  },

  /* Muut */
  stairs: {
    name: 'Portaat', w: 90, h: 280, color: '#ffffff',
    draw: (w, h) => {
      const steps = Math.max(2, Math.round(h / 26)), m = w / 2;
      return box(0, 0, w, h) + times(steps - 1, i => line(`M0 ${n2(h * (i + 1) / steps)}H${n2(w)}`)) +
        line(`M${n2(m)} ${n2(h - 10)}V12M${n2(m - 9)} 26L${n2(m)} 12L${n2(m + 9)} 26`);
    }
  },
  plant: {
    name: 'Viherkasvi', w: 45, h: 45, color: '#cfdccb',
    draw: (w, h) => oval(w / 2, h / 2, w / 2, h / 2) + times(6, i => {
      const p = rotatePoint(0, -0.44, i * 60);
      return line(`M${n2(w / 2)} ${n2(h / 2)}L${n2(w / 2 + p.x * w)} ${n2(h / 2 + p.y * h)}`);
    })
  }
};

const FURNITURE_GROUPS = [
  ['Olohuone', ['sofa', 'sofa2', 'cornerSofa', 'armchair', 'coffeeTable', 'tv', 'bookshelf', 'rug', 'fireplace']],
  ['Makuuhuone', ['doubleBed', 'singleBed', 'nightstand', 'wardrobe', 'cabinet']],
  ['Ruokailu ja työ', ['dining4', 'dining6', 'roundTable', 'chair', 'desk']],
  ['Keittiö', ['counter', 'stove', 'sink', 'fridge']],
  ['Kylpyhuone ja sauna', ['toilet', 'washbasin', 'shower', 'bathtub', 'washer', 'saunaBench', 'saunaStove']],
  ['Muut', ['stairs', 'plant']]
];

/* ---------- Ovet ja ikkunat ----------
   Piirretään seinän suuntaiseen koordinaatistoon: x seinää pitkin
   aukon keskeltä, y poikittain. t = seinän paksuus. */

const OPENING_TYPES = {
  door: { name: 'Ovi', width: 90, flips: true, draw: (w, t) => doorLeaf(w, t, -w / 2, w, 1) },
  doubleDoor: {
    name: 'Pariovi', width: 150, flips: true,
    draw: (w, t) => doorLeaf(w, t, -w / 2, w / 2, 1) + doorLeaf(w, t, w / 2, w / 2, -1)
  },
  slidingDoor: {
    name: 'Liukuovi', width: 160, flips: true,
    draw: (w, t) => {
      const p = Math.max(3, t * 0.22);
      return `<rect x="${n2(-w / 2)}" y="${n2(-p)}" width="${n2(w / 2 + 4)}" height="${n2(p)}"/>` +
        `<rect x="-4" y="0" width="${n2(w / 2 + 4)}" height="${n2(p)}"/>` +
        line(`M${n2(w * 0.36)} ${n2(t / 2 + 9)}H${n2(w * 0.12)}m7 -5l-7 5l7 5`);
    }
  },
  window: {
    name: 'Ikkuna', width: 120, flips: false,
    draw: (w, t) => `<rect x="${n2(-w / 2)}" y="${n2(-t / 2)}" width="${n2(w)}" height="${n2(t)}"/>` +
      line(`M${n2(-w / 2)} ${n2(-t * 0.12)}H${n2(w / 2)}M${n2(-w / 2)} ${n2(t * 0.12)}H${n2(w / 2)}`)
  },
  passage: {
    name: 'Oviaukko', width: 90, flips: false,
    draw: (w, t) => `<path d="M${n2(-w / 2)} ${n2(-t / 2)}H${n2(w / 2)}M${n2(-w / 2)} ${n2(t / 2)}H${n2(w / 2)}" fill="none" stroke-dasharray="6 5"/>`
  }
};

/** Oven lehti ja avautumiskaari. hinge = saranan x, dir = 1 avautuu vasemmalta, -1 oikealta. */
function doorLeaf(w, t, hinge, r, dir) {
  const y = t / 2, leaf = 4;
  return `<rect x="${n2(dir > 0 ? hinge : hinge - leaf)}" y="${n2(y)}" width="${leaf}" height="${n2(r)}"/>` +
    `<path d="M${n2(hinge)} ${n2(y + r)}A${n2(r)} ${n2(r)} 0 0 ${dir > 0 ? 0 : 1} ${n2(hinge + dir * r)} ${n2(y)}" fill="none" stroke-width=".8"/>`;
}

/* ---------- Esimerkkikaksio ---------- */

function sampleDoc() {
  const d = emptyDoc();
  d.name = 'Esimerkkikaksio';
  const wall = (id, x1, y1, x2, y2, thickness) => d.walls.push({ id, x1, y1, x2, y2, thickness });
  const opening = (type, wallId, pos, width, flipX = false, flipY = false) =>
    d.openings.push({ id: newId('o'), type, wallId, pos, width, flipX, flipY });
  const put = (type, x, y, rot = 0, extra = {}) => {
    const { name, w, h, color } = FURNITURE_TYPES[type];
    d.furniture.push({ id: newId('f'), type, name, x, y, w, h, rot, color, ...extra });
  };
  const room = (name, x, y, color) => d.rooms.push({ id: newId('r'), name, x, y, color });

  wall('w1', 0, 0, 800, 0, 20); wall('w2', 800, 0, 800, 600, 20);
  wall('w3', 800, 600, 0, 600, 20); wall('w4', 0, 600, 0, 0, 20);
  wall('w5', 480, 0, 480, 600, 10); wall('w6', 480, 340, 800, 340, 10);

  opening('window', 'w1', 170, 120); opening('window', 'w4', 200, 180); opening('window', 'w2', 170, 140);
  opening('door', 'w3', 470, 90);
  opening('door', 'w5', 280, 80, false, true); opening('door', 'w5', 530, 80);

  put('fridge', 40, 42.5); put('counter', 100, 40, 0, { w: 60 }); put('sink', 170, 40);
  put('stove', 240, 40); put('counter', 310, 40, 0, { w: 80 });
  put('dining4', 330, 200, 90);
  put('rug', 175, 410, 90); put('sofa', 55, 410, 270); put('coffeeTable', 170, 410, 90); put('tv', 455, 405, 90, { w: 120 });
  put('doubleBed', 687.5, 180, 90); put('nightstand', 770, 77, 90); put('nightstand', 770, 283, 90);
  put('wardrobe', 555, 40);
  put('toilet', 560, 378); put('washbasin', 640, 367.5); put('washer', 750, 375); put('shower', 745, 545);

  room('Olohuone ja keittiö', 350, 320, ROOM_COLORS[1]);
  room('Makuuhuone', 670, 298, ROOM_COLORS[2]);
  room('Kylpyhuone', 595, 480, ROOM_COLORS[0]);
  return d;
}
