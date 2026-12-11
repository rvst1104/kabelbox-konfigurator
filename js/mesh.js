// Dreiecksnetze {pos:number[], idx:number[]} – immer geschlossen (wasserdicht).
import * as THREE from 'three';
import { area } from './geom2d.js';

function clean(ring) {
  const out = [];
  for (const p of ring) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-6 || Math.abs(q[1] - p[1]) > 1e-6) out.push(p);
  }
  while (out.length > 2) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) out.pop(); else break;
  }
  return out;
}

// Flache Teile: Form in XY, Dicke in Z (0..t)
export function extrude(shapes, t) {
  const pos = [], idx = [];
  for (const s of shapes) {
    let outer = clean(s.outer);
    if (outer.length < 3) continue;
    if (area(outer) < 0) outer = outer.slice().reverse();
    const holes = s.holes.map(clean).filter(h => h.length > 2).map(h => (area(h) > 0 ? h.slice().reverse() : h));
    const rings = [outer, ...holes];
    const all = rings.flat();
    const N = all.length, base = pos.length / 3;
    for (const [x, y] of all) pos.push(x, y, 0);
    for (const [x, y] of all) pos.push(x, y, t);
    const V = r => r.map(p => new THREE.Vector2(p[0], p[1]));
    const faces = THREE.ShapeUtils.triangulateShape(V(outer), holes.map(V));
    for (const [a, b, c] of faces) {
      idx.push(base + N + a, base + N + b, base + N + c);
      idx.push(base + c, base + b, base + a);
    }
    let off = 0;
    for (const r of rings) {
      const n = r.length;
      for (let i = 0; i < n; i++) {
        const a = base + off + i, b = base + off + ((i + 1) % n);
        idx.push(a, b, b + N, a, b + N, a + N);
      }
      off += n;
    }
  }
  return { pos, idx };
}

// Rechtwinkliger Volumenkörper: Gitter aus allen Koordinaten, inside(x,y,z) entscheidet je Zelle.
export function orthoSolid(xs, ys, zs, inside) {
  const U = a => [...new Set(a.map(v => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
  const X = U(xs), Y = U(ys), Z = U(zs);
  const nx = X.length - 1, ny = Y.length - 1, nz = Z.length - 1;
  const fill = new Uint8Array(Math.max(0, nx * ny * nz));
  const id = (i, j, k) => (i * ny + j) * nz + k;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++)
    fill[id(i, j, k)] = inside((X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2, (Z[k] + Z[k + 1]) / 2) ? 1 : 0;
  const f = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && fill[id(i, j, k)] === 1;
  const pos = [], idx = [], vmap = new Map();
  const v = (i, j, k) => {
    const key = (i * 4096 + j) * 4096 + k;
    let n = vmap.get(key);
    if (n === undefined) { n = pos.length / 3; pos.push(X[i], Y[j], Z[k]); vmap.set(key, n); }
    return n;
  };
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
    if (!fill[id(i, j, k)]) continue;
    if (!f(i + 1, j, k)) quad(v(i + 1, j, k), v(i + 1, j + 1, k), v(i + 1, j + 1, k + 1), v(i + 1, j, k + 1));
    if (!f(i - 1, j, k)) quad(v(i, j, k), v(i, j, k + 1), v(i, j + 1, k + 1), v(i, j + 1, k));
    if (!f(i, j + 1, k)) quad(v(i, j + 1, k), v(i, j + 1, k + 1), v(i + 1, j + 1, k + 1), v(i + 1, j + 1, k));
    if (!f(i, j - 1, k)) quad(v(i, j, k), v(i + 1, j, k), v(i + 1, j, k + 1), v(i, j, k + 1));
    if (!f(i, j, k + 1)) quad(v(i, j, k + 1), v(i + 1, j, k + 1), v(i + 1, j + 1, k + 1), v(i, j + 1, k + 1));
    if (!f(i, j, k - 1)) quad(v(i, j, k), v(i, j + 1, k), v(i + 1, j + 1, k), v(i + 1, j, k));
  }
  return { pos, idx };
}

// Punktabbildung; flip = Spiegelung (dann Dreiecke umdrehen)
export function transform(m, fn, flip = false) {
  const pos = [];
  for (let i = 0; i < m.pos.length; i += 3) pos.push(...fn(m.pos[i], m.pos[i + 1], m.pos[i + 2]));
  const idx = flip ? m.idx.slice() : m.idx;
  if (flip) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  return { pos, idx };
}

export function mbbox(m) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = m.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v;
  }
  return { lo, hi, size: hi.map((h, k) => h - lo[k]) };
}

export const toOrigin = m => { const { lo } = mbbox(m); return transform(m, (x, y, z) => [x - lo[0], y - lo[1], z - lo[2]]); };

export function merge(list) {
  const pos = [], idx = [];
  for (const m of list) { const b = pos.length / 3; pos.push(...m.pos); for (const i of m.idx) idx.push(i + b); }
  return { pos, idx };
}

export function volume(m) {
  let v = 0; const p = m.pos;
  for (let i = 0; i < m.idx.length; i += 3) {
    const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

// Prüft: jede Kante genau zweimal, in entgegengesetzter Richtung (geschlossen + konsistent)
export function checkClosed(m) {
  const key = (a, b) => a + ',' + b;
  const rnd = i => m.pos.slice(i * 3, i * 3 + 3).map(v => v.toFixed(4)).join(':');
  const ids = new Map(), canon = [];
  for (let i = 0; i < m.pos.length / 3; i++) { const k = rnd(i); if (!ids.has(k)) ids.set(k, ids.size); canon.push(ids.get(k)); }
  const e = new Map();
  for (let i = 0; i < m.idx.length; i += 3) for (let s = 0; s < 3; s++) {
    const a = canon[m.idx[i + s]], b = canon[m.idx[i + (s + 1) % 3]];
    const k = key(a, b); e.set(k, (e.get(k) || 0) + 1);
  }
  let bad = 0;
  for (const [k, n] of e) { const [a, b] = k.split(','); if (n !== 1 || e.get(key(b, a)) !== 1) bad++; }
  return { badEdges: bad, tris: m.idx.length / 3, volume: volume(m) };
}

// Kanonischer Schlüssel zum Zusammenfassen gleicher Teile (Drehung um Z, optional Umdrehen)
export function canonKey(m, allowFlip) {
  const vars = [];
  const rots = [(x, y, z) => [x, y, z], (x, y, z) => [-y, x, z], (x, y, z) => [-x, -y, z], (x, y, z) => [y, -x, z]];
  const flips = allowFlip ? [(x, y, z) => [x, y, z], (x, y, z) => [x, -y, -z]] : [(x, y, z) => [x, y, z]];
  for (const f of flips) for (const r of rots) {
    const t = toOrigin(transform(m, (x, y, z) => r(...f(x, y, z))));
    const pts = [];
    for (let i = 0; i < t.pos.length; i += 3) pts.push(t.pos.slice(i, i + 3).map(v => v.toFixed(2)).join(','));
    vars.push([...new Set(pts)].sort().join(';'));
  }
  vars.sort();
  return vars[0];
}

export function stl(m, name = 'teil') {
  const n = m.idx.length / 3;
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  const head = new TextEncoder().encode(('Kabelbox ' + name).slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head);
  dv.setUint32(80, n, true);
  const p = m.pos;
  for (let t = 0; t < n; t++) {
    const a = m.idx[t * 3] * 3, b = m.idx[t * 3 + 1] * 3, c = m.idx[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const o = 84 + t * 50;
    [nx, ny, nz, p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]].forEach((v, k) => dv.setFloat32(o + k * 4, v, true));
    dv.setUint16(o + 48, 0, true);
  }
  return new Uint8Array(buf);
}
