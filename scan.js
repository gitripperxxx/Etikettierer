// Erkennung von Bandbreite, Bandfarbe und Schriftfarbe aus dem Foto einer TZe-Kassette (OCR im Browser).
(function (root) {
  const WIDTHS = [3.5, 6, 9, 12, 18, 24, 36];
  const INCH = { '0.14': 3.5, '0.23': 6, '0.35': 9, '0.47': 12, '0.70': 18, '0.7': 18, '0.94': 24, '1.4': 36, '1.41': 36 };
  // Brother-Modellcode TZe-XYZ: X = Bandfarbe, Y = Breite, Z = Schriftfarbe
  const CODE_TAPE = { 1: 'clear', 2: 'white', 3: 'black', 4: 'red', 5: 'blue', 6: 'yellow', 7: 'green', 9: 'silver' };
  const CODE_WIDTH = { 0: 3.5, 1: 6, 2: 9, 3: 12, 4: 18, 5: 24, 6: 36 };
  const CODE_INK = { 1: 'black', 2: 'red', 3: 'blue', 4: 'gold', 5: 'white' };
  const WORDS = {
    clear: 'clear', transparent: 'clear', klar: 'clear', durchsichtig: 'clear',
    white: 'white', weiss: 'white', 'weiß': 'white', black: 'black', schwarz: 'black',
    red: 'red', rot: 'red', blue: 'blue', blau: 'blue', yellow: 'yellow', gelb: 'yellow',
    green: 'green', 'grün': 'green', gruen: 'green', gold: 'gold', silver: 'silver', silber: 'silver'
  };

  function parseTapeText(raw) {
    const t = String(raw || '').replace(/[|_]/g, ' ');
    const res = { width: null, tapeColor: null, inkColor: null, code: null, source: [] };

    // 1) Modellcode
    const m = t.match(/TZ[A-Z]?\s*[-–—]?\s*([A-Z]{0,3})\s*(\d)(\d)(\d)(?!\d)/i);
    let codeW = null;
    if (m) {
      res.code = m[0].replace(/\s+/g, '');
      const tape = CODE_TAPE[+m[2]], w = CODE_WIDTH[+m[3]], ink = CODE_INK[+m[4]];
      if (tape) res.tapeColor = tape;
      if (ink) res.inkColor = ink;
      if (w) codeW = w;
      res.source.push('Code');
    }

    // 2) "BLACK ON YELLOW" / "SCHWARZ AUF GELB"
    const names = Object.keys(WORDS).join('|');
    const on = t.match(new RegExp(`\\b(${names})\\s+(?:ON|AUF)\\s+(${names})\\b`, 'i'));
    if (on) {
      res.inkColor = WORDS[on[1].toLowerCase()];
      res.tapeColor = WORDS[on[2].toLowerCase()];
      res.source.push('Text');
    } else {
      const ink = t.match(new RegExp(`\\b(${names})\\s+(?:INK|TEXT|SCHRIFT)\\b`, 'i'));
      if (ink && !res.inkColor) res.inkColor = WORDS[ink[1].toLowerCase()];
    }

    // 3) Breite in mm (bevorzugt), sonst Code, sonst Zoll
    let mmW = null;
    for (const mm of t.matchAll(/(\d{1,2}(?:[.,]5)?)\s*mm\b/gi)) {
      const v = parseFloat(mm[1].replace(',', '.'));
      if (WIDTHS.includes(v)) { mmW = v; break; }
    }
    if (mmW) { res.width = mmW; res.source.push('mm'); }
    else if (codeW) res.width = codeW;
    else {
      // Zoll-Angabe, auch wenn OCR das Zollzeichen verschluckt hat
      const inch = t.match(/(?:^|[^\d.,])(0[.,](?:14|23|35|47|70|94)|1[.,]4)\s*["”“'′]?(?![\d])/);
      if (inch) {
        const key = inch[1].replace(',', '.');
        if (INCH[key]) { res.width = INCH[key]; res.source.push('Zoll'); }
      }
    }
    return (res.width || res.tapeColor || res.inkColor) ? res : null;
  }

  let tessLoading = null;
  function loadTesseract() {
    if (root.Tesseract) return Promise.resolve();
    if (!tessLoading) tessLoading = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'vendor/tesseract.min.js';
      s.onload = ok; s.onerror = () => fail(new Error('OCR-Bibliothek konnte nicht geladen werden'));
      document.head.appendChild(s);
    });
    return tessLoading;
  }

  async function fileToCanvas(file, maxSide) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      bmp = await new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = URL.createObjectURL(file); });
    }
    const w0 = bmp.width, h0 = bmp.height, k = Math.min(1, maxSide / Math.max(w0, h0));
    const cv = document.createElement('canvas');
    cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k);
    const c = cv.getContext('2d'); c.drawImage(bmp, 0, 0, cv.width, cv.height);
    // Graustufen mit Kontrastdehnung
    const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data;
    let lo = 255, hi = 0; const g = new Uint8Array(d.length / 4);
    for (let i = 0; i < g.length; i++) { const v = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000; g[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < g.length; i++) { const v = Math.max(0, Math.min(255, (g[i] - lo) * 255 / span)); d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = v; }
    c.putImageData(img, 0, 0);
    return cv;
  }

  async function scanFile(file, onStatus) {
    const say = onStatus || (() => {});
    say('Bild wird vorbereitet …');
    const cv = await fileToCanvas(file, 1800);
    say('OCR wird geladen …');
    await loadTesseract();
    const abs = p => new URL(p, location.href).href;
    const worker = await root.Tesseract.createWorker('eng', 1, {
      workerPath: abs('vendor/worker.min.js'),
      corePath: abs('vendor/'),
      langPath: abs('vendor/lang'),
      logger: m => { if (m.status === 'recognizing text') say('Text wird erkannt … ' + Math.round(m.progress * 100) + ' %'); }
    });
    try {
      const { data } = await worker.recognize(cv);
      return { text: data.text, parsed: parseTapeText(data.text) };
    } finally { await worker.terminate(); }
  }

  root.EtikettScan = { parseTapeText, scanFile };
})(typeof window !== 'undefined' ? window : globalThis);
