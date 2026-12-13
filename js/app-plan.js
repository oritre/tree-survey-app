// מדידה (DWG) בסקר לבנייה: טעינה והחלפה של קובצי מדידה (המסך עצמו ב-planview.js)
'use strict';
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
    try { r = await Plan.parseFileBg(f); }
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
    for (const k of [planKey(p), 'plandwg:' + p.id, 'planimg:' + p.id, 'planprep:' + p.id]) DB.deletePhoto(k).catch(() => {});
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
  const GEOM_V = 6; // 2: צבעים, סוגי קו, טקסטים ומילויים מהקובץ. 3: עצי המודד לפי שכבה (2TREE_PT). 4: בלי בלוקי כיתוב (ANOT0) בשכבת העצים. 5: בלוק שמצויר רחוק (TREE בקפלן 6) נחשב עץ רק ליד סמל עץ. 6: בלי קווים זעירים וכפולים (Revit בתוך המדידה הפיל את הטאבלט)
  async function planGeom(p) {
    let d = await DB.getPhoto(planKey(p)), g = d && d.geom;
    // מדידה שנקראה בגרסה קודמת: קוראים שוב מהקובץ המקורי ששמור במכשיר, כדי שתיראה כמו ב-BricsCAD
    // גם מדידת DWG/DXF שנקראה לפני שנשמרו בה קווי הגבול (גבול חלקה) והשכבות
    const old = g && ((g.v || 1) < GEOM_V || ((!g.bounds || !g.layers) && /\.(dwg|dxf)$/i.test(p.file || '')));
    if (old && !Plan.isPaper(p)) {
      const o = await DB.getPhoto('plandwg:' + p.id);
      if (o && o.blob) {
        try {
          const r = await Plan.parseFileBg(new File([o.blob], p.file || o.name || 'plan.dwg'));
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
  // planId: לפתוח קובץ מדידה מסוים בלי להחליף את הראשי (ori 1.246.3). המסך מקבל את הסקר עם plan = הקובץ הזה,
  // וכל השאר (עצים, תחומים, שמירה) הולך לסקר עצמו
  async function openPlan(focusId, planId) {
    if (!cur.plan && !(await loadPlanFile())) return;
    const plan = (planId && planList(cur).find(p => p.id === planId)) || cur.plan;
    const sv = plan === cur.plan ? cur : new Proxy(cur, { get: (t, k) => k === 'plan' ? plan : Reflect.get(t, k) });
    let pg;
    try { pg = await planGeom(plan); } catch (e) { console.error(e); }
    const g = pg && pg.g;
    if (!g) { toast(plan.odGeoId ? 'לא הצלחתי להוריד את המדידה מגוגל דרייב. צריך קליטה' : 'המדידה עוד לא עלתה מהמכשיר שבו נטענה', 4000); return; }
    try { await loadLeaflet(); } catch (e) { toast(e.message, 3000); return; }
    const before = cur.trees.length;
    const imageUrl = pg.img ? URL.createObjectURL(pg.img) : null;
    const openId = await PlanView.open({
      survey: sv, geom: g, imageUrl, h, toast, uid, makeTree, focusId,
      plans: planList(cur).map(p => ({ id: p.id, label: planLabel(p), main: p === cur.plan })),
      askNumber, askChoice, save: saveSoon, fileBase: () => fileBase(cur),
      tileLayer: name => tileLayer(...(LAYERS[name] || LAYERS['גוגל – לוויין'])),
    });
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    await saveNow();
    // קובץ אחר מתוך מסך המדידה: נפתח מיד עליו (הראשי לא משתנה)
    if (openId && openId.viewPlan) return openPlan(focusId, openId.viewPlan);
    if (openId && openId.switchTo) { await setMainPlan(openId.switchTo); return openPlan(focusId); }
    if (openId && treeById(openId)) { curTreeId = openId; go(`#/s/${cur.id}/trees/t/${encodeURIComponent(openId)}`); return; }
    if (!treeById(curTreeId)) autoPickTree();
    if (before !== cur.trees.length || tab !== 'trees') { renderSurvey(); return; }
    renderTreeList(); renderEditor();
  }
