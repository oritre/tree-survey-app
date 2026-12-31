// הקבצים של האפליקציה בתיקיית הגיבוי (Google Drive במחשב): אינדקס, סקרים, רשימות עבודה
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = 'גיבוי אפליקציית סקרי עצים', INDEX = 'אינדקס סקרים.json', LISTS = 'רשימות עבודה.json', DATA = 'נתוני סקר.json';
const STATE = process.env.ORITREES_STATE || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'oritrees-mcp');

let rootDir = null;
function root() {
  if (rootDir && fs.existsSync(rootDir)) return rootDir;
  const tops = process.env.ORITREES_DIR ? [] : 'GHIJKLDEFMNOPQRSTUVWXYZ'.split('').flatMap(d => ['האחסון שלי', 'My Drive'].map(n => `${d}:\\${n}`));
  for (const n of ['My Drive', 'Google Drive', 'האחסון שלי']) tops.push(path.join(os.homedir(), n));
  rootDir = [process.env.ORITREES_DIR, ...tops.map(t => path.join(t, DIR))].find(d => d && fs.existsSync(d)) || null;
  if (!rootDir) throw new Error(`לא נמצאה התיקייה "${DIR}". Google Drive במחשב צריך להיות פתוח ומחובר.`);
  return rootDir;
}
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const cache = new Map(); // קובץ -> { m, v }: האינדקס והרשימות נקראים שוב רק כשהשתנו
function cached(f) {
  const st = fs.statSync(f), m = st.mtimeMs + ':' + st.size, c = cache.get(f);
  if (c && c.m === m) return c.v;
  const v = readJson(f); cache.set(f, { m, v }); return v;
}
const index = () => (cached(path.join(root(), INDEX)).surveys || []).filter(e => !e.deleted);
const lists = () => (cached(path.join(root(), LISTS)).lists || []).filter(l => !l.deleted);

// ---------- איפה "נתוני סקר.json" של סקר ----------
const PATHS = path.join(STATE, 'paths.json');
let paths = null;
const loadPaths = () => { if (!paths) { try { paths = readJson(PATHS); } catch (_) { paths = {}; } } return paths; };
function savePath(id, rel) {
  if (loadPaths()[id] === rel) return;
  paths[id] = rel; fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(PATHS, JSON.stringify(paths));
}
const loose = v => String(v || '').replace(/[^\p{L}\p{N}]+/gu, '');
const dirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch (_) { return []; } };
function idOf(f) { // המזהה הוא השדה הראשון בקובץ
  let fd; try { fd = fs.openSync(f, 'r'); } catch (_) { return null; }
  try { const b = Buffer.alloc(300), n = fs.readSync(fd, b, 0, 300, 0); const m = /"id":\s*"([^"]+)"/.exec(b.toString('utf8', 0, n)); return m && m[1]; } finally { fs.closeSync(fd); }
}
function fileOf(e) {
  const R = root(), known = loadPaths()[e.id];
  if (known && idOf(path.join(R, known)) === e.id) return path.join(R, known);
  const want = loose(`${e.date || ''} ${e.site || 'סקר'}`), hits = [], rest = [];
  const projs = dirs(R), mine = loose(e.project || 'ללא פרויקט');
  for (const p of [...projs.filter(x => loose(x) === mine), ...projs.filter(x => loose(x) !== mine)])
    for (const d of dirs(path.join(R, p))) (loose(d).startsWith(want) ? hits : e.date && !d.startsWith(e.date) ? [] : rest).push(path.join(p, d, DATA));
  for (const rel of [...hits, ...rest]) if (idOf(path.join(R, rel)) === e.id) { savePath(e.id, rel); return path.join(R, rel); }
  throw new Error(`הקובץ של הסקר "${e.site}" לא נמצא בתיקיית הגיבוי`);
}

// ---------- כתיבה ----------
// הקובץ נכתב במקום (לא מוחלף), כדי שיישאר אותו קובץ בדרייב. לפני כן נשמר עותק ב-STATE/before (50 אחרונים)
function keepCopy(f, text) {
  const d = path.join(STATE, 'before'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, `${Date.now()} ${path.basename(path.dirname(f))} ${path.basename(f)}`), text);
  const all = fs.readdirSync(d).sort(); for (const x of all.slice(0, -50)) fs.unlinkSync(path.join(d, x));
}
// fn(obj) משנה את התוכן ומחזיר תוצאה, או null כשאין מה לכתוב. הקריאה והכתיבה צמודות
function update(f, space, fn) {
  const text = fs.readFileSync(f, 'utf8'), obj = JSON.parse(text), res = fn(obj);
  if (res == null) return res;
  const out = JSON.stringify(obj, null, space);
  keepCopy(f, text);
  if (fs.readFileSync(f, 'utf8') !== text) throw new Error('הקובץ השתנה באותו רגע ממכשיר אחר. לא נכתב כלום, נסה שוב.');
  fs.writeFileSync(f, out);
  if (fs.readFileSync(f, 'utf8') !== out) throw new Error('הכתיבה לא אומתה. העותק הקודם שמור ב-' + path.join(STATE, 'before'));
  cache.delete(f);
  return res;
}
module.exports = { root, index, lists, fileOf, readJson, update, STATE, listsFile: () => path.join(root(), LISTS) };
