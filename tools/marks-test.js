// בדיקה: "הורד קובץ סימונים (DXF)" מוריד את הסימונים גם בלי קובץ מדידה במכשיר, וגם כשהמדידה עצמה היא DXF (1.293.1).
// הרצה: node tools/marks-test.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});
let fail = 0;
const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) fail++; };

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 }, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(url), r => r.abort());
    const page = await ctx.newPage();
    page.on('pageerror', e => ok(false, 'שגיאה בדף: ' + e.message));
    await page.goto(url);
    await page.waitForSelector('#app > *');
    await page.evaluate(async () => {
      await DB.setKV('appUnlocked', true);
      const mk = (id, o) => DB.putSurvey(Object.assign({ id, type: 'construction', site: id, date: new Date().toLocaleDateString('sv'), created: Date.now(), trees: [
        { id: id + 't', num: '7', species: 'אלון מצוי', notes: '', qty: '', height: '5', f1: '20', f2: '', f3: '', photos: [], px: 208963.9, py: 665614.6, pref: '1C7F' }] }, o));
      await mk('noplan', {});
      await mk('dxfplan', { plan: { id: 'pl1', file: 'medida.dxf', crs: 'itm' } });
      await DB.putPhoto({ id: 'plandwg:pl1', name: 'medida.dxf', blob: new Blob(['ORIGINAL PLAN']) });
    });
    for (const [id, msg] of [['noplan', 'בלי קובץ מדידה (סקר ששוחזר מגיבוי)'], ['dxfplan', 'כשהמדידה עצמה היא DXF']]) {
      await page.goto(url + '#/');
      await page.reload();
      await page.waitForSelector('button.tile.primary');
      await page.evaluate(i => go('#/s/' + i + '/export'), id);
      const b = page.getByRole('button', { name: 'הורד קובץ סימונים (DXF)' });
      await b.waitFor({ timeout: 10000 });
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), b.click()]);
      const txt = d ? fs.readFileSync(await d.path(), 'utf8') : '';
      ok(/AC1009/.test(txt) && /TREES_NUM/.test(txt), 'קובץ הסימונים יורד ' + msg);
    }
    ok(await page.evaluate(async () => (await planFiles(await DB.getSurvey('dxfplan'))).filter(f => f.marks).length) === 1, 'רק קובץ הסימונים מסומן כסימונים (לא המדידה)');
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(fail ? 1 : 0);
})();
