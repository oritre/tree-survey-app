// בדיקה: סקר חדש (מכל סוג) נפתח ונשאר פתוח, גם כש"אחורה" הפנימי של סגירת החלון מתעכב (1.288.2).
// הרצה: node tools/nav-test.js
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
    await page.evaluate(() => DB.setKV('appUnlocked', true));
    await page.reload();
    await page.waitForSelector('button.tile.primary');
    const hash = () => page.evaluate(() => location.hash);
    for (const delay of [0, 150]) {
      await page.evaluate(d => {
        const real = window.__back || (window.__back = history.back.bind(history));
        history.back = () => { if (d) setTimeout(real, d); else real(); };
      }, delay);
      for (const type of [0, 1, 2]) {
        await page.locator('button.tile.primary').click();
        await page.locator('.modal button:not(.mb-x)').nth(type).click();
        await page.waitForTimeout(700);
        ok(/^#\/s\/[^/]+\/details$/.test(await hash()) && await page.locator('.home-btn').count() > 0, `סקר חדש סוג ${type + 1} נשאר פתוח (עיכוב ${delay} ms)`);
        await page.evaluate(() => window.__back());
        await page.waitForTimeout(250);
        ok(/^(#\/)?$/.test(await hash()), '  "אחורה" ממנו חוזר לדף הבית');
        await page.evaluate(() => go('#/'));
        await page.waitForSelector('button.tile.primary');
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(fail ? 1 : 0);
})();
