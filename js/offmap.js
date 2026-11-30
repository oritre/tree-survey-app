// מפת כל הארץ בלי קליטה (1.209, ori): מפת OpenStreetMap של ישראל (Protomaps, קובץ PMTiles של כ-150MB, נבנה באתר ע"י
// tools/build-basemap.sh ומחולק לחלקים של 40MB). יורדת לטאבלט מההגדרות ("מפה וניתוב לאופליין") ונשמרת במטמון קבוע.
// בכל מפה באפליקציה: כשאין קליטה, או כשאריחי גוגל לא נטענים, היא מופיעה מתחת לבד (OffMap.attach). עם קליטה רואים גוגל כרגיל
(function (root) {
  const BASE = 'basemap/';
  const CACHE = 'tree-survey-offmap-1';
  let parts = null, pm = null, libP = null, info = null;
  const getIx = () => { try { return JSON.parse(localStorage.getItem('offmapIx') || 'null'); } catch (_) { return null; } };
  const setIx = ix => { try { localStorage.setItem('offmapIx', JSON.stringify(ix)); } catch (_) {} };
  const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('טעינה נכשלה: ' + src)); document.head.append(s); });
  const lib = () => libP || (libP = (async () => { if (!root.pmtiles) await script('vendor/pmtiles.min.js'); if (!root.protomapsL) await script('vendor/protomaps-leaflet.min.js'); })().catch(e => { libP = null; throw e; }));

  // האם כל החלקים בטאבלט
  async function have() {
    const ix = getIx(); if (!ix || !ix.parts) return false;
    const c = await caches.open(CACHE).catch(() => null); if (!c) return false;
    for (const p of ix.parts) if (!(await c.match(BASE + p.f))) return false;
    return true;
  }
  async function status() {
    const ix = getIx();
    return { have: await have(), ix };
  }
  // הורדה (או עדכון) מהאתר. ממשיכה מאיפה שנעצרה: חלק שכבר במטמון לא יורד שוב
  async function download(onProg, signal) {
    const r = await fetch(BASE + 'index.json', { cache: 'no-cache', signal });
    if (!r.ok) throw new Error('המפה עוד לא מוכנה באתר (' + r.status + ')');
    const ix = await r.json();
    if (!ix || !ix.parts || !ix.parts.length) throw new Error('המפה עוד לא מוכנה באתר');
    const c = await caches.open(CACHE);
    const total = ix.parts.reduce((s, p) => s + p.b, 0);
    let done = 0;
    for (const p of ix.parts) {
      if (await c.match(BASE + p.f)) { done += p.b; onProg && onProg(done, total); continue; }
      const res = await fetch(BASE + p.f, { cache: 'no-cache', signal });
      if (!res.ok || !res.body) throw new Error('הורדה נכשלה (' + res.status + ')');
      const rd = res.body.getReader(), chunks = [];
      let got = 0;
      for (;;) { const { done: end, value } = await rd.read(); if (end) break; chunks.push(value); got += value.length; onProg && onProg(done + got, total); }
      if (got !== p.b) throw new Error('הקובץ ירד חלקית, נסה שוב');
      await c.put(BASE + p.f, new Response(new Blob(chunks), { headers: { 'content-type': 'application/octet-stream' } }));
      done += p.b;
    }
    setIx(Object.assign(ix, { t: Date.now() }));
    // מוחק חלקים של גרסאות קודמות
    const keep = new Set(ix.parts.map(p => p.f));
    for (const k of await c.keys()) { const f = k.url.split('/').pop(); if (!keep.has(f)) await c.delete(k); }
    parts = null; pm = null;
    return ix;
  }
  async function remove() { await caches.delete(CACHE); try { localStorage.removeItem('offmapIx'); } catch (_) {} parts = null; pm = null; }
  // קורא בתים מהחלקים השמורים (Blob בדיסק, בלי לטעון 150MB לזיכרון)
  async function openParts() {
    if (parts) return parts;
    const ix = getIx(); if (!ix || !ix.parts) throw new Error('אין מפה בטאבלט');
    const c = await caches.open(CACHE);
    const out = []; let off = 0;
    for (const p of ix.parts) { const res = await c.match(BASE + p.f); if (!res) throw new Error('חסר חלק של המפה'); const b = await res.blob(); out.push({ off, b }); off += b.size; }
    info = ix;
    return (parts = out);
  }
  const source = {
    getKey: () => 'offmap:' + ((getIx() || {}).file || ''),
    async getBytes(offset, length) {
      const ps = await openParts(), bufs = [];
      let want = length, pos = offset;
      for (const p of ps) {
        if (want <= 0) break;
        const end = p.off + p.b.size; if (pos >= end) continue;
        const s = pos - p.off, n = Math.min(want, p.b.size - s);
        bufs.push(await p.b.slice(s, s + n).arrayBuffer()); pos += n; want -= n;
      }
      if (bufs.length === 1) return { data: bufs[0] };
      const all = new Uint8Array(length - want); let k = 0; for (const b of bufs) { all.set(new Uint8Array(b), k); k += b.byteLength; }
      return { data: all.buffer };
    },
  };
  async function layer() {
    await lib();
    if (!pm) pm = new root.pmtiles.PMTiles(source);
    const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    return root.protomapsL.leafletLayer({ url: pm, flavor: dark ? 'dark' : 'light', lang: 'he', maxDataZoom: 15, maxZoom: 22, zIndex: 0, attribution: '© OpenStreetMap' });
  }
  // מחבר את המפה השמורה למפה: מופיעה מתחת לשכבת הרקע כשאין קליטה או כשהאריחים שלה נכשלים
  function attach(map, base) {
    if (!map || map._offmap) return;
    const st = map._offmap = { on: false, errs: [] };
    const show = async () => {
      if (st.on || !map._loaded && !map._container) return;
      st.on = true;
      try {
        if (!(await have())) { st.on = false; return; }
        const ly = await layer();
        if (!map._container || !map._container.isConnected) return;
        ly.addTo(map); ly.bringToBack && ly.bringToBack(); st.layer = ly;
      } catch (e) { st.on = false; console.warn('offmap', e); }
    };
    if (navigator.onLine === false) show();
    const onOff = () => show();
    window.addEventListener('offline', onOff);
    map.on('unload', () => window.removeEventListener('offline', onOff));
    if (base && base.on) base.on('tileerror', () => { const now = Date.now(); st.errs = st.errs.filter(t => now - t < 20000); st.errs.push(now); if (st.errs.length >= 3) show(); });
  }
  root.OffMap = { have, status, download, remove, attach, info: () => info || getIx() };
})(window);
