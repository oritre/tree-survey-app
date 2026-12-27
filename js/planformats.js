// קבצי מדידה נוספים מלבד DWG: DXF (קורא משלנו), PDF (קווים מהשרטוט, או תמונה כשזו סריקה) ותמונות. DWF ו-DWFx: plandwf.js.
// DXF שומר את הקואורדינטות של המדידה. PDF ותמונה הם שרטוט על דף, בלי קואורדינטות: מכיילים אותם בשתי נקודות (planview).
(function (root) {
  'use strict';
  const D2R = Math.PI / 180;

  // ---------- DXF (טקסט) ----------
  function decodeText(bytes) {
    const u8 = new Uint8Array(bytes);
    let s = new TextDecoder('utf-8').decode(u8);
    // קבצים ישנים (לפני 2007) בקידוד של חלונות
    // הבתים 0x80-0x9F נשמרים כמו שהם: בשרטוטים ישנים אלה אותיות עבריות בקידוד DOS (Plan.decodeHeb)
    if (s.includes('\uFFFD')) {
      try {
        const td = new TextDecoder('windows-1255'), map = [];
        for (let b = 0; b < 256; b++) map[b] = b < 0x80 ? String.fromCharCode(b) : b < 0xA0 ? String.fromCharCode(b) : td.decode(new Uint8Array([b]));
        let o = '';
        for (let k = 0; k < u8.length; k += 8192) o += Array.from(u8.subarray(k, k + 8192), b => map[b]).join('');
        s = o;
      } catch (_) {}
    }
    return s;
  }
  function pairs(text) {
    const lines = text.split(/\r?\n/), out = [];
    for (let i = 0; i + 1 < lines.length; i += 2) out.push([parseInt(lines[i], 10), lines[i + 1].replace(/\s+$/, '')]);
    return out;
  }
  // DXF -> מבנה כמו של libredwg-web (entities, tables.BLOCK_RECORD, tables.LAYER), כדי להשתמש באותו Plan.extract
  function parseDxf(bytes) {
    if (/^AutoCAD Binary DXF/.test(new TextDecoder('latin1').decode(new Uint8Array(bytes).subarray(0, 22)))) throw new Error('DXF בינארי לא נתמך. שמור אותו כ-DXF רגיל (ASCII) או כ-DWG');
    const P = pairs(decodeText(bytes));
    const layers = [], blocks = [], entities = [], ltypes = [], styles = [], header = {};
    let i = 0;
    const num = v => parseFloat(v);
    // ישות אחת: אוסף הקודים עד הקוד 0 הבא
    function readEnt() {
      const type = P[i][1], g = [];
      i++;
      while (i < P.length && P[i][0] !== 0) { g.push(P[i]); i++; }
      return { type, g };
    }
    const get = (g, c, d) => { const x = g.find(p => p[0] === c); return x ? x[1] : d; };
    const getN = (g, c, d) => { const x = g.find(p => p[0] === c); return x ? num(x[1]) : d; };
    // שדות משותפים: שכבה, צבע, סוג קו
    function common(e) {
      const g = e.g, tc = get(g, 420, null);
      return { type: e.type, layer: get(g, 8, '0'), isVisible: getN(g, 60, 0) !== 1, handle: get(g, 5, ''),
        colorIndex: getN(g, 62, 256), color: tc != null ? (parseInt(tc, 10) & 0xFFFFFF) : undefined, lineType: get(g, 6, ''), lineTypeScale: getN(g, 48, 1) };
    }
    // טקסט / תכונה: [קוד יישור אנכי] שונה בין TEXT (73) ל-ATTRIB (74)
    const textOf = (g, vaCode) => ({ text: get(g, 1, ''), styleName: get(g, 7, ''), startPoint: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, endPoint: { x: getN(g, 11, 0), y: getN(g, 21, 0) },
      textHeight: getN(g, 40, 0), rotation: getN(g, 50, 0) * D2R, xScale: getN(g, 41, 1), halign: getN(g, 72, 0), valign: getN(g, vaCode, 0) });
    // מילוי: הקודים באים ברצף, ולכן קוראים אותם לפי הסדר
    function hatch(g, base) {
      let k = 0;
      const n = () => num(g[k++][1]);
      const out = Object.assign(base, { patternName: get(g, 2, ''), solidFill: getN(g, 70, 0), boundaryPaths: [], definitionLines: [] });
      while (k < g.length && g[k][0] !== 91) k++;
      if (k >= g.length) return out;
      const np = n();
      for (let pI = 0; pI < np && k < g.length; pI++) {
        while (k < g.length && g[k][0] !== 92) k++;
        if (k >= g.length) break;
        const flag = n(), bp = { boundaryPathTypeFlag: flag };
        if (flag & 2) {
          let hasB = 0, nv = 0; bp.vertices = []; bp.isClosed = true;
          while (k < g.length && g[k][0] !== 93) { if (g[k][0] === 72) hasB = num(g[k][1]); if (g[k][0] === 73) bp.isClosed = num(g[k][1]) !== 0; k++; }
          nv = n();
          for (let v = 0; v < nv && k < g.length; v++) {
            const vx = { x: 0, y: 0, bulge: 0 };
            if (g[k][0] === 10) vx.x = n(); if (k < g.length && g[k][0] === 20) vx.y = n(); if (hasB && k < g.length && g[k][0] === 42) vx.bulge = n();
            bp.vertices.push(vx);
          }
        } else {
          while (k < g.length && g[k][0] !== 93) k++;
          const ne = n(); bp.edges = [];
          for (let q = 0; q < ne && k < g.length; q++) {
            while (k < g.length && g[k][0] !== 72) k++;
            const t = n(), ed = { type: t };
            const rd = c => { while (k < g.length && g[k][0] !== c) k++; return n(); };
            if (t === 1) { ed.start = { x: rd(10), y: rd(20) }; ed.end = { x: rd(11), y: rd(21) }; }
            else if (t === 2) { ed.center = { x: rd(10), y: rd(20) }; ed.radius = rd(40); ed.startAngle = rd(50) * D2R; ed.endAngle = rd(51) * D2R; ed.isCCW = rd(73) !== 0; }
            else if (t === 3) { ed.center = { x: rd(10), y: rd(20) }; ed.end = { x: rd(11), y: rd(21) }; ed.lengthOfMinorAxis = rd(40); ed.startAngle = rd(50) * D2R; ed.endAngle = rd(51) * D2R; ed.isCCW = rd(73) !== 0; }
            else if (t === 4) {
              ed.controlPoints = [];
              while (k < g.length && g[k][0] !== 72 && g[k][0] !== 97 && g[k][0] !== 92 && g[k][0] !== 75) {
                if (g[k][0] === 10) { const x = n(); const y = k < g.length && g[k][0] === 20 ? n() : 0; ed.controlPoints.push({ x, y }); } else k++;
              }
            }
            bp.edges.push(ed);
          }
        }
        out.boundaryPaths.push(bp);
      }
      // קווי הדוגמה
      while (k < g.length && g[k][0] !== 78) k++;
      if (k < g.length) {
        const nl = n();
        for (let q = 0; q < nl && k < g.length; q++) {
          while (k < g.length && g[k][0] !== 53) k++;
          if (k >= g.length) break;
          const dl = { angle: n() * D2R, base: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, dashLengths: [] };
          if (g[k] && g[k][0] === 43) dl.base.x = n(); if (g[k] && g[k][0] === 44) dl.base.y = n();
          if (g[k] && g[k][0] === 45) dl.offset.x = n(); if (g[k] && g[k][0] === 46) dl.offset.y = n();
          const nd = g[k] && g[k][0] === 79 ? n() : 0;
          for (let d = 0; d < nd && k < g.length && g[k][0] === 49; d++) dl.dashLengths.push(n());
          out.definitionLines.push(dl);
        }
      }
      return out;
    }
    function toEnt(e, more) {
      const g = e.g, base = common(e);
      switch (e.type) {
        case 'LINE': return Object.assign(base, { startPoint: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, endPoint: { x: getN(g, 11, 0), y: getN(g, 21, 0) } });
        case 'LWPOLYLINE': {
          const v = [];
          for (const [c, val] of g) {
            if (c === 10) v.push({ x: num(val), y: 0, bulge: 0 });
            else if (c === 20 && v.length) v[v.length - 1].y = num(val);
            else if (c === 42 && v.length) v[v.length - 1].bulge = num(val);
          }
          return Object.assign(base, { flag: getN(g, 70, 0), vertices: v });
        }
        case 'POLYLINE': {
          const v = (more || []).filter(x => x.type === 'VERTEX').map(x => ({ x: getN(x.g, 10, 0), y: getN(x.g, 20, 0), bulge: getN(x.g, 42, 0) }));
          return Object.assign(base, { type: 'POLYLINE2D', flag: getN(g, 70, 0), vertices: v });
        }
        case 'CIRCLE': return Object.assign(base, { center: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, radius: getN(g, 40, 0) });
        case 'ARC': return Object.assign(base, { center: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, radius: getN(g, 40, 0), startAngle: getN(g, 50, 0) * D2R, endAngle: getN(g, 51, 0) * D2R });
        case 'ELLIPSE': return Object.assign(base, { center: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, majorAxisEndPoint: { x: getN(g, 11, 0), y: getN(g, 21, 0) }, axisRatio: getN(g, 40, 1), startAngle: getN(g, 41, 0), endAngle: getN(g, 42, Math.PI * 2) });
        case 'POINT': return Object.assign(base, { position: { x: getN(g, 10, 0), y: getN(g, 20, 0) } });
        case 'SOLID': case 'TRACE': return Object.assign(base, { corner1: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, corner2: { x: getN(g, 11, 0), y: getN(g, 21, 0) },
          corner3: { x: getN(g, 12, 0), y: getN(g, 22, 0) }, corner4: { x: getN(g, 13, getN(g, 12, 0)), y: getN(g, 23, getN(g, 22, 0)) } });
        case 'TEXT': return Object.assign(base, textOf(g, 73));
        case 'MTEXT': {
          // הטקסט מחולק לקודי 3 ובסוף קוד 1
          const parts = g.filter(p => p[0] === 3).map(p => p[1]).join('') + get(g, 1, '');
          const dx = getN(g, 11, null), dy = getN(g, 21, 0);
          return Object.assign(base, { text: parts, styleName: get(g, 7, ''), insertionPoint: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, textHeight: getN(g, 40, 0),
            attachmentPoint: getN(g, 71, 1), direction: dx != null ? { x: dx, y: dy } : null, rotation: getN(g, 50, 0) * D2R });
        }
        case 'HATCH': return hatch(g, base);
        case 'INSERT': return Object.assign(base, { name: get(g, 2, ''), insertionPoint: { x: getN(g, 10, 0), y: getN(g, 20, 0) }, xScale: getN(g, 41, 1), yScale: getN(g, 42, 1), rotation: getN(g, 50, 0) * D2R,
          attribs: (more || []).filter(x => x.type === 'ATTRIB').map(x => Object.assign(common(x), { tag: get(x.g, 2, ''), flags: getN(x.g, 70, 0), text: textOf(x.g, 74) })) });
        default: return null;
      }
    }
    // ישויות ברצף: POLYLINE עם VERTEX, ו-INSERT עם ATTRIB, עד SEQEND
    function readEntities(stop, into) {
      while (i < P.length && !(P[i][0] === 0 && stop.includes(P[i][1]))) {
        if (P[i][0] !== 0) { i++; continue; }
        const e = readEnt();
        let more = null;
        if ((e.type === 'POLYLINE') || (e.type === 'INSERT' && getN(e.g, 66, 0) === 1)) {
          more = [];
          while (i < P.length && P[i][0] === 0 && P[i][1] !== 'SEQEND' && (P[i][1] === 'VERTEX' || P[i][1] === 'ATTRIB')) more.push(readEnt());
          if (i < P.length && P[i][1] === 'SEQEND') readEnt();
        }
        const x = toEnt(e, more);
        if (x) into.push(x);
      }
    }
    while (i < P.length) {
      if (P[i][0] === 0 && P[i][1] === 'SECTION') {
        const name = (P[i + 1] || [])[1];
        i += 2;
        if (name === 'ENTITIES') readEntities(['ENDSEC'], entities);
        else if (name === 'HEADER') {
          while (i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC')) {
            if (P[i][0] === 9 && (P[i][1] === '$LTSCALE' || P[i][1] === '$CELTSCALE' || P[i][1] === '$INSUNITS') && P[i + 1]) header[P[i][1].slice(1)] = num(P[i + 1][1]);
            i++;
          }
        }
        else if (name === 'BLOCKS') {
          while (i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC')) {
            if (P[i][0] === 0 && P[i][1] === 'BLOCK') {
              const b = readEnt();
              const blk = { name: get(b.g, 2, ''), basePoint: { x: getN(b.g, 10, 0), y: getN(b.g, 20, 0) }, entities: [] };
              readEntities(['ENDBLK'], blk.entities);
              blocks.push(blk);
            } else i++;
          }
        } else if (name === 'TABLES') {
          while (i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC')) {
            if (P[i][0] === 0 && P[i][1] === 'LAYER') {
              const l = readEnt();
              const nm = get(l.g, 2, null), tc = get(l.g, 420, null);
              if (nm != null) layers.push({ name: nm, frozen: (getN(l.g, 70, 0) & 1) === 1, off: false, colorIndex: getN(l.g, 62, 7), lineType: get(l.g, 6, 'CONTINUOUS'),
                color: tc != null ? parseInt(tc, 10) & 0xFFFFFF : undefined });
            } else if (P[i][0] === 0 && P[i][1] === 'LTYPE') {
              const l = readEnt();
              ltypes.push({ name: get(l.g, 2, ''), pattern: l.g.filter(p => p[0] === 49).map(p => ({ elementLength: num(p[1]) })) });
            } else if (P[i][0] === 0 && P[i][1] === 'STYLE') {
              const l = readEnt();
              styles.push({ name: get(l.g, 2, ''), font: get(l.g, 3, '') });
            } else i++;
          }
        }
      } else i++;
    }
    return { entities, header, tables: { BLOCK_RECORD: { entries: blocks }, LAYER: { entries: layers }, LTYPE: { entries: ltypes }, STYLE: { entries: styles } } };
  }

  // ---------- חיתוך לחלון (Viewport של גיליון, אזור חיתוך של PDF) ----------
  // ori 1.259: בגיליון הגשה (DWF/DWFx/PDF) חלון התצוגה מראה רק חלק מהמודל; בלי חיתוך יצאו רשתות הקואורדינטות
  // של כל המודל על כל הדף (גם רשת אלכסונית מחלון מסובב). נקודות [x,y]; מצולע לא קמור -> המעטפת הקמורה שלו
  function hull(P) {
    const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let k = p.length - 1; k >= 0; k--) { const q = p[k]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); // נגד כיוון השעון
  }
  // poly = נקודות החלון; within = חלון קודם (חיתוך בתוך חיתוך: החיתוך המשותף)
  function makeClip(poly, within) {
    let P = hull(poly);
    if (within) P = within.fill(P) || [];
    if (P.length < 3) return { line: () => [], fill: () => null, inside: () => false, P, none: true };
    const m = P.length, N = P.map((a, k) => { const b = P[(k + 1) % m]; return [a[1] - b[1], b[0] - a[0], a]; }); // נורמל פנימה
    const side = (e, q) => e[0] * (q[0] - e[2][0]) + e[1] * (q[1] - e[2][1]);
    const inside = q => { for (const e of N) if (side(e, q) < -1e-9) return false; return true; };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const away = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of pts) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; } return c < x0 || a > x1 || d < y0 || b > y1; };
    // קו שבור -> החלקים שבתוך החלון
    function line(pts) {
      if (pts.every(inside)) return [pts];
      if (away(pts)) return [];
      const out = []; let cur = null;
      for (let k = 0; k + 1 < pts.length; k++) {
        const p = pts[k], q = pts[k + 1], dx = q[0] - p[0], dy = q[1] - p[1];
        let t0 = 0, t1 = 1;
        for (const e of N) {
          const num = side(e, p), den = e[0] * dx + e[1] * dy;
          if (Math.abs(den) < 1e-12) { if (num < 0) { t0 = 2; break; } continue; }
          const t = -num / den;
          if (den > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
          if (t0 > t1) break;
        }
        if (t0 > t1) { cur = null; continue; }
        const a = t0 > 0 ? [p[0] + dx * t0, p[1] + dy * t0] : p, b = t1 < 1 ? [p[0] + dx * t1, p[1] + dy * t1] : q;
        if (cur && t0 === 0) cur.push(b); else { cur = [a, b]; out.push(cur); }
        if (t1 < 1) cur = null;
      }
      return out;
    }
    // מצולע מלא -> החלק שבתוך החלון (Sutherland-Hodgman)
    function fill(pts) {
      if (pts.every(inside)) return pts;
      if (away(pts)) return null;
      let R = pts;
      for (const e of N) {
        const o = [];
        for (let k = 0; k < R.length; k++) {
          const p = R[k], q = R[(k + 1) % R.length], sp = side(e, p), sq = side(e, q);
          if (sp >= 0) o.push(p);
          if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
        }
        R = o; if (R.length < 3) return null;
      }
      return R;
    }
    return { line, fill, inside, P };
  }

  // ---------- גאומטריה של דף (PDF, DWFx) ----------
  // paths: מערכים של [x0,y0,x1,y1,...] במילימטרים על הדף, ציר y למעלה
  // שרטוט כבד (ori 1.258.1: "פיתוח - חתוך - מתוקן.pdf", 237 אלף קווים, רובם שבבים של אותיות ומילויים בגודל פחות מ-0.3 מ"מ על דף של 2 מטר)
  // הפיל את הטאבלט: מעל LITE נקודות לא שומרים קווים כפולים ושבבים זעירים (לא רואים אותם בשום הגדלה סבירה)
  const LITE = 300000;
  function paperLite(paths, w, h) {
    let n = 0;
    for (const p of paths) n += p.length;
    if (n <= LITE * 2) return paths;
    const tiny = Math.max(w, h) * 1.5e-4, seen = new Set(), out = [];
    for (const p of paths) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < p.length; k += 2) { if (p[k] < x0) x0 = p[k]; if (p[k] > x1) x1 = p[k]; if (p[k + 1] < y0) y0 = p[k + 1]; if (p[k + 1] > y1) y1 = p[k + 1]; }
      if (x1 - x0 < tiny && y1 - y0 < tiny) continue;
      const key = p.join(',');
      if (seen.has(key)) continue;
      seen.add(key); out.push(p);
    }
    return out;
  }
  function paperGeom(paths, w, h, extra) {
    const r2 = v => Math.round(v * 100) / 100;
    const P = [];
    let total = 0;
    for (const p of paths) {
      if (p.length < 4) continue;
      const flat = [];
      for (let k = 0; k < p.length; k++) flat.push(r2(p[k]));
      total += flat.length;
      if (total > 1200000) break; // שרטוט ענק: מספיק לסימון
      P.push(flat);
    }
    return Object.assign({ v: 1, crs: 'paper', ox: 0, oy: 0, view: [0, 0, r2(w), r2(h)], paths: paperLite(P, w, h), inserts: {}, treeBlock: '', upm: 4, lite: 1, clip: 1 }, extra || {});
  }

  // ---------- PDF ----------
  let pdfP = null;
  function loadPdfJs() {
    if (pdfP) return pdfP;
    const base = new URL('vendor/pdfjs/', root.location.href).href;
    pdfP = import(base + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; return m; })
      .catch(e => { pdfP = null; throw new Error('לא הצלחתי לטעון את קורא ה-PDF (צריך קליטה בפעם הראשונה): ' + e.message); });
    return pdfP;
  }
  const MM = 25.4 / 72;
  // שמות הדפים של PDF (רק כשיש יותר מדף אחד)
  async function pdfPages(bytes) {
    const pdfjs = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    try {
      const n = doc.numPages;
      if (n < 2) return [];
      // שמות מהסימניות כשיש (תוכנית הגשה: "קומת קרקע", "חזיתות"), אחרת "דף N"
      const names = Array.from({ length: n }, (_, i) => 'דף ' + (i + 1));
      try {
        const ol = await doc.getOutline();
        for (const it of ol || []) {
          let d = it.dest; if (typeof d === 'string') d = await doc.getDestination(d);
          if (d && d[0]) { const k = await doc.getPageIndex(d[0]); if (k >= 0 && k < n && it.title) names[k] = 'דף ' + (k + 1) + ' · ' + it.title.trim(); }
        }
      } catch (_) {}
      return names;
    } finally { doc.destroy(); }
  }
  async function parsePdf(bytes, pageNo) {
    const pdfjs = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    const page = await doc.getPage(Math.max(1, Math.min(doc.numPages, (pageNo | 0) + 1)));
    const vp = page.getViewport({ scale: 1 });
    const W = vp.width, H = vp.height;
    const ops = await page.getOperatorList();
    const O = pdfjs.OPS;
    // מטריצת הדף: ממערכת ה-PDF לנקודות על הדף המוצג (כולל סיבוב), ואז y למעלה ובמילימטרים
    const V = vp.transform; // [a,b,c,d,e,f] ל-y למטה
    const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    let ctm = [1, 0, 0, 1, 0, 0], clip = null;
    const stack = [];
    const paths = [];
    // 1.259: רק צורות שמצוירות (קו/מילוי), לא מסגרות חיתוך ("re W n" סביב כל אריח של תמונה יצרו רשת על כל הדף),
    // וכל צורה נחתכת לאזור החיתוך הנוכחי (חלון התצוגה של הגיליון)
    let pend = [];
    const PAINT = new Set([O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
    const toPts = f => { const q = []; for (let j = 0; j + 1 < f.length; j += 2) q.push([f[j], f[j + 1]]); return q; };
    const commit = () => {
      for (const f of pend) {
        if (!clip) { paths.push(f); continue; }
        for (const piece of clip.line(toPts(f))) if (piece.length > 1) paths.push(piece.flat());
      }
    };
    const pt = (x, y) => { const a = ctm, X = a[0] * x + a[2] * y + a[4], Y = a[1] * x + a[3] * y + a[5]; const sx = V[0] * X + V[2] * Y + V[4], sy = V[1] * X + V[3] * Y + V[5]; return [sx * MM, (H - sy) * MM]; };
    for (let k = 0; k < ops.fnArray.length; k++) {
      const fn = ops.fnArray[k], args = ops.argsArray[k];
      if (fn !== O.constructPath && fn !== O.clip && fn !== O.eoClip && pend.length) { if (PAINT.has(fn)) commit(); pend = []; }
      if (fn === O.save) stack.push([ctm, clip]);
      else if (fn === O.restore) [ctm, clip] = stack.pop() || [[1, 0, 0, 1, 0, 0], null];
      else if (fn === O.clip || fn === O.eoClip) { const pts = pend.flatMap(toPts); if (pts.length >= 3) clip = makeClip(pts, clip); }
      else if (fn === O.transform) ctm = mul(ctm, args);
      else if (fn === O.paintFormXObjectBegin) { stack.push([ctm, clip]); if (args[0]) ctm = mul(ctm, args[0]); }
      else if (fn === O.paintFormXObjectEnd) [ctm, clip] = stack.pop() || [[1, 0, 0, 1, 0, 0], null];
      else if (fn === O.constructPath) {
        const [pops, coords] = args;
        let c = 0, cur = null, start = null, last = null;
        const flush = () => { if (cur && cur.length >= 4) pend.push(cur); cur = null; };
        for (const op of pops) {
          if (op === O.moveTo) { flush(); last = start = [coords[c++], coords[c++]]; cur = pt(...last); }
          else if (op === O.lineTo) { last = [coords[c++], coords[c++]]; (cur = cur || pt(...start || last)).push(...pt(...last)); }
          else if (op === O.curveTo) {
            const p1 = [coords[c++], coords[c++]], p2 = [coords[c++], coords[c++]], p3 = [coords[c++], coords[c++]];
            cur = cur || pt(...(last || p1));
            const p0 = last || p1;
            for (let s = 1; s <= 8; s++) {
              const t = s / 8, u = 1 - t;
              cur.push(...pt(u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]));
            }
            last = p3;
          } else if (op === O.curveTo2 || op === O.curveTo3) { last = [coords[c + 2], coords[c + 3]]; c += 4; (cur = cur || pt(...last)).push(...pt(...last)); }
          else if (op === O.closePath) { if (cur && start) cur.push(...pt(...start)); last = start; }
          else if (op === O.rectangle) {
            flush();
            const x = coords[c++], y = coords[c++], w = coords[c++], h = coords[c++];
            pend.push([...pt(x, y), ...pt(x + w, y), ...pt(x + w, y + h), ...pt(x, y + h), ...pt(x, y)]);
          }
        }
        flush();
      }
    }
    const Wmm = W * MM, Hmm = H * MM;
    // תמונה של הדף, עם הצבעים והטקסט (שמות רחובות, מספרים) שלא נכנסים לקווים. הקווים מצוירים מעליה, חדים גם בזום עמוק.
    // סריקה (כמעט בלי קווים): רק התמונה
    // בטאבלט, דף כבד על קנבס גדול יוצא שחור כשאין זיכרון (ה-JPG של "פיתוח - חתוך - מתוקן" היה שחור כולו): מנסים שוב בחצי גודל,
    // ואם גם זה ריק, בלי תמונה (רק הקווים)
    let blob = null;
    for (let px = 4096; px >= 2048 && !blob; px /= 2) {
      const scale = Math.min(6, px / Math.max(W, H));
      const v2 = page.getViewport({ scale });
      const cv = document.createElement('canvas'); cv.width = Math.round(v2.width); cv.height = Math.round(v2.height);
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      try { await page.render({ canvasContext: cx, viewport: v2 }).promise; } catch (e) { console.warn('pdf page render', e); }
      if (!blankCanvas(cv)) blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
      cv.width = cv.height = 0;
    }
    if (!blob) return { geom: paperGeom(paths, Wmm, Hmm) };
    return { geom: paperGeom(paths.length < 20 ? [] : paths, Wmm, Hmm, { image: { w: Wmm, h: Hmm } }), image: blob };
  }

  // ori 1.261: "ה-PDF באיכות נמוכה, ב-MuPDF עולה נהדר". תמונת הדף היא 4096 פיקסלים לכל הדף (בדף של 2 מטר, 2 פיקסלים למ"מ),
  // אז בזום מציירים ב-pdf.js רק את המלבן שעל המסך ברזולוציה של המסך (ctx.raster ב-planview.js). המסמך נשאר פתוח כל עוד המסך פתוח
  async function pdfRaster(bytes, pageNo) {
    const pdfjs = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    const page = await doc.getPage(Math.max(1, Math.min(doc.numPages, (pageNo | 0) + 1)));
    const vp = page.getViewport({ scale: 1 }), W = vp.width, H = vp.height, Hmm = H * MM;
    let task = null;
    async function render(b, ppu, stale) {
      const w = Math.max(1, Math.round((b[2] - b[0]) * ppu)), h = Math.max(1, Math.round((b[3] - b[1]) * ppu));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h);
      const v = page.getViewport({ scale: ppu * MM, offsetX: -b[0] * ppu, offsetY: -(Hmm - b[3]) * ppu });
      if (task) try { task.cancel(); } catch (_) {}
      const my = task = page.render({ canvasContext: cx, viewport: v });
      try { await my.promise; }
      catch (e) { cv.width = cv.height = 0; if (e && /Cancel/i.test(e.name || '')) return null; throw e; }
      finally { if (task === my) task = null; }
      if ((stale && stale()) || blankCanvas(cv)) { cv.width = cv.height = 0; return null; }
      return cv;
    }
    return {
      box: [0, 0, W * MM, Hmm],
      basePpu: Math.min(6, 4096 / Math.max(W, H)) / MM, // תמונת הדף השמורה (parsePdf)
      render,
      close() { try { task && task.cancel(); } catch (_) {} doc.destroy(); },
    };
  }

  // קנבס ריק / שחור (הציור נכשל): דוגמים אותו בקטן ובודקים אם כל הנקודות כמעט באותו צבע
  function blankCanvas(cv) {
    try {
      const sm = document.createElement('canvas'); sm.width = 64; sm.height = 64;
      const c = sm.getContext('2d'); c.drawImage(cv, 0, 0, 64, 64);
      const d = c.getImageData(0, 0, 64, 64).data;
      let lo = 765, hi = 0;
      for (let k = 0; k < d.length; k += 4) { const v = d[k] + d[k + 1] + d[k + 2]; if (v < lo) lo = v; if (v > hi) hi = v; }
      return hi - lo < 12 || hi < 30; // אחיד, או שחור כולו
    } catch (_) { return false; }
  }
  // תמונה של דף שכבר נשמרה: ריקה / שחורה?
  async function blankImage(blob) {
    try {
      const bm = await createImageBitmap(blob, { resizeWidth: 64, resizeHeight: 64 });
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; cv.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close();
      return blankCanvas(cv);
    } catch (_) { return false; }
  }

  // ---------- תמונה ----------
  async function parseImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('התמונה לא נפתחה')); im.src = url; });
      // תמונה גדולה מאוד מוקטנת (זיכרון הטאבלט)
      const k = Math.min(1, 6000 / Math.max(img.naturalWidth, img.naturalHeight));
      let blob = file;
      if (k < 1) {
        const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88));
      }
      // יחידה = מ"מ בדף A3 לרוחב (בערך), כדי שהזום וגודל הנקודות יתאימו לשרטוט
      const w = 420, h = 420 * img.naturalHeight / img.naturalWidth;
      return { geom: paperGeom([], w, h, { image: { w, h } }), image: blob };
    } finally { URL.revokeObjectURL(url); }
  }

  root.PlanFormats = { parseDxf, parsePdf, pdfPages, parseImage, loadPdfJs, paperLite, blankImage, makeClip, pdfRaster };
})(typeof self !== 'undefined' ? self : globalThis);
