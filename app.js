'use strict';
const VERSION = 'v19';
const $ = id => document.getElementById(id);
const DPI = 360;
const px = mm => Math.round(mm / 25.4 * DPI);
const FONTS = {
  sans: '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif',
  mono: 'ui-monospace, Menlo, Courier, monospace',
  serif: 'Georgia, "Times New Roman", serif'
};
const DEFAULTS = {
  text: '', saveText: false, fileMode: 'hash', sizeMode: 'auto', sizeMm: 12, bold: true, align: 'center', font: 'sans',
  border: 'none', lenMode: 'auto', lenMm: 80, mv: 0.5, padX: 3, copies: 1, paper: 'Width36mm', printH: 33, printMode: 'scale', tape: '36', tapeColor: 'white', inkColor: 'black'
};
const TAPES = { // Druckhöhe (mm) ist bei den schmalen Bändern geschätzt; size-ID außer 18/36 mm ungeprüft
  '3.5': { h: 2.4, id: 'Width3_5mm' }, '6': { h: 4.0, id: 'Width6mm' }, '9': { h: 6.5, id: 'Width9mm' },
  '12': { h: 9.0, id: 'Width12mm' }, '18': { h: 14.0, id: 'Width18mm' }, '24': { h: 18.0, id: 'Width24mm' },
  '36': { h: 33, id: 'Width36mm' }
};
const TAPE_COLORS = { clear: '#eef3f6', white: '#ffffff', black: '#151515', red: '#d4202c', blue: '#2a5db0', yellow: '#ffd91a', green: '#1f9d55', gold: '#c8a02a', silver: '#c3c7cb' };
const INK_COLORS = { black: '#000000', white: '#ffffff', red: '#d4202c', blue: '#1d4ed8', gold: '#c8a02a', silver: '#c3c7cb' };
const TAPE_NAMES = { clear: 'Transparent', white: 'Weiß', black: 'Schwarz', red: 'Rot', blue: 'Blau', yellow: 'Gelb', green: 'Grün', gold: 'Gold', silver: 'Silber' };
const FIELDS = Object.keys(DEFAULTS);
const KEY = 'etikettierer.state.v3', TPL = 'etikettierer.templates.v1';

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignorieren */ } }
};

let S = Object.assign({}, DEFAULTS, store.get(KEY, {}));
if (S.fileMode === 'fixed') S.fileMode = 'hash'; // fester Name druckt beim ersten Mal das alte Etikett

function writeForm() {
  for (const k of FIELDS) {
    const el = $(k); if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k];
  }
  syncVisibility();
}
function readForm() {
  for (const k of FIELDS) {
    const el = $(k); if (!el) continue;
    if (el.type === 'checkbox') S[k] = el.checked;
    else if (el.type === 'number') { const n = parseFloat(el.value); S[k] = isFinite(n) ? n : DEFAULTS[k]; }
    else S[k] = el.value;
  }
  S.copies = Math.max(1, Math.round(S.copies));
  S.lenMm = Math.min(500, Math.max(10, S.lenMm));
  S.sizeMm = Math.min(S.printH, Math.max(1.5, S.sizeMm));
  S.mv = Math.min(8, Math.max(0, S.mv));
  S.printH = Math.min(36, Math.max(2, S.printH));
  S.padX = Math.min(30, Math.max(0, S.padX));
}
function syncVisibility() {
  $('row-sizeMm').hidden = S.sizeMode !== 'manual';
  $('row-lenMm').hidden = S.lenMode !== 'fixed';
}

const mctx = document.createElement('canvas').getContext('2d');

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
}

// Das Textfeld liegt unsichtbar über der Vorschau: Tippen auf das Etikett = Text bearbeiten.
// 16 px + transform, damit Safari beim Fokussieren nicht hineinzoomt.
function placeText(wrap, lab, k, h, geo) {
  const ta = $('text'), wrapW = wrap.clientWidth, wrapH = wrap.clientHeight;
  ta.style.caretColor = geo.ink;
  if (!ta.value) {
    Object.assign(ta.style, { left: '0', top: '0', width: '100%', height: '100%', transform: 'none',
      font: `16px ${geo.fam}`, lineHeight: '1.1', textAlign: 'center', paddingLeft: '0',
      paddingTop: Math.max(0, (wrapH - 17.6) / 2) + 'px' });
    return;
  }
  const r = Math.max(0.05, geo.fontPx * k / 16), m = px(3);
  const labW = lab.width * k, labH = lab.height * k;
  const x0 = (wrapW - (lab.width + 2 * m) * k) / 2 + m * k;
  const y0 = (wrapH - h * k) / 2 + ((h - lab.height) / 2) * k;
  const wU = labW / r, hU = labH / r;
  Object.assign(ta.style, { left: x0 + 'px', top: y0 + 'px', width: wU + 'px', height: hU + 'px',
    transform: `scale(${r})`, transformOrigin: '0 0', font: `${geo.weight}16px ${geo.fam}`, lineHeight: String(geo.lh),
    textAlign: S.align === 'left' ? 'left' : 'center',
    paddingLeft: S.align === 'left' ? (geo.padPx * k / r) + 'px' : '0',
    paddingTop: Math.max(0, (hU - geo.lines.length * geo.lh * 16) / 2) + 'px' });
}

// Maßstabsgetreue Vorschau: ganzes Band (Breite × Länge) in Bandfarbe, Etikett mittig mit 3 mm Vorlauf
function composePreview(lab, bg, geo) {
  const strip = $('cv'), m = px(3);
  const w = lab.width + 2 * m, h = Math.max(px(parseFloat(S.tape) || 36), lab.height);
  strip.width = w; strip.height = h;
  const c = strip.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.drawImage(lab, m, Math.round((h - lab.height) / 2));
  const wrap = $('prev');
  const k = Math.min((wrap.clientWidth - 16) / w, 96 / h);
  strip.style.width = Math.max(1, w * k) + 'px'; strip.style.height = Math.max(1, h * k) + 'px';
  wrap.style.height = Math.max(44, h * k + 16) + 'px'; // Vorschau-Rahmen schmiegt sich an das Band
  placeText(wrap, lab, k, h, geo);
}

function render(target, colored) {
  if (colored === undefined) colored = true;
  const lines = (S.text || '').split('\n');
  const h = px(S.printH);
  const hasBorder = S.border !== 'none';
  const bpad = Math.min(2.5, S.printH * 0.1);
  const lw = px(Math.min(0.5, S.printH * 0.06));
  const edge = px(Math.min(S.mv, S.printH * 0.05)) + (hasBorder ? px(bpad) : 0);
  const boxH = h - 2 * edge;
  const lh = 1.1;
  const fam = FONTS[S.font] || FONTS.sans;
  const weight = S.bold ? 'bold ' : '';
  const padPx = px(S.padX) + (hasBorder ? px(bpad) : 0);

  let fontPx = S.sizeMode === 'auto' ? boxH / (lines.length * lh) : px(S.sizeMm);
  const measure = f => { mctx.font = `${weight}${f}px ${fam}`; return Math.max(1, ...lines.map(l => mctx.measureText(l).width)); };
  let maxW = measure(fontPx);
  let w;
  if (S.lenMode === 'fixed') {
    w = px(S.lenMm);
    const avail = w - 2 * padPx;
    if (maxW > avail && S.sizeMode === 'auto') { fontPx *= avail / maxW; maxW = measure(fontPx); }
  } else {
    w = Math.max(px(10), Math.round(maxW + 2 * padPx));
  }

  const cv = target || document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  const bg = colored ? (TAPE_COLORS[S.tapeColor] || '#fff') : '#fff';
  const ink = colored ? (INK_COLORS[S.inkColor] || '#000') : '#000';
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.fillStyle = ink; c.strokeStyle = ink; c.lineWidth = lw;
  if (hasBorder) {
    const o = px(Math.min(S.mv, S.printH * 0.05)) + lw / 2;
    if (S.border === 'round') roundRectPath(c, o, o, w - 2 * o, h - 2 * o, px(Math.min(2.5, S.printH * 0.15)));
    else { c.beginPath(); c.rect(o, o, w - 2 * o, h - 2 * o); }
    c.stroke();
  }
  c.font = `${weight}${fontPx}px ${fam}`;
  c.textBaseline = 'middle';
  c.textAlign = S.align === 'left' ? 'left' : 'center';
  const x = S.align === 'left' ? padPx : w / 2;
  const blockH = lines.length * lh * fontPx;
  const y0 = h / 2 - blockH / 2 + (lh * fontPx) / 2;
  lines.forEach((l, i) => c.fillText(l, x, y0 + i * lh * fontPx));

  const lenMm = w / DPI * 25.4;
  if (!target) composePreview(cv, bg, { lines, fontPx, lh, padPx, weight, fam, ink });
  if (!target) $('info').textContent = `Etikett: ${lenMm.toFixed(1)} × ${S.printH} mm auf ${String(S.tape).replace('.', ',')}-mm-Band · Schrift ${(fontPx / DPI * 25.4).toFixed(1)} mm`;
  return cv;
}

function toBase64(u8) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}

function hashStr(s) { // einfacher 53-Bit-Hash (cyrb53), gleicher Inhalt = gleicher Name
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

async function doPrint(canvas) {
  const status = $('status');
  try {
    const cv = (canvas && canvas.tagName === 'CANVAS') ? canvas : render(document.createElement('canvas'), false);
    const lenMm = cv.width / DPI * 25.4, hMm = cv.height / DPI * 25.4;
    const pdf = await EtikettPdf.buildPdf(cv, lenMm, hMm);
    const b64 = toBase64(pdf);
    const fname = S.fileMode === 'unique' ? 'etikett-' + Date.now().toString(36) + '.pdf'
      : S.fileMode === 'single' ? 'etikett.pdf'
      : 'etikett-' + hashStr(b64 + '|' + lenMm.toFixed(2) + 'x' + hMm.toFixed(2)) + '.pdf';
    const q = `filename=${fname}&formatarchiveupdate=1&size=${encodeURIComponent(S.paper.trim())}&copies=${S.copies}${S.printMode === 'scale' ? '&printMode=scale&scaleValue=1' : S.printMode === 'default' ? '' : '&printMode=' + S.printMode}&fileattach=${encodeURIComponent(b64)}`;
    const url = 'brotherwebprint://print?' + q;
    status.textContent = `Sende an Smooth Print … (${lenMm.toFixed(0)} × ${hMm.toFixed(1)} mm, PDF ${pdf.length} Bytes)`;
    location.href = url;
  } catch (e) { status.textContent = 'Fehler: ' + e.message; }
}

// Kalibrierlabel: 100 mm lang, Rahmen am Rand, Skala alle 10 mm
function calibrationCanvas() {
  const w = px(100), h = px(S.printH);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#000'; c.strokeStyle = '#000';
  c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
  c.lineWidth = 4;
  for (let mm = 10; mm < 100; mm += 10) {
    const x = px(mm);
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, px(4)); c.moveTo(x, h); c.lineTo(x, h - px(4)); c.stroke();
  }
  c.font = `bold ${px(4)}px ${FONTS.sans}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let mm = 10; mm < 100; mm += 10) { c.fillText(String(mm), px(mm), px(8)); c.fillText(String(mm), px(mm), h - px(8)); }
  c.textAlign = 'left'; c.fillText('0', px(2), px(8)); c.textAlign = 'right'; c.fillText('100', w - px(2), px(8));
  c.font = `bold ${px(6)}px ${FONTS.sans}`; c.textAlign = 'center';
  c.fillText(`100 mm × ${S.printH} mm · ${S.printMode} · ${VERSION}`, w / 2, h / 2);
  return cv;
}

// Vorlagen
function tplList() { return store.get(TPL, {}); }
function refreshTpl() {
  const t = tplList(), sel = $('tpl');
  sel.innerHTML = '<option value="">Vorlage wählen …</option>' +
    Object.keys(t).sort().map(n => `<option>${n.replace(/</g, '&lt;')}</option>`).join('');
}
$('tpl-save').onclick = () => {
  const name = (prompt('Name der Vorlage?') || '').trim(); if (!name) return;
  const t = tplList(); t[name] = Object.assign({}, S); store.set(TPL, t); refreshTpl(); $('tpl').value = name;
};
$('tpl').onchange = () => {
  const n = $('tpl').value, t = tplList(); if (!n || !t[n]) return;
  const keep = { saveText: S.saveText, fileMode: S.fileMode };
  S = Object.assign({}, DEFAULTS, t[n], keep); writeForm(); update();
};
$('tpl-del').onclick = () => {
  const n = $('tpl').value; if (!n) return;
  if (!confirm(`Vorlage „${n}“ löschen?`)) return;
  const t = tplList(); delete t[n]; store.set(TPL, t); refreshTpl();
};

// Zuletzt benutzte Bänder (Breite + Bandfarbe + Schriftfarbe + erkannter Name)
const TKEY = 'etikettierer.tapelist.v1';
const tapeKey = t => `${t.tape}|${t.tapeColor}|${t.inkColor}`;
const tapeList = () => store.get(TKEY, []);
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); };
function rememberTape(code) {
  const cur = { tape: S.tape, tapeColor: S.tapeColor, inkColor: S.inkColor };
  const old = tapeList().find(x => tapeKey(x) === tapeKey(cur));
  const c = code || (old && old.code);
  if (c) cur.code = c;
  const l = tapeList().filter(x => tapeKey(x) !== tapeKey(cur)); l.unshift(cur);
  store.set(TKEY, l.slice(0, 12)); refreshTapeSel();
}
function syncTapeSel() {
  const k = tapeKey(S); let any = false;
  document.querySelectorAll('#tapeChips .chip').forEach(el => {
    const on = el.dataset.k === k; el.classList.toggle('sel', on); if (on) any = true;
  });
  $('myTapesDel').hidden = !any;
}
function refreshTapeSel() {
  const box = $('tapeChips'); box.textContent = '';
  for (const t of tapeList()) {
    const bg = TAPE_COLORS[t.tapeColor] || '#fff';
    let fg = INK_COLORS[t.inkColor] || '#000';
    if (Math.abs(lum(bg) - lum(fg)) < 60) fg = lum(bg) > 128 ? '#000' : '#fff'; // Lesbarkeit
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.dataset.k = tapeKey(t);
    b.style.background = bg; b.style.color = fg;
    if (t.tapeColor === 'clear') b.style.borderStyle = 'dashed';
    const w = document.createElement('b'); w.textContent = String(t.tape).replace('.', ',') + ' mm';
    const s = document.createElement('small');
    s.textContent = t.code || `${TAPE_NAMES[t.tapeColor] || t.tapeColor} / ${TAPE_NAMES[t.inkColor] || t.inkColor}`;
    b.append(w, s); box.appendChild(b);
  }
  $('tapesWrap').hidden = !box.children.length;
  syncTapeSel();
}
$('tapeChips').addEventListener('click', ev => {
  const el = ev.target.closest('.chip'); if (!el) return;
  const t = tapeList().find(x => tapeKey(x) === el.dataset.k); if (!t) return;
  S.tape = t.tape; S.tapeColor = t.tapeColor; S.inkColor = t.inkColor;
  const tt = TAPES[S.tape]; if (tt) { S.printH = tt.h; S.paper = tt.id; }
  writeForm(); update();
});
$('myTapesDel').onclick = () => {
  const k = tapeKey(S);
  store.set(TKEY, tapeList().filter(x => tapeKey(x) !== k)); refreshTapeSel();
};

function update() { readForm(); syncVisibility(); store.set(KEY, S.saveText ? S : Object.assign({}, S, { text: '' })); render(); syncTapeSel(); }

for (const k of FIELDS) { const el = $(k); if (el) { el.addEventListener('input', update); el.addEventListener('change', update); } }
$('tape').addEventListener('change', () => {
  const t = TAPES[S.tape]; if (!t) return;
  S.printH = t.h; S.paper = t.id; writeForm(); update();
});
$('print').onclick = () => { rememberTape(); doPrint(); };
$('calib').onclick = () => { readForm(); doPrint(calibrationCanvas()); };
$('reset').onclick = () => { S = Object.assign({}, DEFAULTS); writeForm(); update(); };

refreshTpl(); refreshTapeSel(); writeForm(); update();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => render());

$('reload').onclick = () => { location.href = location.pathname + '?r=' + Date.now(); };

$('ver').textContent = 'Version ' + VERSION;
$('verTop').textContent = VERSION;

// Band per Foto erkennen
const COLOR_DE = { clear: 'transparent', white: 'weiß', black: 'schwarz', red: 'rot', blue: 'blau', yellow: 'gelb', green: 'grün', gold: 'gold', silver: 'silber' };
$('scanBtn').onclick = () => $('scanFile').click();
$('scanFile').onchange = async ev => {
  const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const st = $('scanStatus'), raw = $('scanRaw');
  raw.textContent = '';
  try {
    const { text, parsed } = await EtikettScan.scanFile(f, m => { st.textContent = m; });
    raw.textContent = text.trim();
    if (!parsed) { st.textContent = 'Nichts erkannt. Näher ran, mehr Licht, Schrift scharf im Bild. Du kannst Band und Farben auch von Hand wählen.'; return; }
    if (parsed.width) {
      S.tape = String(parsed.width);
      const t = TAPES[S.tape]; if (t) { S.printH = t.h; S.paper = t.id; }
    }
    if (parsed.tapeColor && TAPE_COLORS[parsed.tapeColor]) S.tapeColor = parsed.tapeColor;
    if (parsed.inkColor && INK_COLORS[parsed.inkColor]) S.inkColor = parsed.inkColor;
    writeForm(); update(); rememberTape(parsed.code);
    const parts = [];
    if (parsed.width) parts.push(parsed.width + ' mm');
    if (parsed.tapeColor) parts.push('Band ' + (COLOR_DE[parsed.tapeColor] || parsed.tapeColor));
    if (parsed.inkColor) parts.push('Schrift ' + (COLOR_DE[parsed.inkColor] || parsed.inkColor));
    if (parsed.code) parts.push(parsed.code);
    st.textContent = 'Erkannt: ' + parts.join(', ') + (parsed.width ? '' : ' (Breite nicht erkannt, bitte prüfen)');
  } catch (e) { st.textContent = 'Fehler beim Erkennen: ' + e.message; }
};

window.addEventListener('resize', () => render());

$('wipe').onclick = () => {
  if (!confirm('Alle gespeicherten Daten (letzter Text, Vorlagen, Bänder, Einstellungen) auf diesem Gerät löschen?')) return;
  for (const k of [KEY, TPL, TKEY]) { try { localStorage.removeItem(k); } catch (e) { /* ignorieren */ } }
  S = Object.assign({}, DEFAULTS);
  writeForm(); refreshTpl(); refreshTapeSel(); render(); syncTapeSel();
  $('status').textContent = 'Gespeicherte Daten gelöscht.';
};
