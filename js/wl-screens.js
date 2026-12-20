// רשימות עבודה: המסכים (render, renderLists, renderSetup, renderList)
'use strict';
  // ---------- מסכים ----------
  async function render(hash) {
    const parts = hash.split('/');
    const id = parts[2] ? decodeURIComponent(parts[2]) : null;
    if (id) {
      const l = await byId(id);
      if (!l) { U().go('#/lists'); return; }
      // 1.109: פרטי הסקר (שם, כתובת, סמל…) תמיד מהרשימה החדשה; העצים וההערות מהסקר הקודם
      if (!l.mapV) { for (const m of Object.values(l.map || {})) if (m) m.prev = false; l.mapV = 2; await save(l); }
      // 1.110: בלי חיבור אוטומטי לסקרים קודמים (רק מה שבחרת בעצמך נשאר)
      if (l.mapV < 3) { for (const r of l.rows) if (r.prev && !r.prev.manual) { delete r.prev; r.u = Date.now(); } l.mapV = 3; await save(l); }
      // (1.269) רשימת משנה של קב"ט: #/lists/<id>/k/<מפתח>[/route]
      // המפה של רשימת משנה = המפה של הרשימה כשהמספרים על הקב"ט הזה (l.numKabat, כמו בחירת רשימה משנית)
      if (parts[3] === 'k' && parts[4] != null) {
        const k = decodeURIComponent(parts[4]);
        if (parts[5] !== 'route') return renderList(l, k);
        if (l.numKabat !== k || l.numList) { l.numKabat = k; delete l.numList; await save(l); }
        return renderRoute(l);
      }
      return parts[3] === 'setup' ? renderSetup(l) : parts[3] === 'route' ? renderRoute(l) : renderList(l);
    }
    return renderLists(parts[1] === 'lists-archive');
  }
  // אחרי משיכה מהענן שמשנה משהו: מציירים מחדש, אם לא באמצע הקלדה
  function syncThen(redraw) {
    sync(false).then(ch => { if (ch && !(document.activeElement && document.activeElement.matches('input, textarea, select'))) redraw(); }).catch(() => {});
  }

  let listQuery = '';
  // (1.194, ori) arch: מסך "ארכיון רשימות" (#/lists-archive). רשימה בארכיון (l.offHome) לא מוצגת במסך הרשימות, אבל נשארת זמינה (גם כרשימה משנית במפה של רשימה אחרת)
  async function renderLists(arch) {
    const ui = U(), { h } = ui;
    const again = () => renderLists(arch);
    const lists = (await live()).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const pick = h('input', { type: 'file', accept: '.xlsx,.xlsm,.csv,.xls', style: 'display:none' });
    pick.onchange = async () => {
      const f = pick.files[0]; pick.value = '';
      if (f) await importFile(f);
    };
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    await relinkRefs(lists, local);
    const cidx = await cloudIdx(false);
    // (1.157, ori) כפתור מפה רק לרשימה ראשית: רשימה שמשויכת כמשנית לרשימה אחרת (ולא נפתחה לה מפה משלה) בלי כפתור
    const sideOf = new Map();
    lists.forEach(o => (Array.isArray(o.sides) ? o.sides.map(c => c && c.id) : o.side ? [o.side] : []).forEach(id => { if (id && id !== o.id && !sideOf.has(id)) sideOf.set(id, o); }));
    const isMain = l => !sideOf.has(l.id) || !!l.mapAt || (Array.isArray(l.sides) && l.sides.length > 0);
    const active = lists.filter(l => !l.finished && !l.offHome), finished = lists.filter(l => l.finished), hidden = lists.filter(l => !l.finished && l.offHome);
    // חיפוש בכל הרשימות (גם שהסתיימו או הוסרו), לפי שם, פרויקט, קובץ או כל תא, כמו "חיפוש סקרים בענן"
    const sq = h('input', { class: 'in', type: 'search', placeholder: 'חיפוש ברשימות: שם, פרויקט, מוסד, סמל, עיר…', style: 'font-size:17px', value: listQuery });
    const found = h('div', { class: 'stack' });
    const normal = h('div', { class: 'stack' });
    const doSearch = () => {
      listQuery = sq.value;
      const words = norm(sq.value).split(' ').filter(Boolean);
      if (!words.length) { found.replaceChildren(); normal.classList.remove('hidden'); return; }
      const hits = lists.map(l => {
        const meta = norm([l.name, l.project, l.file].join(' '));
        const rowsHit = l.rows.filter(r => !r.deleted && words.every(w => (meta + ' ' + norm(Object.values(r.cells).join(' '))).includes(w)));
        return { l, ok: words.every(w => meta.includes(w)) || rowsHit.length, rowsHit };
      }).filter(x => x.ok);
      normal.classList.add('hidden');
      found.replaceChildren(h('div', { class: 'muted small' }, hits.length ? `${hits.length} רשימות` : 'לא נמצאו רשימות'),
        ...hits.map(x => h('div', { class: 'stack', style: 'gap:4px' }, card(x.l),
          x.rowsHit.length && x.rowsHit.length < x.l.rows.filter(r => !r.deleted).length ? h('div', { class: 'muted small', style: 'padding-inline-start:12px' },
            'נמצא בשורות: ' + x.rowsHit.slice(0, 6).map(r => Object.values(r.cells).filter(Boolean).slice(0, 3).join(' ')).join(' · ') + (x.rowsHit.length > 6 ? ' …' : '')) : null)));
    };
    sq.addEventListener('input', doSearch);
    // כמו בסקרים: סיום רשימה, הסרה מהמסך (בלי מחיקה), החזרה ומחיקה (עם ביטול)
    const rowDone = r => { const s = r.sid && local.get(r.sid); if (s) return s.finished || s.finishPending; const e = r.sid && cidx.get(r.sid); return e && e.finished && !e.deleted; };
    // (1.269) רשימות המשנה לפי קב"ט (ירושלים כללי) מתחת לכרטיס של הרשימה: צ'יפ לכל קב"ט (הסתיימו/מוסדות)
    const kixL = lists.some(kabatSubsOn) ? kabatIndex(lists.filter(x => !x.deleted)) : null;
    const subChips = l => kixL && kabatSubsOn(l) ? h('div', { class: 'row project-chips', style: 'gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px' }, h('span', { class: 'small muted' }, '📋 רשימות משנה:'),
      ...kabatSubs(l, kixL).map(x => { const rs = x.rows.filter(r => !(r.closedAuto && r.flag === 'gone')), d = rs.filter(rowDone).length;
        return h('button', { class: 'chip', title: 'רשימת המשנה של ' + x.name, style: x.k !== KAB_NONE && kixL.colors.get(x.k) ? `border-inline-start:6px solid ${kixL.colors.get(x.k)}` : '',
          onclick: e => { e.stopPropagation(); ui.go(subUrl(l, x.k)); }, onkeydown: e => e.stopPropagation() }, `${x.name} (${d ? d + '/' : ''}${rs.length})`); })) : null;
    const act = (label, title, fn, cls) => h('button', { class: 'btn ' + (cls || ''), title, onclick: e => { e.stopPropagation(); fn(); }, onkeydown: e => e.stopPropagation() }, label);
    const card = l => {
      const rs = l.rows.filter(r => !r.deleted);
      const doneN = rs.filter(rowDone).length;
      const allDone = rs.length && doneN === rs.length;
      return h('div', { class: 'card survey-item wl-lcard' + (l.finished ? ' fin' : ''), role: 'button', tabindex: 0, onclick: () => ui.go('#/lists/' + encodeURIComponent(l.id)),
        onkeydown: e => { if (e.key === 'Enter') ui.go('#/lists/' + encodeURIComponent(l.id)); } },
        h('div', { style: 'flex:1;min-width:0' },
          h('div', { class: 't' }, l.name || 'רשימה'),
          h('div', { class: 'muted small' }, [l.project ? 'פרויקט ' + l.project : null, `${rs.length} מוסדות`, `${rs.filter(r => r.sid).length} נפתחו`, doneN ? `✓ ${doneN} הסתיימו` : null, l.finished ? 'הרשימה הסתיימה ' + new Date(l.finished).toLocaleDateString('he-IL') : null].filter(Boolean).join(' · ')),
          allDone && !l.finished ? h('div', { class: 'small', style: 'font-weight:700;color:var(--accent);margin-top:4px' }, '✓ כל המוסדות ברשימה הסתיימו') : null,
          !isMain(l) ? h('div', { class: 'muted small', style: 'margin-top:4px' }, `🗺 מוצגת במפה של "${sideOf.get(l.id).name || 'רשימה'}"`) : null,
          l.finished ? null : subChips(l),
          h('div', { class: 'row', style: 'gap:6px;margin-top:8px;flex-wrap:wrap' },
            isMain(l) && !l.finished ? act('🗺 מפה', 'מסלול ומפה של הרשימה', () => ui.go('#/lists/' + encodeURIComponent(l.id) + '/route'), 'primary') : null,
            l.finished || l.offHome
              ? act(l.offHome && !l.finished ? '↩ החזר לשולחן הרשימות' : '↩ החזר לפעילות', 'החזר לרשימות הפעילות', () => setState(l, { finished: null, offHome: null }), 'primary')
              : [act('✓ סיום רשימה', 'הרשימה עוברת ל"רשימות שהסתיימו"', () => setState(l, { finished: Date.now() }), allDone ? 'primary' : ''),
                act('📦 לארכיון', 'הרשימה עוברת למסך "ארכיון רשימות". היא לא נמחקת ונשארת זמינה, גם כרשימה משנית במפה של רשימה אחרת', () => setState(l, { offHome: Date.now() }))],
            act('🗑 מחק', 'מחיקת הרשימה (הסקרים לא נמחקים)', () => removeList(l), 'danger'))),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, '‹'));
    };
    async function setState(l, ch) {
      for (const [k, v] of Object.entries(ch)) { if (v == null) delete l[k]; else l[k] = v; }
      await save(l);
      ui.toast(ch.finished ? 'הרשימה הסתיימה ועברה ל"רשימות שהסתיימו"' : ch.offHome ? 'הרשימה עברה לארכיון הרשימות (לא נמחקה)' : 'הרשימה חזרה לשולחן הרשימות', 3500,
        ch.finished || ch.offHome ? 'בטל' : null, () => setState(l, { finished: null, offHome: null }));
      again();
    }
    async function removeList(l) {
      if (!confirm(`למחוק את הרשימה "${l.name}"? הסקרים שנפתחו ממנה לא נמחקים.`)) return;
      const copy = JSON.parse(JSON.stringify(l));
      l.deleted = Date.now(); await save(l);
      ui.toast('הרשימה נמחקה', 6000, 'בטל', async () => { Object.assign(l, copy); delete l.deleted; await save(l); again(); });
      again();
    }
    if (arch) {
      // מסך הארכיון: רק הרשימות שהועברו לארכיון, עם חיפוש בתוכן
      const words = () => norm(sq.value).split(' ').filter(Boolean);
      const box = h('div', { class: 'stack' });
      const draw = () => { const w = words(); const shown = hidden.filter(l => { const t = norm([l.name, l.project, l.file].join(' ') + ' ' + l.rows.filter(r => !r.deleted).map(r => Object.values(r.cells).join(' ')).join(' ')); return w.every(x => t.includes(x)); });
        box.replaceChildren(h('div', { class: 'muted small' }, hidden.length ? `${shown.length} מתוך ${hidden.length} רשימות בארכיון` : 'אין רשימות בארכיון'), ...shown.map(card)); };
      sq.value = '';
      sq.placeholder = 'חיפוש בארכיון: שם, פרויקט, מוסד, סמל, עיר…';
      sq.removeEventListener('input', doSearch); sq.addEventListener('input', draw);
      ui.app().replaceChildren(ui.bar('ארכיון רשימות', '#/lists'),
        h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
          h('div', { class: 'muted small' }, 'רשימות שהעברת לארכיון. הן לא נמחקו: אפשר לפתוח אותן, והן ממשיכות להופיע כרשימה משנית במפה של רשימה אחרת. "↩ החזר לשולחן הרשימות" מחזיר רשימה למסך הרשימות.'),
          hidden.length ? sq : null, box));
      draw();
      syncThen(again);
      return;
    }
    // (1.195) שורות שפוצלו (כמה סמלי מוסד בתא אחד): הודעה עד שפותחים את הפירוט, ואחר כך כפתור קטן
    const splitBox = h('div', {});
    (async () => {
      const gs = splitGroups(lists); if (!gs.length) return;
      const seen = new Set((await DB.getKV(SPLIT_SEEN, []).catch(() => [])) || []), fresh = gs.filter(g => !seen.has(g.key)).length;
      splitBox.replaceChildren(fresh
        ? h('div', { class: 'card stack', style: 'background:#fff2cc;color:#5a4300' }, h('div', { class: 'small' }, `✂ ${fresh} שורות שהיו בהן כמה סמלי מוסד בתא אחד פוצלו לשורה לכל סמל.`), h('button', { class: 'btn', style: 'align-self:flex-start', onclick: async () => { await splitReport(); again(); } }, 'הצג אילו, ואם בוצעו'))
        : h('button', { class: 'link-btn small', onclick: () => splitReport() }, `✂ שורות שפוצלו לפי סמל מוסד (${gs.length})`));
    })().catch(() => {});
    ui.app().replaceChildren(ui.bar('עבודה לפי רשימה', '#/'),
      h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' },
        h('div', { class: 'card stack' },
          h('div', { class: 'small' }, 'רשימת מוסדות מאקסל (למשל רשימת המעונות מהלקוח): אפשר לערוך את התאים כאן, לבחור איזו עמודה היא הכתובת, העיר, סמל המוסד והמנהל/ת, ולפתוח סקר מכל שורה. לפני הפתיחה האפליקציה מחפשת סקר קודם באותו מקום (גם בארכיון בגוגל דרייב), כדי להתחיל מהסקר של השנה שעברה עם העצים והתמונות.'),
          h('button', { class: 'btn primary big', onclick: () => pick.click() }, '📥 ייבוא רשימה מאקסל'), pick,
          h('button', { class: 'btn big', title: 'רשימה ריקה בלי קובץ, לעבודות שונות באותו יום. יש לה טבלה, מפה ומסלול כמו לכל רשימה', onclick: () => newTempList() }, '➕ רשימה זמנית (בלי קובץ)'),
          h('div', { class: 'muted small', style: 'text-align:center' }, 'במחשב אפשר גם לגרור את קובץ האקסל לכאן')),
        splitBox,
        lists.length ? sq : h('div', { class: 'empty' }, ui.icon('list'), 'עוד אין רשימות. ייבא קובץ אקסל של רשימת מוסדות.'),
        found,
        h('div', { class: 'stack' }, normal),
        ));
    normal.append(...active.map(card),
      finished.length ? h('details', { class: 'wl-sec' }, h('summary', {}, `רשימות שהסתיימו (${finished.length})`), h('div', { class: 'stack' }, finished.map(card))) : '',
      hidden.length ? h('button', { class: 'btn', style: 'align-self:flex-start', onclick: () => { listQuery = ''; ui.go('#/lists-archive'); } }, `📦 ארכיון רשימות (${hidden.length})`) : '');
    if (listQuery) doSearch();
    syncThen(again);
  }

  // (1.172, ori) רשימה זמנית: עבודות לא קשורות שרוצים לעשות באותו יום. רשימה ריקה עם עמודות בסיס משויכות,
  // ומשם הכל כמו ברשימה רגילה: ➕ שורה, הוספה / הסתרה / מחיקה של עמודות (הגדרות), מפה ומסלול, סיום רשימה
  async function newTempList() {
    const ui = U(), d = new Date();
    const cols = [['siteName', 'שם המוסד / האתר'], ['street', 'כתובת'], ['city', 'עיר'], ['code', 'סמל מוסד'], ['manager', 'איש קשר'], [null, 'טלפון'], [null, 'הערות']]
      .map(([key, name], i) => ({ key, id: 'c' + i, name }));
    const l = { id: uid(), temp: true, name: `רשימה זמנית ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`, file: '', project: '', type: 'safety',
      cols: cols.map(c => ({ id: c.id, name: c.name })), rows: [], map: {}, hide: [], mapV: 3, created: Date.now() };
    for (const f of FIELDS) { const c = cols.find(x => x.key === f.key); l.map[f.key] = { col: c ? c.id : '', pre: '', prev: false }; }
    l.rows.push({ id: uid(), cells: {}, u: Date.now() });
    await save(l);
    ui.toast('נפתחה רשימה זמנית. ממלאים שורה לכל עבודה (➕ שורה), ובהגדרות הרשימה אפשר לשנות שם, פרויקט ועמודות', 5000);
    ui.go('#/lists/' + encodeURIComponent(l.id));
  }
  async function importFile(f) {
    const ui = U();
    try {
      const sheets = (await readFile(f)).filter(s => s.rows.some(r => r.some(v => cellText(v))));
      if (!sheets.length) throw new Error('הקובץ ריק');
      const sh = sheets[0];
      const title = sh.rows.slice(0, guessHeader(sh.rows)).flat().map(cellText).filter(t => t.length > 8).sort((a, b) => b.length - a.length)[0];
      const l = { id: uid(), name: (title || f.name.replace(/\.[^.]+$/, '')).slice(0, 120), file: f.name, project: '', type: 'safety',
        raw: sh.rows.map(r => Array.from(r, v => cellText(v))), headerRow: guessHeader(sh.rows), created: Date.now() };
      buildFromRaw(l);
      await addCityColumn(l);
      // עמודת "סדר נסיעה" (מספרים): סדר המסלול מוכן מהקובץ
      const oc = l.cols.find(c => /^(סדר(\s*(נסיעה|עבודה))?|מס'?\s*בסדר)$/.test(c.name.trim()));
      const live = l.rows.filter(r => !r.deleted);
      l.hide = [];
      if (oc && live.length && live.every(r => /^\d+$/.test(clean(r.cells[oc.id])))) {
        l.route = live.slice().sort((a, b) => +clean(a.cells[oc.id]) - +clean(b.cells[oc.id])).map(r => r.id);
        l.hide.push(oc.id); // המספר מוצג ממילא ליד "פתח סקר"
      }
      // עמודת עיר עם אותה עיר בכל השורות (למשל כולן ירושלים): מוסתרת כדי שיהיה מקום לשאר העמודות. אפשר להחזיר אותה
      const cc = l.map.city && l.map.city.col;
      if (cc && live.length > 1 && new Set(live.map(r => clean(r.cells[cc]))).size === 1) l.hide.push(cc);
      // פרויקט: רק אם שם של פרויקט קיים מופיע בכותרת או בשם הקובץ (למשל "אמונה"), לא הפרויקט האחרון
      const hay = norm(l.name + ' ' + f.name);
      l.project = (await ui.projectsRecent()).filter(p => norm(p).length >= 3).find(p => hasWord(hay, norm(p)) || hay.includes(norm(p))) || '';
      // (1.184) כישור שמתאים לשם הקובץ / הפרויקט: נבחר מיד (אפשר להחליף ברשימה), העמודות שלו משויכות, והבדיקה מוצגת
      if (root.Skills) {
        await Skills.ready;
        const sk = Skills.suggest(l);
        if (sk) {
          l.skill = sk.id; Skills.applyMap(sk, l);
          const res = Skills.check(sk, l, api._t);
          ui.toast(`כישור "${sk.name}": ${Skills.LEVEL[res.level]}` + (res.level === 'ok' ? '' : ' (פרטים במסך הרשימה)'), 5000);
        }
      }
      // (1.195) כמה סמלי מוסד בתא אחד: שורה לכל סמל
      sameCodeFill(l); closedMark(l);
      { const sp = splitMulti(l); if (sp.length) ui.toast(`✂ ${sp.length} שורות עם כמה סמלי מוסד פוצלו לשורה לכל סמל (${sp.reduce((a, x) => a + x.codes.length, 0)} שורות)`, 5000); }
      // (1.203) קובץ האקסל עצמו נכנס למסמכים של הרשימה, ומגובה לדרייב כמו שאר המסמכים
      if (root.ListDocs) await ListDocs.addSource(l, f).catch(e => console.warn('אקסל מקור', e));
      await save(l);
      ui.go('#/lists/' + encodeURIComponent(l.id) + '/setup');
    } catch (e) { ui.toast('הייבוא נכשל: ' + e.message, 5000); }
  }

  // הגדרות הרשימה: שם, פרויקט, סוג הסקר, העמודות (שם, הוספה, מחיקה) והשיוך לשדות הסקר
  async function renderSetup(l) {
    const ui = U(), { h } = ui;
    const projects = await ui.projectsRecent();
    const draft = JSON.parse(JSON.stringify(l));
    const main = h('main', { class: 'stack', style: 'max-width:820px;margin:0 auto' });
    const back = '#/lists/' + encodeURIComponent(l.id);
    ui.app().replaceChildren(ui.bar({ title: 'הגדרות הרשימה', sub: l.name }, back), main);
    const field = (label, el) => h('div', {}, h('label', { class: 'f' }, label), el);
    // החלפות בשם הקובץ (1.128): ראשי תיבות עם גרשיים (גנ"י, בי"ס) נכתבים בשם הקובץ כמו שבוחרים. בדוח עצמו השם נשאר כמו ברשימה
    draft.repl = (draft.repl || []).map(x => ({ from: x.from, to: x.to }));
    const replFound = () => {
      const out = new Set();
      for (const r of draft.rows) if (!r.deleted) for (const k of ['siteName', 'street']) for (const c of colsOf(draft.map[k])) for (const w of clean(r.cells[c]).split(/\s+/)) if (/[^\s"״”“'׳’]["״”“'׳’][^\s"״”“'׳’]/.test(w)) out.add(w.replace(/^[({\[]+|[)}\].,;:]+$/g, ''));
      return [...out].filter(w => !draft.repl.some(x => x.from === w));
    };
    const replCard = () => h('div', { class: 'card stack' },
      h('div', { class: 'muted small' }, 'מילה עם גרשיים או סימן שלא נוח בשם קובץ (למשל גנ"י או בי"ס) תיכתב בשם הקובץ כמו שתרשום כאן (למשל גן, בית ספר). זה משפיע רק על שמות הקבצים של הסקרים מהרשימה. כללי השמות של ירושלים וויצו נשארים כמו שהם.'),
      ...draft.repl.map((x, i) => h('div', { class: 'row', style: 'gap:8px;align-items:center' },
        h('input', { class: 'in', style: 'flex:1;min-width:90px', value: x.from, placeholder: 'כתוב ברשימה (גנ"י)', 'aria-label': 'מה להחליף', oninput: e => { x.from = e.target.value; } }),
        h('span', {}, '←'),
        h('input', { class: 'in', style: 'flex:1;min-width:90px', value: x.to, placeholder: 'בשם הקובץ (גן)', 'aria-label': 'במה להחליף', oninput: e => { x.to = e.target.value; } }),
        h('button', { class: 'icon-btn', title: 'הסר', 'aria-label': 'הסר החלפה', onclick: () => { draft.repl.splice(i, 1); draw(); } }, '✕'))),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' },
        replFound().length ? h('span', { class: 'small' }, 'נמצאו ברשימה:') : null,
        ...replFound().slice(0, 12).map(w => h('button', { class: 'chip', onclick: () => { draft.repl.push({ from: w, to: '' }); draw(); const ins = main.querySelectorAll('input[aria-label="במה להחליף"]'); if (ins.length) ins[ins.length - 1].focus(); } }, w)),
        h('button', { class: 'btn', onclick: () => { draft.repl.push({ from: '', to: '' }); draw(); } }, '➕ הוסף החלפה')));
    const draw = () => {
      const colOpts = sel => [h('option', { value: '', selected: !sel ? '' : null }, '— בלי עמודה —'), ...draft.cols.map(c => h('option', { value: c.id, selected: c.id === sel ? '' : null }, c.name))];
      const sample = draft.rows.find(r => !r.deleted);
      const mapRow = f => {
        const m = draft.map[f.key] = draft.map[f.key] || { col: '', pre: '', prev: !!f.prev };
        const prevEl = h('label', { class: 'row small', style: 'gap:6px' }, h('input', { type: 'checkbox', checked: !!m.prev, onchange: e => { m.prev = e.target.checked; } }), 'אם יש סקר קודם: הערך שלו נשאר');
        const ex = h('div', { class: 'muted small' });
        const upd = () => { ex.textContent = sample ? 'בשורה הראשונה: ' + ([clean(m.pre), ...colsOf(m).map(c => clean(sample.cells[c]))].filter(Boolean).join(' ') || '—') : ''; };
        upd();
        // כמה עמודות בסדר שבוחרים (למשל "סוג מוסד" ואז "שם המוסד": "גן ילדים אמונה")
        const colsBox = h('div', { class: 'stack', style: 'gap:6px' });
        const drawCols = () => {
          const arr = colsOf(m).length ? colsOf(m) : [''];
          colsBox.replaceChildren(...arr.map((cid, i) => h('div', { class: 'row', style: 'gap:6px;align-items:center' },
            arr.length > 1 ? h('span', { class: 'wl-rnum', style: 'margin:0' }, String(i + 1)) : null,
            h('select', { class: 'in', style: 'flex:1;min-width:160px', 'aria-label': 'עמודה ' + (i + 1), onchange: e => { const a = [...arr]; a[i] = e.target.value; setCols(m, a); drawCols(); upd(); } }, colOpts(cid)),
            arr.length > 1 ? h('button', { class: 'icon-btn', title: 'קודם', 'aria-label': 'הזז קודם', disabled: i === 0 ? true : null, onclick: () => { const a = [...arr]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setCols(m, a); drawCols(); upd(); } }, '↑') : null,
            arr.length > 1 ? h('button', { class: 'icon-btn', title: 'אחר כך', 'aria-label': 'הזז אחר כך', disabled: i === arr.length - 1 ? true : null, onclick: () => { const a = [...arr]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setCols(m, a); drawCols(); upd(); } }, '↓') : null,
            arr.length > 1 ? h('button', { class: 'icon-btn', title: 'הסר', 'aria-label': 'הסר עמודה', onclick: () => { const a = [...arr]; a.splice(i, 1); setCols(m, a); drawCols(); upd(); } }, '✕') : null)),
            m.col ? h('button', { class: 'btn', style: 'align-self:flex-start', onclick: () => {
              const free = draft.cols.find(c => !colsOf(m).includes(c.id));
              if (!free) return;
              setCols(m, [...colsOf(m), free.id]); drawCols(); upd();
            } }, '➕ עוד עמודה לשדה הזה') : null);
        };
        drawCols();
        return h('div', { class: 'card stack wl-map' },
          h('b', {}, f.label),
          h('div', { class: 'row', style: 'gap:8px;align-items:flex-start' },
            h('div', { style: 'flex:2;min-width:200px' }, h('label', { class: 'f' }, 'עמודות ברשימה (לפי הסדר)'), colsBox),
            h('div', { style: 'flex:1;min-width:150px' }, field('טקסט קבוע לפני', h('input', { class: 'in', value: m.pre || '', placeholder: 'למשל: מעון אמונה', oninput: e => { m.pre = e.target.value; upd(); } })))),
          ex, prevEl);
      };
      main.replaceChildren(
        h('div', { class: 'card stack' },
          field('שם הרשימה', h('input', { class: 'in', value: draft.name || '', oninput: e => { draft.name = e.target.value; } })),
          h('div', { class: 'row', style: 'gap:8px;align-items:stretch' },
            h('div', { style: 'flex:1;min-width:200px' }, field('פרויקט לסקרים (למשל: אמונה)', ui.suggestCombo(h('input', { class: 'in', value: draft.project || '', placeholder: 'בחר מהרשימה או כתוב', oninput: e => { draft.project = e.target.value; } }), () => projects, { arrow: true }))),
            h('div', { style: 'flex:1;min-width:200px' }, field('סוג הסקר', h('select', { class: 'in', onchange: e => { draft.type = e.target.value; draw(); } },
              Object.entries(Construction.TYPES).map(([k, v]) => h('option', { value: k, selected: (draft.type || 'safety') === k ? '' : null }, v)))))),
          draft.raw ? field('שורת הכותרות בקובץ', h('select', { class: 'in', onchange: e => {
            draft.headerRow = +e.target.value; buildFromRaw(draft); addCityColumn(draft).then(draw);
          } }, draft.raw.slice(0, 20).map((r, i) => h('option', { value: i, selected: i === draft.headerRow ? '' : null }, `שורה ${i + 1}: ` + r.filter(Boolean).join(' | ').slice(0, 70))))) : null),
        h('h2', { class: 'proj-head' }, 'איזו עמודה היא מה'),
        h('div', { class: 'muted small' }, 'הערכים נכנסים לפרטי הסקר כשפותחים סקר משורה. "טקסט קבוע לפני" נוסף לפני הערך מהעמודה, ובלי עמודה הוא הערך עצמו (למשל שם המוסד "מעון אמונה" לכל השורות, כמו בסקרים של 2025).'),
        ...fieldsOf(draft).map(mapRow),
        h('h2', { class: 'proj-head' }, 'החלפות בשם הקובץ'),
        replCard(),
        h('h2', { class: 'proj-head' }, `העמודות (${draft.cols.length})`),
        h('div', { class: 'card stack' },
          ...draft.cols.map((c, i) => h('div', { class: 'row', style: 'gap:8px;align-items:center' },
            h('input', { class: 'in', style: 'flex:1', value: c.name, 'aria-label': 'שם העמודה', oninput: e => { c.name = e.target.value; } }),
            h('button', { class: 'icon-btn', title: 'הזז ימינה', disabled: i === 0 ? true : null, onclick: () => { draft.cols.splice(i - 1, 0, draft.cols.splice(i, 1)[0]); draw(); } }, '↑'),
            h('button', { class: 'btn danger', onclick: () => {
              if (!confirm(`למחוק את העמודה "${c.name}" ואת כל הערכים שבה?`)) return;
              draft.cols.splice(i, 1);
              for (const k in draft.map) setCols(draft.map[k], colsOf(draft.map[k]).filter(x => x !== c.id));
              draw();
            } }, 'מחק'))),
          h('button', { class: 'btn', onclick: () => { draft.cols.push({ id: 'n' + uid(), name: 'עמודה חדשה' }); draw(); } }, '➕ הוסף עמודה')),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', onclick: async () => {
            delete draft.raw; delete draft.headerRow;
            for (const r of draft.rows) for (const k of Object.keys(r.cells)) if (!draft.cols.some(c => c.id === k)) delete r.cells[k];
            draft.repl = draft.repl.map(x => ({ from: clean(x.from), to: clean(x.to) })).filter(x => x.from);
            Object.assign(l, draft); delete l.raw; delete l.headerRow;
            if (l.project) DB.setKV('lastProject', l.project.trim());
            // סקרים שכבר נפתחו מהרשימה מקבלים את ההחלפות המעודכנות
            for (const sv of await DB.allSurveys()) if (sv.listRef && sv.listRef.list === l.id && JSON.stringify(sv.nameRepl || []) !== JSON.stringify(l.repl)) { if (l.repl.length) sv.nameRepl = l.repl; else delete sv.nameRepl; await DB.putSurvey(sv); }
            await save(l); ui.go(back);
          } }, 'שמור'),
          h('button', { class: 'btn', onclick: () => ui.go(back) }, 'ביטול'),
          h('span', { style: 'flex:1' }),
          h('button', { class: 'btn danger', onclick: async () => {
            if (!confirm(`למחוק את הרשימה "${l.name}"? הסקרים שנפתחו ממנה לא נמחקים.`)) return;
            l.deleted = Date.now(); l.rows = []; l.cols = []; delete l.raw;
            await save(l); ui.go('#/lists');
          } }, 'מחק רשימה')));
    };
    draw();
  }

  // sub (1.269): רשימת משנה של קב"ט אחד (מפתח, KAB_NONE = ללא קב"ט): רק השורות שלו בטבלה, בספירות, בהורדות ובמספרי המסלול
  async function renderList(l, sub) {
    const ui = U(), { h } = ui;
    // (1.195) כמה סמלי מוסד בתא אחד (גם אחרי עריכת תא, שיוך עמודה או הוספת מוסד): שורה לכל סמל
    if (sameCodeFill(l)) await save(l);
    { const c = closedMark(l); if (c) { await save(l); ui.toast(`⛔ ${c} שורות של "גן סגור" ירדו מהרשימה ומהמסלול (בצ'יפ "לא קיים")`, 4000); } }
    { const sp = splitMulti(l); if (sp.length) { await save(l); ui.toast(`✂ ${sp.length} שורות עם כמה סמלי מוסד פוצלו לשורה לכל סמל`, 4000); } }
    const local = new Map((await DB.allSurveys()).map(s => [s.id, s]));
    const kix = kabatSubsOn(l) ? kabatIndex((await all()).filter(x => !x.deleted)) : null;
    if (!kix) sub = null;
    const inSub = r => sub == null || subKeyOf(l, r, kix) === sub;
    const liveRows = () => l.rows.filter(r => !r.deleted && inSub(r));
    // מספרי המסלול ברשימת משנה: 1..n של התחנות שלה בלבד (המזהים מחושבים מחדש בכל ציור, כי עריכת תא הקב"ט מזיזה שורה)
    let subIds = null;
    const inSeq = sub == null ? null : id => { if (!subIds) subIds = new Set(liveRows().map(r => r.id)); return subIds.has(id); };
    const routeNo = id => { const k = (l.route || []).includes(id) ? seqPos(l, id, inSeq) : 0; return k ? String(k) : ''; };
    // (1.155) עמודת שכונה (גם מהרשימות האחרות), והשכונה לסקרים שכבר נפתחו מהרשימה
    await ensureHood(l).catch(() => {});
    hoodToSurveys(l, local).catch(() => {}).then(() => kabatToSurveys(local)).catch(() => {});
    // סקר שנפתח מהשורה במכשיר אחר, לפני שהרשימה סונכרנה: לפי listRef
    await relinkRefs([l], local);
    let idx = new Map();
    // סקר שהסתיים ("סיום סקר"): לפי הטאבלט או לפי האינדקס בענן (סקר שהסתיים במכשיר אחר)
    const stateOf = r => {
      // (1.155) סימון ידני: לא קיים / לבדיקה
      if (r.flag === 'gone') return { k: 'gone', t: '⛔ לא קיים', d: r.flagNote || '' };
      if (r.flag === 'check') return { k: 'check', t: '🟡 לבדיקה', d: r.flagNote || '' };
      if (!r.sid) return { k: 'todo', t: 'טרם' };
      const a = local.get(r.sid), c = idx.get(r.sid), s = a || c;
      if (!s || s.deleted) return { k: 'todo', t: 'הסקר נמחק' };
      if ((a && a.finished) || (c && c.finished)) return { k: 'done', t: '✓ הסתיים', d: ui.fmtDate(s.date) };
      if (a && a.finishPending) return { k: 'done', t: '✓ הסתיים', d: 'ממתין להעלאה' };
      return { k: 'open', t: 'בעבודה', d: ui.fmtDate(s.date) };
    };
    let filter = 'all';
    let lastShown = [];
    // מיון וסינון לפי עמודה כמו באקסל (נשמר במכשיר הזה לכל רשימה). '_st' = עמודת הסטטוס
    const VKEY = 'wlView:' + l.id;
    const saved = (await DB.getKV(VKEY, null)) || {};
    const view = { sort: saved.sort || (!saved.filt && (l.route || []).length ? { col: '_route', dir: 1 } : null), filt: Object.fromEntries(Object.entries(saved.filt || {}).map(([k, v]) => [k, new Set(v)])),
      // (1.146, ori) רוחב עמודה שנקבע ביד (גרירה) או אוטומטית (לחיצה כפולה), בפיקסלים, במכשיר הזה
      w: Object.assign({}, saved.w || {}) };
    const saveView = () => DB.setKV(VKEY, { sort: view.sort, filt: Object.fromEntries(Object.entries(view.filt).map(([k, v]) => [k, [...v]])), w: view.w }).catch(() => {});
    const valOf = (r, cid) => cid === '_st' ? stateOf(r).t : cid === '_route' ? routeNo(r.id) : clean(r.cells[cid]);
    const cmp = (a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he', { numeric: true, sensitivity: 'base' });
    function colMenu(cid, name, btn) {
      document.querySelectorAll('.wl-pop').forEach(x => x.remove());
      const rs = liveRows();
      const vals = [...new Set(rs.map(r => valOf(r, cid)))].sort(cmp);
      const cur = view.filt[cid];
      const chosen = new Set(cur ? [...cur] : vals);
      const listBox = h('div', { class: 'wl-pop-list' });
      const search = h('input', { class: 'in', type: 'search', placeholder: 'חיפוש', style: 'min-height:40px' });
      const drawVals = () => {
        const w = norm(search.value);
        const vis = vals.filter(v => !w || norm(v).includes(w));
        // (1.229, ori) חיפוש בלי תוצאות: הודעה במקום רשימה ריקה
        if (!vis.length) { listBox.replaceChildren(h('div', { class: 'wl-pop-empty muted small' }, `אין ערך שמכיל "${search.value.trim()}" בעמודה הזו`)); return; }
        const all = h('input', { type: 'checkbox', checked: vis.every(v => chosen.has(v)), onchange: e => { for (const v of vis) e.target.checked ? chosen.add(v) : chosen.delete(v); drawVals(); } });
        listBox.replaceChildren(h('label', { class: 'wl-pop-row', style: 'font-weight:700' }, all, '(בחר הכל)'),
          ...vis.map(v => h('label', { class: 'wl-pop-row' }, h('input', { type: 'checkbox', checked: chosen.has(v), onchange: e => { e.target.checked ? chosen.add(v) : chosen.delete(v); } }), v || '(ריקים)')));
      };
      search.addEventListener('input', drawVals);
      drawVals();
      const vv = window.visualViewport;
      const done = () => { pop.remove(); document.removeEventListener('pointerdown', outside, true); if (vv) vv.removeEventListener('resize', place); window.removeEventListener('resize', place); };
      const outside = e => { if (!pop.contains(e.target) && e.target !== btn) done(); };
      const sortBtn = (dir, label) => h('button', { class: 'btn block' + (view.sort && view.sort.col === cid && view.sort.dir === dir ? ' primary' : ''), onclick: () => { view.sort = { col: cid, dir }; saveView(); done(); draw(); } }, label);
      // (1.229, ori) החלון נכנס בגובה המסך: החלק העליון נגלל בתוכו, וכפתורי אישור/נקה/ביטול תמיד גלויים למטה
      const pop = h('div', { class: 'wl-pop card' }, h('div', { class: 'wl-pop-body stack' },
        h('b', {}, cid === '_st' ? 'סטטוס הסקר וסדר הנסיעה' : name),
        cid === '_st' && (l.route || []).length ? h('button', { class: 'btn block' + (view.sort && view.sort.col === '_route' ? ' primary' : ''), onclick: () => { view.sort = { col: '_route', dir: 1 }; saveView(); done(); draw(); } }, '🚗 מיון לפי סדר הנסיעה (1, 2, 3…)') : null,
        cid === '_st' ? null : h('label', { class: 'small', style: 'display:block' }, 'העמודה הזו היא (לפתיחת סקר):',
          h('select', { class: 'in', style: 'margin-top:4px', onchange: e => {
            for (const f of FIELDS) { const m = l.map[f.key] = l.map[f.key] || { col: '', pre: '', prev: !!f.prev }; setCols(m, colsOf(m).filter(x => x !== cid)); }
            if (e.target.value) { const m = l.map[e.target.value]; setCols(m, e.target.value === 'siteName' ? [...colsOf(m), cid] : [cid]); }
            save(l); done(); draw();
            ui.toast(e.target.value ? `"${name}" שויכה ל${FIELDS.find(f => f.key === e.target.value).label}` : `"${name}" לא משויכת לשדה`, 2500);
          } },
            h('option', { value: '' }, '— לא משויכת —'),
            ...fieldsOf(l).map(f => { const cs = colsOf(l.map[f.key]), other = cs.filter(x => x !== cid).map(x => (l.cols.find(c => c.id === x) || {}).name).filter(Boolean);
              return h('option', { value: f.key, selected: cs.includes(cid) ? '' : null }, f.label + (other.length && !cs.includes(cid) ? (f.key === 'siteName' ? ' (בנוסף ל"' + other.join('", "') + '")' : ' (במקום "' + other.join('", "') + '")') : '')); }))),
        sortBtn(1, '↓ מיון מהקטן לגדול (א→ת)'), sortBtn(-1, '↑ מיון מהגדול לקטן (ת→א)'),
        cid === '_st' ? null : h('button', { class: 'btn block', onclick: () => { l.hide = [...new Set([...(l.hide || []), cid])]; save(l); done(); draw(); ui.toast(`העמודה "${name}" הוסתרה. "הצג עמודות מוסתרות" מחזיר אותה`, 3000); } }, '🙈 הסתר את העמודה'),
        search, listBox),
        h('div', { class: 'row wl-pop-foot', style: 'gap:6px' },
          h('button', { class: 'btn primary', onclick: () => {
            if (vals.every(v => chosen.has(v))) delete view.filt[cid]; else view.filt[cid] = new Set(chosen);
            saveView(); done(); draw();
          } }, 'אישור'),
          h('button', { class: 'btn', onclick: () => { delete view.filt[cid]; if (view.sort && view.sort.col === cid) view.sort = null; saveView(); done(); draw(); } }, 'נקה'),
          h('button', { class: 'btn', onclick: done }, 'ביטול')));
      document.body.append(pop);
      const w = Math.min(300, window.innerWidth - 16);
      pop.style.width = w + 'px';
      // מיקום לפי האזור הנראה בפועל (גם כשהמקלדת פתוחה): מתחת לכפתור, ואם אין מקום, מוזז למעלה
      function place() {
        if (!pop.isConnected) return;
        const r = btn.getBoundingClientRect();
        const top0 = vv ? vv.offsetTop : 0, vh = vv ? vv.height : window.innerHeight;
        pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
        pop.style.maxHeight = 'none'; pop.style.top = '0px';
        const need = pop.scrollHeight, avail = vh - 16;
        const top = Math.max(top0 + 8, Math.min(r.bottom + 4, top0 + vh - 8 - Math.min(need, avail)));
        pop.style.top = top + 'px';
        pop.style.maxHeight = Math.max(160, top0 + vh - 8 - top) + 'px';
      }
      place();
      if (vv) vv.addEventListener('resize', place);
      window.addEventListener('resize', place);
      setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    }
    const headBtn = (cid, name) => {
      const on = view.filt[cid], so = view.sort && view.sort.col === cid ? view.sort.dir : 0;
      const b = h('button', { class: 'wl-fbtn' + (on || so ? ' on' : ''), title: 'מיון וסינון', 'aria-label': 'מיון וסינון: ' + name,
        onclick: e => { e.stopPropagation(); colMenu(cid, name, b); } }, (so === 1 ? '↓' : so === -1 ? '↑' : '') + (on ? '⧩' : '▾'));
      return b;
    };
    // (1.146) חיפוש על כל הטבלה: כל העמודות (גם מוסתרות), הסטטוס ומספר במסלול. התאים שנמצאו מסומנים
    const q = h('input', { class: 'in wl-search', type: 'search', placeholder: '🔎 חיפוש בכל הטבלה (שם, כתובת, סמל, מנהל, טלפון…)', 'aria-label': 'חיפוש בכל הטבלה', style: 'flex:1;min-width:200px' });
    const qInfo = h('span', { class: 'small muted' });
    // רוחב עמודות: גרירת הקו בצד הכותרת = ביד, לחיצה כפולה עליו = לפי הטקסט הארוך בעמודה
    const meas = document.createElement('canvas').getContext('2d');
    const textW = (t, bold) => { meas.font = (bold ? '700 ' : '400 ') + '15px Arimo, Arial, sans-serif'; return meas.measureText(String(t || '')).width; };
    const fitW = cid => { const c = l.cols.find(x => x.id === cid); const rs = liveRows();
      return Math.round(Math.min(900, Math.max(60, textW(c ? c.name : '', true) + 34, ...rs.map(r => textW(r.cells[cid]))) + 20)); };
    const tableEl = () => table.querySelector('table');
    const setW = (cid, px) => { view.w[cid] = Math.round(px); const t = tableEl(); if (t) t.style.setProperty('--w-' + cid, view.w[cid] + 'px'); };
    function resizer(cid) {
      let x0 = 0, w0 = 0, moved = false, lastUp = 0;
      const el = h('div', { class: 'wl-rsz', title: 'גרור כדי לשנות רוחב · לחיצה כפולה = רוחב לפי התוכן', 'aria-hidden': 'true' });
      el.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId);
        const inp = table.querySelector(`td[data-c="${cid}"] .wl-cell`), th = el.parentElement;
        x0 = e.clientX; w0 = view.w[cid] || (inp ? inp.getBoundingClientRect().width : th.getBoundingClientRect().width); moved = false;
        el.classList.add('on');
      });
      el.addEventListener('pointermove', e => {
        if (!el.hasPointerCapture(e.pointerId)) return;
        // מימין לשמאל: גרירה שמאלה מרחיבה
        const dx = (document.dir === 'ltr' ? 1 : -1) * (e.clientX - x0);
        if (Math.abs(dx) > 3) moved = true;
        if (moved) setW(cid, Math.max(50, w0 + dx));
      });
      const up = e => {
        if (!el.hasPointerCapture || !el.classList.contains('on')) return;
        el.classList.remove('on');
        if (moved) { saveView(); return; }
        // לחיצה כפולה (גם באצבע): רוחב לפי הטקסט הארוך בעמודה
        const now = Date.now();
        if (now - lastUp < 400) { setW(cid, fitW(cid)); saveView(); lastUp = 0; } else lastUp = now;
      };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      el.addEventListener('click', e => e.stopPropagation());
      return el;
    }
    const clearBox = h('span');
    const widthBox = h('span', { class: 'row', style: 'gap:8px;flex-wrap:wrap' });
    const hideBox = h('span');
    const dayBox = h('div', { class: 'row project-chips', style: 'gap:6px;flex-wrap:wrap;align-items:center' });
    const table = h('div', { class: 'wl-wrap' });
    const counts = h('div', { class: 'muted small', role: 'status' });
    const chipsBox = h('div', { class: 'project-chips' });
    const saveSoon = ui.debounce(() => save(l), 600);
    // (1.269) רשימות המשנה לפי קב"ט: צ'יפ לכל קב"ט (כמה מוסדות, כמה הסתיימו), ו"כל הרשימה"
    const subBox = h('div', { class: 'stack', style: 'gap:4px' });
    const drawSubs = () => {
      if (!kix) return;
      const doneOf = rs => rs.filter(r => stateOf(r).k === 'done').length;
      // (הסתיימו/מוסדות), בלי שורות "גן סגור" כמו ב"הכל"
      const tag = rs => { const n = rs.filter(r => !(r.closedAuto && r.flag === 'gone')).length, d = doneOf(rs); return ` (${d ? d + '/' : ''}${n})`; };
      const chip = (k, name, rs) => h('button', { class: 'chip' + (sub === k ? ' on' : ''), title: k == null ? 'כל המוסדות ברשימה' : 'רשימת המשנה של ' + name,
        style: k != null && k !== KAB_NONE && kix.colors.get(k) ? `border-inline-start:6px solid ${kix.colors.get(k)}` : '', onclick: () => ui.go(subUrl(l, k)) }, name + tag(rs));
      const subs = kabatSubs(l, kix);
      subBox.replaceChildren(h('div', { class: 'row project-chips', style: 'gap:6px;flex-wrap:wrap;align-items:center' }, h('b', { class: 'small' }, '📋 רשימות משנה לפי קב"ט:'),
        chip(null, 'כל הרשימה', l.rows.filter(r => !r.deleted)), ...subs.map(x => chip(x.k, x.name, x.rows))),
        sub != null ? h('div', { class: 'muted small' }, 'רק המוסדות של הקב"ט הזה: בטבלה, במפה ובסדר הנסיעה (מספרים משלו), בהורדות ובדוח המנהלים. כל שינוי כאן נשמר ברשימה הכללית.') : null);
    };
    // מוסד חדש ברשימת משנה: עמודת הקב"ט ממולאת בשם הקב"ט שלה
    const subPre = () => { const c = sub != null && sub !== KAB_NONE ? colsOf((l.map || {}).kabat)[0] : null; return c ? { [c]: subName(sub, kix) } : null; };
    const draw = () => {
      subIds = null;
      drawSubs();
      const rs = liveRows();
      const n = { all: rs.filter(r => !(r.closedAuto && r.flag === 'gone')).length, todo: 0, open: 0, done: 0, check: 0, gone: 0 };
      for (const r of rs) n[stateOf(r).k]++;
      chipsBox.replaceChildren(...[['all', 'הכל'], ['todo', 'טרם נפתחו'], ['open', 'בעבודה'], ['done', 'הסתיימו'], ['check', '🟡 לבדיקה'], ['gone', '⛔ לא קיים']].filter(([k]) => !['check', 'gone'].includes(k) || n[k] || filter === k).map(([k, t]) =>
        h('button', { class: 'chip' + (filter === k ? ' on' : ''), onclick: () => { filter = k; draw(); } }, `${t} (${n[k]})`)));
      const words = norm(q.value).split(' ').filter(Boolean);
      const hay = r => norm([...Object.values(r.cells), stateOf(r).t, valOf(r, '_route')].join(' '));
      // (1.231, ori: "גן סגור" בכללי ירושלים) שורות "גן סגור" מוסתרות מ"הכל" (עברו ל"לא קיים"), אבל חיפוש מוצא גם אותן
      const shown = rs.filter(r => (filter === 'all' ? words.length || !(r.closedAuto && r.flag === 'gone') : stateOf(r).k === filter) && (!words.length || ((t) => words.every(w => t.includes(w)))(hay(r)))
        && Object.entries(view.filt).every(([cid, set]) => (cid !== '_st' && !l.cols.some(c => c.id === cid)) || set.has(valOf(r, cid))));
      if (view.sort && (view.sort.col === '_st' || view.sort.col === '_route' || l.cols.some(c => c.id === view.sort.col))) {
        const { col, dir } = view.sort;
        const rn = r => +routeNo(r.id) || 1e9;
        shown.sort((a, b) => { const x = valOf(a, col), y = valOf(b, col); return (x === '') - (y === '') || dir * cmp(x, y) || (col === '_st' ? rn(a) - rn(b) : 0); });
      }
      lastShown = shown;
      const dc = dayCol(l), days = daysOf(l);
      const byDay = !!(dc && days.length && view.sort && (view.sort.col === '_route' || view.sort.col === dc.id));
      const dayOn = dc && view.filt[dc.id] && view.filt[dc.id].size === 1 ? [...view.filt[dc.id]][0] : null;
      dayBox.replaceChildren(...(days.length > 1 ? [h('span', { class: 'small muted' }, 'ימים:'),
        h('button', { class: 'chip' + (!dayOn ? ' on' : ''), onclick: () => { delete view.filt[dc.id]; saveView(); draw(); } }, 'כל הימים'),
        ...days.map(d => h('button', { class: 'chip' + (dayOn === d ? ' on' : ''), onclick: () => { view.filt[dc.id] = new Set([d]); if (!view.sort) view.sort = { col: (l.route || []).length ? '_route' : dc.id, dir: 1 }; saveView(); draw(); } },
          `${d} (${rs.filter(r => clean(r.cells[dc.id]) === d).length})`))] : []));
      const hid = (l.hide || []).filter(id => l.cols.some(c => c.id === id));
      hideBox.replaceChildren(hid.length ? h('button', { class: 'btn', onclick: () => { l.hide = []; save(l); draw(); } }, `👁 הצג עמודות מוסתרות (${hid.map(id => l.cols.find(c => c.id === id).name).join(', ')})`) : '');
      const active = Object.keys(view.filt).length || view.sort;
      clearBox.replaceChildren(active ? h('button', { class: 'btn', onclick: () => { view.filt = {}; view.sort = null; saveView(); draw(); } }, '✕ נקה מיון וסינון') : '');
      counts.textContent = shown.length === rs.length ? `${rs.length} שורות` : `${shown.length} מתוך ${rs.length} שורות`;
      qInfo.textContent = words.length ? (shown.length ? `נמצאו ${shown.length}` : 'לא נמצא') : '';
      const hit = v => words.length && words.some(w => norm(v).includes(w));
      // רוחב כל עמודה לפי הטקסט הארוך בה (בגבולות), כדי שכתובת שלמה תיראה בלי לגלול בתוך התא
      const cols = visCols(l);
      const width = new Map(cols.map(c => [c.id, Math.min(38, Math.max(8, c.name.length, ...rs.map(r => (r.cells[c.id] || '').length)) + 2)]));
      const mapped = new Map(Object.entries(l.map || {}).filter(([k]) => fieldsOf(l).some(f => f.key === k)).flatMap(([k, m]) => { const cs = colsOf(m); return cs.map((c, i) => [c, FIELDS.find(f => f.key === k).label + (cs.length > 1 ? ` (${i + 1})` : '')]); }));
      const fixed = cols.filter(c => view.w[c.id]);
      const autoBtn = h('button', { class: 'btn', title: 'כל עמודה ברוחב של הטקסט הארוך בה', onclick: () => { cols.forEach(c => setW(c.id, fitW(c.id))); saveView(); draw(); } }, '↔ התאם רוחב לכל העמודות');
      widthBox.replaceChildren(autoBtn, ...(fixed.length ? [h('button', { class: 'btn', onclick: () => { view.w = {}; saveView(); draw(); } }, '↺ רוחב עמודות רגיל')] : []));
      table.replaceChildren(h('table', { class: 'wl-table', style: cols.filter(c => view.w[c.id]).map(c => `--w-${c.id}:${view.w[c.id]}px`).join(';') },
        h('thead', {}, h('tr', {}, h('th', { class: 'wl-act' }, h('div', { class: 'wl-th' }, h('span', {}, 'סקר'), headBtn('_st', 'סטטוס הסקר'))), ...cols.map(c => h('th', { class: 'wl-thr' }, h('div', { class: 'wl-th' }, h('span', {}, c.name), headBtn(c.id, c.name)), mapped.has(c.id) ? h('div', { class: 'wl-tag' }, '← ' + mapped.get(c.id)) : null, resizer(c.id))), h('th', {}))),
        h('tbody', {}, shown.flatMap((r, i) => {
          const st = stateOf(r);
          // מפריד בין ימים, כשהרשימה ממוינת לפי סדר הנסיעה או לפי היום
          const dv = dc && byDay ? clean(r.cells[dc.id]) : null;
          const sep = dc && byDay && (i === 0 || clean(shown[i - 1].cells[dc.id]) !== dv)
            ? h('tr', { class: 'wl-dayrow' }, h('td', { colspan: cols.length + 2 }, h('span', { class: 'wl-daylbl' }, `${dv || 'בלי יום'} · ${shown.filter(x => clean(x.cells[dc.id]) === dv).length} מוסדות`))) : null;
          return [sep, h('tr', { class: 'st-' + st.k, 'data-r': r.id },
            h('td', { class: 'wl-act' },
              (l.route || []).includes(r.id) ? rnumInput(l, r.id, () => { save(l); draw(); }, inSeq) : null,
              h('button', { class: 'btn ' + (st.k === 'todo' ? 'primary' : ''), title: !r.sid && r.prev && !r.prev.none ? 'סקר חדש מהיום עם העצים וההערות מהסקר הקודם, והפרטים מהרשימה' : null, onclick: () => openRow(l, r) },
                st.k !== 'todo' ? 'פתח' : r.prev && !r.prev.none ? `פתח (מ-${r.prev.year || 'קודם'})` : 'פתח סקר'),
              // שורה משויכת (1.136): רק "משויך" ו"בטל שיוך" בשורה אחת. שם הקובץ והתיקייה ברמז (ריחוף / לחיצה ארוכה), השאר בחלון "סקרים קודמים"
              r.sid ? null : r.prev && !r.prev.none ? h('div', { class: 'wl-prev small', title: (r.prev.kind === 'file' ? r.prev.f.name : r.prev.name) + '\n' + prevPath(r.prev) },
                '↩ משויך' + (prevHere(r.prev) ? ' ✓' : r.prev.pre && (preFail(r.prev) || pre.why) ? ' ⚠ לא ירד' : '') + ' · ',
                h('button', { class: 'link-btn small', onclick: () => { delete r.prev; r.u = Date.now(); save(l); draw(); } }, 'בטל שיוך'))
                : h('button', { class: 'link-btn small wl-find', onclick: () => openRow(l, r, true, draw) }, '🔎 חפש סקר קודם'),
              h('div', { class: 'wl-badge ' + st.k }, st.t), st.d ? h('div', { class: 'wl-st small' }, st.d) : null,
              h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
                h('button', { class: 'link-btn small', title: 'לא קיים / לבדיקה', onclick: () => flagDialog(l, r, () => draw()) }, flagOf(r) ? 'סטטוס ▾' : '⚑ סמן'),
                r.sid ? h('button', { class: 'link-btn small', title: 'לאיזו רשימה הסקר שייך, שכונה ותיקייה בדרייב', onclick: () => assignBySid(r.sid, () => renderList(l, sub)) }, '📁 שיוך') : null,
                r.sid ? h('button', { class: 'link-btn small', onclick: () => { if (!confirm('לנתק את השורה מהסקר? הסקר עצמו לא נמחק.')) return; delete r.sid; r.u = r.unlinkAt = Date.now(); save(l); draw(); } }, 'נתק') : null)),
            ...cols.map(c => h('td', { 'data-c': c.id }, h('input', { class: 'wl-cell' + (hit(r.cells[c.id] || '') ? ' wl-hit' : ''), value: r.cells[c.id] || '', 'aria-label': c.name, style: `width:var(--w-${c.id}, ${width.get(c.id)}ch)`, title: (r.cells[c.id] || '').length > 20 ? r.cells[c.id] : null,
              oninput: e => { r.cells[c.id] = e.target.value; r.u = Date.now(); saveSoon(); },
              // (1.170) בסיום העריכה: אותו שדה גם בשורות של אותו מוסד ברשימות האחרות
              onchange: async () => { const n = await mirrorCell(l, r, c.id).catch(() => 0); if (n) ui.toast(`עודכן גם ב-${n} ${n > 1 ? 'שורות' : 'שורה'} של אותו מוסד ברשימות האחרות`, 2500); } }))),
            h('td', {}, h('button', { class: 'icon-btn', title: 'מחק שורה', 'aria-label': 'מחק שורה', onclick: () => {
              if (!confirm('למחוק את השורה מהרשימה?')) return;
              r.deleted = Date.now(); r.u = Date.now(); r.cells = {}; save(l); draw();
            } }, '✕')))].filter(Boolean);
        }))));
    };
    q.addEventListener('input', draw);
    // "אורנים ומפות" רק ברשימת אורנים: שורה שכתוב בה אורנים, או סקר של הרשימה ש"ריכוז אורנים" דולק בו
    const pinesBtn = skillRule(l, 'pinesBtn');
    const pinesList = l.type !== 'construction' && pinesBtn !== 'off' && (pinesBtn === 'on' || pinesAllOn(l) || l.rows.some(r => !r.deleted && Object.values(r.cells || {}).some(v => /(^|[\s,;(])[הו]?או?רני?ם/.test(String(v || '')))) || [...local.values()].some(s => Core.pinesOn(s) && ((s.listRef && s.listRef.list === l.id) || l.rows.some(r => r.sid === s.id))));
    await prevIndex(); // טוען את מה שהורד מראש, בשביל הסימון ✓ (prevHere)
    const exportXlsx = async () => {
      const rs = liveRows();
      // הרשימה כמו שהועלתה + בסוף (הצד השמאלי) סטטוס: בוצע / בתהליך / לא בוצע, ותאריך
      const st = r => { const x = stateOf(r); if (x.k === 'gone' || x.k === 'check') return [FLAGS[r.flag], r.flagNote || '']; return x.k === 'done' ? ['בוצע', x.d || ''] : x.k === 'open' ? ['בתהליך', x.d ? 'נפתח ' + x.d : ''] : ['לא בוצע', x.t === 'הסקר נמחק' ? 'הסקר נמחק' : '']; };
      const rows = [[...l.cols.map(c => c.name), 'סטטוס סקר', 'תאריך / הערה'], ...rs.map(r => [...l.cols.map(c => { const v = r.cells[c.id] || ''; return /^\d{1,9}$/.test(v) ? +v : v; }), ...st(r)])];
      const blob = await Reports.xlsx(rows, { sheet: 'רשימה', widths: [...l.cols.map(() => 20), 20, 18] });
      ui.downloadFile(blob, ui.safeName((l.name || 'רשימה') + (sub != null ? ' - ' + subName(sub, kix) : '')) + '.xlsx');
    };
    // מסמכים של הרשימה (אישורי כניסה וכו'): נפתחים בתוך האפליקציה
    const docs = ListDocs.section(l, save, async () => (await live()).filter(x => x.id !== l.id && !x.finished));
    dropDocs = { id: l.id, add: docs.add };
    const missing = fieldsOf(l).filter(f => ['street', 'city'].includes(f.key) && !(l.map[f.key] || {}).col && !clean((l.map[f.key] || {}).pre)).map(f => f.label);
    ui.app().replaceChildren(ui.bar(sub != null ? { title: 'קב"ט ' + subName(sub, kix), sub: `רשימת משנה של "${l.name || 'רשימה'}"` }
      : { title: l.name || 'רשימה', sub: [l.project ? 'פרויקט ' + l.project : null, Construction.TYPES[l.type || 'safety']].filter(Boolean).join(' · ') }, sub != null ? subUrl(l) : '#/lists'),
      h('main', { class: 'stack' },
        subBox,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', onclick: () => ui.go('#/lists/' + encodeURIComponent(l.id) + '/setup') }, ui.icon('gear'), 'שיוך עמודות (כתובת, עיר, סמל…) והגדרות'),
          // (1.192, ori) הוספת מוסד ביד: טופס עם עמודות הרשימה. אחרי ההוספה מנקים חיפוש/סינון כדי שהשורה תיראה, ומדגישים אותה
          h('button', { class: 'btn', title: 'מוסד שלא היה בקובץ: טופס עם כל העמודות של הרשימה', onclick: () => addRowDialog(l, (nr, more) => {
            filter = 'all'; q.value = ''; view.filt = {}; saveView(); draw();
            if (more) return;
            const tr = table.querySelector(`tr[data-r="${nr.id}"]`);
            if (tr) { tr.classList.add('wl-new'); tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => tr.classList.remove('wl-new'), 4000); }
          }, subPre()) }, '➕ הוספת מוסד'),
          h('button', { class: 'btn route', onclick: () => ui.go(subUrl(l, sub, '/route')) }, '🗺 מסלול ומפה'),
          h('button', { class: 'btn', title: 'הרשימה שהעלית, עם עמודת סטטוס בסוף: בוצע / בתהליך / לא בוצע', onclick: exportXlsx }, '⬇ הורד לאקסל עם סטטוס'),
          h('button', { class: 'btn', title: 'שיוך סקרים משנים קודמות לשורות, הצגת הקבצים והורדה מראש', onclick: () => prevManager(l, draw) }, '📎 שיוך והורדת סקרים קודמים'),
          h('button', { class: 'btn', onclick: ev => managersReport(l, ev.currentTarget, sub != null ? new Set(liveRows().map(r => r.id)) : null) }, '📊 דוח מנהלים'),
          h('button', { class: 'btn', title: 'בוחרים שורות (או את כולן) ומורידים: ריכוז דוחות (PDF אחד), PDF לכל סקר (נפרד או ZIP), דוח מנהלים', onclick: () => combinedPdfDialog(l, lastShown, stateOf) }, '⬇ הורדת קבצים של כמה סקרים'),
          h('button', { class: 'btn', title: 'בוחרים סקרים מהרשימה ושולחים אותם במייל אחד: PDF אחד "ריכוז דוחות" או קובץ לכל סקר, ואפשר לצרף את דוח המנהלים', onclick: () => combinedPdfDialog(l, lastShown, stateOf, 'mail') }, '✉ שליחת כמה סקרים במייל'),
          pinesList ? h('button', { class: 'btn', title: 'סיכום אורנים ומפת עצים לשיתוף מהסקרים של הרשימה (ירושלים)', onclick: () => ui.go('#/summary/' + encodeURIComponent(l.id)) }, '🌲 אורנים ומפות') : null,
          l.finished || sub != null ? null : h('button', { class: 'btn', onclick: async () => { l.finished = Date.now(); await save(l); ui.toast('הרשימה הסתיימה ועברה ל"רשימות שהסתיימו"', 3500); ui.go('#/lists'); } }, '✓ סיום רשימה'), clearBox, hideBox),
        l.finished ? h('div', { class: 'card row', style: 'gap:10px;align-items:center;background:var(--accent-soft)' }, h('b', { style: 'flex:1' }, '✓ הרשימה הסתיימה ' + new Date(l.finished).toLocaleDateString('he-IL')),
          h('button', { class: 'btn', onclick: async () => { delete l.finished; delete l.offHome; await save(l); renderList(l, sub); } }, '↩ החזר לפעילות')) : null,
        docs.el,
        root.Skills ? Skills.listRow(l, async v => {
          l = await setSkill(l.id, v) || l;
          const sk = Skills.forList(l);
          ui.toast(sk ? `כישור "${sk.name}": ${Skills.LEVEL[Skills.check(sk, l, api._t).level]}` : 'הרשימה עובדת בלי כישור', 3500);
          renderList(l, sub);
        }) : null,
        h('div', { class: 'row small', style: 'gap:8px;align-items:center;flex-wrap:wrap' },
          h('span', {}, '📁 תיקייה בדרייב לחיפוש סקרים קודמים: ', h('b', {}, l.folder ? l.folder.name : 'הארכיון הרגיל')),
          h('button', { class: 'btn', onclick: () => pickListFolder(l, () => renderList(l, sub)) }, l.folder ? 'החלף' : 'בחר תיקייה'),
          l.folder ? h('button', { class: 'btn', onclick: async () => { delete l.folder; await save(l); renderList(l, sub); } }, 'הארכיון הרגיל') : null),
        // (1.155.1) תיקייה לפי שכונה: דולק/כבוי לרשימה הזו
        l.type === 'construction' ? null : h('label', { class: 'row small', style: 'gap:8px;align-items:center' },
          h('input', { type: 'checkbox', checked: hoodOn(l), onchange: async e => {
            l.hoodOn = e.target.checked; await save(l);
            U().toast(l.hoodOn ? 'מעכשיו כל סקר מהרשימה נשמר בתיקייה של השכונה שלו (גם סקרים שכבר נעשו)' : 'סקרים חדשים מהרשימה יישמרו ישר בתיקיית הפרויקט (סקרים קיימים נשארים במקומם)', 4000);
            renderList(l, sub);
          } }),
          '📁 תיקייה לפי שכונה בתוך תיקיית הפרויקט' + (hoodOn(l) && colsOf((l.map || {}).hood).length ? ` (עמודה: ${(l.cols.find(c => c.id === l.map.hood.col) || {}).name || 'שכונה'})` : hoodOn(l) ? ' (לא נמצאה עמודת שכונה, ולא נמצאו שכונות לפי סמל ברשימות האחרות)' : '')),
        // (1.270) ריכוז אורנים בכל הסקרים של הרשימה (גם ב"אורנים ומפות")
        pinesAllBox(l, () => renderList(l)),
        // (1.163) תיקייה לפי קב"ט (מעל השכונה), ועמודה מקובץ אחר (למשל הקב"טים מהאקסל המקורי)
        l.type === 'construction' ? null : h('div', { class: 'row small', style: 'gap:8px;align-items:center;flex-wrap:wrap' },
          colsOf((l.map || {}).kabat).length ? h('label', { class: 'row', style: 'gap:8px;align-items:center' },
            h('input', { type: 'checkbox', checked: kabatOn(l), onchange: async e => {
              l.kabatOn = e.target.checked; await save(l);
              U().toast(l.kabatOn ? `מעכשיו: ${clean(l.project) || 'הפרויקט'} / קב"ט / שכונה. סקרים בלי קב"ט ב"${NO_KABAT}". הסקרים הקיימים עוברים` : 'הסקרים חוזרים לתיקיית הפרויקט / שכונה', 4500);
              kabatToSurveys(new Map((await DB.allSurveys()).map(s => [s.id, s]))).catch(() => {});
              renderList(l, sub);
            } }), `📁 תיקייה לפי קב"ט (הראשון) ובתוכה לפי שכונה (עמודה: ${(l.cols.find(c => c.id === l.map.kabat.col) || {}).name || 'קב"ט'})`) : null,
          h('label', { class: 'btn', title: 'עמודה מאקסל אחר לפי סמל המוסד (למשל עמודת הקב"טים)' }, '➕ עמודה מקובץ',
            h('input', { type: 'file', accept: '.xlsx,.xlsm,.csv', style: 'display:none', onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) addColumnFromFile(l, f, () => renderList(l, sub)).catch(err => U().toast('קריאת הקובץ נכשלה: ' + err.message, 5000)); } }))),
        missing.length ? h('div', { class: 'card small', style: 'background:#fff2cc;color:#5a4300' }, `⚠ עוד לא נבחרה עמודה ל: ${missing.join(', ')}. לחץ על החץ ▾ בכותרת של העמודה ובחר "העמודה הזו היא", או ב"שיוך עמודות".`) : null,
        dayBox, chipsBox,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, q, qInfo, widthBox),
        l.rows.some(r => !r.deleted && r.split) ? h('button', { class: 'link-btn small', style: 'align-self:flex-start', onclick: () => splitReport(l) }, `✂ ${splitGroups([l]).length} שורות עם כמה סמלי מוסד פוצלו לשורה לכל סמל (פירוט וסטטוס)`) : null,
        counts, table));
    draw();
    prevAuto(l, draw);

    // סקרים שנפתחו במכשיר אחר: הסטטוס מהאינדקס בענן
    if (navigator.onLine !== false && await OD.connected()) Sync.cloudIndex().then(list => { idx = new Map(list.map(e => [e.id, e])); if (!table.contains(document.activeElement)) draw(); }).catch(() => {});
    syncThen(async () => { const n = await byId(l.id); if (n) { Object.assign(l, n); draw(); docs.redraw(); ListDocs.syncDocs(l, save, docs.redraw); ListDocs.backfillSource(l, save).then(ok => ok && docs.redraw()).catch(() => {}); prevAuto(l, draw); } else ui.go('#/lists'); });
  }
