// בדיקה שקובצי המסכים (app-*.js, wl-*.js) לא מגדירים פעמיים את אותו שם.
// הקבצים האלה חולקים שמות גלובליים (בלי עטיפה), ושם כפול = שגיאה שמפילה את כל האפליקציה.
// רצה לפני כל עלייה לאוויר (.github/workflows/pages.yml). הרצה מקומית: node tools/split-check.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
// קובץ בלי עטיפה: הקוד הראשון שלו (אחרי הערות) הוא 'use strict' ולא (function
const shared = scripts.filter(f => {
  const code = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter(l => l.trim() && !l.trim().startsWith('//'));
  return code[0] && code[0].trim() === "'use strict';";
});

// שמות שמוגדרים ברמה העליונה (הזחה של 2 רווחים): function / const / let / var, כולל "let a = 1, b = 2"
function topNames(src) {
  const out = [];
  for (const line of src.split('\n')) {
    let m = /^  (?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(line);
    if (m) { out.push(m[1]); continue; }
    m = /^  (?:const|let|var)\s+(.*)$/.exec(line);
    if (!m) continue;
    // שמות ברמת עומק 0 בשורה (לפני '=' או ',' או ';'), בלי מחרוזות
    let depth = 0, q = null, tok = '', expectName = true;
    const s = m[1];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if ('([{'.includes(c)) { if (depth === 0 && expectName && (c === '{' || c === '[')) {
        // פירוק: let { a, b } = ... / let [a, b] = ...
        const close = c === '{' ? '}' : ']';
        const end = s.indexOf(close, i);
        for (const part of s.slice(i + 1, end).split(',')) {
          const n = /([A-Za-z_$][\w$]*)\s*(?:=.*)?$/.exec(part.split(':').pop().trim());
          if (n) out.push(n[1]);
        }
        i = end; expectName = false; continue;
      }
      depth++; continue; }
      if (')]}'.includes(c)) { depth--; continue; }
      if (depth !== 0) continue;
      if (expectName && /[A-Za-z_$\w]/.test(c)) { tok += c; continue; }
      if (expectName && tok) { out.push(tok); tok = ''; expectName = false; }
      if (c === ',') expectName = true;
      if (c === ';') break;
    }
    if (expectName && tok) out.push(tok);
  }
  return out;
}

const seen = new Map();
let fail = 0;
for (const f of shared) {
  for (const n of topNames(fs.readFileSync(path.join(ROOT, f), 'utf8'))) {
    if (seen.has(n)) { console.log(`✗ "${n}" מוגדר גם ב-${seen.get(n)} וגם ב-${f}`); fail++; }
    else seen.set(n, f);
  }
}
console.log(fail ? `${fail} שמות כפולים` : `✓ אין שמות כפולים (${shared.length} קבצים, ${seen.size} שמות)`);
process.exit(fail ? 1 : 0);
