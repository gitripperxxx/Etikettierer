// Erzeugt ein PDF mit einer Seite; das Bild füllt die Seite. Schwarz-Weiß, verlustfrei (Flate).
(function (root) {
  const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };

  async function deflate(u8) {
    const cs = new CompressionStream('deflate'); // zlib-Format, wie /FlateDecode es erwartet
    const stream = new Blob([u8]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // gray: Uint8Array (w*h, 0 = schwarz, 255 = weiß)
  async function buildPdfFromGray(gray, w, h, wMm, hMm) {
    let data = gray, filter = '';
    try { data = await deflate(gray); filter = '/Filter /FlateDecode '; } catch (e) { /* unkomprimiert */ }
    const pw = (wMm * 72 / 25.4).toFixed(2), ph = (hMm * 72 / 25.4).toFixed(2);
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    const parts = [], offs = []; let pos = 0;
    const push = u8 => { parts.push(u8); pos += u8.length; };
    const obj = (n, body) => { offs[n] = pos; push(enc(`${n} 0 obj\n${body}\nendobj\n`)); };
    push(enc('%PDF-1.4\n'));
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
    obj(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    offs[5] = pos;
    push(enc(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8 ${filter}/Length ${data.length} >>\nstream\n`));
    push(data);
    push(enc('\nendstream\nendobj\n'));
    const xref = pos;
    let x = 'xref\n0 6\n0000000000 65535 f \n';
    for (let i = 1; i <= 5; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    x += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    push(enc(x));
    const out = new Uint8Array(pos); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  async function buildPdf(canvas, wMm, hMm) {
    const w = canvas.width, h = canvas.height;
    const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) {
      const lum = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000;
      gray[i] = lum < 160 ? 0 : 255; // hart schwarz/weiß, passend für Thermodruck
    }
    return buildPdfFromGray(gray, w, h, wMm, hMm);
  }

  root.EtikettPdf = { buildPdf, buildPdfFromGray };
})(typeof window !== 'undefined' ? window : globalThis);
