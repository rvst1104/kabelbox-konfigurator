import { build, TIERS, MATS, COLORS, PRESETS, DEFAULTS, matOf } from './model.js';
import { createViewer } from './viewer.js';
import { fileList, cutList, planPreview, instructions } from './files.js';
import { esc } from './export.js';
import { mbbox } from './mesh.js';

{
  const KEY = 'kabelbox.v1';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const nf = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
  const ef = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const ef2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });
  const fmt = v => nf.format(Math.round(v * 10) / 10);

  const clone = o => JSON.parse(JSON.stringify(o));
  const deepMerge = (a, b) => {
    for (const k of Object.keys(b || {})) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
      else if (k in a) a[k] = b[k];
    }
    return a;
  };
  let P;
  try { P = deepMerge(clone(DEFAULTS), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { P = clone(DEFAULTS); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* ohne Speicher weiter */ } };

  const getK = k => k.split('.').reduce((o, p) => o?.[p], P);
  const setK = (k, v) => { const ps = k.split('.'); const last = ps.pop(); ps.reduce((o, p) => o[p], P)[last] = v; };

  // ---------- Steuerelemente aufbauen ----------
  $('#preset').insertAdjacentHTML('beforeend', PRESETS.map(p => `<option value="${p.id}">${esc(p.name)} (${p.L / 10} × ${p.D / 10} × ${p.H / 10} cm)</option>`).join(''));
  $('#tiers').innerHTML = TIERS.map(t => `<label class="tier"><input type="radio" name="tier" value="${t.id}" data-k="tier"><b>${esc(t.name)}</b><small>${esc(t.sub)}</small><span class="eur" aria-label="Preisstufe">${t.price}</span></label>`).join('');
  $('#color').innerHTML = COLORS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');

  function syncControls() {
    for (const el of $$('[data-k]')) {
      const v = getK(el.dataset.k);
      if (el.type === 'radio') el.checked = el.value === String(v);
      else if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    }
    const mats = MATS[P.tier];
    $('#mat').innerHTML = mats.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
    $('#mat').value = matOf(P).id;
    $('#colorWrap').hidden = !(P.tier === 'hybrid' || P.tier === 'print');
    const flapOff = P.tier === 'hybrid';
    $('#flapOpt input').disabled = flapOff;
    $('#lidHint').textContent = flapOff ? 'Die Klappe gibt es bei Hybrid noch nicht.' : ({
      flap: P.tier === 'wood' ? 'Dreht unten auf zwei Messingstäben, Magnete halten sie zu. Offen liegt sie flach vor der Box.' : 'Dreht unten auf zwei angeschnittenen Zapfen, Magnete halten sie zu. Kein Scharnier nötig.',
      slide: 'Wird zur rechten Seite herausgezogen. Rechts braucht es etwas Platz.',
      slideF: 'Wird nach vorne herausgezogen. Gut, wenn die Box zwischen Möbeln steht.',
      top: 'Wird abgehoben. Innen halten ihn Leisten in Position.',
    })[P.lid] || '';
    for (const el of $$('.fine [data-tier]')) el.style.display = el.dataset.tier.split(' ').includes(P.tier) ? 'block' : 'none';
    const pr = PRESETS.find(p => P.dimMode === 'outer' && p.L === P.L && p.D === P.D && p.H === P.H);
    $('#preset').value = pr ? pr.id : '';
  }

  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);
  function onInput(e) {
    const el = e.target;
    if (el.id === 'mat') { P.mat[P.tier] = el.value; return changed(); }
    if (el.id === 'preset') {
      const p = PRESETS.find(p => p.id === el.value);
      if (p) { Object.assign(P, { L: p.L, D: p.D, H: p.H, dimMode: 'outer' }); syncControls(); changed(true); }
      return;
    }
    if (el.id === 'explode') { viewer?.setExplode(+el.value); return; }
    const k = el.dataset?.k;
    if (!k) return;
    if (e.type === 'input' && el.closest('.pane.res')) return;
    if (el.type === 'radio' && !el.checked) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.type === 'number') { v = parseFloat(String(v).replace(',', '.')); if (!Number.isFinite(v)) return; }
    if (e.type === 'input' && el.type === 'number') { setK(k, v); return changed(false, 350); }
    setK(k, v);
    if (k === 'tier' || k === 'dimMode') syncControls();
    if (k === 'lid') syncControls();
    changed(k === 'tier');
  }

  $('#assistBtn').addEventListener('click', () => {
    const sL = +$('#sL').value || 340, sW = +$('#sW').value || 55, sH = +$('#sH').value || 42, n = +$('#sN').value;
    const r5 = v => Math.ceil(v / 5) * 5;
    Object.assign(P, { dimMode: 'inner', L: r5(sL + 90), D: r5(Math.max(sW + 70, 110) + n * 10), H: r5(sH + (n ? 85 : 65)) });
    syncControls(); changed(true);
    toast(`Innenmaß ${P.L} × ${P.D} × ${P.H} mm übernommen`);
  });
  $('#resetBtn').addEventListener('click', () => { P = clone(DEFAULTS); syncControls(); changed(true); toast('Alle Einstellungen zurückgesetzt'); });

  // ---------- Vorschau ----------
  let viewer = null;
  try { viewer = createViewer($('#view')); $('#loading').hidden = true; }
  catch (err) { $('#loading').textContent = '3D-Vorschau nicht verfügbar. Die Dateien und Pläne funktionieren trotzdem.'; console.error(err); }
  const openBtn = $('#openBtn');
  openBtn.setAttribute('aria-pressed', 'false');
  openBtn.addEventListener('click', () => {
    const on = openBtn.getAttribute('aria-pressed') !== 'true';
    openBtn.setAttribute('aria-pressed', String(on));
    openBtn.textContent = on ? 'Deckel schließen' : 'Deckel öffnen';
    viewer?.setOpen(on);
  });
  $('#fitBtn').addEventListener('click', () => viewer?.fit());

  // ---------- Neu berechnen ----------
  let timer = 0, model = null, lastFit = '';
  function changed(refit = false, delay = 60) {
    clearTimeout(timer);
    timer = setTimeout(() => update(refit), delay);
  }
  function update(refit) {
    save();
    try { model = build(P); }
    catch (err) { console.error(err); toast('Diese Kombination ließ sich nicht berechnen. Bitte Maße prüfen.'); return; }
    const key = [Math.round(model.d.L / 40), Math.round(model.d.D / 40), Math.round(model.d.H / 40)].join();
    viewer?.set(model, refit || key !== lastFit);
    lastFit = key;
    renderResults(model);
  }

  // ---------- Ergebnisse ----------
  function renderResults(m) {
    const d = m.d;
    $('#tape').textContent = `${fmt(d.L)} × ${fmt(d.D)} × ${fmt(d.H)} mm`;
    $('#innerInfo').textContent = `Innen nutzbar: ${fmt(d.inner[0])} × ${fmt(d.inner[1])} × ${fmt(d.inner[2])} mm${d.feetH ? `, außen plus ${d.feetH} mm Füße` : ''}`;
    let x = ['', ''];
    if (m.tier === 'hybrid') x = ['Druck', `${m.stats.printCount} Teile, ${Math.round(m.stats.grams)} g`];
    if (m.tier === 'print') x = ['Druck', `${Math.round(m.stats.grams)} g, ca. ${Math.max(1, Math.round(m.stats.printHours))} h`];
    if (m.tier === 'laser') x = ['Laser', `${fmt(m.stats.cutLen)} m Schnitt`];
    if (m.tier === 'wood') x = ['Zuschnitt', `${m.flat.length} Teile`];
    $('#sum').innerHTML = `<div class="s s-cost"><span>Kosten ca.</span><b>${ef.format(m.cost.total)}</b></div>` +
      `<div class="s"><span>Außen, cm</span><b>${fmt(d.L / 10)} × ${fmt(d.D / 10)} × ${fmt(d.H / 10)}</b></div>` +
      `<div class="s s-x"><span>${esc(x[0])}</span><b>${esc(x[1])}</b></div>` +
      `<button type="button" class="btn tape" data-go="tab-files">Dateien</button>`;
    $('#warn').innerHTML = m.warn.map(w => `<li>${esc(w)}</li>`).join('');
    renderParts(m); renderSteps(m); renderCost(m); renderFiles(m);
  }

  let bigList = [];
  function renderParts(m) {
    const rows = cutList(m);
    const head = rows[0], body = rows.slice(1);
    let h = `<h3>${m.tier === 'laser' || m.tier === 'print' ? 'Teile' : 'Zuschnittliste'}</h3>`;
    h += `<table class="stack"><thead><tr>${head.map((c, i) => `<th class="${i > 0 && i < 5 ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>` +
      body.map(r => `<tr>${r.map((c, i) => `<td class="${i > 0 && i < 5 ? 'n' : ''}" data-l="${esc(head[i])}">${esc(c)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
    if (m.prints.length) {
      h += `<h3>Druckteile</h3><table class="stack"><thead><tr><th>Teil</th><th class="n">Maße mm</th><th class="n">Stück</th><th class="n">Gewicht</th></tr></thead><tbody>` +
        m.prints.map(p => { const s = mbbox(p.printMesh).size; return `<tr><td data-l="Teil">${esc(p.name)}</td><td class="n" data-l="Maße mm">${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])}</td><td class="n" data-l="Stück">${p.qty}</td><td class="n" data-l="Gewicht">${Math.round(p.grams * p.qty)} g</td></tr>`; }).join('') + '</tbody></table>';
    }
    if (m.hw.length) h += `<h3>Kaufteile</h3><ul class="hw">${m.hw.map(x => `<li>${x.qty ? `${esc(x.qty)} × ` : ''}${esc(x.item)}${x.note ? ` <span class="hint">(${esc(x.note)})</span>` : ''}</li>`).join('')}</ul>`;
    const prev = planPreview(m);
    h += `<h3>${m.tier === 'laser' ? 'Schnittplatten' : m.tier === 'wood' ? 'Bauplan' : 'Druckplatten und Plan'}</h3><div class="sheets">` +
      prev.map((p, i) => `<figure class="sheet"><button type="button" class="zoom" data-big="${i}" aria-label="${esc(p.caption)} groß ansehen">${p.svg}</button><figcaption>${esc(p.caption)} <span class="hint">· antippen zum Vergrößern</span></figcaption></figure>`).join('') + '</div>';
    bigList = prev;
    $('#pane-parts').innerHTML = h;
  }

  function renderSteps(m) {
    $('#pane-steps').innerHTML = `<ol class="steps">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` +
      `<h3>Sicherheit</h3><ul class="hw"><li>Steckdosenleisten und Netzteile werden warm. Lüftung frei lassen und die Box nicht ganz abdichten.</li><li>Druckteile aus PETG oder ASA. PLA wird schon ab etwa 55 °C weich.</li><li>Keine Mehrfachsteckdosen hintereinanderstecken, Kabel nicht quetschen oder knicken.</li></ul>` +
      `<div class="copyrow"><button type="button" class="btn" id="copySteps">Anleitung kopieren</button></div>`;
    $('#copySteps').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(instructions(m)); toast('Anleitung als Markdown kopiert'); } catch { toast('Kopieren wurde vom Browser blockiert'); }
    });
  }

  function renderCost(m) {
    const mat = matOf(P), unit = P.tier === 'print' ? '€/kg' : '€/m²';
    let h = `<table><thead><tr><th>Posten</th><th class="n">Betrag</th></tr></thead><tbody>` +
      m.cost.lines.map(l => `<tr><td>${esc(l.label)}</td><td class="n">${ef2.format(l.eur)}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td>Summe, ungefähr</td><td class="n">${ef2.format(m.cost.total)}</td></tr></tfoot></table>`;
    h += `<h3>Preisannahmen</h3><p class="hint">Richtwerte aus Baumarkt und Online-Handel. Trag deine eigenen Preise ein, die Summe rechnet sofort neu.</p><div class="costin">`;
    h += `<label>${esc(mat.name)} (${unit})<input type="number" step="0.5" min="0" id="pMat" value="${mat.eur}"></label>`;
    if (P.tier === 'hybrid') h += `<label>PETG (€/kg)<input type="number" step="0.5" min="0" id="pPetg" value="${P.price.m2[P.mat.print] || 22}"></label>`;
    if (P.tier === 'hybrid' || P.tier === 'wood') h += `<label>Zuschnitt (€ je Schnitt)<input type="number" step="0.1" min="0" data-k="price.cut" value="${P.price.cut}"></label>`;
    if (P.tier === 'laser') {
      const own = P.price.laserMode === 'own';
      h += `<label>Wo wird gelasert?<select data-k="price.laserMode"><option value="online"${own ? '' : ' selected'}>Online-Laserdienst</option><option value="own"${own ? ' selected' : ''}>Makerspace oder eigener Laser</option></select></label>`;
      h += own
        ? `<label>Laserzeit (€ je Meter Schnitt)<input type="number" step="0.05" min="0" data-k="price.own.m" value="${P.price.own.m}"></label>`
        : `<label>Schnitt (€ je Meter)<input type="number" step="0.1" min="0" data-k="price.online.m" value="${P.price.online.m}"></label><label>Grundgebühr je Datei (€)<input type="number" step="1" min="0" data-k="price.online.base" value="${P.price.online.base}"></label><label>Versand (€)<input type="number" step="0.5" min="0" data-k="price.online.ship" value="${P.price.online.ship}"></label>`;
    }
    h += '</div>';
    if (P.tier === 'laser') h += `<h3>Abgleich mit echten Angeboten</h3><p class="hint">Stand Dezember 2026, Standardbox 400 × 160 × 140 mm, Pappel-Sperrholz 4 mm, Deckel oben, mit den Dateien aus diesem Tool hochgeladen:</p><ul class="hw"><li>cutcraft.de: 47 € plus 10 € Versand, alle Teile in einer Datei. Als zwei Dateien rund 20 € mehr.</li><li>formulor.de: 106 € plus 6 € Versand, zwei Platten 790 × 384 mm. Dort zählt die Laserzeit stark (rund 5 € je Meter).</li><li>Diese Schätzung ist auf das günstigere Angebot eingestellt. Vor der Bestellung die Datei beim Dienst selbst hochladen, die Preise liegen weit auseinander.</li></ul>`;
    if (P.tier === 'wood') h += `<h3>Zum Vergleich</h3><p class="hint">Buche-Leimholz 18 mm kostet im Baumarkt als ganze Platte etwa 40 bis 50 € je m², zugeschnitten aus dem Online-Shop etwa 80 bis 100 € je m² plus Versand (Stand Dezember 2026). Die Schätzung geht vom Baumarkt mit Zuschnitt vor Ort aus.</p>`;
    $('#pane-cost').innerHTML = h;
    $('#pMat').addEventListener('change', e => { const v = parseFloat(e.target.value); if (v >= 0) { P.price.m2[mat.id] = v; changed(); } });
    $('#pPetg')?.addEventListener('change', e => { const v = parseFloat(e.target.value); if (v >= 0) { P.price.m2[P.mat.print] = v; changed(); } });
  }

  // ---------- Dateien ----------
  const inClaude = typeof window.claude?.use === 'function';
  const dlPromise = inClaude ? Promise.resolve().then(() => window.claude.use('downloads')).catch(() => null) : Promise.resolve(null);
  let dlReady = inClaude ? undefined : null;
  dlPromise.then(d => { dlReady = d; if (model) renderFiles(model); });

  function renderFiles(m) {
    const files = fileList(m);
    const note = inClaude && dlReady === null
      ? '<p class="hint">Downloads sind in dieser Ansicht nicht möglich. Textdateien (CSV, SVG, Anleitung) werden stattdessen in die Zwischenablage kopiert. Für STL und ZIP die Seite in claude.ai öffnen.</p>'
      : '';
    $('#pane-files').innerHTML = note + `<div class="files">${files.map(f => `<div class="file"><b>${esc(f.label)}</b><small>${esc(f.desc)}</small><code>${esc(f.file)}</code><button type="button" class="btn tape" data-file="${f.id}">Herunterladen</button></div>`).join('')}</div>`;
    for (const b of $$('#pane-files [data-file]')) b.addEventListener('click', () => saveFile(files.find(f => f.id === b.dataset.file), b));
  }

  async function saveFile(f, btn) {
    btn.disabled = true;
    const label = btn.textContent; btn.textContent = 'Wird erstellt …';
    await new Promise(r => setTimeout(r, 20));
    try {
      const data = f.make();
      if (inClaude) {
        const dl = await dlPromise;
        if (dl) {
          try { await dl.save({ filename: f.file, data }); toast(`Gespeichert: ${f.file}`); }
          catch (e) {
            const c = e?.code;
            if (c === 'declined') toast('Download abgebrochen');
            else if (c === 'rate_limited') toast('Bitte kurz warten und noch einmal versuchen');
            else toast(`Speichern nicht möglich (${c || 'Fehler'})`);
          }
        } else if (typeof data === 'string') {
          try { await navigator.clipboard.writeText(data); toast('Download hier nicht möglich. Inhalt in die Zwischenablage kopiert.'); }
          catch { toast('Download hier nicht möglich.'); }
        } else toast('STL und ZIP lassen sich in dieser Ansicht nicht speichern.');
      } else {
        const blob = new Blob([data], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: f.file });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast(`Erstellt: ${f.file}`);
      }
    } catch (err) { console.error(err); toast('Die Datei konnte nicht erstellt werden.'); }
    btn.disabled = false; btn.textContent = label;
  }

  // ---------- Reiter: Gestalten und Ergebnis ----------
  const tabs = $$('[role=tab]');
  const lastTab = { cfg: 'tab-dims', res: 'tab-parts' };
  function showTab(id, focus = false, scroll = true) {
    const tab = document.getElementById(id);
    if (!tab) return;
    const mode = tab.closest('[role=tablist]').dataset.mode;
    for (const l of $$('.nav [role=tablist]')) l.hidden = l.dataset.mode !== mode;
    for (const b of $$('.mode')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    }
    lastTab[mode] = id;
    try { localStorage.setItem(KEY + '.tab', id); } catch { /* egal */ }
    if (focus) tab.focus();
    // Nur zurückscrollen, wenn der Anfang des Bereichs unter der festen Leiste verschwunden ist
    if (scroll) {
      const navB = $('.nav').getBoundingClientRect().bottom, top = $('#warn').getBoundingClientRect().top;
      if (top < navB - 2) window.scrollBy({ top: top - navB - 4, behavior: 'instant' });
    }
  }
  for (const list of $$('.nav [role=tablist]')) {
    const ts = [...list.querySelectorAll('[role=tab]')];
    ts.forEach((t, i) => {
      t.addEventListener('click', () => showTab(t.id));
      t.addEventListener('keydown', e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        showTab(ts[(i + (e.key === 'ArrowRight' ? 1 : ts.length - 1)) % ts.length].id, true);
      });
    });
  }
  for (const b of $$('.mode')) b.addEventListener('click', () => showTab(lastTab[b.dataset.mode]));
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) { showTab(go.dataset.go); return; }
    const z = e.target.closest('[data-big]');
    if (z) {
      const p = bigList[+z.dataset.big];
      if (!p) return;
      $('#bigTitle').textContent = p.caption;
      $('#bigBody').innerHTML = p.svg;
      $('#bigDlg').showModal();
    }
  });
  $('#bigClose').addEventListener('click', () => $('#bigDlg').close());
  $('#bigDlg').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  try { const t = localStorage.getItem(KEY + '.tab'); if (t && document.getElementById(t)) showTab(t, false, false); } catch { /* egal */ }

  let toastT = 0;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200);
  }

  syncControls();
  update(true);
  window.__kabelbox = { get model() { return model; }, P: () => P, build };
}
