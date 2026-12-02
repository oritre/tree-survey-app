// ביטול וחזרה של פעולות בכל האפליקציה (1.223, ori): Ctrl+Z / Ctrl+Y וכפתורי ↶ ↷ בסרגל העליון.
// כל שמירה של סקר (DB.putSurvey שאינה של הגיבוי) ושל רשימת עבודה נרשמת: המצב הקודם נשמר בזיכרון.
// "ביטול" מחזיר את המצב הקודם (בלי לגעת בשדות הגיבוי od*/tg*), "חזרה" מחזיר את מה שבוטל.
// כל מסך מבטל רק את מה שנעשה בו: בתוך סקר רק את הסקר, ברשימות העבודה רק שם, במסך הבית רק שם.
// תמונה שנמחקה נשמרת בזיכרון (עד גבול), כדי שביטול מחיקה של תמונה או עץ יחזיר גם את התמונות.
(function (root) {
  'use strict';
  const MAX_STEPS = 60;       // צעדים לכל היותר (ביחד לכל המסכים)
  const GAP = 1200;           // שמירות שבאות ברצף קצר הן פעולה אחת (הקלדה, לחיצה שמשנה כמה דברים)
  const MAX_SPAN = 6000;      // ...אבל פעולה אחת לא נמשכת יותר מזה
  const TRASH_BYTES = 120e6, TRASH_MAX = 60;
  // שדות שאינם עריכה: מצב הגיבוי, זמני עדכון, שדות זמניים
  const LOCAL = new Set(['updated', 'snapshotFrom', 'finishPending']);
  const skip = k => LOCAL.has(k) || k[0] === '_' || /^(od|tg|xl)[A-Z]/.test(k);
  const dataJson = o => JSON.stringify(o, (k, v) => (k && skip(k) ? undefined : v));
  // מה שנשמר לביטול: כולל שדות הגיבוי, כדי שעץ שנמחק וחוזר לא יאבד את סימון "גובה" של התמונות שלו (ולא יישלח שוב)
  const fullJson = o => JSON.stringify(o, (k, v) => (k && k[0] === '_' ? undefined : v));
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  let undoSteps = [], redoSteps = [];
  // נרשם רק שינוי שבא אחרי מגע/מקש של המשתמש (עד 10 שניות): המרות בעליית האפליקציה ועבודה ברקע
  // (איתור כתובות, משיכה מהענן) הן לא "הפעולה האחרונה" שלו
  let inputAt = 0;
  const ARM_MS = 10000;
  const handlers = {};
  const quiet = new Set();
  const listeners = [];

  // ההקשר של המסך הנוכחי: סקר פתוח, רשימות עבודה, או מסך אחר (בית, הגדרות…)
  function ctxNow() {
    const hsh = location.hash || '#/';
    const m = /^#\/s\/([^/]+)/.exec(hsh);
    if (m) return 's:' + decodeURIComponent(m[1]);
    const seg = (/^#\/([^/]*)/.exec(hsh) || [])[1] || 'home';
    return 'p:' + seg;
  }

  // before: JSON של המצב שלפני השינוי
  const armed = () => Date.now() - inputAt < ARM_MS;
  function record(key, before, ctx) {
    if (!armed()) return;
    ctx = ctx || ctxNow();
    const now = Date.now();
    const top = undoSteps[undoSteps.length - 1];
    if (top && top.ctx === ctx && now - top.last < GAP && now - top.t < MAX_SPAN) {
      if (!top.items.has(key)) top.items.set(key, before);
      top.last = now;
    } else {
      undoSteps.push({ ctx, t: now, last: now, items: new Map([[key, before]]) });
      if (undoSteps.length > MAX_STEPS) undoSteps.shift();
    }
    redoSteps = redoSteps.filter(s => s.ctx !== ctx);
    changed();
  }
  // שינוי באובייקט: old (מה ששמור במכשיר) מול obj (מה שעומד להישמר)
  function recordObj(key, old, obj) {
    if (!armed() || !old || !obj) return;
    if (dataJson(old) !== dataJson(obj)) record(key, fullJson(old));
  }

  // מחזיר את data לתוך האובייקט החי (אותו אובייקט, כדי שהמסך הפתוח יראה), ושומר את שדות הגיבוי שלו כמו שהם עכשיו
  function graft(d, c) {
    if (Array.isArray(d)) {
      const m = Array.isArray(c) ? new Map(c.filter(x => isObj(x) && x.id != null).map(x => [x.id, x])) : new Map();
      return d.map(x => graft(x, isObj(x) && x.id != null ? m.get(x.id) : undefined));
    }
    if (isObj(d)) {
      const o = {};
      for (const k of Object.keys(d)) o[k] = graft(d[k], isObj(c) ? c[k] : undefined);
      // אובייקט שקיים עכשיו: שדות הגיבוי שלו נשארים כמו שהם עכשיו (הגיבוי התקדם בינתיים)
      if (isObj(c)) {
        for (const k of Object.keys(o)) if (skip(k) && !(k in c)) delete o[k];
        for (const k of Object.keys(c)) if (skip(k)) o[k] = c[k];
      }
      return o;
    }
    return d;
  }
  function restoreInto(live, data) {
    const g = graft(data, live);
    for (const k of Object.keys(live)) if (!(k in g)) delete live[k];
    Object.assign(live, g);
  }

  // ---------- תמונות שנמחקו ----------
  const trash = new Map(); let trashBytes = 0;
  const recSize = r => ((r.blob && r.blob.size) || 0) + ((r.thumb && r.thumb.size) || 0);
  function trashAdd(r) {
    if (!r || !r.id) return;
    const n = recSize(r);
    if (n > 25e6) return;
    if (trash.has(r.id)) trashBytes -= recSize(trash.get(r.id));
    trash.delete(r.id); trash.set(r.id, r); trashBytes += n;
    while (trash.size > TRASH_MAX || trashBytes > TRASH_BYTES) {
      const [id, x] = trash.entries().next().value;
      trash.delete(id); trashBytes -= recSize(x);
    }
  }
  const photoIds = s => new Set([...(s.trees || []).flatMap(t => (t.photos || []).map(p => p.id)), ...(s.recordings || []).map(r => r.id)]);

  // ---------- חיבור ל-DB ----------
  function hookDb(DB) {
    if (!DB || DB._undoHooked) return;
    DB._undoHooked = true;
    const put = DB.putSurvey.bind(DB), getS = DB.getSurvey.bind(DB), delP = DB.deletePhoto.bind(DB), getP = DB.getPhoto.bind(DB);
    const chain = new Map();
    // touch=false היא שמירה של הגיבוי (לא עריכה) ולא נרשמת. המצב הקודם = מה ששמור עכשיו במכשיר
    DB.putSurvey = function (s, touch) {
      if (touch === false || !armed() || !s || !s.id) return put(s, touch);
      if (quiet.delete(s.id)) return put(s, touch);
      const after = dataJson(s), ctx = ctxNow();
      const p = (chain.get(s.id) || Promise.resolve()).then(async () => {
        const old = await getS(s.id).catch(() => null);
        if (old && dataJson(old) !== after) record('s:' + s.id, fullJson(old), ctx);
        return put(s, touch);
      });
      chain.set(s.id, p.catch(() => {}));
      return p;
    };
    DB.deletePhoto = async function (id) {
      if (armed() && typeof id === 'string' && !id.includes(':')) {
        try { const r = await getP(id); if (r) trashAdd(r); } catch (e) { /* בלי שמירה לביטול */ }
      }
      return delP(id);
    };
    // סקר: הפתוח עכשיו (אותו אובייקט שהמסך עורך) או מהמכשיר
    handlers.s = {
      get: async id => (api.openSurvey && api.openSurvey(id)) || getS(id),
      async restore(live, data) {
        const before = photoIds(live);
        restoreInto(live, data);
        const now = photoIds(live);
        for (const id of now) if (!before.has(id) && trash.has(id) && !(await getP(id).catch(() => null))) await DB.putPhoto(trash.get(id));
        for (const id of before) if (!now.has(id)) await DB.deletePhoto(id).catch(() => {});
      },
      async put(id, s) { quiet.add(s.id); try { await DB.putSurvey(s); } finally { quiet.delete(s.id); } if (root.Sync && Sync.kick) Sync.kick(); },
      label(oldJ, newJ) {
        try {
          const a = JSON.parse(oldJ), b = JSON.parse(newJ);
          const A = new Map((a.trees || []).map(t => [t.id, t])), B = new Map((b.trees || []).map(t => [t.id, t]));
          const nums = [];
          for (const id of new Set([...A.keys(), ...B.keys()])) {
            const x = A.get(id), y = B.get(id);
            if (JSON.stringify(x) !== JSON.stringify(y)) nums.push((y || x).num || '');
          }
          if (!nums.length) return 'פרטי הסקר';
          const n = nums.filter(Boolean);
          return nums.length === 1 ? 'עץ ' + (n[0] || 'בלי מספר') : nums.length + ' עצים' + (n.length && n.length <= 4 ? ' (' + n.join(', ') + ')' : '');
        } catch (e) { return ''; }
      }
    };
  }

  // ---------- ביטול / חזרה ----------
  const pick = (arr, ctx) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i].ctx === ctx) return i; return -1; };
  const can = which => pick(which === 'redo' ? redoSteps : undoSteps, ctxNow()) >= 0;
  let busy = false;
  async function run(which) {
    if (busy) return false;
    busy = true;
    try {
      // שינוי שעוד ממתין לשמירה (הקלדה) נשמר קודם, כדי שהוא יהיה הפעולה שמתבטלת
      if (api.flush) { try { await api.flush(); } catch (e) { /* ממשיכים */ } }
      const from = which === 'redo' ? redoSteps : undoSteps, to = which === 'redo' ? undoSteps : redoSteps;
      const i = pick(from, ctxNow());
      if (i < 0) { say(which === 'redo' ? 'אין מה להחזיר' : 'אין פעולה לבטל'); return false; }
      const step = from.splice(i, 1)[0];
      const back = { ctx: step.ctx, t: Date.now(), last: 0, items: new Map() };
      const labels = [];
      for (const [key, json] of step.items) {
        const c = key.indexOf(':'), kind = key.slice(0, c), id = key.slice(c + 1);
        const hd = handlers[kind];
        if (!hd) continue;
        const live = await hd.get(id);
        if (!live) continue;
        const nowJ = fullJson(live);
        back.items.set(key, nowJ);
        await hd.restore(live, JSON.parse(json));
        await hd.put(id, live);
        const lb = hd.label && hd.label(json, nowJ);
        if (lb) labels.push(lb);
      }
      if (back.items.size) to.push(back);
      changed();
      if (api.onApplied) await api.onApplied();
      const txt = (which === 'redo' ? '↷ הוחזר' : '↶ בוטל') + (labels.length ? ': ' + labels.join(', ') : '');
      say(txt, which === 'redo' ? 'בטל' : 'החזר', () => run(which === 'redo' ? 'undo' : 'redo'));
      return true;
    } catch (e) {
      console.error(e);
      say('⚠ הביטול נכשל: ' + (e.message || e));
      return false;
    } finally { busy = false; changed(); }
  }
  function say(msg, actLabel, act) { if (typeof root.toast === 'function') root.toast(msg, 3500, actLabel, act); else if (api.toast) api.toast(msg, 3500, actLabel, act); }

  // ---------- כפתורים ומקלדת ----------
  function changed() { paint(); for (const f of listeners) { try { f(); } catch (e) { /* */ } } }
  function paint() {
    const u = can('undo'), r = can('redo');
    for (const el of document.querySelectorAll('.undo-btns')) {
      el.hidden = !u && !r;
      const [bu, br] = el.querySelectorAll('button');
      if (bu) bu.disabled = !u;
      if (br) br.disabled = !r;
    }
  }
  const SVG_U = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  const SVG_R = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>';
  // שני כפתורים לסרגל העליון. מופיעים רק כשיש מה לבטל או להחזיר במסך הזה
  function buttons() {
    const wrap = document.createElement('span');
    wrap.className = 'undo-btns';
    const mk = (cls, title, svg, which) => {
      const b = document.createElement('button');
      b.className = 'icon-btn ' + cls; b.title = title; b.setAttribute('aria-label', title); b.type = 'button';
      b.innerHTML = svg;
      b.addEventListener('click', e => { e.preventDefault(); run(which); });
      return b;
    };
    wrap.append(mk('undo-btn', 'ביטול הפעולה האחרונה (Ctrl+Z)', SVG_U, 'undo'), mk('redo-btn', 'החזרה (Ctrl+Y)', SVG_R, 'redo'));
    const u = can('undo'), r = can('redo');
    wrap.hidden = !u && !r;
    wrap.children[0].disabled = !u; wrap.children[1].disabled = !r;
    return wrap;
  }
  const typing = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) &&
    !(el.tagName === 'INPUT' && /^(checkbox|radio|button|submit|range|color|file)$/i.test(el.type));
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const z = e.code === 'KeyZ' || /^[zZ]$/.test(e.key), y = e.code === 'KeyY' || /^[yY]$/.test(e.key);
    if (!z && !y) return;
    // בתוך שדה טקסט Ctrl+Z של הדפדפן מבטל את ההקלדה עצמה
    if (typing(e.target)) return;
    if (document.querySelector('.annot, .cam, .modal')) return; // מסך סימון/מצלמה/חלון: יש להם משלהם
    e.preventDefault();
    run(y || e.shiftKey ? 'redo' : 'undo');
  }, true);
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { inputAt = Date.now(); }, { capture: true, passive: true });
  window.addEventListener('hashchange', () => setTimeout(paint, 0));

  const api = root.Undo = {
    record, recordObj, dataJson, restoreInto, buttons,
    undo: () => run('undo'), redo: () => run('redo'), can,
    // handler(kind, {get(id), restore(live, data), put(id, live), label?(oldJson, nowJson)})
    handler(kind, hd) { handlers[kind] = Object.assign({ restore: restoreInto }, hd); },
    onChange(f) { listeners.push(f); },
    openSurvey: null, flush: null, onApplied: null, toast: null,
    _arm() { inputAt = Date.now() + 1e12; }, _state: () => ({ undo: undoSteps.length, redo: redoSteps.length })
  };
  hookDb(root.DB);
})(typeof window !== 'undefined' ? window : this);
