// קריאת תמונות בחזרה מהבוט בטלגרם, לפי מספר ההודעה ששמור בכל תמונה (tgMsgId, או tgSrc בתמונה שהועתקה מסקר קודם).
// עובד ישר מהדפדפן מול טלגרם (vendor/mtcute, נטען רק בפעם הראשונה שצריך), בלי שרת באמצע. צריך api_id + api_hash של אורי
// (KV tgApiId / tgApiHash, מ-my.telegram.org). בלעדיהם ready() מחזיר false והכל עובד כמו קודם
(function (root) {
  'use strict';
  const V = '1'; // מחליפים אחרי בנייה מחדש של vendor/mtcute
  const WAIT = 30, BATCH = 100, PAR = 6; // איסוף בקשות לקבוצה (ms), הודעות בבקשה, הורדות במקביל
  const LIMIT = { connect: 25000, meta: 20000, stall: 20000 };
  let links = {}; // מזהה תמונה -> מספר הודעה: תמונות שהועלו לבוט בבת אחת, מחוץ לאפליקציה (קובץ "קישורי טלגרם.json" בגיבוי)
  let conn = null, connKey = '', queue = [], timer = 0, active = 0;
  const waiting = [];

  async function creds() {
    const [apiId, apiHash, token, chat] = await Promise.all([DB.getKV('tgApiId', ''), DB.getKV('tgApiHash', ''), DB.getKV('tgToken', ''), DB.getKV('tgChat', '')]);
    return apiId && apiHash && token && chat ? { apiId, apiHash, token, chat: +chat } : null;
  }
  // קליטה חלשה: בלי תשובה בזמן = שגיאה, ולא המתנה בלי סוף. החיבור התקוע נסגר, והבקשה הבאה פותחת חדש
  function within(p, ms) {
    let t;
    return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error('אין תשובה מטלגרם (קליטה חלשה)'), { slow: true })), ms); })]).finally(() => clearTimeout(t));
  }
  const load = () => import(new URL('vendor/mtcute/tgreader.js?v=' + V, document.baseURI).href);
  function drop() { const c = conn; conn = null; if (c) c.then(x => x.close()).catch(() => {}); }
  function client(c) {
    const key = [c.apiId, c.apiHash, c.token].join('|');
    if (conn && connKey === key) return conn;
    drop();
    connKey = key;
    const p = conn = TGRead._load().then(m => m.connect({ apiId: c.apiId, apiHash: c.apiHash, token: c.token, store: 'tgread-' + c.token.split(':')[0] + '-' + c.apiId }));
    p.catch(() => { if (conn === p) conn = null; });
    return p;
  }

  // כמה תמונות שמבקשים יחד (מסך תמונות, דוח) = בקשה אחת לטלגרם
  function message(c, id) {
    return new Promise((ok, no) => {
      queue.push({ id, ok, no });
      if (!timer) timer = setTimeout(() => { const q = queue; queue = []; timer = 0; for (let i = 0; i < q.length; i += BATCH) flush(c, q.slice(i, i + BATCH)); }, WAIT);
    });
  }
  async function flush(c, q) {
    try {
      const cl = await within(client(c), LIMIT.connect);
      const got = await within(cl.messages([...new Set(q.map(x => x.id))]), LIMIT.meta);
      for (const x of q) x.ok({ cl, m: got.get(x.id) || null });
    } catch (e) { if (e.slow) drop(); for (const x of q) x.no(e); }
  }
  async function slot(fn) {
    if (active >= PAR) await new Promise(r => waiting.push(r)); else active++;
    try { return await fn(); } finally { const n = waiting.shift(); if (n) n(); else active--; }
  }

  // ההודעה באמת של התמונה הזאת? מספרי ההודעות שייכים לבוט ולצ'אט: אם הבוט הוחלף פעם, אותו מספר הוא תמונה אחרת.
  // ההודעה חייבת להיות מהצ'אט של האפליקציה, לא מלפני הצילום, ובאותן פרופורציות
  function fits(m, p, c) {
    if (m.chat !== c.chat || !m.sizes.length) return false;
    if (p.taken && m.date < p.taken - 864e5) return false;
    const b = m.sizes[m.sizes.length - 1];
    return !(p.w && p.h) || Math.abs(b.w / b.h - p.w / p.h) < 0.02 * (p.w / p.h);
  }

  const TGRead = {
    _load: load, LIMIT,
    ready: async () => !!(await creds()),
    // מספר ההודעה של התמונה בטלגרם, רק אם מה שנשלח הוא הגרסה הנוכחית שלה (אחרי ציור עליה)
    ref: p => (p.tgMsgId ? ((p.ver || 0) === (p.tgVer || 0) ? p.tgMsgId : 0) : p.tgSrc || (!p.tgNo && links[p.id]) || 0),
    linked: p => !!links[p.id],
    // הקישורים שייכים לבוט ולצ'אט שבהם הועלו. אם הבוט הוחלף מאז, לא משתמשים בהם
    async setLinks(o) {
      const [token, chat] = [await DB.getKV('tgToken', ''), await DB.getKV('tgChat', '')];
      if (!o || o.v !== 1 || !o.links || String(o.bot) !== String(token).split(':')[0] || String(o.chat) !== String(chat)) return false;
      links = o.links; await DB.setKV('tgLinks', o);
      return true;
    },
    init: async () => TGRead.setLinks(await DB.getKV('tgLinks', null)),
    // Blob של התמונה, או null אם אין לה הודעה מתאימה בטלגרם. small: גודל קטן (לתמונה ממוזערת). שגיאת רשת נזרקת
    async photo(p, small) {
      const id = TGRead.ref(p), c = id && await creds();
      if (!c) return null;
      const get = async () => {
        const { cl, m } = await message(c, id);
        if (!m || !fits(m, p, c)) return null;
        const size = (small && m.sizes.find(s => Math.max(s.w, s.h) >= 320)) || m.sizes[m.sizes.length - 1];
        const buf = await slot(() => cl.file(m, size, LIMIT.stall));
        if (buf.length !== size.size) throw new Error('התמונה מטלגרם ירדה חלקית');
        return new Blob([buf], { type: 'image/jpeg' });
      };
      try { return await get(); }
      catch (e) { // ניסיון נוסף אחד: חיבור שנקטע, או קישור לקובץ שפג תוקפו (ההודעה נקראת מחדש)
        if (/API_ID|ACCESS_TOKEN|AUTH_/.test(e.text || e.message || '')) throw e;
        return get();
      }
    },
    // התמונה נמצאת עכשיו בבוט? (בלי להוריד אותה). תקלת רשת נזרקת, כדי שלא תיחשב "לא נמצאת" או "נמצאת"
    async exists(p) {
      const id = TGRead.ref(p), c = id && await creds();
      if (!c) return false;
      const { m } = await message(c, id);
      return !!m && fits(m, p, c);
    },
    // בדיקת החיבור מההגדרות
    async test(c) { drop(); await within(client(c), LIMIT.connect); },
    close: drop,
  };
  root.TGRead = TGRead;
})(self);
