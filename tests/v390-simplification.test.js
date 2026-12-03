#!/usr/bin/env node
/*
 * V39.0.0 : branchements (Node) et calcul du zoom « Texte plus grand » (JVM). Le comportement est testé par
 * v390-simplification.browser.js.
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web'),J=path.join(REPO,'app/src/main/java/com/mesheures/app');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const idx=fs.readFileSync(path.join(WEB,'index.html'),'utf8'),sw=fs.readFileSync(path.join(WEB,'sw.js'),'utf8');
const M=['app-v39-reglages.js','app-v39-lisibilite.js','app-v39-rangement.js','app-v39-verifications.js'];
t('modules V39 chargés (defer) et mis en cache hors ligne',()=>{for(const f of M){assert.ok(new RegExp('<script defer src="\\./scripts/'+f.replace('.','\\.')+'\\?v=').test(idx),f);assert.ok(sw.includes("'./scripts/"+f+'?v='),'sw '+f)}});
t('rangement chargé après les modules dont il range les cartes',()=>{const i=f=>idx.indexOf('scripts/'+f);
  for(const f of ['app-v38-controle.js','app-v38-sauvegarde.js','app-v38-diagnostic.js','app-v39-reglages.js','app-v39-lisibilite.js'])assert.ok(i(f)<i('app-v39-rangement.js'),f)});
t('aucune donnée modifiée sans confirmation : DB.s écrit seulement après confirmer() (reglages)',()=>{const c=fs.readFileSync(path.join(WEB,'scripts/app-v39-reglages.js'),'utf8');
  for(const f of ['reprendre','annuler']){const corps=c.slice(c.indexOf('async function '+f)),i=corps.indexOf('await confirmer'),j=corps.search(/DB\.s\[[a-z.]+\]=|DB\.s\[l\.cle\]=|DB\.s\[k\]=/);assert.ok(i>0&&j>i,f)}});
t('vérifications : lecture seule (n’écrit ni DB ni save)',()=>{const c=fs.readFileSync(path.join(WEB,'scripts/app-v39-verifications.js'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
  assert.ok(!/DB\.[a-z]+(\[[^\]]+\])?\s*=[^=]|save\(\)/.test(c))});
t('pont Android : texteTaille, texteTailleRegler ; zoom appliqué au démarrage',()=>{const a=fs.readFileSync(path.join(J,'LegacyWebViewActivity.java'),'utf8');
  for(const m of ['int texteTaille()','void texteTailleRegler(int choix)'])assert.ok(new RegExp('@JavascriptInterface\\s+public '+m.replace(/[()]/g,'\\$&')).test(a),m);
  assert.ok(/core\.prepare\(web\);\s*try \{ zoomBase = web\.getSettings\(\)\.getTextZoom\(\); \} catch \(Exception ignore\) \{ \}\s*appliquerTexte\(\);/.test(a),'onCreate')});
const has=c=>{try{cp.execSync(c+' -version',{stdio:'ignore'});return true}catch(e){return false}};
if(has('javac')&&has('java')){
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'mh39j-'));
  t('JVM : AffichagePlan (choix, zoom en plus de la police du système, bornes)',()=>{
    cp.execFileSync('javac',['-encoding','UTF-8','-d',out,path.join(J,'affichage/AffichagePlan.java'),path.join(__dirname,'android/AffichageAndroidTest.java')],{stdio:['ignore','pipe','pipe'],env:{...process.env,JAVA_TOOL_OPTIONS:''}});
    const r=cp.spawnSync('java',['-Dstdout.encoding=UTF-8','-cp',out,'AffichageAndroidTest'],{encoding:'utf8',env:{...process.env,JAVA_TOOL_OPTIONS:''}});process.stdout.write(r.stdout.replace(/^/gm,'   '));assert.equal(r.status,0)});
}else console.log('  --  javac indisponible : partie JVM ignorée');
console.log(fails?`\n${fails} échec(s)`:'\nTests V39.0.0 (simplification) : OK');process.exit(fails?1:0);
