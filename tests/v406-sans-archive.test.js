#!/usr/bin/env node
/* V40.6.0 : aucune journée embarquée dans le code de l'application (les anciens relevés de conception sont retirés). */
const fs=require('fs'),path=require('path'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
let n=0;for(const f of fs.readdirSync(path.join(WEB,'scripts'))){const s=fs.readFileSync(path.join(WEB,'scripts',f),'utf8');
  assert.ok(!/\bloadArchive\b/.test(s),f+' : loadArchive');
  assert.ok(!/\['20\d\d-\d\d-\d\d','T','\d\d:\d\d'/.test(s),f+' : journée datée embarquée');n++}
assert.ok(!/loadArchive|Archive PDF/.test(fs.readFileSync(path.join(WEB,'index.html'),'utf8')),'index.html');
console.log('  ok  aucune archive embarquée ('+n+' scripts)\nTout est vert.');
