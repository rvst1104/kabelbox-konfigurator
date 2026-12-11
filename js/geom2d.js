// 2D-Geometrie: Polygone als [[x,y],...], Formen als {outer, holes}.
// Boolesche Operationen und Versatz über Clipper (Ganzzahl, 1 µm Auflösung).
const C = window.ClipperLib;
const S = 1000;

const toP = poly => poly.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const fromP = path => path.map(p => [p.X / S, p.Y / S]);

export function area(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}
const ccw = p => (area(p) < 0 ? p.slice().reverse() : p);

function shapesToPaths(shapes) {
  const out = [];
  for (const s of shapes) {
    out.push(toP(ccw(s.outer)));
    for (const h of s.holes) out.push(toP(ccw(h).slice().reverse()));
  }
  return out;
}

function treeToShapes(tree) {
  const res = [];
  const walk = node => {
    for (const ch of node.Childs()) {
      const sh = { outer: fromP(ch.Contour()), holes: [] };
      for (const h of ch.Childs()) { sh.holes.push(fromP(h.Contour())); walk(h); }
      if (Math.abs(area(sh.outer)) > 0.05) res.push(sh);
    }
  };
  walk(tree);
  return res;
}

// op: 'diff' | 'inter' | 'union'; shapes: Formen; clips: Polygone
export function boolOp(op, shapes, clips) {
  const c = new C.Clipper();
  c.AddPaths(shapesToPaths(shapes), C.PolyType.ptSubject, true);
  if (clips.length) c.AddPaths(clips.map(p => toP(ccw(p))), C.PolyType.ptClip, true);
  const t = new C.PolyTree();
  const ct = { diff: C.ClipType.ctDifference, inter: C.ClipType.ctIntersection, union: C.ClipType.ctUnion }[op];
  c.Execute(ct, t, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return treeToShapes(t);
}

export function offset(shapes, d) {
  if (Math.abs(d) < 1e-4) return shapes;
  const co = new C.ClipperOffset(2, 0.02 * S);
  co.AddPaths(shapesToPaths(shapes), C.JoinType.jtMiter, C.EndType.etClosedPolygon);
  const t = new C.PolyTree();
  co.Execute(t, d * S);
  return treeToShapes(t);
}

export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function circle(cx, cy, r, n = 24) {
  const p = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return p;
}

// Langloch (Stadion) mit Mittelpunkt, Länge entlang x oder y
export function stadium(cx, cy, len, wid, alongX = true, n = 10) {
  const r = wid / 2, h = Math.max(0, len / 2 - r), p = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    p.push([h + r * Math.cos(a), r * Math.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI;
    p.push([-h + r * Math.cos(a), r * Math.sin(a)]);
  }
  return p.map(([x, y]) => (alongX ? [cx + x, cy + y] : [cx + y, cy + x]));
}

// U-förmige Aussparung, offen zur Kante edgeV. dir = -1: Aussparung geht von oben nach unten.
export function uNotch(uc, edgeV, w, h, dir = -1, n = 12) {
  const r = w / 2, depth = Math.max(h, r + 0.5);
  const cv = edgeV + dir * (depth - r);
  const out = edgeV - dir * 5;
  const p = [[uc - r, out], [uc - r, cv]];
  for (let i = 1; i < n; i++) {
    const a = Math.PI - (i / n) * Math.PI;
    p.push([uc + r * Math.cos(a), cv + dir * r * Math.sin(a)]);
  }
  p.push([uc + r, cv], [uc + r, out]);
  return p;
}

export function bbox(shapes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const [x, y] of s.outer) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

export const mapShapes = (shapes, f) => shapes.map(s => ({ outer: s.outer.map(f), holes: s.holes.map(h => h.map(f)) }));

export function perimeter(shapes) {
  let l = 0;
  const ring = r => { for (let i = 0; i < r.length; i++) { const [a, b] = r[i], [c, d] = r[(i + 1) % r.length]; l += Math.hypot(c - a, d - b); } };
  for (const s of shapes) { ring(s.outer); s.holes.forEach(ring); }
  return l;
}

export const shapesArea = shapes => shapes.reduce((a, s) => a + Math.abs(area(s.outer)) - s.holes.reduce((b, h) => b + Math.abs(area(h)), 0), 0);

export function pointInPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
