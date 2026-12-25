// (1.285) האפליקציה פתוחה בשני חלונות באותו מחשב: לשניהם אותו מסד נתונים, ושניהם מגבים. בלי תיאום, סקר חדש עלה משני
// החלונות באותה שנייה וקיבל שתי תיקיות זהות בדרייב. כאן: מנעול לכל סקר (Web Locks, משותף לכל החלונות של האתר).
(function (root) {
  'use strict';
  const L = () => (root.navigator && root.navigator.locks) || null; // דפדפן בלי תמיכה: כמו קודם, בלי תיאום
  const OPEN = 'tree-open:', SYNC = 'tree-sync:';
  const mine = new Map(); // סקרים שהחלון הזה מגבה עכשיו: הסבב ו"סיום סקר" של אותו חלון נכנסים יחד
  let openId = null, letGo = null;

  const WinLock = {
    // הסקר שפתוח עכשיו על המסך בחלון הזה (null = אין)
    opened(id) {
      id = id || null;
      if (id === openId) return;
      if (letGo) letGo();
      openId = id; letGo = null;
      if (!id || !L()) return;
      const done = new Promise(r => { letGo = r; });
      L().request(OPEN + id, { mode: 'shared' }, () => done).catch(() => {});
    },
    // פתוח על המסך בחלון אחר: החלון ההוא מגבה אותו, כי העריכות האחרונות אצלו
    async openElsewhere(id) {
      if (!L() || id === openId) return false;
      try { return (await L().query()).held.some(x => x.name === OPEN + id); } catch (_) { return false; }
    },
    // מריץ fn כשרק החלון הזה מגבה את הסקר. wait=0: אם חלון אחר מגבה אותו עכשיו לא מחכים, ומוחזר WinLock.BUSY.
    // wait>0: מחכים עד wait אלפיות שנייה, ואז רצים בכל מקרה (חלון תקוע לא יעצור את "סיום סקר")
    async sync(id, wait, fn) {
      if (!L()) return fn();
      let w = mine.get(id);
      if (!w) {
        w = { n: 0, free: () => {} };
        const done = new Promise(r => { w.free = r; });
        const ask = opts => new Promise(ok => { L().request(SYNC + id, opts, x => { ok(!!x); return x ? done : null; }).catch(() => ok(false)); });
        w.got = (async () => {
          if (await ask({ ifAvailable: true })) return true;
          if (!wait) return false;
          const c = new AbortController(), t = setTimeout(() => c.abort(), wait);
          await ask({ signal: c.signal }); clearTimeout(t);
          return true;
        })();
        mine.set(id, w);
      }
      w.n++;
      try { return (await w.got) || wait ? await fn() : WinLock.BUSY; }
      finally { if (!--w.n) { if (mine.get(id) === w) mine.delete(id); w.free(); } }
    },
    BUSY: Symbol('busy'),
  };
  root.WinLock = WinLock;
})(window);
