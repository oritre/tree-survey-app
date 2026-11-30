// ניתוב בלי קליטה (1.210, ori): רשת הכבישים של כל הארץ (מ-OpenStreetMap, נבנית באתר ע"י tools/build-roads.py)
// יורדת פעם אחת לטאבלט (כ-10MB, מטמון קבוע של ה-Service Worker) ומחושבים בה זמני נסיעה ומסלול בלי אינטרנט.
// Roads.ready() -> true אם הרשת בטאבלט. Roads.table(pts) -> מטריצת שניות. Roads.route(pts) -> { line, km, min }
(function (root) {
  const BASE = 'routing/';
  const CACHE = 'tree-survey-readers-1'; // אותו מטמון קבוע של קוראי ה-DWG (sw.js), לא נמחק בעדכון גרסה
  let G = null, loading = null, info = null;
  const WALK = 15 / 3.6; // מהתחנה עד הכביש: 15 קמ"ש
  function hav(a1, o1, a2, o2) {
    const r = Math.PI / 180, x = Math.sin((a2 - a1) * r / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin((o2 - o1) * r / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(x));
  }
  function parse(buf) {
    const dv = new DataView(buf);
    if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'RDS1') throw new Error('קובץ כבישים לא תקין');
    const N = dv.getUint32(4, true), M = dv.getUint32(8, true);
    let p = 12;
    const lat = new Int32Array(buf, p, N); p += 4 * N;
    const lon = new Int32Array(buf, p, N); p += 4 * N;
    const off = new Uint32Array(buf, p, N + 1); p += 4 * (N + 1);
    const to = new Uint32Array(buf, p, M); p += 4 * M;
    const t = new Uint16Array(buf.slice(p, p + 2 * M)); // ייתכן שלא מיושר ל-4
    // אינדקס מרחבי: תאים של 0.01 מעלה (כ-1 ק"מ)
    const cells = new Map();
    for (let i = 0; i < N; i++) {
      const k = Math.floor(lat[i] / 1e4) * 100000 + Math.floor(lon[i] / 1e4);
      let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(i);
    }
    return { N, M, lat, lon, off, to, t, cells, dist: new Float64Array(N).fill(Infinity), prev: new Int32Array(N).fill(-1) };
  }
  async function cachedOrNet(url, timeout) {
    const c = await caches.open(CACHE).catch(() => null);
    const hit = c && await c.match(url);
    if (hit) return hit;
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-cache' }); if (r.ok && c) await c.put(url, r.clone()); return r.ok ? r : null; }
    finally { clearTimeout(tm); }
  }
  // טעינה: הקובץ מהטאבלט אם כבר ירד. index.json נבדק ברשת (שבוע לכל היותר) כדי לקבל רשת מעודכנת
  async function load(opts = {}) {
    if (G) return G;
    if (loading) return loading;
    loading = (async () => {
      let ix = null;
      try { ix = JSON.parse(localStorage.getItem('roadsIx') || 'null'); } catch (_) {}
      const old = !ix || Date.now() - (ix.t || 0) > 7 * 864e5;
      if ((old || opts.check) && navigator.onLine !== false) {
        try {
          const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
          const r = await fetch(BASE + 'index.json', { signal: ctl.signal, cache: 'no-cache' }); clearTimeout(tm);
          if (r.ok) { const j = await r.json(); if (j && j.file) { ix = Object.assign(j, { t: Date.now() }); try { localStorage.setItem('roadsIx', JSON.stringify(ix)); } catch (_) {} } }
        } catch (_) {}
      }
      if (!ix || !ix.file) throw new Error('רשת הכבישים עוד לא ירדה לטאבלט');
      let res = await cachedOrNet(BASE + ix.file, opts.timeout || 120000);
      if (!res) throw new Error('רשת הכבישים לא ירדה');
      G = parse(await res.arrayBuffer());
      info = ix;
      // מנקה גרסאות קודמות של הקובץ
      caches.open(CACHE).then(c => c.keys().then(ks => ks.forEach(k => { if (/\/routing\/roads-.*\.bin$/.test(k.url) && !k.url.endsWith(ix.file)) c.delete(k); }))).catch(() => {});
      return G;
    })();
    try { return await loading; } catch (e) { loading = null; throw e; }
  }
  // האם הקובץ כבר בטאבלט (בלי להוריד)
  async function have() {
    if (G) return true;
    let ix = null; try { ix = JSON.parse(localStorage.getItem('roadsIx') || 'null'); } catch (_) {}
    if (!ix || !ix.file) return false;
    const c = await caches.open(CACHE).catch(() => null);
    return !!(c && await c.match(BASE + ix.file));
  }
  // הצומת הקרוב לנקודה (עד 2 ק"מ)
  function snap(p) {
    const la = Math.round(p.lat * 1e6), lo = Math.round(p.lon * 1e6);
    const ci = Math.floor(la / 1e4), cj = Math.floor(lo / 1e4);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 2 && (best < 0 || r <= 1); r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = G.cells.get((ci + di) * 100000 + (cj + dj)); if (!a) continue;
        for (const i of a) { const d = hav(p.lat, p.lon, G.lat[i] / 1e6, G.lon[i] / 1e6); if (d < bd) { bd = d; best = i; } }
      }
    }
    return best >= 0 && bd < 2000 ? { i: best, s: bd / WALK } : null;
  }
  // דייקסטרה מצומת אחד עד שכל היעדים נמצאו. מחזיר את הצמתים שנגעו בהם (לאיפוס)
  function dijkstra(src, targets) {
    const { off, to, t, dist, prev } = G;
    const touched = [src];
    dist[src] = 0; prev[src] = -1;
    let left = new Set(targets); left.delete(src);
    const hk = [0], hn = [src]; // ערימה בינארית
    const push = (k, n) => { hk.push(k); hn.push(n); let i = hk.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= hk[i]) break; [hk[p], hk[i]] = [hk[i], hk[p]]; [hn[p], hn[i]] = [hn[i], hn[p]]; i = p; } };
    const pop = () => { const n = hn[0], k = hk[0], lk = hk.pop(), ln = hn.pop(); if (hk.length) { hk[0] = lk; hn[0] = ln; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hk.length && hk[l] < hk[m]) m = l; if (r < hk.length && hk[r] < hk[m]) m = r; if (m === i) break; [hk[m], hk[i]] = [hk[i], hk[m]]; [hn[m], hn[i]] = [hn[i], hn[m]]; i = m; } } return [k, n]; };
    while (hk.length && left.size) {
      const [k, u] = pop();
      if (k > dist[u]) continue;
      left.delete(u);
      for (let e = off[u]; e < off[u + 1]; e++) {
        const v = to[e], nk = k + t[e];
        if (nk < dist[v]) { if (dist[v] === Infinity) touched.push(v); dist[v] = nk; prev[v] = u; push(nk, v); }
      }
    }
    return touched;
  }
  function reset(touched) { for (const i of touched) { G.dist[i] = Infinity; G.prev[i] = -1; } }
  // מטריצת זמני נסיעה בשניות (כמו OSRM table). null בזוג שאין ביניהם דרך
  function table(pts) {
    const sn = pts.map(snap);
    const tg = [...new Set(sn.filter(Boolean).map(s => s.i))];
    return sn.map((a, i) => {
      if (!a) return pts.map((_, j) => (i === j ? 0 : null));
      const touched = dijkstra(a.i, tg);
      const row = sn.map((b, j) => i === j ? 0 : !b ? null : G.dist[b.i] === Infinity ? null : G.dist[b.i] / 10 + a.s + b.s);
      reset(touched);
      return row;
    });
  }
  // מסלול לציור: קו לאורך הצמתים, ק"מ ודקות
  function route(pts) {
    const out = { line: [], km: 0, min: 0 };
    const sn = pts.map(snap);
    for (let k = 0; k < pts.length - 1; k++) {
      const a = sn[k], b = sn[k + 1];
      if (!a || !b) { out.line.push([pts[k].lat, pts[k].lon], [pts[k + 1].lat, pts[k + 1].lon]); out.km += hav(pts[k].lat, pts[k].lon, pts[k + 1].lat, pts[k + 1].lon) / 1000; continue; }
      const touched = dijkstra(a.i, [b.i]);
      const seg = [];
      if (G.dist[b.i] !== Infinity) { for (let v = b.i; v >= 0; v = G.prev[v]) { seg.push([G.lat[v] / 1e6, G.lon[v] / 1e6]); if (v === a.i) break; } seg.reverse(); out.min += (G.dist[b.i] / 10 + a.s + b.s) / 60; }
      reset(touched);
      const part = [[pts[k].lat, pts[k].lon], ...seg, [pts[k + 1].lat, pts[k + 1].lon]];
      for (let i = 1; i < part.length; i++) out.km += hav(part[i - 1][0], part[i - 1][1], part[i][0], part[i][1]) / 1000;
      out.line.push(...part);
    }
    return out;
  }
  root.Roads = {
    load, have, info: () => info,
    ready: () => !!G,
    async table(pts) { await load(); return table(pts); },
    async route(pts) { await load(); return route(pts); },
  };
})(window);
