// בדיקה: הורדת קבצים של כמה סקרים (1.293): כל סקר וכל PDF יורדים מהדרייב פעם אחת, ובפעם הבאה רק מה שהשתנה.
// הרצה: node tools/bulk-test.js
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
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(url), r => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', e => ok(false, 'שגיאה בדף: ' + e.message));
  await p.goto(url);
  await p.waitForSelector('#app > *');
  await p.evaluate(async () => { // 12 סקרים: 2 במכשיר, 10 רק בענן. ל-c11 אין PDF בדרייב
    await DB.setKV('appUnlocked', true);
    const ids = [...Array(12).keys()].map(k => 'c' + k);
    const mk = (id, k) => ({ id, type: 'safety', project: 'ירושלים', code: '1000' + k, siteName: 'גן ' + id, street: 'הרצל ' + k, city: 'ירושלים', site: id, date: '2026-12-01', created: 1, updated: 1000, finished: true,
      odReportDir: 'dir' + k % 2, odPdfAt: k === 11 ? 0 : 2000, trees: [{ id: 't' + k, num: '1', species: 'אורן', urgency: '2', notes: 'גיזום', photos: [] }] });
    await DB.setKV('workLists', [{ id: 'L', name: 'כללי ירושלים', project: 'ירושלים', type: 'safety', mapV: 3, created: 1, updated: 1, cols: [{ id: 'c0', name: 'סמל מוסד' }, { id: 'c1', name: 'שם מוסד' }],
      map: { code: { col: 'c0' }, siteName: { col: 'c1' } }, rows: ids.map((i, k) => ({ id: 'r' + i, sid: i, u: 1, cells: { c0: '1000' + k, c1: i } })) }]);
    for (const [k, id] of ids.entries()) if (k < 2) await DB.putSurvey(mk(id, k), false);
    await PdfVec.loadLibs();
    const pdfOf = async n => { const d = await PDFLib.PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(); return new Blob([await d.save()], { type: 'application/pdf' }); };
    const F = window.F = {}, log = window.log = { json: [], pdf: [], list: 0, find: 0, now: 0, max: 0 };
    window.setJson = s => { F['j' + s.id] = { blob: new Blob([JSON.stringify(s)]), md5: 'm' + Math.random(), s }; };
    for (const [k, id] of ids.entries()) { setJson(mk(id, k)); if (k !== 11) F['p' + id] = { blob: await pdfOf(k + 1), dir: 'dir' + k % 2, name: App.reportBase(Object.assign(mk(id, k))) + '.pdf' }; }
    const wait = () => new Promise(r => setTimeout(r, 30));
    OD.connected = async () => true;
    Sync.cloudIndex = async () => ids.map(id => ({ id, dataId: 'j' + id }));
    OD.api = async (m, u) => { await wait(); const f = F[/files\/([^?]+)/.exec(u)[1]]; return f ? { md5Checksum: f.md5 } : null; };
    OD.children = async d => { log.list++; await wait(); return Object.entries(F).filter(([, f]) => f.dir === d).map(([id, f]) => ({ id, name: f.name })); };
    OD.findFile = async () => { log.find++; return null; };
    OD.download = async id => { log[id[0] === 'j' ? 'json' : 'pdf'].push(id); log.max = Math.max(log.max, ++log.now); await wait(); log.now--; return F[id].blob; };
    // מה שהמשתמש עושה: החלון, שלושת הסימונים, ZIP, הורדה
    window.runAll = async () => {
      Object.assign(log, { json: [], pdf: [], list: 0, find: 0, max: 0 });
      const l = await byId('L'), files = [], ui = App.ui, dl = ui.downloadFile;
      ui.downloadFile = (b, n) => files.push([b, n]);
      combinedPdfDialog(l, l.rows, () => ({ k: 'done', t: 'בוצע' }), 'pdf', {});
      const ov = [...document.querySelectorAll('.modal')].pop();
      for (const t of ['קובץ PDF נפרד לכל סקר', 'דוח מנהלים (אקסל)']) [...ov.querySelectorAll('label')].find(x => x.textContent.startsWith(t)).querySelector('input').click();
      ov.querySelector('input[value=zip]').click();
      [...ov.querySelectorAll('button')].find(b => b.textContent.includes('הורדת קבצים')).click();
      for (let i = 0; i < 600 && !/✓|⚠|לא נוצרו/.test(ov.querySelector('[role=status]').textContent); i++) await new Promise(r => setTimeout(r, 50));
      const text = ov.querySelector('[role=status]').textContent;
      ov.remove(); ui.downloadFile = dl;
      const one = files.find(f => f[1].startsWith('ריכוז')), zip = files.find(f => f[1].endsWith('.zip')), x = files.find(f => f[1].endsWith('.xlsx'));
      const pages = one ? (await PDFLib.PDFDocument.load(await one[0].arrayBuffer())).getPageCount() : 0;
      const names = zip ? Object.keys((await JSZip.loadAsync(zip[0])).files) : [];
      const sheet = x ? await (await JSZip.loadAsync(x[0])).file('xl/worksheets/sheet1.xml').async('string') : '';
      return { text, pages, names, rows: (sheet.match(/גיזום/g) || []).length, sheet, json: log.json.slice().sort(), pdf: log.pdf.slice().sort(), list: log.list, find: log.find, max: log.max };
    };
  });
  let r = await p.evaluate(() => runAll());
  ok(r.json.length === 10 && new Set(r.json).size === 10, `הורדה ראשונה: כל סקר מהענן ירד פעם אחת (${r.json.length})`);
  ok(r.pdf.length === 11 && new Set(r.pdf).size === 11, `כל PDF ירד פעם אחת לריכוז ול-ZIP ביחד (${r.pdf.length})`);
  ok(r.list === 2 && r.find === 0, `קריאה אחת לכל תיקייה (${r.list})`);
  ok(r.max > 1 && r.max <= 6, `כמה הורדות במקביל (${r.max})`);
  ok(r.pages >= 67 && r.names.length === 12 && r.rows === 12, `ריכוז ${r.pages} עמודים, ZIP ${r.names.length} קבצים, דוח מנהלים ${r.rows} עצים: ${r.text}`);
  const pages = r.pages, order = r.names;
  r = await p.evaluate(() => runAll());
  ok(!r.json.length && !r.pdf.length && !r.list, `הורדה שנייה: כלום לא ירד שוב (${r.json.length}/${r.pdf.length})`);
  ok(r.pages === pages && r.names.join() === order.join() && r.rows === 12, 'והקבצים זהים');
  // סקר אחד השתנה במכשיר אחר, וה-PDF שלו הועלה מחדש
  r = await p.evaluate(() => { const s = F.jc5.s; s.trees[0].notes = 'כריתה'; s.updated = 3000; s.odPdfAt = 4000; setJson(s); return runAll(); });
  ok(r.json.join() === 'jc5' && r.pdf.join() === 'pc5', `סקר שהשתנה: רק הוא יורד (${r.json} ${r.pdf})`);
  ok(/כריתה/.test(r.sheet) && r.rows === 11, 'ודוח המנהלים מעודכן');
  // סקר במכשיר שנערך כאן ועוד לא הועלה PDF: מופק מחדש, לא הישן
  r = await p.evaluate(async () => { const s = await DB.getSurvey('c1'); s.trees.push(Object.assign({}, s.trees[0], { id: 'x', num: '2' })); await DB.putSurvey(s); return runAll(); });
  ok(!r.pdf.length && r.rows === 12 && r.names.length === 12, 'סקר שנערך במכשיר: מופק PDF חדש');
  // רק נתונים (דוח מנהלים לבד) דרך אותה פונקציה, ופינוי ישנים
  const idx = await p.evaluate(async () => {
    const n = Object.keys(await DB.getKV('bulkIdx', {})).length, ix = await DB.getKV('bulkIdx', {});
    ix['pdf:c3'].at = Date.now() - 40 * 864e5; await DB.setKV('bulkIdx', ix); await bulkTidy();
    return { n, gone: !(await DB.getKV('bulk:pdf:c3', null)), left: !!(await DB.getKV('bulk:pdf:c4', null)) };
  });
  ok(idx.n === 22 && idx.gone && idx.left, `פינוי: רק מה שלא היה בשימוש 30 יום (${idx.n})`);
  await browser.close(); server.close();
  console.log(fail ? `✗ ${fail} נכשלו` : '✓ הכל עבר');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
