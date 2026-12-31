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
    // (1.295.0) עמודת "סיבת כריתה": רק כשנבחרה בפרטי הסקר, ב-PDF ובאקסל. הכותרת תמיד "טבלת מידע סטטוס עצים"
    const report = () => page.evaluate(async () => {
      const s = await DB.getSurvey('s1'), from = PdfVec.fromHtml;
      let html = '';
      PdfVec.fromHtml = (p, o) => { html = p.join(''); return from(p, o); };
      const pdf = await ConstructionPdf.build(s, null); PdfVec.fromHtml = from;
      const tpl = await (await fetch('template/construction.xltm')).arrayBuffer();
      const xl = await Construction.buildWorkbook(tpl, s, null);
      const zip = await JSZip.loadAsync(xl);
      window.outFiles = [new Uint8Array(await pdf.blob.arrayBuffer()), xl];
      return { html, sheet: await zip.file('xl/worksheets/sheet1.xml').async('string') };
    });
    const keep = async (name) => { if (process.env.OUT) for (const [i, ext] of ['pdf', 'xlsm'].entries())
      fs.writeFileSync(path.join(process.env.OUT, name + '.' + ext), Buffer.from(await page.evaluate(i => Array.from(window.outFiles[i]), i))); };
    const off = await report(); await keep('off');
    ok([off.html, off.sheet].every(x => x.includes('טבלת מידע סטטוס עצים') && !x.includes('סיבת כריתה')), 'בלי הבחירה: הכותרת החדשה ובלי העמודה');
    ok(!off.html.includes('מידע מרכזת'), 'הכותרת הישנה לא בדוח');
    await page.evaluate(() => go('#/s/s1/trees/t/t1'));
    await page.getByLabel('הערות וטיפול מומלץ').waitFor();
    ok(await page.getByLabel('סיבת כריתה').count() === 0, 'בלי הבחירה: אין שדה בכרטיס העץ');
    await page.evaluate(() => go('#/s/s1/details'));
    await page.getByLabel('עמודת "סיבת כריתה" בדוח').check();
    if (process.env.OUT) await page.getByLabel('עמודת "סיבת כריתה" בדוח').locator('../..').screenshot({ path: path.join(process.env.OUT, 'details.png') });
    await page.evaluate(() => go('#/s/s1/trees/t/t1'));
    await page.getByLabel('סיבת כריתה').fill('בתחום הבינוי & הדרך');
    if (process.env.OUT) await page.screenshot({ path: path.join(process.env.OUT, 'editor.png') });
    await page.evaluate(() => saveNow());
    if (process.env.OUT) await page.evaluate(async () => {   // סקר גדול לבדיקה בעין
      const s = await DB.getSurvey('s1'), st = ['כריתה', 'שימור', 'העתקה'];
      for (let i = 0; i < 60; i++) s.trees.push(Object.assign({}, s.trees[0], { id: 'x' + i, num: String(20 + i), photos: [], status: st[i % 3],
        cutReason: i % 3 ? '' : i % 2 ? 'בתחום הבינוי' : 'העץ נמצא בתוואי הדרך המתוכננת, ואין אפשרות לשמר אותו בגלל חפירה עמוקה בתחום השורשים' }));
      await DB.putSurvey(s);
    });
    const on = await report(); await keep('on');
    ok(/סטאטוס מוצע<\/th><th[^>]*>סיבת כריתה<\/th>/.test(on.html) && on.html.includes('בתחום הבינוי &amp; הדרך'), 'PDF: העמודה אחרי (משמאל ל) סטטוס מוצע, עם הטקסט');
    ok(/r="BD10"[^>]*><is><t[^>]*>סיבת כריתה/.test(on.sheet) && /r="BD11"[^>]*><is><t[^>]*>בתחום הבינוי &amp; הדרך/.test(on.sheet), 'אקסל: העמודה ב-BD עם הטקסט');
    await page.evaluate(() => go('#/s/s1/export')); await page.getByText('3. דוח PDF').waitFor();
    if (process.env.OUT) await page.getByText('3. דוח PDF').locator('..').screenshot({ path: path.join(process.env.OUT, 'card.png') });
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(fail ? 1 : 0);
})();
