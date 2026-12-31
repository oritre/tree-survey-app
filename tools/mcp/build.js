// אורז את שרת ה-MCP לקובץ התקנה של Claude Desktop: node tools/mcp/build.js [תיקיית יעד] → oritrees.mcpb (zip)
'use strict';
const fs = require('fs'), path = require('path');
const JSZip = require('../../vendor/jszip.min.js');
const ROOT = path.join(__dirname, '..', '..'), out = path.join(process.argv[2] || __dirname, 'oritrees.mcpb');
const zip = new JSZip(), put = (name, f) => zip.file(name, fs.readFileSync(f));
for (const f of ['manifest.json', 'server.js', 'store.js']) put(f, path.join(__dirname, f));
for (const f of ['core', 'construction-data', 'construction', 'mcpedits']) put(`app/${f}.js`, path.join(ROOT, 'js', f + '.js'));
zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }).then(b => { fs.writeFileSync(out, b); console.log(out, b.length); });
