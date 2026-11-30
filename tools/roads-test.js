// בדיקת רשת הכבישים שנבנתה (tools/build-roads.py) עם js/roads.js: זמנים סבירים ומהירות חישוב.
// הרצה: node tools/roads-test.js routing
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.resolve(process.argv[2] || 'routing');
const ix = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const store = new Map();
const win = {
  localStorage: { getItem: k => (k === 'roadsIx' ? JSON.stringify(Object.assign({}, ix, { t: Date.now() })) : null), setItem() {} },
};
const ctx = vm.createContext({
  window: win, navigator: { onLine: false }, console, AbortController, setTimeout, clearTimeout, Map, Set,
  caches: { open: async () => ({ match: async u => (u.endsWith(ix.file) ? { arrayBuffer: async () => { const b = fs.readFileSync(path.join(dir, ix.file)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } } : null), put: async () => {}, keys: async () => [], delete: async () => {} }) },
  fetch: async () => { throw new Error('offline'); }, localStorage: win.localStorage,
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'roads.js'), 'utf8'), ctx);
const R = win.Roads;
let fail = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fail++; };
(async () => {
  let t = Date.now(); await R.load(); console.log('load+index', Date.now() - t, 'ms');
  const jlm = { lat: 31.7784, lon: 35.2066 }, tlv = { lat: 32.0809, lon: 34.7806 }, haifa = { lat: 32.7940, lon: 34.9896 }, bs = { lat: 31.2518, lon: 34.7913 };
  const m = await R.table([jlm, tlv, haifa, bs]);
  const min = x => Math.round(x / 60);
  console.log('ירושלים→ת"א', min(m[0][1]), 'ד׳; →חיפה', min(m[0][2]), '; →ב"ש', min(m[0][3]), '; ת"א→ירושלים', min(m[1][0]));
  ok(m[0][1] > 35 * 60 && m[0][1] < 90 * 60, 'ירושלים-תל אביב 35-90 דקות');
  ok(m[0][2] > 75 * 60 && m[0][2] < 180 * 60, 'ירושלים-חיפה 75-180 דקות');
  // 62 נקודות בירושלים, כמו רשימת עבודה
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pts = Array.from({ length: 62 }, () => ({ lat: 31.74 + rnd() * 0.07, lon: 35.17 + rnd() * 0.07 }));
  t = Date.now(); const T = await R.table(pts); const ms = Date.now() - t;
  const nulls = T.flat().filter(x => x == null).length;
  console.log('טבלה 62x62:', ms, 'ms, חסרים', nulls);
  ok(nulls === 0, 'כל הזוגות בירושלים מחוברים');
  ok(ms < 20000, 'טבלה מהירה מספיק');
  t = Date.now(); const r = await R.route(pts.slice(0, 10)); console.log('מסלול 10 תחנות', Date.now() - t, 'ms', r.km.toFixed(1), 'ק"מ', r.min.toFixed(0), 'דק׳', r.line.length, 'נקודות');
  ok(r.km > 5 && r.line.length > 50, 'מסלול לאורך כבישים');
  process.exit(fail ? 1 : 0);
})();
