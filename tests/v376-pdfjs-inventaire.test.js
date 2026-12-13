#!/usr/bin/env node
/*
 * V37.6.0-D — Inventaire de TOUTES les utilisations de pdf.js et intégrité de la bibliothèque embarquée (Node, sans navigateur).
 *  - fichiers officiels pdf.js 6.4.299 (distribution « legacy ») présents et NON modifiés (SHA-256 de la publication Mozilla) ;
 *  - plus aucun code de pdf.js 3.11.174 (vulnérable, CVE-2024-4367) dans les assets ;
 *  - liste fermée des modules qui lisent un PDF : chacun passe par mhLoadLib('pdf') / window.pdfjsLib (le chargeur),
 *    aucun n'importe une autre copie de pdf.js ni ne crée lui-même un worker pdf.js ;
 *  - chargeur : version imposée, worker imposé, scripts PDF désactivés, wasm limité aux décodeurs d'images (pas de quickjs) ;
 *  - cache du service worker : nouveaux fichiers listés, révision 37.6.0-D.
 * Lancer : node tests/v376-pdfjs-inventaire.test.js
 */
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert');
const REVISION=Object.fromEntries(require('fs').readFileSync(require('path').join(__dirname,'..','version.properties'),'utf8').trim().split(/\n/).map(l=>l.split('='))).REVISION;   /* V37.9.0 : révision du cache lue dans version.properties */
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),SC=path.join(WEB,'scripts'),V=path.join(WEB,'vendor/pdfjs');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const OFFICIELS={   /* https://github.com/mozilla/pdf.js/releases/download/v6.4.299/pdfjs-6.4.299-legacy-dist.zip (SHA-256 c894bce5…1303d1) */
  'pdf-6.4.299.module.js':'630de0bd0092cf2e9d46a23c68596b736699035e08cce4e9c85537c8eba0fc8e',          /* build/pdf.mjs */
  'pdf-6.4.299.worker.module.js':'bb422f60804477de4a0b09091d8347a916a387755ed1cbad24ccaec1d09c78bf',   /* build/pdf.worker.mjs */
  'wasm/jbig2.wasm':'466f45c2a61a698152fb5400c27e56ff2ceb73dcb71fde3fc366a502308eaab0',
  'wasm/jbig2_nowasm_fallback.js':'68686ced624a48c42f84cdaa482ec44b72b0de4dc84a0df903af1fb7b45b5d9a',
  'wasm/openjpeg.wasm':'95e5002597af0824004aa57b1900fe019715db389e37640b1e58395e42f00cc5',
  'wasm/openjpeg_nowasm_fallback.js':'9047b34b6bc142d85e4b0aa1b08b0b9baad4c6f8b7ac87641b9e8f90eb6fd23e',
  'wasm/qcms_bg.wasm':'663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e'};
const tous=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?tous(path.join(d,e.name)):[path.join(d,e.name)]);

console.log('Bibliothèque embarquée');
t('pdf.js 6.4.299 (legacy) et décodeurs d’images : fichiers identiques à la publication officielle',()=>{
  for(const [f,h] of Object.entries(OFFICIELS))assert.equal(sha(path.join(V,f)),h,f)});
t('version déclarée 6.4.299 dans la bibliothèque et dans le chargeur',()=>{
  assert.ok(/const version = "6\.4\.299"|version = "6\.4\.299"/.test(fs.readFileSync(path.join(V,'pdf-6.4.299.module.js'),'utf8')));
  assert.ok(/var VERSION='6\.4\.299'/.test(fs.readFileSync(path.join(V,'pdf.min.js'),'utf8')))});
t('plus aucun code de pdf.js 3.11.174 dans les assets (seulement des mentions en commentaire)',()=>{
  const sans=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  const trouves=tous(WEB).filter(f=>/\.(js|mjs|html)$/.test(f)).filter(f=>/["']3\.11\.174["']|pdfjsVersion\s*=\s*["']3\./.test(sans(fs.readFileSync(f,'utf8'))));
  assert.deepEqual(trouves.map(f=>path.relative(WEB,f)),[])});
t('ancien worker vidé : vendor/pdfjs/pdf.worker.min.js ne contient aucun code',()=>{
  assert.equal(fs.readFileSync(path.join(V,'pdf.worker.min.js'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'').trim(),'')});
t('pas de moteur de scripts PDF (quickjs) ni de fichiers inutiles embarqués',()=>{
  const l=tous(V).map(f=>path.relative(V,f)).sort();
  assert.ok(!l.some(f=>/quickjs|sandbox|\.map$|viewer/i.test(f)),l.join(', '))});

console.log('Chargeur (vendor/pdfjs/pdf.min.js)');
const CH=fs.readFileSync(path.join(V,'pdf.min.js'),'utf8');
t('worker imposé, scripts PDF désactivés, décodeurs fournis, façade non remplaçable, doc.destroy rétabli',()=>{
  assert.ok(/URL_WORKER=base\+'pdf-'\+VERSION\+'\.worker\.module\.js'/.test(CH));
  assert.ok(/set:function\(\)\{\}\}\);/.test(CH),'workerSrc en lecture seule');
  assert.ok(/p\.enableScripting=false/.test(CH));
  assert.ok(/p\.wasmUrl=URL_WASM/.test(CH));
  assert.ok(/exposer\('pdfjsLib',true\);exposer\('pdfjs-dist\/build\/pdf',false\)/.test(CH));
  assert.ok(/doc\.destroy!=='function'/.test(CH));
  assert.ok(/if\(g\.pdfjsLib&&g\.pdfjsLib\.__mhChargeur\)return;/.test(CH),'idempotent (mhLoadLib)')});
t('un seul import dynamique : celui de la bibliothèque embarquée',()=>{
  const im=CH.replace(/\/\*[\s\S]*?\*\//g,'').match(/\bimport\s*\(/g)||[];assert.equal(im.length,1);assert.ok(/import\(URL_LIB\)/.test(CH))});

console.log('Utilisations de pdf.js dans MesHeures (liste fermée)');
const ATTENDUS={   /* module : rôle (chaque module lit window.pdfjsLib après mhLoadLib('pdf'), ou reçoit lib en paramètre) */
  'app-parser.js':'bulletins (lecteur spécialisé) et « Importer un PDF »',
  'app.js':'ROMI1 (lecteur spécialisé)',
  'romi-master.js':'ROMI1 (texte et zones)',
  'specialized-reader.js':'rendu pour OCR (reçoit lib)',
  'app-v372-planning-import.js':'Planning : texte des PDF',
  'app-v372-planning-loader.js':'Planning : image ou rendu des PDF',
  'app-v391-romi-journalier.js':'ROMI1 : décompte journalier, rendu pour OCR (reçoit lib ; tests/v391-romi-journalier.browser.js)',
  'app-v40-anomalies.js':'V39.9.0 : tableau jour par jour des relevés de clôture ROMI1, texte ou rendu pour OCR (reçoit lib ; tests/v40-anomalies.browser.js)'};
const MOTIF=/pdfjsLib|pdfjs-dist|getDocument\s*\(|GlobalWorkerOptions|getTextContent|getOperatorList|\.render\(\{\s*canvasContext/;
const utilisateurs=fs.readdirSync(SC).filter(f=>/\.js$/.test(f)&&!/\.before-|\.v3750-/.test(f)).filter(f=>MOTIF.test(fs.readFileSync(path.join(SC,f),'utf8').replace(/\/\*[\s\S]*?\*\//g,'')));
t('modules qui utilisent pdf.js : exactement '+Object.keys(ATTENDUS).length+' (tout nouvel usage doit être ajouté ici et testé)',()=>{
  assert.deepEqual(utilisateurs.sort(),Object.keys(ATTENDUS).sort())});
t('aucun module n’importe une autre copie de pdf.js ni ne crée lui-même un worker pdf.js',()=>{
  for(const f of utilisateurs){const s=fs.readFileSync(path.join(SC,f),'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
    assert.ok(!/(^|[^\w.$])import\s*\(|<script[^>]+pdf|new\s+Worker\s*\([^)]*pdf|cdn\.|unpkg|jsdelivr/.test(s),f)}});
t('chaque module passe par le chargeur : mhLoadLib(\'pdf\') ou bibliothèque reçue en paramètre',()=>{
  for(const f of utilisateurs){const s=fs.readFileSync(path.join(SC,f),'utf8');
    assert.ok(/mhLoadLib\('pdf'\)/.test(s)||/function\s+\w+\(\s*(pdfjsLib|file\s*,\s*lib|lib)\b/.test(s)||/root\.pdfjsLib/.test(s),f)}});
t('index.html : chargeur avant les modules, plus de bibliothèque pdf.js chargée directement',()=>{
  const h=fs.readFileSync(path.join(WEB,'index.html'),'utf8');
  assert.equal((h.match(/vendor\/pdfjs\//g)||[]).filter(()=>true).length>=1,true);
  assert.ok(!/pdf-6\.4\.299\.module\.js|pdf\.mjs/.test(h),'la bibliothèque n’est chargée que par le chargeur');
  assert.ok(h.indexOf('vendor/pdfjs/pdf.min.js')<h.indexOf('scripts/romi-master.js'))});

console.log('Cache hors ligne (sw.js)');
t('bibliothèque, worker et décodeurs dans le cache ; révision '+REVISION,()=>{
  const s=fs.readFileSync(path.join(WEB,'sw.js'),'utf8');
  for(const f of ['pdf.min.js','pdf-6.4.299.module.js','pdf-6.4.299.worker.module.js','wasm/jbig2.wasm','wasm/jbig2_nowasm_fallback.js','wasm/openjpeg.wasm','wasm/openjpeg_nowasm_fallback.js','wasm/qcms_bg.wasm'])
    assert.ok(s.includes("'./vendor/pdfjs/"+f+"'"),f);
  assert.ok(s.includes("const CACHE='mesheures-shell-v"+REVISION+"'"),'révision de cache')   /* V37.6.0-F : scripts modifiés (programmation), nouvelle révision */});

console.log(fails?`\n${fails} échec(s)`:'\nTests V37.6.0-D (inventaire pdf.js) : OK');process.exit(fails?1:0);
