#!/usr/bin/env node
/*
 * V37.8.1 : maintenance des outils (relevé du 26/10/2026, job GitHub « Outils » : Google Maven, Maven Central, Gradle, npm).
 * Vérifie que les versions retenues sont en place, que tesseract.js 7.0.0 est complet (fichiers et empreintes) et
 * entièrement disponible hors ligne (cache du service worker). Ne télécharge rien.
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),crypto=require('crypto');
const REPO=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(REPO,p),'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const cmp=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d}return 0};
const auMoins=(v,min,nom)=>assert.ok(v&&cmp(v,min)>=0,nom+' : '+v+' < '+min);

console.log('Chaîne de compilation Android');
const racine=read('build.gradle'),app=read('app/build.gradle');
t('AGP ≥ 9.4.1 et plugin Kotlin Compose ≥ 2.4.21',()=>{
  auMoins((/com\.android\.application' version '([\d.]+)'/.exec(racine)||[])[1],'9.4.1','AGP');
  auMoins((/kotlin\.plugin\.compose' version '([\d.]+)'/.exec(racine)||[])[1],'2.4.21','Kotlin')});
t('Gradle ≥ 9.8.2 (AGP 9.4 exige 9.6 au moins)',()=>auMoins((/gradle-([\d.]+)-bin\.zip/.exec(read('gradle/wrapper/gradle-wrapper.properties'))||[])[1],'9.8.2','Gradle'));
/* V40.3.0 : compilé contre Android 17 QPR2 (SDK 37.2, version mineure) ; la cible reste 37 */
t('Android 17 : compileSdk 37.2 (QPR2) et targetSdk 37',()=>{assert.ok(/compileSdk \{\s*version = release\(37\) \{\s*minorApiLevel = 2\s*\}\s*\}/.test(app));assert.ok(/targetSdk 37\b/.test(app))});
t('AndroidX : core ≥ 1.19.1, activity ≥ 1.13.0, webkit ≥ 1.18.0, Compose BOM ≥ 2026.09.00',()=>{
  auMoins((/androidx\.core:core:([\d.]+)/.exec(app)||[])[1],'1.19.1','core');auMoins((/androidx\.activity:activity:([\d.]+)/.exec(app)||[])[1],'1.13.0','activity');
  auMoins((/androidx\.webkit:webkit:([\d.]+)/.exec(app)||[])[1],'1.18.0','webkit');auMoins((/compose-bom:([\d.]+)/.exec(app)||[])[1],'2026.09.00','Compose BOM')});

console.log('Compilation GitHub');
t('actions sur leurs versions Node 24 : checkout ≥ v7, setup-node ≥ v7, setup-java ≥ v6, upload-artifact ≥ v7',()=>{
  for(const f of ['apk-candidate.yml','outils.yml']){const y=read('.github/workflows/'+f);
    for(const [a,m] of [['checkout',7],['setup-node',7],['setup-java',6],['upload-artifact',7]])
      for(const x of y.matchAll(new RegExp('actions/'+a+'@v(\\d+)','g')))assert.ok(+x[1]>=m,f+' : '+a+'@v'+x[1])}});

console.log('Tesseract.js 7.0.0 (OCR des plannings et des bulletins)');
const T='app/src/main/assets/web/vendor/tesseract/';
t('provenance : tesseract.js 7.0.0 et tesseract.js-core 7.0.0 (npm), licences jointes',()=>{
  assert.ok(/tesseract\.js 7\.0\.0, tesseract\.js-core 7\.0\.0/.test(read(T+'PROVENANCE.txt')));
  assert.ok(fs.existsSync(path.join(REPO,T,'LICENSE-tesseract.js.md'))&&fs.existsSync(path.join(REPO,T,'LICENSE-tesseract.js-core.txt')));
  assert.ok(read(T+'tesseract.min.js').includes('"7.0.0"'),'tesseract.min.js en 7.0.0')});
t('fichiers identiques à ceux de npm (empreintes SHA-256)',()=>{
  const l=read(T+'SHA256SUMS').trim().split('\n');assert.ok(l.length>=8,l.length+' fichiers');
  for(const x of l){const [h,f]=x.split(/\s+/);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO,T,f))).digest('hex'),h,f)}});
t('les six moteurs WebAssembly sont présents (dont relaxed SIMD, nouveau en 7.0.0) et mis en cache hors ligne',()=>{
  const sw=read('app/src/main/assets/web/sw.js');
  for(const v of ['','-lstm','-simd','-simd-lstm','-relaxedsimd','-relaxedsimd-lstm']){const f='core/tesseract-core'+v+'.wasm.js';
    assert.ok(fs.existsSync(path.join(REPO,T,f)),f);assert.ok(sw.includes("'./vendor/tesseract/"+f+"'"),'cache : '+f)}
  assert.ok(sw.includes("'./vendor/tesseract/lang/fra.traineddata.gz'"),'langue française en cache')});
t('référence de lecture enregistrée avec la version précédente (comparée par tests/v381-ocr.browser.js)',()=>{
  const r=JSON.parse(read('tests/fixtures/ocr-reference.json'));assert.equal(r.moteur,'tesseract.js 5.1.1');assert.ok(r.lectures.length>=20)});
t('diagnostics du moteur 7 (console.error) ignorés par leur origine seulement, pas les erreurs de l\'application',()=>{
  assert.ok(/console\.error\.bind\(console\)/.test(read(T+'core/tesseract-core-simd-lstm.wasm.js')),'cœur 7 : stderr vers console.error');
  const b=read('tests/v372-planning-analysis.browser.js');
  assert.ok(/const moteurOCR=m=>\{const u=\(m\.location\(\)\|\|\{\}\)\.url/.test(b),'filtre par origine (URL du worker)');
  assert.ok(/pageerror',e=>errs\.push/.test(b),'exceptions de la page toujours comptées');
  assert.ok(!/Bottom=/.test(b.replace(/\/\*[\s\S]*?\*\//g,'')),'aucun filtre sur le texte du message')});

console.log(fails?`\n${fails} échec(s)`:'\nTests V37.8.1 (outils) : OK');process.exit(fails?1:0);
