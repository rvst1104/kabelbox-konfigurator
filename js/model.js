// Parametrisches Modell der Kabelbox. Eine Quelle der Wahrheit für Vorschau, Pläne, Dateien und Kosten.
import { boolOp, offset, rect, circle, stadium, uNotch, roundRect, bbox, mapShapes, perimeter } from './geom2d.js';
import { extrude, orthoSolid, transform, toOrigin, merge, volume, mbbox, canonKey } from './mesh.js';
import { nest } from './export.js';

export const TIERS = [
  { id: 'hybrid', name: 'Hybrid', sub: 'Gedruckte Ecken, Platten vom Baumarkt-Zuschnitt', price: '€' },
  { id: 'print', name: '3D-Druck', sub: 'Alles gedruckt, große Wände werden geteilt', price: '€' },
  { id: 'laser', name: 'Lasercut', sub: 'Sperrholz mit Fingerzinken', price: '€€' },
  { id: 'wood', name: 'Massivholz', sub: 'Leimholz oder Multiplex, gedübelt', price: '€€€' },
];

// Richtpreise: Platten in €/m², Druck in €/kg
export const MATS = {
  hybrid: [
    { id: 'mdf6', name: 'MDF 6 mm', t: 6, eur: 11, color: '#b9a079' },
    { id: 'hdf3', name: 'HDF 3 mm, weiß beschichtet', t: 3, eur: 9, color: '#eeeeea' },
    { id: 'mdfw8', name: 'MDF 8 mm, weiß lackiert', t: 8, eur: 24, color: '#f4f3ef' },
    { id: 'sp8', name: 'Pappel-Sperrholz 8 mm', t: 8, eur: 22, color: '#e4cf9f' },
  ],
  print: [
    { id: 'petg3', name: 'PETG, Wand 3 mm', t: 3, eur: 22 },
    { id: 'petg4', name: 'PETG, Wand 4 mm', t: 4, eur: 22 },
    { id: 'asa3', name: 'ASA, Wand 3 mm', t: 3, eur: 28 },
  ],
  laser: [
    { id: 'pa4', name: 'Pappel-Sperrholz 4 mm', t: 4, eur: 16, color: '#e8d4a6' },
    { id: 'bi4', name: 'Birke-Sperrholz 4 mm', t: 4, eur: 28, color: '#ecd9b4' },
    { id: 'bi6', name: 'Birke-Sperrholz 6 mm', t: 6, eur: 36, color: '#ecd9b4' },
    { id: 'mdf3', name: 'MDF 3 mm', t: 3, eur: 8, color: '#b9a079' },
  ],
  wood: [
    { id: 'bu18', name: 'Buche-Leimholz 18 mm', t: 18, eur: 55, color: '#ddb487' },
    { id: 'ei18', name: 'Eiche-Leimholz 18 mm', t: 18, eur: 95, color: '#c9a06b' },
    { id: 'mpx15', name: 'Birke-Multiplex 15 mm', t: 15, eur: 60, color: '#ead6ad' },
    { id: 'ki18', name: 'Kiefer-Leimholz 18 mm', t: 18, eur: 30, color: '#e6c58f' },
  ],
};

export const COLORS = [
  { id: '#3b4247', name: 'Anthrazit' }, { id: '#f2f1ec', name: 'Weiß' }, { id: '#1d1f21', name: 'Schwarz' },
  { id: '#8a6a4a', name: 'Holzbraun' }, { id: '#6f8f7a', name: 'Salbei' },
];

export const PRESETS = [
  { id: 'standard', name: 'Standard-Kabelbox', L: 400, D: 160, H: 140 },
  { id: 'gross', name: 'Große Box für 8-fach-Leisten', L: 520, D: 190, H: 160 },
  { id: 'klein', name: 'Kleine Box für 3-fach-Leisten', L: 300, D: 130, H: 120 },
  { id: 'flach', name: 'Flache Box unters Lowboard', L: 600, D: 200, H: 100 },
];

export const DEFAULTS = {
  L: 400, D: 160, H: 140, dimMode: 'outer', tier: 'hybrid', lid: 'top',
  mat: { hybrid: 'mdf6', print: 'petg3', laser: 'pa4', wood: 'bu18' },
  cable: 'both', cableW: 45, cableH: 40, vents: true, feet: true, grip: true, soft: true, softR: 3, color: '#3b4247',
  hyb: { skin: 2.4, arm: 30, cl: 0.25 },
  laser: { kerf: 0.15, finger: 0, sheetW: 800, sheetH: 450, cutColor: '#ff0000' },
  print: { cl: 0.15, bed: 256 },
  wood: { join: 'dowel' },
  // Laser-Richtwerte abgeglichen mit Online-Diensten (Dez. 2026): Grundgebühr je Datei, € je Meter Schnitt, Versand
  price: { m2: {}, cut: 1, laserMode: 'online', online: { m: 1.9, base: 15, ship: 10 }, own: { m: 0.8 } },
};

const AX = ['x', 'y', 'z'];
const UV = { z: ['x', 'y'], y: ['x', 'z'], x: ['y', 'z'] };
const B = (x0, x1, y0, y1, z0, z1) => ({ x: [x0, x1], y: [y0, y1], z: [z0, z1] });
const r1 = v => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function inter(a, b) {
  const r = {};
  for (const k of AX) {
    const lo = Math.max(a[k][0], b[k][0]), hi = Math.min(a[k][1], b[k][1]);
    if (hi - lo < 1e-6) return null;
    r[k] = [lo, hi];
  }
  return r;
}
const rectUV = (box, n) => { const [a, b] = UV[n]; return rect(box[a][0], box[b][0], box[a][1], box[b][1]); };
const dilate = (b, d) => ({ x: [b.x[0] - d, b.x[1] + d], y: [b.y[0] - d, b.y[1] + d], z: [b.z[0] - d, b.z[1] + d] });
const inBox = (b, x, y, z) => x > b.x[0] && x < b.x[1] && y > b.y[0] && y < b.y[1] && z > b.z[0] && z < b.z[1];
const thick = p => p.b[p.n][1] - p.b[p.n][0];

export function matOf(P) {
  const list = MATS[P.tier];
  const m = list.find(m => m.id === P.mat[P.tier]) || list[0];
  const eur = P.price.m2[m.id];
  return { ...m, eur: eur > 0 ? eur : m.eur };
}

// ---------- Maße ----------
export function dims(P) {
  const m = matOf(P), t = m.t, s = P.hyb.skin, warn = [];
  let lid = P.lid;
  if (P.tier === 'hybrid' && lid === 'flap') { lid = 'top'; warn.push('Die Klappe nach vorne gibt es bei Hybrid noch nicht. Verwendet wird der Deckel oben.'); }
  const hyb = P.tier === 'hybrid';
  const wallT = hyb ? s + t : t;
  // Klappe: sitzt zwischen den Seiten und dreht um eine Achse an der Unterkante.
  // e = Rücksprung hinter die Vorderkante (Platz für das Achsloch), gb = Luft unten, damit die Kante frei dreht.
  let flap = null;
  if (lid === 'flap') {
    const wood = P.tier === 'wood', half = v => Math.ceil(v * 2) / 2;
    const e = wood ? 0 : half(0.21 * t + 2.3), gb = half(0.21 * t + 0.5);
    flap = { e, gb, gs: wood ? 1.5 : 1, gt: 1.5, mag: wood ? 0.5 : 6.5, stop: wood ? 30 : 25 };
    flap.axisY = e + t / 2; flap.axisZ = t + gb + t / 2;
    flap.open = Math.PI / 2 + Math.min(0.35, Math.atan(gb / Math.max(1, e + t / 2)));
  }
  const frontT = flap ? flap.e + t : wallT;
  const botT = hyb ? s + t : t;
  const topT = hyb ? (lid === 'top' ? t : s + t) : t;
  let L, D, H;
  if (P.dimMode === 'inner') { L = P.L + 2 * wallT; D = P.D + wallT + frontT; H = P.H + botT + topT; }
  else { L = P.L; D = P.D; H = P.H; }
  const minL = 2 * wallT + 40, minD = wallT + frontT + 40, minH = botT + topT + 40;
  if (L < minL || D < minD || H < minH) warn.push('Die Box ist zu klein für Material und Wandstärke. Die Maße wurden auf das Minimum angehoben.');
  L = clamp(L, minL, 1500); D = clamp(D, minD, 800); H = clamp(H, minH, 600);
  const inner = [L - 2 * wallT, D - wallT - frontT, H - botT - topT];
  return { L, D, H, t, s, lid, wallT, frontT, botT, topT, inner, mat: m, warn, flap, feetH: P.feet ? 4 : 0 };
}

// ---------- Plattensatz für Fingerzinken (Laser, Druck) und stumpfe Stöße (Massivholz) ----------
function panelSet(d, mode) {
  const { L, D, H, t, lid } = d, g = mode === 'butt' ? 1 : 0.6, ps = [];
  const add = o => ps.push({ joined: true, role: 'body', ...o });
  const butt = mode === 'butt';
  const rw = butt ? 15 : 8;
  if (lid === 'top') {
    const Hw = H - t;
    add({ id: 'boden', name: 'Boden', n: 'z', b: B(0, L, 0, D, 0, t), prio: 1 });
    add({ id: 'front', name: 'Vorderwand', n: 'y', b: B(0, L, 0, t, 0, Hw), prio: 3 });
    add({ id: 'rueck', name: 'Rückwand', n: 'y', b: B(0, L, D - t, D, 0, Hw), prio: 3 });
    add({ id: 'links', name: 'Seite links', n: 'x', b: B(0, t, 0, D, 0, Hw), prio: 2 });
    add({ id: 'rechts', name: 'Seite rechts', n: 'x', b: B(L - t, L, 0, D, 0, Hw), prio: 2 });
    add({ id: 'deckel', name: 'Deckel', n: 'z', b: B(0, L, 0, D, Hw, H), joined: false, role: 'lid' });
    const c = t + g, z = [Hw - t, Hw];
    add({ id: 'rand_v', name: 'Deckelrand vorne', n: 'z', b: B(c, L - c, c, c + rw, ...z), joined: false, role: 'lid' });
    add({ id: 'rand_h', name: 'Deckelrand hinten', n: 'z', b: B(c, L - c, D - c - rw, D - c, ...z), joined: false, role: 'lid' });
    add({ id: 'rand_l', name: 'Deckelrand links', n: 'z', b: B(c, c + rw, c + rw, D - c - rw, ...z), joined: false, role: 'lid' });
    add({ id: 'rand_r', name: 'Deckelrand rechts', n: 'z', b: B(L - c - rw, L - c, c + rw, D - c - rw, ...z), joined: false, role: 'lid' });
  } else if (lid === 'slide') {
    add({ id: 'boden', name: 'Boden', n: 'z', b: B(0, L, 0, D, 0, t), prio: 1 });
    add({ id: 'front', name: 'Vorderwand', n: 'y', b: B(0, L, 0, t, 0, H), prio: 3 });
    add({ id: 'rueck', name: 'Rückwand', n: 'y', b: B(0, L, D - t, D, 0, H), prio: 3 });
    add({ id: 'links', name: 'Seite links', n: 'x', b: B(0, t, 0, D, 0, H), prio: 2 });
    add({ id: 'rechts', name: 'Seite rechts (niedriger)', n: 'x', b: B(L - t, L, 0, D, 0, H - t - g), prio: 2 });
    add({ id: 'deckel', name: 'Schiebedeckel', n: 'z', b: B(t + g, L, t + g, D - t - g, H - t, H), joined: false, role: 'lid' });
    add({ id: 'leiste_v', name: 'Laufleiste vorne', n: 'z', b: B(t, L - t, t, t + rw, H - 2 * t, H - t), joined: false, role: 'rail', wall: 'f' });
    add({ id: 'leiste_h', name: 'Laufleiste hinten', n: 'z', b: B(t, L - t, D - t - rw, D - t, H - 2 * t, H - t), joined: false, role: 'rail', wall: 'b' });
  } else if (lid === 'slideF') {
    // Schiebedeckel von vorne: Vorderwand niedriger, Laufleisten an den Seiten
    add({ id: 'boden', name: 'Boden', n: 'z', b: B(0, L, 0, D, 0, t), prio: 1 });
    add({ id: 'front', name: 'Vorderwand (niedriger)', n: 'y', b: B(0, L, 0, t, 0, H - t - g), prio: 2 });
    add({ id: 'rueck', name: 'Rückwand', n: 'y', b: B(0, L, D - t, D, 0, H), prio: 4 });
    add({ id: 'links', name: 'Seite links', n: 'x', b: B(0, t, 0, D, 0, H), prio: 3 });
    add({ id: 'rechts', name: 'Seite rechts', n: 'x', b: B(L - t, L, 0, D, 0, H), prio: 3 });
    add({ id: 'deckel', name: 'Schiebedeckel', n: 'z', b: B(t + g, L - t - g, 0, D - t - g, H - t, H), joined: false, role: 'lid' });
    add({ id: 'leiste_l', name: 'Laufleiste links', n: 'z', b: B(t, t + rw, t, D - t, H - 2 * t, H - t), joined: false, role: 'rail', wall: 'l' });
    add({ id: 'leiste_r', name: 'Laufleiste rechts', n: 'z', b: B(L - t - rw, L - t, t, D - t, H - 2 * t, H - t), joined: false, role: 'rail', wall: 'r' });
  } else {
    // Klappe: zwischen den Seiten, dreht unten um Achszapfen (Laser/Druck) oder Dübel (Holz)
    const f = d.flap;
    add({ id: 'boden', name: 'Boden', n: 'z', b: B(0, L, 0, D, 0, t), prio: 1 });
    add({ id: 'oben', name: 'Oberseite', n: 'z', b: B(0, L, 0, D, H - t, H), prio: butt ? 4 : 1 });
    add({ id: 'rueck', name: 'Rückwand', n: 'y', b: B(0, L, D - t, D, 0, H), prio: 3 });
    add({ id: 'links', name: 'Seite links', n: 'x', b: B(0, t, 0, D, 0, H), prio: 2 });
    add({ id: 'rechts', name: 'Seite rechts', n: 'x', b: B(L - t, L, 0, D, 0, H), prio: 2 });
    add({ id: 'klappe', name: 'Klappe (Front)', n: 'y', b: B(t + f.gs, L - t - f.gs, f.e, f.e + t, t + f.gb, H - t - f.gt), joined: false, role: 'lid' });
    const ys = f.e + t + f.mag, S = f.stop;
    add({ id: 'anschlag_l', name: 'Anschlagklotz', n: 'y', b: B(t, t + S, ys, ys + t, H - t - S, H - t), joined: false, role: 'stop' });
    add({ id: 'anschlag_r', name: 'Anschlagklotz', n: 'y', b: B(L - t - S, L - t, ys, ys + t, H - t - S, H - t), joined: false, role: 'stop' });
  }
  return ps;
}

function rank(a, b) { return a.prio !== b.prio ? a.prio - b.prio : (a.id < b.id ? 1 : -1); }

function subtractIntervals([a, b], cuts) {
  const cs = cuts.map(([p, q]) => [Math.max(a, p), Math.min(b, q)]).filter(([p, q]) => q > p).sort((u, v) => u[0] - v[0]);
  const out = []; let cur = a;
  for (const [p, q] of cs) { if (p - cur > 1e-6) out.push([cur, p]); cur = Math.max(cur, q); }
  if (b - cur > 1e-6) out.push([cur, b]);
  return out;
}

// Stöße auflösen: Überlappungen werden zu Zinken (finger) oder ganz einer Platte zugeschlagen (butt)
function resolve(ps, mode, fw, joinKind) {
  const J = ps.filter(p => p.joined);
  for (const p of ps) { p.remove = []; p.marks = []; }
  for (let i = 0; i < J.length; i++) for (let j = i + 1; j < J.length; j++) {
    const A = J[i], Bp = J[j];
    if (A.n === Bp.n) continue;
    const ov = inter(A.b, Bp.b);
    if (!ov) continue;
    const c = AX.find(k => k !== A.n && k !== Bp.n);
    const [hi, lo] = rank(A, Bp) > 0 ? [A, Bp] : [Bp, A];
    const blocked = [];
    for (const Cp of J) {
      if (Cp === A || Cp === Bp) continue;
      const o3 = inter(ov, Cp.b);
      if (!o3) continue;
      blocked.push(o3[c]);
      const owner = [A, Bp, Cp].reduce((m, p) => (rank(p, m) > 0 ? p : m));
      for (const p of [A, Bp, Cp]) if (p !== owner) p.remove.push(o3);
    }
    for (const [c0, c1] of subtractIntervals(ov[c], blocked)) {
      const len = c1 - c0;
      let n = mode === 'butt' ? 1 : Math.max(1, Math.floor(len / fw));
      if (n % 2 === 0) n--;
      const seg = len / n;
      for (let k = 0; k < n; k++) {
        const box = { ...ov }; box[c] = [c0 + k * seg, c0 + (k + 1) * seg];
        (k % 2 === 0 ? lo : hi).remove.push(box);
      }
      if (mode === 'butt') addDowels(hi, lo, ov, c, c0, c1, joinKind);
    }
  }
}

function addDowels(hi, lo, ov, c, c0, c1, kind) {
  const len = c1 - c0;
  if (len < 30) return;
  const n = len < 160 ? 2 : Math.ceil(len / 180) + 1, e = Math.min(40, len / 4);
  const ta = thick(lo), dw = kind === 'screw' ? 4 : (ta >= 15 ? 8 : 6);
  const mid = (ov[lo.n][0] + ov[lo.n][1]) / 2;
  const loRange = lo.b[hi.n];
  const edgeAtMax = loRange[1] - ov[hi.n][1] > 1e-6; // lo liegt auf der +Seite von hi
  const edge = edgeAtMax ? ov[hi.n][1] : ov[hi.n][0];
  for (let k = 0; k < n; k++) {
    const pos = c0 + e + ((len - 2 * e) * k) / (n - 1);
    const ph = {}; ph[c] = pos; ph[lo.n] = mid;
    hi.marks.push({ kind: 'face', u: ph[UV[hi.n][0]], v: ph[UV[hi.n][1]], d: dw, depth: 0 });
    const pl = {}; pl[c] = pos; pl[hi.n] = edge;
    const dir = {}; dir[c] = 0; dir[hi.n] = edgeAtMax ? 1 : -1;
    const [ua, va] = UV[lo.n];
    lo.marks.push({ kind: 'edge', u: pl[ua], v: pl[va], du: dir[ua], dv: dir[va], d: kind === 'screw' ? 2.5 : dw, depth: kind === 'screw' ? 30 : 20 });
  }
}

// ---------- Aussparungen und Lüftung ----------
function makeCuts(P, d, g) {
  const cuts = [];
  const { lid } = d;
  const fromBottom = lid === 'flap';
  const maxDepth = (g.zIn[1] - g.zIn[0]) * 0.75;
  const w = clamp(P.cableW, 15, 120), h = clamp(P.cableH, w / 2 + 1, Math.max(w / 2 + 1, maxDepth));
  const sides = { both: ['l', 'r'], left: ['l'], right: ['r'], back: ['b'], none: [] }[P.cable] || [];
  const fr = softR(P);
  const notch = (uc, top, f) => fromBottom ? uNotch(uc, 0, w, h, 1, 12, f) : uNotch(uc, top, w, h, -1, 12, f);
  for (const sd of sides) {
    if (sd === 'b') {
      const top = g.backTop;
      cuts.push({ axis: 'y', range: g.yB, kind: 'cable', side: 'b', poly: notch(d.L / 2, top, fr), base: notch(d.L / 2, top, 0) });
    } else {
      const top = sd === 'l' ? g.topL : g.topR;
      const uc = (g.ySide[0] + g.ySide[1]) / 2;
      cuts.push({ axis: 'x', range: sd === 'l' ? g.xL : g.xR, kind: 'cable', side: sd, poly: notch(uc, top, fr), base: notch(uc, top, 0) });
    }
  }
  if (P.vents) {
    const [z0, z1] = g.zIn, ih = z1 - z0;
    const rows = ih >= 75 ? [z0 + 24, z1 - 24] : [(z0 + z1) / 2];
    const slot = g.vent === 'slot';
    const pitch = slot ? 12 : 24;
    const [x0, x1] = [g.xIn[0] + g.ventMargin, g.xIn[1] - g.ventMargin];
    const n = Math.min(32, Math.floor((x1 - x0) / pitch) + 1);
    const span = (n - 1) * pitch, xs = (x0 + x1) / 2 - span / 2;
    const hs = Math.min(26, ih / 3.2);
    for (const zc of rows) for (let i = 0; i < n; i++) {
      const xc = xs + i * pitch;
      if (sides.includes('b') && Math.abs(xc - d.L / 2) < w / 2 + 14) continue;
      cuts.push({ axis: 'y', range: g.yB, kind: 'vent', poly: slot ? stadium(xc, zc, hs, 5, false, 6) : circle(xc, zc, 5, 20) });
    }
  }
  return cuts;
}

function cutPolys(p, cuts) {
  const out = [];
  for (const ct of cuts) {
    const r = p.b[ct.axis];
    const lo = Math.max(r[0], ct.range[0]), hi = Math.min(r[1], ct.range[1]);
    if (hi - lo < 1e-6) continue;
    if (p.n === ct.axis) { out.push(ct.poly); continue; }
    const [ca, cb] = UV[ct.axis], slab = p.b[p.n];
    const onA = p.n === ca;
    const strip = onA ? rect(slab[0], -1e4, slab[1], 1e4) : rect(-1e4, slab[0], 1e4, slab[1]);
    const res = boolOp('inter', [{ outer: ct.base || ct.poly, holes: [] }], [strip]);
    if (!res.length) continue;
    const k = onA ? 1 : 0, other = onA ? cb : ca;
    let a = Infinity, b = -Infinity;
    for (const s of res) for (const pt of s.outer) { a = Math.min(a, pt[k]); b = Math.max(b, pt[k]); }
    const box = {}; box[ct.axis] = [Math.abs(lo - r[0]) < 1e-6 ? lo - 1 : lo, Math.abs(hi - r[1]) < 1e-6 ? hi + 1 : hi]; box[other] = [a, b]; box[p.n] = slab;
    out.push(rectUV(box, p.n));
  }
  return out;
}

function panelShapes(p, cuts) {
  const [a, b] = UV[p.n];
  const r0 = [p.b[a][0], p.b[b][0], p.b[a][1], p.b[b][1]];
  let base = [{ outer: p.round ? roundRect(...r0, p.round.r, p.round.c) : rect(...r0), holes: [] }];
  if (p.add && p.add.length) base = boolOp('union', base, p.add);
  // Ausschnitte an der Plattenkante etwas über die Kante hinaus verlängern, sonst entstehen entartete Löcher
  const ext = (lo, hi, k) => [Math.abs(lo - p.b[k][0]) < 1e-6 ? lo - 1 : lo, Math.abs(hi - p.b[k][1]) < 1e-6 ? hi + 1 : hi];
  const remRect = r => { const [u0, u1] = ext(r[a][0], r[a][1], a), [v0, v1] = ext(r[b][0], r[b][1], b); return rect(u0, v0, u1, v1); };
  const clips = [...(p.remove || []).map(remRect), ...(p.role === 'body' ? cutPolys(p, cuts) : []), ...(p.holes || [])];
  return clips.length ? boolOp('diff', base, clips) : base;
}

// Platte in Weltkoordinaten bringen
function panelMesh(p, shapes) {
  const m = extrude(shapes, thick(p)), w0 = p.b[p.n][0];
  if (p.n === 'z') return transform(m, (u, v, w) => [u, v, w0 + w]);
  if (p.n === 'y') return transform(m, (u, v, w) => [u, w0 + w, v], true);
  return transform(m, (u, v, w) => [w0 + w, u, v]);
}

// Abrunden: Radius in mm oder 0
const softR = P => (P.soft ? clamp(+P.softR || 0, 0, 10) : 0);

// Welche Ecken eines Teils frei liegen und gerundet werden (nur Deckel und Klappe, die Kasten-Ecken sind Verbindungen)
function softCorners(p, d, r) {
  if (!r) return null;
  if (p.id === 'deckel') {
    const c = { top: [1, 1, 1, 1], slide: [0, 1, 1, 0], slideF: [1, 1, 0, 0] }[d.lid];
    return c ? { r, c } : null;
  }
  if (p.id === 'klappe') return { r, c: [0, 0, 1, 1] };
  return null;
}

function gripHoles(p, d, fr = 0) {
  const { L, D, H } = d;
  if (p.id === 'deckel') {
    if (d.lid === 'slide') return [stadium(p.b.x[1] - 32, (p.b.y[0] + p.b.y[1]) / 2, 50, 20, false)];
    if (d.lid === 'slideF') return [stadium(L / 2, p.b.y[0] + 32, 50, 20, true)];
    return [stadium(L / 2, D / 2, 50, 20, true)];
  }
  if (p.id === 'klappe') return [fr ? uNotch(L / 2, p.b.z[1], 36, 18.5 + fr, -1, 12, fr) : uNotch(L / 2, p.b.z[1], 36, 14, -1)];
  return [];
}

// ---------- Druckteile teilen (Schwalbenschwanz-Puzzle) ----------
function cutCurve(pos, segs, t, along, blocked = () => false) {
  // along = 'u': senkrechter Schnitt bei u=pos; Punkte als [u,v]. Zapfen nicht in Löcher legen.
  const pts = [[pos, -1e4]];
  for (const [a, b] of segs) {
    const m = t + 9, usable = b - a - 2 * m;
    if (usable < 22) continue;
    const nb = Math.max(1, Math.round(usable / 90));
    for (let k = 0; k < nb; k++) {
      const c = a + m + (usable * (k + 0.5)) / nb, bw = 14, dd = 7;
      if (blocked(pos - 2, pos + dd + 2, c - bw * 0.75 - 3, c + bw * 0.75 + 3)) continue;
      pts.push([pos, c - bw / 2], [pos + dd, c - bw * 0.75], [pos + dd, c + bw * 0.75], [pos, c + bw / 2]);
    }
  }
  pts.push([pos, 1e4]);
  return along === 'u' ? pts : pts.map(([u, v]) => [v, u]);
}

function splitForBed(shapes, maxW, cl, t) {
  const bb = bbox(shapes);
  const nu = Math.ceil(bb.w / maxW), nv = Math.ceil(bb.h / maxW);
  if (nu <= 1 && nv <= 1) return [shapes];
  // Löcher (Griffloch, Lüftung) als Sperrflächen: Schnitte und Zapfen weichen aus
  const hb = shapes.flatMap(sh => sh.holes.map(h => bbox([{ outer: h, holes: [] }])));
  // Randausschnitte (Griffmulde, Kabelschlitz) ebenfalls meiden, sofern klein
  for (const g of boolOp('diff', [{ outer: rect(bb.x0, bb.y0, bb.x1, bb.y1), holes: [] }], shapes.map(s => s.outer))) {
    const b = bbox([g]);
    if (b.w < 120 && b.h < 120 && Math.min(b.w, b.h) > 2 * t + 1) hb.push(b); // Zinkenlücken ignorieren
  }
  const hitU = (u0, u1, v0, v1) => hb.some(b => u1 > b.x0 - 6 && u0 < b.x1 + 6 && v1 > b.y0 - 6 && v0 < b.y1 + 6);
  // Schnittlagen suchen, die keine Löcher treffen; notfalls ein Teil mehr
  const place = (n0, lo, span, free) => {
    for (let n = n0; n <= n0 + 2; n++) {
      if (n <= 1) return [];
      const slack = Math.min(80, (maxW - span / n) * (n === 2 ? 1 : 0.5) - 2);
      let ok = true;
      const cuts = [...Array(n - 1)].map((_, i) => {
        const nom = lo + (span * (i + 1)) / n;
        for (let d = 0; d <= slack; d += 4) for (const sg of [1, -1]) if (free(nom + sg * d)) return nom + sg * d;
        ok = false; return nom;
      });
      if (ok || n === n0 + 2) return cuts;
    }
    return [];
  };
  const us = place(nu, bb.x0, bb.w, u => !hb.some(b => u > b.x0 - 6 && u < b.x1 + 6));
  const vs = place(nv, bb.y0, bb.h, v => !hb.some(b => v > b.y0 - 6 && v < b.y1 + 6));
  const NU = us.length + 1, NV = vs.length + 1;
  const rowB = [bb.y0, ...vs, bb.y1], colB = [bb.x0, ...us, bb.x1];
  const rows = rowB.slice(1).map((v, i) => [rowB[i], v]), cols = colB.slice(1).map((v, i) => [colB[i], v]);
  const narrowV = bb.h < 45, narrowU = bb.w < 45;
  const vc = us.map(u => cutCurve(u, narrowV ? [] : rows, t, 'u', (p0, p1, c0, c1) => hitU(p0, p1, c0, c1)));
  const hc = vs.map(v => cutCurve(v, narrowU ? [] : cols, t, 'v', (p0, p1, c0, c1) => hitU(c0, c1, p0, p1)));
  const BIG = 1e4;
  const side = (curve, keepLow, horiz) => {
    // Halbebene: Kurve plus ferne Ecken; keepLow = Seite mit kleineren Koordinaten
    const far = keepLow ? -BIG : BIG;
    const tail = horiz ? [[BIG, far], [-BIG, far]] : [[far, BIG], [far, -BIG]];
    const poly = [...curve, ...tail];
    const sh = offset([{ outer: poly, holes: [] }], -cl / 2);
    return sh.length ? sh[0].outer : poly;
  };
  const pieces = [];
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    let cur = shapes;
    if (i > 0) cur = boolOp('inter', cur, [side(vc[i - 1], false, false)]);
    if (i < NU - 1) cur = boolOp('inter', cur, [side(vc[i], true, false)]);
    if (j > 0) cur = boolOp('inter', cur, [side(hc[j - 1], false, true)]);
    if (j < NV - 1) cur = boolOp('inter', cur, [side(hc[j], true, true)]);
    if (cur.length) pieces.push(cur);
  }
  return pieces;
}

const norm = shapes => { const b = bbox(shapes); return mapShapes(shapes, ([x, y]) => [x - b.x0, y - b.y0]); };
const rot90 = shapes => norm(mapShapes(shapes, ([x, y]) => [-y, x]));

// ---------- Hybrid: Platten im Inneren der gedruckten Ecken ----------
function hybridSet(d) {
  const { L, D, H, t, s, lid } = d, sl = 0.5, ps = [];
  const Hw = lid === 'top' ? H - t : H - s - t;
  const add = o => ps.push({ joined: true, role: 'body', ...o });
  add({ id: 'boden', name: 'Boden', n: 'z', nb: B(s, L - s, s, D - s, s, s + t) });
  add({ id: 'front', name: 'Vorderwand', n: 'y', nb: B(s, L - s, s, s + t, s + t, Hw) });
  add({ id: 'rueck', name: 'Rückwand', n: 'y', nb: B(s, L - s, D - s - t, D - s, s + t, Hw) });
  add({ id: 'links', name: 'Seite links', n: 'x', nb: B(s, s + t, s + t, D - s - t, s + t, Hw) });
  add({ id: 'rechts', name: 'Seite rechts', n: 'x', nb: B(L - s - t, L - s, s + t, D - s - t, s + t, Hw) });
  if (lid === 'top') add({ id: 'deckel', name: 'Deckel', n: 'z', nb: B(0, L, 0, D, Hw, H), joined: false, role: 'lid', noShrink: true });
  else if (lid === 'slideF') add({ id: 'deckel', name: 'Schiebedeckel', n: 'z', nb: B(s, L - s, 0, D - s, Hw, Hw + t), joined: false, role: 'lid', openMinY: true });
  else add({ id: 'deckel', name: 'Schiebedeckel', n: 'z', nb: B(s, L, s, D - s, Hw, Hw + t), joined: false, role: 'lid', shrinkMaxX: false });
  for (const p of ps) {
    p.b = { x: [...p.nb.x], y: [...p.nb.y], z: [...p.nb.z] };
    if (p.noShrink) continue;
    for (const k of UV[p.n]) { p.b[k][0] += sl; p.b[k][1] -= sl; }
    if (p.shrinkMaxX === false) p.b.x[1] = L;
    if (p.openMinY) p.b.y[0] = 0;
  }
  return { ps, Hw };
}

function hybridConnectors(d, P, ps, Hw) {
  const { L, D, H, t, s, lid } = d, cl = P.hyb.cl, lip = 2.4, band = 6;
  const Sd = s + t + cl + lip;
  const a = Math.max(Sd + 8, Math.min(P.hyb.arm, L / 2 - 5, D / 2 - 5, Hw / 2 - 2));
  const slide = lid === 'slide' || lid === 'slideF';
  const dil = ps.filter(p => p.joined || slide).map(p => {
    const b = dilate(p.nb, cl);
    if (p.role === 'lid') { if (lid === 'slideF') b.y[0] = -50; else b.x[1] = L + 50; }
    return b;
  });
  const out = [];
  for (const level of ['unten', 'oben']) for (const sy of [0, 1]) for (const sx of [0, 1]) {
    const fz = level === 'unten' ? 'min' : (slide ? 'max' : null);
    const zr = level === 'unten' ? [0, a] : (slide ? [H - a, H] : [Hw - a, Hw]);
    const R = { x: sx ? [L - a, L] : [0, a], y: sy ? [D - a, D] : [0, a], z: zr };
    const dx = x => (sx ? L - x : x), dy = y => (sy ? D - y : y);
    const dz = z => (fz === 'min' ? z : fz === 'max' ? H - z : Infinity);
    const inside = (x, y, z) => {
      if (!inBox(R, x, y, z)) return false;
      const ex = dx(x), ey = dy(y), ez = dz(z);
      if (!(ex < Sd || ey < Sd || ez < Sd)) return false;
      if (dil.some(b => inBox(b, x, y, z))) return false;
      if (fz && ez > s + t + cl && ez < Sd && ex > Sd + band && ey > Sd + band) return false;
      return true;
    };
    const xs = [...R.x, sx ? L - Sd : Sd, sx ? L - Sd - band : Sd + band];
    const ys = [...R.y, sy ? D - Sd : Sd, sy ? D - Sd - band : Sd + band];
    const zs = [...R.z];
    if (fz === 'min') zs.push(Sd, s + t + cl); if (fz === 'max') zs.push(H - Sd, H - s - t - cl);
    for (const b of dil) { xs.push(...b.x); ys.push(...b.y); zs.push(...b.z); }
    const f = (arr, r) => arr.filter(v => v >= r[0] - 1e-9 && v <= r[1] + 1e-9);
    const mesh = orthoSolid(f(xs, R.x), f(ys, R.y), f(zs, R.z), inside);
    const name = `Ecke ${level} ${sy ? 'hinten' : 'vorne'} ${sx ? 'rechts' : 'links'}`;
    const printMesh = toOrigin(fz === 'max' ? transform(mesh, (x, y, z) => [x, -y, -z]) : mesh);
    out.push({ id: `ecke_${level}_${sy}${sx}`, name, mesh, printMesh, group: 'body' });
  }
  // Zentrierwinkel unter dem aufgelegten Deckel
  if (lid === 'top') {
    const x0 = s + t + cl + lip + 0.6, arm = 18, th = 3, hh = 6;
    for (const sy of [0, 1]) for (const sx of [0, 1]) {
      const X = (a0, a1) => (sx ? [L - a1, L - a0] : [a0, a1]);
      const Y = (a0, a1) => (sy ? [D - a1, D - a0] : [a0, a1]);
      const b1 = { x: X(x0, x0 + arm), y: Y(x0, x0 + th), z: [Hw - hh, Hw] };
      const b2 = { x: X(x0, x0 + th), y: Y(x0, x0 + arm), z: [Hw - hh, Hw] };
      const mesh = orthoSolid([...b1.x, ...b2.x], [...b1.y, ...b2.y], [...b1.z], (x, y, z) => inBox(b1, x, y, z) || inBox(b2, x, y, z));
      out.push({ id: `zentrier_${sy}${sx}`, name: 'Zentrierwinkel (unter den Deckel)', mesh, printMesh: toOrigin(mesh), group: 'lid' });
    }
  }
  return { parts: out, a, Sd };
}

// Gleiche Druckteile zusammenfassen
function dedupe(list, allowFlip) {
  const groups = [];
  for (const it of list) {
    const k = canonKey(it.printMesh, allowFlip);
    const g = groups.find(g => g.key === k);
    if (g) { g.qty++; g.names.push(it.name); } else groups.push({ key: k, qty: 1, names: [it.name], ...it });
  }
  return groups;
}

const slug = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// ---------- Hauptfunktion ----------
export function build(P) {
  const d = dims(P);
  const { L, D, H, t, lid } = d;
  const tier = P.tier;
  const warn = [...d.warn];
  const parts3d = [];
  const flat = []; // für Pläne/Zuschnitt: {id,name,shapes(normiert),t,marks,qty}
  let prints = []; // Druckteile: {name, printMesh, qty}
  const hw = []; // Kaufteile
  let connInfo = null;

  if (tier === 'hybrid') {
    const { ps, Hw } = hybridSet(d);
    const geo = {
      xL: ps.find(p => p.id === 'links').nb.x, xR: ps.find(p => p.id === 'rechts').nb.x, yB: ps.find(p => p.id === 'rueck').nb.y,
      ySide: [0, D], topL: Hw, topR: Hw, backTop: Hw, zIn: [d.s + t, Hw], xIn: [d.s + t, L - d.s - t], vent: 'hole', ventMargin: 0,
    };
    const conn = hybridConnectors(d, P, ps, Hw);
    connInfo = conn;
    geo.ventMargin = conn.a - geo.xIn[0] + 14;
    const cuts = makeCuts(P, d, geo);
    const sideCut = cuts.find(c => c.kind === 'cable' && c.axis === 'x');
    if (sideCut && (D / 2 - P.cableW / 2 < conn.a + 3)) warn.push('Die seitliche Kabelaussparung reicht bis in die Eckverbinder. Mach die Box tiefer oder die Aussparung schmaler.');
    for (const p of ps) {
      p.holes = P.grip ? gripHoles(p, d, softR(P)) : [];
      p.round = softCorners(p, d, softR(P));
      const shapes = panelShapes(p, cuts);
      parts3d.push({ id: p.id, name: p.name, mesh: panelMesh(p, shapes), color: d.mat.color, group: p.role === 'lid' ? 'lid' : 'body', kind: 'panel' });
      flat.push({ id: p.id, name: p.name, shapes: norm(shapes), t, marks: [], qty: 1 });
    }
    for (const c of conn.parts) parts3d.push({ id: c.id, name: c.name, mesh: c.mesh, color: P.color, group: c.group, kind: 'print' });
    prints = dedupe(conn.parts, false).map(g => ({ name: g.names[0], printMesh: g.printMesh, qty: g.qty }));
  } else {
    const mode = tier === 'wood' ? 'butt' : 'finger';
    const ps = panelSet(d, mode);
    const fw = tier === 'laser' ? (P.laser.finger > 0 ? P.laser.finger : clamp(3 * t, 10, 20)) : clamp(4 * t, 12, 20);
    resolve(ps, mode, fw, P.wood.join);
    const isSlide = lid === 'slide' || lid === 'slideF';
    const geo = {
      xL: [0, t], xR: [L - t, L], yB: [D - t, D], ySide: lid === 'flap' ? [d.flap.e + t, D - t] : [t, D - t],
      topL: lid === 'top' ? H - t : H, topR: lid === 'top' ? H - t : (lid === 'slide' ? H - t - (mode === 'butt' ? 1 : 0.6) : H),
      backTop: lid === 'top' ? H - t : H,
      zIn: [t, lid === 'top' ? H - t : (isSlide ? H - 2 * t : H - t)], xIn: [t, L - t],
      vent: tier === 'wood' ? 'hole' : 'slot', ventMargin: 16,
    };
    const cuts = makeCuts(P, d, geo);
    // Laufleisten an Kabelaussparungen unterbrechen, sonst versperren sie den Schlitz
    for (const rl of ps.filter(p => p.role === 'rail')) {
      const ax = rl.wall === 'l' || rl.wall === 'r' ? 'y' : 'x';
      const gaps = cuts.filter(c => c.kind === 'cable' && c.side === rl.wall).map(c => { const b = bbox([{ outer: c.base || c.poly, holes: [] }]); return [b.x0 - 3, b.x1 + 3]; });
      if (!gaps.length) continue;
      const segs = subtractIntervals(rl.b[ax], gaps).filter(([a, b]) => b - a > 15);
      ps.splice(ps.indexOf(rl), 1, ...segs.map(([a, b], i) => {
        const nb = { x: [...rl.b.x], y: [...rl.b.y], z: [...rl.b.z] }; nb[ax] = [a, b];
        return { ...rl, id: `${rl.id}_${i}`, b: nb, remove: [], marks: [], name: segs.length > 1 ? `${rl.name} (${i + 1}/${segs.length})` : rl.name };
      }));
    }
    // Klappe: Achszapfen und Lagerlöcher (Laser/Druck) oder Dübelachse (Holz)
    if (lid === 'flap') {
      const f = d.flap, fl = ps.find(p => p.id === 'klappe'), sides = ps.filter(p => p.id === 'links' || p.id === 'rechts');
      if (mode === 'finger') {
        const z0 = f.axisZ - t / 2, z1 = f.axisZ + t / 2;
        fl.add = [rect(0, z0, fl.b.x[0], z1), rect(fl.b.x[1], z0, L, z1)];
        for (const sp of sides) sp.extraHoles = [circle(f.axisY, f.axisZ, t * Math.SQRT1_2 + 0.35, 32)];
      } else {
        const dw = t >= 15 ? 8 : 6;
        for (const sp of sides) sp.marks.push({ kind: 'face', u: f.axisY, v: f.axisZ, d: dw, depth: 0 });
        fl.marks.push({ kind: 'edge', u: fl.b.x[0], v: f.axisZ, du: 1, dv: 0, d: dw + 0.5, depth: 20 }, { kind: 'edge', u: fl.b.x[1], v: f.axisZ, du: -1, dv: 0, d: dw + 0.5, depth: 20 });
      }
    }
    const color = tier === 'print' ? P.color : d.mat.color;
    for (const p of ps) {
      p.holes = [...(P.grip ? gripHoles(p, d, softR(P)) : []), ...(p.extraHoles || [])];
      p.round = softCorners(p, d, softR(P));
      const shapes = panelShapes(p, cuts);
      const tp = thick(p);
      parts3d.push({ id: p.id, name: p.name, mesh: panelMesh(p, shapes), color, group: p.role === 'lid' ? 'lid' : 'body', kind: tier === 'print' ? 'print' : 'panel' });
      const bb = bbox(shapes);
      const marks = p.marks.map(m => ({ ...m, u: m.u - bb.x0, v: m.v - bb.y0 }));
      flat.push({ id: p.id, name: p.name, shapes: norm(shapes), t: tp, marks, qty: 1, joined: p.joined });
    }
    if (tier === 'print') {
      const maxW = P.print.bed - 15;
      const list = [];
      for (const f of flat) {
        const sh = f.joined ? offset(f.shapes, -P.print.cl / 2) : f.shapes;
        const pieces = splitForBed(norm(sh), maxW, P.print.cl, f.t);
        pieces.forEach((pc, i) => {
          const name = pieces.length > 1 ? `${f.name} Teil ${i + 1}/${pieces.length}` : f.name;
          list.push({ name, shapes: norm(pc), t: f.t, printMesh: extrude(norm(pc), f.t) });
        });
        f.pieces = pieces.length;
      }
      prints = dedupe(list, true).map(g => ({ name: g.qty > 1 ? g.names.join(' / ') : g.names[0], printMesh: g.printMesh, shapes: g.shapes, t: g.t, qty: g.qty }));
      const over = prints.filter(p => { const b = mbbox(p.printMesh).size; return Math.max(b[0], b[1]) > P.print.bed - 4; });
      if (over.length) warn.push('Ein Teil ist größer als die Druckfläche. Wähle eine größere Druckfläche oder eine kleinere Box.');
    }
  }

  // Füße als Vorschau
  if (d.feetH > 0) {
    const fs = 18, fh = d.feetH, ins = 12;
    for (const [fx, fy] of [[ins, ins], [L - ins - fs, ins], [ins, D - ins - fs], [L - ins - fs, D - ins - fs]]) {
      const b = { x: [fx, fx + fs], y: [fy, fy + fs], z: [-fh, 0] };
      parts3d.push({ id: 'fuss', name: 'Fuß', mesh: orthoSolid([...b.x], [...b.y], [...b.z], () => true), color: '#2a2a2a', group: 'body', kind: 'hw' });
    }
  }

  // Kaufteile
  if (tier === 'hybrid') hw.push({ item: 'Montagekleber oder Sekundenkleber-Gel', qty: '1', note: 'optional, für eine dauerhafte Verbindung' });
  if (tier === 'print') hw.push({ item: 'Sekundenkleber mit Aktivator oder 2K-Epoxid', qty: '1', note: 'für Puzzle-Stöße und Zinken' });
  if (tier === 'laser') hw.push({ item: 'Holzleim (wasserfest D3)', qty: '1', note: 'dazu Malerkrepp zum Fixieren' });
  if (tier === 'wood') {
    hw.push(P.wood.join === 'screw'
      ? { item: 'Spanplattenschrauben 4 × 40 mm, Senkkopf', qty: String(countMarks(flat) || 16), note: 'plus Holzleim' }
      : { item: `Holzdübel ${t >= 15 ? '8 × 35' : '6 × 30'} mm`, qty: String(countMarks(flat) || 16), note: 'plus Holzleim D3' });
    hw.push({ item: 'Hartwachsöl', qty: '1', note: 'zum Schutz der Oberfläche' });
  }
  if (lid === 'flap') {
    if (tier === 'wood') hw.push({ item: `Messingstab oder Holzdübel Ø ${t >= 15 ? 8 : 6} mm, 2 Stück à ${Math.round(t + 15)} mm`, qty: '2', note: 'Drehachse der Klappe, nur in die Seite kleben' });
    hw.push({ item: 'Neodym-Scheibenmagnet Ø 10 × 3 mm', qty: '4', note: tier === 'wood' ? 'je zwei in Klappe und Anschlagklotz einlassen' : 'je einer auf Klappe und Anschlagklotz kleben (Polung beachten)' });
  }
  if (P.feet) hw.push({ item: 'Filzgleiter oder Gummifüße', qty: '4', note: 'schont den Boden und lässt Luft unten durch' });
  if (P.cable !== 'none') hw.push({ item: 'Bürstenleiste oder Kantenschutzprofil', qty: '', note: 'optional, für saubere Kabeldurchlässe' });

  const stats = {};
  for (const p of prints) p.grams = (Math.abs(volume(p.printMesh)) / 1000) * 1.27 * (tier === 'hybrid' ? 0.6 : 1.0);
  stats.grams = prints.reduce((a, p) => a + p.grams * p.qty, 0);
  stats.printHours = stats.grams / 22;
  stats.printCount = prints.reduce((a, p) => a + p.qty, 0);

  // Platten/Druckbetten belegen
  let sheets = null, plates = null, oneFile = null;
  if (tier === 'laser') {
    const items = flat.map(f => {
      const sh = offset(f.shapes, P.laser.kerf / 2);
      const b = bbox(sh);
      return { label: f.name, shapes: norm(sh), w: b.w, h: b.h };
    });
    const r = nest(items, P.laser.sheetW, P.laser.sheetH, 4, 5);
    sheets = r.sheets.map(sheet => sheet.map(p => ({ label: p.it.label, shapes: mapShapes(p.rot ? rot90(p.it.shapes) : p.it.shapes, ([x, y]) => [x + p.x, y + p.y]) })));
    if (r.tooBig.length) warn.push(`Mindestens ein Teil passt nicht auf eine Platte von ${P.laser.sheetW} × ${P.laser.sheetH} mm. Vergrößere das Plattenformat.`);
    stats.cutLen = items.reduce((a, it) => a + perimeter(it.shapes), 0) / 1000;
    // Alles in einer Datei: Online-Dienste rechnen pro Datei eine Grundgebühr
    const one = nest(items, 1000, 4000, 4, 5).sheets[0] || [];
    const oh = Math.ceil(Math.max(10, ...one.map(p => p.y + p.h)) + 5), ow = Math.ceil(Math.max(10, ...one.map(p => p.x + p.w)) + 5);
    oneFile = { W: ow, H: oh, placed: one.map(p => ({ label: p.it.label, shapes: mapShapes(p.rot ? rot90(p.it.shapes) : p.it.shapes, ([x, y]) => [x + p.x, y + p.y]) })) };
    stats.usedArea = (ow * oh) / 1e6;
  }
  if (tier === 'print' || tier === 'hybrid') {
    const bed = P.print.bed;
    const items = [];
    for (const p of prints) {
      const bx = mbbox(p.printMesh).size;
      for (let q = 0; q < p.qty; q++) items.push({ p, w: bx[0], h: bx[1], label: p.name });
    }
    const r = nest(items, bed, bed, 5, 6);
    plates = r.sheets.map(sheet => sheet.map(it => ({ p: it.it.p, x: it.x, y: it.y, rot: it.rot, w: it.w, h: it.h, label: it.it.label })));
  }

  const cost = costing(P, d, flat, prints, stats, sheets);
  const steps = buildSteps(P, d, flat, prints, connInfo, sheets, plates);

  // Kühlhinweis
  if (!P.vents) warn.push('Ohne Lüftung kann sich Wärme stauen, besonders mit Netzteilen. Lass die Lüftung an, wenn Netzteile in die Box kommen.');
  if (tier === 'print' && P.mat.print === 'petg3' && L > 450) warn.push('Bei langen Boxen aus 3 mm PETG biegt sich der Deckel leicht. 4 mm ist steifer.');

  return { P, d, tier, lid, parts3d, flat, prints, hw, stats, sheets, plates, oneFile, cost, steps, warn, slug };
}

function countMarks(flat) { return flat.reduce((a, f) => a + (f.marks || []).filter(m => m.kind === 'edge').length, 0); }

// ---------- Kosten (Richtwerte) ----------
function costing(P, d, flat, prints, stats, sheets) {
  const lines = [];
  const m = d.mat;
  const area = flat.filter(f => f.shapes.length).reduce((a, f) => { const b = bbox(f.shapes); return a + (b.w * b.h) / 1e6; }, 0);
  const petg = (P.price.m2[P.mat.print] > 0 ? P.price.m2[P.mat.print] : 22);
  if (P.tier === 'hybrid') {
    lines.push({ label: `${m.name}, ${area.toFixed(2)} m² plus 25 % Verschnitt`, eur: area * 1.25 * m.eur });
    lines.push({ label: `Zuschnitt im Baumarkt, ${flat.length * 2} Schnitte`, eur: flat.length * 2 * P.price.cut });
    lines.push({ label: `Druck PETG, ca. ${Math.round(stats.grams)} g`, eur: (stats.grams / 1000) * petg });
    lines.push({ label: 'Kleber', eur: 5 });
  } else if (P.tier === 'print') {
    lines.push({ label: `${m.name}, ca. ${Math.round(stats.grams)} g Filament`, eur: (stats.grams / 1000) * m.eur });
    lines.push({ label: 'Kleber', eur: 6 });
  } else if (P.tier === 'laser') {
    const cut = stats.cutLen.toFixed(1).replace('.', ',');
    if (P.price.laserMode === 'own') {
      const sa = (P.laser.sheetW * P.laser.sheetH) / 1e6, n = sheets ? sheets.length : 1;
      lines.push({ label: `${m.name}, ${n} Platte${n > 1 ? 'n' : ''} ${P.laser.sheetW} × ${P.laser.sheetH} mm`, eur: n * sa * m.eur });
      lines.push({ label: `Laserzeit im Makerspace, ca. ${cut} m Schnitt`, eur: stats.cutLen * P.price.own.m });
    } else {
      const o = P.price.online;
      lines.push({ label: `${m.name}, belegte Fläche ${stats.usedArea.toFixed(2).replace('.', ',')} m²`, eur: stats.usedArea * m.eur * 1.2 });
      lines.push({ label: `Laserschnitt, ca. ${cut} m`, eur: stats.cutLen * o.m });
      lines.push({ label: 'Grundgebühr für eine Datei', eur: o.base });
      lines.push({ label: 'Versand', eur: o.ship });
    }
    lines.push({ label: 'Holzleim', eur: 4 });
  } else {
    lines.push({ label: `${m.name}, ${area.toFixed(2)} m² plus 25 % Verschnitt`, eur: area * 1.25 * m.eur });
    lines.push({ label: `Zuschnitt, ${flat.length * 2} Schnitte`, eur: flat.length * 2 * P.price.cut * 1.5 });
    lines.push({ label: P.wood.join === 'screw' ? 'Schrauben und Leim' : 'Dübel und Leim', eur: 8 });
    lines.push({ label: 'Hartwachsöl (Anteil)', eur: 6 });
  }
  if (d.lid === 'flap') lines.push({ label: P.tier === 'wood' ? 'Magnete und Messingstab für die Klappe' : 'Magnete für die Klappe', eur: P.tier === 'wood' ? 7 : 4 });
  if (P.feet) lines.push({ label: 'Filzgleiter', eur: 3 });
  const total = lines.reduce((a, l) => a + l.eur, 0);
  return { lines, total };
}

// ---------- Bauanleitung ----------
function buildSteps(P, d, flat, prints, conn, sheets, plates) {
  const s = [];
  const { L, D, H, t, lid } = d;
  const cableTxt = { both: 'an beiden Stirnseiten', left: 'links', right: 'rechts', back: 'hinten', none: '' }[P.cable];
  const notchTxt = P.cable !== 'none' ? `Kabelaussparung ${cableTxt}: ${P.cableW} mm breit, ${P.cableH} mm tief, ${lid === 'flap' ? 'von unten' : 'von oben'} offen, mittig.` : '';
  const fr = softR(P);
  const softTxt = fr ? `Ecken abrunden: die freien Ecken ${lid === 'flap' ? 'der Klappe' : 'des Deckels'}${P.cable !== 'none' ? ' und die Kanten am Kabeldurchlass' : ''} mit Radius ${fr.toString().replace('.', ',')} mm anzeichnen (eine Münze hilft) und mit Feile oder Schleifklotz rund schleifen.` : '';
  if (P.tier === 'hybrid') {
    s.push(`Platten nach der Zuschnittliste im Baumarkt schneiden lassen (${d.mat.name}). Die Maße sind pro Seite schon 0,5 mm kürzer, damit Toleranzen im Zuschnitt nicht stören.`);
    if (notchTxt) s.push(`${notchTxt} Anzeichnen nach Bauplan, zwei Löcher mit dem Forstnerbohrer (Ø ${P.cableW} mm) oder Lochsäge bohren und den Rest mit der Stichsäge ausschneiden. Kanten schleifen.`);
    if (softTxt) s.push(softTxt);
    if (P.vents) s.push('Lüftungslöcher Ø 10 mm in die Rückwand bohren (Positionen im Bauplan). Eine Lage Malerkrepp auf der Rückseite verhindert Ausrisse.');
    if (P.grip) s.push(`Griffloch in den Deckel: zwei Bohrungen Ø 20 mm im Abstand von 30 mm, Steg mit der Stichsäge entfernen.`);
    s.push(`Eckverbinder drucken: ${prints.reduce((a, p) => a + p.qty, 0)} Teile, PETG, 0,2 mm Schicht, 3 Wände, 25 % Infill, keine Stützen. Die Teile liegen in der Datei schon richtig herum. Erst eine Ecke drucken und mit einem Plattenrest testen: Die Platte soll stramm, aber ohne Hammer sitzen. Ist es zu stramm, im Tool das Spiel um 0,05 mm erhöhen.`);
    s.push('Den Boden in die vier unteren Ecken stecken. Dann Vorder- und Rückwand von oben einschieben, danach die beiden Seiten.');
    if (lid === 'top') {
      s.push('Die vier oberen Ecken auf die Wandkanten setzen und bis zum Anschlag herunterdrücken.');
      s.push(`Den Deckel auf die Box legen. Die vier Zentrierwinkel innen in die Ecken stellen (sie liegen an den Ecken an), Kleber oben drauf, Deckel auflegen und beschweren. So sitzen sie später genau.`);
    } else {
      s.push(lid === 'slideF' ? 'Die vier oberen Ecken aufsetzen. Den Schiebedeckel von vorne durch die offenen Schlitze der vorderen Ecken einschieben.' : 'Die vier oberen Ecken aufsetzen. Den Schiebedeckel von rechts durch die offenen Schlitze der rechten Ecken einschieben.');
    }
    s.push('Für eine dauerhafte Box die Platten mit wenig Montagekleber in den Schlitzen sichern. Ohne Kleber bleibt die Box zerlegbar.');
  } else if (P.tier === 'print') {
    s.push(`${prints.reduce((a, p) => a + p.qty, 0)} Teile auf ${plates ? plates.length : 1} Druckplatte${plates && plates.length > 1 ? 'n' : ''} drucken: ${d.mat.name.split(',')[0]}, 0,2 mm Schicht, 4 Wände, 15 % Infill. Alle Teile liegen flach, Stützen sind nicht nötig. Ungefähre Druckzeit ${Math.max(1, Math.round(prints.reduce((a, p) => a + p.grams * p.qty, 0) / 22))} h.`);
    if (flat.some(f => f.pieces > 1)) s.push('Geteilte Wände zuerst zusammensetzen: Schwalbenschwänze trocken einstecken, auf einer ebenen Fläche ausrichten, dann mit dünnflüssigem Sekundenkleber von hinten verkleben und Aktivator aufsprühen.');
    s.push('Zinken trocken zusammenstecken und prüfen. Klemmt es, im Tool das Spiel um 0,05 mm erhöhen. Dann Boden, Rückwand, Seiten und Vorderwand nacheinander verkleben.');
  } else if (P.tier === 'laser') {
    s.push(P.price.laserMode === 'own'
      ? `Die Plattendateien (SVG oder DXF) im Makerspace laden: ${d.mat.name}, ${sheets ? sheets.length : 1} Platte${sheets && sheets.length > 1 ? 'n' : ''} ${P.laser.sheetW} × ${P.laser.sheetH} mm. Die Schnittbreite (${P.laser.kerf} mm) ist schon eingerechnet.`
      : `Die Datei „alle Teile“ beim Online-Laserdienst hochladen und ${d.mat.name} wählen. Eine Datei statt mehrerer spart die Grundgebühr pro Datei. Vorher prüfen, welche Linienfarbe der Dienst als Schnitt erwartet (eingestellt: ${P.laser.cutColor === '#0000ff' ? 'Blau' : 'Rot'}). Die Schnittbreite (${P.laser.kerf} mm) ist schon eingerechnet.`);
    s.push('Teile vorsichtig aus der Platte lösen, Brandkanten bei Bedarf mit 180er Papier anschleifen.');
    s.push('Zinken trocken zusammenstecken. Sitzt es zu locker, im Tool die Schnittbreite um 0,02 mm erhöhen. Ist es zu stramm, verringern.');
    s.push('Holzleim dünn in die Zinken streichen. Boden, Rückwand und Seiten zusammenstecken, Vorderwand zuletzt. Mit Malerkrepp fixieren und eine Stunde trocknen lassen.');
  } else {
    s.push(`Platten nach der Zuschnittliste schneiden lassen (${d.mat.name}). Beim Schreiner oder Baumarkt die Kanten gleich mit schneiden lassen, damit alles rechtwinklig ist.`);
    s.push(P.wood.join === 'screw'
      ? 'Schraublöcher nach Bauplan anzeichnen. Löcher in den überdeckenden Platten mit 4,5 mm durchbohren und ansenken, in die Stirnkanten mit 2,5 mm vorbohren.'
      : `Dübellöcher nach Bauplan anzeichnen (rote Kreise). Mit Dübelhilfe oder Bohrschablone ${t >= 15 ? '8' : '6'} mm bohren: in den Flächen ${t - 6} mm tief, in den Stirnkanten 20 mm tief.`);
    if (notchTxt) s.push(`${notchTxt} Zwei Bohrungen mit dem Forstnerbohrer, den Rest mit der Stichsäge. Kanten mit einer Feile runden.`);
    if (softTxt) s.push(softTxt);
    if (P.vents) s.push('Lüftungslöcher Ø 10 mm in die Rückwand bohren.');
    s.push('Alle Kanten mit 120er und 180er Papier leicht brechen. Dann trocken zusammenstecken, Leim angeben und mit Zwingen pressen. Diagonalen messen, beide sollen gleich lang sein.');
    s.push('Nach dem Trocknen fein schleifen (240er) und zweimal Hartwachsöl auftragen.');
  }
  if (P.tier !== 'hybrid') {
    if (lid === 'top') s.push('Die vier Deckelränder mit 1 mm Abstand zur Wand unter den Deckel kleben. Sie halten den Deckel auf der Box.');
    if (lid === 'slide') s.push('Die Laufleisten innen an Vorder- und Rückwand kleben, oben bündig mit der rechten Seitenwand. Den Deckel von rechts auf die Leisten schieben.');
    if (lid === 'slideF') s.push('Die Laufleisten innen an die beiden Seiten kleben, oben bündig mit der Vorderwand. Den Deckel von vorne auf die Leisten schieben.');
  }
  if (lid === 'flap') {
    const f = d.flap;
    if (P.tier === 'wood') {
      s.push(`Klappe einbauen: Sie sitzt zwischen den Seiten und dreht um zwei Achsen an der Unterkante. In beide Seiten an der Markierung ein Loch Ø ${t >= 15 ? 8 : 6} mm durchbohren (Mitte ${r1(f.axisY)} mm hinter der Vorderkante, ${r1(f.axisZ)} mm über der Unterkante). In die Stirnseiten der Klappe ${t >= 15 ? 8.5 : 6.5} mm, 20 mm tief bohren. Klappe zwischen die Seiten halten und die Stäbe von außen durchschieben. Leim nur ins Seitenloch, die Klappe muss sich frei drehen.`);
      s.push('Die beiden Anschlagklötze innen oben in die Ecken leimen, sodass die geschlossene Klappe bündig mit der Vorderkante steht. In Klappe und Klötze je zwei Magnete mit dem Forstnerbohrer (Ø 10 mm, 3 mm tief) einlassen und mit 2K-Kleber sichern. Vorher die Polung prüfen.');
    } else {
      s.push(`Klappe einbauen: An der Unterkante hat sie zwei Zapfen, die in den runden Löchern der Seiten drehen. Beim Verleimen zuerst eine Seite ansetzen, die Klappe mit dem Zapfen ins Loch stecken, dann die zweite Seite aufsetzen. Kein Leim an Zapfen und Löcher. Die Klappe steht ${r1(f.e)} mm hinter der Vorderkante.`);
      s.push('Die beiden Anschlagklötze innen oben in die Ecken kleben (an Seite und Oberseite). Je einen Magnet auf Klotz und Klappe kleben, vorher die Polung prüfen. Geöffnet liegt die Klappe vorne flach auf.');
    }
  }
  if (P.feet) s.push('Filzgleiter unter die Ecken kleben, damit unten Luft nachströmen kann.');
  s.push('Steckdosenleiste einlegen, Netzkabel durch die Aussparung führen. Netzteile so stecken, dass Luft um sie herum bleibt.');
  return s;
}

export { slug, UV };
