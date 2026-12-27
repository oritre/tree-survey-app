// ציור על תמונה: קווים חופשיים, קו ישר וחץ, בכמה צבעים. הקווים נשמרים כווקטורים
// (בקואורדינטות יחסיות 0..1) כדי שאפשר יהיה לפתוח שוב, לבטל או למחוק בלי לאבד את המקור
(function (root) {
  'use strict';
  const COLORS = ['#ff1f1f', '#ffd400', '#ffffff', '#1e90ff', '#000000'];
  const WIDTHS = [0.004, 0.008, 0.014]; // יחסית לצלע הארוכה של התמונה

  // בהירות נשמרת ברשימת הסימונים כפריט מיוחד {t:'bri', v} (1 = בלי שינוי), כך שהמקור נשמר וגם הבהירות נשמרת בגיבוי ובסנכרון
  const BRI_MIN = 0.5, BRI_MAX = 2;
  const isBri = s => s && s.t === 'bri';
  const briOf = strokes => { const b = (strokes || []).find(isBri); return b ? +b.v || 1 : 1; };

  // מצייר את התמונה בבהירות v (כפל ליניארי כמו CSS brightness), בלי ctx.filter כדי שיעבוד בכל דפדפן
  function drawImageBri(ctx, img, W, H, v) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(img, 0, 0, W, H);
    if (v > 1.001) { // הבהרה: מוסיפים את התמונה לעצמה בשקיפות v-1
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, v - 1);
      ctx.drawImage(img, 0, 0, W, H);
    } else if (v < 0.999) { // הכהיה: שכבה שחורה בשקיפות 1-v
      ctx.globalAlpha = 1 - v;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function drawStroke(ctx, s, W, H) {
    if (isBri(s)) return;
    const lw = s.w * Math.max(W, H);
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = lw;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const P = s.p.map(([x, y]) => [x * W, y * H]);
    if (!P.length) return;
    ctx.beginPath();
    if (s.t === 'free') {
      ctx.moveTo(P[0][0], P[0][1]);
      if (P.length === 1) ctx.lineTo(P[0][0] + 0.01, P[0][1]);
      for (let i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]);
      ctx.stroke();
      return;
    }
    const [a, b] = [P[0], P[P.length - 1]];
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    if (s.t === 'arrow') {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = lw * 4.5;
      ctx.beginPath();
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] - len * Math.cos(ang - 0.45), b[1] - len * Math.sin(ang - 0.45));
      ctx.lineTo(b[0] - len * Math.cos(ang + 0.45), b[1] - len * Math.sin(ang + 0.45));
      ctx.closePath(); ctx.fill();
    }
  }

  // (ori) במסכים במסך מלא (מצלמה, סימון) צביטה לא מגדילה את כל הדף: אחרת כפתור הצילום / "שמור" יוצאים מהמסך.
  // נועלים את ההגדלה של הדפדפן כל זמן שמסך כזה פתוח (וזה גם מחזיר דף שכבר הוגדל לגודל רגיל), והצביטה מגדילה את המצלמה / התמונה עצמן
  const PageZoom = (() => {
    let n = 0, orig = null;
    const meta = () => document.querySelector('meta[name=viewport]');
    return {
      lock() {
        const m = meta();
        if (m && n++ === 0) { orig = m.getAttribute('content'); m.setAttribute('content', orig + ', maximum-scale=1, user-scalable=no'); }
        let done = false;
        return () => {
          if (done || !m) return;
          done = true;
          if (--n === 0 && orig != null) m.setAttribute('content', orig);
        };
      },
    };
  })();

  // כפתור החזרה של הטאבלט סוגר את המסך העליון (מצלמה / סימון / חלון) במקום לצאת למסך הקודם.
  // push(fn) מוסיף רשומה בהיסטוריה (אותה כתובת); fn נקרא כשלוחצים חזרה. מחזיר release() לסגירה רגילה מהכפתורים.
  // (1.214, ori) מחסנית אחת לכל החלונות. סגירה בכפתור מוציאה את הרשומה מההיסטוריה רק אם לא עברו בינתיים מסך
  // (אחרת "אחורה" היה מבטל את המעבר); רשומה כזו שנשארה מתחת למסך אחר מדלגים עליה כשחוזרים אליה.
  const BackGuard = (() => {
    const stack = []; // {key, fn}
    const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    let seq = 0, skip = 0, waiters = [], skipT = 0;
    const settle = () => { if (skip) return; const w = waiters; waiters = []; w.forEach(f => f()); };
    // שעון ביטחון אחד: שעון של חלון קודם לא מאפס "אחורה" חדש שעוד בדרך (1.288.2)
    const skipBack = () => { skip++; history.back(); clearTimeout(skipT); skipT = setTimeout(() => { if (skip) { skip = 0; settle(); } }, 1500); };
    window.addEventListener('popstate', e => {
      if (skip) { skip--; settle(); return; }
      const key = e.state && e.state.backGuard;
      const i = key ? stack.findIndex(x => x.key === key) : -1;
      // כל החלונות שהרשומה שלהם מעל המקום שחזרנו אליו נסגרים, מהעליון
      for (const x of stack.splice(i + 1).reverse()) { try { x.fn(); } catch (err) { console.error(err); } }
      if (key && i < 0) skipBack(); // רשומה של חלון שכבר נסגר
    });
    return {
      push(fn) {
        const key = tag + ':' + (++seq);
        try { history.pushState({ backGuard: key }, '', location.href); } catch (e) { return () => {}; }
        stack.push({ key, fn });
        return () => {
          const i = stack.findIndex(x => x.key === key);
          if (i < 0) return; // כבר נסגר בכפתור החזרה
          stack.splice(i, 1);
          // אחרי שהקוד שסגר את החלון סיים (אולי עבר מסך): אם עדיין עומדים על הרשומה של החלון, מוציאים אותה
          setTimeout(() => { if (!skip && history.state && history.state.backGuard === key) skipBack(); }, 0);
        };
      },
      // מבטיח שאין "אחורה" פנימי באמצע (לפני history.back() של הקוד עצמו)
      settled() { return new Promise(r => setTimeout(() => { if (skip) waiters.push(r); else r(); }, 10)); },
      // "אחורה" פנימי נשלח ועוד לא הושלם: מעבר מסך עכשיו היה מתבטל (ראו go ב-app-base.js)
      get busy() { return skip > 0; },
      get open() { return stack.length; },
    };
  })();

  // (1.214, ori) כל חלון (.modal) וכל מסך מלא שנפתח מעל (צפייה ב-PDF, מסמך, מפה, מדידה): "אחורה" של אנדרואיד
  // סוגר אותו, ולחלון יש ✕ בפינה. הסגירה = ביטול: ov.__back אם הוגדר, אחרת לחיצה על הרקע (כמו לחיצה מחוץ לחלון),
  // אחרת כפתור "סגור"/"ביטול" שבחלון. חלון עם data-noback לא נסגר (למשל כיבוי). חלונות הרשימות (wl-modal-x) מטפלים בעצמם
  const CLOSE_WORDS = ['סגור', 'סגירה', 'ביטול'];
  const isGuarded = el => el.nodeType === 1 && el.parentNode === document.body && !el.hasAttribute('data-noback')
    && (el.classList.contains('modal') || el.classList.contains('pdfv') || el.classList.contains('map-ov'));
  function cancelOverlay(ov) {
    if (!ov.isConnected) return;
    if (typeof ov.__back === 'function') return ov.__back();
    if (ov.classList.contains('modal')) {
      ov.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (!ov.isConnected) return;
    }
    const scope = ov.querySelector(':scope > .annot-bar') || ov;
    const btn = [...scope.querySelectorAll('button')].reverse().find(b => !b.classList.contains('mb-x') && CLOSE_WORDS.includes(b.textContent.trim()));
    if (btn) { btn.click(); if (!ov.isConnected) return; }
    if (ov.classList.contains('modal') && !btn) ov.remove();
  }
  function guardOverlay(ov) {
    if (ov.__mbRelease || ov.querySelector('.wl-modal-x')) return;
    const card = ov.classList.contains('modal') && ov.querySelector(':scope > .card');
    if (card && !card.querySelector(':scope > .mb-x')) {
      card.prepend(Object.assign(document.createElement('button'), {
        className: 'icon-btn wl-modal-x mb-x', type: 'button', title: 'סגור וחזור', textContent: '✕',
        onclick: e => { e.stopPropagation(); cancelOverlay(ov); },
      }));
      card.firstChild.setAttribute('aria-label', 'סגור');
    }
    ov.__mbRelease = BackGuard.push(() => { ov.__mbRelease = null; cancelOverlay(ov); });
  }
  function watchOverlays() {
    new MutationObserver(recs => {
      for (const r of recs) {
        for (const n of r.removedNodes) if (n.__mbRelease) { const f = n.__mbRelease; n.__mbRelease = null; f(); }
        for (const n of r.addedNodes) if (isGuarded(n)) guardOverlay(n);
      }
    }).observe(document.body, { childList: true });
  }
  if (document.body) watchOverlays(); else document.addEventListener('DOMContentLoaded', watchOverlays);

  function render(ctx, img, strokes, W, H, bri) {
    drawImageBri(ctx, img, W, H, bri == null ? briOf(strokes) : bri);
    for (const s of strokes) drawStroke(ctx, s, W, H);
  }

  // מצייר את הקווים על התמונה המקורית בגודל מלא ומחזיר JPEG
  async function flatten(blob, strokes) {
    const img = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    render(c.getContext('2d'), img, strokes, c.width, c.height);
    if (img.close) img.close();
    return new Promise(r => c.toBlob(b => { c.width = c.height = 0; r(b); }, 'image/jpeg', 0.88));
  }

  // הקווים עוברים מתמונה ביחס w/h אחד לתמונה ביחס אחר, כשהראשונה היא חיתוך מהמרכז של השנייה
  // (הווידאו של המצלמה הוא בדרך כלל חיתוך של התמונה המלאה, למשל 16:9 מתוך 4:3)
  function remap(s, fromAR, toAR) {
    if (isBri(s)) return s;
    const f = toAR < fromAR ? toAR / fromAR : fromAR / toAR;
    const m = toAR < fromAR ? ([x, y]) => [x, 0.5 + (y - 0.5) * f] : ([x, y]) => [0.5 + (x - 0.5) * f, y];
    return Object.assign({}, s, { p: s.p.map(m) });
  }

  // פותח עורך במסך מלא. מחזיר את רשימת הקווים (ריקה אם לא סימנו), null אם בוטל (גם בכפתור החזרה), או 'retake' (עם opts.retakeLabel) לצילום מחדש.
  // עם opts.moreLabel יש כפתור "שמור וצלם עוד": מחזיר את הקווים עם more = true.
  // opts.view: בלי כלי ציור (סקר לבנייה): רק בהירות, הגדלה ושמירה
  // opts.upgrade: Promise של תמונה טובה יותר (הצילום של המצלמה) שמחליפה את התמונה בעורך כשהיא מוכנה; opts.onImage(blob) נקרא כשהוחלפה
  // opts.onDownload(strokes): כפתור "⬇ הורד" שמוריד את התמונה עם הסימונים הנוכחיים בלי לסגור את העורך
  function open(blob, strokes, opts) {
    opts = opts || {};
    return new Promise(async resolve => {
      let img = await createImageBitmap(blob);
      let closed = false;
      let list = (strokes || []).filter(s => !isBri(s)).map(s => JSON.parse(JSON.stringify(s)));
      let bri = briOf(strokes);
      const redo = [];
      let tool = 'free', color = COLORS[0], width = WIDTHS[1], cur = null;

      const ov = document.createElement('div');
      ov.className = 'annot';
      const unlockZoom = PageZoom.lock();
      ov.innerHTML = `
        <div class="annot-bar">
          <div class="grp" data-g="tool"${opts.view ? ' hidden' : ''}>
            <button data-tool="free" title="ציור חופשי">✏️</button>
            <button data-tool="line" title="קו ישר">／</button>
            <button data-tool="arrow" title="חץ">➚</button>
          </div>
          <div class="grp" data-g="color"${opts.view ? ' hidden' : ''}>${COLORS.map(c => `<button data-color="${c}" style="--c:${c}" class="sw" title="צבע"></button>`).join('')}</div>
          <div class="grp" data-g="width"${opts.view ? ' hidden' : ''}>${WIDTHS.map((w, i) => `<button data-width="${w}" title="עובי"><i style="height:${3 + i * 4}px"></i></button>`).join('')}</div>
          <div class="grp">
            <button data-act="undo" title="בטל"${opts.view ? ' hidden' : ''}>↶</button>
            <button data-act="redo" title="חזור"${opts.view ? ' hidden' : ''}>↷</button>
            <button data-act="clear" title="מחק הכל"${opts.view ? ' hidden' : ''}>🧽</button>
            <button data-act="fit" title="חזרה לגודל מלא" hidden>⤢</button>
          </div>
          <div class="grp bri" title="בהירות">
            <span class="bri-ico">☀</span>
            <input type="range" dir="ltr" min="${BRI_MIN}" max="${BRI_MAX}" step="0.05" value="${bri}" aria-label="בהירות">
            <button data-act="bri0" class="bri-val" title="בהירות רגילה"></button>
          </div>
          <span class="sp"></span>
          ${opts.retakeLabel ? `<button data-act="retake" class="txt">${opts.retakeLabel}</button>` : ''}
          ${opts.onDownload ? `<button data-act="dl" class="txt" title="הורדת התמונה כקובץ">⬇ הורד</button>` : ''}
          <span class="annot-wait" hidden title="התמונה המלאה מהמצלמה עוד בדרך">⏳</span>
          <button data-act="cancel" class="txt">${opts.cancelLabel || 'ביטול'}</button>
          ${opts.moreLabel ? `<button data-act="more" class="txt">${opts.moreLabel}</button>` : ''}
          <button data-act="save" class="txt save">${opts.saveLabel || 'שמור'}</button>
        </div>
        <div class="annot-stage"><canvas></canvas></div>`;
      document.body.append(ov);
      const stage = ov.querySelector('.annot-stage');
      const cv = ov.querySelector('canvas');
      const ctx = cv.getContext('2d');
      let W = 0, H = 0;

      // הגדלה בצביטה של שתי אצבעות: zoom והזזה (tx, ty) כ-CSS transform על הקנבס; אחרי הצביטה הקנבס מצויר מחדש ברזולוציה מתאימה
      let zoom = 1, tx = 0, ty = 0;
      function applyZoom() {
        cv.style.transform = zoom > 1 ? `translate(${tx}px, ${ty}px) scale(${zoom})` : '';
        ov.querySelector('[data-act=fit]').hidden = zoom <= 1;
      }
      function resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        // לא יותר מהרזולוציה של התמונה עצמה ולא יותר מ-16 מגה-פיקסל
        const k = Math.min(dpr * zoom, img.width / W, Math.sqrt(16e6 / (W * H)));
        const nw = Math.round(W * Math.max(dpr, k)), nh = Math.round(H * Math.max(dpr, k));
        if (nw !== cv.width || nh !== cv.height) { cv.width = nw; cv.height = nh; }
        draw();
      }
      function layout() {
        const r = stage.getBoundingClientRect();
        const s = Math.min((r.width - 16) / img.width, (r.height - 16) / img.height);
        W = Math.max(1, Math.round(img.width * s)); H = Math.max(1, Math.round(img.height * s));
        cv.style.width = W + 'px'; cv.style.height = H + 'px';
        zoom = 1; tx = ty = 0; applyZoom();
        resize();
      }
      function draw() {
        render(ctx, img, cur ? list.concat([cur]) : list, cv.width, cv.height, bri);
      }
      const briIn = ov.querySelector('.bri input'), briVal = ov.querySelector('.bri-val');
      function syncBri() {
        briIn.value = bri;
        briVal.textContent = (bri >= 1 ? '+' : '') + Math.round((bri - 1) * 100) + '%';
        briVal.classList.toggle('on', Math.abs(bri - 1) > 0.001);
      }
      briIn.addEventListener('input', () => { bri = +briIn.value; syncBri(); draw(); });
      function sync() {
        ov.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
        ov.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === color));
        ov.querySelectorAll('[data-width]').forEach(b => b.classList.toggle('on', +b.dataset.width === width));
        ov.querySelector('[data-act=undo]').disabled = !list.length;
        ov.querySelector('[data-act=redo]').disabled = !redo.length;
      }
      const pt = e => {
        const r = cv.getBoundingClientRect();
        return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
      };
      // אצבע אחת מציירת. אצבע שנייה מבטלת את הקו שהתחיל ועוברת להגדלה/הזזה, ואין ציור עד שכל האצבעות מורמות
      const ptrs = new Map();
      let pinch = null, noDraw = false;
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      function startPinch() {
        const [a, b] = [...ptrs.values()];
        const sr = stage.getBoundingClientRect();
        pinch = { d: dist(a, b), m: mid(a, b), z: zoom, tx, ty, bx: sr.left + cv.offsetLeft, by: sr.top + cv.offsetTop };
      }
      stage.addEventListener('pointerdown', e => {
        e.preventDefault();
        stage.setPointerCapture(e.pointerId);
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.size >= 2) {
          cur = null; noDraw = true; draw();
          if (ptrs.size === 2) startPinch();
          return;
        }
        if (noDraw || opts.view) return;
        cur = { t: tool, c: color, w: width, p: [pt(e)] };
        draw();
      });
      stage.addEventListener('pointermove', e => {
        if (!ptrs.has(e.pointerId)) return;
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && ptrs.size >= 2) {
          const [a, b] = [...ptrs.values()];
          const m = mid(a, b);
          zoom = Math.min(8, Math.max(1, pinch.z * dist(a, b) / pinch.d));
          // הנקודה שהייתה בין האצבעות נשארת בין האצבעות
          const px = (pinch.m.x - pinch.bx - pinch.tx) / pinch.z, py = (pinch.m.y - pinch.by - pinch.ty) / pinch.z;
          tx = m.x - pinch.bx - px * zoom; ty = m.y - pinch.by - py * zoom;
          if (zoom <= 1) tx = ty = 0;
          applyZoom();
          return;
        }
        if (!cur) return;
        const p = pt(e);
        if (cur.t === 'free') cur.p.push(p); else cur.p[1] = p;
        draw();
      });
      const end = e => {
        if (!ptrs.delete(e.pointerId)) return;
        if (pinch) {
          if (ptrs.size === 2) return startPinch();
          if (ptrs.size < 2) { pinch = null; resize(); }
        }
        if (!ptrs.size) noDraw = false;
        if (!cur) return;
        if (cur.t === 'free' || cur.p.length > 1) { list.push(cur); redo.length = 0; }
        cur = null; draw(); sync();
      };
      stage.addEventListener('pointerup', end);
      stage.addEventListener('pointercancel', end);

      let release = null;
      function close(result) {
        closed = true;
        window.removeEventListener('resize', layout);
        ov.remove();
        unlockZoom();
        // התמונה המפוענחת בגודל מלא (עשרות מגה): משחררים מיד, לא מחכים לדפדפן
        if (img && img.close) img.close();
        if (release) release();
        resolve(result);
      }
      release = BackGuard.push(() => { release = null; close(null); });
      ov.querySelector('.annot-bar').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.tool) tool = b.dataset.tool;
        else if (b.dataset.color) color = b.dataset.color;
        else if (b.dataset.width) width = +b.dataset.width;
        else if (b.dataset.act === 'undo') { if (list.length) redo.push(list.pop()); }
        else if (b.dataset.act === 'redo') { if (redo.length) list.push(redo.pop()); }
        else if (b.dataset.act === 'clear') { if (list.length && confirm('למחוק את כל הסימונים?')) { list = []; redo.length = 0; } }
        else if (b.dataset.act === 'cancel') return close(null);
        else if (b.dataset.act === 'retake') return close('retake');
        else if (b.dataset.act === 'fit') { zoom = 1; tx = ty = 0; applyZoom(); resize(); }
        else if (b.dataset.act === 'bri0') { bri = 1; syncBri(); }
        else if (b.dataset.act === 'save' || b.dataset.act === 'more' || b.dataset.act === 'dl') {
          const out = Math.abs(bri - 1) > 0.001 ? list.concat([{ t: 'bri', v: Math.round(bri * 100) / 100 }]) : list;
          // (1.251) הורדה: התמונה כמו שהיא על המסך (עם הסימונים והבהירות), העורך נשאר פתוח
          if (b.dataset.act === 'dl') { opts.onDownload(out.slice()); return; }
          if (b.dataset.act === 'more') out.more = true;
          return close(out);
        }
        draw(); sync();
      });
      window.addEventListener('resize', layout);
      sync(); syncBri();
      requestAnimationFrame(layout);

      if (opts.upgrade) {
        const wait = ov.querySelector('.annot-wait');
        wait.hidden = false;
        opts.upgrade.then(async b => {
          if (closed || !b) return;
          const nimg = await createImageBitmap(b);
          if (closed) { if (nimg.close) nimg.close(); return; }
          const a0 = img.width / img.height, a1 = nimg.width / nimg.height;
          if (Math.abs(a0 / a1 - 1) > 0.02) {
            // כיוון אחר (לאורך/לרוחב) עם סימונים: לא מחליפים, כדי לא להזיז את הסימונים
            if ((a0 > 1) !== (a1 > 1) && (list.length || redo.length || cur)) { if (nimg.close) nimg.close(); return; }
            if ((a0 > 1) === (a1 > 1)) {
              list = list.map(x => remap(x, a0, a1));
              for (let i = 0; i < redo.length; i++) redo[i] = remap(redo[i], a0, a1);
              if (cur) cur = remap(cur, a0, a1);
            }
          }
          if (img && img.close) img.close();
          img = nimg;
          if (opts.onImage) opts.onImage(b);
          layout();
        }).catch(() => {}).finally(() => { wait.hidden = true; });
      }
    });
  }

  root.Annotate = { open, flatten, briOf, drawImageBri };
  root.BackGuard = BackGuard;
  root.PageZoom = PageZoom;
})(self);
