// בדיקה: שינוי ברשימת עבודה לא הולך לאיבוד בין שני מכשירים (1.291). דרייב מדומה, שני דפדפנים נפרדים.
// הרצה: node tools/list-sync-test.js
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
const wait = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now() - 3600e3;
const seed = () => ({ lists: [{ id: 'L', name: 'כללי', type: 'safety', mapV: 3, created: T0, updated: T0,
  cols: [{ id: 'c1', name: 'שם המוסד' }, { id: 'c2', name: 'כתובת' }],
  map: { siteName: { col: 'c1' }, street: { col: 'c2' }, city: { col: '' }, code: { col: '' }, manager: { col: '' }, hood: { col: '' }, kabat: { col: '' } },
  route: ['a', 'b', 'c'], rows: ['a', 'b', 'c'].map(i => ({ id: i, cells: { c1: 'מוסד ' + i, c2: 'רחוב ' + i }, u: T0 })) }] });

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  // עולם = דרייב מדומה + שני מכשירים
  async function world() {
    const w = { cloud: seed(), ver: 1, writes: 0, down: {}, slow: {} };
    w.row = id => w.cloud.lists[0].rows.find(r => r.id === id);
    const device = async name => {
      const ctx = await browser.newContext({ serviceWorkers: 'block' });
      await ctx.route(u => !u.href.startsWith(url), r => r.abort());
      const net = () => { if (w.down[name]) throw new Error('אין רשת'); };
      await ctx.exposeFunction('cRead', () => { net(); return JSON.stringify(w.cloud); });
      await ctx.exposeFunction('cVer', () => { net(); return String(w.ver); });
      await ctx.exposeFunction('cWrite', async t => { if (w.slow[name]) await wait(w.slow[name]); net(); w.cloud = JSON.parse(t); w.writes++; return ++w.ver; });
      const p = await ctx.newPage();
      p.on('pageerror', e => ok(false, 'שגיאה בדף: ' + e.message));
      await p.goto(url);
      await p.waitForSelector('#app > *');
      await p.evaluate(async c => { await DB.setKV('appUnlocked', true); await DB.setKV('workLists', JSON.parse(c).lists); }, JSON.stringify(w.cloud));
      await p.addInitScript(() => window.addEventListener('DOMContentLoaded', () => {
        const F = 'רשימות עבודה.json';
        OD.connected = async () => true; OD.folder = async () => 'r'; OD.findFolder = async () => null;
        OD.readJson = async (r, n) => n === F ? JSON.parse(await cRead()) : null;
        OD.upload = async (r, n, b) => n === F ? { id: 'f', version: await cWrite(await b.text()) } : { id: 'x' };
        OD.version = async () => cVer();
        Sync.kick = () => {};
        window.edit = async (id, fn) => { const l = await byId('L'), r = l.rows.find(x => x.id === id); new Function('r', 'l', fn)(r, l); r.u = Date.now(); await save(l); };
        window.mark = async (id, f) => { const l = await byId('L'); await setFlag(l, l.rows.find(x => x.id === id), f, null); };
        window.stored = async id => (await DB.getKV('workLists')).find(x => x.id === 'L').rows.find(r => r.id === id);
      }));
      await p.reload();
      await p.waitForSelector('#app > *');
      return p;
    };
    [w.A, w.B] = await Promise.all([device('A'), device('B')]);
    await wait(8000); // משימות ההפעלה
    w.sync = async () => { for (const p of [w.A, w.B, w.A]) await p.evaluate(() => sync(true)); };
    w.close = () => Promise.all([w.A, w.B].map(p => p.context().close()));
    return w;
  }
  const tests = [
    async w => { // 1: העלאה שנכשלה
      w.down.A = true; await w.A.evaluate(() => mark('a', 'gone')); await wait(2500);
      ok(/ממתין לסנכרון/.test(await w.A.evaluate(() => syncText())), 'העלאה שנכשלה: מוצג "ממתין לסנכרון"');
      w.down.A = false; await wait(11000);
      ok(w.row('a').flag === 'gone', 'העלאה שנכשלה: עלתה לבד כשהרשת חזרה');
      ok(!/ממתין לסנכרון/.test(await w.A.evaluate(() => syncText())), 'והחיווי ירד');
      w.down.A = true; await w.A.evaluate(() => mark('b', 'gone')); await wait(2000); await w.A.reload(); await w.A.waitForSelector('#app > *'); await wait(5000);
      ok(/ממתין לסנכרון/.test(await w.A.evaluate(() => syncText())), 'אחרי סגירה ופתיחה בלי רשת: עדיין "ממתין לסנכרון"');
    },
    async w => { // 2: שני מכשירים כותבים יחד
      w.slow.B = 1500; await w.B.evaluate(() => edit('c', "r.cells.c2='חדש'")); await wait(200); await w.A.evaluate(() => mark('a', 'gone')); await wait(4000);
      ok(w.row('a').flag !== 'gone', '(התנגשות שוחזרה: הסימון נדרס בדרייב)');
      await wait(15000);
      ok(w.row('a').flag === 'gone' && w.row('c').cells.c2 === 'חדש', 'כתיבה בו זמנית: שני השינויים בדרייב');
    },
    async w => { // 3: אותה שורה, שדות שונים + ניתוק סקר, הסרת סימון, מסלול, ובלי העלאות חוזרות
      w.down.B = true; await w.A.evaluate(() => mark('a', 'gone')); await wait(2500);
      await w.B.evaluate(() => edit('a', "r.geo={lat:31.7,lon:35.2,key:'k'}; r.cells.c2='תוקן'")); w.down.B = false; await w.sync();
      const has = r => r.flag === 'gone' && r.geo && r.cells.c2 === 'תוקן';
      ok(has(w.row('a')) && has(await w.A.evaluate(() => stored('a'))) && has(await w.B.evaluate(() => stored('a'))), 'אותה שורה בשני מכשירים: הסימון, המיקום והתיקון נשארו בכולם');
      ok(!w.cloud.lists[0].route.includes('a'), 'השורה ירדה מהמסלול ולא חזרה');
      await w.B.evaluate(() => mark('a', null)); await w.sync();
      ok(!w.row('a').flag && !w.row('a').flagAt && !(await w.A.evaluate(() => stored('a'))).flag, 'הסרת הסימון עוברת לכל המכשירים');
      await w.A.evaluate(() => edit('b', "r.sid='s1'")); await w.sync();
      await w.B.evaluate(() => edit('b', 'delete r.sid; r.unlinkAt=Date.now()')); await w.A.evaluate(() => edit('b', "r.cells.c1='שם'")); await w.sync();
      ok(!w.row('b').sid && w.row('b').cells.c1 === 'שם', 'ניתוק סקר נשמר גם כשהשורה נערכה במכשיר אחר');
      const n = w.writes; await w.sync(); await w.sync();
      ok(w.writes === n, 'בלי שינוי אין העלאות חוזרות');
      await w.A.evaluate(async () => { const l = await byId('L'), old = JSON.stringify(l); l.rows[2].cells.c2 = 'טעות'; l.rows[2].u = Date.now(); await save(l); });
      await w.sync();
      await w.A.evaluate(async c2 => { const l = await byId('L'), d = JSON.parse(JSON.stringify(l)); d.rows[2].cells.c2 = c2; delete d.rows[2].fu; const r = l.rows[2]; r.cells.c2 = c2; delete r.fu; r.u = Date.now(); await save(l, true); }, 'רחוב c');
      await w.sync();
      ok(w.row('c').cells.c2 === 'רחוב c' && (await w.B.evaluate(() => stored('c'))).cells.c2 === 'רחוב c', 'ביטול (חזרה למצב ישן של השורה) לא מתבטל בסנכרון');
    },
    async w => { // 4: עותק ישן של הרשימה באותו מכשיר (איתור כתובות ברקע, מסך פתוח)
      await w.A.evaluate(async () => { window.old = await byId('L'); window.oldRow = old.rows[0]; });
      await w.B.evaluate(() => edit('c', "r.cells.c2='מהטלפון'")); await wait(2500); await w.A.evaluate(() => sync(true));
      w.down.A = true; await w.A.evaluate(() => mark('a', 'gone'));
      await w.A.evaluate(async () => { oldRow.geo = { lat: 31, lon: 35, key: 'k' }; oldRow.u = Date.now(); await save(old); });
      const r = await w.A.evaluate(() => stored('a'));
      ok(r.flag === 'gone' && !!r.geo, 'שמירה של עותק ישן: הסימון נשאר והמיקום נוסף');
      ok(await w.A.evaluate(() => old.rows[0] === oldRow && old.rows[2].cells.c2 === 'מהטלפון'), 'המסך הפתוח קיבל את השינוי באותם אובייקטים');
      w.down.A = false; await w.sync();
      ok(w.row('a').flag === 'gone' && !!w.row('a').geo && w.row('c').cells.c2 === 'מהטלפון', 'והכל הגיע לדרייב');
    },
  ];
  try {
    await Promise.all(tests.map(async t => { const w = await world(); await t(w); await w.close(); }));
  } catch (e) { ok(false, e.stack); } finally { await browser.close(); server.close(); }
  process.exit(fail ? 1 : 0);
})();
