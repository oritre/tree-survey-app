// עבודה בלי קליטה: שומר את קבצי האפליקציה במטמון
const CACHE = 'tree-survey-v1.296.0';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'vendor/jszip.min.js', 'js/core.js', 'js/excel.js',
  'js/db.js', 'js/undo.js', 'js/telegram.js', 'js/tgread.js', 'js/gis.js', 'js/geo.js', 'js/gdrive.js', 'js/winlock.js', 'js/mcpedits.js', 'js/sync.js', 'js/oldclean.js', 'js/annotate.js', 'js/print.js', 'js/camera.js', 'js/reports.js', 'js/importer.js', 'js/construction-data.js', 'js/construction.js', 'js/construction-pdf.js', 'js/dwgplan.js', 'js/planformats.js', 'js/plandwf.js', 'js/plangl.js', 'js/planview.js', 'js/planworker.js', 'template/construction.xltm', 'template/yaala.xlsx', 'js/pdfvec.js', 'js/planpdf.js', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js', 'js/quotes.js', 'js/quote-print.js', 'js/quotes-ui.js', 'template/quotes/construction.dotx', 'template/quotes/construction-tlv.dotx', 'template/quotes/stability.dotx', 'js/cadlink.js', 'js/gdoclink.js', 'js/listdocs.js', 'js/threats.js', 'template/threats/ministry.jpg', 'template/threats/forest-officer.jpg', 'js/mapextras.js', 'js/skills.js', 'js/roads.js', 'js/offmap.js', 'vendor/pmtiles.min.js', 'vendor/protomaps-leaflet.min.js', 'js/app-base.js', 'js/wl-merge.js', 'js/wl-base.js', 'js/wl-open.js', 'js/wl-same.js', 'js/wl-assign.js', 'js/wl-screens.js', 'js/wl-prev.js', 'js/wl-pdf.js', 'js/wl-geo.js', 'js/wl-route.js', 'js/worklists.js', 'js/app-home.js', 'js/app-plan.js', 'js/app-cloud.js', 'js/app-summary.js', 'js/app-survey.js', 'js/app-join.js', 'js/app-trees.js', 'js/app-editor.js', 'js/app-photos.js', 'js/app-export.js', 'js/app-bulk.js', 'js/app-threats.js', 'js/app-settings.js', 'js/app.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/proj4.min.js', 'template/survey.xltm', 'template/layout.json', 'template/letterhead.png', 'template/footer.png', 'template/build-logo.png', 'template/build-footer.png', 'js/signature.js', 'fonts/arimo-hebrew-400.ttf', 'fonts/arimo-hebrew-700.ttf', 'fonts/arimo-latin-400.ttf', 'fonts/arimo-latin-700.ttf', 'fonts/arimo-hebrew-400-normal.woff2', 'fonts/arimo-hebrew-700-normal.woff2', 'fonts/arimo-latin-400-normal.woff2', 'fonts/arimo-latin-700-normal.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// החותמת כבר לא באתר. במכשיר שהיא שמורה אצלו במטמון של גרסה קודמת, היא עוברת למטמון פרטי
// שלא נמחק, והאפליקציה מעבירה אותה משם למכשיר ולגוגל דרייב (js/signature.js)
const PRIVATE = 'tree-survey-private';
// קוראי ה-DWG (11MB) וה-PDF: לא בהתקנה, אלא בפעם הראשונה שטוענים מדידה, ונשמרים במטמון משלהם שלא נמחק בכל עדכון גרסה
const DWG = 'tree-survey-readers-1';
// (1.210) אריחי מפת הרקע (גוגל / Esri) נשמרים בטאבלט במטמון משלהם שלא נמחק בעדכון גרסה:
// אזור שכבר ראית במפה מופיע מיד גם בקליטה חלשה או בלי קליטה
const TILES = 'tree-survey-tiles-1';
// (1.228) מפת כל הארץ לאופליין (js/offmap.js). עד 1.227 נמחקה בכל עדכון גרסה, ולכן "נעלמה" אחרי שירדה
const OFFMAP = 'tree-survey-offmap-1';
const KEEP = [PRIVATE, DWG, TILES, OFFMAP];
const TILE_HOST = /^(mt[0-3]\.google\.com|server\.arcgisonline\.com)$/;
const TILE_MAX = 20000, TILE_AGE = 60 * 864e5;
async function keepStamp(keys) {
  for (const k of keys) {
    if (k === CACHE || KEEP.includes(k)) continue;
    const r = await (await caches.open(k)).match('template/stamp.png', { ignoreSearch: true });
    if (r && r.ok) { await (await caches.open(PRIVATE)).put('signature.png', r); return; }
  }
}
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => keepStamp(keys).catch(() => {}).then(() => Promise.all(keys.filter(k => k !== CACHE && !KEEP.includes(k)).map(k => caches.delete(k)))))
    .then(() => self.clients.claim()));
});
// קודם מהרשת (כדי לקבל עדכונים), ואם אין קליטה מהמטמון
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && TILE_HOST.test(url.hostname)) { e.respondWith(tile(e.request)); return; }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // (1.210) רשת הכבישים לניתוב בלי קליטה: js/roads.js שומר אותה בעצמו במטמון הקבוע
  if (/\/(routing|basemap)\//.test(url.pathname)) return;
  if (/\/vendor\/(libredwg|pdfjs|mtcute)\//.test(url.pathname)) {
    e.respondWith(caches.open(DWG).then(c => c.match(e.request, { ignoreSearch: !/\/mtcute\//.test(url.pathname) }).then(hit => hit || fetch(e.request).then(res => {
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

// אריח מפה: מהמטמון אם יש (ומרענן ברקע אם ישן), אחרת מהרשת ונשמר. בקשת CORS כדי שהתשובה לא תהיה "אטומה"
// (תשובה אטומה תופסת בדפדפן הרבה מקום במטמון). מחזירים ישר אחרי נכשל => המפה מנסה שכבה חלופית
let tileCount = -1;
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req.url);
  const get = async () => {
    let res;
    try { res = await fetch(req.url, { mode: 'cors', credentials: 'omit' }); } catch (_) { res = null; }
    if (!res) return fetch(req); // שרת בלי CORS: כמו בלי Service Worker
    if (res.ok && /^image\//.test(res.headers.get('content-type') || '')) {
      const h = new Headers(res.headers); h.set('x-saved', String(Date.now()));
      const body = await res.clone().blob();
      c.put(req.url, new Response(body, { status: 200, headers: h })).then(trimTiles).catch(() => {});
    }
    return res;
  };
  if (hit) {
    if (Date.now() - (+hit.headers.get('x-saved') || 0) > TILE_AGE) get().catch(() => {});
    return hit;
  }
  try { return await get(); } catch (_) { return Response.error(); }
}
// לא יותר מ-20000 אריחים (בערך 250MB): הישנים ביותר נמחקים
async function trimTiles() {
  if (tileCount >= 0 && ++tileCount < TILE_MAX) return;
  const c = await caches.open(TILES), keys = await c.keys();
  tileCount = keys.length;
  if (keys.length <= TILE_MAX) return;
  const drop = keys.slice(0, keys.length - Math.floor(TILE_MAX * 0.9));
  for (const k of drop) await c.delete(k);
  tileCount = keys.length - drop.length;
}
