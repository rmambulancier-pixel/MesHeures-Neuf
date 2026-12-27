#!/usr/bin/env node
/* V40.5.0 : défauts mesurés à l'audit des écrans, et arrêt du moteur d'affichage. Contrôles sur les sources (Node). */
const fs=require('fs'),path=require('path'),assert=require('assert');
const A=path.join(__dirname,'..','app/src/main'),read=f=>fs.readFileSync(path.join(A,f),'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+e.message)}};
const idx=read('assets/web/index.html'),v30=read('assets/web/style/v30.css'),act=read('java/com/mesheures/app/LegacyWebViewActivity.java');
t('thème sombre : le bouton principal prend la couleur « sur primaire », pas un blanc fixe',()=>assert.ok(/(^|\n)button\{background:var\(--acc\);color:var\(--m-onp,#fff\)/.test(idx)));
t('thème clair : seuls les anciens fonds sombres (#0…, #1…) sont convertis, les pastilles de couleur restent',()=>{
  assert.ok(!v30.includes('[style*="background:#"]'));assert.ok(v30.includes('[style*="background:#0"]'))});
t('chaque WebView gère l’arrêt du moteur d’affichage',()=>{
  assert.equal((act.match(/boolean onRenderProcessGone/g)||[]).length,2);
  for(const f of ['java/com/mesheures/app/pdf/PdfSemaine.kt','java/com/mesheures/app/migration/NativeMigrationActivity.kt'])assert.ok(read(f).includes('onRenderProcessGone'),f)});
t('reprise bornée : pas de boucle de redémarrage',()=>assert.ok(/boucle\) finish\(\); else recreate\(\)/.test(act)));
console.log(fails?`\n${fails} échec(s)`:'\nTout est vert.');process.exit(fails?1:0);
