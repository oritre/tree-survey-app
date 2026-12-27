// (1.275, ori) סקר בטיחות: טופס פקיד היערות להערכת עצים מסוכנים (THREATS) לעץ מהסקר.
// כרטיס בפרטי הסקר (threatsCard) → מסך המילוי #/s/<id>/threats/t/<treeId> (renderThreats). ב-s.threats[].
// (1.289, ori) כמה עצים בטופס אחד: הערכה אחת לכולם, ולכל עץ מספר, מין וערך (f.more[], ראה threats.js). כל עץ נמצא בטופס אחד לכל היותר
'use strict';
  const thrOf = (s, treeId) => (s.threats || []).find(f => !f.deleted && (f.tree === treeId || (f.more || []).some(x => x.tree === treeId)));
  const thrNums = ps => ps.length === 1 ? `עץ ${ps[0].t.num || '?'} ${ps[0].t.species || ''}`.trim() : 'עצים ' + ps.map(x => x.t.num || '?').join(', ');
  // שינוי ברשימת העצים; "סוג העץ / עצים" מתעדכן אחריו, אלא אם ori כתב שם משהו אחר
  function thrChange(s, f, fn) {
    const was = Threats.parts(f, s), auto = !f.jSpecies || f.jSpecies === Threats.speciesText(was) || f.jSpecies === Threats.speciesText(was, true);
    fn();
    if (auto) f.jSpecies = Threats.speciesText(Threats.parts(f, s));
  }
  // מוציא עץ מהטופס. העץ הראשון יושב על הטופס עצמו: העץ הבא תופס את מקומו
  function thrDrop(f, treeId) {
    const more = f.more || [];
    if (f.tree === treeId) {
      const n = more.shift();
      f.tree = n.tree; Threats.PART.forEach(k => { f[k] = n[k]; });
    } else f.more = more.filter(x => x.tree !== treeId);
    f.photos = (f.photos || []).filter(x => x.t !== treeId);
  }
  async function thrDelete(s, f) {
    const ps = Threats.parts(f, s);
    if (!confirm(`למחוק את טופס THREATS של ${thrNums(ps)}? התמונות נשארות בעצים, ו-PDF שנשמר במסמכי הסקר לא נמחק.`)) return false;
    s.threats = s.threats.filter(x => x !== f);
    await saveNow();
    return true;
  }
  const thrIsJlm = s => /ירושלים/.test([s.city, s.project, s.street].join(' '));

  // ---------- כרטיס בפרטי הסקר ----------
  function threatsCard() {
    const s = cur;
    // העץ הראשון נמחק מהסקר: הטופס ממשיך עם העצים האחרים שבו
    for (const f of s.threats || []) while (!f.deleted && !s.trees.some(t => t.id === f.tree) && (f.more || []).length) thrDrop(f, f.tree);
    const forms = (s.threats || []).filter(f => !f.deleted && Threats.parts(f, s).length);
    const line = f => {
      const ps = Threats.parts(f, s), r = Threats.risk(f);
      return h('div', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
        h('div', { class: 'sp', style: 'min-width:0' }, h('b', {}, thrNums(ps)),
          h('div', { class: 'muted small' }, [f.region === 'jlm' ? 'ירושלים' : 'שאר הארץ', r.score != null ? `רמת סיכון ${Threats.RISK[r.level][2]} (${r.text})` : 'עוד לא חושב סיכון',
            (f.photos || []).length ? `${f.photos.length} תמונות` : ''].filter(Boolean).join(' · '))),
        h('button', { class: 'btn primary', onclick: () => go(`#/s/${s.id}/threats/t/${encodeURIComponent(f.tree)}`) }, 'פתח'),
        h('button', { class: 'btn danger', onclick: async () => { if (await thrDelete(s, f)) { renderSurvey(); toast('הטופס נמחק', 2500); } } }, 'מחק'));
    };
    return h('div', { class: 'card stack', style: 'background:var(--surface-2)' },
      h('h3', { style: 'margin:0;font-size:18px' }, '📋 טופס THREATS לפקיד היערות'),
      h('div', { class: 'muted small' }, 'הערכת עץ מסוכן לפי נוהל פקיד היערות (שיטת THREATS), לעץ אחד או לכמה עצים מהסקר. בירושלים נוסף עמוד "תנאים למתן היתר כריתה". יוצא PDF עם הסימונים, החתימה ונספח תמונות.'),
      forms.map(line),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => thrPickTree(s) }, '➕ טופס חדש לעץ')));
  }

  // בחירת העץ לטופס חדש (עץ שכבר יש לו טופס: נפתח הטופס שלו), או עץ נוסף לטופס הפתוח (into)
  function thrPickTree(s, into) {
    const trees = Core.sortTrees(s.trees).filter(t => Core.hasContent(t) && !(into && thrOf(s, t.id) === into));
    if (!trees.length) { toast(into ? 'כל העצים בסקר כבר בטופס' : 'אין עדיין עצים בסקר', 2500); return; }
    const close = () => ov.remove();
    const q = h('input', { class: 'in', placeholder: 'חיפוש לפי מספר או מין', 'data-clear': '' });
    const list = h('div', { class: 'stack', style: 'gap:6px;max-height:55vh;overflow:auto' });
    const draw = () => {
      const k = q.value.trim();
      list.replaceChildren(...trees.filter(t => !k || String(t.num || '').includes(k) || (t.species || '').includes(k)).map(t =>
        h('button', { class: 'btn', style: 'justify-content:flex-start;text-align:right', onclick: async () => {
          if (into) { if (await thrAddTree(s, into, t)) { close(); await thrShow(t.id); } return; }
          close();
          if (!thrOf(s, t.id)) { (s.threats = s.threats || []).push(await thrNew(s, t)); await saveNow(); }
          go(`#/s/${s.id}/threats/t/${encodeURIComponent(t.id)}`);
        } }, h('b', {}, 'עץ ' + (t.num || '?')), ' ', t.species || '', thrOf(s, t.id) ? h('span', { class: 'muted small' }, into ? ' · יש טופס נפרד' : ' · יש טופס') : null,
          (t.notes || '').trim() ? h('span', { class: 'muted small' }, ' · ' + Core.oneLine(t.notes).slice(0, 50)) : null)));
    };
    q.addEventListener('input', draw);
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:520px;width:94%' },
        h('h2', { style: 'margin:0;font-size:20px' }, into ? 'איזה עץ להוסיף לטופס?' : 'לאיזה עץ הטופס?'), q, list,
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: close }, 'ביטול'))));
    document.body.append(ov);
    draw();
  }

  // מוסיף עץ לטופס. עץ שיש לו טופס נפרד: הערך והתמונות שלו עוברים לכאן, והטופס הנפרד נמחק (או שהעץ יוצא מהטופס המשותף)
  async function thrAddTree(s, f, t) {
    const old = thrOf(s, t.id), joint = old && Threats.parts(old, s).length > 1;
    let part = thrPart(t), photos = thrPhotosOf(t);
    if (old) {
      if (!confirm(joint ? `עץ ${t.num || '?'} נמצא בטופס משותף אחר. להעביר אותו לטופס הזה, עם הערך והתמונות שלו?`
        : `לעץ ${t.num || '?'} כבר יש טופס נפרד. להעביר אותו לטופס הזה, עם הערך והתמונות שלו? הסימונים יהיו של הטופס הזה, והטופס הנפרד יימחק.`)) return false;
      const src = old.tree === t.id ? old : old.more.find(x => x.tree === t.id);
      part = {}; Threats.PART.forEach(k => { part[k] = src[k]; });
      photos = (old.photos || []).filter(x => x.t === t.id);
      if (joint) thrChange(s, old, () => thrDrop(old, t.id)); else s.threats = s.threats.filter(x => x !== old);
    }
    thrChange(s, f, () => { (f.more = f.more || []).push(Object.assign({ id: t.id, tree: t.id }, part)); });
    f.photos = (f.photos || []).concat(photos.filter(p => !(f.photos || []).some(x => x.p === p.p)));
    await saveNow();
    return true;
  }
  // בונה את המסך מחדש לפי עץ שנמצא בטופס (אחרי הוספה / הוצאה), בלי להוסיף צעד ל"חזור"
  async function thrShow(treeId) {
    await BackGuard.settled(); // חלון בחירת העץ שנסגר עכשיו מחזיר צעד אחורה; מחכים לו
    history.replaceState(history.state, '', `#/s/${cur.id}/threats/t/${encodeURIComponent(treeId)}`);
    curTreeId = treeId; renderSurvey();
  }

  // מה ששייך לעץ (Threats.PART), ממה שידוע עליו בסקר
  const thrPart = t => ({
    treeNum: String(t.num || ''), species: t.species || '',
    val: { species: Threats.matchSpecies(t.species) || '', qty: '', height: '', f1: '', f2: '', f3: '', health: '', loc: '', canopy: '' },
  });
  const thrPhotosOf = t => (t.photos || []).filter(p => p.inReport).map((p, i) => ({ id: p.id, t: t.id, p: p.id, cap: i ? (p.note || '') : thrCap(t, p) }));

  // טופס חדש: מה שידוע מהסקר ומהעץ, ומה שנכתב בטופס הקודם (סוקר, בעל העץ, מיקום הנטיעה). מיקום העץ שייך לעץ, לא עובר (1.275.2)
  async function thrNew(s, t) {
    const last = await DB.getKV('thrLast', {}) || {};
    const jlm = thrIsJlm(s), notes = isGhost(t, 'notes') ? '' : String(t.notes || ''); // הערה אפורה מסקר קודם לא קובעת טיפול
    return Object.assign(thrPart(t), {
      id: uid(), tree: t.id, created: Date.now(), region: jlm ? 'jlm' : 'il',
      surveyor: last.surveyor || 'אורי אייגנר', reqPlace: [s.siteName, Core.oneLine(s.street)].filter(Boolean).join('\n'), reqDate: '',
      surveyDate: s.date || today(), surveyTime: '', weather: '', climate: '', notes1: '',
      owner: jlm ? (last.ownerJlm || 'עיריית ירושלים') : (last.owner || ''), treePlace: '', age: '', size: '', notes2: '',
      fails: [], otherText: '', pfail: null, env: null, envUp: false, hit: null,
      treat: /כריתה|עקירה/.test(notes) ? [6] : /הפחתת משקל/.test(notes) ? [3] : [], treatNote: '', valRow: jlm,
      jDate: today(), jReq: '', jPublic: true, jAddr: Core.oneLine(s.street) || '', jSpecies: (Threats.matchSpecies(t.species) || t.species || '').trim(), jRepl: '', jComp: '', jPlant: last.jPlant || 'בסמוך לעץ', jPlantBy: '',
      photos: thrPhotosOf(t), per: 2, sig: true, more: [],
    });
  }
  const thrCap = (t, p) => [Threats.treeTitle(t), p && p.note].filter(Boolean).join(', ');

  // ---------- מסך הטופס ----------
  let thrPending = null; // צילום מתוך הטופס במצלמת המכשיר: התמונות נכנסות לטופס כשחוזרים למסך
  function renderThreats(body) {
    const s = cur, f = thrOf(s, curTreeId), ps = f ? Threats.parts(f, s) : [];
    if (!ps.length) {
      body.append(h('div', { class: 'card stack', style: 'max-width:720px;margin:0 auto' }, h('div', {}, 'אין טופס THREATS לעץ הזה.'),
        h('button', { class: 'btn', onclick: () => go(`#/s/${s.id}/details`) }, 'חזרה לפרטי הסקר')));
      return;
    }
    const many = ps.length > 1, nm = x => 'עץ ' + (x.t.num || '?');
    if (thrPending && thrPending.f === f.id) thrAdopt(s, f);
    const save = () => { saveSoon(); upd(); };
    const rr = () => { const se = document.scrollingElement, y = se ? se.scrollTop : 0; renderSurvey(); if (se) se.scrollTop = y; };
    // שדה טקסט שקשור לשדה בטופס (obj = f או f.val)
    const inp = (key, attrs, obj, tag) => {
      obj = obj || f;
      return h(tag || 'input', Object.assign({ class: 'in', value: obj[key] == null ? '' : obj[key], oninput: e => { obj[key] = e.target.value; save(); } }, attrs || {}));
    };
    const area = (key, ph) => inp(key, { rows: 2, placeholder: ph || '', 'data-clear': '' }, f, 'textarea');
    const fld = (label, el) => h('div', {}, h('label', { class: 'f' }, label), el);
    const two = (...els) => h('div', { class: 'row', style: 'align-items:stretch;gap:10px' }, ...els.filter(Boolean).map(e => h('div', { style: 'flex:1;min-width:180px' }, e)));
    const chip = (label, on, onclick, title) => h('button', { class: 'chip' + (on ? ' on' : ''), title: title || null, onclick }, label);
    const card = (title, ...kids) => h('div', { class: 'card stack' }, h('h3', { style: 'margin:0;font-size:18px' }, title), ...kids);
    // הערות שנשמרות לטופס הבא
    const remember = () => DB.getKV('thrLast', {}).then(o => DB.setKV('thrLast', Object.assign(o || {}, { surveyor: f.surveyor, jPlant: f.jPlant },
      f.region === 'jlm' ? { ownerJlm: f.owner } : { owner: f.owner }))).catch(() => {});

    // (1.289.1, ori) מין מדויק מרשימת סקר לבנייה, חובה לכל עץ. ממנו ערך המין והשווי, והוא נכתב בכל הטופס
    const spFld = x => {
      const v = x.a.val = x.a.val || {}, now = Threats.speciesOf(x.a, x.t), sv = Core.oneLine(x.t.species);
      const el = h('input', { class: 'in', value: now.trim(), placeholder: 'בחר מין מהרשימה', style: now ? '' : 'border-color:var(--danger)' });
      const box = speciesCombo(el, {});
      el.addEventListener('change', () => {
        if (!el.isConnected) return;
        const n = Construction.canonSpecies(el.value), ok = Construction.SPECIES.has(n);
        if (!ok && el.value.trim()) { toast('צריך לבחור מין מהרשימה', 2500); el.value = now.trim(); return; }
        thrChange(s, f, () => { v.species = ok ? n : ''; x.a.species = ok ? n.trim() : sv; });
        saveSoon();
        if (ok) rr();
      });
      return h('div', { class: now ? null : 'thr-need' }, fld('מין מרשימת סקר לבנייה (חובה)' + (many ? ' · ' + nm(x) : ''), box),
        now ? null : h('div', { class: 'small', style: 'color:var(--danger)' }, sv ? `בסקר כתוב "${sv}". צריך לבחור מין מדויק.` : 'צריך לבחור מין.'));
    };

    // סיכום חי: ציון ורמת סיכון
    const sum = h('div', { class: 'small', style: 'font-weight:700' });
    const stageD = h('div', {});
    const valOut = ps.map(() => h('div', { class: 'small' })), tot = h('div', { class: 'small', style: 'font-weight:700' });
    // (1.288) פיצוי נופי: השילוב שמחושב לפי מחירון ירושלים, ועוד שילובים קרובים לבחירה
    const compBox = h('div', { class: 'stack', style: 'gap:6px' });
    function updComp() {
      if (f.region !== 'jlm') return;
      const c = Threats.comp(f, ps), hand = !!String(f.jComp || '').trim();
      compIn.placeholder = Threats.compText(c.auto) || 'אין ערך חליפי';
      const diff = o => { const d = o.sum - c.base; return d ? ` (${d > 0 ? 'מעל' : 'מתחת'} ב-${Threats.money(Math.abs(d))} ₪)` : ' (בדיוק)'; };
      compBox.replaceChildren(...(!c.options.length ? [h('div', { class: 'muted small' }, 'הפיצוי הנופי יחושב אחרי שיהיה ערך חליפי (ממלאים "ערך העץ" למטה).')] : [
        h('div', { class: 'muted small' }, `ערך חליפי ${Threats.money(c.base)} ₪. ` + (hand ? 'מודפס מה שנכתב בשדה; לחיצה על שילוב מחליפה אותו:' : 'עצים לנטיעה בסכום קרוב, עם כמה שפחות עצים, לפי מחירון ירושלים:')),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, c.options.map(o => chip(Threats.compText(o) + diff(o), !hand && o === c.auto, () => {
          f.jCompPick = { base: c.base, sum: o.sum }; f.jComp = ''; compIn.value = ''; saveSoon(); updComp();
        })))]));
    }
    function upd() {
      updComp();
      const r = Threats.risk(f);
      const txt = r.score != null ? `רמת סיכון ${Threats.RISK[r.level][2]} · ${r.text}` : 'בחר סבירות לכשל, אפיון סביבה ופוטנציאל פגיעה (שלב ג\') כדי לחשב את רמת הסיכון';
      sum.textContent = txt;
      stageD.replaceChildren(r.score != null
        ? h('div', { class: 'stack', style: 'gap:4px' }, h('div', { style: 'font-size:22px;font-weight:700', dir: 'ltr' }, r.text),
          h('div', {}, h('b', {}, 'רמת סיכון ' + Threats.RISK[r.level][2]), ` (טווח ${Threats.RISK[r.level][1]})`),
          h('div', { class: 'muted small' }, Threats.RISK[r.level][3].replace(/\n/g, ' ') + ' · ' + Threats.RISK[r.level][4] + ' · ' + Threats.RISK[r.level][5]))
        : h('div', { class: 'muted' }, 'עוד חסר ניקוד בשלב ג\'.'));
      if (many) tot.textContent = `סה"כ ערך חליפי של ${ps.length} העצים בטופס: ${Threats.money(Threats.total(ps))} ₪`;
      ps.forEach((x, i) => {
        const c = Threats.value(x.a, x.t);
        valOut[i].replaceChildren(c.P != null
          ? h('span', {}, 'סך ערך ', h('b', {}, String(c.N)), ` (${c.cat}) · קוטר ${Math.round(c.I * 100) / 100} ס"מ · אזור שורשים ${c.O == null ? '-' : Math.round(c.O * 100) / 100} מ' · `, h('b', {}, 'ערך חליפי ' + Threats.money(c.P) + ' ₪'),
            c.P === 0 && c.N && (!+c.v.health || !+c.v.loc) ? h('div', { style: 'color:var(--danger)' }, 'השווי 0 כי מצב בריאותי או מקום העץ הם 0 (הנוסחה מכפילה בהם).') : null)
          : h('span', { class: 'muted' }, c.known ? 'חסרים נתונים לחישוב' : 'בחר מין מהרשימה של סקר לבנייה כדי לחשב ערך חליפי'));
      });
    }

    // ראש המסך
    const top = h('div', { class: 'card stack' },
      h('div', { class: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn', onclick: () => go(`#/s/${s.id}/details`) }, '→ פרטי הסקר'),
        h('h2', { class: 'sp', style: 'margin:0;font-size:20px' }, 'טופס THREATS · ' + thrNums(ps))),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        chip('ירושלים', f.region === 'jlm', () => { f.region = 'jlm'; if (!f.owner) f.owner = 'עיריית ירושלים'; saveSoon(); rr(); }, 'כולל עמוד "תנאים למתן היתר כריתה" של עיריית ירושלים'),
        chip('שאר הארץ', f.region !== 'jlm', () => { f.region = 'il'; saveSoon(); rr(); }, 'הטופס של פקיד היערות בלבד')),
      // עצי הטופס: הערכה אחת לכולם
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
        many ? ps.map(x => h('button', { class: 'chip', title: 'הוצא מהטופס', onclick: async () => {
          if (!confirm(`להוציא את ${nm(x)} מהטופס? העץ והתמונות נשארים בסקר.`)) return;
          thrChange(s, f, () => thrDrop(f, x.t.id)); await saveNow(); thrShow(Threats.parts(f, s)[0].t.id);
        } }, `${nm(x)} ${x.t.species || ''} ✕`)) : null,
        h('button', { class: 'btn', onclick: () => thrPickTree(s, f) }, '➕ הוסף עץ לטופס')),
      many ? h('div', { class: 'muted small' }, 'הסימונים וההערכה משותפים לכל העצים בטופס. לכל עץ בנפרד: מספר, מין וערך.') : null,
      sum,
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn primary big', onclick: () => {
          const need = ps.filter(x => !Threats.speciesOf(x.a, x.t));
          if (need.length) {
            toast(`חסר מין מהרשימה: ${need.map(nm).join(', ')}`, 3500);
            const el = body.querySelector('.thr-need'); if (el) el.scrollIntoView({ block: 'center' });
            return;
          }
          remember(); thrPreview(s, f);
        } }, '👁 תצוגה ו-PDF'),
        h('span', { style: 'flex:1' }),
        h('button', { class: 'btn danger', onclick: async () => {
          if (await thrDelete(s, f)) go(`#/s/${s.id}/details`);
        } }, 'מחק טופס')));

    // עמוד ירושלים
    const compIn = inp('jComp'), jSp = inp('jSpecies');
    const jlm = f.region !== 'jlm' ? null : card('עמוד 1 · תנאים למתן היתר כריתה (עיריית ירושלים)',
      two(fld('תאריך', inp('jDate', { type: 'date' })), fld('מס\' בקשה מקוונת', inp('jReq', { inputmode: 'numeric' }))),
      h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('span', { class: 'muted' }, 'עץ בשטח:'),
        chip('ציבורי', f.jPublic !== false, () => { f.jPublic = true; saveSoon(); rr(); }), chip('פרטי', f.jPublic === false, () => { f.jPublic = false; saveSoon(); rr(); })),
      two(fld('כתובת העקירה', inp('jAddr')), fld('סוג העץ / עצים', jSp)),
      two(fld(many ? 'ערך חליפי (ריק = סכום כל העצים)' : 'ערך חליפי (ריק = מהחישוב למטה)', inp('jRepl', { placeholder: 'מחושב מ"ערך העץ"' })), fld('פיצוי נופי (ריק = מחושב אוטומטית)', compIn)),
      compBox,
      two(fld('מיקום הנטיעה החילופית', inp('jPlant')), fld('הנטיעה תבוצע עד לתאריך', inp('jPlantBy', { type: 'date' }))));

    // שלב א'
    const opt = (list, key) => h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, list.map(x => chip(x, f[key] === x, () => { f[key] = f[key] === x ? '' : x; saveSoon(); rr(); })));
    const placeSug = ['חצר גן ילדים', 'חצר בית ספר', 'מגרש משחקים', 'גינה ציבורית', 'מדרכה', 'חניה'];
    const stageA = card('שלב א\' · תיאור כללי',
      h('b', {}, '1. פרטי הסקר'),
      two(fld('פרטי הסוקר', inp('surveyor')), fld('תאריך הבקשה לסקר (אם ידוע)', inp('reqDate', { type: 'date' }))),
      fld('מיקום (ומועד) הבקשה לביצוע סקר', area('reqPlace')),
      two(fld('תאריך ביצוע הסקר', inp('surveyDate', { type: 'date' })), fld('שעה (לא חובה)', inp('surveyTime', { type: 'time' }))),
      two(fld('מזג האוויר במועד הבדיקה', inp('weather', { placeholder: 'למשל: בהיר, רוח חלשה' })), fld('תנאים ממוצעים שנתיים במקום', inp('climate'))),
      fld('הערות נוספות', area('notes1')),
      h('b', {}, '2. תיאור העץ'),
      two(fld('בעל העץ (אם ידוע)', inp('owner')), many ? null : fld('מספר העץ', inp('treeNum'))),
      fld('מיקום העץ', inp('treePlace', { placeholder: 'למשל: חצר גן ילדים' })),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, placeSug.map(x => chip(x, f.treePlace === x, () => { f.treePlace = x; saveSoon(); rr(); }))),
      ps.map(x => many ? two(fld('מספר העץ', inp('treeNum', {}, x.a)), spFld(x)) : spFld(x)),
      h('div', {}, h('label', { class: 'f' }, 'סיווג הגיל'), opt(Threats.AGES, 'age')),
      h('div', {}, h('label', { class: 'f' }, 'סיווג הגודל'), opt(Threats.SIZES, 'size')),
      fld('הערות נוספות', area('notes2')),
      ps.filter(x => (x.t.notes || '').trim() && !isGhost(x.t, 'notes')).map(x => h('div', { class: 'muted small' }, (many ? nm(x) + ' ' : '') + 'בסקר: ' + Core.notesCell(x.t))));

    // שלב ב'
    const fails = new Set(f.fails || []);
    const groups = [];
    Threats.FAILS.forEach((r, i) => { const g = groups[groups.length - 1]; if (g && g.cat === r[1]) g.items.push(i); else groups.push({ cat: r[1], items: [i] }); });
    const failRow = i => {
      const r = Threats.FAILS[i], on = fails.has(i);
      return h('label', { class: 'set-row', style: 'align-items:flex-start' + (on ? ';background:var(--accent-soft);border-radius:10px' : '') },
        h('input', { type: 'checkbox', checked: on, onchange: e => { if (e.target.checked) fails.add(i); else fails.delete(i); f.fails = [...fails].sort((a, b) => a - b); saveSoon(); rr(); } }),
        h('span', {}, h('b', {}, r[0] + '. ' + r[2]), r[3] ? h('div', { class: 'muted small', style: 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden' }, r[3].replace(/\n/g, ' ')) : null));
    };
    const stageB = card(`שלב ב' · גורמי הסיכון (${fails.size} סומנו)`,
      h('div', { class: 'muted small' }, 'מה שמסומן מוקף במסגרת אדומה בטופס.'),
      groups.map(g => h('div', { class: 'stack', style: 'gap:2px' }, h('div', { style: 'font-weight:700;color:var(--accent)' }, g.cat), g.items.map(failRow))),
      fails.has(Threats.OTHER) ? fld('סיבות אחרות לכשל: תיאור', area('otherText', 'למשל: ריבוי אצטרובלים המעיד על מצוקה כלשהי בעץ')) : null);

    // שלב ג'
    const pick = (key, list, label) => h('div', { class: 'stack', style: 'gap:6px' }, list.map((r, i) =>
      h('button', { class: 'chip' + (f[key] === i ? ' on' : ''), style: 'text-align:right;border-radius:12px;display:flex;gap:10px;align-items:center;width:100%', onclick: () => { f[key] = f[key] === i ? null : i; saveSoon(); rr(); } },
        h('b', { style: 'min-width:34px;font-size:18px;text-align:center' }, String(r[0])), h('span', {}, h('b', {}, label(r)[0]), h('div', { class: 'muted small' }, label(r)[1])))));
    const ei = Threats.envIdx(f);
    const stageC = card('שלב ג\' · הערכת הסיכון',
      h('b', {}, '1. סבירות הכשל'), pick('pfail', Threats.PFAIL, r => [r[1], r[2]]),
      h('b', {}, '2. אפיון הסביבה'), pick('env', Threats.ENV, r => [r[1], [r[2], r[3].replace(/\n/g, ', ')].join(' · ')]),
      h('label', { class: 'set-row' }, h('input', { type: 'checkbox', checked: !!f.envUp, onchange: e => { f.envUp = e.target.checked; saveSoon(); rr(); } }),
        h('span', {}, h('b', {}, 'ילדים ללא השגחה / קשישים / אנשים עם מוגבלויות'), h('div', { class: 'muted small' }, 'מעלה את אפיון הסביבה ברמה אחת, לפי הנוהל' +
          (f.envUp && f.env != null ? ` (בחרת ${Threats.ENV[f.env][0]}, בחישוב ${Threats.ENV[ei][0]})` : '')))),
      h('b', {}, '3. פוטנציאל הפגיעה'), pick('hit', Threats.HIT, r => [r[1], `${r[2]} · איבר ${r[3]}, ${r[4]}, קוטר ${r[5]}`]));

    const stageDCard = card('שלב ד\' · רמת הסיכון', stageD);

    // שלב ה'
    const tr = new Set(f.treat || []);
    const stageE = card('שלב ה\' · המלצה לטיפול',
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, Threats.TREAT.map((r, i) => chip(`${i + 1}. ${r[0]}`, tr.has(i), () => { if (tr.has(i)) tr.delete(i); else tr.add(i); f.treat = [...tr].sort((a, b) => a - b); saveSoon(); rr(); }, r[1]))),
      fld('הערות להמלצה (לא חובה, נכתב מתחת לטבלה)', area('treatNote')),
      h('label', { class: 'set-row' }, h('input', { type: 'checkbox', checked: f.sig !== false, onchange: e => { f.sig = e.target.checked; saveSoon(); } }),
        h('span', {}, h('b', {}, 'חתימה וחותמת'), h('div', { class: 'muted small' }, Sig.has ? 'בסוף שלב ה\'' : 'אין חתימה במכשיר (הגדרות)'))));

    // ערך העץ
    const num = (v, key, label, attrs) => h('div', { style: 'flex:1;min-width:84px' }, h('label', { class: 'f' }, label), inp(key, Object.assign({ inputmode: 'decimal' }, attrs || {}), v));
    const score = (v, key, label) => h('div', {}, h('label', { class: 'f' }, label), h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap' },
      [0, 1, 2, 3, 4, 5].map(n => chip(String(n), String(v[key]) === String(n), () => { v[key] = String(v[key]) === String(n) ? '' : String(n); saveSoon(); rr(); }))));
    const valCard = card('ערך העץ (ערך חליפי)',
      h('div', { class: 'muted small' }, 'כמו בסקר לבנייה, לפי שטח ציבורי: מגזע 1 של 10 ס"מ, וגם עצים שפטורים מרישיון בייעוד מגורים (דקלים). מין מהרשימה, גובה, גזעים וציונים. נכנס לעמוד ירושלים ("ערך חליפי") ואפשר לצרף את השורה לטופס.'),
      ps.map((x, i) => { const v = x.a.val = x.a.val || {}; return h('div', { class: 'stack' + (many ? ' card' : '') },
        many ? h('b', {}, `${nm(x)} ${x.t.species || ''}`) : null,
        spFld(x),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, num(v, 'qty', 'כמות'), num(v, 'height', 'גובה (מ\')'), num(v, 'f1', 'גזע 1 (ס"מ)'), num(v, 'f2', 'גזע 2'), num(v, 'f3', 'גזע 3')),
        score(v, 'health', 'מצב בריאותי'), score(v, 'loc', 'מקום העץ'), score(v, 'canopy', 'חופת העץ'),
        valOut[i]); }),
      many ? tot : null,
      h('label', { class: 'set-row' }, h('input', { type: 'checkbox', checked: !!f.valRow, onchange: e => { f.valRow = e.target.checked; saveSoon(); } }),
        h('span', {}, h('b', {}, many ? 'לצרף את טבלת ערך העצים לטופס' : 'לצרף את שורת ערך העץ לטופס'), h('div', { class: 'muted small' }, many ? 'כל העצים וסה"כ, בסוף הטופס מעל החתימה' : 'בסוף שלב ה\', מעל החתימה'))));

    const photos = thrPhotosCard(s, f, ps, rr);
    body.append(h('div', { class: 'stack', style: 'max-width:820px;margin:0 auto' }, top, jlm, stageA, stageB, stageC, stageDCard, stageE, valCard, photos));
    upd();
  }

  // ---------- תמונות הטופס ----------
  // צילום חדש נשמר בעץ: בכמה עצים בטופס יש כפתורי צילום וגלריה לכל עץ
  function thrPhotosCard(s, f, ps, rr) {
    let into = ps[0].t; // העץ שאליו נכנסות תמונות מהגלריה
    f.photos = (f.photos || []).filter(x => s.trees.some(t => t.id === x.t && (t.photos || []).some(p => p.id === x.p)));
    const items = f.photos.map((x, i) => {
      const t = s.trees.find(tt => tt.id === x.t);
      const img = h('img', { alt: '', style: 'width:84px;height:84px;object-fit:cover;border-radius:8px;background:var(--surface-3)' });
      thumbUrl(x.p).then(u => { if (u) img.src = u; });
      const move = d => { const j = i + d; if (j < 0 || j >= f.photos.length) return; [f.photos[i], f.photos[j]] = [f.photos[j], f.photos[i]]; saveSoon(); rr(); };
      return h('div', { class: 'row', style: 'gap:8px;align-items:center' }, img,
        h('div', { class: 'sp', style: 'min-width:0' }, h('div', { class: 'muted small' }, 'עץ ' + (t.num || '?') + ' ' + (t.species || '')),
          h('input', { class: 'in', value: x.cap || '', placeholder: 'כיתוב מעל התמונה', oninput: e => { x.cap = e.target.value; saveSoon(); } })),
        h('div', { class: 'stack', style: 'gap:2px' },
          h('button', { class: 'btn', title: 'למעלה', disabled: i === 0 ? '' : null, onclick: () => move(-1) }, '▲'),
          h('button', { class: 'btn', title: 'למטה', disabled: i === f.photos.length - 1 ? '' : null, onclick: () => move(1) }, '▼')),
        h('button', { class: 'btn danger', title: 'הסר מהטופס (התמונה נשארת בעץ)', onclick: () => { f.photos.splice(i, 1); saveSoon(); rr(); } }, '✕'));
    });
    const gal = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden', onchange: async e => {
      const files = [...e.target.files]; if (!files.length) return;
      const t = into, before = new Set(t.photos.map(p => p.id));
      toast(files.length > 1 ? `שומר ${files.length} תמונות…` : 'שומר תמונה…', 1500);
      for (const file of files) await addPhoto(t, file, false, false, false, {});
      thrAddNew(f, t, before); await saveNow(); rr();
    } });
    return h('div', { class: 'card stack' },
      h('h3', { style: 'margin:0;font-size:18px' }, `נספח תמונות (${f.photos.length})`),
      h('div', { class: 'muted small' }, 'תמונה שמצלמים כאן נשמרת גם בעץ. אפשר לבחור תמונות מכל העצים בסקר.'),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        ps.flatMap(({ t }) => { const of = ps.length > 1 ? ' · עץ ' + (t.num || '?') : ''; return [
          h('button', { class: 'btn primary', onclick: () => thrShoot(s, f, t, rr) }, '📷 צלם לטופס' + of),
          h('button', { class: 'btn', onclick: () => { into = t; gal.value = ''; gal.click(); } }, '🖼 מהגלריה' + of)]; }),
        h('button', { class: 'btn', onclick: () => thrPickPhotos(s, f, rr) }, '🌳 בחר מתמונות העצים'), gal),
      items.length ? h('div', { class: 'stack', style: 'gap:8px' }, items) : h('div', { class: 'muted' }, 'אין תמונות בטופס.'),
      h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, h('span', { class: 'muted' }, 'בעמוד:'),
        ...[2, 4].map(n => h('button', { class: 'chip' + ((f.per === 4 ? 4 : 2) === n ? ' on' : ''), onclick: () => { f.per = n; saveSoon(); rr(); } }, n === 2 ? '2 גדולות' : '4 קטנות'))));
  }
  // תמונות חדשות של העץ (אחרי צילום) נכנסות לטופס
  function thrAddNew(f, t, before) {
    for (const p of t.photos) if (!before.has(p.id) && !f.photos.some(x => x.p === p.id))
      f.photos.push({ id: p.id, t: t.id, p: p.id, cap: f.photos.some(x => x.t === t.id) ? (p.note || '') : thrCap(t, p) });
  }
  function thrAdopt(s, f) {
    const t = s.trees.find(x => x.id === thrPending.t);
    if (!t) { thrPending = null; return; }
    const n = f.photos.length;
    thrAddNew(f, t, thrPending.before);
    // מצלמת המכשיר (כשהמצלמה של האפליקציה לא זמינה) שומרת אחרי שהמסך כבר חזר: מחכים לתמונה בפעם הבאה שהמסך נבנה
    if (f.photos.length > n) { thrPending = null; saveSoon(); }
  }
  async function thrShoot(s, f, t, rr) {
    curTreeId = t.id;
    thrPending = { f: f.id, t: t.id, before: new Set(t.photos.map(p => p.id)) };
    await takePhotos();
    await photoSaveChain;
    if (cur !== s || !thrPending) return;
    thrAdopt(s, f);
    rr();
  }

  // בחירה מתמונות העצים בסקר: לחיצה מוסיפה/מסירה, מכמה עצים
  function thrPickPhotos(s, f, rr) {
    const trees = Core.sortTrees(s.trees).filter(t => (t.photos || []).length);
    if (!trees.length) { toast('אין תמונות בסקר', 2500); return; }
    const has = id => f.photos.some(x => x.p === id);
    const toggle = (t, p, el) => {
      if (has(p.id)) f.photos = f.photos.filter(x => x.p !== p.id);
      else f.photos.push({ id: p.id, t: t.id, p: p.id, cap: f.photos.some(x => x.t === t.id) ? (p.note || '') : thrCap(t, p) });
      el.style.outline = has(p.id) ? '4px solid var(--accent)' : 'none';
      el.querySelector('.ck').textContent = has(p.id) ? '✓' : '';
      saveSoon();
    };
    const close = () => { ov.remove(); rr(); };
    const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'card stack', style: 'max-width:760px;width:96%;max-height:90vh' },
        h('h2', { style: 'margin:0;font-size:20px' }, 'בחר תמונות לנספח'),
        h('div', { class: 'muted small' }, 'לחיצה על תמונה מוסיפה או מסירה אותה. אפשר מכמה עצים.'),
        h('div', { class: 'stack', style: 'overflow:auto;gap:12px' }, [...trees.filter(t => thrOf(s, t.id) === f), ...trees.filter(t => thrOf(s, t.id) !== f)].map(t =>
          h('div', { class: 'stack', style: 'gap:6px' }, h('b', {}, 'עץ ' + (t.num || '?') + ' ' + (t.species || '') + (thrOf(s, t.id) === f ? ' (בטופס)' : '')),
            h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, t.photos.map(p => {
              const img = h('img', { alt: '', style: 'width:100%;height:100%;object-fit:cover' });
              thumbUrl(p.id).then(u => { if (u) img.src = u; });
              const el = h('button', { style: `position:relative;width:104px;height:104px;padding:0;border:0;border-radius:10px;overflow:hidden;background:var(--surface-3);outline:${has(p.id) ? '4px solid var(--accent)' : 'none'};outline-offset:-4px`, onclick: () => toggle(t, p, el) },
                img, h('span', { class: 'ck', style: 'position:absolute;top:4px;right:6px;color:#fff;font-weight:700;font-size:22px;text-shadow:0 0 4px #000' }, has(p.id) ? '✓' : ''));
              return el;
            }))))),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: close }, 'סיום'))));
    document.body.append(ov);
  }

  // ---------- תצוגה ו-PDF ----------
  async function thrPreview(s, f) {
    await saveNow();
    toast('מכין את הטופס…', 1500);
    const getPhoto = id => photoBlob(s, id), ps = Threats.parts(f, s);
    let pages;
    try { pages = await Threats.build(f, s, getPhoto); } catch (e) { console.error(e); toast('לא הצלחתי להכין את הטופס: ' + e.message, 4000); return; }
    const name = safeName(`טופס THREATS ${ps.length === 1 ? 'עץ ' + (ps[0].t.num || '') : ps.length > 6 ? ps.length + ' עצים' : thrNums(ps)} - ${Core.oneLine(s.siteName || s.site || '')} ${Core.oneLine(s.street || '')}`) + '.pdf';
    let made = null;
    const make = async () => made || (made = (async () => { const r = await PdfVec.fromHtml(pages, { rootId: 'thrRoot', css: Threats.CSS }); return r; })());
    const view = Threats.view(pages);
    const close = () => { ov.remove(); view.cleanup(); window.removeEventListener('hashchange', close); };
    window.addEventListener('hashchange', close);
    const act = (label, fn) => h('button', { class: 'txt', onclick: async e => {
      const b = e.currentTarget; b.disabled = true;
      try { await fn(await make()); } catch (err) { console.error(err); toast('נכשל: ' + err.message, 4000); } finally { b.disabled = false; }
    } }, label);
    const ov = h('div', { class: 'pdfv' },
      h('div', { class: 'annot-bar' },
        h('button', { class: 'txt', onclick: close }, 'סגור'),
        h('span', { class: 'sp pdfv-title' }, `${pages.length} עמודים`),
        act('📎 שמור במסמכי הסקר', async blob => {
          const file = new File([blob], name, { type: 'application/pdf' });
          const old = (s.docs || []).find(d => d.id === f.docId && !d.deleted);
          if (old) { old.deleted = Date.now(); old.u = Date.now(); }
          const n0 = (s.docs || []).length;
          const save = async () => { if (s === cur) await saveNow(); else await DB.putSurvey(s); };
          await ListDocs.add(s, [file], save, [name]);
          f.docId = s.docs[n0].id;
          await save();
          ListDocs.syncDocs(s, save, null, surveyDocsDir).catch(() => {});
          toast('נשמר במסמכי הסקר' + (old ? ' (במקום הקודם)' : '') + ' ויעלה לדרייב', 3000);
        }),
        act('↗ שליחה', async blob => {
          const file = new File([blob], shareName(name), { type: 'application/pdf' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
          downloadFile(blob, name);
        }),
        h('button', { class: 'txt', title: 'הורדה', 'aria-label': 'הורדה', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { downloadFile(await make(), name); } finally { b.disabled = false; } } }, '⬇')),
      view);
    document.body.append(ov);
  }
