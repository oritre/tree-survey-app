// בדיקה אוטומטית שהאפליקציה נפתחת בלי רשת ובקליטה חלשה, ושעדכון חדש מגיע לבד.
// רצה לפני כל עלייה לאוויר (.github/workflows/pages.yml). אם היא נכשלת, הגרסה לא עולה.
// הרצה מקומית: node tools/offline-test.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const VER = /tree-survey-v(\d+\.\d+\.\d+)/.exec(sw)[1];
const FILES = JSON.parse(/const FILES = (\[[^\]]*\]);/.exec(sw)[1].replace(/'/g, '"'));
let fail = 0;
const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) fail++; };

// 1. כל קובץ ברשימת המטמון קיים (אחרת ההתקנה של גרסה חדשה נכשלת והטלפון נשאר בגרסה הישנה)
const missing = FILES.filter(f => f !== './' && !fs.existsSync(path.join(ROOT, f)));
ok(!missing.length, 'כל קבצי המטמון קיימים' + (missing.length ? ': חסר ' + missing.join(', ') : ''));
// 2. כל קובץ שהדף טוען בפתיחה נמצא ברשימת המטמון (אחרת בלי רשת הוא חסר)
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const used = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
const notCached = used.filter(u => !FILES.includes(u));
ok(!notCached.length, 'כל מה שנטען בפתיחה שמור במטמון' + (notCached.length ? ': חסר ' + notCached.join(', ') : ''));
const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
ok(appJs.includes(`APP_VERSION = '${VER}'`), `מספר הגרסה ב-app.js זהה ל-sw.js (${VER})`);

// שרת מקומי. mode: 'ok' רגיל, 'hang' = קליטה חלשה (בקשות נתקעות), newVer = מגיש גרסה חדשה של sw.js/app.js
const srv = { mode: 'ok', newVer: null };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  if (srv.mode === 'hang') return; // לא עונים בכלל
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(f);
  if (srv.newVer && (p === '/sw.js' || p === '/js/app.js')) body = Buffer.from(body.toString().split(VER).join(srv.newVer));
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
  res.end(body);
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 } });
  // אתרים חיצוניים (גוגל, מפות): חסומים, כמו בשטח
  await ctx.route(u => !u.href.startsWith(url), r => r.abort());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const opened = async (ms) => {
    const t0 = Date.now();
    try { await page.waitForFunction(() => { const a = document.getElementById('app'); return a && a.children.length && !/האפליקציה לא נפתחה/.test(a.textContent); }, null, { timeout: ms }); return Date.now() - t0; } catch (_) { return -1; }
  };
  try {
    await page.goto(url);
    ok(await opened(15000) >= 0, 'נפתחת עם רשת');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
    await page.waitForFunction(v => caches.has('tree-survey-v' + v), VER, { timeout: 30000 });

    // מצב טיסה
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    let t = await opened(5000);
    ok(t >= 0, `נפתחת במצב טיסה${t >= 0 ? ` (${t} ms)` : ''}`);
    await ctx.setOffline(false);

    // קליטה חלשה: השרת לא עונה בכלל. חייבת להיפתח מיד מהעותק שבטלפון
    srv.mode = 'hang';
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
    t = await opened(3000);
    ok(t >= 0, `נפתחת מיד בקליטה חלשה${t >= 0 ? ` (${t} ms)` : ''}`);
    srv.mode = 'ok';

    // עדכון: גרסה חדשה באתר. נפתחת קודם מהטלפון, ואז הגרסה החדשה יורדת ונטענת לבד
    const NEW = '99.0.0';
    srv.newVer = NEW;
    await page.evaluate(() => { window.__old = 1; });
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r && r.update()));
    await page.waitForFunction(v => caches.has('tree-survey-v' + v), NEW, { timeout: 30000 }).catch(() => {});
    ok(await page.evaluate(v => caches.has('tree-survey-v' + v), NEW).catch(() => false), 'גרסה חדשה ירדה לטלפון ברקע');
    // האפליקציה ברקע וחוזרת: נטענת מחדש לבד לגרסה החדשה
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }).catch(() => {});
    await page.waitForFunction(() => !window.__old, null, { timeout: 15000 }).catch(() => {});
    await opened(10000);
    const js = await page.evaluate(() => fetch('js/app.js').then(r => r.text())).catch(() => '');
    ok(await page.evaluate(() => !window.__old).catch(() => false) && js.includes(`APP_VERSION = '${NEW}'`), 'הגרסה החדשה נטענה לבד');
    const old = await page.evaluate(v => caches.has('tree-survey-v' + v), VER);
    ok(!old, 'המטמון של הגרסה הקודמת נמחק');
    // (1.222) כפתור הרענון כשיש גרסה חדשה באתר: מוריד אותה ונטען ישר בה
    const NEW2 = '99.1.0';
    srv.newVer = NEW2;
    await page.evaluate(() => { window.__old = 1; });
    await page.waitForSelector('.refresh-btn', { timeout: 10000 }).catch(() => {});
    await page.click('.refresh-btn').catch(() => {});
    await page.waitForFunction(() => !window.__old, null, { timeout: 40000 }).catch(() => {});
    await opened(10000);
    const js2 = await page.evaluate(() => fetch('js/app.js').then(r => r.text())).catch(() => '');
    ok(js2.includes(`APP_VERSION = '${NEW2}'`), 'כפתור הרענון מעדכן לגרסה החדשה');
    ok(!errs.length, 'אין שגיאות' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fail ? `\n${fail} בדיקות נכשלו` : '\nהכול עבר');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
