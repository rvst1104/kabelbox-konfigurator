// Dateiformate: ZIP (ohne Kompression), DXF R12, SVG, CSV
import { bbox } from './geom2d.js';

const enc = new TextEncoder();
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

// files: [{name, data: string|Uint8Array}]
export function zip(files) {
  const parts = [], central = [];
  let off = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

const f3 = v => (Math.round(v * 1000) / 1000).toString();

// rings: Liste geschlossener Polygone in mm (y nach oben)
export function dxf(rings, layer = 'SCHNITT') {
  const L = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'];
  for (const r of rings) {
    L.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '1', '10', '0', '20', '0', '30', '0');
    for (const [x, y] of r) L.push('0', 'VERTEX', '8', layer, '10', f3(x), '20', f3(y), '30', '0');
    L.push('0', 'SEQEND', '8', layer);
  }
  L.push('0', 'ENDSEC', '0', 'EOF');
  return L.join('\r\n') + '\r\n';
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

const ringPath = (r, H) => 'M' + r.map(([x, y]) => `${f3(x)} ${f3(H - y)}`).join('L') + 'Z';

// Schneideplatte (Laser): placed = [{shapes (in Plattenkoordinaten), label}]
export function sheetSVG(W, H, placed, withLabels = false) {
  const paths = placed.map(p => p.shapes.map(s => [s.outer, ...s.holes].map(r => ringPath(r, H)).join('')).join('')).join('');
  const labels = withLabels ? placed.map(p => {
    const b = bbox(p.shapes);
    return `<text x="${f3(b.x0 + b.w / 2)}" y="${f3(H - (b.y0 + b.h / 2))}" font-size="${Math.min(10, b.h / 3, b.w / 8).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="#2b6cb0" font-family="sans-serif">${esc(p.label)}</text>`;
  }).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">` +
    (withLabels ? `<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#999" stroke-width="0.5" stroke-dasharray="4 3"/>` : '') +
    (withLabels ? `<path d="${paths}" fill="#efe2c4" stroke="#c0392b" stroke-width="${Math.max(0.6, W / 700).toFixed(2)}" fill-rule="evenodd"/>` : `<path d="${paths}" fill="none" stroke="#ff0000" stroke-width="0.1" fill-rule="evenodd"/>`) + `${labels}</svg>`;
}

// Bauplan: items = [{name, sub, shapes (normiert, ab 0), marks, w, h}]
export function planSVG(items, title, maxW = 1100) {
  const gap = 70, pad = 30;
  let x = pad, y = pad + 50, rowH = 0, W = 0;
  const pos = [];
  for (const it of items) {
    if (x + it.w + 60 > maxW && x > pad) { x = pad; y += rowH + gap + 40; rowH = 0; }
    pos.push({ it, x: x + 40, y });
    x += it.w + 40 + gap; rowH = Math.max(rowH, it.h); W = Math.max(W, x);
  }
  const H = y + rowH + gap + 30;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(W, 400)} ${H}" width="${Math.max(W, 400)}mm" height="${H}mm" font-family="Barlow, Arial, sans-serif">`);
  out.push(`<rect width="100%" height="100%" fill="#fff"/>`);
  out.push(`<text x="${pad}" y="${pad + 14}" font-size="18" font-weight="700" fill="#111">${esc(title)}</text>`);
  out.push(`<text x="${pad}" y="${pad + 34}" font-size="11" fill="#555">Alle Maße in mm. Rote Kreise: Dübel- oder Schraublöcher, gestrichelt in die Stirnkante. Maßstab 1:1 bei Druck in Originalgröße.</text>`);
  for (const { it, x: ox, y: oy } of pos) {
    const T = ([px, py]) => `${f3(ox + px)} ${f3(oy + it.h - py)}`;
    const d = it.shapes.map(s => [s.outer, ...s.holes].map(r => 'M' + r.map(T).join('L') + 'Z').join('')).join('');
    out.push(`<path d="${d}" fill="#f3ead8" stroke="#222" stroke-width="0.8" fill-rule="evenodd"/>`);
    for (const m of it.marks || []) {
      const [cx, cy] = [ox + m.u, oy + it.h - m.v];
      out.push(`<circle cx="${f3(cx)}" cy="${f3(cy)}" r="${m.d / 2}" fill="none" stroke="#c0392b" stroke-width="0.6"/>`);
      if (m.kind === 'edge') out.push(`<line x1="${f3(cx)}" y1="${f3(cy)}" x2="${f3(cx + m.du * m.depth)}" y2="${f3(cy - m.dv * m.depth)}" stroke="#c0392b" stroke-width="0.6" stroke-dasharray="2 1.5"/>`);
    }
    // Bemaßung unten und links
    const by = oy + it.h + 16, lx = ox - 16;
    out.push(`<g stroke="#555" stroke-width="0.5"><line x1="${ox}" y1="${by}" x2="${ox + it.w}" y2="${by}"/><line x1="${ox}" y1="${by - 5}" x2="${ox}" y2="${by + 5}"/><line x1="${ox + it.w}" y1="${by - 5}" x2="${ox + it.w}" y2="${by + 5}"/>` +
      `<line x1="${lx}" y1="${oy}" x2="${lx}" y2="${oy + it.h}"/><line x1="${lx - 5}" y1="${oy}" x2="${lx + 5}" y2="${oy}"/><line x1="${lx - 5}" y1="${oy + it.h}" x2="${lx + 5}" y2="${oy + it.h}"/></g>`);
    out.push(`<text x="${f3(ox + it.w / 2)}" y="${by - 4}" font-size="11" text-anchor="middle" fill="#111">${f3(Math.round(it.w * 10) / 10)}</text>`);
    out.push(`<text transform="translate(${f3(lx - 4)} ${f3(oy + it.h / 2)}) rotate(-90)" font-size="11" text-anchor="middle" fill="#111">${f3(Math.round(it.h * 10) / 10)}</text>`);
    out.push(`<text x="${ox}" y="${by + 20}" font-size="13" font-weight="700" fill="#111">${esc(it.name)}</text>`);
    out.push(`<text x="${ox}" y="${by + 35}" font-size="10.5" fill="#555">${esc(it.sub || '')}</text>`);
  }
  out.push('</svg>');
  return out.join('');
}

export function csv(rows) {
  const q = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + rows.map(r => r.map(q).join(';')).join('\r\n') + '\r\n';
}

// Regalpacken auf Platten/Druckbetten. items: [{w,h,...}] → sheets: [[{item, x, y, rot}]]
export function nest(items, W, H, gap = 4, margin = 5) {
  const list = items.map(it => {
    let w = it.w, h = it.h, rot = false;
    if (w < h && h <= W - 2 * margin) { [w, h] = [h, w]; rot = true; }
    if (w > W - 2 * margin && h <= W - 2 * margin && w <= H - 2 * margin) { [w, h] = [h, w]; rot = !rot; }
    return { it, w, h, rot, fits: w <= W - 2 * margin + 1e-6 && h <= H - 2 * margin + 1e-6 };
  }).sort((a, b) => b.h - a.h);
  const sheets = [], tooBig = [];
  for (const p of list) {
    if (!p.fits) { tooBig.push(p.it); continue; }
    let placed = false;
    for (const s of sheets) {
      for (const shelf of s.shelves) {
        if (p.h <= shelf.h + 1e-6 && shelf.x + p.w <= W - margin + 1e-6) {
          s.items.push({ ...p, x: shelf.x, y: shelf.y }); shelf.x += p.w + gap; placed = true; break;
        }
      }
      if (placed) break;
      if (s.top + p.h <= H - margin + 1e-6) {
        s.shelves.push({ y: s.top, h: p.h, x: margin + p.w + gap });
        s.items.push({ ...p, x: margin, y: s.top }); s.top += p.h + gap; placed = true; break;
      }
    }
    if (!placed) {
      const s = { shelves: [{ y: margin, h: p.h, x: margin + p.w + gap }], items: [{ ...p, x: margin, y: margin }], top: margin + p.h + gap };
      sheets.push(s);
    }
  }
  return { sheets: sheets.map(s => s.items), tooBig };
}
