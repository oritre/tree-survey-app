// בדיקת מפת כל הארץ לאופליין (js/offmap.js) עם הקובץ שנבנה (tools/build-basemap.sh): הורדה מההגדרות, ואז בלי רשת המפה מצוירת.
// הרצה: node tools/offmap-test.js  (צריך basemap/ בתיקיית האתר)
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((q, s) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Content-Length': fs.statSync(f).size });
  fs.createReadStream(f).pipe(s);
});
let fail = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fail++; };
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 800, height: 1280 } });
  await ctx.route(u => !u.href.startsWith(url), r => r.abort()); // גוגל וכו' לא זמינים
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (/offmap|error/i.test(m.text())) console.log('console:', m.text().slice(0, 200)); });
  await p.goto(url); await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
  await p.evaluate(() => { location.hash = '#/settings'; });
  await p.click('text=הורד / עדכן מפה וניתוב לאופליין');
  const t0 = Date.now();
  await p.waitForFunction(() => /✓ מפת כל הארץ בטאבלט/.test(document.body.textContent), null, { timeout: 180000 }).catch(() => {});
  ok(await p.evaluate(() => /✓ מפת כל הארץ בטאבלט/.test(document.body.textContent)), `המפה ירדה (${Math.round((Date.now() - t0) / 1000)} שניות)`);
  await p.evaluate(async () => {
    const rows = [[31.7784, 35.2066], [31.7700, 35.2150], [31.7620, 35.2000]].map(([lat, lon], i) => ({ id: 'r' + i, cells: { c1: 'מוסד ' + i }, geo: { lat, lon, key: 'k' + i, exact: true, manual: true } }));
    await DB.setKV('workLists', [{ id: 'L1', name: 'בדיקה', cols: [{ id: 'c1', name: 'שם המוסד' }], map: {}, hide: [], mapV: 3, created: Date.now(), rows, route: rows.map(r => r.id), start: { mode: 'none', addr: '' } }]);
  });
  await ctx.setOffline(true);
  await p.reload(); await p.waitForTimeout(1500);
  await p.evaluate(() => { location.hash = '#/lists/L1/route'; });
  await p.waitForTimeout(12000);
  const st = await p.evaluate(() => {
    const cs = [...document.querySelectorAll('.leaflet-tile-pane canvas')];
    const colors = new Set(); let painted = 0, total = 0;
    for (const c of cs) { try { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4 * 97) { total++; if (d[i + 3]) { painted++; colors.add((d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3)); } } } catch (_) {} }
    return { canvases: cs.length, painted, total, colors: colors.size };
  });
  console.log('canvas', JSON.stringify(st));
  ok(st.canvases > 0 && st.colors > 8, 'מפת כל הארץ מצוירת בלי רשת');
  await p.screenshot({ path: path.join(ROOT, 'offmap-shot.png') });
  ok(!errs.length, 'אין שגיאות' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
