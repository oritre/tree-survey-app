// בדיקה: הורדת קבצים של כמה סקרים (1.293): כל סקר וכל PDF יורדים מהדרייב פעם אחת לכל מה שסומן, ולא נשמרים במכשיר.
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
  const kvs = () => p.evaluate(() => new Promise(res => { const q = indexedDB.open('tree-survey'); q.onsuccess = () => { const t = q.result.transaction(['kv', 'surveys', 'photos']), out = [];
    for (const n of ['kv', 'surveys', 'photos']) t.objectStore(n).getAllKeys().onsuccess = e => out.push(...e.target.result.map(k => n + '/' + k)); t.oncomplete = () => { q.result.close(); res(out.sort()); }; }; }));
  const before = await kvs();
  let r = await p.evaluate(() => runAll());
  ok(r.json.length === 10 && new Set(r.json).size === 10, `הורדה ראשונה: כל סקר מהענן ירד פעם אחת (${r.json.length})`);
  ok(r.pdf.length === 11 && new Set(r.pdf).size === 11, `כל PDF ירד פעם אחת לריכוז ול-ZIP ביחד (${r.pdf.length})`);
  ok(r.list === 2 && r.find === 0, `קריאה אחת לכל תיקייה (${r.list})`);
  ok(r.max > 1 && r.max <= 8, `כמה הורדות במקביל (${r.max})`);
  ok(r.pages >= 67 && r.names.length === 12 && r.rows === 12, `ריכוז ${r.pages} עמודים, ZIP ${r.names.length} קבצים, דוח מנהלים ${r.rows} עצים: ${r.text}`);
  const added = (await kvs()).filter(k => !before.includes(k));
  ok(!added.length, 'כלום לא נשאר במכשיר: ' + (added.join() || 'אין חדש'));
  // סקר אחד השתנה במכשיר אחר, וה-PDF שלו הועלה מחדש
  r = await p.evaluate(() => { const s = F.jc5.s; s.trees[0].notes = 'כריתה'; s.updated = 3000; s.odPdfAt = 4000; setJson(s); return runAll(); });
  ok(/כריתה/.test(r.sheet) && r.rows === 11, 'ודוח המנהלים מעודכן');
  // סקר במכשיר שנערך כאן ועוד לא הועלה PDF: מופק מחדש, לא הישן
  r = await p.evaluate(async () => { const s = await DB.getSurvey('c1'); s.trees.push(Object.assign({}, s.trees[0], { id: 'x', num: '2' })); await DB.putSurvey(s); return runAll(); });
  ok(!r.pdf.includes('pc1') && r.rows === 12 && r.names.length === 12, 'סקר שנערך במכשיר: מופק PDF חדש');
  // (1.294) סקר שנגעו בו אחרי ה-PDF בלי לשנות את הדוח (מסמכים, מפקח עבודה, שכונה, טופס): ה-PDF שבדרייב משמש
  r = await p.evaluate(async () => {
    for (const id of ['c6', 'c7', 'c8', 'c9']) { // c6, c8: PDF עם חתימה (1.294). c7, c9: PDF ישן שיש לו רק odReportHash
      const s = F['j' + id].s;
      if (id === 'c6' || id === 'c8') s.odPdfSig = { at: s.odPdfAt, sig: Sync.pdfSig(s) };
      else {
        Object.assign(s, { finishPending: true, finished: false, kabatProj: 'ירושלים', kabat: 'משה כהן' });
        s.odReportHash = Sync.hashSurvey(s); s.odReportAt = s.odPdfAt + 3000;
        Object.assign(s, { finishPending: false, finished: true, finishedAt: 5000 });
      }
      Object.assign(s, { updated: 9000, kabat: 'רמי לוי', hood: 'גילה', docs: [{ id: 'd' }], threats: [{ id: 'f' }], snapDay: '2026-12-20', pinesMode: true });
      if (id === 'c8' || id === 'c9') s.trees[0].notes = 'כריתה דחופה';
      setJson(s);
    }
    const l = await byId('L'); l.supCol = { id: 'c1', name: 'מפקח', old: [{ id: 'kb', name: 'קב"ט' }] }; l.rows[0].cells.kb = 'משה כהן / דני';
    await DB.setKV('workLists', await all());
    return runAll();
  });
  ok(r.pdf.includes('pc6') && r.pdf.includes('pc7'), 'נגעו בסקר בלי לשנות את הדוח: ה-PDF שבדרייב משמש (עם חתימה, וגם ישן בלי חתימה)');
  ok(!r.pdf.includes('pc8') && !r.pdf.includes('pc9') && r.names.length === 12, 'עץ השתנה אחרי ה-PDF: מופק מחדש, לא הישן');
  // (1.294) סינון עמודה בטבלה: סינון קודם שמור (רמי), מבטלים "בחר הכל" ובוחרים אחמד. חלון ההורדה נפתח בלי סינון
  await p.evaluate(async () => {
    const l = await byId('L'); l.rows.forEach((x, i) => { x.cells.c1 = ['אחמד', 'דני', 'רמי'][i % 3]; });
    await DB.setKV('workLists', await all()); await DB.setKV('wlView:L', { filt: { c1: ['רמי'] }, w: {} }); appLocked = false; location.hash = '#/lists/L';
  });
  const thBtn = '.wl-table th:has-text("שם מוסד") button', row = t => `.wl-pop-list label:has-text("${t}")`;
  const filt = () => p.evaluate(async () => ((await DB.getKV('wlView:L')).filt.c1 || []).join());
  const okPop = async () => { await p.click('.wl-pop-foot .primary'); await p.waitForTimeout(100); };
  await p.waitForSelector(thBtn); await p.click(thBtn);
  ok((await p.textContent('.wl-pop-list label:nth-child(2)')).includes('רמי') && await p.$eval('.wl-pop-list input', e => e.indeterminate), 'סינון קיים: הערך המסומן ראשון, ו"בחר הכל" מוצג כחלקי');
  await p.click(row('בחר הכל')); await p.click(row('אחמד')); await okPop();
  ok(await filt() === 'אחמד', 'ביטול "בחר הכל" ובחירת אחמד: רק אחמד (' + await filt() + ')');
  await p.click(thBtn); await p.fill('.wl-pop input[type=search]', 'דני'); await p.click(row('דני')); await okPop();
  ok(await filt() === 'דני', 'חיפוש ובחירה: רק מה שנבחר (' + await filt() + ')');
  await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('הורדת קבצים של כמה סקרים')).click());
  const dlg = await p.textContent('.modal');
  ok(!dlg.includes('נקה סינון') && /נבחרו (\d+) מתוך \1/.test(dlg) && !dlg.includes('(מוצגים'), 'חלון ההורדה נפתח בלי הסינון של הטבלה');
  await browser.close(); server.close();
  console.log(fail ? `✗ ${fail} נכשלו` : '✓ הכל עבר');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
