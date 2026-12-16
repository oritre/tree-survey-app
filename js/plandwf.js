// קובץ DWF (הישן, ePlot של AutoCAD/BricsCAD) כמדידה. החבילה היא ZIP (אחרי הכותרת "(DWF V06.00)") עם דף W2D (WHIP!) לכל גיליון.
// הדף נקרא לרשימת ישויות במבנה של libredwg (כמו ה-DXF ב-planformats.js), ו-Plan.extract עושה את השאר (צבעים, טקסטים, עצים).
// קואורדינטות: (Units) שבדף ממיר מהשרטוט ליחידות הלוגיות של הדף. מודל = קואורדינטות המדידה (רשת ישראל), גיליון במ"מ = שרטוט על דף.
// הפורמט: DWF Toolkit של Autodesk (whiptk, opcode_defs.h). קורא משלנו, בלי ספריות
(function (root) {
  'use strict';
  const latin1 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return s; };
  const xmlText = s => String(s || '').replace(/&#x([0-9a-f]+);/gi, (m, x) => String.fromCharCode(parseInt(x, 16))).replace(/&#(\d+);/g, (m, x) => String.fromCharCode(+x))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const attr = (tag, n) => { const m = new RegExp('\\s' + n + '="([^"]*)"').exec(tag); return m ? xmlText(m[1]) : ''; };

  // ---------- החבילה: גיליונות ----------
  // [{ title, w2d: Uint8Array | () => Promise<Uint8Array>, tf: [6] (מטריצת הדף במ"מ, מה-descriptor) }]
  async function sheets(bytes) {
    const u = new Uint8Array(bytes);
    const m = /^\(DWF V(\d\d)\.(\d\d)\)/.exec(latin1(u.subarray(0, 12)));
    if (!m) throw new Error('זה לא קובץ DWF');
    // DWF ישן (לפני 6): דף W2D אחד ישר אחרי הכותרת
    if (+m[1] < 6) return [{ title: '', w2d: async () => u.subarray(12) }];
    if (!root.JSZip) throw new Error('חסר JSZip');
    const zip = await root.JSZip.loadAsync(u); // המיקומים ב-ZIP כוללים את הכותרת
    const files = Object.keys(zip.files);
    const fileOf = href => { const n = href.replace(/\//g, '\\'), n2 = href.replace(/\\/g, '/'); return zip.file(href) || zip.file(n) || zip.file(n2) || zip.file(files.find(f => f.replace(/\\/g, '/').toLowerCase() === n2.toLowerCase()) || '\0'); };
    const out = [];
    const mf = zip.file('manifest.xml');
    if (mf) {
      const xml = await mf.async('string');
      for (const sm of xml.matchAll(/<dwf:Section\b([^>]*)>([\s\S]*?)<\/dwf:Section>/g)) {
        const g = /<dwf:Resource\b[^>]*role="2d streaming graphics"[^>]*>/.exec(sm[2]);
        const f = g && fileOf(attr(g[0], 'href'));
        if (!f) continue;
        const d = /<dwf:Resource\b[^>]*role="descriptor"[^>]*>/.exec(sm[2]), df = d && fileOf(attr(d[0], 'href'));
        out.push({ title: attr(sm[1], 'title') || '', w2d: () => f.async('uint8array'), desc: df ? () => df.async('string') : null });
      }
    }
    // בלי manifest: כל קובצי ה-W2D
    if (!out.length) for (const n of files.filter(n => /\.w2d$/i.test(n)).sort()) out.push({ title: n.replace(/^.*[\\/]/, ''), w2d: () => zip.file(n).async('uint8array') });
    if (!out.length) throw new Error('לא נמצא גיליון בקובץ ה-DWF (אולי הוא תלת-ממדי)');
    return out;
  }

  // ---------- W2D ----------
  // פלטת ברירת המחדל של WHIP (כשאין ColorMap בדף)
  const PAL = (() => {
    const s = '000000800000008000808000000080800080008080c0c0c0c0dcc0a6caf00000000000330000660000990000cc0000ff0033000033330033660033990033cc0033ff0066000066330066660066990066cc0066ff0099000099330099660099990099cc0099ff00cc0000cc3300cc6600cc9900cccc00ccff00ff0000ff3300ff6600ff9900ffcc00ffff3300003300333300663300993300cc3300ff3333003333333333663333993333cc3333ff3366003366333366663366993366cc3366ff3399003399333399663399993399cc3399ff33cc0033cc3333cc6633cc9933cccc33ccff33ff0033ff3333ff6633ff9933ffcc33ffff6600006600336600666600996600cc6600ff6633006633336633666633996633cc6633ff6666006666336666666666996666cc6666ff6699006699336699666699996699cc6699ff66cc0066cc3366cc6666cc9966cccc66ccff66ff0066ff3366ff6666ff9966ffcc66ffff9900009900339900669900999900cc9900ff9933009933339933669933999933cc9933ff9966009966339966669966999966cc9966ff9999009999339999669999999999cc9999ff99cc0099cc3399cc6699cc9999cccc99ccff99ff0099ff3399ff6699ff9999ffcc99ffffcc0000cc0033cc0066cc0099cc00cccc00ffcc3300cc3333cc3366cc3399cc33cccc33ffcc6600cc6633cc6666cc6699cc66cccc66ffcc9900cc9933cc9966cc9999cc99cccc99ffcccc00cccc33cccc66cccc99cccccccccccffccff00ccff33ccff66ccff99ccffccccffffff0000ff0033ff0066ff0099ff00ccff00ffff3300ff3333ff3366ff3399ff33ccff33ffff6600ff6633ff6666ff6699ff66ccff66ffff9900ff9933ff9966ff9999ff99ccff99ffffcc00ffcc33ffcc66ffcc99ffccccffccffffff00ffff33ffff66ffff99ffffccfffbf0a0a0a4808080ff000000ff00ffff000000ffff00ff00ffffffffff';
    const a = [];
    for (let i = 0; i + 6 <= s.length; i += 6) a.push(parseInt(s.slice(i, i + 6), 16));
    return a;
  })();

  // מפענח זרם W2D. כל ישות נכתבת ב-emit בקואורדינטות לוגיות (שלמים). מחזיר { units, rev }
  async function readW2d(u, emit) {
    let b = u, n = b.length, i = 0, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let cx = 0, cy = 0; // הנקודה הנוכחית: נקודות בינאריות הן הפרש ממנה
    const st = { col: 0, fill: false, vis: true, layer: '0', fh: 0, frot: 0, pal: PAL };
    const layers = new Map();
    let units = null, unitName = '', rev = 600;
    // חלון תצוגה (Viewport + Contour): מה שמחוץ לו לא מצויר בגיליון (1.259: רשתות קואורדינטות של כל המודל)
    let clip = null;
    const out = emit;
    emit = it => {
      if (!clip) return out(it);
      if (it.k === 'text') { if (clip.inside(it.p)) out(it); return; }
      if (it.k === 'circle') {
        const { c, r } = it;
        if (clip.inside([c[0] - r, c[1] - r]) && clip.inside([c[0] + r, c[1] + r]) && clip.inside([c[0] - r, c[1] + r]) && clip.inside([c[0] + r, c[1] - r])) return out(it);
        const p = []; for (let j = 0; j <= 72; j++) { const a = j * Math.PI / 36; p.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
        it = { k: it.fill ? 'fill' : 'line', p, col: it.col, layer: it.layer, closed: true };
      }
      const L = it.loops || [it.p];
      if (it.k === 'fill') {
        const loops = L.map(q => clip.fill(q)).filter(q => q && q.length >= 3);
        if (loops.length) out(Object.assign({}, it, it.loops ? { loops } : { p: loops[0] }));
        return;
      }
      for (const q of L) {
        const q2 = it.closed && q.length > 2 ? q.concat([q[0]]) : q;
        for (const piece of clip.line(q2)) out({ k: 'line', p: piece, col: it.col, layer: it.layer, closed: false });
      }
    };
    function viewport(e) {
      const m = /\(Contour\s+([-\d\s,]+)/.exec(e);
      if (!m) { clip = null; return; }
      const v = m[1].match(/-?\d+/g).map(Number), k = v[0], cnt = v.slice(1, 1 + k), pts = [];
      let o = 1 + k;
      for (let j = 0; j < cnt.length; j++) for (let q = 0; q < cnt[j]; q++, o += 2) if (o + 1 < v.length) pts.push([v[o], v[o + 1]]);
      clip = pts.length >= 3 && root.PlanFormats && PlanFormats.makeClip ? PlanFormats.makeClip(pts) : null;
    }
    const need = k => { if (i + k > n) throw new RangeError('eof'); };
    const u8 = () => { need(1); return b[i++]; };
    const i16 = () => { need(2); const v = dv.getInt16(i, true); i += 2; return v; };
    const u16 = () => { need(2); const v = dv.getUint16(i, true); i += 2; return v; };
    const i32 = () => { need(4); const v = dv.getInt32(i, true); i += 4; return v; };
    const u32 = () => { need(4); const v = dv.getUint32(i, true); i += 4; return v; };
    const count = () => { const c = u8(); return c ? c : 256 + u16(); };
    const p32 = () => { cx += i32(); cy += i32(); return [cx, cy]; };
    const p16 = () => { cx += i16(); cy += i16(); return [cx, cy]; };
    const pts = (k, f) => { const a = []; for (let j = 0; j < k; j++) a.push(f()); return a; };
    const ws = c => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;
    const skipWs = () => { while (i < n && ws(b[i])) i++; };
    // מספר / נקודה ב-ASCII (נקודות ASCII הן מוחלטות)
    const aInt = () => { skipWs(); let s = i; if (b[i] === 0x2b || b[i] === 0x2d) i++; while (i < n && b[i] >= 0x30 && b[i] <= 0x39) i++; return parseInt(latin1(b.subarray(s, i)), 10) || 0; };
    const aPt = () => { const x = aInt(); skipWs(); if (b[i] === 0x2c) i++; return [x, aInt()]; };
    // מחרוזת: '{' אורך + UTF-16, או במירכאות, או מילה
    function str() {
      skipWs();
      if (b[i] === 0x7b) { i++; const len = i32(); need(len * 2); let s = ''; for (let j = 0; j < len; j++) s += String.fromCharCode(dv.getUint16(i + j * 2, true)); i += len * 2; if (b[i] === 0x7d) i++; return s; }
      if (b[i] === 0x22 || b[i] === 0x27) { const q = b[i++], o = []; while (i < n && b[i] !== q) { if (b[i] === 0x5c) i++; o.push(b[i++]); } i++; return new TextDecoder('utf-8').decode(new Uint8Array(o)); }
      const s = i; while (i < n && !ws(b[i]) && b[i] !== 0x29) i++; return latin1(b.subarray(s, i));
    }
    const shape = (p, closed) => emit({ k: st.fill && closed !== false ? 'fill' : 'line', p, col: st.col, layer: st.layer, closed });
    function ell(c, a1, a2, s0, e0, tilt) {
      if (!st.vis) return;
      let s = s0, e = e0;
      if (e <= s) e += 0x10000;
      if (a1 === a2 && e - s >= 0x10000 && !tilt) { emit({ k: 'circle', c, r: a1, col: st.col, layer: st.layer, fill: st.fill }); return; }
      const t = tilt * Math.PI * 2 / 0x10000, ct = Math.cos(t), sn = Math.sin(t), segs = Math.max(8, Math.min(96, Math.ceil((e - s) / 0x10000 * 72))), p = [];
      for (let j = 0; j <= segs; j++) {
        const a = (s + (e - s) * j / segs) * Math.PI * 2 / 0x10000, x = Math.cos(a) * a1, y = Math.sin(a) * a2;
        p.push([c[0] + x * ct - y * sn, c[1] + x * sn + y * ct]);
      }
      shape(p, e - s >= 0x10000);
    }
    function text(p, s) { if (st.vis && s && s.trim()) emit({ k: 'text', p, s, h: st.fh, r: st.frot * Math.PI * 2 / 0x10000, col: st.col, layer: st.layer }); }
    const scoring = () => { const k = count() - 1; for (let j = 0; j < k; j++) count(); };
    // ביטוי ASCII בסוגריים: (שם ...). מחזיר את הטקסט כולו
    function balanced() {
      const s = i; let d = 0, q = 0;
      while (i < n) {
        const c = b[i++];
        if (q) { if (c === 0x5c) i++; else if (c === q) q = 0; }
        else if (c === 0x27 || c === 0x22) q = c;
        else if (c === 0x7b && i + 4 <= n) { i += 4 + 2 * Math.max(0, dv.getInt32(i, true)); if (b[i] === 0x7d) i++; } // מחרוזת בינארית בתוך הביטוי (שמות בעברית)
        else if (c === 0x28) d++;
        else if (c === 0x29 && --d <= 0) break;
      }
      return latin1(b.subarray(s, i));
    }
    const nums = s => (s.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || []).map(Number);
    function ascii() {
      const start = i, e = balanced(), name = (/^\(\s*([A-Za-z_0-9]+)/.exec(e) || [])[1] || '';
      switch (name) {
        case 'W2D': case 'DWF': { const m = /V(\d+)\.(\d+)/.exec(e); if (m) rev = +m[1] * 100 + +m[2]; break; }
        case 'Units': if (!units) { const m = /^\(Units\s+('[^']*'|\S+)/.exec(e), v = nums(e.slice(m ? m[0].length : 6)); unitName = m ? m[1].replace(/'/g, '') : ''; if (v.length >= 16) units = [v[0], v[1], v[4], v[5], v[12], v[13]]; } break;
        case 'Layer': { i = start + 6; const num = aInt(); skipWs(); let nm = ''; if (b[i] !== 0x29) nm = str(); i = start; balanced(); if (nm) layers.set(num, nm); st.layer = layers.get(num) || st.layer; break; }
        case 'Color': { const v = nums(e.slice(6)); if (v.length >= 3) st.col = (v[0] << 16) | (v[1] << 8) | v[2]; else if (v.length) st.col = st.pal[v[0]] || 0; break; }
        case 'ColorMap': { const v = nums(e.slice(9)), k = v[0] | 0, pal = []; for (let j = 0; j < k && 1 + j * 3 + 2 < v.length; j++) pal.push((v[1 + j * 3] << 16) | (v[2 + j * 3] << 8) | v[3 + j * 3]); if (pal.length) st.pal = pal; break; }
        case 'Font': { const h = /\(Height\s+(-?\d+)/.exec(e), r = /\(Rotation\s+(-?\d+)/.exec(e); if (h) st.fh = Math.abs(+h[1]); if (r) st.frot = +r[1]; break; }
        case 'Viewport': viewport(e); break;
        case 'EndOfDWF': i = n; break;
        default: break; // מטא-דאטה, Viewport, LineStyle, תמונות וכו': לא צריך לקווים
      }
    }
    // '{' גודל(4) קוד(2) ... '}': הגודל כולל את הקוד ואת הסוגר
    async function extBin() {
      const size = u32(), op = u16();
      if (op === 0x0011) {
        // דחיסת zlib: מכאן עד הסוף דחוס
        const rest = await inflate(b.subarray(i));
        b = rest; n = b.length; i = 0; dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
        return;
      }
      if (op === 0x0010 || op === 0x0123) throw new Error('דחיסת LZ ישנה ב-DWF לא נתמכת. שמור מחדש כ-DWF 6 או DWFx');
      if (op === 0x0001) { // ColorMap בינארי: ספירה + RGBA
        const k = u8() || 256, pal = []; for (let j = 0; j < k; j++) { pal.push((b[i] << 16) | (b[i + 1] << 8) | b[i + 2]); i += 4; } st.pal = pal; if (b[i] === 0x7d) i++; return;
      }
      i += size - 2;
    }
    while (true) {
      skipWs();
      if (i >= n) break;
      const op = b[i++];
      try {
        switch (op) {
          case 0x28: i--; ascii(); break;
          case 0x7b: await extBin(); break;
          case 0x7d: case 0x00: break;
          case 0x03: st.col = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2]; i += 4; break; // RGBA
          case 0x63: st.col = st.pal[u8()] || 0; break; // 'c'
          case 0x43: st.col = st.pal[aInt()] || 0; break; // 'C'
          case 0x06: { // גופן
            const f = u16();
            if (f & 0x001) str(); if (f & 0x002) i++; if (f & 0x004) i++; if (f & 0x008) i++; if (f & 0x010) i++;
            if (f & 0x020) st.fh = Math.abs(i32()); if (f & 0x040) st.frot = u16();
            if (f & 0x080) i += 2; if (f & 0x100) i += 2; if (f & 0x200) i += 2; if (f & 0x400) i += 4;
            break;
          }
          case 0x0c: if (st.vis) shape([p16(), p16()], false); else { p16(); p16(); } break;
          case 0x6c: if (st.vis) shape([p32(), p32()], false); else { p32(); p32(); } break; // 'l'
          case 0x4c: { const a = aPt(), c = aPt(); if (st.vis) shape([a, c], false); break; } // 'L'
          case 0x10: { const p = pts(count(), p16); if (st.vis) shape(p); break; }
          case 0x70: { const p = pts(count(), p32); if (st.vis) shape(p); break; } // 'p'
          case 0x50: { const p = pts(aInt(), aPt); if (st.vis) shape(p); break; } // 'P'
          case 0x12: { const c = p16(), r = u16(); ell(c, r, r, 0, 0x10000, 0); break; }
          case 0x72: { const c = p32(), r = u32(); ell(c, r, r, 0, 0x10000, 0); break; } // 'r'
          case 0x52: { const c = aPt(), r = aInt(); ell(c, r, r, 0, 0x10000, 0); break; } // 'R'
          case 0x92: { const c = p32(), r = u32(), s = u16(), e = u16(); ell(c, r, r, s, e, 0); break; } // קשת
          case 0x65: { const c = p32(), a1 = u32(), a2 = u32(), s = u16(), e = u16(), t = u16(); ell(c, a1, a2, s, e, t); break; } // 'e'
          case 0x45: { const c = aPt(), a = aPt(); ell(c, a[0], a[1], 0, 0x10000, 0); break; } // 'E'
          case 0x14: case 0x74: case 0x54: { // משולשים רצופים
            const p = op === 0x14 ? pts(count(), p16) : op === 0x74 ? pts(count(), p32) : pts(aInt(), aPt);
            if (st.vis) for (let j = 0; j + 2 < p.length; j++) emit({ k: 'fill', p: [p[j], p[j + 1], p[j + 2]], col: st.col, layer: st.layer });
            break;
          }
          case 0x07: case 0x67: { // משולשים בגוונים: נקודה + RGBA
            const k = count(), p = [];
            for (let j = 0; j < k; j++) { p.push(op === 0x07 ? p16() : p32()); i += 4; }
            if (st.vis) for (let j = 0; j + 2 < p.length; j++) emit({ k: 'fill', p: [p[j], p[j + 1], p[j + 2]], col: st.col, layer: st.layer });
            break;
          }
          case 0x11: case 0x71: { // קו בגוונים
            const k = count(), p = [];
            for (let j = 0; j < k; j++) { p.push(op === 0x11 ? p16() : p32()); i += 4; }
            if (st.vis) shape(p, false);
            break;
          }
          case 0x0b: case 0x6b: { // קבוצת קווי מתאר (מילוי עם חורים)
            const k = count(), cs = pts(k, count), all = pts(cs.reduce((a, v) => a + v, 0), op === 0x0b ? p16 : p32);
            if (st.vis) { let o = 0; const loops = cs.map(c => { const L = all.slice(o, o + c); o += c; return L; }); emit({ k: st.fill ? 'fill' : 'line', loops, col: st.col, layer: st.layer, closed: true }); }
            break;
          }
          case 0x18: { // טקסט מלא: נקודה, מחרוזת, קו עליון/תחתון, מסגרת (4 נקודות), שמור
            const p = p32(), s = str(); scoring(); scoring(); pts(4, p32);
            if (rev >= 600 && i < n) scoring();
            text(p, s); break;
          }
          case 0x78: { const p = p32(); text(p, str()); break; } // 'x'
          case 0x4f: cx = i32(); cy = i32(); break; // 'O' נקודת מוצא
          case 0x46: st.fill = true; break; case 0x66: st.fill = false; break;
          case 0x56: st.vis = true; break; case 0x76: st.vis = false; break;
          case 0x17: i32(); break; // עובי קו
          case 0xac: { const k = count(); st.layer = layers.get(k) || st.layer; break; }
          case 0xcc: count(); break; // סוג קו
          case 0x4e: i32(); break; case 0x6e: i16(); break; case 0x0e: break; // צומת אובייקט
          case 0x47: aInt(); break; case 0x53: aInt(); break; case 0x73: i32(); break; // מאקרו: אינדקס, קנה מידה
          case 0x8d: pts(count(), p16); break; case 0x6d: pts(count(), p32); break; case 0x4d: pts(aInt(), aPt); break; // ציור מאקרו (סמלים)
          case 0x87: u16(); break;
          default: throw new Error('קוד לא מוכר 0x' + op.toString(16) + ' ב-' + (i - 1));
        }
      } catch (e) {
        if (e instanceof RangeError) break; // הקובץ נגמר באמצע: מה שנקרא נשאר
        throw e;
      }
    }
    return { units, unitName, rev };
  }
  async function inflate(u) {
    const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter();
    w.write(u).catch(() => {}); w.close().catch(() => {});
    const r = ds.readable.getReader(), parts = [];
    let len = 0;
    try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); len += value.length; } } catch (_) { /* זבל אחרי סוף הדחיסה */ }
    const o = new Uint8Array(len); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; }
    return o;
  }

  // גיליון -> מבנה כמו של libredwg (entities, tables), ומה סוג הקואורדינטות
  async function sheetDb(sh) {
    const ents = [];
    const raw = [];
    const info = await readW2d(await sh.w2d(), e => raw.push(e));
    // מטריצה מהשרטוט ללוגי: L = [x*a + y*c + e, x*b + y*d + f]. הופכים אותה
    let M = info.units, kind = 'model';
    if (!M || !(M[0] * M[3] - M[1] * M[2])) {
      // בלי Units: הדף במ"מ לפי ה-descriptor (transform של המשאב הגרפי, 4x4 לפי שורות)
      M = null;
      const d = sh.desc ? await sh.desc() : '';
      const t = /role="2d streaming graphics"[^>]*\stransform="([^"]+)"/.exec(d) || /\stransform="([^"]+)"[^>]*role="2d streaming graphics"/.exec(d);
      if (t) { const v = t[1].trim().split(/\s+/).map(Number); if (v.length >= 16 && v[0]) { const a = v[0], b = v[1], c = v[4], dd = v[5], det = a * dd - b * c; M = [dd / det, -b / det, -c / det, a / det, -(v[12] * dd - v[13] * c) / det, -(v[13] * a - v[12] * b) / det]; } }
      kind = 'paper';
    } else if (/mill|^mm$/i.test(info.unitName)) kind = 'paper';
    else if (/inch/i.test(info.unitName)) { kind = 'paper'; M = M.map((v, j) => j < 4 ? v / 25.4 : v); }
    const [a, b, c, d, e, f] = M || [1, 0, 0, 1, 0, 0], det = a * d - b * c;
    const T = q => { const x = q[0] - e, y = q[1] - f; return { x: (x * d - y * c) / det, y: (y * a - x * b) / det }; };
    const sc = Math.sqrt(Math.abs(det)) || 1;
    for (const r of raw) {
      const base = { layer: r.layer || '0', colorIndex: r.col === 0xffffff ? 7 : 1, color: r.col === 0xffffff ? undefined : r.col };
      if (r.col === 0xffffff) base.colorIndex = 7;
      if (r.k === 'line') {
        for (const L of r.loops || [r.p]) if (L.length > 1) ents.push(Object.assign({ type: 'LWPOLYLINE', vertices: L.map(T), flag: r.closed && r.loops ? 1 : 0 }, base));
      } else if (r.k === 'fill') {
        const loops = (r.loops || [r.p]).filter(L => L.length >= 3);
        if (loops.length) ents.push(Object.assign({ type: 'HATCH', solidFill: 1, patternName: 'SOLID', boundaryPaths: loops.map(L => ({ vertices: L.map(T) })) }, base));
      } else if (r.k === 'circle') {
        const cc = T(r.c), rr = r.r / sc;
        if (r.fill) ents.push(Object.assign({ type: 'HATCH', solidFill: 1, patternName: 'SOLID', boundaryPaths: [{ vertices: Array.from({ length: 24 }, (_, j) => ({ x: cc.x + rr * Math.cos(j * Math.PI / 12), y: cc.y + rr * Math.sin(j * Math.PI / 12) })) }] }, base));
        ents.push(Object.assign({ type: 'CIRCLE', center: cc, radius: rr }, base));
      } else if (r.k === 'text') {
        ents.push(Object.assign({ type: 'TEXT', text: r.s, styleName: 'DWF', startPoint: T(r.p), textHeight: (r.h || 0) / sc || 1, rotation: r.r + Math.atan2(-b, d), xScale: 1, halign: 0, valign: 0 }, base));
      }
    }
    // טקסט ב-DWF שמור לפי הסדר הלוגי (Unicode), כמו גופן TrueType
    return { kind, db: { entities: ents, tables: { STYLE: { entries: [{ name: 'DWF', font: 'arial.ttf' }] }, LAYER: { entries: [] }, BLOCK_RECORD: { entries: [] } }, header: {} } };
  }

  // ---------- DWFx (XPS) ----------
  // כל דף (FixedPage) הוא גיליון. הקווים בקואורדינטות של הדף (1/96 אינץ', y למטה). ה-descriptor של הגיליון ממיר מהיחידות הלוגיות
  // של W2D למ"מ בדף, וקובץ ההרחבה (W2X) שומר את ה-Units: כך חוזרים לקואורדינטות של השרטוט (רשת ישראל), כמו ב-DWF
  const U96 = 25.4 / 96;
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const inv = m => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
  const app = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const parseM = v => { const a = String(v || '').split(/[\s,]+/).filter(Boolean).map(Number); return a.length === 6 && a.every(isFinite) ? a : null; };
  // מטריצת 4x4 (לפי שורות, כמו ב-DWF) -> [a,b,c,d,e,f]
  const m44 = v => { const a = String(v || '').trim().split(/[\s,]+/).map(Number); return a.length >= 16 && a[0] ? [a[0], a[1], a[4], a[5], a[12], a[13]] : null; };
  const colOf = v => { const m = /^#([0-9a-f]{2})?([0-9a-f]{6})$/i.exec(String(v || '').trim()); return m ? parseInt(m[2], 16) : null; };

  async function xsheets(bytes) {
    if (!root.JSZip) throw new Error('חסר JSZip');
    const zip = await root.JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files);
    const norm = (dir, src) => (src.startsWith('/') ? src.slice(1) : dir + src).split('/').reduce((a, x) => (x === '..' ? a.pop() : x && x !== '.' && a.push(x), a), []).join('/');
    let list = [];
    for (const fd of names.filter(n => /\.fdoc$/i.test(n)).sort()) {
      const x = await zip.file(fd).async('string'), dir = fd.replace(/[^/]*$/, '');
      for (const m of x.matchAll(/<PageContent\b[^>]*\sSource="([^"]+)"/g)) list.push(norm(dir, xmlText(m[1])));
    }
    if (!list.length) list = names.filter(n => /\.fpage$/i.test(n)).sort();
    list = list.filter(n => zip.file(n));
    if (!list.length) throw new Error('לא נמצא דף בקובץ ה-DWFx');
    const out = [];
    for (const fp of list) {
      const dir = fp.replace(/[^/]*$/, ''), de = zip.file(dir + 'descriptor.xml');
      const desc = de ? await de.async('string') : '';
      const pg = /<ePlot:Page\b[^>]*>/.exec(desc);
      out.push({ fpage: fp, title: pg ? attr(pg[0], 'name') : '', desc, zip, dir, norm });
    }
    return out;
  }

  // נתוני Path (מיני-שפה של XPS, כמו SVG) -> רשימת קווים [[x,y]...] וסגור/פתוח
  function pathData(d, T, out) {
    const tk = String(d).match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
    let i = 0, cmd = 'M', x = 0, y = 0, sx = 0, sy = 0, cur = null, closed = false, px = 0, py = 0;
    const num = () => parseFloat(tk[i++]);
    const isNum = () => i < tk.length && !/^[A-Za-z]$/.test(tk[i]);
    const flush = () => { if (cur && cur.length > 1) out.push({ p: cur, closed }); cur = null; closed = false; };
    const to = (nx, ny) => { (cur = cur || [T(x, y)]).push(T(nx, ny)); x = nx; y = ny; };
    while (i < tk.length) {
      if (/^[A-Za-z]$/.test(tk[i])) { cmd = tk[i++]; if (cmd === 'F') { i++; continue; } if (cmd === 'Z' || cmd === 'z') { if (cur) { cur.push(T(sx, sy)); closed = true; } x = sx; y = sy; flush(); continue; } }
      else if (!isNum()) { i++; continue; }
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'M') { flush(); x = num() + ox; y = num() + oy; sx = x; sy = y; cur = [T(x, y)]; cmd = rel ? 'l' : 'L'; }
      else if (C === 'L') to(num() + ox, num() + oy);
      else if (C === 'H') to(num() + ox, y);
      else if (C === 'V') to(x, num() + oy);
      else if (C === 'C' || C === 'S' || C === 'Q' || C === 'T') {
        const k = C === 'C' ? 6 : C === 'T' ? 2 : 4, a = []; for (let j = 0; j < k; j++) a.push(num() + (j % 2 ? oy : ox));
        const ex = a[k - 2], ey = a[k - 1], x0 = x, y0 = y;
        const c1 = C === 'C' ? [a[0], a[1]] : C === 'S' ? [2 * x0 - px, 2 * y0 - py] : C === 'Q' ? [a[0], a[1]] : [2 * x0 - px, 2 * y0 - py];
        const c2 = C === 'C' ? [a[2], a[3]] : C === 'S' ? [a[0], a[1]] : c1;
        for (let s = 1; s <= 8; s++) { const t = s / 8, u = 1 - t; to(u * u * u * x0 + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * ex, u * u * u * y0 + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * ey); }
        px = c2[0]; py = c2[1]; continue;
      } else if (C === 'A') {
        let rx = Math.abs(num()), ry = Math.abs(num()); const rot = num() * Math.PI / 180, large = num(), sweep = num(), ex = num() + ox, ey = num() + oy;
        // קשת לפי נקודות קצה (כמו SVG) -> נקודות
        const cs = Math.cos(rot), sn = Math.sin(rot), dx = (x - ex) / 2, dy = (y - ey) / 2, x1 = cs * dx + sn * dy, y1 = -sn * dx + cs * dy;
        if (!rx || !ry) { to(ex, ey); continue; }
        const lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
        const sg = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
        const cxp = sg * rx * y1 / ry, cyp = -sg * ry * x1 / rx, cx = cs * cxp - sn * cyp + (x + ex) / 2, cy = sn * cxp + cs * cyp + (y + ey) / 2;
        const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        const t1 = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry); let dt = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
        if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
        const n = Math.max(2, Math.ceil(Math.abs(dt) / (Math.PI / 18)));
        for (let s = 1; s <= n; s++) { const t = t1 + dt * s / n; if (s === n) to(ex, ey); else to(cx + rx * Math.cos(t) * cs - ry * Math.sin(t) * sn, cy + rx * Math.cos(t) * sn + ry * Math.sin(t) * cs); }
      } else i++;
      px = x; py = y;
    }
    flush();
  }

  async function xsheetDb(sh) {
    const xml = await sh.zip.file(sh.fpage).async('string');
    const fp = /<FixedPage\b[^>]*>/.exec(xml), H = fp ? parseFloat(attr(fp[0], 'Height')) || 0 : 0;
    // דף -> מ"מ (y למעלה) -> לוגי של W2D -> השרטוט
    let A = [U96, 0, 0, -U96, 0, H * U96], kind = 'paper';
    const gr = /<ePlot:GraphicResource\b[^>]*role="2d streaming graphics"[^>]*>/.exec(sh.desc);
    const D = gr && m44(attr(gr[0], 'transform'));
    const ex = /<ePlot:Resource\b[^>]*role="2d graphics extension"[^>]*>/.exec(sh.desc);
    let Un = null;
    if (D && ex) {
      const f = sh.zip.file(sh.norm(sh.dir, attr(ex[0], 'href')));
      if (f) { const w = await f.async('string'), um = /<Units\b[^>]*>/.exec(w.slice(0, 20000)); Un = um && m44(attr(um[0], 'Transform')); }
    }
    if (D && Un) { A = mul(inv(Un), mul(inv(D), A)); kind = 'model'; }
    const ents = [], stack = [], raw = [], tiles = [];
    // מברשות תמונה (ImageBrush) מהמילונים: אריחי תמונה שמוטמעת בגיליון (1.261: מוצגים לפי הזום, ב-raster)
    const brushes = new Map();
    const addBrushes = (txt, dir) => {
      for (const m of txt.matchAll(/<ImageBrush\b[^>]*>/g)) {
        const a = m[0], key = attr(a, 'x:Key'), src = attr(a, 'ImageSource');
        if (key && src && !src.startsWith('{')) brushes.set(key, { src: sh.norm(dir, src), bt: parseM(attr(a, 'Transform')) || [1, 0, 0, 1, 0, 0], vp: (attr(a, 'Viewport') || '').split(/[\s,]+/).map(Number) });
      }
    };
    addBrushes(xml.slice(0, 200000), sh.dir);
    for (const m of xml.slice(0, 200000).matchAll(/<ResourceDictionary\b[^>]*\sSource="([^"]+)"/g)) {
      const fn = sh.norm(sh.dir, xmlText(m[1])), f = sh.zip.file(fn);
      if (f) addBrushes(await f.async('string'), fn.replace(/[^/]*$/, ''));
    }
    let M = [1, 0, 0, 1, 0, 0], fig = null, C = null; // C = אזור החיתוך הנוכחי (Clip של Canvas = חלון תצוגה), בקואורדינטות הסופיות
    const PF = root.PlanFormats;
    // Clip="M ..." -> חיתוך בתוך החיתוך הנוכחי (משאב {StaticResource} לא נתמך: בלי חיתוך)
    const clipOf = (at, Mi, C0) => {
      const d = attr(at, 'Clip');
      if (!d || d.startsWith('{') || !PF || !PF.makeClip) return C0;
      const segs = [], pts = [];
      pathData(d, (x, y) => { const q = app(Mi, x, y); return app(A, q[0], q[1]); }, segs);
      for (const sg of segs) pts.push(...sg.p);
      return pts.length >= 3 ? PF.makeClip(pts, C0) : C0;
    };
    const base = c => ({ layer: '0', colorIndex: c == null || c === 0xffffff ? 7 : 1, color: c == null || c === 0xffffff ? undefined : c });
    for (const m of xml.matchAll(/<(\/?)([A-Za-z.]+)\b([^>]*?)(\/?)>/g)) {
      const [, close, tag, at, self] = m;
      if (close) {
        if (tag === 'PathFigure' && fig && fig.pd) { pathData(fig.pd + (fig.closed ? ' Z' : ''), fig.T, fig.segs); fig.pd = null; }
        if (tag === 'Canvas' || tag === 'Path') [M, C] = stack.pop() || [[1, 0, 0, 1, 0, 0], null];
        if (tag === 'Path' && fig) { if (!fig.skip) raw.push(fig); fig = null; }
        continue;
      }
      const rt = parseM(attr(at, 'RenderTransform')), Mi = rt ? mul(M, rt) : M;
      if (tag === 'Canvas') { if (!self) { stack.push([M, C]); C = clipOf(at, Mi, C); M = Mi; } continue; }
      if (tag === 'Path') {
        const d = attr(at, 'Data'), st = colOf(attr(at, 'Stroke')), fl = colOf(attr(at, 'Fill'));
        const T = (x, y) => { const q = app(Mi, x, y); return app(A, q[0], q[1]); };
        // מילוי במשאב ({StaticResource Rn} = אריח של תמונה, ImageBrush) בלי קו: לא מציירים את המסגרת שלו (1.259: מאות אריחים יצרו רשת על כל הדף)
        if (st == null && /^\s*\{/.test(attr(at, 'Fill') || '')) {
          const k = /StaticResource\s+([^}\s]+)/.exec(attr(at, 'Fill')), b = k && brushes.get(k[1]);
          if (b && b.vp.length === 4 && b.vp[2] > 0 && b.vp[3] > 0) {
            // פינות האריח (שמאל-למעלה, ימין-למעלה, שמאל-למטה של התמונה) בקואורדינטות של השרטוט
            // TileMode=Tile: המברשת חוזרת במחזור של אריח, ולפעמים ההזזה שלה היא אריח אחד מחוץ לצורה (באקספו: אריח למטה).
            // מזיזים את ראשית המברשת במספר שלם של מחזורים כך שתכסה את הצורה עצמה
            const bt = b.bt.slice(), [vx, vy, vw, vh] = b.vp, sg = [];
            pathData(attr(at, 'Data') || '', (x, y) => [x, y], sg);
            const pts = sg.flatMap(q => q.p);
            if (pts.length && !bt[1] && !bt[2]) {
              const px0 = Math.min(...pts.map(q => q[0])), py0 = Math.min(...pts.map(q => q[1]));
              const pw = bt[0] * vw, ph = bt[3] * vh, ox = bt[0] * vx + bt[4], oy = bt[3] * vy + bt[5];
              const lx = Math.min(ox, ox + pw), ly = Math.min(oy, oy + ph);
              if (pw) bt[4] += Math.round((px0 - lx) / Math.abs(pw)) * Math.abs(pw);
              if (ph) bt[5] += Math.round((py0 - ly) / Math.abs(ph)) * Math.abs(ph);
            }
            const Tt = (x, y) => { const q = app(bt, x, y), r = app(Mi, q[0], q[1]); return app(A, r[0], r[1]); };
            tiles.push({ src: b.src, p: [Tt(vx, vy), Tt(vx + vw, vy), Tt(vx, vy + vh)] });
          }
          if (!self) { stack.push([M, C]); M = Mi; fig = { skip: true, segs: [], T: (x, y) => [x, y] }; }
          continue;
        }
        const it = { segs: [], st, fl, T, clip: clipOf(at, Mi, C) };
        if (d && !d.startsWith('{')) pathData(d, T, it.segs);
        if (self) raw.push(it); else { stack.push([M, C]); M = Mi; fig = it; }
        continue;
      }
      // צורה בתוך Path.Data: PathFigure עם קטעים (נקודות קצה; קשת = קו ישר)
      if (fig && tag === 'PathFigure') { fig.pd = 'M ' + (attr(at, 'StartPoint') || '0,0'); fig.closed = attr(at, 'IsClosed') === 'true'; continue; }
      if (fig && fig.pd && /Segment$/.test(tag)) { const pts = attr(at, 'Points') || attr(at, 'Point'); if (pts) fig.pd += ' L ' + pts.trim().split(/\s+/).join(' L '); continue; }
      if (tag === 'Glyphs') {
        const s = attr(at, 'UnicodeString'), em = parseFloat(attr(at, 'FontRenderingEmSize')) || 0;
        if (!s || !s.trim() || !em) continue;
        const ox = parseFloat(attr(at, 'OriginX')) || 0, oy = parseFloat(attr(at, 'OriginY')) || 0;
        const T = (x, y) => { const q = app(Mi, x, y); return app(A, q[0], q[1]); };
        const p0 = T(ox, oy), p1 = T(ox + em, oy), p2 = T(ox, oy - em);
        if (C && !C.inside(p0)) continue;
        const h = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) * 0.72;
        ents.push(Object.assign({ type: 'TEXT', text: s, styleName: 'DWF', startPoint: { x: p0[0], y: p0[1] }, textHeight: h, rotation: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), xScale: 1, halign: 0, valign: 0 }, base(colOf(attr(at, 'Fill')))));
      }
    }
    for (const it of raw) {
      if (it.clip) { // חיתוך לחלון התצוגה
        const K = it.clip, fillOnly = it.fl != null && it.st == null;
        it.segs = fillOnly ? it.segs.map(s => ({ p: K.fill(s.p) })).filter(s => s.p && s.p.length >= 3)
          : it.segs.flatMap(s => K.line(s.p).map(p => ({ p })));
      }
      if (!it.segs.length) continue;
      if (it.fl != null && it.st == null) {
        const loops = it.segs.filter(s => s.p.length >= 3);
        if (loops.length) ents.push(Object.assign({ type: 'HATCH', solidFill: 1, patternName: 'SOLID', boundaryPaths: loops.map(s => ({ vertices: s.p.map(q => ({ x: q[0], y: q[1] })) })) }, base(it.fl)));
        continue;
      }
      for (const s of it.segs) ents.push(Object.assign({ type: 'LWPOLYLINE', vertices: s.p.map(q => ({ x: q[0], y: q[1] })), flag: 0 }, base(it.st != null ? it.st : it.fl)));
    }
    return { kind, tiles, db: { entities: ents, tables: { STYLE: { entries: [{ name: 'DWF', font: 'arial.ttf' }] }, LAYER: { entries: [] }, BLOCK_RECORD: { entries: [] } }, header: {} } };
  }

  // DWF / DWFx -> { db, kind, title, count } של הדף page (0 = הראשון). db במבנה של libredwg, ל-Plan.extract
  const isX = u => u[0] === 0x50 && u[1] === 0x4b; // DWFx הוא ZIP רגיל, DWF מתחיל ב-"(DWF V"
  async function parse(bytes, page) {
    const u = new Uint8Array(bytes), x = isX(u);
    const list = x ? await xsheets(u) : await sheets(u);
    const sh = list[Math.max(0, Math.min(list.length - 1, page | 0))];
    const r = x ? await xsheetDb(sh) : await sheetDb(sh);
    if (!r.db.entities.length) throw new Error('לא נמצאו קווים בגיליון');
    return Object.assign(r, { title: sh.title, count: list.length });
  }
  async function pages(bytes) {
    const u = new Uint8Array(bytes);
    return (isX(u) ? await xsheets(u) : await sheets(u)).map((s, i) => s.title || 'דף ' + (i + 1));
  }

  // אריחי התמונה של גיליון DWFx (g.tiles), מצוירים לפי הזום במסך המדידה (ctx.raster ב-planview.js).
  // התמונות נקראות מהקובץ המקורי ששמור במכשיר, רק האריחים שבמלבן המבוקש
  async function raster(bytes, tiles) {
    if (!root.JSZip) throw new Error('חסר JSZip');
    const zip = await root.JSZip.loadAsync(bytes);
    const T = tiles.map(t => { const xs = [t.p[0][0], t.p[1][0], t.p[2][0], t.p[1][0] + t.p[2][0] - t.p[0][0]], ys = [t.p[0][1], t.p[1][1], t.p[2][1], t.p[1][1] + t.p[2][1] - t.p[0][1]]; return Object.assign({ b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }, t); });
    const box = [Math.min(...T.map(t => t.b[0])), Math.min(...T.map(t => t.b[1])), Math.max(...T.map(t => t.b[2])), Math.max(...T.map(t => t.b[3]))];
    // b = [x0,y0,x1,y1] בשרטוט, ppu = פיקסלים ליחידה. הפיקסל (0,0) של הקנבס = (x0, y1)
    async function render(b, ppu, stale) {
      const w = Math.max(1, Math.round((b[2] - b[0]) * ppu)), h = Math.max(1, Math.round((b[3] - b[1]) * ppu));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const cx = cv.getContext('2d');
      let n = 0;
      for (const t of T) {
        if (t.b[2] < b[0] || t.b[0] > b[2] || t.b[3] < b[1] || t.b[1] > b[3]) continue;
        if (stale && stale()) return null;
        const f = zip.file(t.src); if (!f) continue;
        const P = t.p.map(q => [(q[0] - b[0]) * ppu, (b[3] - q[1]) * ppu]);
        // אריח שיוצא קטן על המסך: מפענחים אותו כבר בגודל הקטן (פחות זיכרון)
        const sw = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), shh = Math.hypot(P[2][0] - P[0][0], P[2][1] - P[0][1]);
        let bm;
        try { bm = await createImageBitmap(await f.async('blob'), sw < 600 && shh < 600 ? { resizeWidth: Math.max(1, Math.ceil(sw)), resizeHeight: Math.max(1, Math.ceil(shh)), resizeQuality: 'medium' } : undefined); }
        catch (e) { continue; }
        const iw = bm.width, ih = bm.height;
        cx.setTransform((P[1][0] - P[0][0]) / iw, (P[1][1] - P[0][1]) / iw, (P[2][0] - P[0][0]) / ih, (P[2][1] - P[0][1]) / ih, P[0][0], P[0][1]);
        cx.drawImage(bm, 0, 0); bm.close && bm.close(); n++;
      }
      return n ? cv : null;
    }
    return { box, basePpu: 0, render, close() {} };
  }

  root.PlanDwf = { parse, pages, readW2d, raster };
})(typeof self !== 'undefined' ? self : globalThis);
