// אפליקציית סקר בטיחות עצים לטאבלט
(function () {
  'use strict';
  const APP_VERSION = '1.209.0';
  // מצב דיבור מוסתר לבקשת ori (2026-11-03): הכפתור וכרטיס ההגדרות לא מוצגים. הקוד נשאר, true מחזיר אותם
  const VOICE_UI = false;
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

  // תמונה מלאה: מהטאבלט, ואם כבר פונתה אחרי "סיום סקר" — מגוגל דרייב
  async function photoBlob(s, id) {
    const d = await DB.getPhoto(id);
    if (d && d.blob) return d.blob;
    const meta = (s || cur).trees.flatMap(t => t.photos || []).find(p => p.id === id);
    if (!meta || !meta.odId) return null;
    return OD.download(meta.odId);
  }

  async function thumbUrl(photoId) {
    if (thumbUrls.has(photoId)) return thumbUrls.get(photoId);
    const p = await DB.getPhoto(photoId);
    if (!p) return '';
    if (!p.thumb && !p.blob) { // סקר שנפתח מהענן: התמונה הממוזערת נוצרת פעם אחת ונשמרת
      try {
        const big = await photoBlob(cur, photoId);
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
  initPlanDrop();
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
        if (next !== cur) { if (surveyFrom[m[1]]) noteFrom(next.id, surveyFrom[m[1]]); cur = null; go('#/s/' + next.id + '/details'); return; }
        migrateSite(cur);
        for (const t of cur.trees) { delete t._gpsBusy; delete t._gpsRefine; delete t._gpsAcc; Core.normalizePhotos(t); }
        refreshSuggestions();
      }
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
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  // סרגל עליון. title: טקסט, או {title, sub} לכותרת עם שורת משנה (למשל פרויקט ותאריך הסקר)
  function bar(title, back, ...right) {
    const t = title && typeof title === 'object' && !title.nodeType ? title : { title };
    return h('header', { class: 'bar' },
      back ? h('button', { class: 'icon-btn back', 'aria-label': 'חזרה', onclick: () => go(back) }, icon('back')) : null,
      back ? homeBtn() : null,
      h('h1', {}, h('span', { class: 't' }, t.title), t.sub ? h('span', { class: 'sub' }, t.sub) : null),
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
    const b = h('button', { class: 'icon-btn power-btn refresh-btn', title: 'רענון', 'aria-label': 'רענון האפליקציה', onclick: async () => {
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
    if (st.offline) return (st.tgPending + st.odPending) ? `אין קליטה · ${st.tgPending + st.odPending} ממתינים` : 'אין קליטה';
    if (st.busy) return 'מגבה…';
    if (st.error) return st.error.slice(0, 40);
    const n = st.tgPending + st.odPending;
    return n ? `${n} ממתינים` : 'מגובה';
  }
  // צבע הנקודה בפינה: ירוק מגובה, צהוב ממתין/מגבה, אפור בלי קליטה, אדום תקלה
  function syncClass() {
    const st = Sync.state;
    if (st.odNeedsLogin || st.error) return 'err';
    if (st.offline) return 'off';
    if (st.busy) return 'busy';
    return (st.tgPending + st.odPending) ? 'pending' : 'ok';
  }
  Sync.onChange(() => { const el = $('#syncPill'); if (el) { $('.txt', el).textContent = syncText(); el.className = 'sync-pill icon-btn ' + syncClass(); } });

  window.App = {
    version: APP_VERSION,
    pinesFile: s => pinesFile(s),
    uploadPines: s => uploadPines(s),
    live: id => (cur && cur.id === id ? cur : null),
    // BricsCAD במחשב (1.95.0, js/cadlink.js): ייעוד שהגיע מ-TREESTABLE לסקר הפתוח
    cadUpdated(id, changed) {
      if (!cur || cur.id !== id) return;
      saveNow();
      if (tab === 'trees' && $('.list-pane')) {
        renderTreeList();
        if (changed.some(t => t.id === curTreeId) && !App.isEditing(id)) renderEditor();
      }
      const one = changed.length === 1 ? changed[0] : null;
      toast(one ? `מ-BricsCAD: עץ ${one.num || ''} ${one.status ? '← ' + one.status : 'בלי ייעוד'}` : `מ-BricsCAD: ${changed.length} ייעודים עודכנו`, 2500);
    },
    // ייעוד שנבחר בטבלה שליד BricsCAD
    cadSetStatus(id, treeId, v) {
      if (!cur || cur.id !== id) return;
      const t = treeById(treeId);
      if (!t) return;
      t.status = v; t.statusAt = Date.now();
      saveNow(); Sync.statusChanged(cur);
      if (tab === 'trees' && $('.list-pane')) { renderTreeList(); if (t.id === curTreeId && !App.isEditing(id)) renderEditor(); }
    },
    // עץ שסומן בשרטוט (TREESPICK) או בטבלה שליד: נפתח גם כאן
    cadPicked(id, treeId, num) {
      if (!cur || cur.id !== id || tab !== 'trees' || !$('.list-pane') || App.isEditing(id)) return;
      const t = treeById(treeId) || cur.trees.find(x => String(x.num || '').trim() === num);
      if (t && t.id !== curTreeId) selectTree(t.id);
    },
    current: () => cur,
    // רשימות הבחירה הגיעו ממכשיר אחר
    listsUpdated() {
      refreshSuggestions();
      if ((location.hash || '').startsWith('#/settings') && !(document.activeElement && document.activeElement.matches('textarea, input'))) renderSettings();
    },
    onSynced: () => { if (cur && tab === 'trees') renderPhotos(); },
    // מכשיר אחר שינה סקר: לא ממזגים לתוך הסקר הפתוח בזמן הקלדה, צילום, דיבור או חלון פתוח (ננסה שוב בסבב הבא)
    isEditing: id => !!(cur && cur.id === id && (document.querySelector('.cam, .annot, .modal')
      || (document.activeElement && document.activeElement.matches('input, textarea, select, [contenteditable]')))),
    remoteUpdated(id, deleted, msg) {
      if (cur && cur.id === id) {
        if (deleted) { cur = null; toast('הסקר נמחק במכשיר אחר', 4000); go('#/'); return; }
        thumbUrls.clear();
        if (!cur.trees.find(t => t.id === curTreeId)) autoPickTree();
        renderSurvey();
        toast(msg || 'הסקר עודכן ממכשיר אחר', 2500);
      } else if (!cur && /^#\/?$/.test(location.hash || '#/')) renderHome();
    },
    buildReport, buildPdf, combinedPdf, viewCombined, surveyPdf, mailText: a => mailText(a), shareFiles: (...a) => shareFilesTogether(...a), planFiles, hasRef: s => hasRef(s), REF_SUFFIX, refName, fileBase: s => fileBase(s),
    // שם תת-התיקייה של סקר לבנייה בתיקיית הדוחות: כתובת - תאריך (כמו לפני 1.66, כדי שתיקיות קיימות לא ישנו שם)
    reportDirName: s => safeName(`${s.site || 'ללא שם'} - ${fmtDate(s.date).replace(/\//g, '.')}${(s.odFolderK || 1) > 1 ? ' - ' + s.odFolderK : ''}`),
    // עזרים למסכים שבקבצים אחרים (הצעות מחיר)
    ui: { h, icon, bar, go, toast, askChoice: (...a) => askChoice(...a), downloadFile: (...a) => downloadFile(...a), debounce, safeName, shareName, today, fmtDate,
      app: () => $('#app'), composeSite: s => composeSite(s), pathOf: f => pathOf(f), suggestCombo: (...a) => suggestCombo(...a), projectsRecent: id => projectsRecent(id),
      leaflet: () => loadLeaflet(), mapLayers: () => LAYERS,
      // עבודה לפי רשימה (js/worklists.js): apply(s) מכניס את פרטי השורה לסקר החדש לפני השמירה
      pickDriveFolder: (...a) => pickDriveFolder(...a),
      lists: {
        async blank(type, apply) {
          const s = { id: uid(), type, project: '', site: '', siteName: '', street: '', city: '', code: '', manager: '', date: today(), trees: [], created: Date.now() };
          apply(s);
          await DB.putSurvey(s);
          go('#/s/' + s.id + '/details');
        },
        fromArchive: (f, path, btn, apply) => fromArchive(f, path, btn, false, apply),
        fromCloud: (e, asNew, btn, apply) => fromCloud(e, asNew, btn, apply),
        // סקר קודם באפליקציה: מהטאבלט אם הוא שם, אחרת מגוגל דרייב
        async fromApp(e, btn, apply) {
          const old = await DB.getSurvey(e.id);
          if (!old || !old.trees) return fromCloud(e, true, btn, apply);
          const s = await copySurvey(old, true, false);
          apply(s);
          await DB.putSurvey(s);
          toast(`נפתח סקר חדש על בסיס הסקר מ-${fmtDate(old.date)}, עם העצים והתמונות שלו.`, 5000);
          go('#/s/' + s.id + '/details');
        },
      } },
  };

  // ---------- מסך הבית ----------
  let projectFilter = null;
  async function renderHome() {
    const app = $('#app');
    // במסך הבית: רק סקרים שעבדו עליהם היום, וכל סקר שעוד לא גובה במלואו לענן (כדי שלא ייעלם לפני שעלה).
    // סקרים קודמים נמצאים ב"חיפוש סקרים בענן"
    const all = (await DB.allSurveys()).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const odOn = await OD.connected();
    // סקר שעוד לא לחצו בו "סיום סקר" נשאר במסך הבית גם בימים הבאים (ממשיכים אותו מכאן), והתמונות שלו נשארות בטאבלט
    // סקרים שיובאו מאקסל ישן לא מוצגים כאן (הם בחיפוש בענן), אלא אם עבדו עליהם היום
    // סקר שהוסר מהדף הראשי (offHome) לא מוצג כאן, אבל לא נמחק: הוא ב"חיפוש סקרים בענן" תחת "הוסרו מהדף הראשי"
    const surveys = all.filter(s => !s.offHome && (dayOf(s.updated || s.created) === today() || (!s.imported && (!inCloud(s, odOn) || !s.finished))));
    const offN = all.filter(s => s.offHome).length;
    const hiddenN = all.length - surveys.length - offN;
    cleanupOld(all.filter(s => !surveys.includes(s)));
    const projects = [...new Set(surveys.map(s => s.project || ''))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he'));
    if (projectFilter != null && !projects.includes(projectFilter)) projectFilter = null;
    const card = s => {
      const n = s.trees.filter(Core.hasContent).length;
      const ph = s.trees.reduce((a, t) => a + (t.photos || []).length, 0);
      const status = s.finished ? h('span', { class: 'status-chip done' }, icon('check'), 'הסתיים, בענן')
        : s.finishPending ? h('span', { class: 'status-chip wait' }, 'ממתין להעלאה')
        : dayOf(s.updated || s.created) !== today() ? h('span', { class: 'status-chip open' }, 'בתהליך') : null;
      return h('div', { class: 'card survey-item', role: 'button', tabindex: 0, onclick: () => go('#/s/' + s.id),
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('#/s/' + s.id); } } },
        h('div', { style: 'flex:1;min-width:0' },
          h('div', { class: 't' }, s.site || 'סקר ללא שם', Construction.isConstruction(s) ? h('span', { class: 'badge type-badge' }, 'לבנייה') : null),
          h('div', { class: 'muted small' }, [s.code ? 'סמל ' + s.code : null, fmtDate(s.date)].filter(Boolean).join(' · ')),
          h('div', { class: 'meta' },
            h('span', {}, icon('tree'), `${n} עצים`),
            h('span', {}, icon('camera'), `${ph} תמונות`),
            status)),
        h('button', { class: 'icon-btn hide-btn', title: 'הסר מהדף הראשי', 'aria-label': 'הסר מהדף הראשי (בלי למחוק)',
          onclick: e => { e.stopPropagation(); setOffHome(s, true); }, onkeydown: e => e.stopPropagation() }, icon('hide')),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, '‹'));
    };
    const shown = projectFilter == null ? projects : [projectFilter];
    // (1.155.1, ori) בתוך כל פרויקט: חלוקה לפי שכונה (התיקייה בדרייב), כשיש בפרויקט סקרים עם שכונה
    // (1.163) ירושלים כללי: קב"ט / שכונה, כמו התיקיות בדרייב
    const hoodOfS = s => Construction.isConstruction(s) ? '' : [s.kabatProj != null && String(s.kabatProj).trim() === String(s.project || '').trim() ? String(s.kabat || '').trim() || 'ללא שיוך' : '', String(s.hood || '').trim()].filter(Boolean).join(' / ');
    const projBody = ss => {
      const hoods = [...new Set(ss.map(hoodOfS))];
      if (hoods.length === 1 && !hoods[0]) return h('div', { class: 'grid-list' }, ss.map(card));
      hoods.sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he'));
      return h('div', { class: 'stack' }, hoods.map(hd => h('div', { class: 'hood-group' },
        h('h3', { class: 'hood-head' }, '📁 ' + (hd || 'ללא שיוך לשכונה') + ` (${ss.filter(s => hoodOfS(s) === hd).length})`),
        h('div', { class: 'grid-list' }, ss.filter(s => hoodOfS(s) === hd).map(card)))));
    };
    const list = surveys.length ? shown.map(pr => h('section', {},
      h('h2', { class: 'proj-head' }, (pr || 'ללא פרויקט') + ` (${surveys.filter(s => (s.project || '') === pr).length})`),
      projBody(surveys.filter(s => (s.project || '') === pr))))
      : h('div', { class: 'empty' }, icon('sprout'), all.length ? 'אין סקרים מהיום. סקרים קודמים נמצאים ב"חיפוש סקרים בענן".' : 'עוד אין סקרים. לחץ על "סקר חדש" כדי להתחיל.');
    const chips = projects.length > 1 ? h('div', { class: 'project-chips', role: 'group', 'aria-label': 'סינון לפי פרויקט' },
      h('button', { class: 'chip' + (projectFilter == null ? ' on' : ''), onclick: () => { projectFilter = null; renderHome(); } }, 'כל הפרויקטים'),
      projects.map(pr => h('button', { class: 'chip' + (projectFilter === pr ? ' on' : ''), onclick: () => { projectFilter = pr; renderHome(); } }, pr || 'ללא פרויקט'))) : null;

    app.replaceChildren(
      bar('סקרי עצים', null, h('button', { class: 'icon-btn', title: 'הגדרות', 'aria-label': 'הגדרות', onclick: () => go('#/settings') }, icon('gear'))),
      h('main', { class: 'stack' },
        h('div', { class: 'home-actions' },
          h('button', { class: 'tile primary', onclick: newSurvey }, icon('plus'), 'סקר חדש'),
          h('button', { class: 'tile', onclick: () => go('#/cloud') }, icon('search'), 'חיפוש סקרים בענן'),
          h('button', { class: 'tile', onclick: () => go('#/quotes') }, icon('money'), 'הצעות מחיר'),
          h('button', { class: 'tile', onclick: () => go('#/lists') }, icon('list'), 'עבודה לפי רשימה')),
        h('div', { id: 'plannedBox' }),
        chips, list,
        hiddenN ? h('div', { class: 'muted small', style: 'text-align:center' }, `עוד ${hiddenN} סקרים מימים קודמים שמורים בענן. `,
          h('a', { href: '#/cloud' }, 'לחיפוש סקרים בענן')) : null,
        offN ? h('div', { class: 'muted small', style: 'text-align:center' }, `${offN} סקרים הוסרו מהדף הראשי (לא נמחקו). `,
          h('a', { href: '#/cloud' }, 'להצגה ולהחזרה')) : null,
        h('p', { class: 'muted small', style: 'text-align:center', id: 'homeFoot' }, 'סקר פתוח נשמר בטאבלט (כדי לעבוד גם בלי קליטה) ומגובה לטלגרם ולגוגל דרייב. אחרי "סיום סקר" התמונות מפונות מהטאבלט ונשארות בענן. גרסה ' + APP_VERSION)));
    plannedList(odOn).then(pl => {
      const box = $('#plannedBox');
      if (!box || !pl.length) return;
      box.replaceChildren(h('section', {},
        h('h2', { class: 'proj-head' }, `מתוכננים (${pl.length})`),
        h('div', { class: 'grid-list' }, pl.map(p => h('button', { class: 'card survey-card', style: 'text-align:right', onclick: () => newSurvey(p) },
          h('div', { style: 'font-weight:600' }, [p.siteName, p.street, p.city].filter(Boolean).join(', ') || 'סקר מתוכנן'),
          h('div', { class: 'muted small' }, [p.date ? fmtDate(p.date) : null, p.contact, p.phone, p.note].filter(Boolean).join(' · ')))))));
    }).catch(() => {});
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => {
      const el = $('#homeFoot'); if (el && e.usage != null) el.append(` · בשימוש בטאבלט: ${(e.usage / 1048576).toFixed(0)} MB`);
    }).catch(() => {});
  }

  // הסרה מהדף הראשי בלי מחיקה (או החזרה). עובר גם למכשיר השני בסנכרון; זה לא מחיקה, והסקר נשאר בטאבלט ובענן כמו שהוא
  async function setOffHome(s, off) {
    if (off) s.offHome = Date.now(); else delete s.offHome;
    await DB.putSurvey(s, false); // לא נחשב לעבודה על הסקר היום
    Sync.kick();
    if (off) toast('הסקר הוסר מהדף הראשי ולא נמחק. אפשר להחזיר אותו מ"חיפוש סקרים בענן"', 4000, 'בטל', () => setOffHome(s, false));
    if (/^#\/?$/.test(location.hash || '#/')) renderHome();
  }

  const dayOf = t => { const d = new Date(t || 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // הסקר כולו בענן: נתונים ותמונות בגוגל דרייב (ובטלגרם אם מחובר), בלי "סיום סקר" שממתין
  function inCloud(s, odOn) {
    if (!odOn) return false;
    if (s.finishPending || s.odDataHash !== Sync.hashSurvey(s)) return false;
    return Sync.allInCloud(s);
  }
  // סקרים מימים קודמים שכבר בענן: התמונות המלאות מפונות מהטאבלט (הנתונים עצמם קטנים ונשארים)
  let cleaning = false; const freedIds = new Set();
  async function cleanupOld(list) {
    if (cleaning) return; cleaning = true;
    try {
      for (const s of list) if (!freedIds.has(s.id)) {
        await Sync.freeLocal(s); freedIds.add(s.id);
        // ה-PDF השמור לצפייה ושליחה נמחק מהטאבלט אחרי שבוע (עותק שלו נמצא בגוגל דרייב)
        if (Date.now() - (s.updated || 0) > 7 * 864e5) await DB.delKV('pdf:' + s.id);
      }
    } catch (_) {} finally { cleaning = false; }
  }

  // חלון בחירה: מחזיר את value של הכפתור שנלחץ
  function askChoice(title, sub, options) {
    return new Promise(resolve => {
      const ov = h('div', { class: 'modal' },
        h('div', { class: 'card stack', style: 'max-width:440px;width:92%' },
          h('h2', { style: 'margin:0;font-size:21px' }, title),
          sub ? h('div', { class: 'muted small' }, sub) : null,
          ...options.map(o => h('button', { class: 'btn big block' + (o.primary ? ' primary' : ''), style: 'text-align:right', onclick: () => { ov.remove(); resolve(o.value); } },
            o.label, o.hint ? h('div', { class: 'small', style: 'font-weight:400;opacity:.8' }, o.hint) : null))));
      document.body.append(ov);
    });
  }

  // פתיחת סקר קיים מיום אחר: שואלים אם לעדכן את התאריך. עדכון תאריך = סקר חדש, והסקר הקודם נשאר כמו שהוא
  async function onOpenSurvey(s) {
    const t = today();
    if (s.date && s.date !== t && s.dateAskedDay !== t) {
      const choice = await askChoice('לעדכן את תאריך הסקר להיום?', `הסקר מתאריך ${fmtDate(s.date)}. הסקר הקודם לא יידרס בשום מקרה.`, [
        { value: 'keep', label: `לא, להמשיך את הסקר מ-${fmtDate(s.date)}`, hint: 'הגרסה הקודמת נשמרת בענן לפני העריכה' },
        { value: 'new', primary: true, label: `כן, סקר חדש בתאריך ${fmtDate(t)}`, hint: 'העצים, ההערות והתמונות מועתקים (סקר חוזר)' },
      ]);
      if (choice !== 'keep') {
        const n = await copySurvey(s, true);
        toast(`נפתח סקר חדש בתאריך ${fmtDate(t)}. הסקר מ-${fmtDate(s.date)} נשאר כמו שהוא.`, 4000);
        return n;
      }
      s.dateAskedDay = t;
    }
    // פתיחה ביום אחר מהיום שבו הסקר נוצר: לפני העריכה של היום, הגרסה שבענן (נתונים, אקסל, PDF) נשמרת ב"גרסאות קודמות".
    // פעם אחת בכל יום, בלי קשר לזמן העדכון האחרון (שמשתנה גם מהגיבוי עצמו)
    if (s.odDataId && dayOf(s.created) !== t && s.snapDay !== t && !s.snapshotFrom) { s.snapshotFrom = t; s.snapDay = t; }
    // סקר שהוסר מהדף הראשי ונפתח שוב: חוזר לדף הראשי
    if (s.offHome) { delete s.offHome; toast('הסקר חזר לדף הראשי', 2500); }
    await DB.putSurvey(s, false);
    return s;
  }

  // סקר חדש להיום על בסיס סקר קיים. withPhotos: התמונות מועתקות (בטאבלט, או קישור לקובץ שכבר בגוגל דרייב)
  // save=false: הסקר לא נשמר כאן, והקורא שומר אותו כשהוא שלם. אחרת הגיבוי לענן יכול להתחיל לעבוד על הסקר החלקי
  // (בלי התמונות מהאקסל) ולשמור אותו מעל הגרסה המלאה, וכך התמונות נעלמות מהסקר
  async function copySurvey(old, withPhotos, save = true) {
    // גם המיקום על המדידה (סקר לבנייה): בלי זה הסקר החדש נפתח בלי המדידה ובלי סימוני העצים
    const keep = ['num', 'okNum', 'species', 'notes', 'urgency', 'pines', 'pineList', 'split', 'lat', 'lon', 'acc', 'gpsTime', 'gpsSrc', ...Construction.FIELDS,
      'px', 'py', 'pref', 'pname', 'polyId'];
    const s = { id: uid(), type: Construction.typeOf(old), project: old.project || '', siteName: old.siteName != null ? old.siteName : (old.site || ''), street: old.street || '', city: old.city || '',
      code: old.code || '', manager: old.manager || '', gush: old.gush || '', helka: old.helka || '', purpose: old.purpose || undefined, planNo: old.planNo || undefined, cset: old.cset ? Object.assign({}, old.cset) : undefined, warnGps: !!old.warnGps, pinesMode: old.pinesMode || undefined, pinesHold: old.pinesHold || undefined, date: today(), created: Date.now(), prev: { id: old.id, date: old.date }, odLayout: 2, trees: [] };
    for (const t of old.trees || []) {
      const nt = Object.assign({ id: uid(), photos: [], created: Date.now() }, Object.fromEntries(keep.filter(k => t[k] !== undefined).map(k => [k, k === 'pineList' ? JSON.parse(JSON.stringify(t[k])) : t[k]])));
      if (withPhotos) for (const p of t.photos || []) {
        // תמונה מהסקר הקודם: מסומנת בתאריך שלו, לא נשלחת שוב לטלגרם, ונכנסת לדוח עד שמצלמים תמונה חדשה לאותו עץ
        const np = Object.assign({}, p, { id: uid(), fromOld: p.fromOld || old.date || '' });
        delete np.odName; delete np.tgMsgId; delete np.tgVer;
        const d = await DB.getPhoto(p.id);
        if (d && d.blob) { delete np.odId; delete np.odVer; delete np.odShared; await DB.putPhoto(Object.assign({}, d, { id: np.id })); } // יעלה לתיקיית הסקר החדש
        else if (p.odId) { np.odShared = true; await DB.putPhoto({ id: np.id, thumb: d && d.thumb, w: p.w, h: p.h, cloud: true }); } // נשאר בקובץ של הסקר הקודם בענן, נטען כשצריך
        else continue;
        nt.photos.push(np);
      }
      s.trees.push(nt);
    }
    // המדידה: עותק עם מזהה חדש (מחיקת המדידה באחד הסקרים לא תמחק אותה מהשני). הקבצים בגוגל דרייב משותפים,
    // והקבצים שבמכשיר מועתקים, כך שהמדידה נפתחת מיד גם בלי קליטה
    if (old.plan) {
      s.plan = Object.assign({}, old.plan, { id: uid() });
      for (const k of ['plan:', 'plandwg:', 'planimg:']) {
        const d = await DB.getPhoto(k + old.plan.id).catch(() => null);
        if (d) await DB.putPhoto(Object.assign({}, d, { id: k + s.plan.id }));
      }
      s.planAlt = [];
      for (const op of old.planAlt || []) {
        const np = Object.assign({}, op, { id: uid() });
        for (const k of ['plan:', 'plandwg:', 'planimg:']) {
          const d = await DB.getPhoto(k + op.id).catch(() => null);
          if (d) await DB.putPhoto(Object.assign({}, d, { id: k + np.id }));
        }
        s.planAlt.push(np);
      }
      if (!s.planAlt.length) delete s.planAlt;
      s.planPolys = JSON.parse(JSON.stringify(old.planPolys || []));
      if (old.planBound) s.planBound = JSON.parse(JSON.stringify(old.planBound));
    }
    s.site = composeSite(s);
    if (save) await DB.putSurvey(s);
    return s;
  }

  // תמונות שהוצאו מקובץ אקסל ישן (Importer.parse עם photos) -> לעצים של הסקר החדש, לפי מספר העץ (או המין בעץ בלי מספר)
  async function addOldPhotos(s, parsedTrees, oldDate) {
    let n = 0;
    // כמה עצים עם אותו מספר או אותו מין (בלי מספר): העץ ה-k מהקובץ הוא העץ ה-k בסקר
    const keyOf = x => x.num ? '#' + x.num : '~' + (x.species || '');
    const seen = new Map();
    for (const pt of parsedTrees) {
      const k = keyOf(pt), j = seen.get(k) || 0;
      seen.set(k, j + 1);
      if (!pt.images || !pt.images.length) continue;
      const t = s.trees.filter(x => keyOf(x) === k)[j];
      if (!t) continue;
      for (const im of pt.images) {
        const p = await processImage(im.blob);
        await DB.putPhoto({ id: p.id, blob: p.blob, thumb: p.thumb, w: p.w, h: p.h });
        const sub = im.sub != null && Core.splitActive(t) ? im.sub : null;
        const np = { id: p.id, w: p.w, h: p.h, sub, inReport: false, note: '', taken: Date.now(), fromOld: oldDate || '' };
        np.inReport = !t.photos.some(x => Core.groupKey(t, x) === Core.groupKey(t, np));
        t.photos.push(np); n++;
      }
    }
    await DB.putSurvey(s);
    return n;
  }

  // ---------- בקרת גיבוי ----------
  async function renderHealth() {
    const app = $('#app');
    const tgOn = !!((await DB.getKV('tgToken', '')) && (await DB.getKV('tgChat', '')));
    const odOn = await OD.connected();
    const surveys = (await DB.allSurveys()).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const L = (await DB.getKV('syncLog', [])).slice().reverse();
    const st = Sync.state;
    const ago = t => { if (!t) return 'אף פעם'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'עכשיו' : m < 60 ? `לפני ${m} דק'` : new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
    const checks = [
      [odOn, odOn ? 'גוגל דרייב מחובר' : 'גוגל דרייב לא מחובר: הסקרים לא מגובים לענן'],
      [!st.odNeedsLogin, st.odNeedsLogin ? 'גוגל דרייב: צריך להתחבר מחדש (בהגדרות)' : 'ההתחברות לגוגל דרייב תקפה'],
      [tgOn, tgOn ? 'טלגרם מחובר' : 'טלגרם לא מחובר: התמונות לא מגובות לטלגרם'],
      [!st.offline, st.offline ? 'אין קליטה כרגע: הכל נשמר בטאבלט ויעלה כשתחזור' : 'יש קליטה'],
      [!st.error, st.error ? 'שגיאה אחרונה: ' + st.error : 'אין שגיאות בגיבוי האחרון'],
      [!!st.lastOk && Date.now() - st.lastOk < 30 * 60000 || !(st.tgPending + st.odPending), `גיבוי מלא אחרון: ${ago(st.lastOk)}`],
    ];
    let persisted = null;
    try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (_) {}
    if (persisted === false) checks.push([false, 'הדפדפן לא אישר אחסון קבוע: מומלץ להתקין את האפליקציה למסך הבית']);
    app.replaceChildren(bar('בקרת גיבוי', '#/'),
      h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'מצב כללי'),
          h('ul', { class: 'checks' }, checks.map(([ok, txt]) => h('li', { class: ok ? 'ok' : 'bad' }, (ok ? '✓ ' : '⚠ ') + txt))),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: () => { Sync.now(); toast('מגבה עכשיו…'); setTimeout(renderHealth, 4000); } }, 'גבה עכשיו'),
            h('button', { class: 'btn', onclick: () => go('#/settings') }, 'הגדרות'))),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'סקרים בטאבלט'),
          surveys.length ? h('table', { class: 'htable' },
            h('tr', {}, h('th', {}, 'סקר'), h('th', {}, 'נתונים בענן'), h('th', {}, 'תמונות בגוגל דרייב'), h('th', {}, 'תמונות בטלגרם'), h('th', {}, 'אקסל / PDF')),
            surveys.map(s => {
              const p = Sync.pendingOf(s, tgOn, odOn);
              const mark = (ok, txt) => h('td', { class: ok ? 'ok' : 'bad' }, txt);
              return h('tr', {},
                h('td', {}, h('a', { href: '#/s/' + s.id + '/export' }, s.site || 'סקר ללא שם'), h('div', { class: 'muted small' }, fmtDate(s.date))),
                odOn ? mark(p.data, p.data ? '✓' : 'ממתין') : h('td', {}, '—'),
                odOn ? mark(!p.od, p.od ? `${p.photos - p.od}/${p.photos}` : `✓ ${p.photos}`) : h('td', {}, '—'),
                tgOn ? mark(!p.tg, p.tg ? `${p.photos - p.tg}/${p.photos}` : `✓ ${p.photos}`) : h('td', {}, '—'),
                h('td', {}, s.finished ? '✓ הסתיים' : s.finishPending ? 'ממתין להעלאה' : s.odReportAt ? 'אקסל ' + ago(s.odReportAt) : '—'));
            })) : h('div', { class: 'muted' }, 'אין סקרים בטאבלט.')),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'יומן גיבוי'),
          L.length ? h('ul', { class: 'log' }, L.slice(0, 100).map(e => h('li', { class: e.level },
            h('span', { class: 'muted small' }, new Date(e.t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' '),
            (e.level === 'error' ? '⚠ ' : e.level === 'ok' ? '✓ ' : '') + e.msg + (e.n > 1 ? ` (×${e.n})` : '') + (e.survey ? ' · ' + e.survey : ''))))
            : h('div', { class: 'muted' }, 'אין אירועים.'))));
  }

  // ---------- כיבוי ----------
  // שומר הכל בטאבלט, מנסה להעלות את מה שממתין (עד דקה וחצי), ואז סוגר
  // כיבוי: שומר, מחכה לגיבוי (עד דקה וחצי), ואז עוצר את הגיבוי ומנסה לסגור את החלון.
  // אנדרואיד לא תמיד מרשה לאתר לסגור את עצמו, ולכן במקרה כזה מוצג מסך "כבוי" מלא, שאפשר פשוט להשאיר.
  async function shutdown() {
    await saveNow();
    const msg = h('div', {}, 'שומר ומגבה…');
    const closeBtn = h('button', { class: 'btn primary block', onclick: () => finish(true) }, 'סגור עכשיו');
    const ov = h('div', { class: 'modal', style: 'z-index:100' }, h('div', { class: 'card stack', style: 'max-width:420px;width:92%' },
      h('h2', { style: 'margin:0;font-size:21px' }, 'כיבוי'), msg, closeBtn));
    document.body.append(ov);
    let done = false;
    const finish = () => {
      if (done) return; done = true; off();
      const st = Sync.state, n = st.tgPending + st.odPending;
      Sync.log(n ? 'info' : 'ok', n ? `כיבוי: ${n} פריטים ממתינים לגיבוי, יעלו בפתיחה הבאה` : 'כיבוי: הכל גובה');
      Sync.stop();
      const text = n
        ? `הכל שמור בטאבלט. ${n} פריטים עוד לא עלו לענן${st.offline ? ' (אין קליטה)' : ''}, והם יעלו לבד בפעם הבאה שהאפליקציה תיפתח עם קליטה.`
        : 'הכל שמור בטאבלט ובענן.';
      // מסך כבוי מלא: מחליף את כל האפליקציה, כך שגם אם החלון לא נסגר אי אפשר לגעת בסקר בטעות
      $('#app').replaceChildren();
      ov.replaceWith(h('div', { class: 'off-screen' },
        h('div', { class: 'off-icon', 'aria-hidden': 'true' }),
        h('h2', {}, 'האפליקציה כבויה'),
        h('p', {}, '✓ ' + text),
        h('p', { class: 'muted small' }, 'אפשר לסגור את החלון (החלקה למעלה ממסך האפליקציות האחרונות) או פשוט להשאיר אותו כך.'),
        h('button', { class: 'btn', onclick: () => location.reload() }, 'הפעל מחדש')));
      document.querySelector('.off-screen .off-icon').innerHTML = powerBtn().innerHTML;
      window.close();
    };
    const check = st => {
      if (done) return;
      const n = st.tgPending + st.odPending;
      if (st.offline || st.odNeedsLogin) return finish();
      msg.textContent = st.busy ? `מגבה… ${n ? n + ' ממתינים' : ''}` : 'בודק…';
      if (!st.busy && !n && started) finish();
    };
    let started = false;
    const off = Sync.onChange(check);
    Sync.now(); setTimeout(() => { started = true; check(Sync.state); }, 1500);
    setTimeout(finish, 90000);
  }


  // ---------- דיוק נ"צ במפה ----------
  let leafletP = null;
  // proj4: המרה לרשת ישראל החדשה (לתצלום של עיריית ירושלים)
  let proj4P = null;
  function loadProj4() {
    if (window.proj4) return Promise.resolve();
    return proj4P || (proj4P = new Promise((res, rej) => {
      const sc = h('script', { src: 'vendor/proj4.min.js' });
      sc.onload = res; sc.onerror = () => { proj4P = null; rej(new Error('proj4')); };
      document.head.append(sc);
    }));
  }
  function loadLeaflet() {
    if (window.L) return loadProj4().catch(() => {});
    return leafletP || (leafletP = new Promise((res, rej) => {
      document.head.append(h('link', { rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css' }));
      const sc = h('script', { src: 'vendor/leaflet/leaflet.js' });
      sc.onload = () => loadProj4().catch(() => {}).then(res); sc.onerror = () => { leafletP = null; rej(new Error('טעינת המפה נכשלה')); };
      document.head.append(sc);
    }));
  }
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  // תצלומי אוויר של עיריות (חדים מאוד, רק בתחום העיר). מחוץ לתחום רואים את Esri מתחת
  const CITY_ORTHO = [
    ['https://gisn.tel-aviv.gov.il/arcgis/rest/services/WM/IView2Ortho2026WM/MapServer/tile/{z}/{y}/{x}', [[32.0265, 34.6711], [32.1484, 34.9179]], '© עיריית תל אביב-יפו'],
    ['https://tiles.arcgis.com/tiles/BtqYDIRT3FCK6rgL/arcgis/rest/services/city_ortho/MapServer/tile/{z}/{y}/{x}', [[29.4864, 34.8992], [29.6014, 34.9801]], '© עיריית אילת'],
    ['https://tiles.arcgis.com/tiles/7gJtYYpezyRvI0Jk/arcgis/rest/services/OldJerusalem20062024WML21/MapServer/tile/{z}/{y}/{x}', [[31.7665, 35.2148], [31.7952, 35.2535]], '© רשות העתיקות'],
  ];
  // עיריית ירושלים: תצלום אוויר 05/2026, עד 3 ס"מ לפיקסל, ברשת ישראל החדשה (ITM). כל אריח של המפה מצויר מאריחי ITM
  const JLM = { url: 'https://gisviewer.jerusalem.muni.il/arcgis/rest/services/Ortho052026/MapServer/tile/', ox: 205000, oy: 645000,
    res: [67.73346880027094, 33.86673440013547, 16.933367200067735, 8.466683600033868, 4.233341800016934, 2.116670900008467, 1.0583354500042335, 0.5291677250021167, 0.26458386250105836, 0.13229193125052918, 0.06614596562526459, 0.033072982812632296],
    bounds: [[31.5877, 35.0253], [32.0723, 35.5393]] };
  const ITM = '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=-24.0024,-17.1032,-17.8444,-0.33077,-1.85269,1.66969,5.4248 +units=m +no_defs';
  function itmLayer(L) {
    return L.GridLayer.extend({
      createTile(c, done) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256;
        const map = this._map, P = ll => window.proj4('WGS84', ITM, [ll.lng, ll.lat]);
        const px = c.scaleBy(L.point(256, 256));
        const tl = P(map.unproject(px, c.z)), tr = P(map.unproject(px.add([256, 0]), c.z)), bl = P(map.unproject(px.add([0, 256]), c.z)), br = P(map.unproject(px.add([256, 256]), c.z));
        // ITM -> פיקסלים באריח (מטריצה הפוכה של שני צלעות האריח)
        const ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = bl[0] - tl[0], vy = bl[1] - tl[1], det = ux * vy - vx * uy;
        const m11 = 256 * vy / det, m12 = -256 * vx / det, m21 = -256 * uy / det, m22 = 256 * ux / det;
        const need = Math.hypot(ux, uy) / 256; // מטר לפיקסל במפה
        let lv = JLM.res.findIndex(r => r <= need * 1.15); if (lv < 0) lv = JLM.res.length - 1;
        const r = JLM.res[lv], S = r * 256;
        const xs = [tl[0], tr[0], bl[0], br[0]], ys = [tl[1], tr[1], bl[1], br[1]];
        const c0 = Math.floor((Math.min(...xs) - JLM.ox) / S), c1 = Math.floor((Math.max(...xs) - JLM.ox) / S);
        const r0 = Math.floor((JLM.oy - Math.max(...ys)) / S), r1 = Math.floor((JLM.oy - Math.min(...ys)) / S);
        const ctx = cv.getContext('2d'); let left = 0;
        const finish = () => { if (--left <= 0) done(null, cv); };
        for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
          if (row < 0 || col < 0) continue;
          left++;
          const img = new Image();
          img.onload = () => {
            const dx = JLM.ox + col * S - tl[0], dy = JLM.oy - row * S - tl[1];
            ctx.setTransform(m11 * r, m21 * r, -m12 * r, -m22 * r, m11 * dx + m12 * dy, m21 * dx + m22 * dy);
            ctx.drawImage(img, 0, 0, 256.6, 256.6); // חפיפה קטנה, בלי קווים דקים בין האריחים
            finish();
          };
          img.onerror = finish;
          img.src = JLM.url + lv + '/' + row + '/' + col;
        }
        if (!left) setTimeout(() => done(null, cv), 0);
        return cv;
      },
    });
  }
  const EMPTY_TILE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  // תצלומי אוויר: גוגל (הכי חד בישראל) ו-Bing (ב-zoom עמוק ממשיך להגדיל את התמונה האחרונה במקום להיעלם)
  const LAYERS = {
    'גוגל – לוויין': ['https://mt{s}.google.com/vt/lyrs=y&hl=iw&x={x}&y={y}&z={z}', { subdomains: '0123', maxZoom: 22, maxNativeZoom: 21, attribution: '© Google' }],
    'Bing – תצלום אוויר': ['bing', { maxZoom: 22, maxNativeZoom: 19, attribution: '© Microsoft' }],
    'Esri – תצלום אוויר': [ESRI, { maxZoom: 22, maxNativeZoom: 19, attribution: '© Esri, Vantor' }],
    'עירייה – תצלום אוויר': ['city', { maxZoom: 22 }],
    'גוגל – מפה': ['https://mt{s}.google.com/vt/lyrs=m&hl=iw&x={x}&y={y}&z={z}', { subdomains: '0123', maxZoom: 22, maxNativeZoom: 21, attribution: '© Google' }],
  };
  // (1.209) כל שכבת רקע: כשאין קליטה או שהאריחים נכשלים, מפת כל הארץ השמורה בטאבלט מופיעה מתחת (js/offmap.js)
  const offWrap = ly => { if (window.OffMap && ly && ly.on) ly.on('add', () => { if (ly._map) OffMap.attach(ly._map, ly); }); return ly; };
  function tileLayer(url, o) {
    const L = window.L;
    if (url === 'city') return L.layerGroup([L.tileLayer(ESRI, { maxZoom: 22, maxNativeZoom: 19, attribution: '© Esri, Vantor' }),
      ...CITY_ORTHO.map(([u, b, a]) => L.tileLayer(u, { bounds: b, maxZoom: 22, maxNativeZoom: 21, minZoom: 12, errorTileUrl: EMPTY_TILE, attribution: a })),
      ...(window.proj4 ? [new (itmLayer(L))({ bounds: JLM.bounds, minZoom: 13, maxZoom: 22, attribution: '© עיריית ירושלים' })] : [])]);
    if (url !== 'bing') return offWrap(L.tileLayer(url, o));
    const quad = (x, y, z) => { let q = ''; for (let i = z; i > 0; i--) { const m = 1 << (i - 1); q += ((x & m) ? 1 : 0) + ((y & m) ? 2 : 0); } return q; };
    const Bing = L.TileLayer.extend({ getTileUrl: c => `https://ecn.t${(c.x + c.y) % 4}.tiles.virtualearth.net/tiles/a${quad(c.x, c.y, c.z)}.jpeg?g=1` });
    return offWrap(new Bing('', o));
  }
  // (1.151) כמו באורנים: סמן אדום שגוררים אל העץ (או נוגעים במפה), עם המיקום והכיוון שלי
  async function refineOnMap(t) {
    const others = cur.trees.filter(x => x !== t && x.lat != null);
    const start = t.lat != null ? [t.lat, t.lon] : others.length ? [others[0].lat, others[0].lon] : null;
    const res = await pickOnMap({ start, title: `נ"צ לעץ ${t.num || ''}`,
      others: others.map(o => ({ lat: o.lat, lon: o.lon, label: 'עץ ' + (o.num || '') })) });
    if (!res) return;
    t.lat = res[0]; t.lon = res[1]; t.acc = null; t.gpsSrc = 'map'; t.gpsTime = Date.now();
    saveSoon(); refreshRow(t); renderGps(t);
    toast('המיקום עודכן מהמפה', 2000);
  }

  // ---------- מדידה (DWG) בסקר לבנייה ----------
  // הקובץ נקרא פעם אחת לגאומטריה קטנה שנשמרת בטאבלט ובגוגל דרייב, כך שבשטח עובד גם בלי קליטה
  const planKey = p => 'plan:' + p.id;
  function pickFile(accept, multiple) {
    return new Promise(res => {
      const inp = h('input', { type: 'file', accept, class: 'hidden', multiple: !!multiple });
      inp.onchange = () => { res(multiple ? [...inp.files] : inp.files[0] || null); inp.remove(); };
      document.body.append(inp); inp.click();
    });
  }
  const PLAN_ACCEPT = '.dwg,.dxf,.pdf,.dwfx,.dwf,.jpg,.jpeg,.png,.webp,image/*,application/pdf';
  const PLAN_EXT = /\.(dwg|dxf|pdf|dwfx|dwf|jpe?g|png|webp)$/i;
  // כמה קובצי מדידה בסקר: cur.plan = הראשי (עליו מסמנים ומשמש לאקסל ול-DXF), cur.planAlt = הנוספים
  const planList = s => [s.plan, ...(s.planAlt || [])].filter(Boolean);
  const planLabel = p => p.file || p.name || 'מדידה';
  async function readPlanFile(f, scale) {
    let r;
    try { r = await Plan.parseFile(f); }
    catch (e) { console.error(e); alert(`לא הצלחתי לקרוא את ${f.name}: ` + e.message); return null; }
    const g = r.geom;
    if (!g.paths.length && !g.image) { alert(`לא נמצאו קווים בקובץ ${f.name}`); return null; }
    const id = uid();
    await DB.putPhoto({ id: planKey({ id }), geom: g });
    await DB.putPhoto({ id: 'plandwg:' + id, blob: new Blob([f], { type: f.type || 'application/octet-stream' }), name: f.name });
    if (r.image) await DB.putPhoto({ id: 'planimg:' + id, blob: r.image });
    const p = { id, name: g.name, file: f.name, crs: g.crs, treeBlock: g.treeBlock, added: Date.now(), gv: g.v || 1 };
    if (g.crs === 'paper') p.scale = scale || 250;
    return { p, g };
  }
  // טעינת קובץ אחד או כמה. כשכבר יש מדידה, הקבצים החדשים נוספים לסקר ושואלים איזה מהם הראשי
  async function loadPlanFile(file) {
    let files = file ? (Array.isArray(file) ? file : [file]) : await pickFile(PLAN_ACCEPT, true);
    files = (files || []).filter(Boolean);
    if (!files.length) return false;
    toast(files.length > 1 ? `קורא ${files.length} קובצי מדידה…` : 'קורא את המדידה…', 2500);
    const had = !!cur.plan, added = [];
    for (const f of files) {
      const r = await readPlanFile(f, cur.plan && cur.plan.scale);
      if (!r) continue;
      added.push(r);
      if (!cur.plan) cur.plan = r.p;
      else cur.planAlt = [...(cur.planAlt || []), r.p];
    }
    if (!added.length) return false;
    await saveNow(); Sync.kick(true);
    const all = planList(cur);
    if (all.length > 1) {
      const pick = await askChoice('על איזה קובץ עובדים?', 'הקובץ הראשי הוא זה שנפתח במסך המדידה ועליו מסמנים את העצים. אפשר להחליף בכל רגע, והעצים שסימנת נשארים באותן קואורדינטות.',
        all.map(p => ({ value: p.id, label: planLabel(p), primary: p.id === (had ? added[added.length - 1].p.id : cur.plan.id), hint: p === cur.plan ? 'הראשי עכשיו' : added.some(a => a.p === p) ? 'חדש' : null })));
      if (pick) await setMainPlan(pick, true);
    }
    const r = added.find(a => a.p === cur.plan) || added[added.length - 1], g = r.g;
    const nsv = Plan.surveyorTrees(g).length;
    toast(added.length > 1 && cur.plan !== r.p ? `נוספו ${added.length} קובצי מדידה`
      : g.crs === 'paper' ? 'השרטוט נטען. קנה מידה וכיול: בכפתור ⋯ במסך המדידה' : `המדידה נטענה${nsv ? `: ${nsv} עצים של המודד` : ''}${g.crs === 'itm' ? '' : ' (לא ברשת ישראל, בלי תצלום אוויר ו-GPS)'}`, 4500);
    return true;
  }
  async function setMainPlan(id, quiet) {
    const alt = cur.planAlt || [], np = alt.find(p => p.id === id);
    if (!np) return false;
    cur.planAlt = [cur.plan, ...alt.filter(p => p !== np)].filter(Boolean);
    cur.plan = np;
    await saveNow(); Sync.kick();
    if (!quiet) toast('הקובץ הראשי עכשיו: ' + planLabel(np), 2500);
    return true;
  }
  async function removePlan(p) {
    for (const k of [planKey(p), 'plandwg:' + p.id, 'planimg:' + p.id]) DB.deletePhoto(k).catch(() => {});
    const alt = (cur.planAlt || []).filter(x => x !== p);
    if (cur.plan === p) { cur.plan = alt[0] || null; cur.planAlt = alt.slice(1); }
    else cur.planAlt = alt;
    if (!cur.planAlt.length) delete cur.planAlt;
    await saveNow(); Sync.kick();
  }
  // גרירת קובץ מדידה מהמחשב אל מסך הסקר לבנייה
  function planDropOk() {
    return cur && Construction.isConstruction(cur) && location.hash.startsWith('#/s/') && !document.querySelector('.plan-ov, .modal');
  }
  function initPlanDrop() {
    let depth = 0, mark = null;
    const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    const hide = () => { depth = 0; if (mark) { mark.remove(); mark = null; } };
    window.addEventListener('dragenter', e => {
      if (!hasFiles(e) || !planDropOk()) return;
      e.preventDefault(); depth++;
      if (!mark) { mark = h('div', { class: 'drop-plan' }, h('div', {}, icon('pin'), cur.plan ? 'שחרר כדי להוסיף קובץ מדידה' : 'שחרר כדי לטעון את המדידה')); document.body.append(mark); }
    });
    window.addEventListener('dragover', e => { if (hasFiles(e) && planDropOk()) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    window.addEventListener('dragleave', e => { if (mark && --depth <= 0) hide(); });
    window.addEventListener('drop', async e => {
      if (!hasFiles(e)) return;
      e.preventDefault(); hide();
      if (!planDropOk()) return;
      const fs = [...e.dataTransfer.files].filter(x => PLAN_EXT.test(x.name));
      if (!fs.length) { toast('הקובץ הזה לא נתמך. אפשר DWG, DXF, PDF, DWFx או תמונה', 3500); return; }
      if (await loadPlanFile(fs)) renderSurvey();
    });
  }
  const GEOM_V = 5; // 2: צבעים, סוגי קו, טקסטים ומילויים מהקובץ. 3: עצי המודד לפי שכבה (2TREE_PT). 4: בלי בלוקי כיתוב (ANOT0) בשכבת העצים. 5: בלוק שמצויר רחוק (TREE בקפלן 6) נחשב עץ רק ליד סמל עץ
  async function planGeom(p) {
    let d = await DB.getPhoto(planKey(p)), g = d && d.geom;
    // מדידה שנקראה בגרסה קודמת: קוראים שוב מהקובץ המקורי ששמור במכשיר, כדי שתיראה כמו ב-BricsCAD
    // גם מדידת DWG/DXF שנקראה לפני שנשמרו בה קווי הגבול (גבול חלקה) והשכבות
    const old = g && ((g.v || 1) < GEOM_V || ((!g.bounds || !g.layers) && /\.(dwg|dxf)$/i.test(p.file || '')));
    if (old && !Plan.isPaper(p)) {
      const o = await DB.getPhoto('plandwg:' + p.id);
      if (o && o.blob) {
        try {
          const r = await Plan.parseFile(new File([o.blob], p.file || o.name || 'plan.dwg'));
          if (r.geom.paths.length) {
            g = r.geom;
            await DB.putPhoto({ id: planKey(p), geom: g });
            p.gv = GEOM_V; p.odGeoId = null; // עולה שוב לגוגל דרייב, כדי שגם המכשיר השני יקבל
            await saveNow(); Sync.kick();
          }
        } catch (e) { console.warn('plan re-read', e); }
      } else if ((g.v || 1) < GEOM_V && p.gv >= GEOM_V && p.odGeoId) g = null; // במכשיר אחר כבר נקראה מחדש: מורידים
    }
    // נטענה במכשיר אחר: מגוגל דרייב
    if (!g) {
      if (!p.odGeoId) return null;
      const blob = await OD.download(p.odGeoId);
      if (!blob) return null;
      g = JSON.parse(await blob.text());
      await DB.putPhoto({ id: planKey(p), geom: g });
    }
    // שרטוט שהוא תמונה: התמונה נשמרת לחוד
    let img = null;
    if (g.image) {
      const di = await DB.getPhoto('planimg:' + p.id);
      img = di && di.blob;
      if (!img && p.odImgId) { img = await OD.download(p.odImgId); if (img) await DB.putPhoto({ id: 'planimg:' + p.id, blob: img }); }
    }
    return { g, img };
  }
  async function openPlan(focusId) {
    if (!cur.plan && !(await loadPlanFile())) return;
    let pg;
    try { pg = await planGeom(cur.plan); } catch (e) { console.error(e); }
    const g = pg && pg.g;
    if (!g) { toast(cur.plan.odGeoId ? 'לא הצלחתי להוריד את המדידה מגוגל דרייב. צריך קליטה' : 'המדידה עוד לא עלתה מהמכשיר שבו נטענה', 4000); return; }
    try { await loadLeaflet(); } catch (e) { toast(e.message, 3000); return; }
    const before = cur.trees.length;
    const imageUrl = pg.img ? URL.createObjectURL(pg.img) : null;
    const openId = await PlanView.open({
      survey: cur, geom: g, imageUrl, h, toast, uid, makeTree, focusId,
      plans: planList(cur).map(p => ({ id: p.id, label: planLabel(p), main: p === cur.plan })),
      askNumber, askChoice, save: saveSoon,
      tileLayer: name => tileLayer(...(LAYERS[name] || LAYERS['גוגל – לוויין'])),
    });
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    await saveNow();
    // החלפת הקובץ הראשי מתוך מסך המדידה: נפתח מיד על הקובץ שנבחר
    if (openId && openId.switchTo) { await setMainPlan(openId.switchTo); return openPlan(focusId); }
    if (openId && treeById(openId)) { curTreeId = openId; go(`#/s/${cur.id}/trees/t/${encodeURIComponent(openId)}`); return; }
    if (!treeById(curTreeId)) autoPickTree();
    if (before !== cur.trees.length || tab !== 'trees') { renderSurvey(); return; }
    renderTreeList(); renderEditor();
  }

  // ---------- חיפוש סקרים בענן ----------
  // כל הסקרים שעלו לגוגל דרייב, מכל מכשיר. אפשר לפתוח סקר כמו שהוא, או להתחיל ממנו סקר חדש (למשל בשנה הבאה)
  let cloudCache = null;
  async function renderCloud() {
    const app = $('#app');
    const q = h('input', { class: 'in', type: 'search', placeholder: 'סמל מוסד, שם, רחוב, עיר או פרויקט', style: 'font-size:18px' });
    const list = h('div', { class: 'stack' });
    const msg = h('div', { class: 'muted small', role: 'status' });
    const arch = h('div', { class: 'stack' });
    // סקרים שהוסרו מהדף הראשי (בטאבלט, גם בלי קליטה): פתיחה או החזרה לדף הראשי
    const offBox = h('div', { class: 'stack' });
    const drawOff = async () => {
      const off = (await DB.allSurveys()).filter(s => s.offHome).sort((a, b) => (b.offHome || 0) - (a.offHome || 0));
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = off.filter(s => { const t = [s.code, s.siteName, s.street, s.city, s.project, s.site].join(' ').toLowerCase(); return words.every(w => t.includes(w)); });
      offBox.replaceChildren(...(off.length ? [h('h2', { class: 'proj-head' }, `הוסרו מהדף הראשי (${off.length})`),
        ...shown.map(s => h('div', { class: 'card stack' },
          h('div', { class: 't', style: 'font-weight:600' }, s.site || 'סקר ללא שם'),
          h('div', { class: 'muted small' }, [s.code ? 'סמל ' + s.code : null, s.project, fmtDate(s.date)].filter(Boolean).join(' · ')),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => { await setOffHome(s, false); toast('הסקר חזר לדף הראשי', 2500); drawOff(); } }, 'החזר לדף הראשי'),
            h('button', { class: 'btn', onclick: () => go('#/s/' + s.id) }, 'פתח'))))] : []));
    };
    q.addEventListener('input', drawOff);
    const archBtn = h('button', { class: 'btn primary', onclick: () => searchArchive(q.value, arch, archBtn) }, '🔎 חפש גם בארכיון בגוגל דרייב (קובצי אקסל)');
    const archive = await DB.getKV('gdArchive', null);
    const archWhere = h('div', { class: 'muted small' }, 'הארכיון: ' + (archive ? 'התיקייה "' + archive.name + '" ותתי התיקיות שלה' : 'כל הדרייב') + ' · ',
      h('a', { href: '#/settings' }, 'שינוי בהגדרות'));
    q.addEventListener('keydown', e => { if (e.key === 'Enter') searchArchive(q.value, arch, archBtn); });
    app.replaceChildren(bar('חיפוש סקרים בענן', '#/'), h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' }, q,
      h('div', { class: 'row' }, archBtn, h('button', { class: 'btn', onclick: () => go('#/import') }, '📥 ייבוא סקרים ישנים מאקסל')), archWhere, arch, offBox, msg, list));
    drawOff();
    if (!(await OD.connected())) { msg.textContent = 'צריך לחבר את גוגל דרייב בהגדרות כדי לחפש בענן.'; return; }
    if (archive && navigator.onLine) OD.folderTree(archive.id).catch(() => {}); // מכין מראש את מבנה התיקיות של הארכיון, כדי שהחיפוש יהיה מהיר
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hay = e => [e.code, e.siteName, e.street, e.city, e.project, e.site, e.manager].join(' ').toLowerCase();
      const found = (cloudCache || []).filter(e => words.every(w => hay(e).includes(w)))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      msg.textContent = cloudCache ? `${found.length} סקרים` + (words.length ? ` מתוך ${cloudCache.length}` : '') : '';
      list.replaceChildren(...found.slice(0, 100).map(e => h('div', { class: 'card stack' },
        h('div', { class: 't', style: 'font-weight:600' }, e.siteName || e.site || 'סקר ללא שם'),
        h('div', { class: 'muted small' }, [e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), e.project, fmtDate(e.date)].filter(Boolean).join(' · ')),
        h('div', { class: 'small' }, `${e.trees} עצים · ${e.photos} תמונות` + (e.finished ? ' · ✓ הסתיים' : '')),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: ev => fromCloud(e, true, ev.currentTarget) }, 'סקר חדש על בסיסו'),
          h('button', { class: 'btn', onclick: ev => local.has(e.id) ? go('#/s/' + e.id) : fromCloud(e, false, ev.currentTarget) }, local.has(e.id) ? 'פתח (נמצא בטאבלט)' : 'פתח את הסקר הזה'),
          e.folderId ? h('button', { class: 'btn', onclick: ev => showVersions(e, ev.currentTarget) }, 'גרסאות קודמות') : null))));
    };
    q.addEventListener('input', draw);
    draw();
    msg.textContent = 'טוען מהענן…';
    try { cloudCache = (await Sync.cloudIndex()).filter(e => !e.deleted); draw(); setTimeout(() => q.focus(), 50); }
    catch (e) { msg.textContent = (e instanceof OD.AuthError ? 'צריך להתחבר מחדש לגוגל דרייב בהגדרות. ' : 'הטעינה נכשלה: ') + e.message; }
  }

  // ---------- עותקי האקסל שהסקר לבנייה מסונכרן איתם (1.84.0) ----------
  // ori מעביר את התיקייה (אקסל + קובצי BricsCAD) לשולחן העבודה או לתיקיית הלקוח ומשנה שמות: כאן רואים לאילו קבצים
  // הייעוד נכתב, ובוחרים פעם אחת קובץ נוסף (למשל העותק בשולחן העבודה). הייעוד נכתב לכל העותקים ונקרא מכל עותק שהשתנה
  function xlLinkCard(s) {
    const list = h('div', { class: 'stack' }, h('div', { class: 'muted small' }, 'בודק בגוגל דרייב…'));
    const found = h('div', { class: 'stack' });
    const q = h('input', { type: 'search', placeholder: 'שם הקובץ, רחוב או פרויקט', value: s.street || s.project || '', style: 'flex:1;min-width:180px' });
    const fileRow = (f, path, btn) => h('div', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
      h('div', { style: 'flex:1;min-width:200px' },
        h('div', { style: 'font-weight:600;overflow-wrap:anywhere' }, '📄 ' + f.name.replace(/\.xls[xm]$/i, '')),
        h('div', { class: 'muted small' }, [path.join(' / '), f.lastModifiedDateTime ? 'עודכן ' + new Date(f.lastModifiedDateTime).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · '))),
      h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(f.id) + '/view', target: '_blank', rel: 'noopener' }, 'פתח'),
      btn);
    async function draw(search) {
      try {
        const files = await Sync.xlLinked(s, search);
        const paths = await Promise.all(files.map(pathOf));
        list.replaceChildren(...(files.length ? files.map((f, i) => fileRow(f, paths[i],
          h('button', { class: 'btn', title: 'להפסיק לסנכרן עם הקובץ הזה', onclick: async ev => {
            if (!confirm(`להפסיק לסנכרן את הייעוד עם "${f.name}"? הקובץ עצמו לא נמחק.`)) return;
            ev.currentTarget.disabled = true; await Sync.xlUnpin(s, f.id); draw();
          } }, 'הסר')))
          : [h('div', { class: 'muted small' }, 'עדיין אין קובץ אקסל של הסקר בגוגל דרייב. הוא נוצר ב"סיום סקר", או בחר קובץ קיים למטה.')]));
      } catch (e) { list.replaceChildren(h('div', { class: 'small' }, (e instanceof OD.AuthError ? 'צריך להתחבר מחדש לגוגל דרייב בהגדרות. ' : 'הבדיקה נכשלה: ') + e.message)); }
    }
    async function search(btn) {
      const text = q.value.trim();
      if (!text) { toast('כתוב חלק משם הקובץ'); return; }
      btn.disabled = true; found.replaceChildren(h('div', { class: 'muted small' }, 'מחפש בכל הדרייב…'));
      try {
        const linked = new Set(s.xlIds || []);
        const files = (await OD.searchExcel(text, null)).filter(f => /\.xlsm$/i.test(f.name) && !/^טעינת עצים/.test(f.name) && !linked.has(f.id));
        const paths = await Promise.all(files.map(pathOf));
        const rows = files.map((f, i) => ({ f, path: paths[i] })).filter(r => !r.path.some(n => /^גיבוי אפליקציית סקרי עצים$/.test(n))).slice(0, 15);
        found.replaceChildren(...(rows.length ? rows.map(({ f, path }) => fileRow(f, path,
          h('button', { class: 'btn primary', onclick: async ev => {
            const b = ev.currentTarget; b.disabled = true; b.textContent = 'בודק את הקובץ…';
            try {
              const c = await Sync.xlCheck(s, f.id);
              if (!c.survey) { toast('זה לא אקסל של סקר לבנייה (אין בו גיליון "סקר")', 5000); b.disabled = false; b.textContent = 'סנכרן עם הקובץ'; return; }
              const warn = [!c.dateOk && 'התאריך בקובץ שונה מתאריך הסקר', c.total && c.matched < c.total / 2 && `רק ${c.matched} מתוך ${c.total} מספרי העצים נמצאים בקובץ`].filter(Boolean);
              if (warn.length && !confirm(warn.join('. ') + '.\nייתכן שזה קובץ של סקר אחר, והייעוד ייכתב אליו. לסנכרן בכל זאת?')) { b.disabled = false; b.textContent = 'סנכרן עם הקובץ'; return; }
              b.textContent = 'מסנכרן…';
              const r = await Sync.xlPin(s, f.id);
              toast(`✓ הסקר מסונכרן עכשיו גם עם "${f.name}"` + (r && r.pulled ? ` (ייעוד ${r.pulled} עצים נלקח מהקובץ)` : ''), 5000);
              found.replaceChildren(); draw();
            } catch (e) { toast('נכשל: ' + e.message, 5000); b.disabled = false; b.textContent = 'סנכרן עם הקובץ'; }
          } }, 'סנכרן עם הקובץ')))
          : [h('div', { class: 'muted small' }, 'לא נמצאו קבצים')]));
      } catch (e) { found.replaceChildren(h('div', { class: 'small' }, 'החיפוש נכשל: ' + e.message)); }
      finally { btn.disabled = false; }
    }
    const sbtn = h('button', { class: 'btn', onclick: ev => search(ev.currentTarget) }, 'חפש');
    q.addEventListener('keydown', e => { if (e.key === 'Enter') search(sbtn); });
    draw(false);
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'קובצי האקסל שהייעוד מסונכרן איתם'),
      h('div', { class: 'muted small' }, 'הייעוד נכתב לכל הקבצים ברשימה, ושינוי בכל אחד מהם (באקסל או ב-BricsCAD) חוזר לאפליקציה. עותקים חדשים של הסקר נמצאים לבד גם אחרי העברה או שינוי שם. קובץ ישן (למשל בשולחן העבודה) מוסיפים פעם אחת:'),
      list,
      h('div', { class: 'row', style: 'gap:8px' }, q, sbtn, h('button', { class: 'btn', onclick: () => { list.replaceChildren(h('div', { class: 'muted small' }, 'מחפש עותקים…')); draw(true); } }, 'רענן')),
      found);
  }

  // ---------- הארכיון בגוגל דרייב: כל קובצי האקסל של הסקרים (גם מהתוכנה במחשב) ----------
  // חיפוש לפי שם הקובץ או תוכן (שם מוסד, סמל), ופתיחה כסקר חדש להיום עם העצים, ההערות והתמונות מהקובץ
  const pathCache = new Map();
  async function pathOf(f) {
    const pid = f.parents && f.parents[0];
    if (!pid) return [];
    if (!pathCache.has(pid)) pathCache.set(pid, OD.folderPath(pid, 5).catch(() => []));
    return pathCache.get(pid);
  }
  async function searchArchive(text, box, btn) {
    text = text.trim();
    if (!text) { toast('כתוב שם מוסד, סמל או רחוב'); return; }
    if (!navigator.onLine) { toast('אין קליטה'); return; }
    btn.disabled = true;
    box.replaceChildren(h('div', { class: 'muted small' }, 'מחפש בארכיון…'));
    try {
      const archive = await DB.getKV('gdArchive', null);
      const files = await OD.searchExcel(text, archive && archive.id);
      const paths = await Promise.all(files.map(pathOf)); // במקביל
      const rows = files.map((f, i) => ({ f, path: paths[i] }))
        .filter(r => !r.path.some(n => /^גיבוי אפליקציית סקרי עצים$/.test(n))); // עותקים של האפליקציה עצמה מופיעים למעלה
      box.replaceChildren(h('div', { class: 'muted small' }, rows.length ? `${rows.length} קבצים בארכיון` : 'לא נמצאו קבצים בארכיון'),
        ...rows.slice(0, 40).map(({ f, path }) => h('div', { class: 'card stack' },
          h('div', { class: 't', style: 'font-weight:600;overflow-wrap:anywhere' }, '📄 ' + f.name.replace(/\.xls[xm]$/i, '')),
          h('div', { class: 'muted small' }, [path.join(' / '), f.lastModifiedDateTime ? fmtDate(f.lastModifiedDateTime.slice(0, 10)) : ''].filter(Boolean).join(' · ')),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: ev => fromArchive(f, path, ev.currentTarget) }, '📂 סקר חדש מהיום (עם העצים והתמונות)'),
            h('button', { class: 'btn', onclick: ev => fromArchive(f, path, ev.currentTarget, true) }, '✏️ ערוך את הסקר המקורי (בתאריך שלו)'),
            // הורדה אחרי המתנה לרשת נחסמת בדפדפן בטלפון, אז פותחים את הקובץ בגוגל דרייב (משם אפשר להוריד)
            h('a', { class: 'btn', href: 'https://drive.google.com/file/d/' + encodeURIComponent(f.id) + '/view', target: '_blank', rel: 'noopener' }, 'הצג את האקסל בדרייב')))));
    } catch (e) { box.replaceChildren(h('div', {}, (e instanceof OD.AuthError ? 'צריך להתחבר מחדש לגוגל דרייב בהגדרות. ' : 'החיפוש נכשל: ') + e.message)); }
    finally { btn.disabled = false; }
  }
  // keepDate: עריכה של הסקר המקורי בתאריך שלו (הקובץ בארכיון לא משתנה; הסקר נשמר כקובץ של האפליקציה בתאריך המקורי)
  async function fromArchive(f, path, btn, keepDate, apply) {
    btn.disabled = true; const label = btn.textContent;
    try {
      btn.textContent = 'מוריד…';
      // קובץ שהורד מראש מהרשימה ("סקרים קודמים"): בלי הורדה נוספת, עובד גם בלי קליטה
      const b = (await DB.getKV('wlPrev:' + f.id, null)) || await OD.download(f.id);
      if (!b) throw new Error('הקובץ לא נמצא');
      btn.textContent = 'קורא את הקובץ…';
      const r = await Importer.parse(await b.arrayBuffer(), f.name, { photos: true });
      if (!r) throw new Error('הקובץ לא נראה כמו סקר בטיחות עצים');
      // אקסל בלי תמונות (מקושרות מהתיקייה Pictures ונכנסות רק בהדפסה): לוקחים אותן מה-PDF באותו שם שליד האקסל
      if (r.trees.length && !r.trees.some(t => t.images && t.images.length)) {
        btn.textContent = 'מחפש את התמונות ב-PDF…';
        try { await photosFromPdf(f, r); } catch (e) { r.warnings.push('התמונות מה-PDF לא נקראו: ' + e.message); }
      }
      const yi = path.findIndex(n => /^\s*(19|20)\d\d\s*$/.test(n));
      const old = Object.assign({}, r.survey, { id: 'file', project: (yi >= 0 && path[yi + 1]) || path[path.length - 1] || '', date: r.survey.date || (f.lastModifiedDateTime || '').slice(0, 10) });
      old.trees = r.trees.map(t => Object.assign({ id: uid(), photos: [] }, t));
      const s = await copySurvey(old, false, false);
      if (keepDate) { delete s.prev; s.date = old.date || s.date; s.source = { file: f.name, fileId: f.id }; s.dateAskedDay = today(); } // בלי השאלה על עדכון התאריך
      else s.prev = { file: f.name, fileId: f.id, date: old.date };
      if (apply) apply(s);
      btn.textContent = 'מוסיף את התמונות…';
      const n = await addOldPhotos(s, r.trees, old.date);
      const w = r.warnings.filter(x => !/^עץ בלי מספר/.test(x));
      toast((keepDate ? `נפתח הסקר המקורי ${f.name} בתאריך ${fmtDate(s.date)}: ${s.trees.length} עצים, ${n} תמונות. הקובץ בארכיון לא משתנה.`
        : `נפתח סקר חדש להיום על בסיס ${f.name} (${fmtDate(old.date)}): ${s.trees.length} עצים, ${n} תמונות.`) + (w.length ? ' ' + w.join('; ') : ''), 6000);
      go('#/s/' + s.id + '/details');
    } catch (e) { toast('נכשל: ' + e.message, 5000); btn.textContent = label; btn.disabled = false; }
  }

  // ה-PDF שליד האקסל בארכיון (אותו שם, סיומת pdf): הורדה מראש מהרשימה (wlPrev:<id>) או מגוגל דרייב
  async function photosFromPdf(f, r) {
    const base = f.name.replace(/\.xls[xm]?$/i, '');
    // (1.206) ה-PDF שהורד מראש עם האקסל מרשימת עבודה: בלי לחפש בדרייב, כך שזה עובד גם בלי קליטה
    let b = await DB.getKV('wlPrevPdf:' + f.id, null);
    if (!b) {
      let pf = null;
      for (const par of f.parents || []) { pf = await OD.findFile(par, base + '.pdf'); if (pf) break; }
      if (!pf) { r.warnings.push('אין תמונות באקסל ולא נמצא PDF באותו שם'); return 0; }
      b = (await DB.getKV('wlPrev:' + pf.id, null)) || await OD.download(pf.id);
    }
    if (!b) return 0;
    const n = await Importer.attachPdfPhotos(await b.arrayBuffer(), r.trees, r.warnings);
    if (!n) r.warnings.push('ב-PDF לא נמצאו תמונות של עצים');
    return n;
  }

  // גרסאות קודמות של סקר (נשמרות לפני עריכה ביום אחר): שחזור כסקר נפרד, או הורדה של האקסל/PDF הישן
  async function showVersions(e, btn) {
    const card = btn.closest('.card');
    let box = card.querySelector('.versions');
    if (box) { box.remove(); return; }
    box = h('div', { class: 'versions stack small' }, 'טוען…');
    card.append(box);
    try {
      const kids = await OD.children(e.folderId);
      const vf = kids.find(x => x.folder && x.name === 'גרסאות קודמות');
      const files = vf ? (await OD.children(vf.id)).filter(f => f.file) : [];
      if (!files.length) { box.replaceChildren('אין גרסאות קודמות לסקר הזה.'); return; }
      files.sort((a, b) => b.name.localeCompare(a.name, 'he'));
      box.replaceChildren(...files.map(f => h('div', { class: 'row', style: 'align-items:center' },
        h('span', { style: 'flex:1;min-width:0;overflow-wrap:anywhere' }, f.name),
        /\.json$/i.test(f.name)
          ? h('button', { class: 'btn', onclick: ev => restoreVersion(f, ev.currentTarget) }, 'שחזר כסקר נפרד')
          : h('button', { class: 'btn', onclick: async ev => {
            ev.currentTarget.disabled = true;
            try { const b = await OD.download(f.id); if (b) downloadFile(b, f.name); } catch (err) { toast('נכשל: ' + err.message, 4000); }
            finally { ev.currentTarget.disabled = false; }
          } }, 'הורד'))));
    } catch (err) { box.replaceChildren('הטעינה נכשלה: ' + err.message); }
  }
  // הגרסה הישנה נפתחת כסקר נוסף, עם התאריך והתמונות שלה. הסקר הנוכחי לא משתנה
  async function restoreVersion(f, btn) {
    btn.disabled = true;
    try {
      const b = await OD.download(f.id);
      if (!b) throw new Error('הקובץ לא נמצא');
      const old = JSON.parse(await b.text());
      const s = await copySurvey(old, true, false);
      s.date = old.date || s.date; s.restoredFrom = { id: old.id, file: f.name }; s.dateAskedDay = today(); // בלי השאלה על עדכון התאריך
      await DB.putSurvey(s);
      toast(`הגרסה שוחזרה כסקר נפרד מ-${fmtDate(s.date)}. הסקר הנוכחי לא השתנה.`, 5000);
      go('#/s/' + s.id + '/trees');
    } catch (err) { toast('השחזור נכשל: ' + err.message, 5000); }
    finally { btn.disabled = false; }
  }

  // ---------- ייבוא סקרים ישנים מאקסל ----------
  // מקור: תיקייה במחשב (למשל גוגל דרייב), או תיקייה בגוגל דרייב. רק קובצי אקסל נקראים, ובתיקייה המקורית לא משתנה כלום.
  // כל סקר נשמר ישר בגיבוי בגוגל דרייב (נתונים + עותק של האקסל המקורי, עם התמונות שבתוכו), בלי להישאר בטאבלט,
  // ואחר כך מופיע בחיפוש בענן. בסוף: דוח בקרה (מה יובא, מה עם אזהרות ומה נכשל ולמה), שנשמר וגם יורד כאקסל
  const XL = /\.xls[xm]$/i;
  // מזהה קבוע לכל קובץ מקור: ייבוא חוזר של אותו קובץ מעדכן את אותו סקר ולא יוצר כפול
  function srcId(key) {
    let a = 0x811c9dc5, b = 0x9e3779b9;
    for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13); }
    return 'imp' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  // פרויקט לפי מיקום הקובץ: מדלגים על תיקיות שנה (2018…) ולוקחים את התיקייה הבאה (למשל האזור)
  const projectFromPath = (path, rootName) => path.find(p => !/^\s*(19|20)\d\d\s*$/.test(p)) || rootName;

  async function renderImport() {
    const app = $('#app');
    const main = h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' });
    app.replaceChildren(bar('ייבוא סקרים ישנים', '#/cloud'), main);
    if (!(await OD.connected())) { main.append(h('div', { class: 'card' }, 'צריך לחבר את גוגל דרייב בהגדרות.')); return; }
    const box = h('div', { class: 'stack' });
    const last = await DB.getKV('importLog', null);
    // תיקייה במחשב: הדפדפן נותן רק לקרוא את הקבצים, אין לו גישה לשנות בה משהו
    const pick = h('input', { type: 'file', webkitdirectory: '', multiple: true, style: 'display:none' });
    pick.onchange = () => {
      const all = [...pick.files];
      if (!all.length) return;
      const rootName = (all[0].webkitRelativePath || '').split('/')[0] || 'תיקייה';
      const files = all.filter(f => !/^~\$/.test(f.name) && /\.xls[xm]?$/i.test(f.name)).map(f => {
        const segs = (f.webkitRelativePath || f.name).split('/');
        const path = segs.slice(1, -1);
        return { key: 'loc:' + segs.slice(1).join('/') + '|' + f.size, name: f.name, path, size: f.size, when: f.lastModified || Date.now(), project: projectFromPath(path, rootName), get: async () => f, src: () => ({ blob: f, name: f.name }) };
      });
      choose(files, rootName, all.length - files.length);
      pick.value = '';
    };
    main.append(
      h('div', { class: 'card stack' },
        h('b', {}, '💻 מתיקייה במחשב (גם גוגל דרייב)'),
        h('div', { class: 'small' }, 'בכרום במחשב: בוחרים תיקייה (למשל "יציבות עצים" או תיקייה של שנה אחת). נקראים רק קובצי האקסל, כולל בתתי-התיקיות. קובצי PDF ושאר הקבצים לא נקראים, ובתיקייה לא משתנה כלום. כרום ישאל אם לאשר "העלאה" של הקבצים לאתר: זו רק קריאה שלהם בתוך האפליקציה.'),
        h('button', { class: 'btn primary big', onclick: () => pick.click() }, '📂 בחר תיקייה במחשב'), pick),
      h('div', { class: 'card stack' },
        h('b', {}, '☁️ מתיקייה בגוגל דרייב'),
        h('button', { class: 'btn big', onclick: () => browse() }, 'בחר תיקייה בגוגל דרייב')),
      last ? h('button', { class: 'btn', onclick: () => showReport(last) }, `📋 דוח הבקרה של הייבוא האחרון (${new Date(last.at).toLocaleDateString('he-IL')})`) : null,
      box);

    const trail = [{ id: null, name: 'גוגל דרייב' }];
    const browse = async () => {
      const here = trail[trail.length - 1];
      box.replaceChildren(h('div', { class: 'muted small' }, 'טוען…'));
      let items;
      try { items = await OD.children(here.id); } catch (e) { box.replaceChildren(h('div', {}, 'הטעינה נכשלה: ' + e.message)); return; }
      const dirs = items.filter(x => x.folder).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      const xl = items.filter(x => x.file && XL.test(x.name)).length;
      box.replaceChildren(
        h('div', { class: 'card stack' },
          h('div', { class: 'row', style: 'align-items:center;flex-wrap:wrap;gap:4px' }, ...trail.map((t, i) => h('button', { class: 'chip' + (i === trail.length - 1 ? ' on' : ''), onclick: () => { trail.length = i + 1; browse(); } }, t.name))),
          h('div', { class: 'muted small' }, `${dirs.length} תיקיות${xl ? `, ${xl} קובצי אקסל` : ''} כאן`),
          here.id ? h('button', { class: 'btn primary big', onclick: () => scan(here) }, `🔎 סרוק את "${here.name}"`) : null),
        h('div', { class: 'stack' }, dirs.map(d => h('button', { class: 'btn', style: 'justify-content:flex-start', onclick: () => { trail.push({ id: d.id, name: d.name }); browse(); } }, '📁 ' + d.name))));
    };
    const scan = async here => {
      const status = h('div', { class: 'small', role: 'status' }, 'סורק…');
      box.replaceChildren(h('div', { class: 'card stack' }, status));
      const files = [];
      let other = 0;
      const walk = async (id, path, depth) => {
        for (const it of await OD.children(id)) {
          if (it.folder && depth < 6) await walk(it.id, path.concat(it.name), depth + 1);
          else if (it.file && /\.xls[xm]?$/i.test(it.name) && !/^~\$/.test(it.name)) files.push({ key: 'od:' + it.id, name: it.name, path, size: it.size || 0, when: it.lastModifiedDateTime ? new Date(it.lastModifiedDateTime).getTime() : Date.now(), project: projectFromPath(path, here.name), get: () => OD.download(it.id), src: () => ({ odId: it.id, name: it.name }) });
          else if (it.file) other++;
        }
        status.textContent = `סורק… נמצאו ${files.length} קובצי אקסל`;
      };
      try { await walk(here.id, [], 0); } catch (e) { status.textContent = 'הסריקה נכשלה: ' + e.message; return; }
      choose(files, here.name, other);
    };

    // בחירה לפי פרויקט (אלפי קבצים: לא מציגים כל קובץ, רק כמה יש בכל פרויקט)
    const choose = async (files, rootName, skipped) => {
      const done = await DB.getKV('importedSrc', {});
      const groups = new Map();
      for (const f of files) { if (!groups.has(f.project)) groups.set(f.project, []); groups.get(f.project).push(f); }
      const sel = new Set(groups.keys());
      let redo = false;
      const proj = h('input', { class: 'in', placeholder: 'פרויקט אחד לכל הקבצים (ריק = לפי התיקיות, כמו ברשימה)' });
      const go1 = h('button', { class: 'btn primary big' });
      const list = h('div', { class: 'stack small' });
      const todo = () => files.filter(f => sel.has(f.project) && (redo || !done[f.key]));
      const draw = () => {
        const n = todo().length;
        go1.textContent = `📥 ייבא ${n} קבצים`; go1.disabled = !n;
        list.replaceChildren(...[...groups].sort((a, b) => a[0].localeCompare(b[0], 'he')).map(([p, fs]) => {
          const old = fs.filter(f => done[f.key]).length;
          return h('label', { class: 'row', style: 'gap:8px;align-items:center' },
            h('input', { type: 'checkbox', checked: sel.has(p), onchange: e => { e.target.checked ? sel.add(p) : sel.delete(p); draw(); } }),
            h('span', {}, h('b', {}, p), ` · ${fs.length} קבצים` + (old ? ` (${old} יובאו כבר)` : '')));
        }));
      };
      box.replaceChildren(h('div', { class: 'card stack' },
        h('div', {}, `נמצאו ${files.length} קובצי אקסל ב"${rootName}"` + (skipped ? ` (${skipped} קבצים אחרים, כמו PDF, לא ייקראו)` : '') + '.'),
        files.length ? h('div', { class: 'muted small' }, 'הפרויקט של כל סקר נקבע לפי התיקייה שלו (תיקיות של שנה מדולגות, למשל 2023/ירושלים → ירושלים).') : null,
        files.length ? proj : null,
        files.length ? h('label', { class: 'row small', style: 'gap:8px' }, h('input', { type: 'checkbox', onchange: e => { redo = e.target.checked; draw(); } }), 'לייבא מחדש גם קבצים שכבר יובאו (מעדכן אותם, לא יוצר כפולים)') : null,
        files.length ? go1 : null, list));
      go1.onclick = () => runImport(todo(), f => proj.value.trim() || f.project);
      draw();
    };

    const runImport = async (files, projectOf) => {
      if (!navigator.onLine) { toast('אין אינטרנט'); return; }
      let stopReq = false;
      const status = h('div', { role: 'status' });
      const stopBtn = h('button', { class: 'btn', onclick: () => { stopReq = true; stopBtn.disabled = true; stopBtn.textContent = 'עוצר אחרי הקבצים שבטיפול…'; } }, '⏹ עצור');
      const lines = h('div', { class: 'stack small' });
      box.replaceChildren(h('div', { class: 'card stack' }, status, h('div', { class: 'muted small' }, 'אפשר לעצור ולהמשיך אחר כך: קבצים שיובאו לא ייובאו שוב. המסך צריך להישאר פתוח.'), stopBtn, lines));
      let lock = null;
      try { lock = await navigator.wakeLock.request('screen'); } catch (_) {}
      const done = await DB.getKV('importedSrc', {});
      const items = [];
      const seen = new Map(); // שם+תאריך שכבר יובאו בריצה הזו: אזהרה על קובץ כפול
      let pending = [], i = 0, next = 0;
      const flush = async () => {
        const batch = pending; pending = [];
        await Sync.flushImported(batch);
        await DB.setKV('importedSrc', done);
      };
      const one = async f => {
        const it = { file: f.name, path: f.path.join(' / '), project: projectOf(f), status: 'ok', msg: '', site: '', date: '', trees: 0, code: '' };
        try {
          if (/\.xls$/i.test(f.name)) throw new Error('פורמט xls ישן לא נתמך (אפשר לשמור אותו מחדש כ-xlsx)');
          let r, lastErr;
          const blob = await f.get();
          if (!blob) throw new Error('הקובץ לא נמצא');
          try { r = await Importer.parse(await blob.arrayBuffer(), f.name); }
          catch (e) { throw new Error('הקובץ לא נפתח (אולי פגום או מוגן בסיסמה)'); }
          if (!r) throw new Error('לא נראה כמו סקר בטיחות עצים');
          const s = Object.assign({ id: srcId(f.key), project: it.project, date: '' }, r.survey);
          if (!s.date) s.date = dayOf(f.when);
          s.site = composeSite(s);
          s.trees = r.trees.map((t, k) => Object.assign({ id: s.id + 't' + k, photos: [], created: f.when }, t));
          Object.assign(s, { created: f.when, odLayout: 2, finished: true, finishedAt: f.when, imported: { file: f.name, path: f.path.join('/'), at: Date.now() }, odSrcName: f.name, updated: Math.min(f.when, new Date(s.date + 'T12:00').getTime() || f.when) });
          const warn = r.warnings.slice();
          const dk = (s.siteName + '|' + s.date).trim();
          if (s.siteName && seen.has(dk)) warn.push('ייתכן שזה אותו סקר כמו ' + seen.get(dk));
          seen.set(dk, f.path.concat(f.name).join(' / '));
          // גוגל דרייב עמוס: מחכים ומנסים שוב
          for (let a = 0; ; a++) {
            try { pending.push(await Sync.importSurvey(s, f.src())); break; }
            catch (e) { lastErr = e; if (a >= 4 || !/עמוס|נסה שוב|Failed to fetch|NetworkError/i.test(e.message)) throw e; await new Promise(res => setTimeout(res, 5000 * (a + 1))); }
          }
          done[f.key] = s.id;
          Object.assign(it, { site: s.site || s.siteName, date: s.date, trees: s.trees.length, code: s.code, status: warn.length ? 'warn' : 'ok', msg: warn.join('; ') });
        } catch (e) { it.status = 'fail'; it.msg = e.message; }
        items.push(it);
        if (it.status !== 'ok') lines.prepend(reportLine(it));
      };
      const worker = async () => {
        while (!stopReq && next < files.length) {
          const f = files[next++];
          await one(f);
          i++;
          const c = count(items);
          status.textContent = `${i} מתוך ${files.length} · ✓ ${c.ok} · ⚠️ ${c.warn} · ✗ ${c.fail}`;
          if (pending.length >= 20) await flush();
        }
      };
      try { await Promise.all([worker(), worker(), worker()]); await flush(); }
      catch (e) { toast('שמירת האינדקס נכשלה: ' + e.message, 6000); }
      if (lock) lock.release().catch(() => {});
      const c = count(items);
      const log = { at: Date.now(), total: files.length, stopped: stopReq && i < files.length, items };
      await DB.setKV('importLog', log);
      Sync.log(c.fail ? 'error' : 'ok', `ייבוא סקרים ישנים: ${c.ok + c.warn} יובאו` + (c.warn ? ` (${c.warn} עם אזהרות)` : '') + (c.fail ? `, ${c.fail} נכשלו` : '') + (log.stopped ? ', נעצר באמצע' : ''));
      showReport(log);
    };
    const count = items => ({ ok: items.filter(x => x.status === 'ok').length, warn: items.filter(x => x.status === 'warn').length, fail: items.filter(x => x.status === 'fail').length });
    const ST = { ok: '✓', warn: '⚠️', fail: '✗' };
    const reportLine = it => h('div', { style: it.status === 'fail' ? 'color:var(--danger)' : '' }, `${ST[it.status]} `, h('b', {}, it.site || it.file),
      it.status !== 'fail' ? ` · ${fmtDate(it.date)} · ${it.trees} עצים` : '', ` · ${it.path || it.project}`, it.site ? h('span', { class: 'muted' }, ` · ${it.file}`) : null, it.msg ? h('div', { class: 'muted' }, it.msg) : null);

    // דוח בקרה: סיכום, רשימת הבעיות (או הכל), והורדה כאקסל
    function showReport(log) {
      const c = count(log.items);
      let filter = c.warn + c.fail ? 'bad' : 'all';
      const list = h('div', { class: 'stack small' });
      const chips = h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap' });
      const draw = () => {
        const shown = log.items.filter(x => filter === 'all' || (filter === 'bad' ? x.status !== 'ok' : x.status === filter));
        chips.replaceChildren(...[['bad', `בעיות (${c.warn + c.fail})`], ['fail', `נכשלו (${c.fail})`], ['warn', `אזהרות (${c.warn})`], ['all', `הכל (${log.items.length})`]]
          .map(([k, t]) => h('button', { class: 'chip' + (filter === k ? ' on' : ''), onclick: () => { filter = k; draw(); } }, t)));
        list.replaceChildren(...shown.slice(0, 500).map(reportLine), ...(shown.length > 500 ? [h('div', { class: 'muted' }, `ועוד ${shown.length - 500}… (כולם בקובץ האקסל)`)] : []));
      };
      const dl = async () => {
        const rows = [['מצב', 'שם המוסד', 'תאריך', 'עצים', 'סמל', 'פרויקט', 'קובץ', 'תיקייה', 'בעיה']].concat(
          log.items.slice().sort((a, b) => ({ fail: 0, warn: 1, ok: 2 })[a.status] - ({ fail: 0, warn: 1, ok: 2 })[b.status])
            .map(x => [({ ok: 'יובא', warn: 'יובא עם אזהרה', fail: 'נכשל' })[x.status], x.site, fmtDate(x.date), x.status === 'fail' ? '' : x.trees, x.code, x.project, x.file, x.path, x.msg]));
        downloadFile(await Reports.xlsx(rows, { sheet: 'בקרת ייבוא', widths: [14, 32, 11, 7, 10, 16, 36, 40, 50] }), `בקרת ייבוא ${today()}.xlsx`);
      };
      box.replaceChildren(h('div', { class: 'card stack' },
        h('b', {}, `דוח בקרה · ${new Date(log.at).toLocaleString('he-IL')}`),
        h('div', {}, `✓ ${c.ok} יובאו תקין · ⚠️ ${c.warn} יובאו עם אזהרה · ✗ ${c.fail} נכשלו` + (log.stopped ? ` · נעצר אחרי ${log.items.length} מתוך ${log.total}` : '')),
        c.ok + c.warn ? h('div', { class: 'muted small' }, 'הסקרים שיובאו נמצאים בגיבוי בגוגל דרייב ומופיעים בחיפוש בענן. כדאי לעבור על האזהרות (למשל שם או תאריך שלא נמצאו) ולבדוק את הסקר בחיפוש.') : null,
        h('button', { class: 'btn', onclick: dl }, '⬇️ הורד את הדוח כאקסל'), chips, list));
      draw();
    }
  }

  // asNew=true: סקר חדש עם אותם פרטי מוסד ואותם עצים (מספר, מין, הערות, אורנים, נ"צ), בתאריך של היום ובלי תמונות
  async function fromCloud(e, asNew, btn, apply) {
    btn.disabled = true;
    try {
      if (!e.dataId) throw new Error('לסקר הזה אין עדיין נתונים בענן');
      const blob = await OD.download(e.dataId);
      if (!blob) throw new Error('קובץ נתוני הסקר לא נמצא בגוגל דרייב');
      const old = JSON.parse(await blob.text());
      if (!asNew) {
        // פתיחת אותו סקר: הנתונים יורדים לטאבלט, והתמונות נשארות בענן ונטענות כשצריך
        for (const t of old.trees) for (const p of t.photos || []) {
          if (!(await DB.getPhoto(p.id))) await DB.putPhoto({ id: p.id, thumb: null, w: p.w, h: p.h, cloud: true });
        }
        await DB.putSurvey(old);
        go('#/s/' + old.id);
        return;
      }
      const s = await copySurvey(old, true, false);
      // סקר שיובא מאקסל ישן: התמונות נמצאות רק בתוך קובץ האקסל המקורי שבתיקיית הגיבוי
      if (old.imported && old.odFolderId && old.odSrcName && !s.trees.some(t => t.photos.length)) {
        btn.textContent = 'מוציא את התמונות מהאקסל…';
        try {
          const f = await OD.findFile(old.odFolderId, old.odSrcName);
          const b = f && await OD.download(f.id);
          if (b) await addOldPhotos(s, (await Importer.parse(await b.arrayBuffer(), old.odSrcName, { photos: true })).trees, old.date);
        } catch (err) { toast('התמונות מהאקסל הישן לא נקראו: ' + err.message, 5000); }
      }
      if (apply) apply(s);
      await DB.putSurvey(s);
      toast(`נפתח סקר חדש על בסיס הסקר מ-${fmtDate(old.date)}, עם התמונות שלו. עדכן את העצים והוסף תמונות חדשות.`, 5000);
      go('#/s/' + s.id + '/details');
    } catch (err) { toast('נכשל: ' + err.message, 5000); }
    finally { btn.disabled = false; }
  }

  // ---------- אורנים ומפות: סיכום על פני כמה סקרים ----------
  // תמונה ממוזערת לעץ במפה: מהטאבלט אם יש, אחרת מגוגל דרייב
  async function mapThumb(s, p) {
    const rec = await DB.getPhoto(p.id);
    if (rec && (rec.thumb || rec.blob)) return rec.thumb || await makeThumb(rec.blob);
    return p.odId && navigator.onLine && await OD.connected() ? OD.thumb(p.odId) : null;
  }
  // מפה כדף אינטרנט אחד: מורידים/משתפים, ונשמרת גם בתיקיית הפרויקט בגוגל דרייב. מחזיר הודעה למשתמש
  async function shareMap(surveys, title, onProgress) {
    const r = await Reports.mapHtml(surveys, title, mapThumb);
    if (!r.points) throw new Error('אין עצים עם נ"צ בסקרים שנבחרו');
    const name = safeName(`מפת עצים - ${title} - ${fmtDate(today()).replace(/\//g, '.')}`) + '.html';
    await deliver(r.blob, name);
    let msg = `✓ המפה הורדה: ${r.points} עצים` + (r.noGps ? ` (${r.noGps} עצים בלי נ"צ לא מופיעים)` : '') + '. אפשר לשלוח את הקובץ בוואטסאפ או במייל, והוא נפתח בכל דפדפן.';
    const saved = await saveSummaryToCloud(surveys, name, r.blob);
    if (saved) msg += ` נשמרה גם בגוגל דרייב: ${saved}.`;
    return msg;
  }
  // (1.191, ori) תיקיות פרויקט ישנות שעוד ישר ב"סקרי עצים": כפתור שמעביר אותן לתיקייה הראשית של הסוג שלהן (רק בלחיצה)
  function splitLine() {
    const box = h('div', { class: 'stack', style: 'gap:6px' });
    Sync.legacyProjects().then(m => {
      if (!m.size) return;
      const msg = h('div', { class: 'small' });
      const btn = h('button', { class: 'btn', onclick: async () => {
        if (!confirm(`להעביר ${m.size} תיקיות פרויקט (${[...m.keys()].join(', ')}) מ"סקרי עצים" לתוך "${Sync.TYPE_DIRS.safety}" או "${Sync.TYPE_DIRS.build}" לפי סוג הסקר?\nהקבצים לא משתנים, רק המקום שלהם בדרייב.`)) return;
        btn.disabled = true; msg.textContent = 'מעביר…';
        try {
          const r = await Sync.splitRoot();
          msg.textContent = `✓ הועברו: ${r.safety} ל"${Sync.TYPE_DIRS.safety}", ${r.build} ל"${Sync.TYPE_DIRS.build}"` + (r.errors ? `. ${r.errors} לא הועברו (פרטים בבקרת גיבוי)` : '');
        } catch (e) { msg.textContent = 'ההעברה נכשלה: ' + e.message; btn.disabled = false; }
      } }, '📁 סדר תיקיות קיימות לפי סוג סקר');
      box.append(h('div', { class: 'small' }, `ב"סקרי עצים" יש עוד ${m.size} תיקיות פרויקט מלפני החלוקה (${[...m.keys()].join(', ')}). עד שמסדרים, סקרים בפרויקטים האלה ממשיכים לשמור בהן.`), h('div', { class: 'row' }, btn), msg);
    }).catch(() => {});
    return box;
  }
  // קובץ סיכום לתיקיית הדוחות בגוגל דרייב (תיקיית הפרויקט אם כולם מאותו פרויקט)
  async function saveSummaryToCloud(surveys, name, blob) {
    try {
      if (!navigator.onLine || !(await OD.connected())) return '';
      // (1.191) בתוך התיקייה הראשית של סוג הסקר (סקר בטיחות עצים / סקר עצים להיתר בנייה)
      const projects = [...new Set(surveys.map(s => s.project || 'ללא פרויקט'))];
      const s0 = surveys[0] || {};
      const dir = projects.length === 1 ? await Sync.projDir(s0, projects[0]) : await OD.folder(await OD.folder(null, (await DB.getKV('odRoot', 'סקרי עצים')) || 'סקרי עצים'), Construction.isConstruction(s0) ? Sync.TYPE_DIRS.build : Sync.TYPE_DIRS.safety);
      await OD.upload(dir, name, blob, true);
      const names = await Sync.projNames(s0, projects[0]);
      const path = (projects.length === 1 ? names : [names[0], Construction.isConstruction(s0) ? Sync.TYPE_DIRS.build : Sync.TYPE_DIRS.safety]).join('/');
      Sync.log('ok', 'קובץ סיכום נשמר בגוגל דרייב: ' + name);
      return path;
    } catch (e) { Sync.log('error', 'שמירת קובץ סיכום בגוגל דרייב נכשלה: ' + e.message); return ''; }
  }

  // אורנים ומפות (מתוך "עבודה לפי רשימה", רלוונטי לירושלים): listId = הרשימה שממנה נכנסו, הסקרים שלה מסומנים מראש
  async function renderSummary(listId) {
    const wl = listId ? ((await DB.getKV('workLists', [])) || []).find(x => x.id === listId) : null;
    const back = wl ? '#/lists/' + encodeURIComponent(wl.id) : '#/lists';
    // רק מתוך רשימת עבודה: בלי רשימה אין מסך כללי של כל הסקרים
    if (!wl) { go('#/lists'); return; }
    const app = $('#app');
    const msg = h('div', { class: 'muted small', role: 'status' });
    const status = h('div', { class: 'small', role: 'status' });
    const q = h('input', { class: 'in', type: 'search', placeholder: 'סינון: פרויקט, סמל, שם, רחוב, עיר' });
    const latest = h('input', { type: 'checkbox', checked: true });
    const list = h('div', { class: 'stack' });
    const sel = new Set();
    let entries = [];
    const btnP = h('button', { class: 'btn primary big', disabled: true }, '🌲 ריכוז אורנים (אקסל)');
    const btnM = h('button', { class: 'btn primary big', disabled: true }, '🗺 מפה לשיתוף');
    app.replaceChildren(bar(wl ? { title: 'אורנים ומפות', sub: wl.name } : 'אורנים ומפות', back), h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('div', { class: 'small' }, 'כאן מופיעים רק סקרי האורנים שנפתחו מהרשימה הזו. ריכוז האורנים יוצא כאקסל עם שני גיליונות: "מוסדות" (שורה לכל מוסד עם הסמלים, הכתובת ומספר האורנים) ו"כל האורנים" (כל אורן עם המיקום, הגובה, הגזעים, נ"צ וקישור לגוגל מפות). המפה היא דף אינטרנט: נקודה ירוקה לעץ תקין, אדומה לעץ שדורש טיפול, ולחיצה על נקודה מציגה את פרטי העץ.'),
        h('label', { class: 'row small', style: 'gap:8px' }, latest, 'רק הסקר האחרון בכל מוסד (כדי לא לספור פעמיים)'),
        h('div', { class: 'row' }, btnP, btnM), status),
      q, msg, list));
    const key = e => e.id;
    const hay = e => [e.code, e.siteName, e.street, e.city, e.project, e.site].join(' ').toLowerCase();
    const upd = () => {
      btnP.disabled = btnM.disabled = !sel.size;
      msg.textContent = entries.length ? `נבחרו ${sel.size} סקרים מתוך ${entries.length}` : msg.textContent;
    };
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = entries.filter(e => words.every(w => hay(e).includes(w)));
      const groups = new Map();
      for (const e of shown) { const pr = e.project || 'ללא פרויקט'; if (!groups.has(pr)) groups.set(pr, []); groups.get(pr).push(e); }
      const names = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'he'));
      list.replaceChildren(...names.map(pr => {
        const es = groups.get(pr).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const all = h('input', { type: 'checkbox', checked: es.every(e => sel.has(key(e))), onchange: ev => {
          for (const e of es) ev.target.checked ? sel.add(key(e)) : sel.delete(key(e));
          draw();
        } });
        return h('div', { class: 'card stack' },
          h('label', { class: 'row', style: 'gap:10px;font-weight:600;font-size:18px' }, all, `${pr} (${es.length})`),
          ...es.map(e => h('label', { class: 'row small', style: 'gap:10px;align-items:flex-start' },
            h('input', { type: 'checkbox', checked: sel.has(key(e)), onchange: ev => { ev.target.checked ? sel.add(key(e)) : sel.delete(key(e)); draw(); } }),
            h('span', {}, h('b', {}, e.siteName || e.site || 'סקר ללא שם'), ' · ',
              [e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), fmtDate(e.date), `${e.trees || 0} עצים`].filter(Boolean).join(' · ')))));
      }));
      upd();
    };
    q.addEventListener('input', draw);
    // רשימת הסקרים: מהאינדקס בענן, ובנוסף סקרים שבטאבלט ועוד לא עלו
    msg.textContent = 'טוען…';
    const local = await DB.allSurveys();
    const fromLocal = s => ({ id: s.id, project: s.project, code: s.code, siteName: s.siteName || s.site, street: s.street, city: s.city, site: s.site, date: s.date, trees: s.trees.filter(Core.hasContent).length, updated: s.updated });
    let cloud = [];
    if (await OD.connected() && navigator.onLine) {
      try { cloud = await Sync.cloudIndex(); } catch (e) { msg.textContent = 'הטעינה מהענן נכשלה (' + e.message + '). מוצגים רק הסקרים שבטאבלט.'; }
    }
    const byId = new Map(cloud.filter(e => !e.deleted).map(e => [e.id, e]));
    for (const s of local) byId.set(s.id, Object.assign({}, byId.get(s.id) || {}, fromLocal(s)));
    // רק הסקרים שנפתחו מהרשימה הזו, ורק סקרי אורנים ("ריכוז אורנים" דולק). סקרים אחרים לא מוצגים בכלל
    const sids = new Set(wl.rows.filter(r => !r.deleted && r.sid).map(r => r.sid));
    const mine = new Map(local.map(s => [s.id, s]));
    entries = [...byId.values()].filter(e => {
      const s = mine.get(e.id);
      if (!(sids.has(e.id) || (e.listRef && e.listRef.list === wl.id) || (s && s.listRef && s.listRef.list === wl.id))) return false;
      // (1.199) סקר מרשימה אחרת שהאורנים בו עוד לא הופקו מהסקר עצמו: לא נכנס לריכוז
      return s ? Core.pinesOn(s) && !s.pinesHold : true;
    });
    for (const e of entries) sel.add(key(e));
    if (!entries.length) msg.textContent = 'עוד אין ברשימה הזו סקרי אורנים. סקר נכנס לכאן כשהוא נפתח משורה ברשימה ו"ריכוז אורנים" דולק בו.';
    draw();

    async function chosen() {
      const out = [];
      let i = 0;
      for (const e of entries.filter(e => sel.has(key(e)))) {
        status.textContent = `טוען סקרים… ${++i} מתוך ${sel.size}`;
        const s = await Sync.loadSurvey(e);
        if (s && !s.pinesHold) out.push(s);
      }
      return latest.checked ? Reports.latestPerPlace(out) : out;
    }
    const titleOf = list => {
      const pr = [...new Set(list.map(s => s.project || ''))].filter(Boolean);
      return list.length === 1 ? (list[0].site || 'סקר עצים') : pr.length === 1 ? pr[0] : `${list.length} סקרים`;
    };
    const run = (btn, fn) => async () => {
      btnP.disabled = btnM.disabled = true;
      try { status.textContent = await fn(); } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; }
      finally { upd(); }
    };
    btnP.onclick = run(btnP, async () => {
      const list = await chosen();
      const rows = Reports.pineRows(list);
      const name = safeName(`ריכוז אורנים - ${titleOf(list)} - ${fmtDate(today()).replace(/\//g, '.')}`) + '.xlsx';
      const blob = await Reports.pinesXlsx(list);
      await deliver(blob, name);
      const tot = rows[rows.length - 1];
      let m = `✓ האקסל הורד: ${list.length} מוסדות, ${tot[tot.length - 3]} אורנים.`;
      const saved = await saveSummaryToCloud(list, name, blob);
      if (saved) m += ` נשמר גם בגוגל דרייב: ${saved}.`;
      return m;
    });
    btnM.onclick = run(btnM, async () => {
      const list = await chosen();
      status.textContent = 'מכין מפה (טוען תמונות קטנות)…';
      return shareMap(list, titleOf(list));
    });
  }

  // סקר חדש: קודם בוחרים סוג (יציבות / לבנייה)
  function chooseType() {
    return new Promise(resolve => {
      const close = v => { ov.remove(); resolve(v); };
      const opt = (type, title, sub) => h('button', { class: 'btn big type-opt', onclick: () => close(type) },
        h('div', { style: 'font-size:20px;font-weight:700' }, title), h('div', { class: 'muted small' }, sub));
      const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(null); } },
        h('div', { class: 'card stack', style: 'max-width:440px;width:92%' },
          h('h2', { style: 'margin:0;font-size:22px' }, 'איזה סקר?'),
          opt('safety', '🌳 ' + Construction.TYPES.safety, 'דחיפות טיפול, אורנים, דוח בטיחות ומכתב אישור'),
          opt('construction', '🏗 ' + Construction.TYPES.construction, 'לפי התבנית "סקר עצים להיתר בניה": גובה, גזעים, ניקוד, סך ערך, אזור שורשים ושווי'),
          opt('taba', '📐 סקר עצים לתב"ע', 'אותו סקר כמו לבנייה, ובכותרת מספר תכנית במקום גוש וחלקה'),
          h('button', { class: 'btn', onclick: () => close(null) }, 'ביטול')));
      document.body.append(ov);
    });
  }

  async function newSurvey(preset) {
    preset = preset && preset.siteName != null ? preset : null; // לחיצה רגילה מעבירה אירוע, לא סקר מתוכנן
    let type = await chooseType();
    if (!type) return;
    const taba = type === 'taba'; if (taba) type = 'construction';
    // ori (1.98.0): פרויקט לא מתמלא לבד מהסקר האחרון. בוחרים מהרשימה (חץ בשדה), אלא אם המסך הראשי מסונן לפרויקט
    const project = preset && preset.project ? preset.project : (projectFilter != null ? projectFilter : '');
    const s = { id: uid(), type, project, site: '', siteName: '', street: '', city: '', code: '', manager: '', date: today(), trees: [], created: Date.now() };
    if (preset) {
      for (const k of ['siteName', 'street', 'city', 'manager']) if (preset[k]) s[k] = preset[k];
      if (preset.date) s.date = preset.date;
      s.plannedId = preset.id;
      if (preset.jobId) s.jobId = preset.jobId; // העבודה שכבר פתוחה בתוכנת מעקב ביקורות
      const used = await DB.getKV('plannedUsed', []);
      if (!used.includes(preset.id)) await DB.setKV('plannedUsed', [...used, preset.id].slice(-200));
    }
    if (taba) s.purpose = 'taba';
    s.site = composeSite(s);
    await DB.putSurvey(s);
    go('#/s/' + s.id + '/details');
  }

  // ---------- סקרים מתוכננים (מהמזכירה) ----------
  // המזכירה כותבת ל-OneDrive קובץ "סקרים מתוכננים.json" בתיקיית הגיבוי. כאן מציגים את מה שעוד לא נפתח,
  // ולחיצה פותחת סקר חדש עם הפרטים. בלי קליטה מוצגת הרשימה האחרונה שנטענה.
  const PLANNED_FILE = 'סקרים מתוכננים.json';
  async function plannedList(odOn) {
    let list = await DB.getKV('plannedCache', []);
    if (odOn && navigator.onLine !== false) {
      try {
        const root = await OD.folder(null, (await DB.getKV('odBackupRoot', 'גיבוי אפליקציית סקרי עצים')) || 'גיבוי אפליקציית סקרי עצים');
        const j = await OD.readJson(root, PLANNED_FILE);
        if (j && Array.isArray(j.planned)) { list = j.planned; await DB.setKV('plannedCache', list); }
      } catch (_) {}
    }
    const used = await DB.getKV('plannedUsed', []);
    return (list || []).filter(p => p && p.id && !used.includes(p.id) && !p.done);
  }

  // ---------- מסך הסקר ----------
  function renderSurvey() {
    const app = $('#app');
    const tabs = [['trees', 'עצים', 'tree'], ['details', 'פרטי הסקר', 'info'], ['export', 'הפקת דוח', 'file']];
    const body = h('main', {});
    const n = cur.trees.filter(Core.hasContent).length;
    app.replaceChildren(
      bar({ title: cur.site || 'סקר חדש', sub: [cur.project, fmtDate(cur.date), n ? `${n} עצים` : null, Construction.isConstruction(cur) ? 'סקר לבנייה' : null].filter(Boolean).join(' · ') }, surveyBack(cur.id)),
      h('nav', { class: 'tabs', 'aria-label': 'חלקי הסקר' }, tabs.map(([k, label, ic]) =>
        h('button', { class: 'tab' + (tab === k ? ' on' : ''), 'aria-current': tab === k ? 'page' : null, onclick: () => go(`#/s/${cur.id}/${k}`) }, icon(ic), label))),
      body);
    if (tab === 'details') renderDetails(body);
    else if (tab === 'export') renderExport(body);
    else renderTrees(body);
  }

  // שם המוסד, רחוב ועיר נשמרים בנפרד, ובכותרת הדוח (F9) מופיעים יחד: "שם, רחוב, עיר"
  const composeSite = s => [Construction.isConstruction(s) ? '' : s.siteName, s.street, s.city].map(x => (x || '').trim()).filter(Boolean).join(', ');
  function migrateSite(s) {
    if (s.siteName == null && s.street == null && s.city == null) { s.siteName = s.site || ''; s.street = ''; s.city = ''; }
  }

  function field(label, input) { return h('div', {}, h('label', { class: 'f' }, label), input); }

  function renderDetails(body) {
    const build = Construction.isConstruction(cur);
    if (build) cur.site = composeSite(cur);
    // ori: "הר/מק/1400/2א" התהפך בזמן ההקלדה (1400/2 מתחבר למספר אחד). בכתובת ובמספר תכנית השדה מציג סימן כיוון (RLM)
    // סביב כל "/", והסמן נשאר במקומו. בסקר נשמר הטקסט בלי הסימנים (שמות קבצים, חיפוש); באקסל ובדוח הם נוספים שוב
    const RTL_SLASH = new Set(['street', 'planNo']);
    const slashView = el => {
      const v = el.value, pos = el.selectionStart == null ? v.length : el.selectionStart;
      const before = Construction.plainSlash(v.slice(0, pos)).length, nv = Construction.rtlSlash(v);
      if (nv === v) return;
      let np = 0, cnt = 0; while (np < nv.length && cnt < before) { if (nv[np] !== '\u200f') cnt++; np++; }
      if (nv[np] === '\u200f' && nv[np - 1] === '/') np++;
      el.value = nv;
      try { if (document.activeElement === el) el.setSelectionRange(np, np); } catch (_) {}
    };
    const inp = (key, attrs) => h('input', Object.assign({
      class: 'in', value: RTL_SLASH.has(key) ? Construction.rtlSlash(cur[key] || '') : cur[key] || '',
      oninput: e => {
        if (RTL_SLASH.has(key)) { slashView(e.target); cur[key] = Construction.plainSlash(e.target.value); } else
        cur[key] = e.target.value; saveSoon();
        if (key === 'siteName' || key === 'street' || key === 'city') {
          cur.site = composeSite(cur);
          $('.bar h1').textContent = cur.site || 'סקר חדש';
        }
        if (key === 'project') DB.setKV('lastProject', cur.project.trim());
      },
    }, attrs));
    // הצעות מסקרים קודמים (בלי הסקר הנוכחי, כדי שמה שמקלידים עכשיו לא יופיע כהצעה)
    // (1.155.1, ori) הצעת שכונה לפי עמודת השכונות ברשימה. סקר מרשימה שהשכונה דולקת בה ובלי שכונה: נכנסת לבד
    const hoodHint = async () => {
      const box = document.getElementById('hoodSug');
      if (!box || !window.WorkLists || Construction.isConstruction(cur)) return;
      const sg = await WorkLists.suggestHood(cur).catch(() => null);
      if (sg && sg.auto && !String(cur.hood || '').trim() && !cur.hoodManual) {
        cur.hood = sg.hood; saveSoon(); const el = document.getElementById('hoodIn'); if (el) el.value = sg.hood;
      }
      const now = String(cur.hood || '').trim();
      box.replaceChildren(...(sg && sg.hood !== now ? ['💡 לפי ' + sg.src + ': ', h('b', {}, sg.hood), ' ',
        h('button', { class: 'btn', onclick: () => { cur.hood = sg.hood; delete cur.hoodManual; saveSoon(); const el = document.getElementById('hoodIn'); if (el) el.value = sg.hood; hoodHint(); toast('השכונה עודכנה. הקבצים יעברו לתיקייה ' + sg.hood + ' בהעלאה הבאה', 3000); if (window.Sync) DB.putSurvey(cur).then(() => Sync.relocate(cur)).catch(() => {}); } }, 'שייך לשכונה הזו')]
        : sg && now ? [h('span', { class: 'muted' }, '✓ לפי ' + sg.src)]
        : !now ? [h('span', { class: 'muted' }, 'ללא שיוך: לא נמצאה שכונה ודאית לפי הסמל או הכתובת. הקבצים נשמרים בתיקיית הפרויקט')] : []));
    };
    setTimeout(hoodHint, 0);
    const used = { project: [], city: [], street: [] };
    DB.allSurveys().then(all => { all = all.filter(x => x.id !== cur.id); for (const k in used) used[k] = usedValues(all, k); });
    projectsRecent(cur.id).then(v => { used.projectRecent = v; });
    const sugg = (key, attrs) => key === 'project' ? suggestCombo(inp(key, attrs), () => used.projectRecent || used.project, { arrow: true }) : suggestCombo(inp(key, attrs), () => used[key]);
    // (1.196.0, ori) מסמכי הרשימות שהסקר שייך אליהן (אישורי כניסה וכו'): נפתחים כאן, וסגירה חוזרת לפרטי הסקר
    const docsBtn = h('span', { class: 'survey-docs', style: 'display:contents' });
    if (window.WorkLists && WorkLists.docLists) WorkLists.docLists(cur).then(ls => {
      if (!ls.length) return;
      const n = ls.reduce((a, L) => a + ListDocs.count(L), 0);
      docsBtn.append(h('button', { class: 'btn', title: 'המסמכים של ' + (ls.length > 1 ? 'הרשימות' : 'הרשימה') + ': ' + ls.map(L => L.name || 'רשימה').join(', '),
        onclick: () => ListDocs.popup(ls, ls.length === 1 ? '#/lists/' + encodeURIComponent(ls[0].id) : null) }, `📁 מסמכים (${n})`));
    }).catch(() => {});
    body.append(h('div', { class: 'card stack', style: 'max-width:720px;margin:0 auto' },
      field('סוג הסקר', h('select', { class: 'in', onchange: e => { cur.type = e.target.value; cur.site = composeSite(cur); saveSoon(); renderSurvey(); } },
        Object.entries(Construction.TYPES).map(([k, v]) => h('option', { value: k, selected: Construction.typeOf(cur) === k ? '' : null }, v)))),
      cur.listRef ? h('div', { class: 'small' }, '📋 נפתח מהרשימה ', h('a', { href: '#/lists/' + encodeURIComponent(cur.listRef.list) }, cur.listRef.name || 'רשימה'),
        (cur.extraProjects || []).length ? ' · עותק גם בתיקייה ' + cur.extraProjects.join(', ') : '') : null,
      field('פרויקט (למשל: ירושלים)', sugg('project', { placeholder: 'לניהול וסינון הסקרים, לא מופיע בדוח' })),
      // (1.155, ori) שכונה = תיקייה בתוך תיקיית הפרויקט בדרייב. שיוך לרשימות וסטטוס המוסד (לא קיים / לבדיקה)
      build ? null : field('שכונה (תיקייה בדרייב בתוך הפרויקט, לא מופיע בדוח)', inp('hood', { id: 'hoodIn', placeholder: 'ללא שיוך (אפשר לכתוב, למשל: גונן)', oninput: e => { cur.hood = e.target.value; cur.hoodManual = true; saveSoon(); hoodHint(); } })),
      build ? null : h('div', { id: 'hoodSug', class: 'small' }),
      !window.WorkLists ? null : build ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, docsBtn) : h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn', title: 'לאיזו רשימה הסקר שייך (אפשר כמה), שכונה ותיקייה בדרייב. קבצים שכבר עלו עוברים לתיקייה החדשה', onclick: async () => { await DB.putSurvey(cur); WorkLists.assign(cur, () => renderSurvey()); } }, '📁 שיוך לרשימות ותיקייה'),
        cur.listRef ? h('button', { class: 'btn', title: 'סימון המוסד ברשימה: לא קיים / לבדיקה', onclick: () => WorkLists.flagRow(cur.listRef.list, cur.listRef.row, () => renderSurvey()) }, '⚑ לא קיים / לבדיקה') : null,
        docsBtn),
      build ? null : field('שם המוסד / האתר', inp('siteName', { placeholder: 'למשל: גן חצב' })),
      h('div', { class: 'row', style: 'align-items:stretch' },
        h('div', { style: 'flex:2;min-width:200px' }, field('רחוב ומספר', sugg('street', { placeholder: 'למשל: הנרקיס 5' }))),
        h('div', { style: 'flex:1;min-width:160px' }, field('עיר', sugg('city', { placeholder: 'למשל: ירושלים' })))),
      h('div', { class: 'muted small' }, build ? 'בכותרת האקסל (B7): רחוב ועיר.' : 'בכותרת הדוח: שם המוסד בשורה הראשונה, ומתחתיו רחוב ועיר.'),
      h('div', { class: 'row', style: 'align-items:stretch' },
        build ? null : h('div', { style: 'flex:1;min-width:200px' }, field('סמל מוסד (אם יש)', inp('code', { inputmode: 'numeric' }))),
        h('div', { style: 'flex:1;min-width:200px' }, field('תאריך הסקר', inp('date', { type: 'date' })))),
      build ? constructionDetails(inp) : field('מנהל/ת', inp('manager')),
      build ? null : h('label', { class: 'set-row' },
        h('input', { type: 'checkbox', checked: !!cur.pinesMode, onchange: async e => {
          const s = cur, on = e.target.checked;
          s.pinesMode = on || undefined;
          // (1.199.0, ori) סקר מרשימה אחרת (לא רשימת האורנים): האורנים נשמרים, אבל לא נכנסים לריכוז האורנים של רשימה
          // ולא עולים ב"סיום סקר", עד שמפיקים ריכוז אורנים מהסקר הזה (בלשונית ההפקה)
          if (on && window.WorkLists) { const k = await WorkLists.pinesListKind(s).catch(() => 'none'); if (k === 'other') s.pinesHold = true; else delete s.pinesHold; }
          saveSoon(); if (s === cur) renderSurvey();
        } }),
        h('span', {}, h('b', {}, '🌲 ריכוז אורנים'), h('div', { class: 'muted small' }, 'רק לסקר הזה: כשבוחרים אורן נפתח חלון לפרטי כל אורן (מיקום, גובה, גזעים, נ"צ), יש תזכורות למה שחסר, ובסוף יוצא גם אקסל ריכוז אורנים. נדלק לבד בסקר שנפתח משורה ברשימה שכתוב בה "אורנים".'),
          cur.pinesMode && cur.pinesHold ? h('div', { class: 'small', style: 'color:var(--danger)' }, '🔒 הסקר מרשימה שאינה רשימת האורנים: פרטי האורנים נשמרים, אבל לא ייכנסו לריכוז האורנים הכללי ולא יעלו ב"סיום סקר", עד שתפיק ריכוז אורנים מהסקר הזה (בלשונית "הפקה").') : null)),
      // התראה על עצים בלי נ"צ בבדיקה לפני הפקה: לפי סקר, כבויה כברירת מחדל
      h('label', { class: 'set-row' },
        h('input', { type: 'checkbox', checked: !!cur.warnGps, onchange: e => { cur.warnGps = e.target.checked; saveSoon(); } }),
        h('span', {}, h('b', {}, 'להתריע על עצים בלי נ"צ'), h('div', { class: 'muted small' }, 'בבדיקה לפני הפקה תופיע הערה לכל עץ שאין לו נ"צ.'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', onclick: () => go(`#/s/${cur.id}/trees`) }, 'המשך לעצים'),
        h('span', { style: 'flex:1' }),
        h('button', { class: 'btn', onclick: async () => { const s = cur; await saveNow(); cur = null; go('#/'); await setOffHome(s, true); } }, icon('hide'), 'הסר מהדף הראשי'),
        h('button', { class: 'btn danger', onclick: deleteSurvey }, 'מחק סקר'))));
  }

  // פרטי סקר לבנייה: גוש וחלקה (B3), והגדרות הסקר מגיליון "חד גזעי"
  function constructionDetails(inp) {
    cur.cset = Construction.settingsOf(cur);
    const toggle = x => h('label', { class: 'set-row' },
      h('input', { type: 'checkbox', checked: !!cur.cset[x.key], onchange: e => { cur.cset[x.key] = e.target.checked; saveSoon(); if (x.key === 'oliveCarob') diam.classList.toggle('hidden', !e.target.checked); } }),
      h('span', {}, h('b', {}, x.label), h('div', { class: 'muted small' }, x.help)));
    const diam = h('div', { class: cur.cset.oliveCarob ? '' : 'hidden', style: 'margin-inline-start:36px' },
      field('קוטר נדרש לזית וחרוב (ס"מ)', h('input', { class: 'in', inputmode: 'decimal', value: cur.cset.oliveDiam || '', style: 'max-width:160px',
        oninput: e => { cur.cset.oliveDiam = e.target.value.trim(); saveSoon(); } })));
    return h('div', { class: 'stack' },
      // להיתר בניה (גוש וחלקה) או לתב"ע (מספר תכנית): משנה את הכותרת באקסל ובדוח
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
        h('span', { class: 'muted' }, 'הסקר:'),
        ...[['', 'להיתר בניה'], ['taba', 'לתב"ע']].map(([v, label]) => h('button', { class: 'btn' + ((cur.purpose || '') === v ? ' primary' : ''),
          onclick: () => { if (v) cur.purpose = v; else delete cur.purpose; saveSoon(); renderSurvey(); } }, label))),
      Construction.isTaba(cur)
        ? (() => {
          // תצוגה כמו בכותרת באקסל (החלקים מימין לשמאל)
          const pv = h('div', { class: 'muted small', dir: 'rtl' });
          const upd = () => { const l = Construction.idLine(cur); pv.textContent = l ? 'בכותרת: ' + l : ''; };
          const el = inp('planNo', { placeholder: 'למשל הר/מק/1400/2א', dir: 'rtl' });
          el.addEventListener('input', upd); upd();
          return h('div', {}, field('מספר תכנית', el), pv);
        })()
        : h('div', { class: 'row', style: 'align-items:stretch' },
          h('div', { style: 'flex:1;min-width:160px' }, field('גוש', inp('gush', { inputmode: 'numeric' }))),
          h('div', { style: 'flex:1;min-width:160px' }, field('חלקה', inp('helka', { inputmode: 'numeric' })))),
      planCard(),
      h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
        h('label', { class: 'set-row' },
          h('input', { type: 'checkbox', checked: !!cur.cset.embedPhotos, onchange: e => { cur.cset.embedPhotos = e.target.checked; saveSoon(); } }),
          h('span', {}, h('b', {}, 'לצרף את התמונות לאקסל'), h('div', { class: 'muted small' }, 'התמונות שסומנו לדוח נכנסות לנספח (עמודות BF:BK, ומעבר ל-12 תמונות ממשיכות ימינה ב-BL:BQ וכן הלאה) ליד מספר העץ. בלי סימון: רק מספרי העצים, והתמונות מתיקיית Pictures במחשב.'))),
        h('h3', { style: 'margin:8px 0 0;font-size:18px' }, 'הגדרות הסקר'),
        h('div', { class: 'muted small' }, 'כמו בלשונית "חד גזעי" באקסל. חלות על כל העצים בסקר.'),
        Construction.SETTINGS.map(toggle), diam));
  }

  // מדידה של המודד (DWG): טעינה, החלפה והסרה
  function planCard() {
    const p = cur.plan, all = planList(cur);
    const marked = cur.trees.filter(t => t.px != null).length;
    const sub = q => q.crs === 'itm' ? '' : q.crs === 'paper' ? `שרטוט על דף, ${q.cal ? 'מכויל' : '1:' + (q.scale || 250)}` : 'לא ברשת ישראל';
    const del = q => h('button', { class: 'btn danger', onclick: async () => {
      if (!confirm(all.length > 1 ? `להסיר את ${planLabel(q)} מהסקר? העצים והמיקומים שלהם נשארים.` : 'להסיר את המדידה מהסקר? העצים והמיקומים שלהם נשארים.')) return;
      await removePlan(q); renderSurvey();
    } }, 'הסר');
    return h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
      h('h3', { style: 'margin:0;font-size:18px' }, all.length > 1 ? `מדידה (${all.length} קבצים)` : 'מדידה (DWG)'),
      p ? h('div', {}, h('b', {}, planLabel(p)), all.length > 1 ? h('span', { style: 'margin-inline-start:8px;padding:1px 8px;border-radius:999px;background:var(--accent-soft);color:var(--chip-ink);font-size:13px;font-weight:700' }, 'ראשי') : null,
        h('div', { class: 'muted small' }, [`${marked} עצים מסומנים במדידה`, sub(p)].filter(Boolean).join(' · ')))
        : h('div', { class: 'muted small' }, 'קובץ המדידה של המודד: DWG או DXF (עם קואורדינטות), או PDF, DWFx ותמונה (שרטוט על דף). בטאבלט מסמנים עליו את העצים, והמיקומים יוצאים באקסל לגיליון "מדידה". אפשר לטעון כמה קבצים ולבחור את הראשי. במחשב אפשר גם לגרור את הקבצים לכאן.'),
      h('div', { class: 'row' },
        p ? h('button', { class: 'btn primary', onclick: () => openPlan() }, 'פתח מדידה') : null,
        h('button', { class: 'btn', onclick: async () => { if (await loadPlanFile()) renderSurvey(); } }, p ? 'הוסף קובץ' : 'טען מדידה (DWG / PDF)'),
        p ? del(p) : null),
      all.length > 1 ? h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'muted small' }, 'קבצים נוספים. "קבע כראשי" פותח אותו במסך המדידה, והעצים שסימנת נשארים באותן קואורדינטות.'),
        (cur.planAlt || []).map(q => h('div', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
          h('div', { class: 'sp', style: 'min-width:0;overflow-wrap:anywhere' }, planLabel(q), sub(q) ? h('div', { class: 'muted small' }, sub(q)) : null),
          h('button', { class: 'btn', onclick: async () => { await setMainPlan(q.id); renderSurvey(); } }, 'קבע כראשי'),
          del(q)))) : null);
  }

  async function deleteSurvey() {
    if (!confirm('למחוק את כל הסקר, כולל התמונות? אי אפשר לבטל.')) return;
    if (cur.odDataId) {
      // הסקר כבר בענן: המחיקה עוברת לכל המכשירים בגיבוי הבא (הגיבוי עצמו נשאר בגוגל דרייב)
      cur.deleted = Date.now();
      await DB.putSurvey(cur);
      Sync.now();
    } else {
      for (const t of cur.trees) for (const p of t.photos || []) await DB.deletePhoto(p.id);
      for (const r of cur.recordings || []) await DB.deletePhoto(r.id);
      await DB.deleteSurvey(cur.id);
    }
    cur = null;
    go('#/');
  }

  // ---------- עצים ----------
  function treeById(id) { return cur.trees.find(t => t.id === id); }

  function renderTrees(body) {
    const listPane = h('section', { class: 'list-pane', 'aria-label': 'רשימת העצים' });
    const edPane = h('section', { class: 'editor', 'aria-label': 'עריכת עץ' });
    body.append(h('div', { class: 'split' }, listPane, edPane));
    renderTreeList(listPane);
    renderEditor(edPane);
    swipeToClose(edPane);
  }

  function constructionBadge(t) {
    const c = Construction.compute(t, Construction.settingsOf(cur));
    const st = Construction.STATUSES.find(x => x.key === c.status);   // c.status = הייעוד בפועל (ידני או אוטומטי)
    return [c.N == null ? null : h('span', { class: 'badge val-' + (c.N > 13 ? 'hi' : c.N > 6 ? 'mid' : 'lo'), title: 'סך ערך' }, c.N + '/20'),
      st ? h('span', { class: 'badge', title: 'ייעוד', style: `background:${st.color};color:${st.ink}` }, st.key) : null];
  }

  // גובה וקוטר לשורת העץ: "גובה 6 מ' · קוטר 30 ס"מ", ובכמה גזעים "גזע 1: 30 · גזע 2: 20 ס"מ"
  function treeDims(t) {
    const v = x => (x == null || String(x).trim() === '') ? null : String(x).trim();
    const parts = [];
    if (v(t.height)) parts.push(`גובה ${v(t.height)} מ'`);
    const trunks = [t.f1, t.f2, t.f3].map(v);
    const many = trunks.filter(Boolean).length > 1 || (!trunks[0] && trunks.some(Boolean));
    if (many) trunks.forEach((d, i) => { if (d) parts.push(`גזע ${i + 1}: ${d}`); });
    else if (trunks[0]) parts.push(`קוטר ${trunks[0]}`);
    if (trunks.some(Boolean)) parts[parts.length - 1] += ' ס"מ';
    return parts.join(' · ');
  }

  // קפיצה לעץ ב-BricsCAD (1.87.0): הקישור oritrees://go/<מספר> מפעיל במחשב את tools/bricscad/oritrees_link.pyw
  // (נרשם פעם אחת עם --install), ששולח ל-BricsCAD את (ts:xlgo "<מספר>") כמו לחיצה כפולה על מספר עץ באקסל.
  // אותו עץ שוב = העותק הבא של בלוק trees. כשנייה ללחיצה. רק במחשב (עכבר), רק בסקר לבנייה
  const cadOk = () => Construction.isConstruction(cur) && !!(window.matchMedia && matchMedia('(any-pointer: fine)').matches);
  function cadGo(t) {
    const num = String(t.num || '').trim();
    if (!num) { toast('לעץ אין מספר'); return; }
    const a = h('a', { href: 'oritrees://go/' + encodeURIComponent(num), style: 'display:none' });
    document.body.append(a); a.click(); a.remove();
    toast(`עץ ${num} נשלח ל-BricsCAD. לחיצה נוספת = העותק הבא בשרטוט`, 2500);
  }
  // הגדרות: התיקייה במחשב שדרכה האפליקציה ו-BricsCAD מסתנכרנים (רק במחשב עם דפדפן שתומך בזה)
  function cadCard() {
    if (!window.CadLink || !CadLink.supported || !(window.matchMedia && matchMedia('(any-pointer: fine)').matches)) return null;
    const st = CadLink.state();
    const status = h('div', { class: 'small' }, st.connected ? `✓ מחובר: ${st.folder}` : st.needsClick ? `צריך אישור מחדש לתיקייה ${st.folder} (לחיצה אחת)` : 'לא מחובר');
    const pick = async () => {
      try {
        const name = await CadLink.connect();
        toast(name === 'סקרי עצים' ? '✓ BricsCAD מחובר' : `✓ מחובר לתיקייה "${name}". מומלץ: G:\\האחסון שלי\\סקרי עצים`, 4000);
        renderSettings();
      } catch (e) { if (e.name !== 'AbortError') toast(e.message, 4000); }
    };
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'BricsCAD במחשב'),
      h('div', { class: 'muted small' }, 'סקר לבנייה מסתנכרן מיד עם השרטוט ועם טבלת העצים ב-BricsCAD, בלי אקסל. בוחרים פעם אחת את התיקייה G:\\האחסון שלי\\סקרי עצים, והאפליקציה שומרת בתיקייה bricscad_data שבתוכה קובץ לכל סקר. ב-BricsCAD: "בחר קובץ" (TREESFILE) ובוחרים את הסקר. גם בלי החיבור כאן, האפליקציה מעלה את הקובץ של כל סקר עם סימונים לגוגל דרייב (סקרי עצים/bricscad_data): מעתיקים לשרטוט את הסימונים מ"סימונים במדידה.dxf" ו-TREES מתעדכן לפי האפליקציה.'),
      status,
      h('div', { class: 'row' },
        st.needsClick ? h('button', { class: 'btn primary', onclick: async () => { try { await CadLink.reconnect(); renderSettings(); } catch (e) { toast(e.message, 4000); } } }, 'אשר את התיקייה') : null,
        h('button', { class: 'btn' + (st.connected || st.needsClick ? '' : ' primary'), onclick: pick }, st.connected || st.needsClick ? 'בחר תיקייה אחרת' : 'בחר תיקייה'),
        st.connected || st.needsClick ? h('button', { class: 'btn', onclick: async () => { await CadLink.disconnect(); renderSettings(); } }, 'נתק') : null));
  }
  // טבלת העצים ליד BricsCAD + חיבור התיקייה במחשב (1.95.0, js/cadlink.js)
  function cadBar() {
    const st = CadLink.state();
    return h('div', { class: 'row cad-bar' },
      h('button', { class: 'btn block', title: 'חלון קטן עם טבלת העצים, לצד השרטוט ב-BricsCAD. מתעדכן מיד בשני הכיוונים', onclick: () => {
        try { CadLink.openTable(); } catch (e) { toast(e.message, 4000); }
      } }, icon('list'), 'טבלה ל-BricsCAD'),
      st.needsClick ? h('button', { class: 'btn primary', title: 'הדפדפן צריך אישור לתיקייה ' + st.folder, onclick: async () => {
        try { if (await CadLink.reconnect()) { toast('✓ BricsCAD מחובר', 2000); renderTreeList(); } } catch (e) { toast(e.message, 4000); }
      } }, 'חבר את BricsCAD') : null);
  }
  function cadBtn(t) {
    return h('button', { type: 'button', class: 'btn small cad-go', title: 'הצג את העץ ב-BricsCAD (גם: לחיצה כפולה על העץ ברשימה)', onclick: () => cadGo(t) }, icon('target'), 'הצג ב-BricsCAD');
  }

  // עץ אורן בסקר בטיחות: "לא להתייחסות" יכול להיות רק בסקר, רק בפרטי האורנים, או בשניהם (v1.153.0)
  function isPineTree(t) { return !Construction.isConstruction(cur) && (Core.isPine(t.species) || (t.pineList || []).length > 0); }
  function refScope(t) { const a = !!t.ref, b = Core.pineRef(t); return a && b ? 'both' : a ? 'survey' : b ? 'pines' : ''; }
  function setRefScope(t, k) {
    t.ref = k === 'both' || k === 'survey' || undefined;
    t.refPines = k === 'survey' ? false : k === 'pines' ? true : undefined;
    if (t.refPines === undefined) delete t.refPines;
  }
  function refWhere(t, pre, post) {
    if (!isPineTree(t)) return '';
    const k = refScope(t);
    return k === 'survey' ? pre + 'לא בדוח הסקר' + post : k === 'pines' ? pre + 'לא בדוח אורנים' + post : '';
  }
  function treeRow(t) {
    const pineMissing = Core.pinesOn(cur) && Core.isPine(t.species) && !Core.pineRef(t)
      && (!(t.pineList || []).length || t.pineList.some(p => Core.pineMissing(p).length));
    const pineN = !Construction.isConstruction(cur) && (t.pineList || []).length;
    const urgCls = v => v === Core.OK ? 'ok' : v;
    const urg = !Construction.isConstruction(cur) && t.urgency ? ' u-' + urgCls(t.urgency) : '';
    const picked = selMode && selIds.has(t.id);
    const last = !selMode && !curTreeId && lastFor === cur.id && t.id === lastTreeId;
    return h('button', { class: 'tree-row' + (!selMode && t.id === curTreeId ? ' on' : '') + (last ? ' last' : '') + (selMode ? ' pick' : '') + (picked ? ' picked' : '') + urg, 'data-id': t.id, 'data-search': `${t.num || ''} ${t.species || ''} ${t.notes || ''}`.toLowerCase(), 'data-nums': ' ' + (Core.expandNum(t.num) || []).join(' ') + ' ',
      'aria-pressed': selMode ? String(picked) : null, onclick: () => selMode ? togglePick(t.id) : selectTree(t.id),
      ondblclick: () => { if (!selMode && cadOk()) cadGo(t); } },
      h('span', { class: 'n' }, selMode ? h('span', { class: 'pick-box' }, picked ? icon('check') : null) : null, t.num || '—'),
      h('span', { style: 'min-width:0' },
        h('div', { class: 'sp' }, t.species || 'ללא מין', treeDims(t) ? h('span', { class: 'dims' }, ' · ' + treeDims(t)) : null),
        h('div', { class: 'meta' }, t.notes || '')),
      h('span', { class: 'badges' },
        Construction.isConstruction(cur) ? constructionBadge(t)
          : t.urgency ? h('span', { class: 'badge u-' + urgCls(t.urgency) }, t.urgency) : null,
        t.ref || (isPineTree(t) && Core.pineRef(t)) ? h('span', { class: 'badge soft', title: 'לא להתייחסות: נשמר בסקר בלבד, לא נכנס לקבצים' + refWhere(t, ' (', ')') }, 'לא להתייחסות' + refWhere(t, ' · ', '')) : null,
        pineMissing ? h('span', { class: 'badge alert', title: 'חסרים פרטי אורנים' }, pineN ? `🌲${pineN}?` : 'אורנים?')
          : pineN ? h('span', { class: 'badge soft', title: 'אורנים עם פרטים' }, '🌲' + pineN) : null,
        (t.photos || []).length ? h('span', { class: 'badge soft', title: 'תמונות' }, icon('camera'), (t.photos || []).length) : null,
        t.lat != null ? h('span', { class: 'badge soft', title: 'יש נ"צ' }, icon('pin')) : null,
        Construction.isConstruction(cur) ? transplantDot(t) : null));
  }
  // ori (1.107.0): היתכנות העתקה כעיגול רמזור ברשימה: ירוק גבוהה, כתום בינונית, אדום נמוכה, כחול "-"
  const TR_COLORS = { 'גבוהה': '#2e9e44', 'בינונית': '#f39c12', 'נמוכה': '#e53935', '-': '#1e73d8' };
  function transplantDot(t) {
    const v = Construction.transplantOf(t);
    if (!v) return null;
    return h('span', { class: 'tr-dot', style: `background:${TR_COLORS[v]}`, title: 'היתכנות העתקה: ' + v, 'aria-label': 'היתכנות העתקה: ' + v });
  }

  // סינון רשימת העצים (מספר, מין או הערה). נשמר בין רענונים של הרשימה
  let treeFilter = '';
  function applyTreeFilter(list) {
    const q = treeFilter.trim().toLowerCase();
    let shown = 0;
    // מספר בלבד: רק העץ עם המספר הזה (גם בתוך טווח כמו 5-7), ולא כל עץ שהמספר מופיע בו (12, 112, "3 ענפים")
    const numQ = /^\d+$/.test(q);
    for (const r of list.querySelectorAll('.tree-row')) {
      const ok = !q || (numQ ? r.dataset.nums.includes(' ' + Number(q) + ' ') : r.dataset.search.includes(q));
      r.classList.toggle('hidden', !ok); if (ok) shown++;
    }
    const none = $('.no-match', list.parentNode);
    if (none) none.classList.toggle('hidden', shown > 0 || !q);
  }
  // בחירה של כמה עצים ומחיקה ביחד (ori). selFor = הסקר שהבחירה שייכת לו
  let selMode = false, selIds = new Set(), selFor = null, lastPick = null;
  function togglePick(id) {
    if (selIds.has(id)) selIds.delete(id); else selIds.add(id);
    lastPick = id;
    renderTreeList();
  }
  // ori (1.107.0): ביציאה מהבחירה נשארים בעץ האחרון שסומן, ולא חוזרים לראש הרשימה
  function endPick() {
    if (lastPick && treeById(lastPick)) curTreeId = lastPick;
    lastPick = null; selMode = false; selIds = new Set(); renderTreeList(); renderEditor();
  }
  async function deletePicked() {
    const ts = cur.trees.filter(t => selIds.has(t.id));
    if (!ts.length) return;
    const nPh = ts.reduce((a, t) => a + (t.photos || []).length, 0);
    const nums = ts.map(t => t.num).filter(Boolean);
    if (!confirm(`למחוק ${ts.length} עצים${nums.length ? ' (' + nums.join(', ') + ')' : ''}${nPh ? ' ואת ' + nPh + ' התמונות שלהם' : ''}?`)) return;
    const sorted = Core.sortTrees(cur.trees);
    const firstIdx = sorted.findIndex(t => selIds.has(t.id));
    for (const t of ts) for (const p of t.photos || []) await DB.deletePhoto(p.id);
    cur.trees = cur.trees.filter(t => !selIds.has(t.id));
    if (!treeById(curTreeId)) curTreeId = neighborTree(sorted, firstIdx);
    selMode = false; selIds = new Set();
    await saveNow();
    renderTreeList();
    renderEditor();
  }
  // ori (1.106.0): היתכנות העתקה או ייעוד לכל העצים שנבחרו ביחד (סקר לבנייה)
  async function setPicked(kind) {
    const ts = cur.trees.filter(t => selIds.has(t.id));
    if (!ts.length) return;
    const tr = kind === 'transplant';
    const opts = tr
      ? [...Construction.TRANSPLANT.map(v => ({ value: v, label: v })), { value: '', label: 'לנקות (ריק)' }]
      : [...Construction.STATUSES.map(x => ({ value: x.key, label: x.key })), { value: 'auto', label: 'ייעוד אוטומטי', hint: 'לפי הגדרות הסקר (פטור, קוטר קטן), ובלי ייעוד כשאין כלל שמתאים' }, { value: '', label: 'בלי ייעוד' }];
    const v = await askChoice(tr ? 'היתכנות העתקה' : 'ייעוד', `ל-${ts.length} העצים שנבחרו`, [...opts, { value: null, label: 'ביטול' }]);
    if (v == null) return;
    const now = Date.now();
    for (const t of ts) {
      if (tr) t.transplant = v;
      else { if (v === 'auto') delete t.status; else t.status = v; t.statusAt = now; }
    }
    await saveNow();
    if (!tr) Sync.statusChanged(cur);
    toast(`${tr ? 'היתכנות העתקה' : 'ייעוד'} עודכן ב-${ts.length} עצים`, 2500);
    renderTreeList(); renderEditor();
  }
  // אחרי מחיקה: העץ שהיה אחרי המחוק ברשימה (או לפניו בסוף הרשימה), כדי לא לקפוץ לראש הרשימה
  function neighborTree(sortedBefore, idx) {
    const left = sortedBefore.filter(t => cur.trees.includes(t));
    const after = sortedBefore.slice(idx).find(t => cur.trees.includes(t));
    return (after || left[left.length - 1] || {}).id || null;
  }

  function renderTreeList(pane) {
    pane = pane || $('.list-pane');
    if (!pane) return;
    if (selFor !== cur.id) { selMode = false; selIds = new Set(); selFor = cur.id; }
    const oldList = $('.tree-list', pane), oldTop = oldList ? oldList.scrollTop : 0;
    const trees = Core.sortTrees(cur.trees);
    for (const id of [...selIds]) if (!treeById(id)) selIds.delete(id);
    const n = trees.filter(Core.hasContent).length;
    const list = h('div', { class: 'tree-list' }, trees.map(treeRow));
    const search = trees.length > 6 ? h('input', { class: 'in tree-search', type: 'search', value: treeFilter, placeholder: 'סינון: מספר, מין או הערה', 'aria-label': 'סינון העצים',
      oninput: e => { treeFilter = e.target.value; applyTreeFilter(list); },
      // Enter: פותח את העץ הראשון שנמצא (קפיצה מהירה לעץ לפי מספר)
      onkeydown: e => { if (e.key !== 'Enter') return; const r = list.querySelector('.tree-row:not(.hidden)'); if (r) { e.preventDefault(); e.target.blur(); r.click(); } } }) : null;
    if (!search) treeFilter = '';
    pane.replaceChildren(...[
      h('button', { class: 'btn primary big block', onclick: addTree }, icon('plus'), 'עץ חדש'),
      Construction.isConstruction(cur) ? h('button', { class: 'btn big block', onclick: () => openPlan() }, icon('pin'), cur.plan ? 'מדידה' : 'טען מדידה (DWG / PDF)') : null,
      cadOk() && window.CadLink && CadLink.supported ? cadBar() : null,
      Construction.isConstruction(cur) || !VOICE_UI ? null : h('button', { class: 'btn big block', onclick: voiceMode }, icon('mic'), 'מצב דיבור'),
      h('div', { class: 'list-head' }, h('span', {}, `${n} עצים בסקר` + (n > maxTrees(cur) ? ` (בתבנית יש מקום ל-${maxTrees(cur)})` : '')),
        // (1.150) אחרי גרירה: חזרה לסדר לפי מספרי העצים
        !selMode && Core.manualOrder(cur.trees) ? h('button', { class: 'btn small', title: 'הסדר נקבע בגרירה. לחיצה מחזירה לסדר לפי מספרי העצים', onclick: async () => {
          for (const t of cur.trees) delete t.pos;
          await saveNow(); renderTreeList(); toast('הסדר חזר להיות לפי מספרי העצים', 2500);
        } }, 'סדר לפי מספרים') : null,
        trees.length > 1 && !selMode ? h('button', { class: 'btn small', onclick: () => { saveNow(); selMode = true; selIds = new Set(); renderTreeList(); } }, icon('check'), 'בחירה') : null),
      selMode ? h('div', { class: 'pick-bar' },
        h('span', { class: 'pick-count' }, selIds.size ? `נבחרו ${selIds.size}` : 'סמן עצים'),
        h('button', { class: 'btn small', onclick: () => {
          const shown = [...list.querySelectorAll('.tree-row:not(.hidden)')].map(r => r.dataset.id);
          const all = shown.every(id => selIds.has(id));
          shown.forEach(id => all ? selIds.delete(id) : selIds.add(id));
          renderTreeList();
        } }, 'בחר הכל'),
        Construction.isConstruction(cur) ? h('button', { class: 'btn small', disabled: !selIds.size, onclick: () => setPicked('transplant') }, 'היתכנות העתקה') : null,
        Construction.isConstruction(cur) ? h('button', { class: 'btn small', disabled: !selIds.size, onclick: () => setPicked('status') }, 'ייעוד') : null,
        h('button', { class: 'btn small danger', disabled: !selIds.size, onclick: deletePicked }, icon('trash'), 'מחק'),
        h('button', { class: 'btn small', onclick: endPick }, 'ביטול')) : null,
      search,
      trees.length ? list : h('div', { class: 'empty' }, icon('sprout'), 'עוד אין עצים'),
      h('div', { class: 'muted small no-match hidden', style: 'text-align:center' }, 'אין עץ שמתאים לסינון')].filter(Boolean));
    applyTreeFilter(list);
    dragTrees(list);
    list.scrollTop = oldTop;
    const on = $('.tree-row.on', pane);
    if (on) scrollRowIntoList(list, on);
  }
  // (1.150, ori) לחיצה ארוכה על עץ ברשימה וגרירה: משנה את מקומו בטבלה בדוח ובנספח התמונות (t.pos, Core.sortTrees).
  // רק בסקר בטיחות, לא במצב בחירה ולא כשיש סינון
  function dragTrees(list) {
    if (Construction.isConstruction(cur)) return;
    let timer = null, drag = null, sx = 0, sy = 0, lastY = 0, raf = 0, eatClick = false;
    const rows = () => [...list.querySelectorAll('.tree-row')];
    const cancelWait = () => { clearTimeout(timer); timer = null; };
    function start(row) {
      timer = null;
      drag = { row, before: rows().map(r => r.dataset.id) };
      row.classList.add('drag-lift'); list.classList.add('dragging');
      if (navigator.vibrate) try { navigator.vibrate(30); } catch (_) {}
      raf = requestAnimationFrame(tick);
    }
    // מעבירים את השורה כשהאצבע עוברת את אמצע השורה השכנה, וגוללים כשמתקרבים לקצה הרשימה
    function tick() {
      if (!drag) return;
      const lr = list.getBoundingClientRect();
      if (lastY < lr.top + 48) list.scrollTop -= 12; else if (lastY > lr.bottom - 48) list.scrollTop += 12;
      const all = rows(), i = all.indexOf(drag.row), prev = all[i - 1], next = all[i + 1];
      const mid = r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; };
      if (prev && lastY < mid(prev)) list.insertBefore(drag.row, prev);
      else if (next && lastY > mid(next)) list.insertBefore(drag.row, next.nextSibling);
      raf = requestAnimationFrame(tick);
    }
    async function end() {
      cancelAnimationFrame(raf);
      const d = drag; drag = null;
      d.row.classList.remove('drag-lift'); list.classList.remove('dragging');
      eatClick = true; setTimeout(() => { eatClick = false; }, 400);
      const order = rows().map(r => r.dataset.id);
      if (order.join() === d.before.join()) return;
      order.forEach((id, i) => { const t = treeById(id); if (t) t.pos = i; });
      await saveNow(); renderTreeList();
      toast('הסדר עודכן: בטבלה ובנספח התמונות', 2500);
    }
    list.addEventListener('pointerdown', e => {
      if (selMode || treeFilter.trim() || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const row = e.target.closest('.tree-row');
      if (!row) return;
      sx = e.clientX; sy = lastY = e.clientY;
      cancelWait(); timer = setTimeout(() => start(row), 450);
    });
    const moveTo = (x, y) => { if (drag) { lastY = y; return true; } if (timer && Math.hypot(x - sx, y - sy) > 8) cancelWait(); return false; };
    list.addEventListener('pointermove', e => { if (moveTo(e.clientX, e.clientY)) e.preventDefault(); });
    // באצבע: בזמן גרירה הרשימה לא נגללת
    list.addEventListener('touchmove', e => { const p = e.touches[0]; if (p && moveTo(p.clientX, p.clientY)) e.preventDefault(); }, { passive: false });
    const up = () => { cancelWait(); if (drag) end(); };
    list.addEventListener('pointerup', up);
    list.addEventListener('touchend', up);
    list.addEventListener('pointercancel', () => { if (!drag) cancelWait(); });
    list.addEventListener('contextmenu', e => { if (drag || timer) e.preventDefault(); });
    list.addEventListener('click', e => { if (eatClick) { e.preventDefault(); e.stopPropagation(); eatClick = false; } }, true);
  }
  // מגלגל רק בתוך הרשימה (לא את כל הדף), ורק אם העץ הנבחר לא נראה
  function scrollRowIntoList(list, row) {
    const lr = list.getBoundingClientRect(), rr = row.getBoundingClientRect();
    if (rr.top < lr.top) list.scrollTop -= lr.top - rr.top + 4;
    else if (rr.bottom > lr.bottom) list.scrollTop += rr.bottom - lr.bottom + 4;
  }

  function refreshRow(t) {
    const old = $(`.tree-row[data-id="${t.id}"]`);
    if (old) { const r = treeRow(t); r.classList.toggle('hidden', old.classList.contains('hidden')); old.replaceWith(r); }
  }

  // החלקת אצבע כלפי מטה על כרטיס העץ סוגרת אותו וחוזרים לרשימה המלאה (ori). רק במסך צר
  // (רשימה מעל הכרטיס), ורק כשראש הכרטיס על המסך, כדי לא להפריע לגלילה בתוך הכרטיס
  function swipeToClose(pane) {
    let st = null;
    const reset = anim => {
      pane.classList.remove('dragging');
      pane.style.transition = anim ? 'transform .2s ease, opacity .2s ease' : '';
      pane.style.transform = ''; pane.style.opacity = '';
      if (anim) setTimeout(() => { pane.style.transition = ''; }, 220);
    };
    pane.addEventListener('touchstart', e => {
      st = null;
      if (window.innerWidth >= 900 || !curTreeId || e.touches.length !== 1 || selMode) return;
      if (e.target.closest('input, textarea, select, canvas, video, [contenteditable], .no-swipe')) return;
      const bar = $('.bar');
      if (pane.getBoundingClientRect().top < (bar ? bar.getBoundingClientRect().bottom : 0) - 2) return;
      for (let el = e.target; el && el !== pane; el = el.parentElement) if (el.scrollTop > 0) return;
      st = { x: e.touches[0].clientX, y: e.touches[0].clientY, dy: 0, on: false };
    }, { passive: true });
    pane.addEventListener('touchmove', e => {
      if (!st) return;
      if (e.touches.length !== 1) { st = null; reset(true); return; }
      const dx = e.touches[0].clientX - st.x, dy = e.touches[0].clientY - st.y;
      if (!st.on) {
        if (dy < -6 || (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy))) { st = null; return; }
        // (1.208) גם לפני שההחלקה מתחילה: תנועה למטה לא תפעיל את "משיכה לרענון" של הדפדפן
        if (dy > 0 && dy >= Math.abs(dx) && (window.scrollY || document.documentElement.scrollTop || 0) <= 0) e.preventDefault();
        if (dy < 14 || dy < Math.abs(dx) * 1.5) return;
        st.on = true; pane.classList.add('dragging');
      }
      e.preventDefault();
      st.dy = Math.max(0, dy);
      pane.style.transform = `translateY(${Math.round(Math.min(st.dy, 500) * 0.7)}px)`;
      pane.style.opacity = String(Math.max(0.4, 1 - st.dy / 500));
    }, { passive: false });
    const end = () => {
      if (!st) return;
      const go = st.on && st.dy > 110;
      st = null;
      if (go) { reset(false); closeTree(); } else reset(true);
    };
    pane.addEventListener('touchend', end);
    pane.addEventListener('touchcancel', () => { st = null; reset(true); });
  }

  // סגירת כרטיס העץ: הרשימה נפתחת לכל הגובה, והעץ שנסגר מוצג באמצע המסך
  function closeTree() {
    const id = curTreeId;
    if (!id) return;
    saveNow();
    curTreeId = null;
    lastTreeId = id; lastFor = cur.id;
    history.replaceState(null, '', `#/s/${cur.id}/trees`);
    renderTreeList();
    renderEditor();
    const row = $(`.tree-row[data-id="${CSS.escape(id)}"]`);
    if (!row) return;
    centerRowOnPage(row);
    // אחרי שהפריסה מתייצבת (הרשימה נפתחת לכל הגובה) מוודאים שוב שהעץ באמצע
    requestAnimationFrame(() => { if (row.isConnected && !curTreeId) centerRowOnPage(row); });
  }
  // ori (1.201): השורה באמצע האזור הנראה במסך, בין הפס העליון לפס הלשוניות שבתחתית (בטלפון), בלי אנימציה
  function centerRowOnPage(row) {
    const bar = $('.bar'), tabs = $('.tabs');
    let top = bar ? bar.getBoundingClientRect().bottom : 0, bottom = window.innerHeight;
    if (tabs) {
      const tr = tabs.getBoundingClientRect();
      if (tr.top > window.innerHeight / 2) bottom = Math.min(bottom, tr.top); else top = Math.max(top, tr.bottom);
    }
    const rr = row.getBoundingClientRect();
    const dy = (rr.top + rr.height / 2) - (top + bottom) / 2;
    if (Math.abs(dy) > 2) window.scrollTo({ top: window.scrollY + dy, behavior: 'instant' });
  }

  function selectTree(id) {
    saveNow();
    curTreeId = id; autoTreeId = null;
    history.replaceState(null, '', `#/s/${cur.id}/trees/t/${encodeURIComponent(id)}`);
    // ori (1.107.1): במחשב, מעבר לעץ אחר לא מזיז את המסך. אותו שדה שהיה בראש המסך נשאר באותו מקום,
    // גם כשלעץ החדש יש יותר או פחות תמונות. בלי זה הדף (והרשימה הצמודה) קפצו למעלה או למטה
    const wide = window.innerWidth >= 900, ed = $('.editor');
    const keep = wide && ed ? editorAnchor(ed) : null;
    renderTreeList();
    renderEditor();
    if (!wide) { $('.editor').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (keep) restoreAnchor($('.editor'), keep);
  }
  // השדה (כותרת שדה) הראשון שנראה במסך באזור העורך, והמקום שלו
  function editorAnchor(ed) {
    const top = (document.querySelector('.tabs') || {}).getBoundingClientRect ? document.querySelector('.tabs').getBoundingClientRect().bottom : 0;
    const ls = [...ed.querySelectorAll('label.f, h3, .photos')];
    const i = ls.findIndex(el => el.getBoundingClientRect().top >= top);
    const el = ls[i];
    return { y: scrollY, h: ed.offsetHeight, key: el ? (el.classList.contains('photos') ? '#photos' : el.textContent) : null,
      nth: el ? ls.slice(0, i).filter(x => x.textContent === el.textContent).length : 0, top: el ? el.getBoundingClientRect().top : 0 };
  }
  function restoreAnchor(ed, a) {
    ed.style.minHeight = Math.max(a.h, ed.offsetHeight) + 'px'; // שהדף לא יתקצר מתחת למקום שבו עמדו
    window.scrollTo(0, a.y);
    if (!a.key) return;
    const ls = [...ed.querySelectorAll('label.f, h3, .photos')].filter(el => a.key === '#photos' ? el.classList.contains('photos') : el.textContent === a.key);
    const el = ls[a.nth] || ls[0];
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - a.top);
  }

  // סקר בטיחות: עץ חדש מתחיל בדחיפות 2 (ori). urgencyAuto = עוד לא נבחרה דחיפות בפועל
  function defaultUrgency(t) {
    if (Construction.isConstruction(cur)) return;
    t.urgency = Core.DEFAULT_URGENCY; t.urgencyAuto = true;
  }

  // שינוי דחיפות. "תקין" מוריד את מספר העץ, ומספרי העצים שאחריו מתעדכנים
  function applyUrgency(t, v) {
    const others = Core.setUrgency(cur.trees, t, v, keepNums(), newNum);
    for (const u of others) refreshRow(u);
    return others;
  }

  // (1.204, ori) סקר חוזר (נפתח מסקר קודם או מהארכיון): המספרים כבר כתובים על הגזעים בשטח, אז מחיקה, "תקין"
  // ועץ חדש לא משנים מספרים של עצים אחרים (מותרים חורים כמו 4, 7, 13). תמיד בסקר חוזר, בלי תיבה (ori, 1.204.1). תיקונים ידנית
  function keepNums(s = cur) {
    return !!(s && !Construction.isConstruction(s) && (s.prev || s.source || s.imported));
  }
  // המספר לעץ חדש: בסקר חוזר לפי מה שאורי בחר (אחרי המספר האחרון, או המספר הפנוי הראשון מ-1)
  function newNum() {
    if (!keepNums()) return Core.nextNum(cur.trees);
    return cur.numMode === 'fill' ? Core.freeNum(cur.trees) : Core.nextNum(cur.trees, true);
  }
  // שואלים פעם אחת בסקר חוזר, כשיש מספרים פנויים לפני המספר האחרון
  async function pickNumMode() {
    if (!keepNums() || cur.numMode) return;
    const last = +Core.nextNum(cur.trees, true) - 1, free = +Core.freeNum(cur.trees);
    if (!last || free > last) return;
    const s = cur;
    const v = await askChoice('מאיזה מספר להמשיך?', `בסקר הזה העצים נשארים עם המספרים שעל הגזעים. המספר האחרון הוא ${last}, ויש מספרים פנויים לפניו.`, [
      { value: 'after', primary: true, label: `להמשיך מ-${last + 1}`, hint: `העצים החדשים יקבלו ${last + 1}, ${last + 2}…` },
      { value: 'fill', label: `להתחיל מ-${free}`, hint: 'העצים החדשים יקבלו את המספרים הפנויים לפי הסדר, ואחרי שייגמרו ממשיכים אחרי האחרון' },
    ]);
    s.numMode = v; saveSoon();
  }

  function makeTree(after) {
    const t = { id: uid(), num: newNum(), species: '', notes: '', urgency: '', pines: null, split: false, photos: [], created: Date.now() };
    defaultUrgency(t);
    // סקר לבנייה: מין העץ של העץ הקודם עובר לעץ החדש (מוצג באפור). בלי לגעת הוא נשאר; בלחיצה בוחרים מין אחר בלי למחוק
    const prev = after || cur.trees[cur.trees.length - 1];
    if (Construction.isConstruction(cur) && prev && (prev.species || '').trim()) { t.species = prev.species; t.speciesAuto = true; }
    return t;
  }
  async function addTree() {
    refreshSuggestions();
    await pickNumMode();
    // (1.200, ori) בתוך עץ פתוח בסקר בטיחות: העץ החדש נכנס מיד אחריו ברשימה, והעצים שאחריו עולים במספר אחד.
    // בלי עץ פתוח (או בסקר לבנייה, שהמספרים בו מהמדידה): בסוף הרשימה כמו קודם
    // בסקר חוזר לא מזיזים מספרים, אז העץ החדש מקבל את המספר הבא ונכנס לפי המספר שלו
    const open = !Construction.isConstruction(cur) && !keepNums() && curTreeId !== autoTreeId ? treeById(curTreeId) : null;
    const t = makeTree(open);
    const shifted = open ? insertAfter(open, t) : (cur.trees.push(t), []);
    for (const u of shifted) refreshRow(u);
    selectTree(t.id);
    await saveNow();
    if (shifted.length) toast(`עץ ${t.num} נוסף אחרי ${open.num ? 'עץ ' + open.num : 'העץ הפתוח'}. מספרי ${shifted.length} העצים שאחריו עלו באחד`, 3000);
  }
  // מכניס את t מיד אחרי open: המספר שאחרי המספר האחרון עד open (כולל), ומקדם את העצים שמהמספר הזה והלאה
  function insertAfter(open, t) {
    const sorted = Core.sortTrees(cur.trees), at = sorted.indexOf(open);
    let last = 0;
    for (const u of sorted.slice(0, at + 1)) for (const n of Core.expandNum(u.num) || []) if (n > last) last = n;
    const n = last + 1;
    const used = new Set(cur.trees.flatMap(u => Core.expandNum(u.num) || []));
    const shifted = used.has(n) ? Core.renumber(cur.trees, null, k => k >= n ? k + 1 : k) : [];
    t.num = String(n);
    cur.trees.splice(cur.trees.indexOf(open) + 1, 0, t); // עץ תקין שאחרי open נשאר אחרי העץ החדש
    if (Core.manualOrder(cur.trees)) { sorted.splice(at + 1, 0, t); sorted.forEach((u, i) => { u.pos = i; }); }
    return shifted;
  }

  // סקר בטיחות: "שכפל עץ" = עץ חדש במספר הבא עם אותו מין, הערות/טיפול מומלץ ודחיפות. בלי תמונות, נ"צ או שדות אחרים
  async function duplicateTree(src) {
    refreshSuggestions();
    await pickNumMode();
    const t = makeTree();
    t.species = src.species || '';
    t.notes = src.notes || '';
    t.urgency = src.urgency || '';
    if (src.urgencyAuto) t.urgencyAuto = true; else delete t.urgencyAuto;
    // (1.209, ori) כמו "עץ חדש" (1.200): השכפול נכנס מיד אחרי העץ המקורי, והעצים שאחריו עולים במספר אחד.
    // בסקר חוזר לא מזיזים מספרים (1.204), אז השכפול מקבל את המספר הבא כמו קודם
    const inPlace = !keepNums() && cur.trees.includes(src);
    let shifted = [];
    if (Core.isOk(t)) { // עץ תקין בלי מספר, כמו המקור. נכנס מיד אחריו בלי לשנות מספרים
      t.num = '';
      if (inPlace) {
        const sorted = Core.sortTrees(cur.trees), at = sorted.indexOf(src);
        cur.trees.splice(cur.trees.indexOf(src) + 1, 0, t);
        if (Core.manualOrder(cur.trees)) { sorted.splice(at + 1, 0, t); sorted.forEach((u, i) => { u.pos = i; }); }
      } else cur.trees.push(t);
    } else if (inPlace) shifted = insertAfter(src, t);
    else cur.trees.push(t);
    for (const u of shifted) refreshRow(u);
    selectTree(t.id);
    await saveNow();
    toast(t.num ? `שוכפל לעץ ${t.num}` + (shifted.length ? `. מספרי ${shifted.length} העצים שאחריו עלו באחד` : '') : 'העץ שוכפל', shifted.length ? 3000 : undefined);
  }

  // מין העץ בסקר בטיחות: כל המינים מרשימת סקר הבנייה, רק המילה הראשונה ובלי כפילויות
  // (שיטה מכחילה, שיטת המקור → שיטה; סיגלון עלה-מימוזה → סיגלון; איקליפטוס המקור → איקליפטוס)
  const GENUS_FIX = { 'איקלפטוס': 'איקליפטוס', 'אלומגן': 'אלמוגן' };
  // מינים שאורי רוצה גם בנפרד, מעבר למילה הראשונה (פיקוס התאנה → פיקוס, וגם תאנה לבד)
  const GENUS_EXTRA = ['תאנה'];
  const looseHe = v => v.replace(/[יו]/g, '');
  function rawGenus(n) {
    const w = String(n || '').replace(/\u00a0/g, ' ').trim().split(/\s+/);
    let g = (w[0] || '').replace(/-$/, '');
    if (g === 'בן' && w[1] === 'עוזרר') g = 'בן עוזרר';
    return GENUS_FIX[g] || g;
  }
  let genusData = null;
  function genusInfo() {
    if (genusData) return genusData;
    const raw = new Set([...Construction.SPECIES.keys()].map(rawGenus).filter(w => /[\u0590-\u05ff]/.test(w)).concat(GENUS_EXTRA));
    // צורת סמיכות → השם עצמו: שיטת → שיטה, אלת → אלה, בוהיניית → בוהיניה
    const abs = g => /יית$/.test(g) ? g.slice(0, -2) + 'ה' : /ת$/.test(g) && raw.has(g.slice(0, -1) + 'ה') ? g.slice(0, -1) + 'ה' : g;
    const map = new Map(), loose = new Map();
    for (const g of raw) map.set(g, abs(g));
    const list = [...new Set(map.values())].sort((a, b) => a.localeCompare(b, 'he'));
    for (const g of list) loose.set(looseHe(g), g);
    for (const [g, a] of map) if (!loose.has(looseHe(g))) loose.set(looseHe(g), a);
    // מינים שאורי כתב בהגדרות ("מיני עצים", שורה לכל מין) ואינם ברשימה: נכנסים כמו שנכתבו, במקום שלהם לפי א-ב. רק בבטיחות
    for (const c of customGenus) if (!map.has(c) && !loose.has(looseHe(c))) { list.push(c); map.set(c, c); loose.set(looseHe(c), c); }
    list.sort((a, b) => a.localeCompare(b, 'he'));
    return genusData = { list, set: new Set(list), map, loose };
  }
  let customGenus = [];
  function setCustomGenus(lines) {
    const v = [...new Set((lines || []).map(x => String(x || '').replace(/[\u00a0\s]+/g, ' ').trim()).filter(x => /[\u0590-\u05ff]/.test(x)))];
    if (v.join('\n') === customGenus.join('\n')) return;
    customGenus = v; genusData = null; pluralData = null;
  }
  function safetySpecies() { return genusInfo().list; }
  // רבים: שיטה → שיטים, סיגלון → סיגלונים, אקליפטוס → אקליפטוסים, מילה → מילות
  const PLURAL_FIX = { 'שיטה': 'שיטים', 'זית': 'זיתים', 'תות': 'תותים', 'בר-זית': 'ברי-זית', 'בן עוזרר': 'בני עוזרר', 'דק-פרי': 'דקי-פרי',
    'כנף-זרע': 'כנפי-זרע', 'ליצ\'י': 'ליצ\'י', 'לבנה': 'לבנים', 'תאנה': 'תאנים', 'גלדיצייה': 'גלדיציות' };
  const FINAL_TO_MID = { 'ן': 'נ', 'ם': 'מ', 'ף': 'פ', 'ך': 'כ', 'ץ': 'צ' };
  function pluralOf(g) {
    if (PLURAL_FIX[g]) return PLURAL_FIX[g];
    if (/ו$/.test(g)) return g; // אבוקדו, מנגו, גינקו
    if (/(ה|ית|כת|פת|מת)$/.test(g)) return g.replace(/(ה|ת)$/, '') + 'ות';
    if (/י$/.test(g)) return g + 'ים';
    const last = g.slice(-1);
    return g.slice(0, -1) + (FINAL_TO_MID[last] || last) + 'ים';
  }
  let pluralData = null;
  function pluralInfo() {
    if (pluralData) return pluralData;
    const toPl = new Map(), toSg = new Map(), loose = new Map();
    for (const g of safetySpecies()) { const p = pluralOf(g); if (p === g) continue; toPl.set(g, p); toSg.set(p, g); loose.set(looseHe(p), g); }
    return pluralData = { toPl, toSg, loose };
  }
  // מין אחד (בלי פסיקים) ברבים? מחזיר את היחיד, או ריק
  const singularOf = x => { x = String(x || '').trim(); const P = pluralInfo(); return P.toSg.get(x) || (genusInfo().set.has(x) ? '' : P.loose.get(looseHe(x))) || ''; };
  // השם הקצר של מין שנכתב (גם בכתיב חסר: אקליפטוס → איקליפטוס). לא ברשימה → ריק
  function genusOf(name) {
    const sg = singularOf(name);
    if (sg) return sg;
    const g = rawGenus(name);
    if (!g) return '';
    if (singularOf(g)) return singularOf(g);
    const { set, map, loose } = genusInfo();
    if (set.has(g)) return g;
    return map.get(g) || loose.get(looseHe(g)) || '';
  }

  // השלמה תוך כדי הקלדה למין העץ בסקר בטיחות. כמה מינים מופרדים בפסיק: ההשלמה היא למין האחרון
  function safetySpeciesCombo(input) {
    input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    const menu = h('div', { class: 'combo-menu hidden', role: 'listbox' });
    const norm = v => (v || '').replace(/[\u00a0\s]+/g, ' ').trim();
    const hide = () => menu.classList.add('hidden');
    const parts = () => { const v = input.value, i = v.lastIndexOf(','); return [i < 0 ? '' : v.slice(0, i + 1) + ' ', v.slice(i + 1)]; };
    const show = () => {
      if (document.activeElement !== input) return;
      const q = norm(parts()[1]);
      if (!q) return hide();
      const lq = looseHe(q);
      // קודם מה שמתחיל במה שהוקלד, אחר כך כתיב חסר/מלא (אקליפטוס ↔ איקליפטוס), ואז מה שמכיל אותו
      const loose = lq.length >= 2;
      const rank = v => v.startsWith(q) ? 0 : loose && v[0] === q[0] && looseHe(v).startsWith(lq) ? 1 : v.includes(q) ? 2 : loose && looseHe(v).includes(lq) ? 3 : 9;
      const list = safetySpecies().filter(v => v !== q && rank(v) < 9).sort((a, b) => rank(a) - rank(b)).slice(0, 30);
      if (!list.length) return hide();
      menu.replaceChildren(...list.map(v => h('button', { type: 'button', class: 'combo-opt', role: 'option',
        onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(),
        onclick: () => { input.value = parts()[0] + v; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); hide(); } }, v)));
      menu.scrollTop = 0;
      menu.classList.remove('hidden');
    };
    input.addEventListener('input', e => { if (e.isTrusted) show(); });
    input.addEventListener('focus', show);
    input.addEventListener('blur', () => setTimeout(hide, 200));
    input.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
    return h('div', { class: 'combo' }, input, menu);
  }

  // הבחירה המהירה: כמה שנכנס בשתי שורות מתוך items (הנבחרים ביותר ראשונים), מוצג לפי א-ב.
  // מחושב מחדש כשרוחב המסך משתנה (סיבוב הטאבלט)
  function fitChipRows(box, items, make, after, maxRows = 2) {
    let lastW = -1;
    const rows = () => new Set([...box.children].map(c => c.offsetTop)).size;
    const draw = k => { box.replaceChildren(...items.slice(0, k).sort((a, b) => a.localeCompare(b, 'he')).map(make)); };
    const fit = () => {
      if (!box.isConnected) { ro.disconnect(); return; }
      const w = box.clientWidth;
      if (!w || w === lastW) return;
      lastW = w;
      let lo = 0, hi = Math.min(items.length, 60);
      draw(hi);
      if (rows() > maxRows) {
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; draw(mid); if (rows() <= maxRows) lo = mid; else hi = mid; }
        draw(lo);
      }
      if (after) after();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    draw(Math.min(items.length, 20));
  }

  // רשימות מההגדרות מוצגות בסקר לפי א-ב (סדר ההגדרות עצמו לא משתנה)
  const heSort = a => [...new Set(a)].sort((x, y) => x.trim().localeCompare(y.trim(), 'he'));
  let sugCache = { speciesAll: SPECIES_SEED, speciesTop: null, phrasesTop: PHRASE_SEED, phrasesHot: new Set(), constructionNotes: CONSTRUCTION_NOTES_SEED };
  function refreshSuggestions() { suggestions().then(s => { sugCache = s; markHotNotes(); }).catch(() => {}); }
  // מעדכן את הרקע של 5 ההערות הנפוצות בטופס הפתוח, בלי לבנות אותו מחדש
  function markHotNotes() {
    const box = document.querySelector('.chips.safety-notes');
    if (!box) return;
    // הטופס נפתח לפני שהרשימה מההגדרות נטענה (למשל מיד אחרי עדכון גרסה): בונים אותו מחדש עם הרשימה של המשתמש
    const want = heSort(sugCache.phrasesTop).join('\n'), have = [...box.children].map(c => c.textContent).join('\n');
    if (want !== have) {
      if (document.activeElement && document.activeElement.matches('input, textarea, select')) { setTimeout(markHotNotes, 1500); return; }
      renderEditor(); return;
    }
    for (const c of box.children) c.classList.toggle('chip-top', sugCache.phrasesHot.has(c.textContent));
  }

  async function suggestions() {
    // הסקר הפתוח נלקח מהזיכרון, כי השמירה שלו למסד מתעכבת קצת אחרי כל שינוי
    const custom = await DB.getKV('species', null);
    setCustomGenus(custom);
    const all = (await DB.allSurveys()).map(x => cur && x.id === cur.id ? cur : x);
    const sp = new Map(), gen = new Map();
    // לומדים רק מסקרי בטיחות: ההערות והמינים של סקרי בנייה לא נכנסים להצעות
    for (const s of all.filter(x => !Construction.isConstruction(x))) for (const t of s.trees) {
      const k = (t.species || '').trim();
      if (k) sp.set(k, (sp.get(k) || 0) + 1);
      // כמה פעמים נבחר כל מין (לפי השם הקצר), לבחירה המהירה
      for (const g of new Set(k.split(/[,;/+]|\s+ו(?=[\u0590-\u05ff])/).map(genusOf).filter(Boolean))) gen.set(g, (gen.get(g) || 0) + 1);
    }
    const phrases = await DB.getKV('phrases', null);
    const top = m => [...m.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    const uniq = a => [...new Set(a)];
    // 5 ההערות שנכתבו הכי הרבה בסקרי הבטיחות שבמכשיר מקבלות רקע אדום בהיר. כשהערה אחרת עוקפת, היא נכנסת והשישית חוזרת לרגילה.
    // שוויון (או מכשיר בלי סקרים) נשבר לפי סדר 40 ההערות הנפוצות של 2026
    const plist = phrases || PHRASE_SEED, pset = new Set(plist), pc = new Map();
    for (const s of all.filter(x => !Construction.isConstruction(x) && !x.deleted)) for (const t of s.trees || []) {
      for (const part of new Set(String(t.notes || '').split(/\s*[,.]\s*/).map(x => x.trim()))) if (pset.has(part)) pc.set(part, (pc.get(part) || 0) + 1);
    }
    const rank = p => { const i = TOP_SAFETY_NOTES.indexOf(p); return i < 0 ? 999 : i; };
    const phrasesHot = new Set(uniq(plist).sort((a, b) => (pc.get(b) || 0) - (pc.get(a) || 0) || rank(a) - rank(b)).slice(0, 5));
    return {
      speciesAll: uniq(top(sp).concat(custom || SPECIES_SEED)),
      speciesTop: uniq(top(gen).concat((custom || SPECIES_SEED).map(genusOf).filter(Boolean))),
      // הערות: רק הרשימה הקבועה מההגדרות, בלי למידה מהסקרים
      phrasesTop: phrases || PHRASE_SEED,
      phrasesHot,
      constructionNotes: (await DB.getKV('constructionNotes', null)) || CONSTRUCTION_NOTES_SEED,
    };
  }

  function renderEditor(pane) {
    pane = pane || $('.editor');
    if (!pane) return;
    const t = treeById(curTreeId);
    if (pane.parentElement) pane.parentElement.classList.toggle('no-tree', !t);
    if (!t) {
      pane.replaceChildren(h('div', { class: 'card empty' }, 'לחץ על "עץ חדש" כדי להוסיף עץ, או בחר עץ מהרשימה.'));
      return;
    }
    const sug = sugCache;
    const changed = () => { saveSoon(); refreshRow(t); };

    // מספר העץ + פיצול
    const splitWrap = h('label', { class: 'row', style: 'margin-top:8px;cursor:pointer' },
      h('input', { type: 'checkbox', checked: t.split, style: 'width:24px;height:24px', onchange: e => { t.split = e.target.checked; changed(); renderPhotos(); } }),
      h('span', {}, 'פצל: תמונה נפרדת לכל עץ בטווח'));
    // פצל: תמיד מוצג, פעיל כשמספר העץ הוא טווח או רשימה (2-5, 7--9, 3,4)
    const showSplit = () => {
      const multi = /[-,–]/.test(t.num || '');
      splitWrap.classList.toggle('dim', !multi && !t.split);
      splitWrap.title = multi ? '' : 'פעיל כשמספר העץ הוא טווח, למשל 2-5';
    };
    const numIn = h('input', { class: 'in', value: t.num || '', inputmode: 'text', 'aria-label': 'מספר העץ', placeholder: Core.isOk(t) ? 'תקין, בלי מספר' : '',
      oninput: e => { t.num = e.target.value; showSplit(); showDup(); changed(); }, onchange: () => { renderTreeList(); renderPhotos(); } });
    // מספר שכבר קיים בעץ אחר: אזהרה מיד מתחת לשדה (לא חוסם, כמו בבדיקת השלמות בסיום הסקר)
    const dupHint = h('div', { class: 'small', style: 'color:var(--danger);font-weight:700', role: 'status' });
    const showDup = () => {
      const mine = new Set(Core.expandNum(t.num) || []);
      const hit = mine.size ? cur.trees.find(o => o !== t && !o.ref && (Core.expandNum(o.num) || []).some(n => mine.has(n))) : null;
      dupHint.textContent = hit ? `המספר כבר קיים: עץ ${hit.num}${(hit.species || '').trim() ? ' · ' + hit.species.trim() : ''}` : '';
    };
    showSplit(); showDup();

    // מין העץ + אורנים: כפתור "פרטי אורנים" (חלון לכל אורן בשורה: מיקום, גובה, גזעים, נ"צ)
    const pineInfo = h('span', { class: 'small' });
    const pineBtn = h('button', { class: 'btn', type: 'button', onclick: () => openPines(t, () => { markPine(); changed(); }) }, '🌲 פרטי אורנים');
    const pineWrap = h('div', { class: 'row pine-box', style: 'gap:10px;align-items:center;flex-wrap:wrap' }, pineBtn, pineInfo);
    // "לא להתייחסות" בעץ אורן: בסקר / בפרטי אורנים / בשניהם
    const REF_OPTS = [['survey', 'לא מופיע בדוח הסקר'], ['pines', 'לא מופיע בדוח אורנים'], ['both', 'לא מופיע בשניהם']];
    const refChk = h('input', { type: 'checkbox', style: 'width:24px;height:24px' });
    const refBox = h('div', { class: 'chips ref-scope', style: 'margin-top:6px', role: 'group', 'aria-label': 'לא להתייחסות איפה' });
    const updRef = () => {
      const pine = isPineTree(t);
      if (!pine && !t.ref && t.refPines != null) delete t.refPines;
      refChk.checked = pine ? !!refScope(t) : !!t.ref;
      refBox.classList.toggle('hidden', !(pine && refChk.checked));
      const k = refScope(t);
      for (const b of refBox.children) b.classList.toggle('on', b.dataset.k === k);
    };
    refBox.append(...REF_OPTS.map(([k, label]) => h('button', { class: 'chip', type: 'button', 'data-k': k,
      title: k === 'survey' ? 'לא בדוח הסקר, אבל כן בטבלת ריכוז האורנים' : k === 'pines' ? 'כן בדוח הסקר, אבל לא בטבלת ריכוז האורנים' : 'לא בדוח הסקר ולא בריכוז האורנים',
      onclick: () => { setRefScope(t, k); updRef(); changed(); } }, label)));
    refChk.onchange = e => {
      if (isPineTree(t)) setRefScope(t, e.target.checked ? 'both' : '');
      else { t.ref = e.target.checked || undefined; delete t.refPines; }
      const pl = t.polyId && (cur.planPolys || []).find(p => p.id === t.polyId); if (pl) pl.ref = t.ref;
      updRef(); changed();
    };
    updRef();
    const markPine = () => {
      updRef();
      const pine = Core.isPine(t.species) && Core.pinesOn(cur);
      const has = (t.pineList || []).length > 0;
      pineWrap.classList.toggle('hidden', !pine && !has);
      const miss = pine && (!has || t.pineList.some(p => Core.pineMissing(p).length));
      pineBtn.classList.toggle('alert', miss);
      pineInfo.textContent = pineSummary(t);
    };
    // כשנכתב אורן (גם עם עוד מינים או בשגיאת כתיב) ועוד אין פרטים: החלון נפתח מיד (רק בעבודות בירושלים)
    const askPines = async () => {
      if (!Core.pinesOn(cur)) return; // רק בסקר שהודלק בו ריכוז אורנים
      if (!Core.isPine(t.species) || (t.pineList || []).length || t._askedPines === t.species) return;
      t._askedPines = t.species;
      await openPines(t, () => { markPine(); changed(); });
    };
    const spIn = h('input', { class: 'in', value: t.speciesAuto ? '' : t.species || '', placeholder: t.speciesAuto ? t.species.trim() : '', 'aria-label': 'מין עץ',
      oninput: e => { t.species = e.target.value; if (t.speciesAuto) { delete t.speciesAuto; spIn.placeholder = ''; } markPine(); changed(); if (Construction.isConstruction(cur) && constructionFields.refresh) constructionFields.refresh(); if (e.inputType === 'insertReplacementText' || !e.inputType) askPines(); },
      onchange: askPines });
    markPine();
    const chipSpecies = Construction.isConstruction(cur)
      ? heSort([...new Set(sug.speciesAll.map(Construction.canonSpecies).filter(x => Construction.SPECIES.has(x)))].slice(0, 16))
      : sug.speciesTop || SPECIES_SEED.map(genusOf).filter((g, i, a) => g && a.indexOf(g) === i);
    // הצ'יפ של המין שכבר נבחר מסומן
    const markSpChips = () => {
      const v = (t.species || '').trim();
      const gs = Construction.isConstruction(cur) ? [v] : v.split(',').map(genusOf).filter(Boolean);
      for (const c of spChips.children) c.classList.toggle('on', c.textContent === v || gs.includes(c.textContent));
      if (spExtra.refresh) spExtra.refresh();
      spIn.dispatchEvent(new Event('fit'));
    };
    const spExtra = {};
    const spChip = s => h('button', { class: 'chip', type: 'button',
      onclick: () => {
        // בסקר בטיחות, אחרי "עוד מין" (השדה נגמר בפסיק) הצ'יפ מתווסף, ולא מחליף
        const v0 = (spIn.value || '').trim();
        const v = !Construction.isConstruction(cur) && /,$/.test(v0) ? v0 + ' ' + s : s;
        t.species = v; spIn.value = v; markPine(); markSpChips(); changed(); askPines(); if (Construction.isConstruction(cur) && constructionFields.refresh) constructionFields.refresh();
      } }, s);
    const spChips = h('div', { class: 'chips' });
    // בטיחות: שתי שורות של המינים שנבחרו הכי הרבה, לפי א-ב
    if (Construction.isConstruction(cur)) spChips.append(...chipSpecies.map(spChip));
    else fitChipRows(spChips, chipSpecies, spChip, markSpChips);
    spIn.addEventListener('input', markSpChips);
    // סקר בטיחות: יחיד/רבים למין האחרון שבשדה, "עוד מין" לכמה מינים באותה שורה, וכמה מקום נשאר בשורה בדוח
    const spMeter = fitMeter(spIn, 'species');
    if (!Construction.isConstruction(cur)) {
      const setSp = v => { spIn.value = v; spIn.dispatchEvent(new Event('input', { bubbles: true })); spIn.dispatchEvent(new Event('change', { bubbles: true })); };
      const lastTok = () => { const v = spIn.value, i = v.lastIndexOf(','); return { head: i < 0 ? '' : v.slice(0, i + 1) + ' ', tok: v.slice(i + 1).trim() }; };
      const plBtn = h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', title: 'יחיד / רבים למין האחרון (שיטה ↔ שיטים)',
        onclick: () => {
          const { head, tok } = lastTok();
          if (!tok) return toast('בחר קודם מין עץ');
          const sg = singularOf(tok);
          if (sg) return setSp(head + sg);
          const g = genusOf(tok), pl = g && pluralInfo().toPl.get(g);
          if (!pl) return toast('אין צורת רבים למין הזה. אפשר לכתוב אותה בשדה');
          setSp(head + pl + tok.slice(rawGenus(tok).length).replace(/^\s*$/, ''));
        } }, 'רבים');
      const moreBtn = h('button', { class: 'chip', type: 'button', title: 'עוד מין באותה שורה, למשל: שיטים, סיגלונים',
        onclick: () => {
          const v = spIn.value.trim();
          if (!v) { spIn.focus(); return; }
          if (!/,$/.test(v)) spIn.value = v + ', ';
          t.species = spIn.value; changed(); markSpChips();
          spIn.focus();
          toast('הקלד או בחר עוד מין');
        } }, icon('plus'), 'עוד מין');
      spExtra.refresh = () => {
        const { tok } = lastTok();
        const on = !!singularOf(tok);
        plBtn.classList.toggle('on', on); plBtn.setAttribute('aria-pressed', String(on));
        plBtn.textContent = on ? 'רבים ✓' : 'רבים';
      };
      spExtra.row = h('div', { class: 'row sp-tools' }, plBtn, moreBtn, spMeter);
    }
    markSpChips();

    // הערות. צ'יפ של הערה שכבר כתובה מסומן, ולחיצה עליו מסירה אותה
    const notesIn = h('textarea', { class: 'in', 'data-clear': '', 'aria-label': 'הערות וטיפול מומלץ', oninput: e => { t.notes = e.target.value; markNoteChips(); changed(); } });
    notesIn.value = t.notes || '';
    const noteParts = () => notesIn.value.split(/\s*[,.]\s*/).map(s => s.trim()).filter(Boolean);
    const markNoteChips = () => { const parts = noteParts(); for (const c of notesChips.children) c.classList.toggle('on', parts.includes(c.textContent)); };
    // בסקר מוצגות לפי א-ב, בלי קשר לסדר שבהגדרות
    const isCons = Construction.isConstruction(cur);
    const notesChips = h('div', { class: isCons ? 'chips' : 'chips safety-notes' }, heSort(isCons ? sug.constructionNotes || CONSTRUCTION_NOTES_SEED : sug.phrasesTop)
      // האות הראשונה של ההערה הראשונה בכל אות מודגשת קצת, כדי למצוא מהר איפה מתחילה כל אות
      .map((p, i, arr) => h('button', { class: !isCons && sug.phrasesHot && sug.phrasesHot.has(p) ? 'chip chip-top' : 'chip', type: 'button',
      onclick: () => {
        const parts = noteParts();
        if (parts.includes(p)) notesIn.value = parts.filter(x => x !== p).join(', ');
        else { const cur0 = notesIn.value.trim(); notesIn.value = cur0 ? cur0.replace(/[,.]$/, '') + ', ' + p : p; }
        t.notes = notesIn.value; markNoteChips(); changed(); notesIn.dispatchEvent(new Event('fit'));
        refreshSuggestions();
      } }, i && arr[i - 1].trim()[0] === p.trim()[0] ? p : [h('b', { class: 'chip-l' }, p.slice(0, 1)), p.slice(1)])));
    markNoteChips();

    // דחיפות
    // תקין = בלי מספר עץ, והספירה של העצים הבאים ממשיכה בלעדיו
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'דחיפות' }, [[Core.OK, 'תקין'], ['כ', 'כ - כריתה'], ['1', '1 - מיידי'], ['2', '2 - חצי שנה'], ['', 'ללא']].map(([v, label]) =>
      h('button', { type: 'button', class: (v ? 'v-' + (v === Core.OK ? 'ok' : v) : '') + ((t.urgency || '') === v ? ' on' : ''), onclick: e => {
        const num0 = t.num, notes0 = t.notes;
        const others = applyUrgency(t, v); changed();
        [...seg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget));
        if (t.num !== num0 || t.notes !== notes0) { renderTreeList(); renderEditor(); }
        if (others.length) toast(`מספרי העצים עודכנו (${others.length} עצים)`);
      } }, label)));

    // נ"צ
    const gpsBox = h('span', { class: 'gps-inline', id: 'gpsBox' });
    renderGps(t, gpsBox);

    const photosBox = h('div', { id: 'photosBox' });
    const build = Construction.isConstruction(cur) ? constructionFields(t, changed, spIn) : null;

    pane.replaceChildren(
      h('div', { class: 'card stack' },
        // הצילום ראשון בטופס, כדי לא לפספס אותו (ori, כל סוגי הסקרים)
        h('div', {},
          h('label', { class: 'f' }, 'תמונות'),
          h('div', { class: 'row', style: 'margin-bottom:10px' },
            h('button', { class: 'btn primary big', id: 'shootBtn', onclick: takePhotos }, icon('camera'), 'צלם'),
            h('button', { class: 'btn big', onclick: () => pickPhoto('galInput') }, icon('image'), 'מהגלריה'),
            gpsBox),
          photosBox),
        h('div', { class: 'grid2' },
          h('div', {}, field('מספר העץ', numIn), dupHint, splitWrap,
            h('label', { class: 'row', style: 'margin-top:6px;cursor:pointer', title: 'נשמר בסקר לגיבוי. בהפקת דוח שואלים אם לכלול אותו' },
              refChk,
              h('span', {}, 'לא להתייחסות (גיבוי בלבד)')), refBox),
          h('div', {}, field('מין עץ', build ? speciesCombo(spIn, t) : safetySpeciesCombo(spIn)), build ? null : spExtra.row)),
        // כפתור מדידה בכל עץ בסקר לבנייה: עץ שסומן נפתח במקומו, ועץ שלא סומן נפתח לסימון (הנגיעה הבאה מסמנת אותו)
        build ? h('div', { class: 'row plan-tag' },
          h('span', { class: 'muted small' }, t.px != null ? (t.pref ? `במדידה: עץ של המודד${t.pname ? ' ' + t.pname : ''}` : 'במדידה: עץ שסימנתי')
            : cur.plan ? 'לא סומן במדידה' : 'אין מדידה בסקר'),
          h('button', { class: 'btn', onclick: () => openPlan(t.id) }, icon('pin'), t.px != null ? 'הצג במדידה' : cur.plan ? 'סמן במדידה' : 'טען מדידה')) : null,
        build ? null : spChips,
        build ? null : pineWrap,
        build,
        field(build ? 'הערות' : 'הערות וטיפול מומלץ', notesIn),
        build ? null : fitMeter(notesIn, 'notes'),
        notesChips,
        build ? null : field('דחיפות', seg),
        h('div', { class: 'editor-foot' },
          h('button', { class: 'btn danger', onclick: deleteTree }, icon('trash'), 'מחק עץ'),
          build ? null : h('button', { class: 'btn', onclick: () => duplicateTree(t) }, icon('copy'), 'שכפל עץ'),
          h('button', { class: 'btn primary', onclick: addTree }, icon('plus'), 'עץ הבא'))));
    renderPhotos();
  }

  // כמה מקום נשאר בשורה בדוח (מין העץ / ההערות בסקר בטיחות). טקסט ארוך מוקטן בדוח, ומעבר למקסימום נחתך
  function fitMeter(input, kind) {
    const el = h('span', { class: 'fit-meter small', role: 'status' });
    if (Construction.isConstruction(cur) || !window.ReportPrint || !ReportPrint.textFit) return el;
    const upd = () => {
      const v = (input.value || '').trim();
      const f = ReportPrint.textFit(v, kind);
      el.classList.toggle('over', f.over);
      el.classList.toggle('shrink', !f.over && f.scale < 1);
      el.textContent = !v ? '' : f.over ? `ארוך מדי לשורה בדוח: ייחתך. לקצר בכ-${-f.left} תווים`
        : f.scale < 1 ? `נשארו כ-${f.left} תווים (הכתב בדוח יוקטן)` : `נשארו כ-${f.left} תווים`;
    };
    input.addEventListener('input', upd);
    input.addEventListener('change', upd);
    input.addEventListener('fit', upd);
    upd();
    return el;
  }
  // לפני הפקת דוח: עצים שהמין או ההערות שלהם ארוכים מדי לשורה בדוח
  function fitWarnings(survey) {
    if (!window.ReportPrint || !ReportPrint.textFit) return [];
    const w = [];
    for (const t of Core.sortTrees(survey.trees).filter(Core.hasContent)) {
      const name = 'עץ ' + (t.num || t.species);
      if (ReportPrint.textFit(t.species, 'species').over) w.push(`${name}: מין העץ ארוך מדי לשורה בדוח ויחתך.`);
      if (ReportPrint.textFit(Core.notesCell(t), 'notes').over) w.push(`${name}: ההערות ארוכות מדי לשורה בדוח ויחתכו.`);
    }
    return w;
  }

  // מין עץ בסקר לבנייה: רשימה נפתחת (חץ), חיפוש לפי חלק מהשם, ו-X שמנקה. רק שמות מהתבנית
  function speciesCombo(input, t) {
    input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('data-noclear', ''); // יש לו X משלו
    // Unknown ראשון, כמו ברשימה בתבנית
    const names = [...Construction.SPECIES.keys()].filter(n => n.trim());
    const menu = h('div', { class: 'combo-menu hidden', role: 'listbox' });
    const show = all => {
      const norm = v => v.replace(/[\u00a0\s]+/g, ' ').trim().toLowerCase();
      const q = all ? '' : norm(input.value);
      const list = q ? names.filter(n => norm(n).includes(q)) : names;
      menu.replaceChildren(...(list.length ? list.map(n => h('button', { type: 'button', class: 'combo-opt', role: 'option',
        onmousedown: e => e.preventDefault(),
        onclick: () => { input.value = n; t.species = n; hide(); input.dispatchEvent(new Event('change')); input.dispatchEvent(new Event('input')); } }, n.trim()))
        : [h('div', { class: 'muted small', style: 'padding:10px' }, 'אין מין כזה ברשימה')]));
      menu.classList.remove('hidden');
    };
    const hide = () => menu.classList.add('hidden');
    input.addEventListener('input', e => { if (e.isTrusted) show(false); });
    input.addEventListener('focus', () => show(!input.value.trim() || Construction.SPECIES.has(Construction.canonSpecies(input.value))));
    input.addEventListener('blur', () => setTimeout(hide, 150));
    const arrow = h('button', { type: 'button', class: 'combo-btn', 'aria-label': 'פתח רשימת מינים', onmousedown: e => e.preventDefault(),
      onclick: () => { if (menu.classList.contains('hidden')) { show(true); input.focus(); } else hide(); } }, '▾');
    const clear = h('button', { type: 'button', class: 'combo-btn', 'aria-label': 'נקה', onmousedown: e => e.preventDefault(),
      onclick: () => { input.value = ''; t.species = ''; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); input.focus(); show(true); } }, '✕');
    return h('div', { class: 'combo' }, h('div', { class: 'combo-row' }, input, clear, arrow), menu);
  }

  // סקר לבנייה: מה שממלאים בשטח (כמו בגיליון סקר בתבנית), ומתחת הערכים שהאקסל מחשב
  function constructionFields(t, changed, spIn) {
    const autoBox = h('div', { class: 'value-box', role: 'status' });
    const showAuto = () => {
      const c = Construction.compute(t, Construction.settingsOf(cur));
      const fmt = (v, d) => v == null ? '—' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('he-IL');
      const item = (label, v) => h('span', { class: 'auto-item' }, label + ': ', h('b', {}, v));
      autoBox.replaceChildren(...[
        h('div', { class: 'muted small' }, 'מחושב אוטומטית, כמו באקסל'),
        h('div', { class: 'auto-grid' },
          item('קוטר גזע', fmt(c.I, 1) + ' ס"מ'),
          item('ערך מין', c.L == null ? '—' : c.L),
          item('סך ערך', c.N == null ? '—' : c.N + '/20' + (c.N != null ? ' · ' + c.cat : '')),
          item('אזור שורשים מוגן', fmt(c.O, 2) + " מ'"),
          item('שווי עץ', c.P == null ? '—' : '₪' + fmt(c.P, 0))),
        (t.species || '').trim() && !c.known ? h('div', { class: 'small', style: 'color:var(--danger)' }, 'המין לא ברשימת המינים של התבנית. בחר מהרשימה כדי שיחושבו ערך מין ושווי.') : null,
        c.exempt ? h('div', { class: 'small muted' }, 'מין פטור מרישיון: סך ערך 0.') : null,
        c.palm ? h('div', { class: 'small muted' }, cur.cset && cur.cset.resExempt === false ? 'דקל: השווי לפי הגובה.' : 'דקל: פטור בתכנית בייעוד מגורים (ניתן לשנות בפרטי הסקר).') : null,
        c.P === 0 && c.N ? h('div', { class: 'small muted' }, 'שווי 0 (עץ מתחת ל-2 מ\' או קוטר קטן מהסף), ולכן אין אזור שורשים אלא אם הייעוד שימור.') : null].filter(Boolean));
      autoBox.dataset.cat = c.cat;
    };
    showAuto();
    const upd = () => { changed(); showAuto(); drawSt(); };
    const measure = ([k, label]) => field(label, h('input', { class: 'in', inputmode: 'decimal', value: t[k] == null ? '' : t[k],
      oninput: e => { t[k] = e.target.value.trim(); upd(); } }));
    const score = ([k, label]) => {
      const seg = h('div', { class: 'seg score', role: 'group', 'aria-label': label }, [0, 1, 2, 3, 4, 5].map(v =>
        h('button', { type: 'button', class: String(t[k]) === String(v) ? 'on' : '', onclick: e => {
          t[k] = String(t[k]) === String(v) ? null : v; upd();
          [...seg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget && t[k] != null));
        } }, String(v))));
      return field(label + ' (0-5)', seg);
    };
    const curTr = Construction.transplantOf(t);
    const trSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'היתכנות העתקה' }, Construction.TRANSPLANT.map(v =>
      h('button', { type: 'button', class: curTr === v ? 'on' : '', onclick: e => {
        t.transplant = Construction.transplantOf(t) === v ? '' : v; changed();
        [...trSeg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget && !!t.transplant));
      } }, v)));
    // ייעוד (סטטוס מוצע, עמודה BC באקסל): לחיצה על הנבחר מנקה. משם TREES ב-BricsCAD צובע את העץ.
    // בלי בחירה ידנית: ייעוד אוטומטי (פטור בתכנית מגורים, קוטר קטן מהסף), מסומן כ"אוטומטי" (1.81.0)
    const stSeg = h('div', { class: 'seg status-seg', role: 'group', 'aria-label': 'ייעוד' });
    const stNote = h('div', { class: 'small muted' });
    let lastEff;
    const drawSt = () => {
      const st = Construction.settingsOf(cur), eff = Construction.statusOf(t, st), auto = Construction.autoStatus(t, st), man = Construction.manualStatus(t);
      // ייעוד אוטומטי שהשתנה (למשל אחרי הקלדת קוטר): גם הוא נכתב לאקסל מיד
      if (lastEff !== undefined && lastEff !== eff) Sync.statusChanged(cur);
      lastEff = eff;
      stSeg.replaceChildren(...Construction.STATUSES.map(x => h('button', { type: 'button', class: (eff === x.key ? 'on' : '') + (eff === x.key && !man ? ' auto' : ''),
        style: `--c:${x.color};--ci:${x.ink}`, onclick: () => {
          t.status = Construction.statusOf(t, Construction.settingsOf(cur)) === x.key ? '' : x.key; t.statusAt = Date.now(); upd(); saveNow(); Sync.statusChanged(cur);
        } }, x.key)));
      stNote.replaceChildren(...(!man && auto ? ['אוטומטי: ' + auto.why + '. אפשר לבחור ייעוד אחר.']
        : man && auto && auto.status !== eff ? [h('button', { type: 'button', class: 'linkish', onclick: () => { delete t.status; t.statusAt = Date.now(); upd(); saveNow(); Sync.statusChanged(cur); } }, `חזרה לייעוד האוטומטי (${auto.status})`)] : []));
    };
    drawSt();
    // מין העץ: כשנבחר שם מהרשימה, נשמר בדיוק כמו בתבנית
    spIn.addEventListener('change', () => { const c = Construction.canonSpecies(t.species); if (c !== t.species) { t.species = c; spIn.value = c; changed(); } showAuto(); drawSt(); });
    constructionFields.refresh = showAuto;
    return h('div', { class: 'stack' },
      h('div', { class: 'grid4' }, Construction.MEASURES.map(measure)),
      h('div', { class: 'grid2 scores' }, Construction.SCORES.map(score)),
      field('היתכנות העתקה', trSeg),
      field('ייעוד (סטטוס מוצע)', h('div', { class: 'stack', style: 'gap:4px' }, cadOk() ? h('div', { class: 'row cad-row' }, stSeg, cadBtn(t)) : stSeg, stNote)),
      autoBox);
  }

  async function deleteTree() {
    const t = treeById(curTreeId);
    if (!t) return;
    if (!confirm(`למחוק את עץ ${t.num || ''}${t.photos.length ? ' ואת ' + t.photos.length + ' התמונות שלו' : ''}?`)) return;
    const sorted = Core.sortTrees(cur.trees), idx = sorted.indexOf(t);
    for (const p of t.photos) await DB.deletePhoto(p.id);
    cur.trees = cur.trees.filter(x => x !== t);
    curTreeId = neighborTree(sorted, idx);
    history.replaceState(null, '', `#/s/${cur.id}/trees` + (curTreeId ? `/t/${encodeURIComponent(curTreeId)}` : ''));
    await saveNow();
    renderTreeList();
    renderEditor();
  }

  // חלון קטן עם מקלדת מספרים. מחזיר מספר, או null אם דילגו
  function askNumber(title, sub) {
    return new Promise(resolve => {
      const inp = h('input', { class: 'in', type: 'number', inputmode: 'numeric', min: 0, style: 'font-size:28px;text-align:center' });
      const close = v => { ov.remove(); resolve(v); };
      const ok = () => { const v = inp.value.trim(); if (v !== '' && !isNaN(+v)) close(Number(v)); else inp.focus(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
      const ov = h('div', { class: 'modal' },
        h('div', { class: 'card stack', style: 'max-width:360px;width:90%' },
          h('h2', { style: 'margin:0;font-size:22px' }, title),
          sub ? h('div', { class: 'muted small' }, sub) : null,
          inp,
          h('div', { class: 'row', style: 'justify-content:space-between' },
            h('button', { class: 'btn', onclick: () => close(null) }, 'אחר כך'),
            h('button', { class: 'btn primary big', onclick: ok }, 'שמור'))));
      document.body.append(ov);
      setTimeout(() => inp.focus(), 50);
    });
  }

  // ---------- פרטי אורנים (1.116, ori) ----------
  // כשמין העץ הוא אורן (בירושלים): חלון שבו לכל אורן בשורה מיקום, גובה, קוטר לכל גזע ונ"צ (סמן על תצלום אוויר).
  // ההערות של העץ נשארות נפרדות. מזה יוצא "ריכוז אורנים" באקסל, בנוסף לדוח הרגיל
  const newPine = () => ({ id: uid(), loc: '', h: '', trunks: [''] });
  const pineNum = v => { const x = String(v == null ? '' : v).replace(',', '.').trim(); return x === '' || isNaN(+x) ? '' : +x; };
  // משנה את מספר האורנים בשורה (גם מהדיבור). t.pines נשאר מספר, לעמודה J באקסל (לא מודפסת)
  function setPineCount(t, n) {
    n = Math.max(0, Math.round(+n || 0));
    const list = Array.isArray(t.pineList) ? t.pineList : [];
    while (list.length < n) list.push(newPine());
    while (list.length > n) list.pop();
    t.pineList = list;
    t.pines = n || null;
  }
  function pineSummary(t) {
    const list = t.pineList || [];
    if (!list.length) return Core.pineCount(t) ? `${Core.pineCount(t)} אורנים, בלי פרטים` : 'אין פרטי אורנים';
    const miss = list.filter(p => Core.pineMissing(p).length).length;
    return `${list.length === 1 ? 'אורן אחד' : list.length + ' אורנים'}` + (miss ? ` · חסרים פרטים ב-${miss}` : ' · הכול מלא');
  }
  function toItm(lat, lon) {
    if (!window.proj4) return null;
    const p = window.proj4('WGS84', ITM, [lon, lat]);
    return { x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10 };
  }
  async function setPinePos(p, lat, lon, src) {
    await loadProj4().catch(() => {});
    p.lat = +lat.toFixed(7); p.lon = +lon.toFixed(7); p.src = src;
    const i = toItm(lat, lon);
    if (i) { p.itmX = i.x; p.itmY = i.y; } else { delete p.itmX; delete p.itmY; }
  }
  const gmapsUrl = (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${(+lat).toFixed(6)},${(+lon).toFixed(6)}`;
  // מיקום מה-GPS המשותף (js/geo.js): מיידי כשה-GPS חם ומדויק, אחרת עד כמה שניות. מחזיר בצורה של GeolocationPosition
  async function myPos(o) {
    if (!window.Geo) return null;
    const b = await Geo.get(Object.assign({ good: 8, ok: 20, settle: 4000, timeout: 20000 }, o || {}));
    return b ? { coords: { latitude: b.lat, longitude: b.lon, accuracy: b.acc }, timestamp: b.t } : null;
  }

  // (1.151) המיקום שלי במפת סימון: נקודה כחולה + עיגול דיוק + אלומה לכיוון שאני מסתכל (מצפן, ובלי מצפן כיוון ההליכה),
  // וכפתור ◎ למרכז את המפה אליי. המצפן מתחיל מיד (באייפון צריך אישור בתוך הלחיצה), המפה מתחברת אחר כך עם attach
  function liveMe() {
    let map = null, dot = null, acc = null, pos = null, compass = null, wid = null, onOrient = null, raf = 0;
    const st = { follow: false };
    const hd = () => compass != null ? compass : pos && pos.hd != null && pos.spd > 0.6 ? pos.hd : null;
    const html = () => '<div class="me-rot"><svg viewBox="-60 -60 120 120" width="120" height="120">'
      + (hd() != null ? '<defs><radialGradient id="meG" r="1" cx="0" cy="0" gradientUnits="userSpaceOnUse" gradientTransform="scale(58)"><stop offset="0" stop-color="#1a73e8" stop-opacity=".65"/><stop offset="1" stop-color="#1a73e8" stop-opacity=".05"/></radialGradient></defs><path d="M0 0 L-28 -49 A56 56 0 0 1 28 -49 Z" fill="url(#meG)"/>' : '')
      + '<circle r="9" fill="#1a73e8" stroke="#fff" stroke-width="3"/></svg></div>';
    const draw = () => {
      if (!map || !pos) return;
      const ll = [pos.lat, pos.lon];
      if (!dot) {
        acc = L.circle(ll, { radius: pos.acc || 0, color: '#1a73e8', weight: 1, fillOpacity: .1, interactive: false }).addTo(map);
        dot = L.marker(ll, { interactive: false, keyboard: false, zIndexOffset: 500,
          icon: L.divIcon({ className: 'me-pin', iconSize: [120, 120], iconAnchor: [60, 60], html: html() }) }).addTo(map);
      } else { dot.setLatLng(ll); acc.setLatLng(ll).setRadius(pos.acc || 0); }
      const el = dot.getElement(), r = el && el.querySelector('.me-rot');
      if (r) {
        const cone = hd() != null;
        if (cone !== !!r.querySelector('path')) r.outerHTML = html();
        const r2 = el.querySelector('.me-rot'); if (r2) r2.style.transform = `rotate(${hd() || 0}deg)`;
      }
    };
    const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
    onOrient = e => {
      let h0 = null;
      if (e.webkitCompassHeading != null) h0 = e.webkitCompassHeading;
      else if (e.absolute && e.alpha != null) h0 = 360 - e.alpha;
      if (h0 == null) return;
      const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      h0 = (h0 + so + 360) % 360;
      if (compass != null && Math.abs(((h0 - compass + 540) % 360) - 180) < 2) return;
      compass = h0; redraw();
    };
    const add = () => {
      if (!onOrient) return;
      if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient);
      else window.addEventListener('deviceorientation', onOrient);
    };
    const D = window.DeviceOrientationEvent;
    try { if (D && typeof D.requestPermission === 'function') D.requestPermission().catch(() => null).then(add); else add(); } catch (_) { add(); }
    // GPS משותף: אם הוא כבר חם, הנקודה מופיעה מיד
    const key = {};
    const onFix = f => {
      if (!f) return;
      pos = f;
      if (st.follow && map) { st.follow = false; map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 19)); }
      redraw();
    };
    if (window.Geo) { pos = Geo.last(15000); wid = Geo.on(onFix); Geo.hold(key); }
    return {
      get pos() { return pos; },
      follow() { st.follow = true; },
      attach(m) {
        map = m;
        const Btn = L.Control.extend({ options: { position: 'topleft' }, onAdd: () => {
          const b = L.DomUtil.create('button', 'wl-mebtn');
          b.type = 'button'; b.title = 'המיקום שלי'; b.setAttribute('aria-label', 'המיקום שלי'); b.textContent = '◎';
          L.DomEvent.disableClickPropagation(b);
          b.onclick = () => { if (pos) map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 19)); else { st.follow = true; toast('מחפש את המיקום שלך…', 2000); } };
          return b;
        } });
        new Btn().addTo(map);
        draw();
      },
      stop() {
        if (wid) { wid(); Geo.release(key); } wid = null;
        if (onOrient) { window.removeEventListener('deviceorientationabsolute', onOrient); window.removeEventListener('deviceorientation', onOrient); onOrient = null; }
        if (raf) cancelAnimationFrame(raf); map = null;
      },
    };
  }

  // מפה עם סמן שגוררים בדיוק אל העץ (גם כשעומדים קצת רחוק). נגיעה במפה מעבירה את הסמן לשם. מחזיר [lat, lon] או null
  async function pickOnMap({ start, title, others }) {
    if (!navigator.onLine) { toast('אין קליטה: המפה צריכה אינטרנט', 3000); return null; }
    const me = liveMe(); // מתחיל כבר עכשיו, בתוך הלחיצה (אישור מצפן באייפון)
    try { await loadLeaflet(); } catch (e) { me.stop(); toast(e.message, 3000); return null; }
    let at = start;
    // בלי נקודת התחלה: המיקום שלי עכשיו. לא מחכים ל-GPS מדויק כדי לפתוח את המפה (עד 3 שניות, אחרת המיקום האחרון שנשמר),
    // והמפה עוברת אליי כשמגיעה מדידה
    if (!at) {
      const p = me.pos || (window.Geo && (await Geo.get({ good: 30, ok: 150, settle: 1500, timeout: 3000 }) || Geo.lastSaved()));
      at = p ? [p.lat, p.lon] : [31.7683, 35.2137];
      if (!me.pos) me.follow();
    }
    const L = window.L;
    const mapEl = h('div', { class: 'map-box' });
    const info = h('div', { class: 'small' });
    let close;
    const ov = h('div', { class: 'annot map-ov' },
      h('div', { class: 'annot-bar' },
        h('span', { class: 'sp', style: 'font-weight:600' }, title),
        h('button', { class: 'txt', onclick: () => close() }, 'ביטול'),
        h('button', { class: 'txt', onclick: async () => {
          const p = await myPos({ good: 10, ok: 30, settle: 2500 });
          if (!p) return toast('לא התקבל מיקום מה-GPS', 2500);
          const ll = [p.coords.latitude, p.coords.longitude];
          mk.setLatLng(ll); map.setView(ll, Math.max(map.getZoom(), 19)); upd();
        } }, '📍 אני כאן'),
        h('button', { class: 'txt save', onclick: () => { const c = mk.getLatLng(); close([c.lat, c.lng]); } }, 'שמור מיקום')),
      h('div', { class: 'annot-stage', style: 'position:relative;padding:0' }, mapEl),
      h('div', { class: 'map-info' }, info));
    document.body.append(ov);
    const map = L.map(mapEl, { zoomControl: true, attributionControl: true, maxZoom: 22 }).setView(at, 20);
    const base = {};
    for (const [name, [url, o]] of Object.entries(LAYERS)) base[name] = tileLayer(url, o);
    const pref = await DB.getKV('mapLayer', 'גוגל – לוויין');
    (base[pref] || base['גוגל – לוויין']).addTo(map);
    L.control.layers(base, null, { position: 'topleft', collapsed: false }).addTo(map);
    map.on('baselayerchange', e => DB.setKV('mapLayer', e.name));
    for (const o of others || []) L.circleMarker([o.lat, o.lon], { radius: 6, color: '#fff', weight: 2, fillColor: o.color || '#2e7d32', fillOpacity: 1 })
      .bindTooltip(o.label, { permanent: true, direction: 'top', offset: [0, -6] }).addTo(map);
    const pin = L.divIcon({ className: 'pine-pin', iconSize: [36, 48], iconAnchor: [18, 46],
      html: '<svg viewBox="0 0 36 48" width="36" height="48"><path d="M18 47C18 47 33 29 33 17A15 15 0 0 0 3 17C3 29 18 47 18 47Z" fill="#e53935" stroke="#fff" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="#fff"/></svg>' });
    const mk = L.marker(at, { draggable: true, icon: pin, autoPan: true, zIndexOffset: 1000 }).addTo(map);
    const upd = () => {
      const c = mk.getLatLng(), i = toItm(c.lat, c.lng);
      info.textContent = 'גרור את הסמן האדום בדיוק אל העץ (או גע במפה במקום העץ). הנקודה הכחולה = אתה, האלומה = לאן אתה מסתכל. '
        + (i ? `רשת ישראל: ${Math.round(i.x)} / ${Math.round(i.y)} · ` : '') + `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`;
    };
    mk.on('drag dragend', upd);
    map.on('click', e => { mk.setLatLng(e.latlng); upd(); });
    me.attach(map);
    upd();
    setTimeout(() => map.invalidateSize(), 50);
    const res = await new Promise(r => { close = r; });
    me.stop(); map.remove(); ov.remove();
    return res || null;
  }

  // החלון: לפי מספר האורנים בשורה. "אורנים" (רבים) או כמה מינים: קודם שואל כמה. onChange נקרא בכל שינוי
  async function openPines(t, onChange) {
    if (!(t.pineList || []).length) {
      let n = Core.pineCount(t); // סקר ישן: הכמות שנרשמה
      if (n == null) {
        if (Core.pinePlural(t.species)) {
          n = await askNumber('כמה עצי אורן יש בשורה?', `במין העץ "${(t.species || '').trim()}" זוהו אורנים`);
          if (n == null || n < 1) return;
        } else n = 1;
      }
      setPineCount(t, n);
      onChange();
    }
    await loadProj4().catch(() => {});
    const list = h('div', { class: 'stack pine-list' });
    const countEl = h('b', { style: 'font-size:22px;min-width:2ch;text-align:center' });
    // מיקומים שכבר נכתבו בסקר הזה, לבחירה מהירה
    const locs = () => [...new Set(cur.trees.flatMap(x => (x.pineList || []).map(p => (p.loc || '').trim())).filter(Boolean))].slice(0, 10);
    const numIn = (p, k, ph) => h('input', { class: 'in', type: 'text', inputmode: 'decimal', placeholder: ph, value: p[k] == null ? '' : p[k], style: 'width:100%',
      oninput: e => { p[k] = pineNum(e.target.value); onChange(); } });
    const card = (p, i) => {
      const missEl = h('span', { class: 'small', style: 'color:var(--danger)' });
      const showMiss = () => { const m = Core.pineMissing(p); missEl.textContent = m.length ? 'חסר: ' + m.join(', ') : ''; };
      const ch = () => { onChange(); showMiss(); };
      const locIn = h('input', { class: 'in', value: p.loc || '', placeholder: 'למשל: בחצר האחורית, ליד השער', oninput: e => { p.loc = e.target.value; ch(); } });
      const chips = h('div', { class: 'chips' }, ...locs().filter(l => l !== (p.loc || '').trim()).map(l => h('button', { class: 'chip', type: 'button', onclick: () => { p.loc = l; locIn.value = l; ch(); } }, l)));
      const trunks = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
      const drawTrunks = () => {
        if (!(p.trunks || []).length) p.trunks = [''];
        trunks.replaceChildren(...p.trunks.map((v, j) => h('span', { class: 'row', style: 'gap:2px;align-items:center' },
          h('input', { class: 'in', type: 'text', inputmode: 'decimal', value: v == null ? '' : v, placeholder: p.trunks.length > 1 ? `גזע ${j + 1}` : 'ס"מ', style: 'width:128px', // (1.205) רחב מספיק ל-3-4 ספרות גם כשה-X מוצג
            oninput: e => { p.trunks[j] = pineNum(e.target.value); ch(); } }),
          p.trunks.length > 1 ? h('button', { class: 'icon-btn', type: 'button', title: 'הסר גזע', style: 'font-size:22px', onclick: () => { p.trunks.splice(j, 1); drawTrunks(); ch(); } }, '×') : null)),
          h('button', { class: 'btn small', type: 'button', onclick: () => { p.trunks.push(''); drawTrunks(); ch(); const ins = trunks.querySelectorAll('input'); ins[ins.length - 1].focus(); } }, icon('plus'), 'גזע נוסף'));
      };
      drawTrunks();
      const posEl = h('div', { class: 'small' });
      const drawPos = () => {
        const has = p.lat != null;
        posEl.replaceChildren(...(has ? [
          h('span', {}, (p.itmX != null ? `רשת ישראל: ${Math.round(p.itmX)} / ${Math.round(p.itmY)} · ` : '') + `גוגל: ${p.lat.toFixed(6)}, ${p.lon.toFixed(6)} `),
          h('a', { href: gmapsUrl(p.lat, p.lon), target: '_blank', rel: 'noopener' }, 'פתח בגוגל מפות')] : [h('span', { class: 'muted' }, 'אין נ"צ לאורן')]));
      };
      drawPos();
      const others = () => cur.trees.flatMap(x => (x.pineList || []).map((q, k) => ({ q, label: `${x.num || ''}${(x.pineList || []).length > 1 ? '/' + (k + 1) : ''}` })))
        .filter(o => o.q !== p && o.q.lat != null).map(o => ({ lat: o.q.lat, lon: o.q.lon, label: 'אורן ' + o.label, color: '#1b5e20' }))
        .concat(cur.trees.filter(x => x.lat != null && !(x.pineList || []).length).map(x => ({ lat: x.lat, lon: x.lon, label: 'עץ ' + (x.num || ''), color: '#607d8b' })));
      const gpsBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
        gpsBtn.disabled = true; gpsBtn.lastChild.textContent = 'מאתר…';
        const r = await myPos({ onProgress: b => { gpsBtn.lastChild.textContent = `מאתר… ±${Math.round(b.acc)}מ'`; } });
        gpsBtn.disabled = false; gpsBtn.lastChild.textContent = 'נ"צ כאן';
        if (!r) return toast('לא התקבל מיקום מה-GPS', 2500);
        await setPinePos(p, r.coords.latitude, r.coords.longitude, 'gps'); p.acc = Math.round(r.coords.accuracy);
        drawPos(); ch(); toast(`נ"צ נשמר (±${p.acc} מ'). אפשר לדייק בתצ"א`, 2500);
      } }, icon('pin'), h('span', {}, 'נ"צ כאן'));
      const mapBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
        const first = cur.trees.flatMap(x => x.pineList || []).find(q => q.lat != null);
        const start = p.lat != null ? [p.lat, p.lon] : t.lat != null ? [t.lat, t.lon] : first ? [first.lat, first.lon] : null;
        const ll = await pickOnMap({ start, title: `אורן ${i + 1}${t.num ? ' בעץ ' + t.num : ''}`, others: others() });
        if (!ll) return;
        await setPinePos(p, ll[0], ll[1], 'map'); delete p.acc;
        drawPos(); ch();
      } }, '🗺 סמן על תצ"א');
      const del = (t.pineList || []).length > 1
        ? h('button', { class: 'btn small danger', type: 'button', onclick: () => {
          if ((p.loc || p.h !== '' || p.lat != null) && !confirm(`למחוק את אורן ${i + 1} ואת הפרטים שלו?`)) return;
          t.pineList.splice(t.pineList.indexOf(p), 1); t.pines = t.pineList.length || null; onChange(); draw();
        } }, icon('trash'), 'מחק אורן') : null;
      // (1.161) שכפול: אורן חדש מיד אחרי זה, עם אותו מיקום, גובה וקטרי גזעים (בלי נ"צ)
      const dup = h('button', { class: 'btn small', type: 'button', title: 'אורן חדש עם אותם פרטים, בלי נ"צ', onclick: () => {
        const k = t.pineList.indexOf(p) + 1;
        t.pineList.splice(k, 0, Object.assign(newPine(), { loc: p.loc || '', h: p.h == null ? '' : p.h, trunks: (p.trunks || ['']).slice() }));
        t.pines = t.pineList.length; onChange(); draw();
        const c = list.children[k]; if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
        toast(`נוצר אורן ${k + 1} עם אותם פרטים. צריך לסמן לו נ"צ`, 2500);
      } }, '⧉ שכפל אורן');
      showMiss();
      return h('div', { class: 'card stack pine-card' },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px' }, h('b', { style: 'font-size:18px' }, `🌲 אורן ${i + 1}`), missEl,
          h('span', { class: 'row', style: 'gap:6px' }, dup, del)),
        field('מיקום', locIn), chips,
        field('גובה (מ\')', numIn(p, 'h', 'מטר')),
        field('קוטר גזע (ס"מ), לכל גזע בנפרד', trunks),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, gpsBtn, mapBtn), posEl);
    };
    const draw = () => {
      countEl.textContent = t.pineList.length;
      list.replaceChildren(...t.pineList.map(card));
    };
    let done;
    const ov = h('div', { class: 'modal', style: 'align-items:stretch' },
      h('div', { class: 'card stack', style: 'max-width:640px;width:100%;margin:auto' },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px' },
          h('h2', { style: 'margin:0;font-size:21px' }, `פרטי אורנים${t.num ? ' · עץ ' + t.num : ''}`),
          h('div', { class: 'row', style: 'gap:6px;align-items:center' }, h('span', { class: 'small' }, 'מספר אורנים:'),
            h('button', { class: 'btn', type: 'button', 'aria-label': 'פחות אורנים', onclick: () => {
              if (t.pineList.length <= 1) return;
              const last = t.pineList[t.pineList.length - 1];
              if ((last.loc || last.h !== '' || last.lat != null) && !confirm(`לאורן ${t.pineList.length} יש פרטים. למחוק אותו?`)) return;
              setPineCount(t, t.pineList.length - 1); onChange(); draw();
            } }, '−'), countEl,
            h('button', { class: 'btn', type: 'button', 'aria-label': 'עוד אורן', onclick: () => { setPineCount(t, t.pineList.length + 1); onChange(); draw(); list.lastChild.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, '+'))),
        h('div', { class: 'muted small' }, `מין העץ: ${(t.species || '').trim()}. הפרטים כאן נכנסים לריכוז האורנים בלבד, וההערות של העץ נשארות כמו שהן.`),
        list,
        h('div', { class: 'row', style: 'justify-content:flex-end' }, h('button', { class: 'btn primary big', onclick: () => done() }, 'סיום'))));
    draw();
    document.body.append(ov);
    await new Promise(r => { done = r; });
    ov.remove();
    onChange();
  }

  // ---------- GPS ----------
  // (1.158) כפתור הנ"צ שומר מיד ואז משפר: "נ"צ ✓ ±4מ'" מופיע ברגע שיש מיקום טוב, וכמה שניות אחר כך ממשיך למצע מדידות
  // כל עוד עומדים במקום. מתחת לכפתורים: מצב ה-GPS עכשיו (כמה הוא מדויק), כדי לדעת מתי ללחוץ
  function gpsLiveText() {
    if (!window.Geo) return null;
    const f = Geo.last(30000);
    if (Geo.error && Geo.error.code === 1) return ['bad', 'אין הרשאת מיקום'];
    if (!f || !Geo.running) return Geo.running ? ['wait', 'GPS מתאפס…'] : null;
    const a = Math.round(f.acc);
    return [a <= 6 ? 'good' : a <= 15 ? 'mid' : 'bad', `GPS ±${a} מ'`];
  }
  function drawGpsLive() {
    const el = $('#gpsLive');
    if (!el) return;
    const v = gpsLiveText();
    el.hidden = !v;
    if (v) { el.className = 'gps-live ' + v[0]; el.textContent = v[1]; }
  }
  if (window.Geo) {
    let lastDraw = 0;
    Geo.on(() => { if (Date.now() - lastDraw > 700) { lastDraw = Date.now(); drawGpsLive(); } });
    setInterval(drawGpsLive, 4000); // מדידה שהתיישנה (אין קליטה) מתעדכנת גם בלי מדידה חדשה
  }
  function renderGps(t, box) {
    box = box || $('#gpsBox');
    if (!box || t.id !== curTreeId) return;
    const has = t.lat != null;
    const label = t._gpsBusy ? (t._gpsAcc != null ? `מאתר… ±${Math.round(t._gpsAcc)}מ'` : 'מאתר…')
      : has ? `נ"צ ✓${t.acc != null ? ` ±${Math.round(t.acc)}מ'` : t.gpsSrc === 'map' ? ' (מפה)' : ''}${t._gpsRefine ? ' · משפר…' : ''}` : 'נ"צ';
    // נ"צ נלקח רק בלחיצה. כשיש כבר נ"צ, לחיצה שואלת אם לעדכן
    box.replaceChildren(
      h('button', { class: 'btn big' + (has ? ' ok' : ''), disabled: t._gpsBusy ? '' : null, onclick: () => {
        if (has && !t._gpsRefine && !confirm(`לעץ כבר יש נ"צ (${t.lat.toFixed(5)}, ${t.lon.toFixed(5)}). לעדכן למיקום הנוכחי?`)) return;
        captureGps(t);
      } }, icon('pin'), label),
      h('button', { class: 'btn big', disabled: t._gpsBusy ? '' : null, onclick: () => refineOnMap(t) }, has ? '🗺 דייק במפה' : '🗺 סמן במפה'),
      h('span', { id: 'gpsLive', class: 'gps-live', hidden: '' }));
    drawGpsLive();
  }

  // GPS "חם" (1.159: כבר מפתיחת האפליקציה, לא רק כשסקר פתוח): כל עוד האפליקציה על המסך המכשיר כבר מאתר ברקע (js/geo.js),
  // כך שגם הנ"צ של העץ הראשון לא מחכה שה-GPS יידלק ויתאפס. כשהמסך כבה הדפדפן עוצר את ה-GPS, וברגע שהמסך נדלק הוא חוזר מיד.
  // רק אם כבר אישרו מיקום: לא מקפיצים בקשת הרשאה רק מפתיחת האפליקציה
  const GPS_KEY = 'app';
  async function gpsWarm() {
    if (window.Geo && (await Geo.permission()) === 'granted') Geo.hold(GPS_KEY);
  }
  gpsWarm();

  // נ"צ לעץ. שלב 1: מיקום מהיר (מדידות מ-3 השניות האחרונות של ה-GPS החם): נשמר מיד כשיש עד 12 מ', אחרי 3 שניות עד 25 מ',
  // ואחרי 30 שניות מה שיש. שלב 2 (משפר, 1.159: מדידה ארוכה): עד 30 שניות נוספות ממצעים מדידות חדשות כל עוד לא זזים מהמקום ולא לחצו נ"צ לעץ אחר,
  // ומעדכנים את העץ כשהדיוק משתפר. מי שנשאר לעמוד ליד העץ מקבל מיצוע ארוך ומדויק יותר, ומי שממשיך ללכת לא מחכה לכלום
  let gpsRefining = null;
  async function captureGps(t, quiet) {
    if (!navigator.geolocation || !window.Geo) { toast('אין GPS בדפדפן הזה'); return; }
    if (gpsRefining) gpsRefining(); // לחיצה חדשה (גם באותו עץ) עוצרת את השיפור הקודם
    const sv = cur; // הסקר של העץ (אם בינתיים עברו לסקר אחר, הנ"צ נשמר בכל זאת בסקר הנכון)
    const save = b => {
      t.lat = b.lat; t.lon = b.lon; t.acc = Math.round(b.acc * 10) / 10; t.gpsTime = b.t; delete t.gpsSrc;
      if (cur === sv) { saveSoon(); refreshRow(t); } else if (sv && sv.trees.includes(t)) DB.putSurvey(sv).catch(saveFailed);
    };
    t._gpsBusy = true; delete t._gpsAcc; renderGps(t);
    const b = await Geo.get({ fresh: 3000, good: 12, ok: 25, settle: 3000, timeout: 30000,
      onProgress: p => { if (t._gpsBusy && t._gpsAcc !== p.acc) { t._gpsAcc = p.acc; renderGps(t); } } });
    t._gpsBusy = false; delete t._gpsAcc;
    gpsWarm(!!cur); // אחרי אישור ההרשאה בלחיצה הראשונה: מכאן ה-GPS נשאר חם
    if (!b) {
      renderGps(t);
      const denied = Geo.error && Geo.error.code === 1;
      if (!quiet || denied) toast(denied ? 'צריך לאשר גישה למיקום (מיקום מדויק) לדפדפן' : 'לא הצלחתי לקבל מיקום. נסה שוב בשטח פתוח, או סמן במפה.', 4000);
      return;
    }
    save(b);
    if (b.acc > 25) toast(`הנ"צ נשמר בדיוק נמוך (±${Math.round(b.acc)} מ'). אפשר לדייק במפה`, 3500);
    // שלב 2: שיפור
    const anchor = { lat: b.lat, lon: b.lon };
    const pool = Geo.recent(3000).filter(f => Geo.dist(f, anchor) <= Math.max(8, 2 * f.acc));
    let n = pool.length, stopT = 0, off = null;
    const stop = () => {
      if (gpsRefining !== stop) return;
      gpsRefining = null; if (off) off(); clearTimeout(stopT); Geo.release(stop);
      delete t._gpsRefine; renderGps(t);
    };
    gpsRefining = stop; t._gpsRefine = true; Geo.hold(stop); renderGps(t);
    off = Geo.on(f => {
      if (!f) return;
      // זזו מהמקום (הולכים לעץ הבא): עוצרים, הנ"צ שכבר נשמר נשאר
      if ((f.spd != null && f.spd > 0.8) || Geo.dist(f, anchor) > Math.max(8, 2 * f.acc, 2 * b.acc)) return stop();
      if (t.gpsSrc === 'map' || t.lat == null) return stop(); // בינתיים סימנו במפה או מחקו
      pool.push(f); n++;
      const nb = Geo.blend(pool);
      if (nb && (nb.acc < t.acc || nb.n > 1)) save(nb);
      renderGps(t);
    });
    stopT = setTimeout(stop, 30000);
  }

  // ---------- תמונות ----------
  let pickTarget = null;
  function pickPhoto(inputId) {
    pickTarget = curTreeId;
    const inp = $('#' + inputId);
    inp.value = '';
    inp.click();
  }
  // שומרת תמונה אחת לעץ: (סימון אם ביקשו) -> טאבלט -> רישום בסקר. מחזירה false אם לא נשמרה,
  // 'cancel' אם במסך הסימון לחצו ביטול, ו-'retake' אם בחרו לצלם שוב (רק כשמגיעים מהמצלמה של האפליקציה)
  // background: מחזירה מיד אחרי ההחלטה במסך הסימון, והשמירה ממשיכה ברקע (המצלמה נסגרת בלי לחכות)
  // cam (מהמצלמה של האפליקציה): { better } הצילום האיכותי שעוד בדרך (file הוא הפריים מהווידאו), more: כפתור "שמור וצלם עוד".
  // מחזירה 'more' כשבחרו "שמור וצלם עוד"
  async function addPhoto(t, file, annotate, canRetake, background, cam) {
    cam = cam || {};
    // ההקטנה רצה במקביל למסך הסימון, שנפתח מיד על התמונה המקורית.
    // כשהצילום האיכותי עוד בדרך, מקטינים את מה שמוצג בעורך בסוף (או את הצילום האיכותי ברגע שהוחלף בעורך)
    let processing = null;
    const process = src => { processing = processImage(src); processing.catch(() => {}); };
    if (!cam.better || !annotate) process(file);
    let strokes = [];
    if (annotate) {
      // שמור: עם הסימונים אם ציירו, בלי אם לא. ביטול: התמונה לא נשמרת
      try {
        strokes = await Annotate.open(file, [], { saveLabel: 'שמור', cancelLabel: 'ביטול', retakeLabel: canRetake ? 'צלם שוב' : '',
          moreLabel: cam.more ? 'שמור וצלם עוד' : '', upgrade: cam.better, onImage: process });
      }
      catch (err) { console.error(err); strokes = []; }
      if (strokes === 'retake') return 'retake';
      if (!strokes) return 'cancel';
    }
    if (!processing) process(file);
    const more = !!strokes.more;
    strokes = strokes.slice();
    const saving = savePhoto(t, processing, strokes);
    return background ? (more ? 'more' : true) : saving;
  }
  // השמירות בתור אחת אחרי השנייה, כדי שבכמה תמונות ברצף רק הראשונה תיכנס לדוח
  let photoSaveChain = Promise.resolve();
  function savePhoto(t, processing, strokes) {
    const sv = cur; // הסקר של העץ, כפי שהיה בזמן הצילום
    const run = photoSaveChain.then(() => savePhotoNow(t, processing, strokes, sv));
    photoSaveChain = run.catch(() => {});
    return run;
  }
  async function savePhotoNow(t, processing, strokes, sv) {
    try {
      const p = await processing;
      let rec = { id: p.id, blob: p.blob, thumb: p.thumb, w: p.w, h: p.h };
      if (strokes.length) rec = await applyStrokes(rec, p.blob, strokes);
      await DB.putPhoto(rec);
      // בעץ מפוצל: התמונה עוברת למספר הראשון שעוד אין לו תמונה
      let sub = null;
      if (Core.splitActive(t)) {
        const nums = Core.expandNum(t.num);
        sub = nums.find(n => !t.photos.some(x => Core.photoSub(t, x) === n)) || nums[0];
      }
      const np = { id: p.id, w: p.w, h: p.h, sub, inReport: false, note: '', taken: Date.now() };
      // הראשונה בקבוצה נכנסת לדוח, השאר לא (אפשר לשנות)
      // תמונה חדשה בעץ שיש בו רק תמונות מהסקר הקודם: החדשה נכנסת לדוח במקומן
      const group = t.photos.filter(x => Core.groupKey(t, x) === Core.groupKey(t, np));
      np.inReport = !group.some(x => !x.fromOld);
      if (np.inReport) group.forEach(x => { x.inReport = false; });
      t.photos.push(np);
      // כל תמונה נרשמת בסקר מיד, גם אם האפליקציה תיסגר באמצע. השמירה ממשיכה ברקע אחרי שהמצלמה נסגרת, אז אם בינתיים
      // יצאו מהסקר (לדף הראשי או לסקר אחר), שומרים את הסקר של העץ ולא את מה שפתוח עכשיו (אחרת התמונה הייתה הולכת לאיבוד)
      if (!sv || cur === sv) await saveNow();
      else { await DB.putSurvey(sv); Sync.kick(true); return true; }
      refreshRow(t);
      if (t.id === curTreeId) renderPhotos();
      Sync.kick(true);
      return true;
    } catch (err) {
      console.error(err);
      toast('לא הצלחתי לשמור את התמונה: ' + err.message);
      return false;
    }
  }

  // "צלם": המצלמה של האפליקציה (מהירה). עם סימון: לחיצה מצלמת ועוברת ישר לסימון, ומשם שומרים או מצלמים שוב.
  // בלי סימון (סקר לבנייה): התמונה במסך מלא עם "החלף תמונה" / "סיום". בשני המקרים השמירה ממשיכה ברקע אחרי שהמצלמה נסגרת.
  // אם אין גישה — אפליקציית המצלמה של המכשיר
  async function takePhotos() {
    const t = treeById(curTreeId);
    if (!t) return;
    if (await DB.getKV('inAppCamera', true)) {
      // בסקר לבנייה לא צריך מסך סימון אחרי הצילום
      const annotate = !Construction.isConstruction(cur) && await DB.getKV('annotateAfter', true);
      try {
        // עם סימון: העורך נפתח מיד על הפריים של רגע הלחיצה, ו"שמור וצלם עוד" חוזר למצלמה לתמונה נוספת לאותו עץ
        // (הראשונה נשארת בדוח, כמו בכל תמונה נוספת)
        await Camera.open(async (blob, extra) => {
          const r = await addPhoto(t, blob, annotate, annotate, true, Object.assign({ more: true }, extra));
          return r === true ? 'close' : r === 'more' ? true : r;
        }, { title: `עץ ${t.num || ''} ${t.species || ''}`.trim(), doneLabel: 'סגור', review: !annotate, instant: annotate, fast: await DB.getKV('camFast', true), maxSide: await DB.getKV('photoMax', 2000), onError: m => toast(m, 2500) });
        return;
      } catch (e) {
        toast('המצלמה של האפליקציה לא זמינה (' + e.message + '), פותח את מצלמת המכשיר', 3000);
      }
    }
    pickPhoto('camInput');
  }

  // ---------- מצב דיבור (סקר בטיחות) ----------
  // המצלמה פתוחה והאפליקציה מקשיבה: "עץ 1, אשל, הפחתת משקלים" יוצר/מעדכן את העץ ולוקח נ"צ (js/voice.js).
  // הצילום רק בלחיצה (ori: צילום אוטומטי לא יצא טוב), ואחריו מסך הסימון כמו במצלמה הרגילה.
  // זו תוספת בלבד: כל מה שנשמר כאן הוא אותו עץ רגיל, ואפשר לתקן אותו אחר כך במסך העץ
  async function voiceMode() {
    const geminiKey = (await DB.getKV('geminiKey', '')).trim();
    if (!geminiKey && !Voice.supported()) { toast('זיהוי דיבור לא נתמך בדפדפן הזה (צריך Chrome, או מפתח Gemini בהגדרות)', 4000); return; }
    await saveNow();
    refreshSuggestions();
    const undo = []; // { t, created, before, photos }
    let askPinesFor = null;
    const label = t => t.num ? 'עץ ' + t.num : Core.isOk(t) ? 'עץ תקין' : 'עץ';
    const pinesOf = t => Core.pineCount(t);
    const card = t => [label(t) + (t.species ? ' · ' + t.species : ''), t.notes || '',
      [t.urgency ? 'דחיפות ' + t.urgency : '', pinesOf(t) != null ? pinesOf(t) + ' אורנים' : '', t.lat != null ? 'נ"צ ✓' : '', t.photos.length ? '📷 ' + t.photos.length : ''].filter(Boolean).join(' · ')].filter(Boolean);
    const newTree = num => {
      const t = { id: uid(), num, species: '', notes: '', urgency: '', pines: null, split: false, photos: [], created: Date.now() };
      defaultUrgency(t);
      cur.trees.push(t);
      return t;
    };
    const findTree = num => cur.trees.find(x => String(x.num || '').replace(/\s/g, '') === num);
    const refresh = () => { renderTreeList(); renderEditor(); };
    const before = t => ({ species: t.species, notes: t.notes, urgency: t.urgency, urgencyAuto: t.urgencyAuto, pines: t.pines, pineList: t.pineList ? JSON.parse(JSON.stringify(t.pineList)) : undefined, split: t.split });
    const start = (t, created) => {
      const u = { t, created, before: before(t), photos: [] };
      undo.push(u);
      curTreeId = t.id;
      return u;
    };
    // נ"צ לא נלקח אוטומטית במצב דיבור (ori), רק בכפתור במסך העץ
    const afterNew = () => {};
    const ask = t => {
      askPinesFor = Core.pinesOn(cur) && Core.isPine(t.species) && pinesOf(t) == null ? t : null;
      return askPinesFor ? ' כמה אורנים?' : '';
    };

    async function handle(p) {
      if (p.cmd === 'undo') {
        const u = undo.pop();
        if (!u) return { say: 'אין מה לבטל', warn: true };
        for (const id of u.photos) {
          const ph = u.t.photos.find(x => x.id === id);
          if (!ph) continue;
          u.t.photos = u.t.photos.filter(x => x !== ph);
          Core.ensureReportPhoto(u.t, Core.groupKey(u.t, ph));
          await DB.deletePhoto(id);
        }
        if (u.created) {
          cur.trees = cur.trees.filter(x => x !== u.t);
          curTreeId = (undo[undo.length - 1] || {}).t ? undo[undo.length - 1].t.id : null;
        } else {
          // ביטול של "תקין" מחזיר גם את מספר העץ ואת המספרים של העצים שאחריו
          if (Core.isOk(u.t) !== Core.isOk(u.before)) applyUrgency(u.t, u.before.urgency);
          Object.assign(u.t, u.before);
        }
        askPinesFor = null;
        await saveNow(); refresh();
        return { say: 'בוטל', card: ['בוטל: ' + label(u.t) + (u.photos.length ? ` (${u.photos.length} תמונות)` : '')] };
      }
      // תשובה ל"כמה אורנים?": מספר לבד
      if (askPinesFor && askPinesFor.id === curTreeId && p.num != null && /^\d+$/.test(p.num) && !p.species && !p.notes.length && !p.urgency) {
        p.pines = +p.num; p.num = null;
      }
      let t = treeById(curTreeId), created = false;
      // צילמו קודם ודיברו אחר כך: העץ הנוכחי נוצר מהצילום ועוד אין בו כלום, אז הדיבור ממלא אותו ולא פותח עץ נוסף
      const photoOnly = t && !(t.species || '').trim() && !(t.notes || '').trim() && t.photos.length && t.byShot;
      if (p.num != null || p.newTree) {
        const num = p.num != null ? p.num : newNum();
        const shot = photoOnly ? treeById(curTreeId) : null;
        t = (p.num != null && findTree(num)) || null;
        if (t && shot && t !== shot) moveShot(shot, t); // צילם ואמר מספר של עץ שכבר רשום: התמונות עוברות אליו
        else if (shot) { t = shot; if (p.num != null) t.num = num; }
        else if (!t) { t = newTree(num); created = true; }
      }
      if (t) delete t.byShot;
      // בלי מספר עץ, מקבלים רק מה שזוהה (מין, טיפול מהרשימה, דחיפות, אורנים, "הערה ...").
      // כך דיבור של אנשים מסביב לא נכנס להערות
      const known = p.species || p.matched || p.urgency || p.pines != null || p.split || p.free;
      if (!created && p.num == null && !known) return { card: ['לא הבנתי: «' + p.raw + '»', 'אפשר להתחיל ב"עץ" ומספר, או "הערה" ואז הטקסט'], warn: true };
      // מין אחר בלי מספר ("תאנה בחניה ..." אחרי "וושינגטוניה ...") = העץ הבא, כדי לא לדרוס את העץ הקודם
      if (!t || (!created && p.num == null && p.species && (t.species || '').trim() && t.species.trim() !== p.species)) { t = newTree(newNum()); created = true; }
      // עץ שכבר רשום בסקר: אומרים מה היה בו, כדי שלא יתעדכן בטעות (אפשר "בטל")
      const existed = !created && p.num != null && Core.hasContent(t) && (t.species || t.notes || t.photos.length)
        ? [t.species, t.notes].filter(Boolean).join(', ') || `${t.photos.length} תמונות` : null;
      const u = start(t, created);
      if (p.species) { t.species = p.species; delete t.speciesAuto; }
      if (p.pines != null) setPineCount(t, p.pines); // שאר הפרטים (מיקום, גובה, גזעים) בחלון האורנים במסך העץ
      if (p.urgency) applyUrgency(t, p.urgency);
      if (p.split && !Core.isOk(t)) t.split = true;
      if (p.notes.length) {
        const parts = (t.notes || '').split(/\s*[,.]\s*/).map(x => x.trim()).filter(Boolean);
        for (const n of p.notes) if (!parts.includes(n)) parts.push(n);
        t.notes = parts.join(', ');
      }
      await saveNow();
      afterNew(t, created);
      refresh();
      const what = [label(t), t.species].filter(Boolean).join(' ');
      if (existed != null) return { say: `שים לב, ${label(t)} כבר רשום: ${existed}. עדכנתי אותו. לביטול תגיד בטל.` + ask(t),
        card: [`${label(t)} כבר היה רשום: ${existed}`, 'עודכן ל: ' + card(t)[0] + '. לביטול: "בטל"'].concat(card(t).slice(1)), warn: true };
      return { say: what + (created ? ', נשמר' : ', עודכן') + ask(t), card: card(t) };
    }

    // התמונות של עץ שצולם ועוד לא תואר עוברות לעץ שנאמר
    function moveShot(from, to) {
      for (const ph of from.photos) { ph.sub = null; ph.inReport = false; to.photos.push(ph); }
      Core.ensureReportPhoto(to, Core.groupKey(to, to.photos[to.photos.length - 1]));
      cur.trees = cur.trees.filter(x => x !== from);
      for (const u of undo) if (u.t === from) { u.t = to; u.created = false; u.before = before(to); }
    }

    // הכפתור במסך: קודם מצלמים ואז מתארים (ori). צילום אחרי שהעץ הנוכחי כבר תואר פותח עץ חדש,
    // וכמה צילומים לפני הדיבור נכנסים לאותו עץ. אחרי הצילום מסך הסימון
    const described = t => !!((t.species || '').trim() || (t.notes || '').trim() || (t.urgency && !t.urgencyAuto));
    async function manualShot(shoot) {
      const blob = await shoot();
      if (!blob) return { card: ['התמונה יצאה שחורה, צלם שוב'], warn: true };
      let t = treeById(curTreeId), created = false;
      if (!t || (!t.byShot && described(t))) { t = newTree(newNum()); created = true; t.byShot = true; }
      const annotate = await DB.getKV('annotateAfter', true);
      const r = await addPhoto(t, blob, annotate, annotate);
      if (r === 'retake' || r === 'cancel' || !r) {
        if (created) { cur.trees = cur.trees.filter(x => x !== t); curTreeId = null; }
        return r === 'retake' ? 'retake' : { card: [r === 'cancel' ? 'התמונה לא נשמרה' : 'לא הצלחתי לשמור את התמונה'], warn: !!r };
      }
      const u = start(t, created);
      u.photos.push(t.photos[t.photos.length - 1].id);
      afterNew(t, created);
      await saveNow(); refresh();
      return { card: card(t).concat(created ? ['עכשיו תאר את העץ: מין, מיקום, ממצאים, טיפול'] : []) };
    }
    // הקלטת הדיבור: כל קטע נשמר בטאבלט מיד ונרשם בסקר, והגיבוי מעלה אותו לתיקייה "הקלטות" בגוגל דרייב
    const surv = cur;
    async function onRecording(blob, meta) {
      const id = uid();
      await DB.putPhoto({ id, blob, audio: true });
      surv.recordings = (surv.recordings || []).concat({ id, start: meta.start, end: meta.end, type: blob.type, size: blob.size });
      if (cur === surv) await saveNow(); else await DB.putSurvey(surv);
      Sync.kick(true);
    }
    // מה נשמע ומה נכנס, נשמר בסקר (ומגיע לגוגל דרייב) כדי לבדוק את הזיהוי
    const log = e => { cur.voiceLog = (cur.voiceLog || []).concat(e).slice(-300); saveSoon(); };

    try {
      await Voice.open({
        context: () => ({ species: [...new Set([...sugCache.speciesAll, ...safetySpecies()])], phrases: sugCache.phrasesTop }),
        handle, manualShot, log, onRecording,
        // עם מפתח Gemini: כל משפט מוקלט נשלח ל-Gemini, שמחזיר ישר את השדות
        gemini: geminiKey ? async blob => {
          const t = treeById(curTreeId);
          const ctx = { current: t ? (t.byShot && !described(t) ? label(t) + ' (צולם עכשיו ועוד לא תואר: מה שנאמר עכשיו מתאר אותו, new_tree=false)' : [label(t), t.species, t.notes].filter(Boolean).join(', ')) : '', numbers: cur.trees.map(x => x.num).filter(Boolean),
            species: [...new Set([...sugCache.speciesAll, ...safetySpecies()])], phrases: sugCache.phrasesTop };
          const out = await Gemini.understand(geminiKey, blob, ctx);
          log({ at: Date.now(), gemini: out });
          return Gemini.toParsed(out);
        } : null,
        title: () => { const t = treeById(curTreeId); return t ? `מצב דיבור · ${label(t)} ${t.species || ''}`.trim() : 'מצב דיבור'; },
      });
    } catch (e) {
      toast('לא הצלחתי לפתוח את מצב הדיבור: ' + e.message, 4000);
    }
    if (curTreeId && treeById(curTreeId)) selectTree(curTreeId); else refresh();
  }

  for (const id of ['camInput', 'galInput']) {
    document.getElementById(id).addEventListener('change', async e => {
      const files = [...e.target.files];
      const t = cur && treeById(pickTarget);
      if (!t || !files.length) return;
      toast(files.length > 1 ? `שומר ${files.length} תמונות…` : 'שומר תמונה…', 1500);
      // אחרי צילום: מסך ציור (כמו בטלגרם) לפני שהתמונה נשמרת ונשלחת
      const annotate = id === 'camInput' && files.length === 1 && !Construction.isConstruction(cur) && await DB.getKV('annotateAfter', true);
      for (const f of files) await addPhoto(t, f, annotate);
    });
  }

  async function processImage(file) {
    const maxSide = await DB.getKV('photoMax', 2000);
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (_) {
      const url = URL.createObjectURL(file);
      try { src = await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('קובץ תמונה לא נתמך')); img.src = url; }); }
      finally { URL.revokeObjectURL(url); }
    }
    const sw = src.width, sh = src.height;
    const draw = (max, q) => {
      const s = Math.min(1, max / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.round(sw * s); c.height = Math.round(sh * s);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      return new Promise(r => c.toBlob(b => { const o = { blob: b, w: c.width, h: c.height }; c.width = c.height = 0; r(o); }, 'image/jpeg', q));
    };
    // התמונה מהמצלמה בגודל מלא תופסת עשרות מגה בזיכרון: משחררים אותה מיד ולא מחכים לדפדפן,
    // כדי שהטאבלט לא ייתקע או יסגור את האפליקציה אחרי הרבה תמונות ברצף
    let big, th;
    try { big = await draw(maxSide, 0.85); th = await draw(320, 0.7); }
    finally { if (src.close) src.close(); }
    return { id: uid(), blob: big.blob, thumb: th.blob, w: big.w, h: big.h };
  }

  async function makeThumb(blob) {
    const src = await createImageBitmap(blob);
    const s = Math.min(1, 320 / Math.max(src.width, src.height));
    const c = document.createElement('canvas');
    c.width = Math.round(src.width * s); c.height = Math.round(src.height * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close();
    return new Promise(r => c.toBlob(b => { c.width = c.height = 0; r(b); }, 'image/jpeg', 0.7));
  }

  // שומר את המקור בצד, ומחליף את התמונה בגרסה עם הסימונים (זו שנכנסת לדוח, לטלגרם ולגוגל דרייב)
  async function applyStrokes(rec, orig, strokes) {
    const blob = strokes.length ? await Annotate.flatten(orig, strokes) : orig;
    return Object.assign({}, rec, { blob, orig: strokes.length ? orig : null, strokes, thumb: await makeThumb(blob) });
  }

  async function editPhoto(t, p) {
    const rec = await DB.getPhoto(p.id);
    if (!rec) return;
    if (!rec.blob) { // התמונה פונתה מהטאבלט: מורידים אותה מגוגל דרייב
      try { rec.blob = await photoBlob(cur, p.id); } catch (e) { toast('לא ניתן לטעון את התמונה מגוגל דרייב: ' + e.message, 4000); return; }
      if (!rec.blob) return;
    }
    const orig = rec.orig || rec.blob;
    let strokes = await Annotate.open(orig, rec.strokes || [], { saveLabel: 'שמור', cancelLabel: 'ביטול' });
    if (!strokes) return;
    strokes = strokes.slice();
    // נפתח רק לצפייה ונשמר בלי שינוי: לא מעלים שוב לטלגרם ולגוגל דרייב
    if (JSON.stringify(strokes) === JSON.stringify(rec.strokes || [])) return;
    await DB.putPhoto(await applyStrokes(rec, orig, strokes));
    const old = thumbUrls.get(p.id);
    if (old) { URL.revokeObjectURL(old); thumbUrls.delete(p.id); }
    p.ver = (p.ver || 0) + 1; // מסמן שצריך להחליף את התמונה בטלגרם ובגוגל דרייב
    // תמונה מהסקר הקודם ששונתה: הופכת לתמונה של הסקר הזה. נשלחת לטלגרם כתמונה חדשה ונשמרת בתיקייה של הסקר הזה,
    // והתמונה הישנה (בטלגרם ובקובץ של הסקר הקודם) לא משתנה
    if (p.fromOld) { delete p.fromOld; delete p.tgMsgId; delete p.tgVer; }
    if (p.odShared) { delete p.odShared; delete p.odId; delete p.odName; delete p.odVer; }
    await saveNow();
    refreshRow(t); renderPhotos();
    Sync.kick(true);
  }

  async function renderPhotos() {
    const box = $('#photosBox');
    const t = treeById(curTreeId);
    if (!box || !t) return;
    // עץ בלי תמונה: כפתור הצילום מודגש עד שמצלמים
    const shoot = $('#shootBtn');
    if (shoot) shoot.classList.toggle('needs-photo', !t.photos.length);
    const split = Core.splitActive(t);
    const nums = split ? Core.expandNum(t.num) : [];
    if (!t.photos.length) { box.replaceChildren(h('div', { class: 'muted' }, 'אין תמונות לעץ הזה')); return; }
    const items = await Promise.all(t.photos.map(async p => {
      const url = await thumbUrl(p.id);
      // סקר לבנייה: שדה אחד לתמונה, גם לאקסל (התווית בנספח, למשל 7-9) וגם לטלגרם
      const shared = Construction.isConstruction(cur) && !split;
      const noteIn = shared
        ? h('input', { class: 'in note-in', value: Construction.photoName(t, p), placeholder: 'שם התמונה (מספר העץ, למשל 7-9)', title: 'אוטומטית מספר העץ. אפשר לשנות, למשל 7-9',
            // ריק או בדיוק מספר העץ = אוטומטי (מתעדכן כשמספר העץ משתנה); כל דבר אחר = שם ידני
            oninput: e => { const v = e.target.value.trim(); p.trees = p.note = v === String(t.num || '').trim() ? '' : v; saveSoon(); Sync.kick(); },
            onchange: e => { if (!e.target.value.trim()) e.target.value = Construction.photoName(t, p); } })
        : h('input', { class: 'in note-in', value: p.note || '', placeholder: 'שם / פרטים (לטלגרם בלבד)',
            oninput: e => { p.note = e.target.value; saveSoon(); Sync.kick(); } });
      return h('div', { class: 'ph-card' + (p.inReport ? ' in-report' : '') },
        h('div', { class: 'ph' },
          h('img', { src: url, alt: 'תמונה של עץ ' + Core.photoLabel(t, p), onclick: () => editPhoto(t, p) }), // לחיצה על התמונה: מסך מלא עם סימון ובהירות (ori), גם אחרי שנשמרה
          h('span', { class: 'sync' },
            p.fromOld ? null : p.tgMsgId ? h('span', { class: 'tg', title: 'גובתה בטלגרם' }, 'TG ✓') : h('span', { class: 'tg pending', title: 'ממתינה לשליחה לטלגרם' }, 'TG …'),
            p.odId ? h('span', { class: 'od', title: 'נשמרה בגוגל דרייב' }, 'GD ✓') : null),
          h('button', { class: 'pen', title: 'סימון ובהירות', 'aria-label': 'סימון ובהירות', onclick: () => editPhoto(t, p) }, '✏️'),
          h('button', { class: 'del', title: 'מחק', 'aria-label': 'מחק תמונה', onclick: async () => {
            if (!confirm('למחוק את התמונה מהסקר? אם כבר נשלחה, היא נשארת בטלגרם.')) return;
            const key = Core.groupKey(t, p);
            t.photos = t.photos.filter(x => x !== p);
            Core.ensureReportPhoto(t, key);
            await DB.deletePhoto(p.id);
            await saveNow(); refreshRow(t); renderPhotos();
          } }, '🗑')),
        h('label', { class: 'row in-report-toggle' },
          h('input', { type: 'checkbox', checked: !!p.inReport, onchange: e => { p.inReport = e.target.checked; saveSoon(); renderPhotos(); } }),
          'בדוח'),
        split ? h('select', { class: 'in', 'aria-label': 'לאיזה עץ', onchange: e => {
          const old = Core.groupKey(t, p);
          p.sub = Number(e.target.value);
          p.inReport = !t.photos.some(x => x !== p && x.inReport && Core.groupKey(t, x) === p.sub);
          Core.ensureReportPhoto(t, old);
          saveSoon(); renderPhotos(); Sync.kick();
        } }, nums.map(n => h('option', { value: n, selected: Core.photoSub(t, p) === n ? 'selected' : null }, 'עץ ' + n))) : null,
        noteIn,
        cur.trees.length > 1 ? h('select', { class: 'in move-sel', 'aria-label': 'העבר את התמונה לעץ אחר', onchange: e => { const to = treeById(e.target.value); if (to) movePhoto(t, p, to); } },
          h('option', { value: '' }, '↔ העבר לעץ אחר…'),
          cur.trees.filter(x => x !== t).map(x => h('option', { value: x.id }, ['עץ', x.num || '(בלי מספר)', x.species].filter(Boolean).join(' ')))) : null);
    }));
    const hint = h('div', { class: 'muted small', style: 'margin-top:6px' },
      'כל התמונות מגובות בטלגרם. רק המסומנות "בדוח" נכנסות לנספח התמונות.');
    box.replaceChildren(h('div', { class: 'photos' }, items), hint);
  }

  // העברת תמונה לעץ אחר (למשל אחרי ייבוא סקר ישן שבו תמונה שויכה לעץ הלא נכון).
  // השם בגוגל דרייב והכיתוב בטלגרם מתעדכנים בסנכרון הבא לפי העץ החדש
  async function movePhoto(from, p, to) {
    const key = Core.groupKey(from, p);
    from.photos = from.photos.filter(x => x !== p);
    Core.ensureReportPhoto(from, key);
    p.sub = null;
    if (Core.splitActive(to)) {
      const nums = Core.expandNum(to.num);
      p.sub = nums.find(n => !to.photos.some(x => Core.photoSub(to, x) === n)) || nums[0];
    }
    // נכנסת לדוח רק אם לעץ החדש עוד אין תמונה בדוח (למספר הזה)
    p.inReport = !to.photos.some(x => x.inReport && Core.groupKey(to, x) === Core.groupKey(to, p));
    to.photos.push(p);
    await saveNow();
    refreshRow(from); refreshRow(to); renderPhotos();
    Sync.kick(true);
    toast(`התמונה הועברה לעץ ${to.num || to.species || ''}`.trim());
  }

  // ---------- הפקה ----------
  // עצים בלי תמונה (ובעץ מפוצל: מספר בלי תמונה), כדי לגלות עוד בשטח עץ שלא צולם בטעות
  function treesWithoutPhoto(s) {
    const trees = Core.sortTrees(s.trees.filter(Core.hasContent));
    const build = Construction.isConstruction(s);
    const covered = build ? Construction.coveredNums(trees) : new Set();
    const out = [];
    for (const t of trees) {
      const ph = t.photos || [];
      const name = t.num || (Core.isOk(t) ? 'תקין' : '');
      const label = [name, (t.species || '').trim()].filter(Boolean).join(' · ') || 'עץ בלי מספר';
      if (!ph.length) { if (!(build && covered.has(Core.firstNum(t.num)))) out.push({ t, label }); continue; }
      if (!build && Core.splitActive(t)) {
        const miss = Core.expandNum(t.num).filter(n => !ph.some(p => Core.photoSub(t, p) === n));
        if (miss.length) out.push({ t, label: `${miss.join(', ')} (מתוך ${t.num})` });
      }
    }
    return out;
  }
  // בדיקת שלמות לפני סיום סקר: קבוצות של עצים שחסר בהם משהו, כל עץ כפתור שפותח אותו
  function treeLabel(t) {
    const name = t.num || (Core.isOk(t) ? 'תקין' : '');
    return [name, (t.species || '').trim()].filter(Boolean).join(' · ') || 'עץ בלי מספר';
  }
  function completenessGroups(s) {
    const build = Construction.isConstruction(s);
    const trees = Core.sortTrees(s.trees.filter(t => Core.hasContent(t) && !t.ref));
    const groups = [];
    const add = (icn, one, many, list) => { if (list.length) groups.push({ icn, title: list.length === 1 ? one : many.replace('#', list.length), list }); };
    add('camera', 'עץ אחד בלי תמונה:', '# עצים בלי תמונה:', treesWithoutPhoto(s).filter(x => !x.t.ref));
    // מספר שמופיע ביותר מעץ אחד (גם בתוך טווח כמו 7-9)
    const byNum = new Map();
    for (const t of trees) for (const n of new Set(Core.expandNum(t.num) || [])) { if (!byNum.has(n)) byNum.set(n, []); byNum.get(n).push(t); }
    const dupNums = [...byNum.entries()].filter(([, ts]) => ts.length > 1).sort((a, b) => a[0] - b[0]);
    const dup = [];
    for (const [n, ts] of dupNums) for (const t of ts) dup.push({ t, label: String(t.num).trim() === String(n) ? treeLabel(t) : [`${n} (מתוך ${t.num})`, (t.species || '').trim()].filter(Boolean).join(' · ') });
    add('copy', 'מספר כפול:', 'מספרים כפולים:', dup);
    const plain = list => list.map(t => ({ t, label: treeLabel(t) }));
    if (build) {
      add('list', 'עץ אחד בלי גובה או קוטר:', '# עצים בלי גובה או קוטר:',
        plain(trees.filter(t => !String(t.height || '').trim() || !String(t.f1 || '').trim())));
    } else {
      const notOk = trees.filter(t => !Core.isOk(t));
      add('list', 'עץ אחד בלי מספר:', '# עצים בלי מספר:', plain(notOk.filter(t => !String(t.num || '').trim())));
      add('tree', 'עץ אחד בלי מין:', '# עצים בלי מין:', plain(trees.filter(t => !String(t.species || '').trim())));
      add('info', 'עץ אחד בלי דחיפות:', '# עצים בלי דחיפות:', plain(notOk.filter(t => !String(t.urgency || '').trim())));
      add('file', 'עץ אחד בלי טיפול או הערה:', '# עצים בלי טיפול או הערה:', plain(notOk.filter(t => !String(t.notes || '').trim())));
      // סקר אורנים: אורן שלא מולאו לו פרטי אורנים (או שחסר בהם מיקום / גובה / קוטר גזע)
      add('tree', '🌲 אורן אחד בלי פרטי אורנים מלאים:', '🌲 # שורות אורנים בלי פרטי אורנים מלאים:', pineGaps(s));
    }
    return groups;
  }
  // אורנים בלי פרטים (רק בסקר שהודלק בו ריכוז אורנים): { t, label } לכל עץ, עם מה שחסר
  function pineGaps(s) {
    if (!Core.pinesOn(s)) return [];
    return Core.sortTrees(s.trees.filter(t => Core.hasContent(t) && !Core.pineRef(t) && Core.isPine(t.species))).map(t => {
      const list = t.pineList || [];
      if (!list.length) return { t, label: treeLabel(t) + ' · אין פרטים' };
      const bad = list.map((p, i) => Core.pineMissing(p).length ? i + 1 : 0).filter(Boolean);
      return bad.length ? { t, label: treeLabel(t) + (list.length > 1 ? ` · אורן ${bad.join(', ')}` : '') + ' · חסר ' + [...new Set(bad.flatMap(i => Core.pineMissing(list[i - 1])))].join(', ') } : null;
    }).filter(Boolean);
  }
  // אחרי "לסיים בכל זאת?": עוד חלון שמזכיר במפורש אורנים בלי פרטים
  function confirmPineGaps(s) {
    const g = pineGaps(s);
    if (!g.length) return true;
    return confirm(`🌲 שים לב: ב-${g.length === 1 ? 'שורת אורנים אחת' : g.length + ' שורות אורנים'} חסרים פרטי אורנים:\n\n${g.slice(0, 12).map(x => '• עץ ' + x.label).join('\n')}${g.length > 12 ? `\n…ועוד ${g.length - 12}` : ''}\n\nבלי הפרטים האלה ריכוז האורנים לא יהיה שלם. לסיים בכל זאת?`);
  }
  function noPhotoBox(s) {
    const groups = completenessGroups(s);
    if (!groups.length) return h('div', { class: 'okbox' }, '✓ כל העצים מלאים: יש תמונה, מספר' + (Construction.isConstruction(s) ? ', גובה וקוטר.' : ', מין, דחיפות וטיפול.'));
    return h('div', { class: 'nophoto-box', role: 'alert' },
      groups.map(g => h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'nophoto-title' }, icon(g.icn), g.title),
        h('div', { class: 'chips' }, g.list.map(({ t, label }) => h('button', { class: 'chip nophoto-chip', type: 'button', title: 'פתח את העץ',
          onclick: () => { curTreeId = t.id; go(`#/s/${s.id}/trees/t/${encodeURIComponent(t.id)}`); } }, label))))),
      h('div', { class: 'small muted' }, 'לחיצה על עץ פותחת אותו להשלמה. אם זה בכוונה, אפשר לסיים בכל זאת.'));
  }
  const NO_SIG = 'אין במכשיר הזה חתימה וחותמת, והדוח ייצא בלעדיהן. מוסיפים בהגדרות, או מתחברים לגוגל דרייב והיא תיטען משם.';
  // ריכוז אורנים לסקר (1.116): אקסל נפרד עם פרטי המוסד וכל אורן. עולה גם לגוגל דרייב ב"סיום סקר", ליד הדוח
  // סקר אורנים (הודלק בפרטי הסקר / מהרשימה), או סקר שכבר הוזנו בו פרטי אורנים
  function hasPines(s) { return !Construction.isConstruction(s) && (Core.pinesOn(s) || (s.trees || []).some(t => (t.pineList || []).length)) && Reports.pineTrees(s).length > 0; }
  // ריכוז אורנים אחד לכל המוסדות (1.160): כל סקרי האורנים מאותה רשימת עבודה (או מאותו פרויקט כשאין רשימה), האחרון לכל מוסד
  // (1.199) סקר עם s.pinesHold (מרשימה אחרת, עוד לא הופק ממנו ריכוז אורנים) לא נכנס לריכוז של אף סקר אחר
  async function pinesGroup(s) {
    const ref = s.listRef && s.listRef.list;
    const same = x => ref ? !!(x.listRef && x.listRef.list === ref) : !x.listRef && (x.project || '') === (s.project || '');
    const g = (await DB.allSurveys()).filter(x => x.id !== s.id && same(x) && hasPines(x) && !x.pinesHold);
    if (hasPines(s) && !s.pinesHold) g.push(s);
    return { title: ref ? (s.listRef.name || 'רשימת עבודה') : (s.project || 'ללא פרויקט'), list: Reports.latestPerPlace(g) };
  }
  async function pinesFile(s) {
    if (!hasPines(s)) return null;
    const g = await pinesGroup(s);
    return { name: safeName('ריכוז אורנים - ' + g.title) + '.xlsx', blob: await Reports.pinesXlsx(g.list), list: g.list };
  }
  // נשמר בתיקיית הפרויקט בגוגל דרייב ודורס את הגרסה הקודמת, כך שיש תמיד קובץ אחד מעודכן
  async function uploadPines(s) {
    if (s.pinesHold) return ''; // (1.199) עוד לא הופק ריכוז אורנים מהסקר הזה: "סיום סקר" לא מעלה ריכוז אורנים
    const f = await pinesFile(s);
    if (!f) return '';
    return saveSummaryToCloud(f.list, f.name, f.blob);
  }
  function pineCard(s, status) {
    const rows = Reports.pineTrees(s);
    if (!hasPines(s)) return null;
    const n = Reports.pineTotal(s);
    const miss = rows.reduce((a, t) => a + ((t.pineList || []).length ? t.pineList.filter(p => Core.pineMissing(p).length).length : 1), 0);
    const run = (drive) => async e => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        // (1.199) הפקה מהסקר עצמו: מכאן והלאה האורנים שלו נכנסים לריכוז כרגיל
        if (s.pinesHold) { delete s.pinesHold; s.updated = Date.now(); }
        await saveNow();
        const f = await pinesFile(s);
        if (!drive) { await deliver(f.blob, f.name); status.textContent = `✓ ריכוז האורנים הורד: ${f.name} (${f.list.length} מוסדות)`; return; }
        if (!(await OD.connected())) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
        status.textContent = 'שומר את ריכוז האורנים בגוגל דרייב…';
        const where = await saveSummaryToCloud(f.list, f.name, f.blob);
        status.textContent = where ? `✓ ריכוז האורנים (${f.list.length} מוסדות) נשמר בגוגל דרייב בתיקייה "${where}".` : 'השמירה בגוגל דרייב נכשלה (ראה יומן סנכרון).';
      } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; }
      finally { btn.disabled = false; }
    };
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, '🌲 ריכוז אורנים'),
      h('div', { class: 'muted small' }, `במוסד הזה ${n} אורנים ב-${rows.length} שורות. ריכוז האורנים הוא אקסל אחד לכל המוסדות ${s.listRef ? 'של הרשימה "' + (s.listRef.name || '') + '"' : 'של הפרויקט'}: גיליון "מוסדות" (סמלים, שם, כתובת, מספר אורנים, גובה וקוטר ממוצעים) וגיליון "כל האורנים" (מיקום, גובה, גזעים, נ"צ וקישור לגוגל מפות). מתעדכן לבד בגוגל דרייב בכל "סיום סקר", בקובץ אחד בתיקיית הפרויקט.`),
      s.pinesHold ? h('div', { class: 'small', style: 'color:var(--danger)' }, '🔒 הסקר מרשימה שאינה רשימת האורנים, ולכן האורנים שלו עוד לא נכנסים לריכוז האורנים הכללי ולא עולים ב"סיום סקר". לחיצה על אחד הכפתורים כאן מפיקה את הריכוז, ומאז הסקר נכנס לריכוז כרגיל.') : null,
      miss ? h('div', { class: 'small', style: 'color:var(--danger)' }, `ב-${miss} אורנים חסרים פרטים (ראה "בדיקה לפני הפקה").`) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', onclick: run(false) }, 'הורד ריכוז אורנים של כל המוסדות'),
        h('button', { class: 'btn big', onclick: run(true) }, '⬆ שמור בגוגל דרייב')));
  }

  async function renderExport(body) {
    if (Construction.isConstruction(cur)) return renderConstructionExport(body);
    const warns = Core.warnings(cur).concat(fitWarnings(cur));
    if (!(await Sig.load())) warns.push(NO_SIG);
    const rs = Core.reportSlots(cur.trees);
    const status = h('div', { class: 'small muted', role: 'status' });
    const syncBox = h('div', { class: 'small', role: 'status' });
    const finishBox = h('div', { class: 'stack' });
    const tgOn = !!(await DB.getKV('tgChat', ''));
    const odOn = await OD.connected();
    const hm = t => new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const drawSync = () => {
      const all = cur.trees.flatMap(t => t.photos || []);
      const tgLeft = all.filter(p => !p.fromOld && !p.tgMsgId).length, odLeft = all.filter(p => !p.odId).length;
      syncBox.replaceChildren(
        h('div', {}, tgOn ? (tgLeft ? `טלגרם: ${tgLeft} מתוך ${all.length} תמונות ממתינות לגיבוי.` : `טלגרם: כל ${all.length} התמונות מגובות.`) : 'טלגרם לא מחובר.'),
        h('div', {}, odOn ? (odLeft ? `גוגל דרייב: ${odLeft} תמונות ממתינות.` : 'גוגל דרייב: התמונות ונתוני הסקר שמורים.') : 'גוגל דרייב לא מחובר.'),
        ...(cur.odReportAt ? [h('div', {}, `אקסל הועלה לגוגל דרייב: ${hm(cur.odReportAt)}`)] : []),
        ...(cur.odPdfAt ? [h('div', {}, `PDF הועלה לגוגל דרייב: ${hm(cur.odPdfAt)}`)] : []),
        ...(Sync.state.error ? [h('div', { style: 'color:var(--danger)' }, Sync.state.error)] : []));
      finishBox.replaceChildren(cur.finished
        ? h('div', { class: 'okbox' }, `✓ הסקר הסתיים ב-${hm(cur.finishedAt)}. האקסל וה-PDF בתיקיית הפרויקט בגוגל דרייב, והתמונות פונו מהטאבלט (הן נטענות מהענן כשצריך).`)
        : cur.finishPending
          ? h('div', { class: 'small' }, Sync.state.offline ? '⏸ אין קליטה. הסקר יעלה לבד (אקסל + PDF) כשהקליטה תחזור.' : '⟳ מעלה את התמונות, ואז את האקסל וה-PDF…')
          : h('div', { class: 'muted small' }, 'מעלה את כל התמונות, ואז שומר אקסל ו-PDF באותה תיקייה בגוגל דרייב ומפנה את התמונות מהטאבלט. בלי קליטה זה יקרה לבד כשהקליטה תחזור.'));
    };
    drawSync();
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; } finally { btn.disabled = false; drawSync(); } };

    body.append(h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סיום סקר'),
        noPhotoBox(cur),
        finishBox,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: async e => {
            const btn = e.currentTarget;
            if (!odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
            if ((warns.length || completenessGroups(cur).length) && !confirm('יש פרטים חסרים (ראה בתיבה האדומה וב"בדיקה לפני הפקה" למטה). לסיים בכל זאת?')) return;
            if (!confirmPineGaps(cur)) return;
            cur.finishPending = true; cur.finished = false;
            const sid = cur.id; Sync.preparing.add(sid);
            await saveNow(); Sync.now(); drawSync();
            // האקסל וה-PDF מוכנים כבר עכשיו בטאבלט, בזמן שהתמונות עולות. ה-PDF נפתח מיד לצפייה ולשליחה
            btn.disabled = true;
            try {
              const s = refSets(cur)[0][0];
              // קודם ה-PDF, שנפתח מיד לצפייה ולשליחה, והאקסל נבנה אחריו (בזמן שמסתכלים על ה-PDF)
              const pdf = await buildPdf(s, (i, n) => { status.textContent = `מכין PDF… עמוד ${i} מתוך ${n}`; });
              if (pdf) viewPdf(s, pdf);
              status.textContent = 'מכין אקסל…';
              const x = await buildReport(s);
              await DB.setKV('xlsm:' + s.id, { hash: Sync.hashSurvey(s), blob: x.blob, name: x.name });
              status.textContent = Sync.state.offline ? '✓ האקסל וה-PDF מוכנים. יעלו לגוגל דרייב כשהקליטה תחזור.' : '✓ האקסל וה-PDF מוכנים, ועולים עכשיו לגוגל דרייב יחד עם התמונות.';
            } catch (err) { console.error(err); status.textContent = 'הכנת הקבצים נכשלה, הם יוכנו בזמן ההעלאה: ' + err.message; }
            finally { Sync.preparing.delete(sid); Sync.finishNow(sid); btn.disabled = false; drawSync(); }
          } }, cur.finished ? '✔ סיים שוב (אחרי עריכה)' : '✔ סיום סקר'),
          h('button', { class: 'btn big', onclick: e => busy(e.currentTarget, async () => {
            if (!odOn) throw new Error('גוגל דרייב לא מחובר');
            await saveNow();
            status.textContent = 'מעלה אקסל לגוגל דרייב…';
            await Sync.uploadReport(cur);
            status.textContent = `✓ האקסל הועלה לגוגל דרייב (${await Sync.reportPath(cur)}).`;
          }) }, '⬆ העלה אקסל לענן'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'דוח PDF'),
        h('div', { class: 'muted small' }, cur.trees.some(Core.hasContent)
          ? `הסקר המלא כמו באקסל: מכתב, טבלת העצים ונספח תמונות (${Math.min(rs.length, Core.MAX_PRINTED)} תמונות), בלי השורות הצהובות.`
          : 'אין עצים בטבלה, ולכן יוצא מכתב אישור קצר, כמו "אישורי תקינות" בתוכנה במחשב.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            status.textContent = 'מפיק PDF…';
            const s = cur;
            // רק הגרסה הנקייה (בלי "לא להתייחסות")
            const sets = refSets(s);
            const pdf = await buildPdf(sets[0][0], (i, n) => { status.textContent = `מפיק PDF… ${i}/${n}`; });
            let full = null;
            if (sets[1]) {
              full = await buildPdf(sets[1][0], (i, n) => { status.textContent = `מפיק PDF כולל לא להתייחסות… ${i}/${n}`; });
              full.name = refName(full.name);
              if (!odOn) await deliver(full.blob, full.name);
            }
            const two = full ? ' שני קבצים: נקי, ו"כולל לא להתייחסות".' : '';
            status.textContent = `✓ ה-PDF מוכן (${pdf.pages} עמודים).` + two;
            viewPdf(s, pdf);
            if (odOn) {
              status.textContent += ' מעלה לגוגל דרייב…';
              await Sync.uploadPdf(s, pdf);
              if (full) await Sync.uploadPdf(s, full);
              status.textContent = `✓ ה-PDF מוכן (${pdf.pages} עמודים) ונשמר גם בגוגל דרייב.` + two;
            }
          }) }, 'הפק PDF'),
          // לפי ori: דוח תקינות (מכתב אישור בלי טבלה ובלי הערות), בלי למחוק דבר מהסקר. לא נשמר בטאבלט ולא עולה לגוגל דרייב,
          // כדי שבשנה הבאה אפשר יהיה לעבור על העצים מול ההערות של השנה הזו
          cur.trees.some(Core.hasContent) ? h('button', { class: 'btn big', title: 'מכתב אישור תקינות של עמוד אחד, בלי טבלת העצים, ההערות והתמונות. הסקר לא משתנה, והקובץ לא נשמר באפליקציה ולא בגוגל דרייב', onclick: e => busy(e.currentTarget, async () => {
            status.textContent = 'מפיק דוח תקינות…';
            const pdf = await buildCleanPdf(cur);
            status.textContent = '✓ דוח תקינות מוכן. לא נשמר באפליקציה, והסקר לא השתנה.';
            viewPdf(cur, pdf);
          }) }, 'הפק דוח תקינות') : null,
          h('button', { class: 'btn big', onclick: () => exportZip(status) }, 'תמונות בקובץ ZIP')),
        pdfBox(cur),
        status),
      pineCard(cur, status),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'גיבוי וסנכרון'),
        h('div', { class: 'muted small' }, 'כל שינוי נשמר מיד בטאבלט. נתוני הסקר עולים לגוגל דרייב אחרי כל שינוי, והתמונות לטלגרם ולגוגל דרייב מיד אחרי הצילום.'),
        syncBox,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => { Sync.now(); toast('מגבה עכשיו…'); } }, 'גבה עכשיו'),
          (!tgOn || !odOn) ? h('button', { class: 'btn', onclick: () => go('#/settings') }, 'להגדרות') : null)),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'שכבת GIS'),
        h('div', { class: 'muted small' }, `${cur.trees.filter(t => t.lat != null).length} עצים עם נ"צ. GeoJSON נפתח ב-QGIS וב-ArcGIS, ו-KML בגוגל ארת'.`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.geojson([cur])], { type: 'application/geo+json' }), fileBase() + '.geojson') }, 'GeoJSON'),
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.kml([cur], cur.site)], { type: 'application/vnd.google-earth.kml+xml' }), fileBase() + '.kml') }, 'KML'),
          h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            status.textContent = 'מכין מפה…';
            status.textContent = await shareMap([cur], cur.site || 'סקר עצים');
          }) }, '🗺 מפת עצים לשיתוף'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'בדיקה לפני הפקה'),
        warns.length ? h('ul', { class: 'warn-list' }, warns.map(w => h('li', {}, w))) : h('div', { class: 'okbox' }, 'הכול מלא.'))));
    const off = Sync.onChange(() => { if (!document.body.contains(syncBox)) { if (off) off(); return; } drawSync(); });
  }

  // הפקה לסקר לבנייה: טבלת אקסל, תמונות ו-GIS. "סיום סקר" מעלה את האקסל לגוגל דרייב ומפנה את התמונות
  async function renderConstructionExport(body) {
    const warns = Construction.warnings(cur);
    if (!(await Sig.load())) warns.push(NO_SIG);
    const status = h('div', { class: 'small muted', role: 'status' });
    const splitStatus = h('div', { class: 'small muted', role: 'status' });
    const odOn = await OD.connected();
    const n = cur.trees.filter(Core.hasContent).length;
    const st = Construction.settingsOf(cur);
    const calc = cur.trees.filter(Core.hasContent).map(t => Construction.compute(t, st));
    const byCat = k => calc.filter(c => c.cat === k).length;
    const totalP = calc.reduce((a, c) => a + (c.P || 0), 0);
    const busy = async (btn, fn, out) => { btn.disabled = true; try { await fn(); } catch (err) { console.error(err); (out || status).textContent = 'נכשל: ' + err.message; } finally { btn.disabled = false; } };
    // אפשרות 2: אקסל הטבלאות או PDF התמונות, כל אחד בנפרד, להורדה או לגוגל דרייב
    const splitAction = (e, kind, drive) => busy(e.currentTarget, async () => {
      if (drive && !odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
      await saveNow();
      const say = m => { splitStatus.textContent = m; };
      // רק הגרסה הנקייה (בלי "לא להתייחסות")
      const files = [];
      for (const [v, suf] of refSets(cur)) {
        const f = kind === 'xlsx' ? await buildTablesFile(v, say) : await buildPhotosPdfFile(v, say);
        if (f) files.push(suf ? { blob: f.blob, name: refName(f.name) } : f);
      }
      if (!files.length) { say('אין תמונות שסומנו לדוח.'); return; }
      const names = files.map(f => f.name).join('", "');
      if (!drive) { for (const f of files) await deliver(f.blob, f.name); say(`✓ הורד: "${names}"`); return; }
      let where = null;
      for (const f of files) { say(`מעלה לגוגל דרייב: ${f.name}…`); where = await Sync.uploadFile(cur, f.name, f.blob); }
      // התיקייה המדויקת ולינק אליה, כדי שלא יצטרכו לחפש
      splitStatus.replaceChildren(
        h('div', {}, `✓ "${names}" נשמר בגוגל דרייב בתיקייה "${where.path}".`),
        h('a', { href: 'https://drive.google.com/drive/folders/' + where.folderId, target: '_blank', rel: 'noopener', class: 'btn' }, 'פתח את התיקייה בגוגל דרייב'));
    }, splitStatus);
    const pdfStatus = h('div', { class: 'small muted', role: 'status' });
    const fullPdfAction = (e, drive) => busy(e.currentTarget, async () => {
      if (drive && !odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
      await saveNow();
      const say = m => { pdfStatus.textContent = m; };
      say('בודק ייעוד באקסל שבגוגל דרייב…');
      await Sync.pullStatus(cur).catch(() => null);
      const f = await buildFullPdf(cur, say);
      if (!drive) { await deliver(f.blob, f.name); say(`✓ הורד: "${f.name}" (${f.pages} עמודים)`); return; }
      say('מעלה לגוגל דרייב…');
      const where = await Sync.uploadFile(cur, f.name, f.blob);
      pdfStatus.replaceChildren(h('div', {}, `✓ "${f.name}" נשמר בגוגל דרייב בתיקייה "${where.path}".`),
        h('a', { href: 'https://drive.google.com/drive/folders/' + where.folderId, target: '_blank', rel: 'noopener', class: 'btn' }, 'פתח את התיקייה בגוגל דרייב'));
    }, pdfStatus);
    const yaalaStatus = h('div', { class: 'small muted', role: 'status' });
    const yaalaAction = (e, drive) => busy(e.currentTarget, async () => {
      if (drive && !odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
      await saveNow();
      const say = m => { yaalaStatus.textContent = m; };
      say('בודק ייעוד באקסל שבגוגל דרייב…');
      await Sync.pullStatus(cur).catch(() => null);
      say('מכין את האקסל ליעלה…');
      const f = await buildYaalaFile(cur);
      const skip = f.skipped ? ` ${f.skipped} עצים בלי מין לא נכנסו.` : '';
      if (!drive) { await deliver(f.blob, f.name); say(`✓ הורד: "${f.name}" (${f.count} עצים).` + skip); return; }
      say('מעלה לגוגל דרייב…');
      const where = await Sync.uploadFile(cur, f.name, f.blob);
      yaalaStatus.replaceChildren(h('div', {}, `✓ "${f.name}" (${f.count} עצים) נשמר בגוגל דרייב בתיקייה "${where.path}".` + skip),
        h('a', { href: 'https://drive.google.com/drive/folders/' + where.folderId, target: '_blank', rel: 'noopener', class: 'btn' }, 'פתח את התיקייה בגוגל דרייב'));
    }, yaalaStatus);
    const hm = t => new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    body.append(h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סיכום'),
        h('div', {}, `${n} עצים · ` + ['גבוה מאוד', 'גבוה', 'בינונית', 'נמוכה'].map(k => `${k}: ${byCat(k)}`).join(' · ')),
        h('div', {}, `סה"כ שווי עצים: ₪${Math.round(totalP).toLocaleString('he-IL')}`),
        (() => { const cnt = k => cur.trees.filter(t => Core.hasContent(t) && !t.ref && Construction.statusOf(t, Construction.settingsOf(cur)) === k).length;
          return h('div', {}, 'ייעוד: ' + Construction.STATUSES.map(x => `${x.key}: ${cnt(x.key)}`).concat(`בלי ייעוד: ${cnt('')}`).join(' · ')); })(),
        h('div', { class: 'muted small' }, 'הייעוד נכתב לעמודה BC (סטטוס מוצע) באקסל שבגוגל דרייב, ומשם מתעדכנים אזור השורשים, הטבלה המסכמת והצבעים ב-BricsCAD. שינוי באקסל או ב-BricsCAD חוזר לאפליקציה תוך כמה שניות כשהסקר פתוח.')),
      odOn ? xlLinkCard(cur) : null,
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'סיום סקר'),
        noPhotoBox(cur),
        // ori (1.112.0): בלי אקסל ו-PDF בסיום, רק הסימונים על המדידה. אקסל או PDF: "הורדת קבצים" למטה
        cur.finished ? h('div', { class: 'okbox' }, `✓ הסקר הסתיים ב-${hm(cur.finishedAt)}.` + (cur.odMarksAt ? ' קובץ הסימונים (DXF) בתיקיית הסקר בגוגל דרייב.' : ''))
          : cur.finishPending ? h('div', { class: 'small' }, '⟳ מעלה את התמונות ואת קובץ הסימונים…')
          : h('div', { class: 'muted small' }, 'מעלה את כל התמונות, ושומר בתיקיית הסקר בגוגל דרייב (פעם אחת, בסיום הראשון) רק את הסימונים על המדידה (DXF, להעתקה לשרטוט ב-BricsCAD), ומפנה את התמונות מהטאבלט. אקסל או PDF: מ"הורדת קבצים" למטה.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: async () => {
            if (!odOn) { toast('צריך לחבר את גוגל דרייב בהגדרות', 4000); return; }
            if ((warns.length || completenessGroups(cur).length) && !confirm('יש פרטים חסרים (ראה בתיבה האדומה וב"בדיקה לפני הפקה" למטה). לסיים בכל זאת?')) return;
            cur.finishPending = true; cur.finished = false;
            await saveNow(); Sync.finishNow(cur.id); go(`#/s/${cur.id}/export`);
            toast(Sync.state.offline ? 'אין קליטה. יעלה לבד כשהקליטה תחזור' : 'מעלה לגוגל דרייב…', 3000);
          } }, cur.finished ? '✔ סיים שוב (אחרי עריכה)' : '✔ סיום סקר'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'הורדת קבצים'),
        h('div', { class: 'muted small' }, 'התבנית "סקר עצים להיתר בניה" עם כל העצים וההגדרות, והנוסחאות שלה מחשבות את השאר. אפשר לבחור באחת משתי הדרכים:'),
        // אפשרות 1: אקסל אחד עם התמונות בנספח
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '1. אקסל עם התמונות'),
          h('div', { class: 'muted small' }, 'קובץ אחד: הטבלאות, ובנספח התמונות שסומנו לדוח ליד מספר העץ.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => busy(e.currentTarget, async () => {
              await saveNow();
              status.textContent = 'מכין את האקסל…';
              // רק הגרסה הנקייה (בלי "לא להתייחסות")
              for (const [v, suf] of refSets(cur)) {
                const withPhotos = Object.assign({}, v, { cset: Object.assign({}, Construction.settingsOf(cur), { embedPhotos: true }) });
                const r = await buildReport(withPhotos);
                await deliver(r.blob, suf ? refName(r.name) : r.name);
              }
              status.textContent = '✓ האקסל עם התמונות הורד.';
              if (odOn) { status.textContent += ' מעלה לגוגל דרייב…'; await Sync.uploadReport(cur); status.textContent = '✓ האקסל עם התמונות הורד ונשמר גם בגוגל דרייב.'; }
            }) }, 'הורד אקסל עם התמונות')),
          status),
        // אפשרות 2: אקסל של הטבלאות + PDF של התמונות
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '2. אקסל בלי תמונות, ו-PDF של התמונות בנפרד'),
          h('div', { class: 'muted small' }, 'כל קובץ לבד: האקסל בלי התמונות, או PDF של התמונות שסומנו לדוח (6 בעמוד, עם מספר העץ מעל כל תמונה).'),
          // כל קובץ לבד (לפי ori: שלא יהיו תלויים אחד בשני)
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => splitAction(e, 'xlsx', false) }, 'הורד אקסל בלי תמונות'),
            h('button', { class: 'btn primary big', onclick: e => splitAction(e, 'pdf', false) }, 'הורד PDF תמונות')),
          h('div', { class: 'row' },
            h('button', { class: 'btn big', onclick: e => splitAction(e, 'xlsx', true) }, 'שמור אקסל בגוגל דרייב'),
            h('button', { class: 'btn big', onclick: e => splitAction(e, 'pdf', true) }, 'שמור PDF בגוגל דרייב')),
          splitStatus),
        // אפשרות 3: דוח PDF מלא, כמו ה-PDF שמפיקים מהאקסל (1.82.0)
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '3. דוח PDF מלא'),
          h('div', { class: 'muted small' }, 'כמו ה-PDF מהאקסל: טבלת הסקר, ערכיות העצים, טבלת מידע מרכזת עם הייעוד, טבלת הסטאטוס, ונספח התמונות.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => fullPdfAction(e, false) }, 'הורד PDF מלא'),
            h('button', { class: 'btn big', onclick: e => fullPdfAction(e, true) }, 'שמור PDF בגוגל דרייב')),
          pdfStatus),
        // אפשרות 4: אקסל לטעינת העצים במערכת יעלה, כמו "טעינת עצים למערכת יעלה" בתוכנה במחשב (1.86.0)
        h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
          h('b', {}, '4. אקסל למערכת יעלה'),
          h('div', { class: 'muted small' }, 'תבנית הטעינה של מערכת יעלה ("טבלת סקר עצים - גרסה 12.25") עם כל העצים: מספר, כמות, מין, גובה, גזעים, ניקוד, אזור שורשים, הערות וייעוד. כמו "טעינת עצים למערכת יעלה" בתוכנה במחשב.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary big', onclick: e => yaalaAction(e, false) }, 'הורד אקסל ליעלה'),
            h('button', { class: 'btn big', onclick: e => yaalaAction(e, true) }, 'שמור בגוגל דרייב')),
          yaalaStatus),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => exportZip(status) }, 'כל התמונות בקובץ ZIP'))),
      cur.plan || cur.trees.some(t => t.px != null) ? h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'עדכון המדידה ב-BricsCAD'),
        h('div', { class: 'small' }, `${cur.trees.filter(t => t.px != null).length} עצים סומנו על המדידה${(cur.planPolys || []).length ? `, ${cur.planPolys.length} תחומים` : ''}.`),
        // ori (1.112.4): בלי אקסל. ה-DXF צריך רק פעם אחת, ואחר כך TREES מתעדכן מקובץ הנתונים (סקרי עצים/bricscad_data)
        h('ol', { class: 'small', style: 'margin:0;padding-inline-start:20px;line-height:1.7' },
          h('li', {}, '"סיום סקר" שומר פעם אחת בתיקיית הסקר ב"סקרי עצים" את "סימונים במדידה.dxf" (אפשר להעביר אותו אחר כך לכל מקום, והוא לא ייווצר שוב).'),
          h('li', {}, 'מעתיקים את הסימונים מה-DXF לשרטוט ב-BricsCAD ומקלידים TREES.'),
          h('li', {}, 'מאז כל שינוי באפליקציה (גם מהטאבלט) מגיע לשרטוט: TREES מצייר מחדש לפי האפליקציה.')),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            const f = (await planFiles(cur)).find(x => /\.dxf$/i.test(x.name));
            if (!f) throw new Error('אין סימונים על המדידה');
            await deliver(f.blob, f.name);
            status.textContent = '✓ קובץ הסימונים הורד.';
          }) }, 'הורד קובץ סימונים (DXF)'),
          h('a', { class: 'btn', href: 'tools/bricscad/trees.lsp', download: 'trees.lsp' }, 'הורד את trees.lsp'))) : null,
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'שכבת GIS'),
        h('div', { class: 'muted small' }, `${cur.trees.filter(t => t.lat != null).length} עצים עם נ"צ.`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.geojson([cur])], { type: 'application/geo+json' }), fileBase() + '.geojson') }, 'GeoJSON'),
          h('button', { class: 'btn', onclick: () => deliver(new Blob([Gis.kml([cur], cur.site)], { type: 'application/vnd.google-earth.kml+xml' }), fileBase() + '.kml') }, 'KML'),
          h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, async () => {
            await saveNow();
            status.textContent = 'מכין מפה…';
            status.textContent = await shareMap([cur], cur.site || 'סקר עצים');
          }) }, '🗺 מפת עצים לשיתוף'))),
      h('div', { class: 'card stack' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'בדיקה לפני הפקה'),
        warns.length ? h('ul', { class: 'warn-list' }, warns.map(w => h('li', {}, w))) : h('div', { class: 'okbox' }, 'הכול מלא.'))));
  }

  async function templateBytes() {
    const res = await fetch('template/survey.xltm');
    if (!res.ok) throw new Error('לא נמצאה התבנית');
    return Sig.patch(new Uint8Array(await res.arrayBuffer()));
  }

  // החלפות בשם הקובץ מהרשימה (s.nameRepl): גנ"י -> גן. גרשיים וגרש מכל סוג נחשבים זהים
  function nameRepl(s, text) {
    for (const x of (s.nameRepl || [])) {
      if (!x || !x.from) continue;
      const re = x.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/["״”“]/g, '["״”“]').replace(/['׳’]/g, "['׳’]");
      text = text.replace(new RegExp(re, 'g'), x.to || '');
    }
    return text.replace(/\s+/g, ' ').trim();
  }
  function fileBase(s) {
    s = s || cur;
    // שני סקרים עם אותו שם ותאריך (באותה תיקיית פרויקט) מקבלים שמות קבצים שונים
    const k = (s.odFolderK || 1) > 1 ? ' - ' + s.odFolderK : '';
    // סקר לבנייה (ori, 1.66): שם הקובץ הוא רק הכתובת, למשל "הרב קוק 82 קרית מוצקין"
    // בלי פסיק בין הרחוב לעיר (ori, 1.67.4)
    if (Construction.isConstruction(s)) return safeName(`${[s.street, s.city].map(x => (x || '').trim()).filter(Boolean).join(' ') || (s.site || '').replace(/,/g, ' ') || 'סקר עצים לבנייה'}${k}`);
    // סקר בטיחות (כללים של ori):
    // עריכה של קובץ מהארכיון / סקר ישן שיובא: אותו שם כמו בדרייב
    const orig = (s.source && s.source.file) || (s.imported && s.odSrcName);
    if (orig) return safeName(orig.replace(/\.xls[xm]?$/i, ''));
    const proj = s.project || '';
    // ויצו: סמל_התאריך בעוד שנה מיום הסקר_26
    // (1.184) כלל השם מהכישור של הרשימה שממנה נפתח הסקר (s.nameRule). בלי כישור: לפי שם הפרויקט
    const nr = s.nameRule || '';
    if ((nr === 'wizo' || (!nr && /ויצ"?ו/.test(proj))) && s.code) {
      const d = new Date((s.date || today()) + 'T12:00'); d.setFullYear(d.getFullYear() + 1);
      return safeName(`${s.code}_${d.getFullYear()}_${String(d.getMonth() + 1).padStart(2, '0')}_${String(d.getDate()).padStart(2, '0')}_26`) + k;
    }
    // ירושלים: סמל מוסד, שם מוסד וכתובת בלי עיר. אחרים: שם מוסד, כתובת ועיר
    const parts = nr === 'jlm' || (!nr && /ירושלים/.test(proj)) ? [s.code, s.siteName, s.street] : [s.siteName, s.street, s.city];
    return safeName(nameRepl(s, parts.filter(Boolean).join(' ')) || s.site || 'סקר בטיחות עצים') + k;
  }

  async function deliver(blob, name) {
    const file = new File([blob], shareName(name), { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && await DB.getKV('shareFiles', false)) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // עצים ותחומים "לא להתייחסות": נשמרים בסקר לגיבוי. בהפקה יוצאת רק הגרסה הנקייה (v1.71.0)
  const hasRef = s => (s.trees || []).some(t => t.ref) || (s.planPolys || []).some(p => p.ref);
  function reportView(s) {
    if (!hasRef(s) || s.inclRef === true) return s;
    return Object.assign({}, s, { trees: s.trees.filter(t => !t.ref), planPolys: (s.planPolys || []).filter(p => !p.ref) });
  }
  // גרסה להפקה: רק הנקייה (עצים "לא להתייחסות" לא נכנסים לקבצים)
  function refName(name) { return name.replace(/(\.[^.]+)$/, ' - ' + REF_SUFFIX + '$1'); }
  function refSets(s) {
    const clean = [Object.assign({}, s, { inclRef: false }), ''];
    // ori (v1.71.0): רק הגרסה הנקייה. "לא להתייחסות" נשמרים בסקר באפליקציה בלבד, בלי קובץ "כולל לא להתייחסות"
    return [clean];
  }

  // סקר לבנייה עם מדידה: קובץ המדידה המקורי וקובץ DXF של הסימונים, לתיקיית הסקר בגוגל דרייב ב"סיום סקר"
  async function planFiles(s) {
    if (!s || !s.plan || !Construction.isConstruction(s)) return [];
    const out = [];
    const o = await DB.getPhoto('plandwg:' + s.plan.id).catch(() => null);
    if (o && o.blob) out.push({ name: s.plan.file || o.name || 'מדידה.dwg', blob: o.blob });
    // סימונים נקיים בלבד (בלי "לא להתייחסות")
    const dxf = (v, suffix) => { if (v.trees.some(t => t.px != null) || (v.planPolys || []).length || v.planBound)
      out.push({ name: fileBase(s) + ' - סימונים במדידה' + suffix + '.dxf', blob: new Blob([Plan.markupDxf(v)], { type: 'application/dxf' }) }); };
    dxf(reportView(Object.assign({}, s, { inclRef: false })), '');
    return out;
  }

  // בונה את קובץ האקסל של סקר (משמש גם להורדה וגם לגוגל דרייב)
  async function buildReport(s) {
    // סקר לבנייה: קודם הייעוד שאולי שונה באקסל שבגוגל דרייב או ב-BricsCAD (עד כמה שניות)
    if (Construction.isConstruction(s) && s.id) { const live = (cur && cur.id === s.id) ? cur : s; await Sync.pullStatus(live).catch(() => null); }
    s = reportView(s);
    if (Construction.isConstruction(s)) {
      const res = await fetch('template/construction.xltm');
      if (!res.ok) throw new Error('לא נמצאה תבנית סקר הבנייה');
      const bytes = await Construction.buildWorkbook(await Sig.patch(new Uint8Array(await res.arrayBuffer())), s, async id => {
        // נחתכת ליחס של תא התמונה בנספח (כמו בסקר יציבות), כדי שתמונה 3:4 תמלא את התא כמו תמונה 9:16
        const b = await photoBlob(s, id);
        return b && ((await ReportPrint.shrink(b, 2000, Construction.PHOTO_ASPECT, 0.9).catch(() => null)) || b);
      });
      return { blob: new Blob([bytes], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }), name: fileBase(s) + '.xlsm', placed: 0 };
    }
    const r = await SurveyExcel.buildWorkbook(await templateBytes(), s, async (id, aspect) => {
      const p = await DB.getPhoto(id);
      let blob = await photoBlob(s, id);
      if (!blob) return null;
      // נחתכת ליחס של התא בנספח, כדי שכל התמונות ימלאו את התא באותה צורה
      if (aspect) blob = (await ReportPrint.shrink(blob, 2000, aspect, 0.9).catch(() => null)) || blob;
      return { blob, w: p && p.w, h: p && p.h };
    }, { embedPhotos: true });
    return { blob: new Blob([r.bytes], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }), name: fileBase(s) + '.xlsm', placed: r.placed };
  }

  // סקר לבנייה, טבלאות ותמונות בנפרד: אקסל בלי תמונות + PDF של התמונות שסומנו לדוח (באותו סדר ובאותן תוויות כמו בנספח באקסל)
  async function buildTablesFile(s, say) {
    s = reportView(s);
    say('מכין את האקסל בלי התמונות…');
    const res = await fetch('template/construction.xltm');
    if (!res.ok) throw new Error('לא נמצאה תבנית סקר הבנייה');
    const noPhotos = Object.assign({}, s, { cset: Object.assign({}, Construction.settingsOf(s), { embedPhotos: false }) });
    const bytes = await Construction.buildWorkbook(await Sig.patch(new Uint8Array(await res.arrayBuffer())), noPhotos, () => null);
    return { name: fileBase(s) + ' - טבלאות.xlsm', blob: new Blob([bytes], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }) };
  }
  // PDF של התמונות שסומנו לדוח (באותו סדר ובאותן תוויות כמו בנספח באקסל). null כשאין תמונות
  async function buildPhotosPdfFile(s, say) {
    s = reportView(s);
    const items = Construction.photoSlots(s.trees).map(sl => ({ label: sl.label, id: sl.photo.id }));
    if (!items.length) return null;
    const pdf = await ReportPrint.photosPdf(items, id => photoBlob(s, id), (i, n) => say(`מכין PDF של התמונות… ${i}/${n}`));
    // שם הקובץ לפי ori: "תמונות" ושם הפרויקט (הכתובת של הסקר)
    return { name: safeName(`תמונות - ${s.site || s.project || 'סקר עצים לבנייה'}`) + '.pdf', blob: pdf };
  }

  // סקר לבנייה: אקסל לטעינה במערכת יעלה (בלי "לא להתייחסות"). השם כמו בתוכנה במחשב: "טעינת עצים <שם הסקר>.xlsx"
  async function buildYaalaFile(s) {
    const v = reportView(Object.assign({}, s, { inclRef: false }));
    const res = await fetch('template/yaala.xlsx');
    if (!res.ok) throw new Error('לא נמצאה תבנית יעלה');
    const r = await Construction.buildYaala(new Uint8Array(await res.arrayBuffer()), v);
    return { blob: new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name: 'טעינת עצים ' + fileBase(s) + '.xlsx', count: r.count, skipped: r.skipped };
  }

  // סקר לבנייה: דוח PDF מלא (טבלאות + נספח תמונות), באותו שם כמו האקסל
  async function buildFullPdf(s, say) {
    const v = reportView(Object.assign({}, s, { inclRef: false }));
    const r = await ConstructionPdf.build(v, id => photoBlob(s, id), say);
    return { blob: r.blob, name: fileBase(s) + '.pdf', pages: r.pages };
  }

  // דוח PDF (אותו שם כמו האקסל, כדי שיופיעו אחד ליד השני בגוגל דרייב)
  async function buildPdf(s, onProgress) {
    if (Construction.isConstruction(s)) return null; // בסקר לבנייה יש רק אקסל
    const r = await ReportPrint.toPdf(reportView(s), id => photoBlob(s, id), onProgress);
    const pdf = { blob: r.blob, name: fileBase(s) + '.pdf', pages: r.pages, html: r.html };
    // ה-PDF האחרון של כל סקר נשמר בטאבלט, כדי שאפשר יהיה לפתוח ולשלוח אותו מתוך האפליקציה
    if (!s.inclRef || !hasRef(s)) try { await DB.setKV('pdf:' + s.id, Object.assign({ at: Date.now(), hash: Sync.hashSurvey(s) }, pdf)); pdfChanged(s.id); } catch (_) {}
    return pdf;
  }
  // דוח תקינות (לפי ori, 2026-11-12): מכתב אישור של עמוד אחד כמו באקסל "אישור תקינות" — בלי טבלת עצים, בלי מקרא ובלי נספח תמונות.
  // לא נשמר ב-'pdf:' ולא עולה לענן, והסקר עצמו לא משתנה
  async function buildCleanPdf(s, onProgress) {
    const v = reportView(Object.assign({}, s, { inclRef: false }));
    const r = await ReportPrint.toPdf(Object.assign({}, v, { trees: [] }), id => photoBlob(s, id), onProgress);
    return { blob: r.blob, name: fileBase(s) + ' - דוח תקינות.pdf', pages: r.pages, html: r.html };
  }
  const pdfListeners = new Set();
  function pdfChanged(id) { for (const f of [...pdfListeners]) f(id); }

  // ---------- צפייה ב-PDF ושליחה ----------
  // מייל / וואטסאפ: אתר לא יכול לצרף קובץ ישירות למייל או לוואטסאפ, אז נפתח חלון השיתוף של אנדרואיד עם הקובץ מצורף,
  // ובוחרים בו את Gmail או את וואטסאפ. את הבחירה האחרונה אנדרואיד מציג ראשונה
  // לפי ori: נושא = "סקר עצים <השנה שבה נשלח> <שם הגן> <כתובת> <עיר>", בגוף: שורה ריקה ואז "רצ"ב סקר עצים וחשבונית לתשלום".
  // כמה סקרים: "סקרי עצים <שנה> <מקום>, <מקום>…", ובגוף רשימת המקומות
  function whereOf(s) {
    const place = Core.placeOf(s);
    return [s.siteName, s.street, s.city].filter(Boolean).join(' ') || [place.name, place.address].filter(Boolean).join(' ') || s.site || '';
  }
  function mailText(surveys) {
    const y = new Date().getFullYear();
    if (surveys.length === 1) return { subject: `סקר עצים ${y} ${whereOf(surveys[0])}`.trim(), body: '\nרצ"ב סקר עצים וחשבונית לתשלום' };
    const ws = surveys.map(whereOf).filter(Boolean);
    const head = ws.length > 3 ? ws.slice(0, 2).join(', ') + ` ועוד ${ws.length - 2}` : ws.join(', ');
    return { subject: `סקרי עצים ${y} ${head}`.trim(), body: '\nרצ"ב סקרי עצים וחשבוניות לתשלום:\n' + ws.map(w => '- ' + w).join('\n') };
  }
  async function sharePdf(s, pdf, via) {
    const file = new File([pdf.blob], shareName(pdf.name), { type: 'application/pdf' });
    const { subject, body } = mailText([s]);
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      // בוואטסאפ אין נושא, אז הנושא נכנס כשורה ראשונה בהודעה
      const data = { files: [file], title: subject, text: via === 'mail' ? body : subject + '\n' + body };
      try { await navigator.share(data); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    // אין שיתוף קבצים בדפדפן הזה: מורידים את הקובץ, ובמייל פותחים הודעה חדשה עם נושא (את הקובץ מצרפים מההורדות)
    downloadFile(pdf.blob, pdf.name);
    if (via === 'mail') location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    toast('הקובץ הורד. צרף אותו מתיקיית ההורדות.', 5000);
  }
  // שיתוף כמה קבצים יחד בחלון השיתוף של אנדרואיד (או הורדה, כשאין שיתוף קבצים)
  async function shareFilesTogether(files, subject, body) {
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files, title: subject, text: body }); return true; }
      catch (e) { if (e.name === 'AbortError') return true; if (e.name !== 'NotAllowedError') throw e; return false; }
    }
    for (const f of files) downloadFile(f, f.name);
    location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    toast('הקבצים הורדו. צרף אותם מתיקיית ההורדות.', 5000);
    return true;
  }

  // ה-PDF של סקר לשליחה: השמור בטאבלט אם הסקר לא השתנה, אחרת מגוגל דרייב, ואם אין שם, מפיקים מחדש
  async function pdfForSend(s, say) {
    const clean = refSets(s)[0][0];
    const last = await DB.getKV('pdf:' + s.id, null);
    if (last && last.blob && (last.hash === Sync.hashSurvey(clean) || last.hash === Sync.hashSurvey(s))) return last;
    const name = fileBase(clean) + '.pdf';
    say('מוריד מגוגל דרייב…');
    const b = await Sync.cloudPdf(s, name);
    if (b && b.size) return { blob: new Blob([b], { type: 'application/pdf' }), name };
    return buildPdf(clean, (i, n) => say(`מפיק PDF… ${i}/${n}`));
  }

  // ---------- PDF אחד לכמה סקרים (1.175, ori) ----------
  // מתוך רשימת עבודה: הסקרים שנבחרו, אחד אחרי השני, בקובץ PDF אחד. גם סקר שלא נעשה לו "סיום סקר".
  // לכל סקר: ה-PDF השמור אם הסקר לא השתנה, אחרת מגוגל דרייב, אחרת מופק מחדש (כמו בשליחה). סקר לבנייה: ה-PDF המלא
  // ה-PDF של סקר אחד לשליחה / לאיחוד: סקר לבנייה = ה-PDF המלא
  function surveyPdf(s, say) { return Construction.isConstruction(s) ? buildFullPdf(s, say) : pdfForSend(s, say); }
  async function combinedPdf(surveys, name, say) {
    say = say || (() => {});
    await PdfVec.loadLibs();
    const { PDFDocument } = window.PDFLib;
    const out = await PDFDocument.create();
    const html = [], failed = [], used = [];
    let allHtml = true;
    for (let i = 0; i < surveys.length; i++) {
      const s = surveys[i], tag = `${i + 1}/${surveys.length} ${s.siteName || s.site || ''}`.trim();
      const sayI = t => say(`${tag}: ${t}`);
      try {
        sayI('מכין PDF…');
        const pdf = await surveyPdf(s, sayI);
        if (!pdf || !pdf.blob) throw new Error('אין PDF');
        const src = await PDFDocument.load(new Uint8Array(await pdf.blob.arrayBuffer()), { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach(pg => out.addPage(pg));
        if (Array.isArray(pdf.html) && pdf.html.length === pages.length) html.push(...pdf.html); else allHtml = false;
        used.push(s);
      } catch (e) { failed.push({ s, err: (e && e.message) || String(e) }); }
    }
    if (!used.length) return { failed };
    say('מאחד לקובץ אחד…');
    const bytes = await out.save();
    return { blob: new Blob([bytes], { type: 'application/pdf' }), name: safeName(name || 'סקרי עצים') + '.pdf', pages: out.getPageCount(), html: allHtml ? html : null, surveys: used, failed };
  }
  // צפייה ב-PDF המאוחד: תמיד בתוך האפליקציה (ori, 1.177). כשיש את עמודי ה-HTML — כמו אחרי סיום סקר,
  // אחרת (PDF מגוגל דרייב / סקר לבנייה) העמודים מצוירים מתוך הקובץ עצמו (pdf.js), בלי לפתוח אפליקציה חיצונית
  function viewCombined(pdf) {
    const share = async () => {
      const file = new File([pdf.blob], shareName(pdf.name), { type: 'application/pdf' });
      const { subject, body } = mailText(pdf.surveys);
      if (!(await shareFilesTogether([file], subject, body))) downloadFile(pdf.blob, pdf.name);
    };
    const view = pdf.html ? PdfVec.view(pdf.html, { rootId: 'printRoot' }) : null;
    const pages = view ? null : h('div', { class: 'pdfv-pages', style: '--z:1' });
    const close = () => { ov.remove(); if (view) view.cleanup(); window.removeEventListener('hashchange', close); };
    window.addEventListener('hashchange', close);
    const ov = h('div', { class: 'pdfv' },
      h('div', { class: 'annot-bar' },
        h('button', { class: 'txt', onclick: close }, 'סגור'),
        h('span', { class: 'sp pdfv-title' }, `${pdf.surveys.length} סקרים · ${pdf.pages} עמודים`),
        h('button', { class: 'txt', onclick: share }, '✉ שליחה'),
        h('button', { class: 'txt', title: 'הורדה', 'aria-label': 'הורדה', onclick: () => downloadFile(pdf.blob, pdf.name) }, '⬇')),
      view || pages);
    document.body.append(ov);
    if (pages) {
      const wait = h('div', { class: 'small', style: 'color:#fff' }, 'טוען עמודים…');
      pages.append(wait);
      ListDocs.showPdf(pages, pdf.blob, h).then(() => wait.remove())
        .catch(e => { wait.textContent = '⚠ ' + ((e && e.message) || e); });
    }
  }

  // ---------- שליחת כמה סקרים במייל אחד ----------
  async function renderMultiSend(pre) {
    const app = $('#app');
    const msg = h('div', { class: 'muted small', role: 'status' });
    const status = h('div', { class: 'small', role: 'status' });
    const q = h('input', { class: 'in', type: 'search', placeholder: 'סינון: סמל, שם, רחוב, עיר, פרויקט' });
    const list = h('div', { class: 'stack' });
    const picked = h('div', { class: 'small' });
    const sel = new Set(pre ? [pre] : []);
    let entries = [];
    const btnMail = h('button', { class: 'btn primary big', disabled: true }, '✉ שליחה במייל');
    app.replaceChildren(bar('שליחת כמה סקרים', pre ? '#/s/' + encodeURIComponent(pre) + '/export' : '#/'), h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
      h('div', { class: 'card stack' },
        h('div', { class: 'small' }, 'בחר את הסקרים ששולחים לאותו אדם. ה-PDF של כל סקר מצורף לאותו מייל (סקרי בנייה לא נכללים, יש בהם רק אקסל).'),
        picked, h('div', { class: 'row' }, btnMail), status),
      q, msg, list));
    const hay = e => [e.code, e.siteName, e.street, e.city, e.project, e.site].join(' ').toLowerCase();
    const byId = new Map();
    const upd = () => {
      btnMail.disabled = !sel.size;
      picked.replaceChildren(...(sel.size ? [h('b', {}, `נבחרו ${sel.size}: `), [...sel].map(id => byId.get(id)).filter(Boolean).map(e => e.siteName || e.site || 'סקר ללא שם').join(' · ')] : ['עוד לא נבחרו סקרים']));
    };
    const LIMIT = 80;
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = entries.filter(e => sel.has(e.id) || words.every(w => hay(e).includes(w)));
      const more = shown.length - LIMIT;
      list.replaceChildren(...shown.slice(0, LIMIT).map(e => h('label', { class: 'card row', style: 'gap:12px;align-items:flex-start;cursor:pointer' },
        h('input', { type: 'checkbox', checked: sel.has(e.id), style: 'width:24px;height:24px;flex:none', onchange: ev => { ev.target.checked ? sel.add(e.id) : sel.delete(e.id); upd(); } }),
        h('span', {}, h('b', {}, e.siteName || e.site || 'סקר ללא שם'), h('br'),
          h('span', { class: 'muted small' }, [e.project, e.code ? 'סמל ' + e.code : null, [e.street, e.city].filter(Boolean).join(', '), fmtDate(e.date), `${e.trees || 0} עצים`].filter(Boolean).join(' · '))))),
        more > 0 ? h('div', { class: 'muted small', style: 'text-align:center' }, `ועוד ${more} סקרים. הקלד בסינון כדי למצוא סקר.`) : '');
      upd();
    };
    q.addEventListener('input', draw);
    msg.textContent = 'טוען…';
    // הסקרים שבטאבלט, ובנוסף כל הסקרים שבענן
    const local = await DB.allSurveys();
    let cloud = [];
    if (await OD.connected() && navigator.onLine) {
      try { cloud = await Sync.cloudIndex(); } catch (e) { msg.textContent = 'הטעינה מהענן נכשלה (' + e.message + '). מוצגים רק הסקרים שבטאבלט.'; }
    }
    for (const e of cloud) if (!e.deleted) byId.set(e.id, e);
    for (const s of local) {
      if (s.deleted) { byId.delete(s.id); continue; }
      byId.set(s.id, Object.assign({}, byId.get(s.id) || {}, { id: s.id, project: s.project, code: s.code, siteName: s.siteName || s.site, street: s.street, city: s.city, site: s.site, date: s.date, type: Construction.typeOf(s), trees: s.trees.filter(Core.hasContent).length, updated: s.updated }));
    }
    for (const [id, e] of byId) if (e.type === 'construction') byId.delete(id);
    entries = [...byId.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updated || 0) - (a.updated || 0));
    if (!/נכשלה/.test(msg.textContent)) msg.textContent = entries.length ? '' : 'אין סקרים.';
    draw();

    async function prepare() {
      const out = [];
      let i = 0;
      for (const id of sel) {
        const e = byId.get(id); i++;
        const label = e.siteName || e.site || 'סקר';
        const say = t => { status.textContent = `${i}/${sel.size} ${label}: ${t}`; };
        say('טוען…');
        const s = await Sync.loadSurvey(e);
        if (!s) throw new Error(`הסקר "${label}" לא נמצא`);
        try { out.push({ s, pdf: await pdfForSend(s, say) }); }
        catch (err) { throw new Error(`ה-PDF של "${label}" לא הופק: ${err.message}`); }
      }
      status.textContent = `✓ ${out.length} קבצי PDF מוכנים.`;
      return out;
    }
    const run = fn => async () => {
      btnMail.disabled = true;
      try { await fn(await prepare()); } catch (err) { console.error(err); status.textContent = 'נכשל: ' + err.message; }
      finally { upd(); }
    };
    // כמו בשליחה של סקר אחד: חלון השיתוף של אנדרואיד עם כל הקבצים מצורפים, ובוחרים בו Gmail (ושם מוסיפים נמען וחשבונית)
    const shareAll = via => run(async items => {
      const files = items.map(it => new File([it.pdf.blob], shareName(it.pdf.name), { type: 'application/pdf' }));
      const t = mailText(items.map(it => it.s));
      const text = via === 'mail' ? t.body : t.subject + '\n' + t.body;
      // אחרי הכנה ארוכה הדפדפן לא מאפשר לפתוח שיתוף בלי לחיצה נוספת
      if (!(await shareFilesTogether(files, t.subject, text))) {
        const b = h('button', { class: 'btn primary big', onclick: async () => { b.remove(); await shareFilesTogether(files, t.subject, text); } }, via === 'mail' ? 'לחץ לפתיחת המייל' : 'לחץ לשליחה בוואטסאפ');
        status.append(' ', b);
      }
    });
    btnMail.onclick = shareAll('mail');
  }

  // בחירת תיקייה בגוגל דרייב לחיפוש בארכיון: נכנסים לתיקיות ובוחרים
  // onPick: במקום תיקיית הארכיון בהגדרות (למשל תיקייה של רשימת עבודה). start: תיקייה להתחיל בה
  async function pickDriveFolder(onPick, start, note) {
    if (!navigator.onLine) { toast('אין קליטה'); return; }
    const stack = [{ id: null, name: 'הדרייב שלי' }];
    if (start && start.id) stack.push({ id: start.id, name: start.name });
    // רשת קבועה (לא שורה שנשברת): הכפתורים לא זזים כשמצביעים עליהם או כשמופיע פס גלילה
    const list = h('div', { class: 'drive-pick', style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;align-content:start;max-height:55vh;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;padding:2px' });
    const title = h('b', {});
    const close = () => ov.remove();
    const choose = h('button', { class: 'btn primary', onclick: async () => {
      const cur = stack[stack.length - 1];
      const val = cur.id ? { id: cur.id, name: stack.slice(1).map(x => x.name).join(' / ') } : null;
      if (onPick) { close(); onPick(val); return; }
      await DB.setKV('gdArchive', val);
      close(); renderSettings();
    } }, 'בחר את התיקייה הזו');
    const draw = async () => {
      const cur = stack[stack.length - 1];
      title.textContent = stack.map(x => x.name).join(' / ');
      list.replaceChildren(h('div', { class: 'muted small', style: 'grid-column:1/-1' }, 'טוען…'));
      try {
        const folders = (await OD.children(cur.id)).filter(x => x.folder);
        list.replaceChildren(...[
          stack.length > 1 ? h('button', { class: 'btn', onclick: () => { stack.pop(); draw(); } }, '⬆ חזרה') : null,
          ...folders.map(x => h('button', { class: 'btn', type: 'button', style: 'justify-content:flex-start;min-width:0;white-space:normal;text-align:start;overflow-wrap:anywhere', onclick: () => { stack.push({ id: x.id, name: x.name }); draw(); } }, '📁 ' + x.name)),
          folders.length ? null : h('div', { class: 'muted small', style: 'grid-column:1/-1' }, 'אין כאן תתי תיקיות')].filter(Boolean));
      } catch (e) { list.replaceChildren(h('div', { style: 'grid-column:1/-1' }, (e instanceof OD.AuthError ? 'צריך להתחבר לגוגל דרייב. ' : 'נכשל: ') + e.message)); }
    };
    const ov = h('div', { style: 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:90;display:flex;align-items:center;justify-content:center;padding:16px' },
      h('div', { class: 'card stack', style: 'width:min(560px,100%)' },
        h('div', { class: 'muted small' }, note || 'הסקרים הישנים יחופשו רק בתיקייה שתבחר ובכל התיקיות שבתוכה'),
        title, list, h('div', { class: 'row' }, choose, h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    document.body.append(ov);
    draw();
  }

  function downloadFile(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  async function viewPdf(s, pdf) {
    // PDF חדש (וקטורי): מציגים את העמודים מה-HTML שממנו נוצר. PDF ישן (תמונות): מחלצים את התמונות
    const view = pdf.html ? PdfVec.view(pdf.html, { rootId: 'printRoot' }) : null;
    const urls = view ? [] : (await ReportPrint.pdfPages(pdf.blob)).map(b => URL.createObjectURL(b));
    const close = () => { ov.remove(); urls.forEach(u => URL.revokeObjectURL(u)); if (view) view.cleanup(); window.removeEventListener('hashchange', close); };
    window.addEventListener('hashchange', close);
    const ov = h('div', { class: 'pdfv' },
      h('div', { class: 'annot-bar' },
        h('button', { class: 'txt', onclick: close }, 'סגור'),
        h('span', { class: 'sp pdfv-title' }, `${pdf.pages} עמודים`),
        h('button', { class: 'txt', onclick: () => sharePdf(s, pdf, 'mail') }, '✉ שליחה'),
        h('button', { class: 'txt', title: 'הורדה', 'aria-label': 'הורדה', onclick: () => downloadFile(pdf.blob, pdf.name) }, '⬇')),
      view || h('div', { class: 'pdfv-pages' }, urls.map((u, i) => h('img', { src: u, alt: `עמוד ${i + 1}` }))));
    document.body.append(ov);
  }

  // בלשונית הפקת דוח: ה-PDF האחרון של הסקר (גם זה שנוצר ב"סיום סקר"), עם צפייה ושליחה
  function pdfBox(s) {
    const box = h('div', { class: 'stack' });
    let drawn = false;
    const draw = async () => {
      if (drawn && !box.isConnected) { pdfListeners.delete(onCh); return; }
      drawn = true;
      const pdf = await DB.getKV('pdf:' + s.id, null);
      // שליחה של כמה סקרים יחד: מופיעה בכל סקר, גם לפני שהופק לו PDF
      const multi = h('button', { class: 'btn', onclick: () => go('#/multi/' + encodeURIComponent(s.id)) }, '✉ שליחת כמה סקרים ביחד');
      if (!pdf || !pdf.blob) { box.replaceChildren(h('div', { class: 'row' }, multi)); return; }
      const hm = new Date(pdf.at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const stale = pdf.hash !== Sync.hashSurvey(s);
      box.replaceChildren(
        h('div', { class: 'small' }, `PDF אחרון: ${hm}, ${pdf.pages} עמודים.`, stale ? h('span', { style: 'color:var(--danger)' }, ' הסקר השתנה מאז. לחץ "הפק PDF" כדי לעדכן.') : null),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => viewPdf(s, pdf) }, '👁 הצג PDF'),
          // לפי ori: כפתור שליחה אחד. בחלון השיתוף בוחרים Gmail, וואטסאפ או כל אפליקציה אחרת
          h('button', { class: 'btn', onclick: () => sharePdf(s, pdf, 'mail') }, '✉ שליחה במייל'),
          multi));
    };
    const onCh = id => { if (id === s.id) draw(); };
    pdfListeners.add(onCh);
    draw();
    return box;
  }

  async function exportZip(status) {
    await saveNow();
    status.textContent = 'אורז את התמונות…';
    try {
      const zip = new JSZip();
      const used = new Set();
      // מספור כמו בנספח: עם תמונות בקובץ, לפי התמונות שסומנו; בלי, לפי משבצות התבנית
      // סקר לבנייה: שם הקובץ = מספר העץ, כמו הנתיב בתבנית (Pictures\<מספר>.jpg)
      const seenN = new Map();
      const constructionName = sl => {
        const n = Construction.pictureName(sl.label).replace(/[\\/:*?"<>|]/g, '_') || 'x';
        const k = (seenN.get(n) || 0) + 1; seenN.set(n, k);
        return k === 1 ? n : `${n}_${k}`;
      };
      const pairs = Construction.isConstruction(cur) ? Construction.photoSlots(cur.trees).map(sl => [constructionName(sl), sl.photo])
        : true ? Core.reportSlots(cur.trees).map(sl => [sl.index, sl.photo])
        : Core.slotsOf(cur.trees).map(sl => [sl.index, Core.photoForSlot(sl)]);
      for (const [n, p] of pairs) {
        if (!p) continue;
        const b = await photoBlob(cur, p.id);
        if (b) { zip.file(n + '.jpg', b); used.add(p.id); }
      }
      // שאר התמונות בתיקייה extra, לפי מספר העץ (שמות באנגלית כדי שווינדוס יפתח את ה-ZIP בלי ג'יבריש)
      for (const t of Core.sortTrees(cur.trees)) {
        let k = 1;
        for (const p of t.photos || []) {
          if (used.has(p.id)) continue;
          const b = await photoBlob(cur, p.id);
          if (b) zip.file(`extra/tree_${String(t.num || 'x').replace(/[^0-9,-]+/g, '') || 'x'}${Core.photoSub(t, p) ? '_' + Core.photoSub(t, p) : ''}_${k++}.jpg`, b);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      await deliver(blob, fileBase() + ' - תמונות.zip');
      status.textContent = 'קובץ התמונות הורד. התמונות ממוספרות לפי סדר הנספח, כמו בתיקיית Pictures במחשב.';
    } catch (e) {
      status.textContent = 'נכשל: ' + e.message;
    }
  }

  // ---------- הגדרות וגיבוי ----------
  // (1.209 ori) מפה וניתוב לאופליין: מפת כל הארץ (js/offmap.js) + רשת הכבישים (js/roads.js). משמשות לבד כשאין קליטה
  function offlineCard() {
    const mb = b => Math.round(b / 1048576) + 'MB';
    const mapSt = h('div', { class: 'small' }, 'בודק…'), roadSt = h('div', { class: 'small' }, 'בודק…');
    const bar = h('progress', { max: 100, value: 0, style: 'width:100%', hidden: true });
    let busy = false;
    async function show() {
      const m = window.OffMap ? await OffMap.status().catch(() => ({})) : {};
      mapSt.textContent = m.have ? `✓ מפת כל הארץ בטאבלט (${mb(m.ix.bytes || 0)}, מעודכנת ל-${m.ix.built || '?'})` : '✗ מפת כל הארץ עוד לא בטאבלט';
      const r = window.Roads && await Roads.have().catch(() => false);
      const ri = window.Roads && Roads.info();
      roadSt.textContent = r ? '✓ רשת הכבישים לניתוב בטאבלט' + (ri && ri.built ? ` (מעודכנת ל-${ri.built})` : '') : '✗ רשת הכבישים לניתוב עוד לא בטאבלט';
    }
    const dl = h('button', { class: 'btn primary', onclick: async () => {
      if (busy) return; busy = true; dl.disabled = true; bar.hidden = false;
      try {
        if (navigator.onLine === false) throw new Error('צריך קליטה (עדיף Wi‑Fi)');
        mapSt.textContent = 'מוריד את מפת כל הארץ…';
        await OffMap.download((d, n) => { bar.value = Math.round(d / n * 100); mapSt.textContent = `מוריד את מפת כל הארץ… ${mb(d)} מתוך ${mb(n)}`; });
        roadSt.textContent = 'מוריד את רשת הכבישים…';
        await Roads.load({ check: true });
        toast('המפה והניתוב לאופליין מוכנים. כשאין קליטה הם ישמשו לבד', 4000);
      } catch (e) { toast('ההורדה נעצרה: ' + e.message + '. לחיצה נוספת ממשיכה מאיפה שנעצר', 6000); }
      busy = false; dl.disabled = false; bar.hidden = true; show();
    } }, '⬇ הורד / עדכן מפה וניתוב לאופליין');
    const del = h('button', { class: 'btn', onclick: async () => { if (!confirm('למחוק מהטאבלט את מפת כל הארץ? (רשת הכבישים נשארת)')) return; await OffMap.remove(); show(); } }, 'מחק מפה');
    show();
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0;font-size:20px' }, 'מפה וניתוב לאופליין'),
      h('div', { class: 'muted small' }, 'מפת כל הארץ (OpenStreetMap, כ-150MB) ורשת הכבישים לסידור המסלול. כשאין קליטה או שגוגל לא נטען, המפה מופיעה לבד בכל המפות באפליקציה, והסידור האוטומטי מחושב בטאבלט. עם קליטה רואים את גוגל כרגיל. עדיף להוריד ב-Wi‑Fi, ולעדכן פעם בכמה חודשים.'),
      mapSt, roadSt, bar, h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, dl, del));
  }
  async function renderSettings() {
    const app = $('#app');
    const token = await DB.getKV('tgToken', '');
    const chatName = await DB.getKV('tgChatName', '');
    const chat = await DB.getKV('tgChat', '');
    const tgStatus = h('div', { class: 'small', role: 'status' }, chat ? `✓ מחובר לצ'אט: ${chatName || chat}` : '');
    const tokenIn = h('input', { class: 'in', value: token, placeholder: '123456:ABC…', dir: 'ltr', autocomplete: 'off' });
    const chk = (key, def, label) => h('label', { class: 'row', style: 'cursor:pointer' },
      h('input', { type: 'checkbox', style: 'width:24px;height:24px', checked: undefined, onchange: e => DB.setKV(key, e.target.checked), oncreate: null }), label);
    const annotateAfter = chk('annotateAfter', true, 'אחרי צילום לפתוח מסך סימון על התמונה (קווים וחצים)');
    annotateAfter.firstChild.checked = await DB.getKV('annotateAfter', true);
    const inAppCamera = chk('inAppCamera', true, 'מצלמה מהירה בתוך האפליקציה (צילום ברצף). כבוי = אפליקציית המצלמה של המכשיר');
    inAppCamera.firstChild.checked = await DB.getKV('inAppCamera', true);
    const camFast = chk('camFast', true, 'צילום מיידי: התמונה נלקחת ברגע הלחיצה (הפריים החד ביותר מהמצלמה). כבוי = הצילום של המצלמה עצמה, שלוקח כמה שניות');
    camFast.firstChild.checked = await DB.getKV('camFast', true);
    const curOrient = await DB.getKV('orientLock', 'start');
    const orientSel = h('select', { class: 'in', onchange: async e => { await DB.setKV('orientLock', e.target.value); applyOrientation(); toast('נשמר'); } },
      [['start', 'נעול בכיוון שבו האפליקציה נפתחה'], ['portrait', 'תמיד לאורך'], ['landscape', 'תמיד לרוחב'], ['any', 'מסתובב עם הטאבלט']]
        .map(([v, l]) => h('option', { value: v, selected: v === curOrient ? '' : null }, l)));
    const geminiIn = h('input', { class: 'in', value: await DB.getKV('geminiKey', ''), dir: 'ltr', placeholder: 'AIza…', autocomplete: 'off' });
    const geminiStatus = h('div', { class: 'small', role: 'status' });
    const shareFiles = chk('shareFiles', false, 'במקום הורדה, לפתוח את תפריט השיתוף (לשליחה לדרייב, וואטסאפ וכו\')');
    shareFiles.firstChild.checked = await DB.getKV('shareFiles', false);
    const speciesTa = h('textarea', { class: 'in', style: 'min-height:140px' });
    speciesTa.value = (await DB.getKV('species', null) || SPECIES_SEED).join('\n');
    const cNotesTa = h('textarea', { class: 'in', style: 'min-height:110px' });
    cNotesTa.value = (await DB.getKV('constructionNotes', null) || CONSTRUCTION_NOTES_SEED).join('\n');
    const phrasesTa = h('textarea', { class: 'in', style: 'min-height:140px' });
    phrasesTa.value = (await DB.getKV('phrases', null) || PHRASE_SEED).join('\n');
    const backupStatus = h('div', { class: 'small', role: 'status' });
    const odClientIn = h('input', { class: 'in', value: await OD.clientId(), dir: 'ltr', placeholder: '1234567890-xxxx.apps.googleusercontent.com', autocomplete: 'off' });
    const odSecretIn = h('input', { class: 'in', value: await OD.clientSecret(), dir: 'ltr', placeholder: 'GOCSPX-…', autocomplete: 'off' });
    const hasSecret = !!(await OD.clientSecret());
    // פרטי החיבור לגוגל מוסתרים; נפתחים רק בלחיצה על "החלף" (או כשעוד אין סוד במכשיר הזה)
    const credBox = h('div', { class: 'stack', hidden: hasSecret },
      field('מזהה הלקוח מגוגל (Client ID). מובנה באפליקציה, משנים רק אם יוצרים לקוח חדש', odClientIn),
      field('הסוד מגוגל (Client secret). מקלידים פעם אחת בכל מכשיר', odSecretIn));
    const credLine = h('div', { class: 'row small' },
      h('span', {}, 'פרטי החיבור לגוגל: ' + (hasSecret ? 'שמורים במכשיר' : 'חסר הסוד (Client secret)')),
      h('button', { class: 'btn', onclick: () => { credBox.hidden = !credBox.hidden; } }, 'החלף'));
    const archive = await DB.getKV('gdArchive', null);
    const archLine = h('div', { class: 'row small' },
      h('span', {}, 'תיקיית הארכיון לחיפוש סקרים ישנים: ', h('b', {}, archive ? archive.name : 'כל הדרייב')),
      h('button', { class: 'btn', onclick: () => pickDriveFolder() }, 'בחר תיקייה'),
      archive ? h('button', { class: 'btn', onclick: async () => { await DB.setKV('gdArchive', null); renderSettings(); } }, 'כל הדרייב') : null);
    const odRootIn = h('input', { class: 'in', value: await DB.getKV('odRoot', 'סקרי עצים') });
    const odConnected = await OD.connected();
    const odUser = await DB.getKV('odUser', '');
    const hasSig = await Sig.load();
    const sigInput = h('input', { type: 'file', accept: 'image/png', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      try { await Sig.set(f); toast('החתימה נשמרה במכשיר ובגוגל דרייב'); renderSettings(); } catch (err) { toast(err.message, 4000); }
    } });
    const odStatus = h('div', { class: 'small', role: 'status' },
      Sync.state.odNeedsLogin ? 'צריך להתחבר מחדש.' : odConnected ? `✓ מחובר${odUser ? ' כ-' + odUser : ''}` : '');

    app.replaceChildren(
      bar('הגדרות', '#/'),
      h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'בוט טלגרם'),
          h('ol', { class: 'small', style: 'margin:0;padding-inline-start:20px' },
            h('li', {}, 'פותחים בוט חדש לגיבוי ב-BotFather (/newbot) ומדביקים כאן את הטוקן שלו. אפשר להדביק את כל ההודעה של BotFather.'),
            h('li', {}, 'שולחים לבוט בטלגרם הודעה כלשהי, למשל /start, מהחשבון או מהקבוצה שאליה התמונות צריכות להגיע.'),
            h('li', {}, 'לוחצים "חבר".')),
          field('טוקן הבוט', tokenIn),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => {
              // הטוקן נראה כך: 123456789:AAH...  מחלצים אותו גם מתוך הודעה שלמה של BotFather או עם רווחים
              const raw = tokenIn.value;
              const mt = raw.match(/\d{6,12}:[A-Za-z0-9_-]{30,}/) || raw.replace(/\s+/g, '').match(/\d{6,12}:[A-Za-z0-9_-]{35}/);
              if (!mt) { tgStatus.textContent = raw ? 'זה לא נראה כמו טוקן. טוקן נראה כך: 123456789:AAH... (מספר, נקודתיים, אותיות)' : ''; return; }
              const tk = mt[0];
              tokenIn.value = tk;
              tgStatus.textContent = 'בודק…';
              try {
                const me = await TG.getMe(tk);
                const c = await TG.findChat(tk);
                if (!c) { tgStatus.textContent = `הבוט @${me.username} תקין, אבל לא מצאתי הודעה אליו. שלח לו /start ולחץ שוב.`; return; }
                await DB.setKV('tgToken', tk); await DB.setKV('tgChat', c.id); await DB.setKV('tgChatName', c.name || '');
                Sync.settingsChanged(); // אותו טוקן בכל המכשירים
                await TG.sendText(tk, c.id, '✓ אפליקציית סקר העצים מחוברת. כל תמונה שמצלמים באפליקציה תגובה לכאן.');
                Sync.kick(true);
                tgStatus.textContent = `✓ מחובר לצ'אט: ${c.name || c.id} דרך @${me.username}`;
              } catch (e) { tgStatus.textContent = 'החיבור נכשל: ' + e.message; }
            } }, 'חבר'),
            token ? h('button', { class: 'btn', onclick: async () => {
              if (!confirm('לנתק את הטלגרם בכל המכשירים?')) return;
              await DB.setKV('tgToken', ''); await DB.setKV('tgChat', ''); await DB.setKV('tgChatName', ''); Sync.settingsChanged(); renderSettings();
            } }, 'נתק') : null),
          h('div', { class: 'muted small' }, 'הטוקן נשמר גם בגוגל דרייב, כך שבכל מכשיר שמתחבר לגוגל דרייב הטלגרם מתחבר לבד. החלפת טוקן כאן מעדכנת את כל המכשירים.'),
          tgStatus),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'גוגל דרייב'),
          h('div', { class: 'muted small' }, `אקסל ו-PDF נשמרים בתיקיית הדוחות, בשתי תיקיות ראשיות: "${Sync.TYPE_DIRS.safety}" (תיקייה לכל פרויקט, ובתוכה קב"ט ושכונה לפי הרשימה) ו"${Sync.TYPE_DIRS.build}" (תיקייה לכל פרויקט, ובתוכה תיקייה לכל סקר). הנתונים, התמונות וההגדרות המשותפות נשמרים בתיקייה "גיבוי אפליקציית סקרי עצים".`),
          odConnected ? splitLine() : null,
          odStatus,
          credLine, credBox,
          archLine,
          field('תיקיית הדוחות בגוגל דרייב (אקסל ו-PDF; הגיבוי נשמר בנפרד ב"גיבוי אפליקציית סקרי עצים")', odRootIn),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => {
              // מזהה זהה למובנה לא נשמר, כדי שעדכון של המזהה המובנה יגיע לכל המכשירים
              const cid = odClientIn.value.trim();
              await DB.setKV('gdClientId', cid === OD.defaultClientId ? '' : cid); await DB.setKV('gdClientSecret', odSecretIn.value.trim());
              if (!odSecretIn.value.trim()) { credBox.hidden = false; odSecretIn.focus(); odStatus.textContent = 'הדבק את הסוד (Client secret) מגוגל ולחץ שוב.'; return; } await DB.setKV('odRoot', odRootIn.value.trim() || 'סקרי עצים');

              if (!navigator.onLine) { odStatus.textContent = 'צריך קליטה כדי להתחבר.'; return; }
              await saveNow();
              try { await OD.beginLogin(); } catch (e) { odStatus.textContent = e.message; }
            } }, odConnected && !Sync.state.odNeedsLogin ? 'התחבר מחדש' : 'התחבר לגוגל דרייב'),
            odConnected ? h('button', { class: 'btn', onclick: async () => { await OD.logout(); renderSettings(); } }, 'נתק') : null,
            h('button', { class: 'btn', onclick: async () => { await DB.setKV('odRoot', odRootIn.value.trim() || 'סקרי עצים'); toast('נשמר'); } }, 'שמור תיקייה'))),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'חתימה וחותמת'),
          h('div', { class: 'muted small' }, 'נכנסת לדוחות ולהצעות המחיר. נשמרת רק במכשיר ובתיקיית הגיבוי בגוגל דרייב, לא באתר של האפליקציה. מכשיר שמתחבר לגוגל דרייב טוען אותה לבד. קובץ PNG עם רקע שקוף.'),
          hasSig ? h('img', { src: Sig.src, alt: 'חתימה וחותמת', style: 'max-width:180px;max-height:160px;background:#fff;border:1px solid var(--line, #ddd);border-radius:8px;padding:6px' })
            : h('div', { class: 'small' }, 'אין חתימה במכשיר הזה.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: () => { sigInput.value = ''; sigInput.click(); } }, hasSig ? 'החלף' : 'הוסף חתימה')),
          sigInput),
        !VOICE_UI ? null : h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'מצב דיבור (Gemini)'),
          h('div', { class: 'muted small' }, 'המפתח עובר לבד לשאר המכשירים דרך גוגל דרייב. עם מפתח, מצב הדיבור מקליט כל משפט ושולח אותו ל-Gemini של גוגל, שמבין עברית מדוברת וממלא מספר עץ, מין, מיקום, ממצאים וטיפול. בלי מפתח: זיהוי הדיבור של הדפדפן. מפתח חינמי: ',
            h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'aistudio.google.com/apikey')),
          field('מפתח Gemini API', geminiIn),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => {
              const k = geminiIn.value.trim();
              await DB.setKV('geminiKey', k);
              Sync.geminiChanged(); // אותו מפתח בכל המכשירים (דרך גוגל דרייב)
              if (!k) { geminiStatus.textContent = 'נמחק. מצב הדיבור ישתמש בזיהוי של הדפדפן.'; return; }
              geminiStatus.textContent = 'בודק…';
              try { geminiStatus.textContent = (await Gemini.test(k)) ? '✓ המפתח עובד' : 'המפתח נשמר, אבל לא התקבלה תשובה'; }
              catch (e) { geminiStatus.textContent = 'המפתח נשמר, אבל הבדיקה נכשלה: ' + e.message; }
            } }, 'שמור ובדוק')),
          geminiStatus),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'עבודה בשטח'),
          inAppCamera, camFast, annotateAfter, shareFiles, field('כיוון המסך באפליקציה', orientSel)),
        offlineCard(),
        cadCard(),
        Skills.settingsCard(),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'רשימות בחירה'),
          h('div', { class: 'muted small' }, 'שורה לכל פריט. ההערות מתחת לשדה ההערות הן רק מה שכתוב כאן (בלי למידה מהסקרים). מין שתכתוב כאן ואינו ברשימה נוסף לרשימת המינים בסקר בטיחות במקומו לפי א-ב (בסקר לבנייה לא).'),
          field('מיני עצים', speciesTa),
          field('הערות וטיפול מומלץ בסקר בטיחות (כפתורים מתחת להערות)', phrasesTa),
          field('הערות בסקר לבנייה (כפתורים מתחת להערות)', cNotesTa),
          h('button', { class: 'btn primary', onclick: async () => {
            const lines = ta => ta.value.split('\n').map(s => s.trim()).filter(Boolean);
            await DB.setKV('species', lines(speciesTa)); await DB.setKV('phrases', lines(phrasesTa)); await DB.setKV('constructionNotes', lines(cNotesTa)); refreshSuggestions(); Sync.listsChanged();
            toast('נשמר');
          } }, 'שמור רשימות')),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'גיבוי'),
          h('div', { class: 'muted small' }, 'כל הסקרים והתמונות בקובץ אחד. כדאי לשמור אותו בדרייב מדי פעם, ובטח לפני החלפת טאבלט או ניקוי של כרום.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: () => backup(backupStatus) }, 'גיבוי מלא'),
            h('button', { class: 'btn', onclick: () => { $('#restoreInput').value = ''; $('#restoreInput').click(); } }, 'שחזור מגיבוי')),
          backupStatus),
        h('p', { class: 'muted small', style: 'text-align:center' }, 'גרסה ' + APP_VERSION)));
  }

  async function backup(status) {
    status.textContent = 'מכין גיבוי…';
    const zip = new JSZip();
    const surveys = await DB.allSurveys();
    zip.file('data.json', JSON.stringify({ app: 'tree-survey', version: APP_VERSION, surveys }, null, 1));
    let n = 0;
    for (const s of surveys) for (const t of s.trees) for (const p of t.photos || []) {
      const d = await DB.getPhoto(p.id);
      if (d && d.blob) { // תמונות שפונו מהטאבלט כבר נמצאות בגוגל דרייב
        zip.file('photos/' + p.id + '.jpg', d.blob); n++;
        if (d.orig) zip.file('photos/' + p.id + '.orig.jpg', d.orig);
        if (d.strokes && d.strokes.length) zip.file('photos/' + p.id + '.strokes.json', JSON.stringify(d.strokes));
      }
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    await deliver(blob, `גיבוי סקרי עצים ${fmtDate(today()).replace(/\//g, '.')}.zip`);
    status.textContent = `גובו ${surveys.length} סקרים ו-${n} תמונות.`;
  }

  $('#restoreInput').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const zip = await JSZip.loadAsync(f);
      const data = JSON.parse(await zip.file('data.json').async('string'));
      const existing = new Set((await DB.allSurveys()).map(s => s.id));
      let added = 0, skipped = 0;
      for (const s of data.surveys) {
        if (existing.has(s.id) && !confirm(`הסקר "${s.site}" כבר קיים בטאבלט. להחליף אותו בגרסה מהגיבוי?`)) { skipped++; continue; }
        for (const t of s.trees) for (const p of t.photos || []) {
          const pf = zip.file('photos/' + p.id + '.jpg');
          if (!pf) continue;
          const blob = new Blob([await pf.async('uint8array')], { type: 'image/jpeg' });
          const of = zip.file('photos/' + p.id + '.orig.jpg'), sf = zip.file('photos/' + p.id + '.strokes.json');
          const orig = of ? new Blob([await of.async('uint8array')], { type: 'image/jpeg' }) : null;
          const strokes = sf ? JSON.parse(await sf.async('string')) : null;
          await DB.putPhoto({ id: p.id, blob, orig, strokes, thumb: null, w: p.w, h: p.h });
        }
        await DB.putSurvey(s); added++;
      }
      toast(`שוחזרו ${added} סקרים` + (skipped ? `, ${skipped} דולגו` : ''), 4000);
    } catch (err) { toast('השחזור נכשל: ' + err.message, 4000); }
  });

  // ---------- הפעלה ----------
  window.addEventListener('pagehide', saveNow);
  // יציאה מהאפליקציה (מסך כבוי, מעבר לאפליקציה אחרת): שומר מיד בטאבלט ומעלה את נתוני הסקר
  // מקלדת מספרים: מקש "הבא" במקלדת עובר לשדה הבא, כמו Tab במחשב
  const isNumField = el => el && el.tagName === 'INPUT' && (el.type === 'number' || ['numeric', 'decimal'].includes(el.getAttribute('inputmode')));
  const nextField = el => {
    // בתוך חלון קופץ: רק השדות שבו
    const all = [...(el.closest('.modal') || document).querySelectorAll('input, textarea')].filter(x =>
      !['checkbox', 'radio', 'file', 'button', 'hidden', 'date', 'search'].includes(x.type) && !x.disabled && !x.readOnly && x.offsetParent !== null);
    return all[all.indexOf(el) + 1] || null;
  };
  document.addEventListener('focusin', e => {
    if (isNumField(e.target)) e.target.setAttribute('enterkeyhint', nextField(e.target) ? 'next' : 'done');
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || !isNumField(e.target) || e.target.getAttribute('enterkeyhint') !== 'next') return;
    const n = nextField(e.target);
    if (!n) return;
    e.preventDefault();
    n.focus();
    if (n.select && n.tagName === 'INPUT') try { n.select(); } catch (_) {}
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveNow(); if (cur) Sync.now(); } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // כיוון מסך: באנדרואיד האפליקציה המותקנת לא תמיד מצייתת לנעילת הסיבוב של המכשיר, אז נועלים מתוך האפליקציה.
  // 'start' = הכיוון שבו האפליקציה נפתחה (ברירת מחדל), 'portrait' / 'landscape' קבוע, 'any' = מסתובבת חופשי
  async function applyOrientation() {
    const so = screen.orientation;
    if (!so || !so.lock) return;
    const mode = await DB.getKV('orientLock', 'start');
    try {
      if (mode === 'any') so.unlock();
      else await so.lock(mode === 'start' ? (so.type.startsWith('portrait') ? 'portrait' : 'landscape') : mode);
    } catch (_) {} // בדפדפן רגיל (לא אפליקציה מותקנת) אי אפשר לנעול
  }
  applyOrientation();
  let swReg = null;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {});
  // (1.206) האפליקציה נפתחת מהעותק שבטלפון, והגרסה החדשה יורדת ברקע. כשהיא מוכנה (controllerchange) טוענים מחדש לבד
  // ברגע שקט: כשהאפליקציה ברקע, כשחוזרים אליה, או אחרי 20 שניות בלי מגע. לא בזמן צילום, דיבור, חלון פתוח או הקלדה
  const hadSw = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  let swReady = false, touchedAt = Date.now();
  const quietNow = () => !document.querySelector('.cam, .annot, .modal')
    && !(document.activeElement && document.activeElement.matches('input, textarea, select, [contenteditable]'));
  async function applySw() { swReady = false; try { await saveNow(); } catch (_) {} location.reload(); }
  const trySw = force => { if (swReady && quietNow() && (force || Date.now() - touchedAt > 20000)) applySw(); };
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { touchedAt = Date.now(); }, true);
  if (navigator.serviceWorker && location.protocol !== 'file:') navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSw || swReady) return; // התקנה ראשונה: הקבצים כבר מהרשת, אין מה לטעון
    swReady = true;
    if (document.visibilityState === 'hidden') return trySw(true);
    toast('גרסה חדשה של האפליקציה מוכנה', 10000, 'טען עכשיו', applySw);
  });
  setInterval(() => trySw(false), 5000);
  document.addEventListener('visibilitychange', () => trySw(true));
  // גרסה חדשה באתר: האפליקציה בטאבלט פתוחה לפעמים כל היום ולא מתעדכנת עד שפותחים אותה מחדש.
  // כשחוזרים אליה (ולכל היותר פעם ב-10 דקות) בודקים את מספר הגרסה באתר, ומציעים לעדכן בלחיצה
  let verCheckedAt = 0;
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  async function checkUpdate() {
    if (navigator.onLine === false || location.protocol === 'file:' || Date.now() - verCheckedAt < 10 * 60e3) return;
    verCheckedAt = Date.now();
    try {
      const txt = await (await fetch('sw.js', { cache: 'no-store' })).text();
      const m = /tree-survey-v(\d+\.\d+\.\d+)/.exec(txt);
      if (!m || !newer(m[1], APP_VERSION)) return;
      // מבקשים מהדפדפן להוריד את הגרסה החדשה ברקע. כשהיא מוכנה היא נטענת לבד ברגע שקט (למעלה)
      if (swReg) swReg.update().catch(() => {});
      else toast(`יש גרסה חדשה של האפליקציה (${m[1]})`, 15000, 'עדכן עכשיו', async () => { await saveNow(); location.reload(); });
    } catch (_) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setTimeout(checkUpdate, 20000);
  // מעבר מ-OneDrive לגוגל דרייב (פעם אחת): מזהי הקבצים של OneDrive לא תקפים בדרייב, אז הסקרים שבטאבלט יעלו מחדש לדרייב.
  // מה שכבר ב-OneDrive נשאר שם ולא נמחק
  async function moveToGdrive() {
    if ((await DB.getKV('storage', '')) === 'gdrive') return;
    for (const s of await DB.allSurveys()) {
      for (const k of Object.keys(s)) if (/^od/.test(k) && k !== 'odLayout') delete s[k];
      for (const t of s.trees || []) for (const p of t.photos || []) {
        const d = await DB.getPhoto(p.id);
        if (d && d.blob) { delete p.odId; delete p.odName; delete p.odVer; delete p.odShared; } // תעלה מחדש לדרייב
        else if (p.odId) p.odShared = true; // כבר פונתה מהטאבלט: נשארת רק ב-OneDrive
      }
      s.finishPending = s.finishPending || false;
      await DB.putSurvey(s, false);
    }
    for (const k of ['odAuth', 'odUser', 'importedSrc', 'importLog']) await DB.delKV(k);
    await DB.setKV('storage', 'gdrive');
  }
  // 40 ההערות הנפוצות בסקרי בטיחות 2026 (פעם אחת בכל מכשיר): נוספות לרשימה שבהגדרות, בלי למחוק מה שכבר שם.
  // מכשיר שכבר סונכרן מסמן את הרשימה כחדשה כדי שתעלה לענן; מכשיר שעוד לא סונכרן מתאחד עם הענן בסנכרון הראשון
  const TOP_SAFETY_NOTES = ['הפחתת משקלים', 'כריתה', 'עקירה', 'לא נדרש רישיון', 'מנוון', 'שיח רעיל', 'דילול פריצות', 'חידוש גיזום',
    'עיצוב שלד', 'שלד לא תקין', 'רקבונות שלד', 'דילול ענפים', 'גיזום יבשים', 'קשירת ענפי שלד', 'שיח קוצני ורעיל', 'ניוון חלקי',
    'צמצום נוף', 'גיזום קו גדר', 'דילול ענף מנוון/שבור', 'דילול גזע משני', 'הקצרת ענפים', 'עץ רעיל', 'פולשני', 'גיזום חלון לכבל חשמל',
    'הרחקה מהגדר', 'דילול שמוטים', 'שבר בגזע המרכזי', 'עיצוב נוף נמוך', 'כריתה ע"י עירייה/בעלי השטח', 'חלופת תמיכה', 'קוצני',
    'גיזום שמלה', 'נטיית גזע', 'סניטציה', 'פטריות גנודרמה', 'מגורדם', 'הנמכת נוף', 'ייעוץ קונסטרוקטור', 'גיזום לכיוון החצר', 'איזון משקלים'];
  async function addTopSafetyNotes() {
    if (await DB.getKV('topSafetyNotes2026', false)) return;
    const cur = (await DB.getKV('phrases', null)) || [];
    const next = [...new Set([...cur, ...TOP_SAFETY_NOTES])];
    if (next.length !== cur.length) {
      await DB.setKV('phrases', next);
      if (await DB.getKV('listsUpdated', 0)) await DB.setKV('listsUpdated', Date.now());
      refreshSuggestions();
    }
    await DB.setKV('topSafetyNotes2026', true);
  }
  addTopSafetyNotes().catch(() => {}).then(moveToGdrive).catch(() => {}).then(() => OD.handleRedirect()).then(r => {
    if (r) { toast(r.ok ? '✓ מחובר לגוגל דרייב' : 'החיבור לגוגל דרייב נכשל: ' + r.message, 4000); Sync.state.odNeedsLogin = false; }
    route();
    Sync.kick(true);
    if (window.CadLink) CadLink.init().then(() => { if (cur && tab === 'trees' && $('.list-pane')) renderTreeList(); }).catch(() => {});
    setTimeout(() => { ReportPrint.preloadFonts(); getLayoutWarm(); }, 2000);
  });
  function getLayoutWarm() { fetch('template/layout.json').catch(() => {}); }
})();
