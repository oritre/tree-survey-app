// ציור המדידה (DWG/DXF) בכרטיס הגרפי (WebGL), כמו ב-BricsCAD: הקווים, המילויים והטקסטים עולים לכרטיס פעם אחת,
// ובהזזה, בהגדלה ובסיבוב משתנה רק מטריצה אחת. הקווים חדים בכל זום, והטקסטים מצוירים מאטלס SDF (חדים בכל גודל).
// העצים, ה-GPS והסימונים בשכבה נפרדת מעל (planview.js), כך שבחירת עץ לא מציירת מחדש את המדידה.
// אין WebGL (או שהכרטיס איבד את הציור): planview.js חוזר לציור הרגיל בקנבס.
(function (root) {
  'use strict';

  // אטלס הטקסטים: כל מחרוזת מצוירת פעם אחת בגובה F, ומחושב לה מרחק מהקצה (SDF) ברדיוס RAD
  const F = 24, BUF = 4, RAD = 6, CUT = 0.25, ASC = 24, DESC = 8, ROWH = ASC + DESC + 2 * BUF;
  const PREP_V = 2;   // גרסת המטמון של הטקסטים המוכנים (planprep:<id>)
  const INF = 1e20;

  const VS_LINE = `
attribute vec2 aPos; attribute float aDist; attribute vec4 aCol;
uniform vec4 uA; uniform vec2 uC; uniform vec2 uP0; uniform vec2 uView;
uniform float uMono; uniform vec3 uFg; uniform float uAlpha; uniform float uPt;
varying float vDist; varying vec4 vCol;
void main() {
  vec2 d = aPos - uC;
  vec2 p = vec2(uA.x * d.x + uA.z * d.y, uA.y * d.x + uA.w * d.y) + uP0;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vec3 c = (aCol.a > 0.5 || uMono > 0.5) ? uFg : aCol.rgb;
  vCol = vec4(c * uAlpha, uAlpha); vDist = aDist; gl_PointSize = uPt;
}`;
  const FS_LINE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float uDash[8]; uniform int uDashN; uniform float uDashTot; uniform float uSc;
varying float vDist; varying vec4 vCol;
void main() {
  if (uDashN > 0) {
    float d = mod(vDist * uSc, uDashTot), acc = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= uDashN) break;
      acc += uDash[i];
      if (d < acc) { if (mod(float(i), 2.0) > 0.5) discard; break; }
    }
  }
  gl_FragColor = vCol;
}`;
  const VS_TEXT = `
attribute vec2 aPos; attribute vec2 aUv; attribute vec2 aHK; attribute vec4 aCol;
uniform vec4 uA; uniform vec2 uC; uniform vec2 uP0; uniform vec2 uView;
uniform float uMono; uniform vec3 uFg; uniform float uSc; uniform float uDpr;
varying vec2 vUv; varying vec4 vCol; varying float vW;
void main() {
  vUv = aUv; vCol = vec4(1.0); vW = 0.1;
  // טקסט שקטן מ-2.2 פיקסלים לא מצויר (כמו בקנבס)
  if (aHK.x * uSc < 2.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 d = aPos - uC;
  vec2 p = vec2(uA.x * d.x + uA.z * d.y, uA.y * d.x + uA.w * d.y) + uP0;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vCol = vec4((aCol.a > 0.5 || uMono > 0.5) ? uFg : aCol.rgb, 1.0);
  float f = uSc * uDpr / aHK.y;   // פיקסלים במסך לפיקסל באטלס
  vW = clamp(0.7 / (${RAD.toFixed(1)} * f), 0.02, 0.45);
}`;
  const FS_TEXT = `
precision mediump float;
uniform sampler2D uTex;
varying vec2 vUv; varying vec4 vCol; varying float vW;
void main() {
  float d = texture2D(uTex, vUv).a;
  float a = smoothstep(${(1 - CUT).toFixed(2)} - vW, ${(1 - CUT).toFixed(2)} + vW, d);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb * a, a);
}`;

  const rgbOf = (col, out, o) => { out[o] = (col >> 16) & 255; out[o + 1] = (col >> 8) & 255; out[o + 2] = col & 255; };

  // ---------- הכנת הקווים והמילויים (מהירה, בכל פתיחה) ----------
  // נקודה: x, y, מרחק לאורך הקו (לקווקוו), צבע (a=255: בצבע הרקע ההפוך, כמו צבע 7 ב-CAD)
  function prepLines(g, hasStyle) {
    const paths = g.paths || [], n = paths.length;
    let nv = 0;
    for (const p of paths) nv += p.length >> 1;
    const ab = new ArrayBuffer(Math.max(16, nv * 16)), f32 = new Float32Array(ab), u8 = new Uint8Array(ab);
    const start = new Uint32Array(n + 1), order = new Map();
    let v = 0;
    for (let i = 0; i < n; i++) {
      const p = paths[i], si = g.ps ? g.ps[i] : 0;
      let L = order.get(si); if (!L) order.set(si, L = []);
      L.push(i);
      const col = g.image ? 0 : hasStyle ? g.st[si][0] : 0x333333;
      start[i] = v;
      let d = 0;
      for (let k = 0; k < p.length; k += 2) {
        if (k) d += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
        const o = v * 4;
        f32[o] = p[k]; f32[o + 1] = p[k + 1]; f32[o + 2] = d;
        if (col < 0) u8[o * 4 + 15] = 255; else rgbOf(col, u8, o * 4 + 12);
        v++;
      }
    }
    start[n] = v;
    // מילויים: לכל מילוי מניפת משולשים לכל לולאה (לסטנסיל זוגי-אי-זוגי) ומלבן חוסם לכיסוי
    const fills = g.fills || [];
    let fv = 0;
    for (const fl of fills) { for (let k = 1; k < fl.length; k++) fv += fl[k].length >> 1; fv += 4; }
    const fab = new ArrayBuffer(Math.max(16, fv * 16)), ff = new Float32Array(fab), fu = new Uint8Array(fab);
    const fmeta = [];
    let w = 0;
    for (const fl of fills) {
      const col = hasStyle ? g.st[fl[0]][0] : 0x333333, loops = [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const put = (x, y) => { const o = w * 4; ff[o] = x; ff[o + 1] = y; if (col < 0) fu[o * 4 + 15] = 255; else rgbOf(col, fu, o * 4 + 12); return w++; };
      for (let k = 1; k < fl.length; k++) {
        const P = fl[k], s0 = w;
        for (let i = 0; i < P.length; i += 2) {
          const x = P[i], y = P[i + 1]; put(x, y);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        loops.push([s0, w - s0]);
      }
      const cov = w; put(x0, y0); put(x1, y0); put(x1, y1); put(x0, y1);
      fmeta.push({ col, loops, cov, bb: [x0, y0, x1, y1] });
    }
    return { ab, start, order: [...order], fab, fmeta };
  }

  // ---------- SDF (מרחק אוקלידי, Felzenszwalb, כמו ב-tiny-sdf) ----------
  function edt1d(grid, off, stride, len, f, v, z) {
    v[0] = 0; z[0] = -INF; z[1] = INF; f[0] = grid[off];
    for (let q = 1, k = 0, s = 0; q < len; q++) {
      f[q] = grid[off + q * stride];
      const q2 = q * q;
      do { const r = v[k]; s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    for (let q = 0, k = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const r = v[k], qr = q - r;
      grid[off + q * stride] = f[r] + qr * qr;
    }
  }
  function edt(grid, w, h, f, v, z) {
    for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
    for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
  }
  // מלבן אחד באטלס: אלפא (0-255) -> SDF (0-255), בתוך המערך של הדף
  function sdfRect(alpha, out, PW, rx, ry, w, h, tmp) {
    const n = w * h, outer = tmp.outer, inner = tmp.inner;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = alpha[((ry + y) * PW + rx + x) * 4 + 3] / 255, j = y * w + x;
      if (a === 1) { outer[j] = 0; inner[j] = INF; }
      else if (a === 0) { outer[j] = INF; inner[j] = 0; }
      else { const d = 0.5 - a; outer[j] = d > 0 ? d * d : 0; inner[j] = d < 0 ? d * d : 0; }
    }
    edt(outer, w, h, tmp.f, tmp.v, tmp.z); edt(inner, w, h, tmp.f, tmp.v, tmp.z);
    for (let j = 0; j < n; j++) {
      const d = Math.sqrt(outer[j]) - Math.sqrt(inner[j]);
      const val = 255 - 255 * (d / RAD + CUT);
      out[(ry + ((j / w) | 0)) * PW + rx + (j % w)] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }

  // ---------- הכנת הטקסטים (כבדה: נשמרת במכשיר, planprep:<id>) ----------
  // טקסט = [x, y, גובה, סיבוב, מחרוזת, סגנון, יישור אופקי, יישור אנכי, רוחב, גופן TrueType, שכבה] (dwgplan.js)
  // flip: 1 כשציר Y של השרטוט כלפי מעלה (כמו ברשת ישראל), -1 אחרת
  async function prepTexts(g, hasStyle, flip, maxTex, cacheId) {
    const texts = g.texts || [];
    if (!texts.length) return null;
    const sig = [PREP_V, F, flip, texts.length, g.v || 1, (g.paths || []).length, texts[0][4], texts[texts.length - 1][4], texts[texts.length >> 1][0]].join('|');
    const DB = root.DB, key = 'planprep:' + cacheId;
    if (DB && cacheId) {
      try { const c = await DB.getPhoto(key); if (c && c.sig === sig) return c.prep; } catch (_) {}
    }
    try { if (document.fonts && document.fonts.load) await Promise.race([Promise.all([document.fonts.load(`${F}px Arimo`, 'אבג'), document.fonts.load(`${F}px Arimo`, 'Abc1')]), new Promise(r => setTimeout(r, 2000))]); } catch (_) {}
    const PW = Math.min(2048, maxTex), PHmax = Math.min(4096, maxTex);
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    // כיוון הכתיבה כמו בקנבס של המסך (הדף מימין לשמאל), כדי שמחרוזות מעורבות ייראו אותו דבר
    const dir = getComputedStyle(document.documentElement).direction || 'ltr';
    const font = sz => `${sz.toFixed(2)}px Arimo, Arial, sans-serif`;
    cx.font = font(F);
    // מחרוזות ייחודיות (עם סימני הכיוון) ומקומן באטלס
    const ents = new Map(), list = [];
    // סדר העברית נקבע מחדש לפי האותיות הסופיות גם בשרטוטים שנשמרו לפני 1.273
    const LG = root.Plan && root.Plan.hebLgs ? root.Plan.hebLgs(g) : texts.map(t => t[9]), lgIx = new Map(texts.map((t, i) => [t, i])), lgOf = t => LG[lgIx.get(t)];
    const lineTxt = (ln, lg) => /[֐-׿]/.test(ln) ? (lg ? '‫' : '‭') + ln + '‬' : ln;
    for (const t of texts) for (const ln of String(t[4]).split('\n')) {
      const txt = lineTxt(ln, lgOf(t));
      if (ents.has(txt)) continue;
      let w = cx.measureText(txt).width, fs = 1;
      if (w + 2 * BUF + 2 > PW) { fs = (PW - 2 * BUF - 2) / w; w *= fs; }
      const e = { txt, w, fs, ew: Math.ceil(w) + 2 * BUF + 1, page: 0, x: 0, y: 0 };
      ents.set(txt, e); list.push(e);
    }
    // מדפים
    const pages = [];
    let px = 0, py = 0, page = 0;
    for (const e of list) {
      if (px + e.ew > PW) { px = 0; py += ROWH; }
      if (py + ROWH > PHmax) { pages.push(py); page++; px = 0; py = 0; }
      e.page = page; e.x = px; e.y = py; px += e.ew;
    }
    pages.push(py + ROWH);
    const tmp = { outer: new Float64Array(PW * ROWH), inner: new Float64Array(PW * ROWH), f: new Float64Array(PW), v: new Uint16Array(PW), z: new Float64Array(PW + 1) };
    const outPages = [];
    let t0 = performance.now();
    for (let pi = 0; pi < pages.length; pi++) {
      const PH = pages[pi];
      cv.width = PW; cv.height = PH;
      cx.clearRect(0, 0, PW, PH);
      cx.fillStyle = '#fff'; cx.textAlign = 'left'; cx.textBaseline = 'alphabetic';
      try { cx.direction = dir; } catch (_) {}
      const mine = list.filter(e => e.page === pi);
      for (const e of mine) { cx.font = font(F * e.fs); cx.fillText(e.txt, e.x + BUF, e.y + BUF + ASC * e.fs); }
      const alpha = cx.getImageData(0, 0, PW, PH).data, out = new Uint8Array(PW * PH);
      for (const e of mine) {
        sdfRect(alpha, out, PW, e.x, e.y, e.ew, ROWH, tmp);
        // לא תוקעים את המסך: הפסקה קצרה כל 25 מילישניות
        if (performance.now() - t0 > 25) { await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); }
      }
      outPages.push({ w: PW, h: PH, data: out });
    }
    // ריבועים: 4 נקודות לכל שורת טקסט. נקודה: x, y, u, v, גובה, פיקסלי אטלס ליחידה, צבע
    let nq = 0;
    for (const t of texts) nq += String(t[4]).split('\n').length;
    const ab = new ArrayBuffer(Math.max(28, nq * 4 * 28)), f32 = new Float32Array(ab), u8 = new Uint8Array(ab);
    const tl = new Int32Array(nq), pg = new Uint8Array(nq);
    let q = 0;
    for (const t of texts) {
      const [x, y, hh, r, str, si, ha, va, wf0, lg, layer] = t;
      const wf = wf0 || 1, lines = String(str).split('\n'), n = lines.length;
      const lh = hh * 1.667, tot = hh + (n - 1) * lh;
      let y0 = va === 3 ? hh : va === 2 ? hh - tot / 2 : -(n - 1) * lh;
      if (n === 1 && va === 2) y0 = hh / 2;
      const cr = Math.cos(r), sr = Math.sin(r), dx = cr * wf, dy = sr * wf, nx = flip * sr, ny = -flip * cr;
      const col = hasStyle ? g.st[si][0] : 0x333333;
      for (const ln of lines) {
        const e = ents.get(lineTxt(ln, lgOf(t)));
        const kk = hh * 1.38 / (F * e.fs), wD = e.w / e.fs * hh * 1.38 / F;   // יחידות שרטוט לפיקסל אטלס, רוחב בשרטוט
        const x0 = ha === 1 ? -wD / 2 : ha === 2 ? -wD : 0;
        const L0 = x0 - BUF * kk, L1 = L0 + e.ew * kk, T0 = y0 - (BUF + ASC * e.fs) * kk, T1 = T0 + ROWH * kk;
        const P = pages[e.page];
        const u0 = e.x / PW, u1 = (e.x + e.ew) / PW, v0 = e.y / P, v1 = (e.y + ROWH) / P;
        const corner = (k, lx, ly, u, v) => {
          const o = (q * 4 + k) * 7;
          f32[o] = x + lx * dx + ly * nx; f32[o + 1] = y + lx * dy + ly * ny;
          f32[o + 2] = u; f32[o + 3] = v; f32[o + 4] = hh; f32[o + 5] = 1 / kk;
          if (col < 0) u8[o * 4 + 27] = 255; else rgbOf(col, u8, o * 4 + 24);
        };
        corner(0, L0, T0, u0, v0); corner(1, L1, T0, u1, v0); corner(2, L1, T1, u1, v1); corner(3, L0, T1, u0, v1);
        tl[q] = layer == null ? -1 : layer; pg[q] = e.page;
        q++; y0 += lh;
      }
    }
    const prep = { pages: outPages, ab, tl, pg, nq };
    if (DB && cacheId) DB.putPhoto({ id: key, sig, prep }).catch(() => {});
    return prep;
  }

  // ---------- הכרטיס הגרפי ----------
  function compile(gl, vs, fs, attrs) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nu; i++) { const nm = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, nm); }
    return { p, u };
  }

  // o: { hasStyle, flip, cacheId, lowGfx, onLost(), onRestored(), onTexts() }
  function create(canvas, g, o) {
    const attrs = { alpha: true, antialias: true, stencil: true, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
    let gl = null;
    try { gl = canvas.getContext('webgl2', attrs); } catch (_) {}
    if (!gl) {
      try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (_) {}
      if (!gl || !gl.getExtension('OES_element_index_uint')) return null;
    }
    const lines = prepLines(g, o.hasStyle);
    let texts = null, hid = null, lost = false, dead = false, P = null, Ptx = null, R = null;
    // אינדקסים לפי השכבות הגלויות (נבנים מחדש רק בהדלקה/כיבוי של שכבה)
    let idx = null;
    function buildIdx() {
      const paths = g.paths || [], on = i => !(hid && g.pl && hid[g.pl[i]]);
      let ns = 0;
      for (const [, L] of lines.order) for (const i of L) if (on(i)) ns += Math.max(0, (paths[i].length >> 1) - 1);
      const li = new Uint32Array(ns * 2), pi = [], groups = [];
      let w = 0;
      for (const [si, L] of lines.order) {
        const off = w, poff = pi.length;
        for (const i of L) {
          if (!on(i)) continue;
          const p = paths[i], s0 = lines.start[i];
          // קו באורך אפס (נקודה ב-CAD): פיקסל אחד
          if (p.length === 4 && p[0] === p[2] && p[1] === p[3]) { pi.push(s0); continue; }
          for (let k = 0; k < (p.length >> 1) - 1; k++) { li[w++] = s0 + k; li[w++] = s0 + k + 1; }
        }
        groups.push({ si, off, cnt: w - off, poff, pcnt: pi.length - poff });
      }
      // מילויים: קבוצות של מילויים באותו צבע שלא חופפים זה לזה, שני ציורים לכל קבוצה (סטנסיל ואז צבע)
      const fan = [], cov = [], batches = [];
      let cur = null;
      lines.fmeta.forEach((m, fi) => {
        if (hid && g.fll && hid[g.fll[fi]]) return;
        const hit = cur && cur.col === m.col && cur.bbs.length < 400 && !cur.bbs.some(b => !(b[2] < m.bb[0] || b[0] > m.bb[2] || b[3] < m.bb[1] || b[1] > m.bb[3]));
        if (!hit) { cur = { col: m.col, bbs: [], foff: fan.length, coff: cov.length }; batches.push(cur); }
        cur.bbs.push(m.bb);
        for (const [s0, n] of m.loops) for (let k = 1; k + 1 < n; k++) fan.push(s0, s0 + k, s0 + k + 1);
        cov.push(m.cov, m.cov + 1, m.cov + 2, m.cov, m.cov + 2, m.cov + 3);
        cur.fcnt = fan.length - cur.foff; cur.ccnt = cov.length - cur.coff;
      });
      const ti = [], tgr = [];
      if (texts) {
        const byPage = texts.pages.map(() => []);
        for (let q = 0; q < texts.nq; q++) {
          const l = texts.tl[q];
          if (hid && l >= 0 && hid[l]) continue;
          const b = q * 4; byPage[texts.pg[q]].push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
        byPage.forEach((a, p) => { tgr.push({ page: p, off: ti.length, cnt: a.length }); for (const x of a) ti.push(x); });
      }
      idx = { li, pi: new Uint32Array(pi), groups, fan: new Uint32Array(fan), cov: new Uint32Array(cov), batches, ti: new Uint32Array(ti), tgr };
      if (R) upIdx();
    }
    // העלאה לכרטיס
    function upIdx() {
      const put = (b, a) => { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a.length ? a : new Uint32Array(1), gl.STATIC_DRAW); };
      put(R.li, idx.li); put(R.pi, idx.pi); put(R.fan, idx.fan); put(R.cov, idx.cov); put(R.ti, idx.ti);
    }
    function upTexts() {
      if (!texts || !R) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, R.tv); gl.bufferData(gl.ARRAY_BUFFER, texts.ab, gl.STATIC_DRAW);
      R.tex.forEach(t => gl.deleteTexture(t));
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      R.tex = texts.pages.map(pg => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, pg.w, pg.h, 0, gl.ALPHA, gl.UNSIGNED_BYTE, pg.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      });
    }
    function init() {
      P = compile(gl, VS_LINE, FS_LINE, ['aPos', 'aDist', 'aCol']);
      Ptx = compile(gl, VS_TEXT, FS_TEXT, ['aPos', 'aUv', 'aHK', 'aCol']);
      const B = () => gl.createBuffer();
      R = { lv: B(), fv: B(), tv: B(), li: B(), pi: B(), fan: B(), cov: B(), ti: B(), tex: [] };
      gl.bindBuffer(gl.ARRAY_BUFFER, R.lv); gl.bufferData(gl.ARRAY_BUFFER, lines.ab, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, R.fv); gl.bufferData(gl.ARRAY_BUFFER, lines.fab, gl.STATIC_DRAW);
      upIdx(); upTexts();
    }
    buildIdx();
    try { init(); } catch (e) { console.warn('PlanGL', e); return null; }
    canvas.addEventListener('webglcontextlost', e => { if (dead) return; e.preventDefault(); lost = true; R = null; o.onLost && o.onLost(); });
    canvas.addEventListener('webglcontextrestored', () => {
      if (dead) return;
      try { init(); lost = false; o.onRestored && o.onRestored(); } catch (e) { console.warn('PlanGL restore', e); }
    });
    // הטקסטים מוכנים ברקע (או מהמטמון): בינתיים רואים כבר את הקווים
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    prepTexts(g, o.hasStyle, o.flip, maxTex, o.cacheId).then(t => {
      if (!t || dead) return;
      texts = t; buildIdx(); upTexts();
      o.onTexts && o.onTexts();
    }).catch(e => console.warn('PlanGL texts', e));

    function attrsLine(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 8);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12);
      gl.disableVertexAttribArray(3);
    }
    function common(u, v) {
      gl.uniform4f(u.uA, v.A[0], v.A[1], v.A[2], v.A[3]);
      gl.uniform2f(u.uC, v.C[0], v.C[1]); gl.uniform2f(u.uP0, v.P0[0], v.P0[1]);
      gl.uniform2f(u.uView, v.W, v.H);
      gl.uniform1f(u.uMono, v.mono ? 1 : 0); gl.uniform3f(u.uFg, v.fg[0], v.fg[1], v.fg[2]);
    }
    const noDash = new Float32Array(8);
    // v: { A:[a,b,c,d] (יחידות שרטוט -> פיקסלים), C:[x,y] (נקודה בשרטוט), P0:[x,y] (היכן היא במסך), W, H, dpr, mono, fg:[r,g,b] 0-1, alpha, sc }
    function render(v) {
      if (lost || !R || gl.isContextLost()) return false;
      const cw = Math.max(1, Math.round(v.W * v.dpr)), ch = Math.max(1, Math.round(v.H * v.dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      canvas.style.width = v.W + 'px'; canvas.style.height = v.H + 'px';
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0); gl.clearStencil(0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const u = P.u;
      gl.useProgram(P.p); common(u, v);
      gl.uniform1i(u.uDashN, 0); gl.uniform1f(u.uSc, v.sc); gl.uniform1f(u.uPt, Math.max(1, v.dpr));
      // מילויים
      if (idx.batches.length) {
        attrsLine(R.fv);
        gl.uniform1f(u.uAlpha, 1);
        gl.enable(gl.STENCIL_TEST); gl.stencilMask(1);
        for (const b of idx.batches) {
          gl.colorMask(false, false, false, false);
          gl.stencilFunc(gl.ALWAYS, 0, 1); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.fan); gl.drawElements(gl.TRIANGLES, b.fcnt, gl.UNSIGNED_INT, b.foff * 4);
          gl.colorMask(true, true, true, true);
          gl.stencilFunc(gl.EQUAL, 1, 1); gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.cov); gl.drawElements(gl.TRIANGLES, b.ccnt, gl.UNSIGNED_INT, b.coff * 4);
        }
        gl.disable(gl.STENCIL_TEST);
      }
      // קווים לפי סגנון (צבע וקווקוו)
      attrsLine(R.lv);
      gl.uniform1f(u.uAlpha, v.alpha);
      for (const gr of idx.groups) {
        const st = o.hasStyle && g.st[gr.si], dash = st && st[1] >= 0 && g.dash && g.dash[st[1]];
        let px = null;
        if (dash) {
          px = dash.map(x => Math.max(x === 0 ? 1 : 0.5, Math.abs(x) * v.sc));
          if (dash[0] < 0) px = px.slice(1).concat(px[0]);
          if (px.length % 2) px = px.concat(px);
          if (px.length > 8 || px.reduce((a, b) => a + b, 0) < 4) px = null;
        }
        if (px) {
          const arr = new Float32Array(8); arr.set(px);
          gl.uniform1fv(u.uDash, arr); gl.uniform1i(u.uDashN, px.length); gl.uniform1f(u.uDashTot, px.reduce((a, b) => a + b, 0));
        } else { gl.uniform1i(u.uDashN, 0); gl.uniform1fv(u.uDash, noDash); }
        if (gr.cnt) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.li); gl.drawElements(gl.LINES, gr.cnt, gl.UNSIGNED_INT, gr.off * 4); }
        if (gr.pcnt) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.pi); gl.drawElements(gl.POINTS, gr.pcnt, gl.UNSIGNED_INT, gr.poff * 4); }
      }
      // טקסטים
      if (texts && R.tex.length && idx.ti.length) {
        const t = Ptx.u;
        gl.useProgram(Ptx.p); common(t, v);
        gl.uniform1f(t.uSc, v.sc); gl.uniform1f(t.uDpr, v.dpr); gl.uniform1i(t.uTex, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, R.tv);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 8);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 28, 16);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 28, 24);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.ti);
        for (const gr of idx.tgr) {
          if (!gr.cnt) continue;
          gl.bindTexture(gl.TEXTURE_2D, R.tex[gr.page]);
          gl.drawElements(gl.TRIANGLES, gr.cnt, gl.UNSIGNED_INT, gr.off * 4);
        }
      }
      return true;
    }
    return {
      render,
      ok: () => !lost && !!R && !gl.isContextLost(),
      textsReady: () => !!texts,
      setHidden(h) { hid = h; buildIdx(); },
      destroy() { dead = true; try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (_) {} },
    };
  }

  root.PlanGL = { create, prepTexts, sdfRect };
})(self);
