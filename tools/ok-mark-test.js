// בדיקה: "תקין" בשם הקובץ של מוסד שכולו תקין, וגיליון "מצב המוסדות" בדוח מנהלים (1.292).
// הרצה: node tools/ok-mark-test.js [תיקייה לצילום מסך]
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
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 800, height: 1200 }, deviceScaleFactor: 2 });
  await ctx.route(u => !u.href.startsWith(url), r => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', e => ok(false, 'שגיאה בדף: ' + e.message));
  await p.goto(url);
  await p.waitForSelector('#app > *');
  const T = (urgency, notes, o) => Object.assign({ id: 't' + Math.random(), num: urgency === 'תקין' ? '' : '1', species: 'אורן', urgency, notes, photos: [] }, o);
  const S = {
    a: { trees: [T('תקין', 'תקין'), T('תקין', '')] },
    b: { trees: [T('תקין', 'תקין'), T('2', 'גיזום יבשים')] },
    c: { trees: [T('כ', '')] },
    d: { trees: [T('', 'שיח קוצני')] },
    e: { trees: [], finished: true },
    f: { trees: [] },
    g: { trees: [T('תקין', 'תקין'), T('1', 'לא להתייחסות', { ref: true })] },
  };
  const want = { a: 'תקין', b: 'לא תקין', c: 'לא תקין', d: 'לא תקין', e: 'תקין', f: 'טרם נסקר', g: 'תקין' };
  await p.evaluate(async S => {
    await DB.setKV('appUnlocked', true);
    const ids = Object.keys(S);
    // בלי כישור שנבחר, כמו אצל ori: הכלל לפי שם הרשימה
    await DB.setKV('workLists', [{ id: 'L', name: 'כללי ירושלים', project: 'ירושלים', type: 'safety', mapV: 3, created: 1, updated: 1,
      cols: [{ id: 'c0', name: 'סמל מוסד' }, { id: 'c1', name: 'סוג מוסד' }, { id: 'c2', name: 'שם מוסד' }, { id: 'c3', name: 'כתובת' }, { id: 'c4', name: 'עיר' }, { id: 'c5', name: 'טלפון 1' }, { id: 'c6', name: 'מפקח עבודה' }],
      map: { code: { col: 'c0' }, siteName: { col: 'c1', more: ['c2'] }, street: { col: 'c3' }, city: { col: 'c4' }, kabat: { col: 'c6' } }, route: ids,
      rows: ids.map((i, k) => ({ id: 'r' + i, sid: i, u: 1, cells: { c0: '10000' + k, c1: 'גן', c2: 'מוסד ' + i, c3: 'הרצל ' + (k + 1), c4: 'ירושלים', c5: '02-555000' + k, c6: 'דוד' } })) }]);
    for (const [k, i] of ids.entries()) await DB.putSurvey(Object.assign({ id: i, type: 'safety', project: 'ירושלים', code: '10000' + k, siteName: 'גן מוסד ' + i, street: 'הרצל ' + (k + 1), city: 'ירושלים', site: i, date: '2026-12-01', created: 1, updated: 1 }, S[i]));
    await DB.putSurvey({ id: 'z', type: 'safety', project: 'אחר', siteName: 'מחוץ לרשימה', street: 'א 1', site: 'z', date: '2026-12-01', created: 1, updated: 1, trees: S.a.trees });
  }, S);
  await p.reload();
  await p.waitForSelector('#app > *');
  const names = await p.evaluate(async () => {
    const h0 = Sync.hashSurvey(await DB.getSurvey('a'));
    await kabatToSurveys(new Map((await DB.allSurveys()).map(s => [s.id, s])));
    const out = { same: h0.split(':')[0].length > 0 };
    for (const s of await DB.allSurveys()) out[s.id] = App.reportBase(s);
    const a = await DB.getSurvey('a'); delete a.odOkName; const b = Object.assign({}, a, { odOkName: true });
    out.same = Sync.hashSurvey(a) === Sync.hashSurvey(b);
    return out;
  });
  for (const i in want) ok(names[i].startsWith('תקין 10000') === (want[i] === 'תקין') && names[i].includes('10000'), `שם קובץ ${i}: ${names[i]}`);
  ok(names.z === 'מחוץ לרשימה א 1', 'סקר מחוץ לירושלים: השם לא השתנה: ' + names.z);
  ok(names.same, 'הסימון לא נחשב שינוי בסקר');
  const sheet = () => p.evaluate(async () => {
    const r = await buildManagersReport(await byId('L'), () => {}, ['rb', 'ra', 'rc', 'rd', 're', 'rf', 'rg']);
    const z = await JSZip.loadAsync(r.blob), rd = async n => { const d = new DOMParser().parseFromString(await z.file(n).async('string'), 'text/xml'); return [...d.querySelectorAll('row')].map(x => [...x.querySelectorAll('c')].map(c => c.textContent)); };
    return { tabs: (await z.file('xl/workbook.xml').async('string')).match(/<sheet name="[^"]+/g), one: await rd('xl/worksheets/sheet1.xml'), two: await rd('xl/worksheets/sheet2.xml'), b64: await z.generateAsync({ type: 'base64' }) };
  });
  let r = await sheet();
  ok(r.tabs.length === 2, 'שני גיליונות: ' + r.tabs.join(' '));
  ok(r.two[3].join() === 'סמל מוסד,שם מוסד,כתובת,עיר,מצב', 'עמודות רגילות: ' + r.two[3].join());
  ok(r.two.slice(4).map(x => x[1] + '=' + x[4]).join() === ['b', 'a', 'c', 'd', 'e', 'f', 'g'].map(i => `מוסד ${i}=${want[i]}`).join(), 'מצב כל מוסד, לפי הסדר: ' + r.two.slice(4).map(x => x[1] + '=' + x[4]).join());
  ok(r.one.length === 5 + 3, 'גיליון ראשון: 3 עצים לטיפול');
  // חלון ההורדה: בחירת עמודות
  await p.evaluate(async () => { const l = await byId('L'); combinedPdfDialog(l, l.rows, () => ({ k: 'done', t: 'בוצע' }), 'pdf', {}); });
  ok(!(await p.locator('.modal details').isVisible()), 'הבחירה מוסתרת כשדוח מנהלים לא מסומן');
  await p.getByLabel('דוח מנהלים (אקסל)').check();
  await p.locator('.modal details summary').click();
  await p.getByRole('button', { name: '+ מפקח עבודה' }).click();
  await p.getByRole('button', { name: '+ תאריך הסקר' }).click();
  await p.getByRole('button', { name: /^4\. עיר/ }).click();
  if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'dialog.png') });
  r = await sheet();
  ok(r.two[3].join() === 'סמל מוסד,שם מוסד,כתובת,מפקח עבודה,תאריך הסקר,מצב', 'אחרי בחירה: ' + r.two[3].join());
  ok(r.two[4].join() === '100001,מוסד b,הרצל 2,דוד,01/12/2026,לא תקין', 'שורה: ' + r.two[4].join());
  if (process.argv[2]) fs.writeFileSync(path.join(process.argv[2], 'report.xlsx'), Buffer.from(r.b64, 'base64'));
  // המצב השתנה מאז ההעלאה: הקובץ בדרייב מקבל שם חדש, בלי עותק שני
  const files = await p.evaluate(async () => {
    const F = new Map(), base = '100000 גן מוסד a הרצל 1'; F.set('1', base + '.pdf');
    OD.connected = async () => true; OD.folder = async () => 'dir'; OD.findFolder = async () => null; OD.children = async () => []; OD.foldersNamed = async () => []; OD.readJson = async () => null;
    OD.findFile = async (d, n) => { const e = [...F].find(x => x[1] === n); return e ? { id: e[0], name: n } : null; };
    OD.api = async (m, u, b) => { const id = /files\/([^?]+)/.exec(u)[1]; if (m === 'PATCH' && b.trashed) F.delete(id); else if (m === 'PATCH' && b.name) F.set(id, b.name); return { id }; };
    OD.upload = async (d, n) => { if (![...F.values()].includes(n)) F.set('n' + F.size, n); return { id: 'x', name: n }; };
    const s = await DB.getSurvey('a'), out = [];
    Object.assign(s, { odRepNames: [base + '.pdf'], odReportDir: 'dir', odFolderId: 'dir', odPlaces: { 'ירושלים / דוד': 'dir' }, odReportPlace: 'ירושלים / דוד' });
    const up = async () => { await Sync.uploadPdf(s, { name: App.reportBase(s) + '.pdf', blob: new Blob(['x']) }); out.push([...F].map(x => x.join(':')).join('|')); };
    await up(); s.trees[0].urgency = '2'; await up();
    return out;
  });
  ok(files[0] === '1:תקין 100000 גן מוסד a הרצל 1.pdf', 'דרייב, נהיה תקין: ' + files[0]);
  ok(files[1] === '1:100000 גן מוסד a הרצל 1.pdf', 'דרייב, חזר ללא תקין: ' + files[1]);
  await browser.close(); server.close();
  console.log(fail ? `✗ ${fail} נכשלו` : '✓ הכל עבר');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
