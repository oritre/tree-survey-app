// בדיקה: דוח PDF של סקר לבנייה יורד עם נספח התמונות ובלעדיו (1.294.0).
// הרצה: node tools/construction-pdf-test.js   (OUT=<תיקייה> שומר את הקבצים)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { PDFDocument } = require('../vendor/pdf-lib.min.js');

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
      const c = document.createElement('canvas'); c.width = 400; c.height = 300;
      const x = c.getContext('2d'); x.fillStyle = '#2a7'; x.fillRect(0, 0, 400, 300);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      await DB.putPhoto({ id: 'ph1', blob });
      await DB.putSurvey({ id: 's1', type: 'construction', site: 'הרב קוק 82', date: new Date().toLocaleDateString('sv'), created: Date.now(), trees: [
        { id: 't1', num: '7', species: 'אלון מצוי', notes: '', qty: '', height: '5', f1: '20', f2: '', f3: '', photos: [{ id: 'ph1', inReport: true }] }] });
    });
    await page.reload();
    await page.waitForSelector('button.tile.primary');
    await page.evaluate(() => go('#/s/s1/export'));
    // הדפדפן בלי מסך מחזיר "download" לשם בעברית, לכן השם נקרא מהקישור עצמו
    await page.evaluate(() => { const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.dlName = this.download; return c.call(this); }; });
    const get = async name => {
      const b = page.getByRole('button', { name, exact: true });
      await b.waitFor({ timeout: 10000 });
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), b.click()]);
      const doc = await PDFDocument.load(fs.readFileSync(await d.path()));
      const file = await page.evaluate(() => window.dlName || '');
      if (process.env.OUT) fs.copyFileSync(await d.path(), path.join(process.env.OUT, file));
      return { name: file, pages: doc.getPageCount() };
    };
    const full = await get('הורד PDF מלא'), bare = await get('הורד PDF בלי תמונות');
    console.log(full, bare);
    ok(await page.evaluate(async () => Construction.photoSlots((await DB.getSurvey('s1')).trees).length) === 1, 'לסקר הבדיקה יש תמונה לדוח');
    ok(bare.pages > 0 && full.pages === bare.pages + 1, 'PDF בלי תמונות = המלא פחות עמוד התמונות');
    ok(bare.name !== full.name && /בלי.תמונות/.test(bare.name), 'שם קובץ נפרד');
    if (process.env.OUT) await page.getByText('3. דוח PDF').locator('..').screenshot({ path: path.join(process.env.OUT, 'card.png') });
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(fail ? 1 : 0);
})();
