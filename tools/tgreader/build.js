// הקבצים נשמרים בטאבלט במטמון קבוע (sw.js), לכן אחרי שינוי צריך להחליף את V ב-js/tgread.js
// בונה את vendor/mtcute מהמקור שבתיקייה הזאת. דורש רשת (npm). לא חלק מהאפליקציה ולא רץ בפריסה
const { execSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const VER = '0.32.9', ESBUILD = '0.25.12';
const out = path.resolve(__dirname, '../../vendor/mtcute');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgreader-'));
const run = c => execSync(c, { cwd: dir, stdio: 'inherit' });
fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
run(`npm i --silent @mtcute/web@${VER} esbuild@${ESBUILD}`);
fs.copyFileSync(path.join(__dirname, 'entry.js'), path.join(dir, 'entry.js'));
fs.mkdirSync(out, { recursive: true });
run(`npx esbuild entry.js --bundle --minify --format=esm --target=es2022 --outfile=${JSON.stringify(path.join(out, 'tgreader.js'))}`);
const pkg = path.join(dir, 'node_modules/@mtcute');
for (const f of ['mtcute.wasm', 'mtcute-simd.wasm']) fs.copyFileSync(path.join(pkg, 'wasm', f), path.join(out, f));
fs.copyFileSync(path.join(pkg, 'web/LICENSE'), path.join(out, 'LICENSE'));
fs.rmSync(dir, { recursive: true, force: true });
