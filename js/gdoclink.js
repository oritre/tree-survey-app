// (1.281, ori) גוגל שיטס / דוקס כמסמך-קישור: זיהוי של מה שנגרר, כדי שהמסמך יפתח את הקובץ החי בגוגל ולא עותק שמתיישן.
// שתי דרכי גרירה: מתיקיית G: במחשב (קובץ קיצור .gsheet, ש-Windows בדרך כלל לא נותן לדפדפן לקרוא, ולכן מוצאים אותו בדרייב לפי השם),
// ומהדרייב בדפדפן (קישור, בלי קובץ). המסמך עצמו נשמר ב-ListDocs עם d.url, בלי קובץ מקומי ובלי gid.
(function (root) {
  'use strict';
  const APP = 'application/vnd.google-apps.';
  // סיומת הקיצור במחשב → סוג בדרייב, ונתיב הכתובת ב-docs.google.com
  const KINDS = {
    gsheet: { mime: APP + 'spreadsheet', path: 'spreadsheets', label: 'גוגל שיטס', icon: '📊' },
    gdoc: { mime: APP + 'document', path: 'document', label: 'גוגל דוקס', icon: '📝' },
    gslides: { mime: APP + 'presentation', path: 'presentation', label: 'גוגל מצגות', icon: '📽' },
    gform: { mime: APP + 'form', path: 'forms', label: 'גוגל טפסים', icon: '📋' },
    gdraw: { mime: APP + 'drawing', path: 'drawings', label: 'גוגל שרטוטים', icon: '🖍' },
  };
  const all = Object.values(KINDS);
  const byMime = m => all.find(k => k.mime === m) || null;
  const extOf = n => ((/\.([a-z]+)$/i.exec(n || '') || [])[1] || '').toLowerCase();
  const urlOf = (id, mime) => { const k = byMime(mime); return k ? `https://docs.google.com/${k.path}/d/${id}/edit` : `https://drive.google.com/file/d/${id}/view`; };

  // כתובת של קובץ בגוגל → { id, url, type }, או null לכל כתובת אחרת
  function parse(text) {
    let u;
    try { u = new URL(String(text || '').trim()); } catch (_) { return null; }
    if (u.protocol !== 'https:' || !/^(docs|drive|sheets)\.google\.com$/.test(u.hostname)) return null;
    const id = (/\/d\/(?!e\/)([\w-]{15,})/.exec(u.pathname) || /\/folders\/([\w-]{10,})/.exec(u.pathname) || [])[1] || u.searchParams.get('id');
    if (!id || !/^[\w-]{10,}$/.test(id)) return null;
    const k = all.find(x => u.pathname.includes('/' + x.path + '/'));
    return { id, url: u.href, type: k ? k.mime : '' };
  }
  function find(text) {
    const out = [];
    for (const m of String(text || '').replace(/&amp;/g, '&').match(/https:\/\/(?:docs|drive|sheets)\.google\.com\/[^\s"'<>\\]+/g) || []) {
      const l = parse(m);
      if (l && !out.some(x => x.id === l.id)) out.push(l);
    }
    return out;
  }

  // גרירה שהתחילה בתוך האפליקציה (קישור, תמונה) היא לא הוספת מסמך
  let inner = false;
  root.addEventListener('dragstart', () => { inner = true; }, true);
  root.addEventListener('dragend', () => { inner = false; }, true);
  root.addEventListener('pointerdown', () => { inner = false; }, true); // dragend לא מגיע אם האלמנט נמחק באמצע הגרירה
  const typesOf = e => [...((e.dataTransfer && e.dataTransfer.types) || [])];
  // האם מה שנגרר יכול להיות מסמך: קובץ או קישור
  const accepts = e => !inner && typesOf(e).some(t => t === 'Files' || t === 'text/uri-list');
  // dragover: חייבים לבחור פעולה שהמקור מרשה, אחרת הדפדפן לא שולח drop בכלל והשחרור לא עושה כלום
  function allow(e) {
    e.preventDefault();
    const a = e.dataTransfer.effectAllowed || 'all';
    e.dataTransfer.dropEffect = /copy|all|uninitialized/i.test(a) ? 'copy' : /link/i.test(a) ? 'link' : 'move';
  }
  // חייב לרוץ מיד בתוך אירוע ה-drop (אחר כך הדפדפן מוחק את הנתונים) → { files, links }
  function fromDrop(dt) {
    let files = [...dt.files];
    const links = [];
    for (const t of dt.types || []) {
      if (t === 'Files') continue;
      let v = ''; try { v = dt.getData(t); } catch (_) { }
      for (const l of find(v)) if (!links.some(x => x.id === l.id)) links.push(l);
    }
    if (links.length) files = files.filter(f => !/\.(url|webloc)$/i.test(f.name)); // הדפדפן מצרף לקישור גם קובץ קיצור
    return { files, links };
  }

  const isShortcut = f => !!KINDS[extOf(f.name)] || /\.(url|webloc)$/i.test(f.name || '');
  const flat = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  // קיצור מהמחשב → מערך קישורים (יותר מאחד = כמה קבצים באותו שם, ori בוחר). לא נמצא: links ריק
  async function fromShortcut(f) {
    const text = await f.text().catch(() => '');
    const k = KINDS[extOf(f.name)], base = String(f.name || '').replace(/\.[a-z]+$/i, '');
    const direct = find(text)[0];
    if (direct) return [Object.assign(direct, { name: base, type: direct.type || (k ? k.mime : '') })];
    if (!k) return [];
    const id = (/"doc_id"\s*:\s*"([\w-]{15,})"/.exec(text) || [])[1];
    if (id) return [{ id, name: base, type: k.mime, url: urlOf(id, k.mime) }];
    if (navigator.onLine === false || !(await OD.connected().catch(() => false))) return [];
    // שמות זהים באותה תיקייה מקבלים במחשב " (1)"
    const plain = base.replace(/ \(\d+\)$/, '');
    const same = (await OD.searchName(plain)).filter(x => x.file && x.file.mimeType === k.mime);
    const hit = n => same.filter(x => flat(x.name) === flat(n));
    const got = hit(base).length ? hit(base) : hit(plain);
    return got.map(x => ({ id: x.id, name: x.name, type: k.mime, url: urlOf(x.id, k.mime), item: x }));
  }
  // שם וסוג מהדרייב לקישור שנגרר בלי שם
  async function describe(l) {
    if (l.name) return l;
    const j = navigator.onLine !== false && await OD.connected().catch(() => false)
      ? await OD.api('GET', `/files/${l.id}?fields=name,mimeType&supportsAllDrives=true`).catch(() => null) : null;
    const type = (j && j.mimeType) || l.type || '';
    return Object.assign({}, l, { type, name: (j && j.name) || (byMime(type) || { label: 'קובץ בגוגל דרייב' }).label });
  }

  root.GDocLink = { parse, find, accepts, allow, fromDrop, isShortcut, fromShortcut, describe,
    icon: d => (byMime(d.type) || { icon: '🔗' }).icon, label: d => (byMime(d.type) || { label: 'גוגל דרייב' }).label };
})(window);
