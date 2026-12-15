// לשונית העצים: רשימת העצים, חיפוש, מינים, הוספה/מחיקה/שכפול (כרטיס העץ ב-app-editor.js)
'use strict';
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
  // כפתור "מדידה" ליד הייעוד (1.235.0, במקום "הצג ב-BricsCAD"): פותח את המדידה על העץ הזה
  // (עץ שלא סומן = נפתח לסימון), וממשיכים לעבוד מהמדידה. BricsCAD נשאר בלחיצה כפולה על העץ ברשימה במחשב
  function planBtn(t) {
    return h('button', { type: 'button', class: 'btn small cad-go', title: 'פתח את המדידה על העץ הזה', onclick: () => openPlan(t.id) }, icon('pin'), 'מדידה');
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
        t.joinFrom ? h('span', { class: 'badge soft', title: 'נאסף מהסקר של מוסד אחר (פרטי הסקר > מוסדות נוספים)' }, `🏫 ${t.joinFrom.name}${t.joinFrom.num ? ' · עץ ' + t.joinFrom.num : ''}`) : null,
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
        // (1.251, ori) כל התמונות של העצים שנבחרו בקובץ ZIP (downloadPhotos ב-app-photos.js)
        h('button', { class: 'btn small', disabled: !selIds.size, title: 'הורדת כל התמונות של העצים שנבחרו בקובץ ZIP', onclick: async e => {
          const b = e.currentTarget; b.disabled = true;
          try { await downloadPhotos(Core.sortTrees(cur.trees).filter(t => selIds.has(t.id)).flatMap(t => (t.photos || []).map(p => ({ t, p })))); } finally { b.disabled = false; }
        } }, '⬇ תמונות'),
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
  // (1.254.1, ori) רק כשיש בסקר עצים מהסקר הקודם (מספרים על הגזעים). סקר שנפתח מסקר קודם בלי העצים שלו
  // (יסודי אריאל גילה: כל העצים נוספו היום) ממוספר כמו סקר חדש
  function keepNums(s = cur) {
    return !!(s && !Construction.isConstruction(s) && (s.prev || s.source || s.imported) && markPainted(s));
  }
  // מסמן fromPrev על העצים שהגיעו מהסקר הקודם (copySurvey מסמן מ-1.254.1). סקר ישן בלי הסימון (paintV):
  // סקר מקובץ (source/imported) = כל העצים. סקר מסקר קודם = העצים שנוצרו ברצף יחד עם הסקר (ההעתקה יוצרת אותם
  // באותו רגע), עד הפער הראשון של יותר מ-2 שניות. עץ שנוסף ביד נוצר לפחות כמה שניות אחרי
  function markPainted(s) {
    if (!s.paintV) {
      if (s.prev && !s.source && !s.imported) {
        let last = s.created || 0;
        for (const t of s.trees.slice().sort((a, b) => (a.created || 0) - (b.created || 0))) {
          if (!t.created || t.created - last > 2000) break;
          t.fromPrev = true; last = t.created;
        }
      } else for (const t of s.trees) t.fromPrev = true;
      s.paintV = 1;
    }
    return s.trees.some(t => t.fromPrev);
  }
  // המספר לעץ חדש: בסקר חוזר לפי מה שאורי בחר (אחרי המספר האחרון, או המספר הפנוי הראשון מ-1)
  function newNum() {
    if (!keepNums()) return Core.nextNum(cur.trees);
    return cur.numMode === 'fill' ? Core.freeNum(cur.trees) : Core.nextNum(cur.trees, true);
  }
  // שואלים פעם אחת בסקר חוזר, כשיש מספרים פנויים לפני המספר האחרון
  // מחזיר false אם החלון בוטל (✕ / אחורה): אז לא מוסיפים עץ ולא שומרים כלום
  async function pickNumMode() {
    if (!keepNums() || cur.numMode) return true;
    const last = +Core.nextNum(cur.trees, true) - 1, free = +Core.freeNum(cur.trees);
    if (!last || free > last) return true;
    const s = cur;
    const v = await askChoice('מאיזה מספר להמשיך?', `בסקר הזה העצים נשארים עם המספרים שעל הגזעים. המספר האחרון הוא ${last}, ויש מספרים פנויים לפניו.`, [
      { value: 'after', primary: true, label: `להמשיך מ-${last + 1}`, hint: `העצים החדשים יקבלו ${last + 1}, ${last + 2}…` },
      { value: 'fill', label: `להתחיל מ-${free}`, hint: 'העצים החדשים יקבלו את המספרים הפנויים לפי הסדר, ואחרי שייגמרו ממשיכים אחרי האחרון' },
    ]);
    if (v == null) return false;
    s.numMode = v; saveSoon();
    return true;
  }

  function makeTree(after) {
    const t = { id: uid(), num: newNum(), species: '', notes: '', urgency: '', pines: null, split: false, photos: [], created: Date.now() };
    defaultUrgency(t);
    // סקר לבנייה: מין העץ של העץ הקודם עובר לעץ החדש (מוצג באפור). בלי לגעת הוא נשאר; בלחיצה בוחרים מין אחר בלי למחוק
    const prev = after || cur.trees[cur.trees.length - 1];
    if (Construction.isConstruction(cur) && prev && (prev.species || '').trim()) { t.species = prev.species; t.speciesAuto = true; }
    return t;
  }
  // (1.212.2, ori) העץ שאחריו נכנס עץ חדש/שכפול: העץ הפתוח עכשיו. בלי עץ פתוח: העץ שנסגר אחרון (השורה הירוקה).
  // העץ שנבחר לבד בפתיחת הסקר לא נחשב. סקר לבנייה: אין (המספרים מהמדידה)
  function anchorTree() {
    if (Construction.isConstruction(cur)) return null;
    if (curTreeId) return curTreeId !== autoTreeId ? treeById(curTreeId) : null;
    return lastFor === cur.id ? treeById(lastTreeId) : null;
  }
  async function addTree() {
    refreshSuggestions();
    if (!(await pickNumMode())) return;
    // (1.200, ori) בסקר בטיחות העץ החדש נכנס מיד אחרי העץ שאורי נמצא בו, והעצים שאחריו עולים במספר אחד.
    // (1.212.2) גם בסקר חוזר (1.204): נכנס מיד אחריו בסדר, אבל עם המספר הבא ובלי לשנות מספרים של עצים אחרים
    // בלי עץ (או בסקר לבנייה): בסוף הרשימה כמו קודם
    const open = anchorTree();
    const t = makeTree(open);
    const shifted = open ? placeAfter(open, t) : (cur.trees.push(t), []);
    for (const u of shifted) refreshRow(u);
    selectTree(t.id);
    await saveNow();
    if (open) toast(`עץ ${t.num} נוסף אחרי ${open.num ? 'עץ ' + open.num : 'העץ הפתוח'}` + (shifted.length ? `. מספרי ${shifted.length} העצים שאחריו עלו באחד` : ''), shifted.length ? 3000 : 2000);
  }
  // מכניס את t מיד אחרי open. בסקר רגיל במספר שאחרי open (העצים שאחריו עולים באחד), בסקר חוזר במספר שכבר נקבע ל-t
  function placeAfter(open, t) {
    if (keepNums() || Core.isOk(t)) { spliceAfter(open, t); return []; }
    return insertAfter(open, t);
  }
  // מכניס את t מיד אחרי open בלי לשנות מספרים. אם המספר של t לא שם אותו שם לבד (סקר חוזר), הסדר נשמר ב-pos
  function spliceAfter(open, t) {
    const sorted = Core.sortTrees(cur.trees), at = sorted.indexOf(open);
    cur.trees.splice(cur.trees.indexOf(open) + 1, 0, t); // עץ תקין שאחרי open נשאר אחרי העץ החדש
    if (Core.manualOrder(cur.trees) || Core.sortTrees(cur.trees)[at + 1] !== t) { sorted.splice(at + 1, 0, t); sorted.forEach((u, i) => { u.pos = i; }); }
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
    spliceAfter(open, t);
    return shifted;
  }

  // סקר בטיחות: "שכפל עץ" = עץ חדש במספר הבא עם אותו מין, הערות/טיפול מומלץ ודחיפות. בלי תמונות, נ"צ או שדות אחרים
  async function duplicateTree(src) {
    refreshSuggestions();
    if (!(await pickNumMode())) return;
    const t = makeTree();
    t.species = src.species || '';
    t.notes = src.notes || '';
    t.urgency = src.urgency || '';
    if (src.urgencyAuto) t.urgencyAuto = true; else delete t.urgencyAuto;
    // (1.209, ori) כמו "עץ חדש" (1.200): השכפול נכנס מיד אחרי העץ שאורי נמצא בו (המקור), והעצים שאחריו עולים באחד.
    // (1.212.2) גם בסקר חוזר (1.204): מיד אחריו בסדר, עם המספר הבא ובלי לשנות מספרים. עץ תקין: בלי מספר, כמו המקור
    if (Core.isOk(t)) t.num = '';
    const shifted = cur.trees.includes(src) ? placeAfter(src, t) : (cur.trees.push(t), []);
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
