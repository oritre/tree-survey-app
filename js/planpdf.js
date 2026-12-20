// הפקת PDF של המדידה (מסך המדידה ⋯ > "הפקת PDF"): השרטוט, העצים בצבע הייעוד והמספרים כקווים וטקסט וקטוריים
// (חדים בכל זום בטלפון ובמחשב), מעל תצלום אוויר מאריחי המפה. גיליונות A3/A4 בקנה מידה קבוע רק איפה שיש עצים,
// עמוד מפתח עם כל הגיליונות, ובכל גיליון חץ צפון, סרגל קנה מידה, מקרא ומפת מיקום קטנה.
// העמודים נבנים ב-HTML (הטקסט העברי דרך PdfVec.fromHtml), והמפה עצמה נכתבת ל-PDF ב-onPage.
(function (root) {
  'use strict';
  const PAPER = { A3: [420, 297], A4: [297, 210] };
  const SCALES = [250, 500, 750, 1000, 2000];
  const MY = '#e0e0e0';                       // עץ בלי ייעוד (אפור בהיר: הכחול של המסך דומה מדי ל"לא נדרש ברישיון")
  const SURV = '#00b8d4';                     // עץ של המודד שלא סומן
    const NICE = [1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 15000, 20000, 25000, 50000, 100000];

  const hex = c => { const n = parseInt(String(c).replace('#', ''), 16); return { r: (n >> 16 & 255) / 255, g: (n >> 8 & 255) / 255, b: (n & 255) / 255 }; };
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- אריחי תצלום האוויר ----------
  const SRC = {
    google: { url: (x, y, z) => `https://mt${(x + y) % 4}.google.com/vt/lyrs=y&hl=iw&x=${x}&y=${y}&z=${z}`, max: 20, by: '© Google' },
    gmap: { url: (x, y, z) => `https://mt${(x + y) % 4}.google.com/vt/lyrs=m&hl=iw&x=${x}&y=${y}&z=${z}`, max: 20, by: '© Google' },
    esri: { url: (x, y, z) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, max: 19, by: '© Esri, Vantor' },
    bing: { url: (x, y, z) => { let q = ''; for (let i = z; i > 0; i--) { const m = 1 << (i - 1); q += ((x & m) ? 1 : 0) + ((y & m) ? 2 : 0); } return `https://ecn.t${(x + y) % 4}.tiles.virtualearth.net/tiles/a${q}.jpeg?g=1`; }, max: 19, by: '© Microsoft' },
  };
  // שם שכבת המפה שנבחרה באפליקציה -> מקור האריחים (שכבת העירייה: Esri, כי אריחי ירושלים ברשת ישראל)
  function srcOf(layer) {
    const n = String(layer || '');
    if (/Esri|עירייה/.test(n)) return 'esri';
    if (/Bing/.test(n)) return 'bing';
    if (/גוגל – מפה/.test(n)) return 'gmap';
    return 'google';
  }
  const lon2x = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z;
  const lat2y = (lat, z) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
  const x2lon = (x, z) => x / (256 * 2 ** z) * 360 - 180;
  const y2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / (256 * 2 ** z); return 180 / Math.PI * Math.atan(Math.sinh(n)); };

  async function tileBytes(url) {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error('tile ' + res.status);
    const b = new Uint8Array(await res.arrayBuffer());
    if (b.length < 100) throw new Error('empty tile');
    if (b[0] === 0x89 && b[1] === 0x50) return { png: b };
    if (b[0] === 0xFF && b[1] === 0xD8) return { jpg: b };
    const bmp = await createImageBitmap(new Blob([b]));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    return { jpg: new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85))).arrayBuffer()) };
  }

  // ---------- גיליונות ----------
  // מלבנים בגודל המסגרת (במטרים) שמכסים את כל הנקודות, בכמה שפחות גיליונות: כל פעם הנקודה שעוד לא מכוסה
  // והקרובה ביותר לגיליון הקודם (בהתחלה: הקצה של המדידה), ומבין 9 מיקומים של הגיליון סביבה זה שמכסה הכי הרבה.
  // כך הגיליונות הולכים לאורך קו ארוך (קו מים של 7 ק"מ) בסדר, וגם קבוצות עצים מפוזרות מקבלות גיליון כל אחת
  function tile(pts, wM, hM) {
    if (!pts.length) return [];
    // אזור רחב (משתלה, מגרש): רשת קבועה יוצאת מסודרת יותר ולפעמים בפחות גיליונות. לוקחים את מה שיוצא פחות
    const a = chain(pts, wM, hM), b = grid(pts, wM, hM);
    return b.length <= a.length ? b : a;
  }
  // רשת: תאים בגודל הגיליון פחות השוליים, רק תאים שיש בהם נקודות, שורה אחרי שורה (נחש)
  function grid(pts, wM, hM) {
    const m = Math.min(wM, hM) * 0.07, cw = wM - 2 * m, ch = hM - 2 * m;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const nx = Math.max(1, Math.ceil((x1 - x0) / cw)), ny = Math.max(1, Math.ceil((y1 - y0) / ch));
    const gx = (x0 + x1) / 2 - nx * cw / 2, gy = (y0 + y1) / 2 - ny * ch / 2;
    const cnt = new Map();
    for (const [x, y] of pts) { const i = Math.min(nx - 1, Math.floor((x - gx) / cw)), j = Math.min(ny - 1, Math.floor((y - gy) / ch)); const k = j * nx + i; cnt.set(k, (cnt.get(k) || 0) + 1); }
    const out = [];
    for (let j = ny - 1; j >= 0; j--) {
      const row = [];
      for (let i = 0; i < nx; i++) if (cnt.has(j * nx + i)) row.push({ cx: gx + (i + 0.5) * cw, cy: gy + (j + 0.5) * ch, n: cnt.get(j * nx + i) });
      out.push(...((ny - 1 - j) % 2 ? row.reverse() : row));
    }
    return out;
  }
  function chain(pts, wM, hM) {
    const m = Math.min(wM, hM) * 0.07;            // שוליים פנימיים, כדי שהמספרים לא ייחתכו בקצה
    const n = pts.length, left = new Uint8Array(n);
    let mx = 0, my = 0;
    for (const [x, y] of pts) { mx += x / n; my += y / n; }
    let p = 0, far = -1;
    for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i][0] - mx, pts[i][1] - my); if (d > far) { far = d; p = i; } }
    const out = [];
    let rest = n;
    while (rest > 0) {
      const [px, py] = pts[p];
      let best = null;
      for (const fx of [m, wM / 2, wM - m]) for (const fy of [m, hM / 2, hM - m]) {
        const x0 = px - fx, y0 = py - fy, x1 = x0 + wM, y1 = y0 + hM;
        let c = 0;
        for (let i = 0; i < n; i++) if (!left[i]) { const q = pts[i]; if (q[0] >= x0 + m && q[0] <= x1 - m && q[1] >= y0 + m && q[1] <= y1 - m) c++; }
        if (!best || c > best.c) best = { c, x0, y0 };
      }
      // הנקודות שבגיליון: ממרכזים את הגיליון עליהן כשהן נכנסות (נראה טוב יותר, ולא מאבדים אף אחת)
      let a = Infinity, b = Infinity, e = -Infinity, f = -Infinity;
      const inS = [];
      for (let i = 0; i < n; i++) if (!left[i]) { const q = pts[i]; if (q[0] >= best.x0 + m && q[0] <= best.x0 + wM - m && q[1] >= best.y0 + m && q[1] <= best.y0 + hM - m) { inS.push(i); a = Math.min(a, q[0]); e = Math.max(e, q[0]); b = Math.min(b, q[1]); f = Math.max(f, q[1]); } }
      if (!inS.length) inS.push(p), a = e = px, b = f = py;
      const cx = (a + e) / 2, cy = (b + f) / 2;
      for (const i of inS) left[i] = 1;
      rest -= inS.length;
      out.push({ cx, cy, n: inS.length });
      // הבא: הנקודה הקרובה ביותר שעוד לא מכוסה
      let bd = Infinity;
      for (let i = 0; i < n; i++) if (!left[i]) { const d = Math.hypot(pts[i][0] - cx, pts[i][1] - cy); if (d < bd) { bd = d; p = i; } }
    }
    return out;
  }

  // מסגרת המפה בעמוד (מ"מ): מימין רצועת פרטים
  function frameOf(paper) {
    const [W, H] = PAPER[paper];
    const m = 8, side = paper === 'A3' ? 68 : 58, gap = 4;
    return { W, H, m, side, x: m, y: m, w: W - 2 * m - side - gap, h: H - 2 * m };
  }

  // ---------- מספרי העצים: מקום פנוי ליד העץ, ואם צפוף אז רחוק יותר עם קו מוביל ----------
  function placeLabels(items, frame, fs) {
    const cell = 20, grid = new Map(), key = (i, j) => i * 100003 + j;
    const add = b => { for (let i = Math.floor(b.x / cell); i <= Math.floor((b.x + b.w) / cell); i++) for (let j = Math.floor(b.y / cell); j <= Math.floor((b.y + b.h) / cell); j++) { const k = key(i, j); let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(b); } };
    const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const cost = b => {
      let o = 0; const seen = new Set();
      for (let i = Math.floor(b.x / cell); i <= Math.floor((b.x + b.w) / cell); i++) for (let j = Math.floor(b.y / cell); j <= Math.floor((b.y + b.h) / cell); j++) {
        for (const q of grid.get(key(i, j)) || []) if (!seen.has(q)) { seen.add(q); o += over(b, q); }
      }
      // מחוץ למסגרת: נחתך, ולכן יקר
      if (b.x < frame.x || b.y < frame.y || b.x + b.w > frame.x + frame.w || b.y + b.h > frame.y + frame.h) o += b.w * b.h * 4;
      return o;
    };
    for (const it of items) add({ x: it.x - it.r, y: it.y - it.r, w: it.r * 2, h: it.r * 2 });
    const DIRS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const ANG = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8);
    for (const it of items) {
      if (!it.txt) continue;
      const w = it.tw + fs * 0.5, hh = fs * 1.25;
      let best = null;
      const tryBox = (b, lead) => { const o = cost(b) + (lead ? 0.5 : 0); if (!best || o < best.o) best = { b, o, lead }; return !o; };
      // צמוד לנקודה
      for (const [dx, dy] of DIRS) {
        const d = it.r + 0.6, f = dx && dy ? 0.75 : 1;
        const x = dx > 0 ? it.x + d * f : dx < 0 ? it.x - d * f - w : it.x - w / 2;
        const y = dy > 0 ? it.y + d * f : dy < 0 ? it.y - d * f - hh : it.y - hh / 2;
        if (tryBox({ x, y, w, h: hh }, false)) break;
      }
      // רחוק יותר, עם קו מוביל
      if (best.o) for (const R of [it.r + fs * 1.6, it.r + fs * 2.8, it.r + fs * 4.2, it.r + fs * 6]) {
        let ok = false;
        for (const a of ANG) { const cx = it.x + Math.cos(a) * R, cy = it.y + Math.sin(a) * R; if (tryBox({ x: cx - w / 2, y: cy - hh / 2, w, h: hh }, true)) { ok = true; break; } }
        if (ok) break;
      }
      add(best.b);
      it.lab = best;
    }
  }

  // הנקודות שהפלט צריך לכסות (במטרים): העצים המסומנים והתחומים, ואם אין אז עצי המודד או כל המדידה
  function pointsOf(o) {
    const { s, g } = o, upm = o.upm || 1;
    let pts = s.trees.filter(t => t.px != null && t.py != null && !t.ref).map(t => [t.px / upm, t.py / upm]);
    for (const p of (s.planPolys || []).filter(p => !p.ref && p.pts && p.pts.length >= 3)) for (const q of p.pts) pts.push([q[0] / upm, q[1] / upm]);
    if (!pts.length) pts = (o.surveyor || []).map(t => [t.x / upm, t.y / upm]);
    if (!pts.length) { const v = root.Plan.workView(g) || g.view; pts = [[(v[0] + g.ox) / upm, (v[1] + g.oy) / upm], [(v[2] + g.ox) / upm, (v[3] + g.oy) / upm]]; }
    return pts;
  }
  // דף בגודל חופשי (מ"מ) למפה ברוחב w ובגובה h, עם רצועת הפרטים מימין
  function freeFrame(w, h) {
    // בדף גדול גם רצועת הפרטים גדלה (zoom), כדי שתהיה קריאה כשרואים את כל הדף במסך
    const zf = Math.min(4, Math.max(1, Math.max(w, h) / 350));
    const m = 8 * zf, side = 68 * zf, gap = 4 * zf;
    w = Math.max(w, 150); h = Math.max(h, 190 * zf);
    return { W: w + 2 * m + side + gap, H: h + 2 * m, m, side, x: m, y: m, w, h, zf };
  }
  const MAX_MM = 4000; // דף PDF עד 5 מטר (מגבלה של Acrobat), עם מרווח
  // העמודים: 'view' = דף אחד של מה שרואים במסך, 'one' = דף אחד לכל העצים, 'sheets' = גיליונות A3/A4 להדפסה.
  // בדף אחד הגודל נקבע לבד: פרטים כמו בקנה מידה 1:500 (מספר עץ בגובה 2 מ"מ), והדף גדל לפי האזור.
  // רק כשהאזור ארוך מ-2 ק"מ (דף של יותר מ-4 מטר) עוברים לקנה מידה גדול יותר
  function layout(o) {
    const upm = o.upm || 1;
    if (o.mode === 'sheets') {
      const fr = frameOf(o.paper);
      const wM = fr.w * o.scale / 1000, hM = fr.h * o.scale / 1000;
      const sheets = tile(pointsOf(o), wM, hM);
      sheets.forEach((q, i) => Object.assign(q, { n: i + 1, x0: q.cx - wM / 2, y0: q.cy - hM / 2, x1: q.cx + wM / 2, y1: q.cy + hM / 2, scale: o.scale, fr }));
      if (sheets.length < 2) return { pages: sheets, sheets };
      // עמוד מפתח: כל הגיליונות במסגרת אחת, בקנה מידה עגול
      const bx0 = Math.min(...sheets.map(q => q.x0)), by0 = Math.min(...sheets.map(q => q.y0)), bx1 = Math.max(...sheets.map(q => q.x1)), by1 = Math.max(...sheets.map(q => q.y1));
      const need = Math.max((bx1 - bx0) * 1000 / (fr.w * 0.96), (by1 - by0) * 1000 / (fr.h * 0.96));
      const sc = NICE.find(x => x >= need) || Math.ceil(need / 10000) * 10000;
      const kw = fr.w * sc / 1000, kh = fr.h * sc / 1000, cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
      const key = { cx, cy, scale: sc, key: true, fr, x0: cx - kw / 2, y0: cy - kh / 2, x1: cx + kw / 2, y1: cy + kh / 2 };
      return { pages: [key, ...sheets], sheets };
    }
    let b;
    if (o.mode === 'view' && o.view) b = o.view.map(v => v / upm);
    else {
      const pts = pointsOf(o);
      b = [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
      const pad = Math.max(8, 0.05 * Math.max(b[2] - b[0], b[3] - b[1]));
      b = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
    }
    const bw = Math.max(1, b[2] - b[0]), bh = Math.max(1, b[3] - b[1]);
    let scale = 500;
    while (Math.max(bw, bh) * 1000 / scale > MAX_MM) scale = NICE.find(x => x > scale) || scale * 2;
    const fr = freeFrame(bw * 1000 / scale, bh * 1000 / scale);
    const wM = fr.w * scale / 1000, hM = fr.h * scale / 1000, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const q = { n: 1, cx, cy, scale, fr, x0: cx - wM / 2, y0: cy - hM / 2, x1: cx + wM / 2, y1: cy + hM / 2 };
    return { pages: [q], sheets: [q] };
  }
  // רמת הזום של אריחי התצלום לעמוד: מספיק לקנה המידה (באיכות גבוהה: כפול), ולא יותר מ-900 אריחים בעמוד
  function zoomOf(o, q, src) {
    const upm = o.upm || 1;
    const mpp = q.scale * (o.sharp ? 0.00025 : 0.0005);
    const lat0 = root.Plan.toLL(q.cx * upm, q.cy * upm)[0], cos = Math.cos(lat0 * Math.PI / 180);
    let z = Math.max(10, Math.min(src.max, Math.floor(Math.log2(156543.03 * cos / mpp))));
    const count = z => { const tm = 256 * 156543.03 * cos / 2 ** z; return (Math.ceil((q.x1 - q.x0) / tm) + 1) * (Math.ceil((q.y1 - q.y0) / tm) + 1); };
    while (z > 12 && count(z) > 900) z--;
    const d = o.sharp ? detailOf(o, q, src, z) : null;
    return { z, tiles: count(z) + (d ? d.list.length : 0), d };
  }
  // ori (1.264): אזור גדול (קו ארוך של כמה ק"מ) יוצא בקנה מידה 1:4000 ומעלה, והתצלום ברקע ברזולוציה של 2 מ' לפיקסל.
  // לכן סביב השרטוט עצמו (קווים, עצים, תחומים) מורידים אריחים חדים (עד 25 ס"מ לפיקסל) מעל התצלום הכללי,
  // ובשאר הדף נשאר התצלום הכללי. עד 800 אריחים חדים (בערך 20 MB); אם השרטוט רחב מזה, רמה אחת פחות כל פעם
  const DETAIL_MAX = 800;
  function detailOf(o, q, src, zb) {
    const upm = o.upm || 1, g = o.g || {}, hid = o.hidIdx || new Uint8Array(0);
    // מטרים ברשת ישראל -> פיקסל במפה בזום 0 (קירוב לינארי לפי שלוש פינות הדף: מספיק, כי מוסיפים שוליים של אריח)
    const ll = (x, y) => root.Plan.toLL(x * upm, y * upm);
    const A = ll(q.x0, q.y0), B = ll(q.x1, q.y0), C = ll(q.x0, q.y1);
    const px = c => [lon2x(c[1], 0), lat2y(c[0], 0)];
    const a = px(A), b = px(B), c = px(C), w = q.x1 - q.x0 || 1, hh = q.y1 - q.y0 || 1;
    const ux = (b[0] - a[0]) / w, uy = (b[1] - a[1]) / w, vx = (c[0] - a[0]) / hh, vy = (c[1] - a[1]) / hh;
    const in0 = (x, y) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1;
    const cos = Math.cos(A[0] * Math.PI / 180);
    for (let z = Math.min(src.max, 19); z > zb; z--) {
      const k = 2 ** z / 256, tm = 256 * 156543.03 * cos / 2 ** z, step = tm / 3;
      const set = new Set();
      let over = false;
      const mark = (x, y) => {
        if (!in0(x, y)) return;
        const dx = x - q.x0, dy = y - q.y0;
        const tx = Math.floor((a[0] + dx * ux + dy * vx) * k), ty = Math.floor((a[1] + dx * uy + dy * vy) * k);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) set.add((tx + i) + ',' + (ty + j));
        if (set.size > DETAIL_MAX) over = true;
      };
      const seg = (x0, y0, x1, y1) => {
        const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step);
        for (let i = 0; i <= n && !over; i++) mark(x0 + (x1 - x0) * i / (n || 1), y0 + (y1 - y0) * i / (n || 1));
      };
      (g.paths || []).forEach((p, i) => {
        if (over || (g.pl && hid[g.pl[i]])) return;
        for (let kk = 0; kk + 1 < p.length && !over; kk += 2) {
          const x = (p[kk] + g.ox) / upm, y = (p[kk + 1] + g.oy) / upm;
          if (kk + 3 < p.length) seg(x, y, (p[kk + 2] + g.ox) / upm, (p[kk + 3] + g.oy) / upm); else mark(x, y);
        }
      });
      for (const t of (o.s && o.s.trees) || []) if (!over && t.px != null && t.py != null && !t.ref) mark(t.px / upm, t.py / upm);
      for (const t of o.surveyor || []) if (!over) mark(t.x / upm, t.y / upm);
      for (const pl of (o.s && o.s.planPolys) || []) if (!over && !pl.ref && pl.pts) pl.pts.forEach((v, i) => { const u = pl.pts[(i + 1) % pl.pts.length]; seg(v[0] / upm, v[1] / upm, u[0] / upm, u[1] / upm); });
      if (!over && set.size) return { z, list: [...set].map(s => s.split(',').map(Number)) };
    }
    return null;
  }
  // לפני ההפקה: כמה עמודים, גודל הדף והערכה של גודל הקובץ
  function estimate(o) {
    const { pages, sheets } = layout(o);
    let tiles = 0;
    if (o.aerial && o.itm) { const src = SRC[srcOf(o.layer)]; for (const q of pages) tiles += zoomOf(o, q, src).tiles; }
    const fr = pages[pages.length - 1].fr;
    return { pages: pages.length, sheets: sheets.length, W: fr.W, H: fr.H, scale: pages[pages.length - 1].scale, mb: tiles * 0.028 + pages.length * 0.25 };
  }

  // ---------- בניית ה-PDF ----------
  // o: { s, g, title, mode: 'view'|'one'|'sheets', view:[x0,y0,x1,y1], paper, scale (sheets), aerial, sharp, layer, hidIdx, mono, effSt, surveyor, itm, upm, onProgress }
  async function build(o) {
    const { s, g } = o;
    await root.PdfVec.loadLibs();
    const P = root.PDFLib;
    const upm = o.upm || 1;
    const trees = root.Core.sortTrees(s.trees.filter(t => t.px != null && t.py != null && !t.ref));
    const linked = new Set(s.trees.filter(t => t.pref).map(t => t.pref));
    const svFree = (o.surveyor || []).filter(t => !linked.has(t.h));
    const polys = (s.planPolys || []).filter(p => !p.ref && p.pts && p.pts.length >= 3);
    const { pages, sheets } = layout(o);
    if (sheets.length > 150) throw new Error(`יוצאים ${sheets.length} גיליונות. בחר קנה מידה גדול יותר (למשל 1:${SCALES.find(x => x > o.scale) || 2000})`);

    // מקרא: הייעודים שיש בפועל, עם מספר העצים
    const cnt = new Map();
    for (const t of trees) { const e = o.effSt(t); const st = e ? root.Plan.statusOf(e) : null; const k = st ? st.key : ''; cnt.set(k, (cnt.get(k) || 0) + 1); }
    const legend = root.Plan.STATUSES.filter(x => cnt.has(x.key)).map(x => ({ c: x.color, t: x.key, n: cnt.get(x.key) }));
    if (cnt.has('')) legend.push({ c: MY, t: 'בלי ייעוד', n: cnt.get('') });
    const hasNew = trees.some(t => !t.pref);
    const src = SRC[srcOf(o.layer)];
    const date = new Date().toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

    // סרגל קנה מידה: אורך עגול של בערך 45 מ"מ בדף
    const barOf = (sc, z) => { const want = 45 * (z || 1) * sc / 1000; const st = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000]; const m = st.filter(x => x <= want).pop() || 1; return { m, mm: m * 1000 / sc }; };
    const pageHtml = q => {
      const fr = q.fr, z = fr.zf || 1, bar = barOf(q.scale, z);
      const sideX = fr.W - fr.m - fr.side;
      return `<div class="pp-page" style="width:${fr.W}mm;height:${fr.H}mm">
        <div data-map style="left:${fr.x}mm;top:${fr.y}mm;width:${fr.w}mm;height:${fr.h}mm"></div>
        <div class="pp-side" style="left:${sideX}mm;top:${fr.m}mm;width:${fr.side}mm;height:${fr.h}mm;--z:${z}">
          <div class="t0">סקר עצים – מדידה${o.aerial ? ' על תצלום אוויר' : ''}</div>
          <div class="t1">${esc(o.title)}</div>
          ${s.plan && s.plan.name ? `<div class="sm">קובץ מדידה: ${esc(s.plan.name)}</div>` : ''}
          ${q.key ? `<div class="t2">מפת גיליונות (${sheets.length} גיליונות)</div>` : sheets.length > 1 ? `<div class="t2">גיליון ${q.n} מתוך ${sheets.length}</div>` : ""}
          <div class="sm">קנה מידה 1:${q.scale}${o.mode === 'sheets' ? ` (${o.paper})` : ` · דף ${Math.round(fr.W / 10)}×${Math.round(fr.H / 10)} ס"מ`}</div>
          <div class="row2"><div data-north style="width:${16 * z}mm;height:${20 * z}mm"></div>
            <div class="bar"><div data-bar style="width:${bar.mm.toFixed(2)}mm;height:${2.4 * z}mm"></div>
              <div class="barlab" style="width:${bar.mm.toFixed(2)}mm"><span>0</span><span>${bar.m / 2}</span><span>${bar.m} מ'</span></div></div></div>
          <div class="t3">מקרא</div>
          ${legend.map(x => `<div class="leg"><span data-sym="c" data-col="${x.c}"></span>${esc(x.t)} (${x.n})</div>`).join('')}
          ${hasNew ? `<div class="leg"><span data-sym="sq" data-col="#111111"></span>עץ שנוסף בסקר (לא של המודד)</div>` : ''}
          ${svFree.length ? `<div class="leg"><span data-sym="sv" data-col="${SURV}"></span>עץ של המודד שלא נסקר</div>` : ''}
          ${polys.length ? `<div class="leg"><span data-sym="poly" data-col="#9c27b0"></span>תחום עצים</div>` : ''}
          ${!q.key && sheets.length > 1 ? `<div class="t3">מיקום הגיליון</div><div data-inset style="height:${o.paper === 'A3' ? 46 : 36}mm"></div>` : ''}
          <div class="foot">${trees.length} עצים מסומנים · הופק ${date}<br>${o.itm ? 'רשת ישראל החדשה (ITM)' : ''}${o.aerial ? ' · תצלום אוויר ' + esc(src.by) : ''}</div>
        </div></div>`;
    };
    const css = `.pp-page{position:relative;background:#fff;font-family:RepArial,Arial,sans-serif;direction:rtl;color:#111;overflow:hidden}
      .pp-page>div{position:absolute;box-sizing:border-box}
      .pp-side{padding:calc(3mm*var(--z));font-size:calc(9pt*var(--z));display:flex;flex-direction:column;gap:calc(1.6mm*var(--z))}
      .pp-side .t0{font-size:calc(10pt*var(--z));font-weight:700}.pp-side .t1{font-size:calc(13pt*var(--z));font-weight:700;line-height:1.25}
      .pp-side .t2{font-size:calc(11pt*var(--z));font-weight:700;margin-top:calc(1mm*var(--z))}.pp-side .t3{font-weight:700;margin-top:calc(2mm*var(--z));border-bottom:calc(.4pt*var(--z)) solid #999}
      .pp-side .sm{font-size:calc(8.5pt*var(--z));color:#333}
      .pp-side .row2{display:flex;align-items:flex-end;gap:calc(4mm*var(--z));margin-top:calc(1mm*var(--z))}
      .pp-side .bar{direction:ltr;display:flex;flex-direction:column;gap:calc(1mm*var(--z))}
      .pp-side .barlab{display:flex;justify-content:space-between;font-size:calc(7.5pt*var(--z));direction:ltr}
      .pp-side .leg{display:flex;align-items:center;gap:calc(2mm*var(--z));font-size:calc(8.5pt*var(--z))}
      .pp-side .leg span{display:inline-block;width:calc(5mm*var(--z));height:calc(4mm*var(--z));flex:none}
      .pp-side .foot{margin-top:auto;font-size:calc(7.5pt*var(--z));color:#444;line-height:1.4}`;

    // ---------- הציור במסגרת ----------
    const tiles = new Map();          // אריח -> תמונה מוטמעת (אריח משותף לשני גיליונות נשמר פעם אחת)
    let tileFail = 0, tileOk = 0;
    const st = g.st || [];
    const fg = { r: 0, g: 0, b: 0 };
    const colOf = si => { const c = st[si] ? st[si][0] : -1; return c < 0 || o.mono ? fg : { r: (c >> 16 & 255) / 255, g: (c >> 8 & 255) / 255, b: (c & 255) / 255 }; };
    const hid = o.hidIdx || new Uint8Array(0);
    const bb = new Float32Array((g.paths || []).length * 4);
    (g.paths || []).forEach((p, i) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); }
      bb[i * 4] = x0; bb[i * 4 + 1] = y0; bb[i * 4 + 2] = x1; bb[i * 4 + 3] = y1;
    });
    const groups = new Map();
    (g.paths || []).forEach((p, i) => { const si = g.ps ? g.ps[i] : 0; let L = groups.get(si); if (!L) groups.set(si, L = []); L.push(i); });
    let done = 0;

    async function drawMap(ctx, q) {
      const { page, el, k, H, doc } = ctx;
      const pb = el.getBoundingClientRect();
      const rectPt = sel => { const n = el.querySelector(sel); if (!n) return null; const r = n.getBoundingClientRect(); return { x: (r.left - pb.left) * k, y: H - (r.bottom - pb.top) * k, w: r.width * k, h: r.height * k }; };
      const F = rectPt('[data-map]');
      const S = F.w / ((q.x1 - q.x0) * upm);       // נקודות PDF ליחידת שרטוט
      const sm = S * upm;                          // נקודות PDF למטר
      // יחידות שרטוט מוחלטות -> נקודה בעמוד
      // (מעוגל למאית נקודה: קובץ קטן בהרבה, ואין הבדל שרואים)
      const r2 = v => Math.round(v * 100) / 100;
      const X = x => r2(F.x + (x / upm - q.x0) * sm), Y = y => r2(F.y + (y / upm - q.y0) * sm);
      const ops = [];
      const flush = () => { for (let i = 0; i < ops.length; i += 4000) page.pushOperators(...ops.slice(i, i + 4000)); ops.length = 0; };
      const clipF = () => ops.push(P.pushGraphicsState(), P.rectangle(F.x, F.y, F.w, F.h), P.clip(), P.endPath());
      const rgbOp = (c, fill) => fill ? P.setFillingRgbColor(c.r, c.g, c.b) : P.setStrokingRgbColor(c.r, c.g, c.b);
      // הגבולות של הגיליון ביחידות השרטוט (יחסית ל-ox, oy), עם שוליים
      const pad = (q.x1 - q.x0) * 0.03;
      const vx0 = (q.x0 - pad) * upm - g.ox, vx1 = (q.x1 + pad) * upm - g.ox, vy0 = (q.y0 - pad) * upm - g.oy, vy1 = (q.y1 + pad) * upm - g.oy;

      // רקע לבן (בלי תצלום) או תצלום אוויר
      clipF();
      ops.push(rgbOp({ r: 1, g: 1, b: 1 }, true), P.rectangle(F.x, F.y, F.w, F.h), P.fill(), P.popGraphicsState());
      flush();
      if (o.aerial && o.itm) {
        const { z, d } = zoomOf(o, q, src);
        const corners = [[q.x0, q.y0], [q.x1, q.y0], [q.x0, q.y1], [q.x1, q.y1]].map(([x, y]) => root.Plan.toLL(x * upm, y * upm));
        const tx0 = Math.floor(Math.min(...corners.map(c => lon2x(c[1], z))) / 256), tx1 = Math.floor(Math.max(...corners.map(c => lon2x(c[1], z))) / 256);
        const ty0 = Math.floor(Math.min(...corners.map(c => lat2y(c[0], z))) / 256), ty1 = Math.floor(Math.max(...corners.map(c => lat2y(c[0], z))) / 256);
        const list = [];
        for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) list.push([tx, ty]);
        // התצלום הכללי, ומעליו האריחים החדים סביב השרטוט (detailOf)
        await drawTiles(z, list);
        if (d) await drawTiles(d.z, d.list);
      }
      async function drawTiles(z, list) {
        // הורדה במקביל (8 בכל פעם)
        const embed = (tx, ty) => {
          const kk = z + '/' + tx + '/' + ty;
          if (!tiles.has(kk)) tiles.set(kk, tileBytes(src.url(tx, ty, z)).then(b => b.png ? doc.embedPng(b.png) : doc.embedJpg(b.jpg)).then(im => { tileOk++; return im; }, () => { tileFail++; return null; }));
          return tiles.get(kk);
        };
        const imgs = [];
        for (let i = 0; i < list.length; i += 8) imgs.push(...await Promise.all(list.slice(i, i + 8).map(([tx, ty]) => embed(tx, ty))));
        clipF();
        const pt = (px, py) => { const w = root.Plan.fromLL(y2lat(py, z), x2lon(px, z)); return [X(w[0]), Y(w[1])]; };
        list.forEach(([tx, ty], i) => {
          const im = imgs[i]; if (!im) return;
          const A = pt(tx * 256, ty * 256), B = pt(tx * 256 + 256, ty * 256), C = pt(tx * 256, ty * 256 + 256);
          // ריבוע היחידה של התמונה -> פינות האריח בעמוד (כולל הסיבוב הקטן בין רשת ישראל למפה), עם חפיפה זעירה נגד קווים דקים בין אריחים
          const e = 0.004;
          let a = B[0] - A[0], b = B[1] - A[1], c = A[0] - C[0], d = A[1] - C[1], ex = C[0], fy = C[1];
          ex -= (a + c) * e / 2; fy -= (b + d) * e / 2; a *= 1 + e; b *= 1 + e; c *= 1 + e; d *= 1 + e;
          const name = page.node.newXObject('Im', im.ref);
          ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(a, b, c, d, ex, fy), P.drawObject(name), P.popGraphicsState());
        });
        ops.push(P.popGraphicsState());
        flush();
      }
      clipF();

      // השרטוט: מילויים, קווים לפי סגנון, טקסטים
      const lw = q.key ? 0.25 : 0.35;
      (g.fills || []).forEach((fl, fi) => {
        if (g.fll && hid[g.fll[fi]]) return;
        let any = false;
        for (let r = 1; r < fl.length; r++) { const R = fl[r]; for (let i = 0; i < R.length; i += 2) if (R[i] >= vx0 && R[i] <= vx1 && R[i + 1] >= vy0 && R[i + 1] <= vy1) { any = true; break; } if (any) break; }
        if (!any) return;
        ops.push(rgbOp(colOf(fl[0]), true));
        for (let r = 1; r < fl.length; r++) { const R = fl[r]; for (let i = 0; i < R.length; i += 2) ops.push(i ? P.lineTo(X(R[i] + g.ox), Y(R[i + 1] + g.oy)) : P.moveTo(X(R[i] + g.ox), Y(R[i + 1] + g.oy))); ops.push(P.closePath()); }
        ops.push(P.PDFOperator.of('f*'));
      });
      ops.push(P.setLineWidth(lw), P.setLineCap(1), P.setLineJoin(1));
      const tiny = 0.15 / S;
      for (const [si, list] of groups) {
        const sty = st[si] || [-1, -1];
        const dash = sty[1] >= 0 && g.dash && g.dash[sty[1]];
        let dp = [];
        if (dash) {
          dp = dash.map(v => Math.max(v === 0 ? 0.4 : 0.3, Math.abs(v) * S));
          if (dash[0] < 0) dp = dp.slice(1).concat(dp[0]);
          if (dp.length % 2) dp = dp.concat(dp);
          if (dp.reduce((x, y) => x + y, 0) < 1.5) dp = [];
        }
        let any = false;
        for (const i of list) {
          if (bb[i * 4 + 2] < vx0 || bb[i * 4] > vx1 || bb[i * 4 + 3] < vy0 || bb[i * 4 + 1] > vy1) continue;
          if (g.pl && hid[g.pl[i]]) continue;
          if (bb[i * 4 + 2] - bb[i * 4] < tiny && bb[i * 4 + 3] - bb[i * 4 + 1] < tiny) continue;
          if (!any) { ops.push(rgbOp(colOf(si), false), P.setDashPattern(dp, 0)); any = true; }
          const p = g.paths[i];
          ops.push(P.moveTo(X(p[0] + g.ox), Y(p[1] + g.oy)));
          for (let kk = 2; kk < p.length; kk += 2) ops.push(P.lineTo(X(p[kk] + g.ox), Y(p[kk + 1] + g.oy)));
          if (ops.length > 20000) { ops.push(P.stroke()); flush(); }
        }
        if (any) ops.push(P.stroke());
      }
      ops.push(P.setDashPattern([], 0));
      flush();
      // טקסטים של השרטוט (גובה האותיות בקובץ; גודל הגופן גדול בערך פי 1.38, כמו במסך)
      const LG = root.Plan && root.Plan.hebLgs ? root.Plan.hebLgs(g) : null;
      let ti = -1;
      for (const t of q.key ? [] : g.texts || []) {
        ti++;
        const [x, y, hh, r, str, si, ha, va, , lg0, tl] = t;
        const lg = LG ? LG[ti] : lg0;
        if (tl != null && hid[tl]) continue;
        const hp = hh * S;
        if (hp < 0.5) continue;
        if (x + hh * str.length < vx0 || x - hh * str.length > vx1 || y + hh * 4 < vy0 || y - hh * 4 > vy1) continue;
        const ox = X(x + g.ox), oy = Y(y + g.oy), c = Math.cos(r), sn = Math.sin(r);
        const lines = String(str).split('\n'), lh = hp * 1.667, tot = hp + (lines.length - 1) * lh;
        // y0 כמו במסך (כלפי מטה בשורה), כאן כלפי מעלה
        let y0 = va === 3 ? hp : va === 2 ? hp - tot / 2 : -(lines.length - 1) * lh;
        if (lines.length === 1 && va === 2) y0 = hp / 2;
        for (const ln of lines) {
          const v = -y0;
          ctx.text(page, ln, ox - sn * v, oy + c * v, hp * 1.38, { ang: r, align: ha === 1 ? 0.5 : ha === 2 ? 1 : 0, color: colOf(si), vis: !lg });
          y0 += lh;
        }
      }

      // תחומים
      for (const p of polys) {
        ops.push(P.setLineWidth(q.key ? 0.6 : 1), rgbOp(hex('#9c27b0'), false), P.setDashPattern([4, 2.5], 0));
        p.pts.forEach((v, i) => ops.push(i ? P.lineTo(X(v[0]), Y(v[1])) : P.moveTo(X(v[0]), Y(v[1]))));
        ops.push(P.closePath(), P.stroke(), P.setDashPattern([], 0));
      }
      flush();

      // עצים: בעמוד המפתח נקודות קטנות, בגיליון עיגול בצבע הייעוד, ריבוע לעץ שנוסף, ומספר
      const inQ = (x, y, m) => x / upm >= q.x0 - m && x / upm <= q.x1 + m && y / upm >= q.y0 - m && y / upm <= q.y1 + m;
      const scl = q.key ? 1 : Math.min(1.25, Math.max(0.8, 500 / o.scale) ** 0.35); // מעט גדול יותר בקנה מידה מפורט
      const rM = (q.key ? 1.3 : 2.6) * scl, rS = (q.key ? 0.8 : 1.7) * scl;
      const colT = t => { const e = o.effSt(t); return hex(e ? root.Plan.statusOf(e).color : MY); };
      for (const t of svFree) {
        if (!inQ(t.x, t.y, 2)) continue;
        page.drawCircle({ x: X(t.x), y: Y(t.y), size: rS, borderColor: P.rgb(0, 0.72, 0.83), borderWidth: q.key ? 0.3 : 0.5 });
      }
      const items = [];
      for (const t of trees) {
        if (!inQ(t.px, t.py, 2)) continue;
        const x = X(t.px), y = Y(t.py), c = colT(t);
        if (!t.pref && !q.key) {
          const qq = rM + 1.6;
          page.drawRectangle({ x: x - qq, y: y - qq, width: qq * 2, height: qq * 2, borderColor: P.rgb(0.07, 0.07, 0.07), borderWidth: 1.1 });
          page.drawRectangle({ x: x - qq, y: y - qq, width: qq * 2, height: qq * 2, borderColor: P.rgb(c.r, c.g, c.b), borderWidth: 0.5 });
        }
        page.drawCircle({ x, y, size: rM, color: P.rgb(c.r, c.g, c.b), borderColor: t.pref ? P.rgb(0.07, 0.07, 0.07) : P.rgb(1, 1, 1), borderWidth: q.key ? 0.25 : 0.5 });
        if (t.pref && !q.key) page.drawCircle({ x, y, size: Math.max(0.5, rM * 0.3), color: P.rgb(0.07, 0.07, 0.07) });
        items.push({ t, x, y, r: t.pref || q.key ? rM : rM + 1.6, c });
      }
      // מספרי העצים (לא בעמוד המפתח)
      if (!q.key) {
        const fs = 6 * scl;
        for (const it of items) { it.txt = String(it.t.num || '?'); it.tw = ctx.text(null, it.txt, 0, 0, fs, { bold: true, measure: true }); }
        placeLabels(items, F, fs);
        for (const it of items) {
          if (!it.lab) continue;
          const b = it.lab.b;
          if (it.lab.lead) {
            const cx = Math.max(b.x, Math.min(it.x, b.x + b.w)), cy = Math.max(b.y, Math.min(it.y, b.y + b.h));
            page.drawLine({ start: { x: it.x, y: it.y }, end: { x: cx, y: cy }, thickness: 0.4, color: P.rgb(0.07, 0.07, 0.07) });
          }
          page.drawRectangle({ x: b.x, y: b.y, width: b.w, height: b.h, color: P.rgb(1, 1, 1), borderColor: P.rgb(it.c.r, it.c.g, it.c.b), borderWidth: 0.6 });
          ctx.text(page, it.txt, b.x + b.w / 2, b.y + b.h / 2 - fs * 0.36, fs, { bold: true, align: 0.5 });
        }
      } else {
        // עמוד המפתח: מסגרת ומספר לכל גיליון
        const R = sh => ({ x: X(sh.x0 * upm), y: Y(sh.y0 * upm), width: (sh.x1 - sh.x0) * sm, height: (sh.y1 - sh.y0) * sm });
        for (const sh of sheets) page.drawRectangle(Object.assign(R(sh), { borderColor: P.rgb(1, 1, 1), borderWidth: 2.4, borderOpacity: 0.8 }));
        for (const sh of sheets) page.drawRectangle(Object.assign(R(sh), { borderColor: P.rgb(0.85, 0.1, 0.1), borderWidth: 1 }));
        for (const sh of sheets) {
          const { x, y, width: w, height: hh } = R(sh);
          const fs = Math.max(7, Math.min(16, Math.min(w, hh) * 0.28)), tw = ctx.text(null, String(sh.n), 0, 0, fs, { bold: true, measure: true });
          page.drawRectangle({ x: x + w / 2 - tw / 2 - 2, y: y + hh / 2 - fs * 0.62, width: tw + 4, height: fs * 1.2, color: P.rgb(1, 1, 1), borderColor: P.rgb(0.85, 0.1, 0.1), borderWidth: 0.6 });
          ctx.text(page, String(sh.n), x + w / 2, y + hh / 2 - fs * 0.36, fs, { bold: true, align: 0.5 });
        }
      }
      ops.push(P.popGraphicsState());
      // מסגרת המפה
      ops.push(P.setLineWidth(1.2), rgbOp(fg, false), P.setDashPattern([], 0), P.rectangle(F.x, F.y, F.w, F.h), P.stroke());
      flush();

      // רצועת הפרטים: חץ צפון, סרגל, סמלי המקרא, מפת מיקום
      const N = rectPt('[data-north]');
      if (N) {
        // בשרטוט ברשת ישראל הצפון של הרשת הוא למעלה (סטייה של פחות ממעלה)
        const zz = q.fr.zf || 1, cx = N.x + N.w / 2, top = N.y + N.h - 7 * zz, bot = N.y + 2 * zz, hw = N.w * 0.28;
        page.drawSvgPath(`M ${cx} ${-top} L ${cx + hw} ${-bot} L ${cx} ${-(bot + (top - bot) * 0.3)} Z`, { x: 0, y: 0, color: P.rgb(0.07, 0.07, 0.07) });
        page.drawSvgPath(`M ${cx} ${-top} L ${cx - hw} ${-bot} L ${cx} ${-(bot + (top - bot) * 0.3)} Z`, { x: 0, y: 0, color: P.rgb(1, 1, 1), borderColor: P.rgb(0.07, 0.07, 0.07), borderWidth: 0.6 });
        ctx.text(page, 'N', cx, N.y + N.h - 6 * zz, 8 * zz, { bold: true, align: 0.5 });
      }
      const B = rectPt('[data-bar]');
      if (B) {
        const half = B.w / 2;
        page.drawRectangle({ x: B.x, y: B.y, width: B.w, height: B.h, color: P.rgb(1, 1, 1), borderColor: P.rgb(0.07, 0.07, 0.07), borderWidth: 0.6 });
        page.drawRectangle({ x: B.x, y: B.y, width: half / 2, height: B.h, color: P.rgb(0.07, 0.07, 0.07) });
        page.drawRectangle({ x: B.x + half, y: B.y, width: half / 2, height: B.h, color: P.rgb(0.07, 0.07, 0.07) });
      }
      for (const n of el.querySelectorAll('[data-sym]')) {
        const r = n.getBoundingClientRect(), x = (r.left - pb.left) * k, y = H - (r.bottom - pb.top) * k, w = r.width * k, hh = r.height * k;
        const c = hex(n.getAttribute('data-col')), cx = x + w / 2, cy = y + hh / 2, kind = n.getAttribute('data-sym');
        if (kind === 'c') page.drawCircle({ x: cx, y: cy, size: hh * 0.42, color: P.rgb(c.r, c.g, c.b), borderColor: P.rgb(0.3, 0.3, 0.3), borderWidth: 0.4 });
        else if (kind === 'sq') { page.drawRectangle({ x: cx - hh * 0.45, y: cy - hh * 0.45, width: hh * 0.9, height: hh * 0.9, borderColor: P.rgb(0.07, 0.07, 0.07), borderWidth: 0.8 }); page.drawCircle({ x: cx, y: cy, size: hh * 0.22, color: P.rgb(0.6, 0.6, 0.6) }); }
        else if (kind === 'sv') page.drawCircle({ x: cx, y: cy, size: hh * 0.3, borderColor: P.rgb(c.r, c.g, c.b), borderWidth: 0.8 });
        else if (kind === 'poly') page.drawRectangle({ x, y: y + hh * 0.1, width: w, height: hh * 0.8, borderColor: P.rgb(c.r, c.g, c.b), borderWidth: 0.8, borderDashArray: [2, 1.4] });
      }
      const I = rectPt('[data-inset]');
      if (I && sheets.length > 1) {
        const bx0 = Math.min(...sheets.map(z => z.x0)), by0 = Math.min(...sheets.map(z => z.y0)), bx1 = Math.max(...sheets.map(z => z.x1)), by1 = Math.max(...sheets.map(z => z.y1));
        const f = Math.min(I.w / (bx1 - bx0), I.h / (by1 - by0)) * 0.95;
        const ix = x => I.x + I.w / 2 + (x - (bx0 + bx1) / 2) * f, iy = y => I.y + I.h / 2 + (y - (by0 + by1) / 2) * f;
        page.drawRectangle({ x: I.x, y: I.y, width: I.w, height: I.h, color: P.rgb(0.96, 0.96, 0.96), borderColor: P.rgb(0.6, 0.6, 0.6), borderWidth: 0.4 });
        for (const t of trees) page.drawCircle({ x: ix(t.px / upm), y: iy(t.py / upm), size: 0.35, color: P.rgb(0.3, 0.3, 0.3) });
        for (const sh of sheets) {
          const on = sh === q;
          page.drawRectangle({ x: ix(sh.x0), y: iy(sh.y0), width: (sh.x1 - sh.x0) * f, height: (sh.y1 - sh.y0) * f, color: on ? P.rgb(0.85, 0.1, 0.1) : undefined, opacity: on ? 0.35 : 0, borderColor: on ? P.rgb(0.85, 0.1, 0.1) : P.rgb(0.45, 0.45, 0.45), borderWidth: on ? 1 : 0.3 });
        }
      }
      done++;
      if (o.onProgress) o.onProgress(done, pages.length);
    }

    let i = 0;
    const blob = await root.PdfVec.fromHtml(pages.map(pageHtml), { css, onPage: ctx => drawMap(ctx, pages[i++]) });
    return { blob, pages: pages.length, sheets: sheets.length, tileFail, tileOk };
  }

  // ---------- החלון ----------
  // ori (1.249): בלי קנה מידה ובלי גודל דף. ברירת המחדל: דף אחד של מה שרואים במסך, חד בזום. הגודל והמשקל מוצגים לפני ההפקה.
  // דפים A3/A4 בקנה מידה רק למי שרוצה להדפיס
  async function dialog(o) {
    const { h, toast } = o;
    const prefs = Object.assign({ paper: 'A3', scale: 500, aerial: true, sharp: true }, await DB.getKV('planPdf', {}));
    if (!['view', 'one', 'sheets'].includes(prefs.mode)) prefs.mode = 'view';
    if (!o.view && prefs.mode === 'view') prefs.mode = 'one';
    if (o.rectSet) prefs.mode = 'view'; // אחרי סימון מלבן: הוא מה שמופק
    if (!o.itm) prefs.aerial = false;
    const est = h('div', { class: 'small', style: 'font-weight:600' });
    const printBox = h('div', { class: 'stack' });
    const upd = () => {
      printBox.hidden = prefs.mode !== 'sheets';
      let e = null; try { e = estimate(Object.assign({}, o, prefs)); } catch (_) { /* */ }
      if (!e) { est.textContent = ''; return; }
      const mb = e.mb < 1 ? 'פחות מ-1 MB' : `בערך ${Math.round(e.mb)} MB`;
      est.textContent = prefs.mode === 'sheets'
        ? `${e.sheets} דפי ${prefs.paper}${e.pages > e.sheets ? ' + דף מפתח' : ''}, ${mb}`
        : `דף אחד בגודל ${Math.round(e.W / 10)}×${Math.round(e.H / 10)} ס"מ, ${mb}${e.scale > 500 ? (prefs.aerial && prefs.sharp && o.itm ? ' (אזור ארוך: התצלום חד סביב השרטוט, ובשאר הדף כללי)' : ' (אזור ארוך: פחות פרטים. אפשר להתקרב במסך ולהפיק חלקים)') : ''}`;
    };
    const seg = (name, opts) => h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, opts.map(([v, label]) => {
      const b = h('button', { class: 'btn' + (prefs[name] === v ? ' primary' : ''), onclick: () => { prefs[name] = v; [...b.parentNode.children].forEach(x => x.classList.toggle('primary', x === b)); upd(); } }, label);
      return b;
    }));
    const chk = (name, label) => h('label', { class: 'row', style: 'gap:10px;align-items:center;font-size:16px' },
      h('input', { type: 'checkbox', checked: !!prefs[name], style: 'width:22px;height:22px', onchange: e => { prefs[name] = e.target.checked; upd(); } }), label);
    const box = h('div', { class: 'modal', onclick: e => { if (e.target === box) box.remove(); } });
    const go = h('button', { class: 'btn primary', onclick: async () => {
      DB.setKV('planPdf', prefs);
      go.disabled = true;
      const old = go.textContent;
      try {
        const r = await build(Object.assign({}, o, prefs, { onProgress: (a, b) => { go.textContent = b > 1 ? `מכין עמוד ${a} מתוך ${b}…` : 'מכין…'; } }));
        box.remove();
        result(o, r, prefs);
      } catch (e) {
        console.error(e); toast('הפקת ה-PDF נכשלה: ' + (e.message || e), 6000);
        go.disabled = false; go.textContent = old;
      }
    } }, 'הפק PDF');
    printBox.append(h('b', {}, 'גודל דף (לרוחב)'), seg('paper', [['A3', 'A3'], ['A4', 'A4']]),
      h('b', {}, 'קנה מידה'), seg('scale', SCALES.map(v => [v, `1:${v}`])));
    box.append(h('div', { class: 'card stack', style: 'max-width:440px;width:94%' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'PDF של המדידה'),
      h('div', { class: 'muted small' }, 'השרטוט, העצים והמספרים נשארים חדים בכל זום, בטלפון ובמחשב. לשליחה בוואטסאפ ובמייל.'),
      seg('mode', [o.view ? ['view', o.rectSet ? 'האזור שסימנתי' : 'מה שרואים במסך'] : null, ['one', 'כל העצים'], ['sheets', 'דפים להדפסה']].filter(Boolean)),
      o.pickRect ? h('button', { class: 'btn', onclick: () => { box.remove(); o.pickRect(); } }, o.rectSet ? '▭ סימון אזור אחר' : '▭ סימון אזור במלבן') : null,
      printBox,
      o.itm ? chk('aerial', 'תצלום אוויר ברקע (צריך קליטה)') : null,
      o.itm ? chk('sharp', 'תצלום אוויר באיכות גבוהה') : null,
      est,
      h('div', { class: 'row' }, go, h('button', { class: 'btn', onclick: () => box.remove() }, 'ביטול'))));
    document.body.append(box);
    upd();
  }

  // ה-PDF מוכן: שיתוף (וואטסאפ, מייל) או הורדה. השיתוף צריך נגיעה, ולכן בחלון נפרד אחרי ההפקה
  function result(o, r, prefs) {
    const { h, toast } = o;
    const name = `${(o.title || 'מדידה').replace(/[\\/:*?"<>|]+/g, ' ').trim()} - מדידה${prefs.aerial ? ' על תצלום אוויר' : ''}.pdf`;
    const file = new File([r.blob], name, { type: 'application/pdf' });
    const mb = (r.blob.size / 1048576).toFixed(1);
    const dl = () => { const a = h('a', { href: URL.createObjectURL(r.blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
    const box = h('div', { class: 'modal', onclick: e => { if (e.target === box) box.remove(); } },
      h('div', { class: 'card stack', style: 'max-width:420px;width:92%' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'ה-PDF מוכן'),
        h('div', {}, `${r.pages} עמודים, ${mb} MB`),
        r.tileFail ? h('div', { class: 'small', style: 'color:var(--danger)' }, `${r.tileFail} חלקים של תצלום האוויר לא ירדו (אין קליטה?). אפשר להפיק שוב.`) : null,
        h('div', { class: 'row', style: 'flex-wrap:wrap' },
          navigator.canShare && navigator.canShare({ files: [file] }) ? h('button', { class: 'btn primary', onclick: async () => {
            try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== 'AbortError') { dl(); toast('הקובץ הורד', 3000); } }
          } }, 'שיתוף') : null,
          h('button', { class: 'btn', onclick: dl }, '⬇ הורדה'),
          h('button', { class: 'btn', onclick: () => box.remove() }, 'סגור'))));
    document.body.append(box);
  }

  root.PlanPdf = { dialog, build, estimate, _t: { tile, placeLabels, srcOf, layout, zoomOf } };
})(self);
