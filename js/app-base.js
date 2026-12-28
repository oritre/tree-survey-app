// עזרים, מצב משותף וניווט (route). נטען ראשון: כל קובצי app-*.js ו-wl-*.js משתמשים בשמות שמוגדרים כאן
'use strict';
  const REF_SUFFIX = 'כולל לא להתייחסות';
  // כמה עצים נכנסים לקובץ: סקר יציבות לפי התבנית (72), סקר לבנייה מוסיף עמודים לפי הצורך
  const maxTrees = s => Construction.isConstruction(s) ? Construction.MAX_TREES : Core.MAX_TREES;

  const SPECIES_SEED = ['אורן ירושלים', 'אורן קנרי', 'אורן ברוטיה', 'אורן הצנובר', 'ברוש מצוי', 'פיקוס השדרות', 'פיקוס בנימינה',
    'פיקוס קדוש', 'פיקוס התאנה', 'מכנף נאה', 'צאלון נאה', 'ברכיכיטון אדרי', 'אזדרכת מצויה', 'תות לבן', 'שיטה מכחילה',
    'אילנטה בלוטית', 'פרקינסוניה שיכנית', 'וושינגטוניה חסונה', 'תמר מצוי', 'דקל קנרי', 'זית אירופי', 'חרוב מצוי',
    'אלון מצוי', 'אלה אטלנטית', 'כליל החורש', 'מילה סורית', 'דולב מזרחי', 'אקליפטוס המקור', 'קזוארינה',
    "ג'קרנדה עלי-מימוזה", 'טיפואנה', 'ליגוסטרום יפני', 'אלביציה צהבהבה', 'שקד מצוי', 'רימון מצוי', 'תאנה', 'הדר', 'צפצפה', 'ערבה', 'סיגלון'];
  // הערות קבועות לסקר לבנייה (ניתן לערוך בהגדרות)
  const CONSTRUCTION_NOTES_SEED = ['לא בוגר', 'לא קיים', 'מיקום מקורב', 'פטור מרישיון'];
  const PHRASE_SEED = ['גיזום ענפים יבשים', 'הרמת נוף', 'דילול נוף', 'גיזום ענפים הנוגעים במבנה', 'גיזום ענפים מעל אזור משחק',
    'הסרת ענף שבור', 'הסרת ענפים תלויים', 'כריתה', 'כריתה ועקירת גדם', 'הסרת מכבדים', 'הדברה כנגד תהלוכן האורן',
    'קשירת ענפים', 'תקין, ללא טיפול'];

  // ---------- עזרים ----------
  const $ = (s, el) => (el || document).querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
    return el;
  }
  // אייקונים (SVG בקו, 24x24): נראים אותו דבר בכל טאבלט, בניגוד לאמוג'י שתלוי בגופן המכשיר
  const ICONS = {
    plus: 'M12 5v14M5 12h14',
    list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
    search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4',
    tree: 'M12 2l6 9h-3.5l4.5 7H5l4.5-7H6zM12 18v4',
    money: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 10h.01M18 14h.01',
    gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    info: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v5M12 8h.01',
    file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    image: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M16 9h.01',
    pin: 'M12 21s-6-6.2-6-11a6 6 0 1 1 12 0c0 4.8-6 11-6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    photo: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4',
    check: 'M5 12l5 5L20 7',
    cloud: 'M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.3 1.5A3.5 3.5 0 0 1 17.5 18z',
    back: 'M5 12h14M13 6l6 6-6 6',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    next: 'M19 12H5M11 6l-6 6 6 6',
    sprout: 'M12 21v-8M12 13c0-4 3-7 8-7 0 4-3 7-8 7zM12 13c0-3-2-5-6-5 0 3 2 5 6 5z',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    hide: 'M3 7h18v4H3zM5 11v9h14v-9M10 15h4',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    target: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 1v4M12 19v4M1 12h4M19 12h4',
  };
  function icon(name, cls) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 24 24'); el.setAttribute('fill', 'none'); el.setAttribute('stroke', 'currentColor');
    el.setAttribute('stroke-width', '2'); el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round');
    el.setAttribute('aria-hidden', 'true'); el.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name] || ''); el.append(p);
    return el;
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fmtDate = iso => iso ? iso.split('-').reverse().join('/') : '';
  function toast(msg, ms, actLabel, act) {
    const t = h('div', { class: 'toast', role: 'status' }, msg,
      actLabel ? h('button', { class: 'toast-act', onclick: () => { t.remove(); act(); } }, actLabel) : null);
    document.body.append(t);
    setTimeout(() => t.remove(), ms || 2600);
  }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  // שם קובץ לשיתוף (וואטסאפ וכו'): וואטסאפ משבש שמות עם גרשיים עבריים, אז ״ -> '' ו-׳ -> '
  // ori: שמות קבצים בלי גרשיים בכלל (ליד"ה -> לידה), כי וואטסאפ משבש שמות איתם
  const QUOTES = /["'\u05F3\u05F4\u201C\u201D\u2018\u2019`´„‚′″«»]/g;
  const shareName = s => String(s || '').replace(QUOTES, '');
  const safeName = s => String(s || '').replace(QUOTES, '').replace(/[\\/:*?<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

  // ---------- מצב ----------
  let cur = null; // הסקר הפתוח
  let appLocked = false; // (1.255) מכשיר שעוד לא התחבר לגוגל דרייב: רק מסך ההתחברות (renderWelcome ב-app-settings.js)
  let curTreeId = null;
  // (1.200) העץ שנבחר לבד (העץ הראשון בפתיחת הסקר), לא בלחיצה של אורי. "עץ חדש" מתייחס אליו כאילו אין עץ פתוח
  let autoTreeId = null;
  // ori (1.201): העץ האחרון שנפתח ונסגר (החלקה למטה) נשאר מסומן ברקע ירוק בהיר ברשימה, כדי לדעת איפה הייתי
  let lastTreeId = null, lastFor = null;
  const autoPickTree = () => { curTreeId = autoTreeId = (Core.sortTrees(cur.trees)[0] || {}).id || null; };
  let tab = 'trees';
  const thumbUrls = new Map();
  // שמירה בטאבלט שנכשלה (בדרך כלל: אין מקום בזיכרון) לא עוברת בשקט: הודעה בולטת, לכל היותר פעם בדקה
  let saveErrAt = 0;
  const saveFailed = err => {
    console.error(err);
    if (Date.now() - saveErrAt < 60000) return;
    saveErrAt = Date.now();
    const full = err && (err.name === 'QuotaExceededError' || /quota|space/i.test(err.message || ''));
    toast(full ? '⚠ השמירה בטאבלט נכשלה: אין מספיק מקום. סיים סקרים ישנים (סיום סקר מפנה תמונות) או פנה מקום במכשיר.'
      : '⚠ השמירה בטאבלט נכשלה: ' + ((err && err.message) || err), 8000);
  };
  const saveSoon = debounce(() => { if (cur) { DB.putSurvey(cur).catch(saveFailed); Sync.kick(); } }, 400);
  const saveNow = () => cur && DB.putSurvey(cur).catch(e => { saveFailed(e); throw e; });
  // (1.223, ori) ביטול/חזרה (js/undo.js): הסקר הפתוח נערך במקום, הקלדה שממתינה נשמרת קודם, ואחרי ביטול המסך מצויר מחדש
  if (window.Undo) Object.assign(Undo, { openSurvey: id => (cur && cur.id === id ? cur : null), flush: () => saveNow(), onApplied: () => route() });

  // תמונה שלא בטאבלט: מגוגל דרייב, ואם היא כבר לא שם (או שהדרייב לא זמין) — מהבוט בטלגרם. null = לא נמצאה באף אחד מהם
  const cloudHas = p => !!(p.odId || TGRead.ref(p));
  async function cloudPhoto(p, small) {
    let err = null;
    for (const get of [() => p.odId && OD.download(p.odId), () => TGRead.photo(p, small)]) {
      try { const b = await get(); if (b) return b; } catch (e) { err = err || e; }
    }
    if (err) throw err;
    return null;
  }
  // תמונה שהועתקה לסקר אחר: שומרת את הקישור להודעה המקורית בטלגרם (tgSrc), כדי שתימצא גם אחרי שנמחקה מהדרייב
  function keepTgSrc(np, p) {
    const src = TGRead.ref(p);
    if (src) np.tgSrc = src; else delete np.tgSrc;
    delete np.tgNo;
    delete np.tgMsgId; delete np.tgVer; delete np.tgCaption;
  }
  // תמונה מלאה: מהטאבלט, ואם כבר פונתה אחרי "סיום סקר" — מהענן
  async function photoBlob(s, id) {
    const d = await DB.getPhoto(id);
    if (d && d.blob) return d.blob;
    const meta = (s || cur).trees.flatMap(t => t.photos || []).find(p => p.id === id);
    return meta ? cloudPhoto(meta) : null;
  }

  async function thumbUrl(photoId) {
    if (thumbUrls.has(photoId)) return thumbUrls.get(photoId);
    let p = await DB.getPhoto(photoId);
    const inSurvey = () => cur && cur.trees.flatMap(t => t.photos || []).find(x => x.id === photoId);
    if (!p) {
      // סקר ששוחזר מגיבוי בלי קובצי התמונות (הם כבר בגוגל דרייב): רשומה ריקה, והתמונה נטענת מהדרייב
      const meta = inSurvey();
      if (!meta || !cloudHas(meta)) return '';
      p = { id: photoId, thumb: null, w: meta.w, h: meta.h, cloud: true };
    }
    if (!p.thumb && !p.blob) { // סקר שנפתח מהענן: התמונה הממוזערת נוצרת פעם אחת ונשמרת
      try {
        const meta = inSurvey(), big = meta && await cloudPhoto(meta, true);
        if (!big) return '';
        p.thumb = await makeThumb(big);
        await DB.putPhoto(p);
      } catch (_) { return ''; }
    }
    const u = URL.createObjectURL(p.thumb || p.blob);
    thumbUrls.set(photoId, u);
    return u;
  }

  // X שמוחק את מה שכתוב בשדה טקסט: כפתור אחד שצף בקצה השדה שבפוקוס, רק כשיש בו טקסט.
  // אחרי מחיקה ה-X מתחלף ל"בטל" שמחזיר את הטקסט שנמחק (1.176, ori). בתיבת טקסט גדולה
  // (textarea עם data-clear, כמו הערות וטיפול מומלץ) הכפתור בפינה השמאלית העליונה.
  (function clearX() {
    const TYPES = new Set(['', 'text', 'search', 'email', 'tel', 'url']);
    const X_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    const btn = h('button', { type: 'button', class: 'clear-x hidden', 'aria-label': 'מחק את מה שכתוב', tabindex: '-1' });
    let el = null, hideT = 0, undo = null; // undo = { el, text } אחרי לחיצה על X
    const setMode = u => {
      btn.classList.toggle('undo', !!u);
      btn.innerHTML = u ? '<span class="cx-u">↶</span> בטל' : X_SVG;
      btn.setAttribute('aria-label', u ? 'בטל מחיקה' : 'מחק את מה שכתוב');
    };
    setMode(null);
    const ok = t => t && !t.readOnly && !t.disabled && !t.hasAttribute('data-noclear') &&
      ((t.tagName === 'INPUT' && TYPES.has((t.getAttribute('type') || '').toLowerCase())) || (t.tagName === 'TEXTAREA' && t.hasAttribute('data-clear')));
    const off = () => { btn.classList.add('hidden'); if (el) el.classList.remove('has-x'); };
    const place = () => {
      if (undo && (undo.el !== el || el.value)) undo = null;
      if (!el || !el.isConnected || document.activeElement !== el || (!el.value && !undo)) return off();
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight) return off();
      const area = el.tagName === 'TEXTAREA';
      const size = area ? 34 : Math.max(28, Math.min(38, r.height - 10));
      setMode(undo);
      Object.assign(btn.style, { height: size + 'px', width: undo ? 'auto' : size + 'px', top: '0px', left: '0px' });
      btn.classList.remove('hidden');
      const w = btn.offsetWidth || size;
      const rtl = getComputedStyle(el).direction === 'rtl';
      const top = area ? r.top + 5 : r.top + (r.height - size) / 2;
      const left = area ? r.left + 5 : (rtl ? r.left + 6 : r.right - w - 6);
      Object.assign(btn.style, { top: top + 'px', left: left + 'px' });
      el.classList.add('has-x');
    };
    document.addEventListener('focusin', e => {
      clearTimeout(hideT);
      if (e.target === btn) return;
      off(); el = ok(e.target) ? e.target : null; place();
    });
    // בטאבלט הלחיצה על ה-X יכולה להוציא את הפוקוס לרגע, אז מסתירים רק אחרי השהיה קצרה
    document.addEventListener('focusout', () => { clearTimeout(hideT); hideT = setTimeout(place, 250); });
    // הקלדה (או צ'יפ) אחרי מחיקה מבטלת את אפשרות ה"בטל" וחוזרים ל-X
    document.addEventListener('input', e => { if (e.target === el) place(); }, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    btn.addEventListener('pointerdown', e => e.preventDefault());
    btn.addEventListener('mousedown', e => e.preventDefault());
    const fire = () => {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    btn.addEventListener('click', () => {
      if (!el || !el.isConnected) return off();
      if (undo && undo.el === el) {
        const text = undo.text; undo = null;
        el.value = text;
        el.focus();
        fire();
        try { el.setSelectionRange(text.length, text.length); } catch (_) {}
      } else {
        const text = el.value;
        el.value = '';
        el.focus();
        fire();
        undo = text ? { el, text } : null;
      }
      place();
    });
    document.body.append(btn);
  })();

  // רשימה שנפתחת מתחת לשדה עם ערכים שכבר נכתבו בעבר (עיר, רחוב, פרויקט), מסוננת לפי מה שמקלידים
  function suggestCombo(input, values, opts) {
    opts = opts || {};
    let showAll = false;
    input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    const menu = h('div', { class: 'combo-menu hidden', role: 'listbox' });
    const norm = v => (v || '').replace(/[\u00a0\s]+/g, ' ').trim().toLowerCase();
    const hide = () => menu.classList.add('hidden');
    const show = () => {
      if (document.activeElement !== input) return;
      const q = showAll ? '' : norm(input.value);
      const all = values();
      const list = (q ? all.filter(v => norm(v) !== q && norm(v).includes(q))
        .sort((a, b) => norm(b).startsWith(q) - norm(a).startsWith(q)) : all).slice(0, showAll ? 60 : 8);
      showAll = false;
      if (!list.length) return hide();
      menu.replaceChildren(...list.map(v => h('button', { type: 'button', class: 'combo-opt', role: 'option',
        onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(),
        onclick: () => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); hide(); } }, v)));
      menu.classList.remove('hidden');
    };
    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    input.addEventListener('blur', () => setTimeout(hide, 200));
    input.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
    // חץ פתיחה: כל הרשימה (למשל כל הפרויקטים, מהחדש לישן), גם כשבשדה כבר כתוב משהו
    if (opts.arrow) return h('div', { class: 'combo' }, h('div', { class: 'combo-row' }, input,
      h('button', { type: 'button', class: 'combo-btn', title: 'פתח רשימה', 'aria-label': 'פתח רשימה', onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(),
        onclick: () => { if (!menu.classList.contains('hidden')) { hide(); return; } showAll = true; if (document.activeElement !== input) input.focus(); else show(); } }, '▾')), menu);
    return h('div', { class: 'combo' }, input, menu);
  }
  // הפרויקטים מכל הסקרים ורשימות העבודה, מהאחרון שנעשה בו שימוש לישן
  async function projectsRecent(exceptId) {
    const m = new Map();
    const add = (v, t) => { v = (v || '').trim(); if (v) m.set(v, Math.max(m.get(v) || 0, t || 0)); };
    for (const x of await DB.allSurveys()) if (x.id !== exceptId && !x.deleted) add(x.project, x.updated || x.created);
    for (const l of (await DB.getKV('workLists', [])) || []) if (!l.deleted) add(l.project, l.updated || l.created);
    return [...m].sort((a, b) => b[1] - a[1]).map(([v]) => v);
  }
  // ערכים מכל הסקרים, הנפוץ ביותר ראשון (ובשוויון, האחרון שעודכן)
  const usedValues = (all, k) => {
    const m = new Map();
    for (const x of all) {
      const v = (x[k] || '').trim();
      if (!v) continue;
      const e = m.get(v) || { n: 0, t: 0 };
      e.n++; e.t = Math.max(e.t, x.updated || x.created || 0);
      m.set(v, e);
    }
    return [...m].sort((a, b) => b[1].n - a[1].n || b[1].t - a[1].t).map(([v]) => v);
  };

  // ---------- ניווט ----------
  window.addEventListener('hashchange', route);
  // חץ "חזרה" בסקר (1.167.0): למסך שממנו נכנסו לסקר (מפת המסלול, הרשימה, מסך הבית)
  let lastHash = null;
  const FROM_RE = /^#\/(lists(\/|$)|summary\/|$)/;
  const surveyFrom = (() => { try { return JSON.parse(sessionStorage.getItem('surveyFrom') || '{}'); } catch (e) { return {}; } })();
  function noteFrom(id, prev) {
    if (prev == null || !FROM_RE.test(prev) || surveyFrom[id] === prev) return;
    surveyFrom[id] = prev;
    try { sessionStorage.setItem('surveyFrom', JSON.stringify(surveyFrom)); } catch (e) { /* בלי אחסון: חוזרים למסך הבית */ }
  }
  const surveyBack = id => surveyFrom[id] || '#/';
  async function route() {
    if (appLocked) return renderWelcome();
    const hash = location.hash || '#/';
    const prev = lastHash; lastHash = hash;
    const m = /^#\/s\/([^/]+)(?:\/(\w+))?(?:\/t\/(.+))?/.exec(hash);
    if (m) noteFrom(m[1], prev === '' ? '#/' : prev);
    if (m) {
      if (!cur || cur.id !== m[1]) {
        await saveNow();
        // אם הגיבוי עובד עכשיו על הסקר הזה, עורכים את אותו עותק (אחרת השמירה שלו דורסת את העריכה)
        // וקודם מושכים מהענן את מה שנעשה בו במכשיר אחר
        cur = Sync.holding(m[1]) || await Sync.refresh(m[1]) || await DB.getSurvey(m[1]);
        if (!cur || cur.deleted) { cur = null; location.hash = '#/'; return; }
        const next = await onOpenSurvey(cur);
        // (1.214) ביטול בשאלת התאריך: חוזרים למסך שממנו נפתח הסקר
        if (!next) { cur = null; leaveCancelled(m[1]); return; }
        if (next !== cur) { if (surveyFrom[m[1]]) noteFrom(next.id, surveyFrom[m[1]]); cur = null; go('#/s/' + next.id + '/details'); return; }
        migrateSite(cur);
        for (const t of cur.trees) { delete t._gpsBusy; delete t._gpsRefine; delete t._gpsAcc; Core.normalizePhotos(t); }
        refreshSuggestions();
      }
      WinLock.opened(cur.id);
      tab = m[2] || 'trees';
      gpsWarm(true);
      if (m[3]) curTreeId = decodeURIComponent(m[3]);
      if (!cur.trees.find(t => t.id === curTreeId)) autoPickTree();
      return renderSurvey();
    }
    gpsWarm(false);
    await saveNow();
    // יציאה מסקר: נתוני הסקר עולים לענן מיד
    if (cur) Sync.now();
    cur = null;
    WinLock.opened(null);
    if (hash.startsWith('#/cloud')) return renderCloud();
    if (hash.startsWith('#/health')) return renderHealth();
    if (hash.startsWith('#/summary')) return renderSummary(decodeURIComponent(hash.slice('#/summary/'.length)));
    if (hash.startsWith('#/import')) return renderImport();
    if (hash.startsWith('#/settings')) return renderSettings();
    if (hash.startsWith('#/skills/')) return Skills.render(hash);
    if (hash.startsWith('#/multi')) { const a = hash.split('/')[2]; return renderMultiSend(a ? decodeURIComponent(a) : null); }
    if (hash.startsWith('#/quotes')) return QuotesUI.render(hash);
    if (hash.startsWith('#/lists')) return WorkLists.render(hash);
    return renderHome();
  }
  // (1.288.2) סגירת חלון מוציאה את הרשומה שלו מההיסטוריה ב"אחורה" שמושלם רק אחרי רגע. מעבר מסך באמצע היה מתבטל
  // (סקר חדש הבזיק וחזר לדף הבית), לכן מחכים שיושלם
  function go(hash) {
    if (BackGuard.busy) { BackGuard.settled().then(() => go(hash)); return; }
    if (location.hash === hash) route(); else location.hash = hash;
  }

  // סרגל עליון. title: טקסט, או {title, sub} לכותרת עם שורת משנה (למשל פרויקט ותאריך הסקר)
  function bar(title, back, ...right) {
    const t = title && typeof title === 'object' && !title.nodeType ? title : { title };
    return h('header', { class: 'bar' },
      back ? h('button', { class: 'icon-btn back', 'aria-label': 'חזרה', onclick: () => go(back) }, icon('back')) : null,
      back ? homeBtn() : null,
      h('h1', {}, h('span', { class: 't' }, t.title), t.sub ? h('span', { class: 'sub' }, t.sub) : null),
      window.Undo ? Undo.buttons() : null, // (1.223) ↶ ↷ ביטול וחזרה, רק כשיש מה
      h('button', { class: 'sync-pill icon-btn ' + syncClass(), id: 'syncPill', title: 'מצב הגיבוי (לחיצה: בקרת גיבוי)', onclick: () => go('#/health') }, h('span', { class: 'dot' }), h('span', { class: 'txt' }, syncText())), ...right,
      refreshBtn(), powerBtn());
  }

  // כפתור בית: חזרה למסך הראשי מכל מסך
  function homeBtn() {
    const b = h('button', { class: 'icon-btn home-btn', title: 'מסך הבית', 'aria-label': 'מסך הבית', onclick: () => go('#/') });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-8 9 8"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/></svg>';
    return b;
  }

  // (1.208, ori) כפתור רענון ליד הכיבוי: "משיכה לרענון" כבויה, אז מרעננים מכאן. שומר קודם ואז טוען מחדש
  function refreshBtn() {
    // (1.222) יש גרסה חדשה: הרענון גם מעדכן אליה (refreshApp ב-app.js)
    const b = h('button', { class: 'icon-btn power-btn refresh-btn', title: 'רענון (ועדכון, אם יש גרסה חדשה)', 'aria-label': 'רענון האפליקציה', onclick: async () => {
      if (typeof refreshApp === 'function') return refreshApp(b);
      try { await saveNow(); } catch (e) {}
      location.reload();
    } });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';
    return b;
  }

  // כפתור כיבוי: ציור SVG (התו ⏻ לא קיים בגופן של רוב הטאבלטים)
  function powerBtn() {
    const b = h('button', { class: 'icon-btn power-btn', title: 'כיבוי', 'aria-label': 'כיבוי האפליקציה', onclick: shutdown });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>';
    return b;
  }

  // מצב הגיבוי בפינה: כמה ממתינות לטלגרם / גוגל דרייב
  function syncText() {
    const st = Sync.state;
    if (st.odNeedsLogin) return 'גוגל דרייב: להתחבר מחדש';
    if (listsWaiting()) return (st.offline ? 'אין קליטה · ' : '') + 'רשימות: ממתין לסנכרון';
    if (st.offline) return (st.tgPending + st.odPending) ? `אין קליטה · ${st.tgPending + st.odPending} ממתינים` : 'אין קליטה';
    if (st.busy) return 'מגבה…';
    if (st.error) return st.error.slice(0, 40);
    const n = st.tgPending + st.odPending;
    return n ? `${n} ממתינים` : 'מגובה';
  }
  function drawSyncPill() { const el = $('#syncPill'); if (el) { $('.txt', el).textContent = syncText(); el.className = 'sync-pill icon-btn ' + syncClass(); } }
  // צבע הנקודה בפינה: ירוק מגובה, צהוב ממתין/מגבה, אפור בלי קליטה, אדום תקלה
  function syncClass() {
    const st = Sync.state;
    if (st.odNeedsLogin || st.error) return 'err';
    if (st.offline) return 'off';
    if (listsWaiting()) return 'pending';
    if (st.busy) return 'busy';
    return (st.tgPending + st.odPending) ? 'pending' : 'ok';
  }
