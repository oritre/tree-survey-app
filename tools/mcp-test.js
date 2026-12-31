// בדיקה: שרת ה-MCP (tools/mcp) קורא, עורך ומבטל, והעריכה שלו מתמזגת באפליקציה, גם כשנכתבה על גרסה ישנה של הקובץ (1.296).
// הרצה: node tools/mcp-test.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-test-'));
process.env.ORITREES_DIR = path.join(TMP, 'גיבוי'); process.env.ORITREES_STATE = path.join(TMP, 'state');
let fail = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fail++; };

const T0 = Date.now() - 3600e3, D = process.env.ORITREES_DIR;
const tree = (n, x) => Object.assign({ id: 't' + n, num: String(n), species: 'אורן', notes: '', urgency: '2', pines: null, split: false, photos: [], created: T0 }, x);
const survey = (id, x) => Object.assign({ id, type: 'safety', project: 'ירושלים', site: 'גן א"ב, הרצל 1, ירושלים', siteName: 'גן א"ב', street: 'הרצל 1', city: 'ירושלים', code: '123456', manager: '', date: '2026-12-30',
  trees: [tree(1), tree(2, { photos: [{ id: 'p1', w: 1, h: 1, sub: null, odId: 'OD1', odVer: 0, odName: 'עץ 2 - 1.jpg' }] }), tree(3)], created: T0, updated: T0, odLayout: 2, odFolderId: 'F' + id, odPhotosId: 'P' + id, odDataId: 'D' + id, tgHeaderSent: true }, x);
const file = path.join(D, 'ירושלים', '2026-12-30 גן א ב, הרצל 1, ירושלים (123456)', 'נתוני סקר.json');
const put = s => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(s, null, 1)); };
const get = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const row = (id, code) => ({ id, cells: { c0: code, c1: 'מוסד ' + id, c2: 'x' }, u: T0 });
const list = (id, rows) => ({ id, name: 'רשימה ' + id, type: 'safety', created: T0, updated: T0, cols: [{ id: 'c0', name: 'סמל' }, { id: 'c1', name: 'שם' }, { id: 'c2', name: 'הערות' }], map: { code: { col: 'c0' } }, route: rows.map(r => r.id), rows });

(async () => {
  put(survey('S1'));
  fs.writeFileSync(path.join(D, 'אינדקס סקרים.json'), JSON.stringify({ surveys: [{ id: 'S1', site: 'גן א"ב, הרצל 1, ירושלים', project: 'ירושלים', code: '123456', date: '2026-12-30', trees: 3, finished: false, upd: '2026-12-30', dataId: 'DS1' }] }));
  const LF = path.join(D, 'רשימות עבודה.json');
  fs.writeFileSync(LF, JSON.stringify({ lists: [list('A', [row('a1', '123456'), row('a2', '222222')]), list('B', [row('b1', '123456')])] }));
  const { handle } = require('./mcp/server.js');
  const call = (name, a) => { const r = handle({ method: 'tools/call', params: { name, arguments: a } }); return { t: r.content[0].text, err: !!r.isError }; };

  // ---------- השרת ----------
  ok(call('surveys_find', { q: 'הרצל 123456' }).t.startsWith('1 surveys, 3 trees'), 'חיפוש סקר');
  ok(/\n2\tאורן\t2/.test(call('survey_get', { survey: 'S1' }).t), 'קריאת עצים');
  const orig = fs.readFileSync(file, 'utf8');
  ok(call('survey_edit', { survey: 'S1', trees: [{ tree: '1', set: { notes: 'א' } }, { tree: '99', set: { notes: 'ב' } }] }).err && fs.readFileSync(file, 'utf8') === orig, 'עץ שלא קיים: שגיאה, ושום דבר לא נכתב');
  ok(call('survey_edit', { survey: 'S1', trees: [{ tree: '1', set: { odId: 'x' } }] }).err, 'שדה פנימי: נדחה');
  call('survey_edit', { survey: 'S1', trees: [{ tree: '1', set: { urgency: 'תקין' } }, { tree: '3', set: { notes: 'נוטה' } }] });
  let s = get();
  ok(s.trees[0].num === '' && s.trees[1].num === '1' && s.trees[2].num === '2' && s.trees[2].notes === 'נוטה', 'תקין מוריד מספר ומקדם, והמספרים בבקשה הם מלפני העריכה');
  call('survey_undo', { survey: 'S1' }); s = get(); delete s.odEdits; s.updated = T0;
  ok(JSON.stringify(s, null, 1) === orig, 'ביטול מחזיר בדיוק את הסקר');
  call('list_edit', { list: 'רשימה A', rows: [{ row: 'a1', flag: 'gone', set: { הערות: 'חדש' } }] });
  const L = JSON.parse(fs.readFileSync(LF, 'utf8')).lists;
  ok(L[0].rows[0].flag === 'gone' && L[0].rows[0].cells.c2 === 'חדש' && L[0].rows[0].fu['c:c2'] && L[1].rows[0].flag === 'gone' && !L[0].route.includes('a1') && !L[0].rows[1].flag, 'רשימה: תא, וסימון לאותו מוסד בכל הרשימות');

  // ---------- המיזוג באפליקציה ----------
  const server = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(url), r => r.abort());
  let ver = 1; put(survey('S1'));
  await ctx.exposeFunction('cVer', () => String(ver));
  await ctx.exposeFunction('cRead', () => fs.readFileSync(file, 'utf8'));
  await ctx.exposeFunction('cWrite', t => { fs.writeFileSync(file, t); return ++ver; });
  const page = await ctx.newPage();
  page.on('pageerror', e => ok(false, 'שגיאה בדף: ' + e.message));
  await page.goto(url); await page.waitForSelector('#app > *');
  await page.evaluate(async t => {
    await DB.setKV('appUnlocked', true);
    const D = 'נתוני סקר.json';
    OD.connected = async () => true; OD.clientId = async () => 'x'; OD.folder = async () => 'r'; OD.findFolder = async () => null; OD.findFile = async () => null; OD._list = async () => []; OD.readJson = async () => null; OD.rename = async () => {};
    OD.api = async (m, u) => u.includes('DS1') ? { version: await cVer(), trashed: false } : null;
    OD.download = async id => id === 'DS1' ? new Blob([await cRead()]) : null;
    OD.upload = async (r, n, b) => n === D ? { id: 'DS1', version: await cWrite(await b.text()) } : { id: 'x' };
    const s = JSON.parse(t); await DB.putSurvey(s, false);
    // סבב גיבוי מלא, עד שהוא נגמר
    window.round = async () => { const at = await DB.getKV('syncLastOk', 0); for (let i = 0; i < 100; i++) { Sync.kick(true); await new Promise(r => setTimeout(r, 1700)); if (await DB.getKV('syncLastOk', 0) > at) return; } };
    window.tree = async n => (await DB.getSurvey('S1')).trees.find(x => x.id === 't' + n);
    window.edit = async (n, x) => { const s = await DB.getSurvey('S1'); Object.assign(s.trees.find(x => x.id === 't' + n), x); await DB.putSurvey(s); };
    const now = Date.now; let add = 0; Date.now = () => now() + add; window.skip = () => { add += 61000; }; // משיכה: פעם בדקה
  }, JSON.stringify(survey('S1')));
  const round = () => page.evaluate(async () => { skip(); await round(); });
  await round();

  call('survey_edit', { survey: 'S1', trees: [{ tree: '1', set: { notes: 'מ-Claude' } }] }); ver++;
  await page.evaluate(() => edit(3, { notes: 'מהטאבלט' }));
  await round();
  s = get();
  ok(s.trees[0].notes === 'מ-Claude' && s.trees[2].notes === 'מהטאבלט' && (await page.evaluate(() => tree(1))).notes === 'מ-Claude', 'עריכה בו-זמנית במקומות שונים: שתיהן נשמרות');

  // התיקייה במחשב לא קיבלה עדיין את מה שהטאבלט העלה: העריכה נכתבת על הגרסה הישנה
  const old = fs.readFileSync(file, 'utf8');
  await page.evaluate(() => edit(2, { notes: 'עבודת שטח', species: 'ברוש' }));
  await round();
  ok(get().trees[1].notes === 'עבודת שטח', 'הטאבלט העלה עבודה חדשה');
  fs.writeFileSync(file, old);
  call('survey_edit', { survey: 'S1', trees: [{ tree: '1', set: { species: 'אלון' } }] });
  call('survey_edit', { survey: 'S1', add_trees: [{ num: '7', species: 'זית' }] }); ver++;
  await round();
  s = get(); const local = await page.evaluate(() => DB.getSurvey('S1'));
  for (const [x, w] of [[local, 'בטאבלט'], [s, 'בענן']])
    ok(x.trees[1].notes === 'עבודת שטח' && x.trees[1].species === 'ברוש' && x.trees[0].species === 'אלון' && x.trees.some(t => t.num === '7') && x.trees[1].photos[0].odId === 'OD1', 'עריכה על גרסה ישנה: עבודת הטאבלט נשארת, והעריכה נכנסת, ' + w);
  await browser.close(); server.close(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fail ? `נכשלו ${fail}` : 'הכל תקין'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
