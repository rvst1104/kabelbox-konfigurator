// Dateien zum Herunterladen, je nach Ausführung
import { stl, transform, toOrigin, merge, mbbox } from './mesh.js';
import { zip, dxf, sheetSVG, planSVG, csv } from './export.js';
import { bbox, mapShapes } from './geom2d.js';

const fmt = v => String(Math.round(v * 10) / 10).replace('.', ',');
const name = m => `kabelbox_${Math.round(m.d.L)}x${Math.round(m.d.D)}x${Math.round(m.d.H)}`;

function title(m) {
  const t = { hybrid: 'Hybrid', print: '3D-Druck', laser: 'Lasercut', wood: 'Massivholz' }[m.tier];
  return `Kabelbox ${fmt(m.d.L)} × ${fmt(m.d.D)} × ${fmt(m.d.H)} mm, ${t}, ${m.d.mat.name}`;
}

export function cutList(m) {
  const rows = [['Teil', 'Länge mm', 'Breite mm', 'Stärke mm', 'Stück', 'Hinweis']];
  const map = new Map();
  for (const f of m.flat) {
    const b = bbox(f.shapes);
    const [a, c] = [Math.max(b.w, b.h), Math.min(b.w, b.h)].map(v => Math.round(v * 10) / 10);
    const key = `${a}|${c}|${f.t}`;
    const cut = f.shapes.length > 1 || f.shapes.some(s => s.holes.length) || f.shapes[0]?.outer.length > 4;
    const holes = (f.marks || []).length > 0;
    if (map.has(key)) { const r = map.get(key); r.qty++; r.names.push(f.name); r.cut ||= cut; r.holes ||= holes; }
    else map.set(key, { a, c, t: f.t, qty: 1, names: [f.name], cut, holes });
  }
  const note = r => m.tier === 'laser' || m.tier === 'print' ? '' : [r.holes && (m.P.wood.join === 'screw' ? 'Schraublöcher' : 'Dübellöcher'), r.cut && 'Ausschnitte'].filter(Boolean).join(' und ') + (r.holes || r.cut ? ' nach Bauplan' : '');
  for (const r of map.values()) rows.push([r.names.join(' / '), fmt(r.a), fmt(r.c), fmt(r.t), r.qty, note(r)]);
  return rows;
}

function planItems(m) {
  return m.flat.map(f => {
    const b = bbox(f.shapes);
    return { name: f.name, sub: `${fmt(b.w)} × ${fmt(b.h)} × ${fmt(f.t)} mm`, shapes: f.shapes, marks: f.marks, w: b.w, h: b.h };
  });
}

export function planPreview(m) {
  if (m.tier === 'laser') return m.sheets.map((s, i) => ({ caption: `Platte ${i + 1} von ${m.sheets.length}`, svg: sheetSVG(m.P.laser.sheetW, m.P.laser.sheetH, s, true) }));
  if (m.plates) {
    const bed = m.P.print.bed;
    return m.plates.map((pl, i) => ({
      caption: `Druckplatte ${i + 1} von ${m.plates.length} (${bed} × ${bed} mm)`,
      svg: sheetSVG(bed, bed, pl.map(it => ({ label: it.label, shapes: footprint(it) })), true),
    })).concat(m.tier === 'hybrid' ? [{ caption: 'Bauplan der Platten', svg: planSVG(planItems(m), title(m)) }] : []);
  }
  return [{ caption: 'Bauplan', svg: planSVG(planItems(m), title(m)) }];
}

// Umriss eines Druckteils auf dem Bett (für die Übersicht)
function footprint(it) {
  if (it.p.shapes) {
    let sh = it.p.shapes;
    if (it.rot) { const b = bbox(sh); sh = mapShapes(sh, ([x, y]) => [-y + b.h, x]); }
    return mapShapes(sh, ([x, y]) => [x + it.x, y + it.y]);
  }
  return [{ outer: [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]], holes: [] }];
}

function plateMeshes(m) {
  return m.plates.map(pl => merge(pl.map(it => {
    let mesh = it.p.printMesh;
    if (it.rot) mesh = toOrigin(transform(mesh, (x, y, z) => [-y, x, z]));
    return transform(mesh, (x, y, z) => [x + it.x, y + it.y, z]);
  })));
}

const fileSlug = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function instructions(m) {
  const L = [];
  L.push(`# ${title(m)}`, '');
  L.push(`Außenmaß: ${fmt(m.d.L)} × ${fmt(m.d.D)} × ${fmt(m.d.H)} mm (L × T × H)${m.d.feetH ? `, plus ${m.d.feetH} mm Füße` : ''}`);
  L.push(`Innenmaß: ${m.d.inner.map(fmt).join(' × ')} mm`, '');
  L.push('## Bauanleitung', '');
  m.steps.forEach((s, i) => L.push(`${i + 1}. ${s}`));
  L.push('', '## Kaufteile', '');
  for (const h of m.hw) L.push(`- ${h.qty ? `${h.qty} × ` : ''}${h.item}${h.note ? ` (${h.note})` : ''}`);
  L.push('', '## Kosten (Richtwerte)', '');
  for (const l of m.cost.lines) L.push(`- ${l.label}: ${l.eur.toFixed(2).replace('.', ',')} €`);
  L.push(`- **Summe: ca. ${Math.round(m.cost.total)} €**`, '');
  L.push('## Sicherheit', '', '- Steckdosenleisten und Netzteile werden warm. Lüftung frei lassen und die Box nicht ganz abdichten.',
    '- Für Druckteile PETG oder ASA verwenden, kein PLA (wird ab etwa 55 °C weich).',
    '- Keine Mehrfachsteckdosen hintereinanderstecken. Kabel nicht quetschen.');
  return L.join('\n') + '\n';
}

// Liste der Downloads: {id, label, desc, file, make()}
export function fileList(m) {
  const base = name(m), out = [];
  if (m.tier === 'hybrid') {
    out.push({ id: 'stl', label: 'Eckverbinder als STL', desc: `${m.prints.reduce((a, p) => a + p.qty, 0)} Druckteile, einzeln und als fertige Druckplatte`, file: `${base}_verbinder.zip`, make: () => zip([
      ...m.prints.map((p, i) => ({ name: `${String(i + 1).padStart(2, '0')}_${fileSlug(p.name)}_${p.qty}x.stl`, data: stl(p.printMesh, p.name) })),
      ...plateMeshes(m).map((pm, i) => ({ name: `druckplatte_${i + 1}.stl`, data: stl(pm, 'Druckplatte') })),
      { name: 'anleitung.md', data: instructions(m) },
    ]) });
    out.push({ id: 'csv', label: 'Zuschnittliste', desc: 'CSV für den Baumarkt, öffnet in Excel und Numbers', file: `${base}_zuschnitt.csv`, make: () => csv(cutList(m)) });
    out.push({ id: 'plan', label: 'Bauplan', desc: 'SVG mit allen Platten und Ausschnitten, bemaßt', file: `${base}_bauplan.svg`, make: () => planSVG(planItems(m), title(m)) });
  } else if (m.tier === 'print') {
    out.push({ id: 'stl', label: 'Alle Druckteile als STL', desc: `${m.prints.length} verschiedene Teile und ${m.plates.length} fertige Druckplatte${m.plates.length > 1 ? 'n' : ''}`, file: `${base}_druckteile.zip`, make: () => zip([
      ...m.prints.map((p, i) => ({ name: `${String(i + 1).padStart(2, '0')}_${fileSlug(p.name).slice(0, 60)}_${p.qty}x.stl`, data: stl(p.printMesh, p.name) })),
      ...plateMeshes(m).map((pm, i) => ({ name: `druckplatte_${i + 1}.stl`, data: stl(pm, 'Druckplatte') })),
      { name: 'anleitung.md', data: instructions(m) },
    ]) });
    out.push({ id: 'csv', label: 'Teileliste', desc: 'CSV mit allen Teilen und Maßen', file: `${base}_teile.csv`, make: () => csv([['Teil', 'Breite mm', 'Länge mm', 'Stärke mm', 'Stück', 'Gewicht g'], ...m.prints.map(p => { const s = mbbox(p.printMesh).size; return [p.name, fmt(s[0]), fmt(s[1]), fmt(s[2]), p.qty, fmt(p.grams)]; })]) });
  } else if (m.tier === 'laser') {
    const col = m.P.laser.cutColor || '#ff0000';
    const cutSVG = (W, H, placed) => sheetSVG(W, H, placed, false).replace('#ff0000', col);
    const ringsOf = placed => placed.flatMap(p => p.shapes.flatMap(sh => [sh.outer, ...sh.holes]));
    const o = m.oneFile;
    out.push({ id: 'all', label: 'Alle Teile in einer Datei (SVG)', desc: `${fmt(o.W)} × ${fmt(o.H)} mm, für Online-Laserdienste. Eine Datei, eine Grundgebühr.`, file: `${base}_alle_teile.svg`, make: () => cutSVG(o.W, o.H, o.placed) });
    out.push({ id: 'laser', label: 'Alle Schnittdateien als ZIP', desc: `Alles in einer Datei plus ${m.sheets.length} Platte${m.sheets.length > 1 ? 'n' : ''} ${m.P.laser.sheetW} × ${m.P.laser.sheetH} mm für den Makerspace, je als SVG und DXF`, file: `${base}_laser.zip`, make: () => zip([
      { name: 'alle_teile.svg', data: cutSVG(o.W, o.H, o.placed) },
      { name: 'alle_teile.dxf', data: dxf(ringsOf(o.placed)) },
      ...m.sheets.flatMap((s, i) => [
        { name: `platte_${i + 1}.svg`, data: cutSVG(m.P.laser.sheetW, m.P.laser.sheetH, s) },
        { name: `platte_${i + 1}.dxf`, data: dxf(ringsOf(s)) },
      ]),
      { name: 'anleitung.md', data: instructions(m) },
    ]) });
    out.push({ id: 'csv', label: 'Teileliste', desc: 'CSV mit allen Teilen und Maßen', file: `${base}_teile.csv`, make: () => csv(cutList(m)) });
  } else {
    out.push({ id: 'plan', label: 'Bauplan', desc: 'SVG mit allen Platten, Dübel- und Ausschnittpositionen, bemaßt', file: `${base}_bauplan.svg`, make: () => planSVG(planItems(m), title(m)) });
    out.push({ id: 'csv', label: 'Zuschnittliste', desc: 'CSV für Schreiner oder Baumarkt', file: `${base}_zuschnitt.csv`, make: () => csv(cutList(m)) });
  }
  out.push({ id: 'md', label: 'Bauanleitung', desc: 'Markdown mit Schritten, Kaufteilen und Kosten', file: `${base}_anleitung.md`, make: () => instructions(m) });
  out.push({ id: 'json', label: 'Konfiguration', desc: 'JSON zum Sichern oder Teilen der Einstellungen', file: `${base}_konfiguration.json`, make: () => JSON.stringify(m.P, null, 2) });
  return out;
}

export { title };
