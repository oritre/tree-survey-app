// עבודה בלי קליטה: שומר את קבצי האפליקציה במטמון
const CACHE = 'tree-survey-v1.206.1';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'vendor/jszip.min.js', 'js/core.js', 'js/excel.js',
  'js/db.js', 'js/telegram.js', 'js/gis.js', 'js/geo.js', 'js/gdrive.js', 'js/sync.js', 'js/annotate.js', 'js/print.js', 'js/camera.js', 'js/voice.js', 'js/gemini.js', 'js/reports.js', 'js/importer.js', 'js/construction-data.js', 'js/construction.js', 'js/construction-pdf.js', 'js/dwgplan.js', 'js/planformats.js', 'js/planview.js', 'template/construction.xltm', 'template/yaala.xlsx', 'js/pdfvec.js', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js', 'js/quotes.js', 'js/quote-print.js', 'js/quotes-ui.js', 'template/quotes/construction.dotx', 'template/quotes/construction-tlv.dotx', 'template/quotes/stability.dotx', 'js/cadlink.js', 'js/listdocs.js', 'js/mapextras.js', 'js/skills.js', 'js/worklists.js', 'js/app.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/proj4.min.js', 'template/survey.xltm', 'template/layout.json', 'template/letterhead.png', 'template/footer.png', 'template/build-logo.png', 'template/build-footer.png', 'js/signature.js', 'fonts/arimo-hebrew-400.ttf', 'fonts/arimo-hebrew-700.ttf', 'fonts/arimo-latin-400.ttf', 'fonts/arimo-latin-700.ttf', 'fonts/arimo-hebrew-400-normal.woff2', 'fonts/arimo-hebrew-700-normal.woff2', 'fonts/arimo-latin-400-normal.woff2', 'fonts/arimo-latin-700-normal.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// החותמת כבר לא באתר. במכשיר שהיא שמורה אצלו במטמון של גרסה קודמת, היא עוברת למטמון פרטי
// שלא נמחק, והאפליקציה מעבירה אותה משם למכשיר ולגוגל דרייב (js/signature.js)
const PRIVATE = 'tree-survey-private';
// קוראי ה-DWG (11MB) וה-PDF: לא בהתקנה, אלא בפעם הראשונה שטוענים מדידה, ונשמרים במטמון משלהם שלא נמחק בכל עדכון גרסה
const DWG = 'tree-survey-readers-1';
async function keepStamp(keys) {
  for (const k of keys) {
    if (k === CACHE || k === PRIVATE || k === DWG) continue;
    const r = await (await caches.open(k)).match('template/stamp.png', { ignoreSearch: true });
    if (r && r.ok) { await (await caches.open(PRIVATE)).put('signature.png', r); return; }
  }
}
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => keepStamp(keys).catch(() => {}).then(() => Promise.all(keys.filter(k => k !== CACHE && k !== PRIVATE && k !== DWG).map(k => caches.delete(k)))))
    .then(() => self.clients.claim()));
});
// קודם מהרשת (כדי לקבל עדכונים), ואם אין קליטה מהמטמון
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/vendor\/(libredwg|pdfjs)\//.test(url.pathname)) {
    e.respondWith(caches.open(DWG).then(c => c.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  e.respondWith(fromCacheFirst(e.request));
});
// (1.206) פתיחה מיידית: קבצי האפליקציה מוגשים קודם מהעותק שבטלפון, בלי לחכות לרשת בכלל (גם בקליטה חלשה).
// העדכונים לא נתקעים: הדפדפן בודק את sw.js ברקע בכל פתיחה, גרסה חדשה מורידה את כל הקבצים למטמון חדש,
// והאפליקציה נטענת מחדש לבד ברגע שקט (js/app.js, controllerchange). כך אף פעם לא מתערבבים קבצים משתי גרסאות.
// קובץ שלא במטמון של הגרסה (לא ברשימה FILES): כמו קודם, מהרשת עם המתנה קצרה
async function fromCacheFirst(req) {
  try {
    const c = await caches.open(CACHE);
    const hit = (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await c.match('index.html') : undefined);
    if (hit) return hit;
  } catch (_) {}
  return fromNetOrCache(req);
}
// קודם מהרשת (כדי לקבל עדכונים), ואם אין קליטה מהמטמון.
// קליטה חלשה: הבקשה לרשת יכולה להיתקע דקות בלי להיכשל, והאפליקציה לא נפתחת. לכן אם אין תשובה תוך 2.5 שניות
// (או שהמכשיר יודע שאין רשת) מגישים מיד מהמטמון, והתשובה מהרשת אם תגיע מאוחר יותר רק מעדכנת את המטמון
const NET_WAIT = 2500;
// אחרי בקשה אחת שנתקעה, ב-30 השניות הבאות שאר הקבצים מוגשים מיד מהמטמון (בלי לחכות 2.5 שניות לכל אחד)
let slowUntil = 0;
async function fromNetOrCache(req) {
  const cached = () => caches.match(req, { ignoreSearch: true });
  const save = res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); } return res; };
  // no-cache: לא להשתמש בעותק הישן שהדפדפן שומר 10 דקות, כדי שעדכון יגיע מיד
  const net = fetch(req, { cache: 'no-cache' }).then(save);
  net.catch(() => {});
  const fallback = async () => (await cached()) || (req.mode === 'navigate' ? await caches.match('index.html') : undefined);
  if ((self.navigator && self.navigator.onLine === false) || Date.now() < slowUntil) { const r = await fallback(); if (r) return r; }
  const timer = new Promise(res => setTimeout(() => res('slow'), NET_WAIT));
  const first = await Promise.race([net.then(r => r, () => 'fail'), timer]);
  if (first !== 'slow' && first !== 'fail') return first;
  slowUntil = Date.now() + 30000;
  const r = await fallback();
  if (r) return r;
  if (first === 'slow') return net.catch(() => Response.error()); // אין עותק במטמון: ממשיכים לחכות לרשת
  return Response.error();
}
