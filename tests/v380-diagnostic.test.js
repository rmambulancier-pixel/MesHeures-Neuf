#!/usr/bin/env node
/*
 * V38.0.0 : fichier de diagnostic. Branchements (Node) et journal Android (JVM). Le comportement (journal, contrôles,
 * rapports, carte) est testé par v380-diagnostic.browser.js.
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web'),J=path.join(REPO,'app/src/main/java/com/mesheures/app');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const idx=fs.readFileSync(path.join(WEB,'index.html'),'utf8'),sw=fs.readFileSync(path.join(WEB,'sw.js'),'utf8');
const sansCom=s=>s.replace(/\/\*[\s\S]*?\*\//g,'');
t('journal chargé avant tout autre script, sans « defer » (il voit les erreurs de chargement)',()=>{
  const i=idx.indexOf('<script'),l=idx.slice(i,idx.indexOf('>',i));assert.ok(/app-v38-journal\.js\?v=/.test(l)&&!/defer/.test(l),l)});
t('rapport chargé, journal et rapport mis en cache hors ligne',()=>{assert.ok(idx.includes('scripts/app-v38-diagnostic.js?v='));
  for(const f of ['app-v38-journal.js','app-v38-diagnostic.js'])assert.ok(sw.includes("'./scripts/"+f+'?v='),f)});
t('aucun envoi : ni réseau ni fetch dans le journal et le rapport',()=>{
  for(const f of ['app-v38-journal.js','app-v38-diagnostic.js']){const c=sansCom(fs.readFileSync(path.join(WEB,'scripts',f),'utf8'));
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|https?:\/\//.test(c),f)}});
t('Android : les erreurs passent par le journal (plus aucun android.util.Log.e/w direct hors du journal)',()=>{
  const fichiers=[];(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);e.isDirectory()?w(p):p.endsWith('.java')&&fichiers.push(p)}})(J);
  const direct=fichiers.filter(f=>!/diagnostic/.test(f)&&/android\.util\.Log\.[ew]\(/.test(fs.readFileSync(f,'utf8')));
  assert.deepEqual(direct.map(f=>path.relative(J,f)),[]);
  assert.ok(/Journal\.init\(this\)/.test(fs.readFileSync(path.join(J,'MesHeuresApplication.java'),'utf8')),'initialisé au démarrage du processus')});
t('pont : diagnosticAndroid, journalNatifVider',()=>{const a=fs.readFileSync(path.join(J,'LegacyWebViewActivity.java'),'utf8');
  for(const m of ['String diagnosticAndroid()','void journalNatifVider()'])assert.ok(new RegExp('@JavascriptInterface\\s+public '+m.replace(/[()]/g,'\\$&')).test(a),m)});
t('rapport anonyme : nom, montants et journées exclus par construction',()=>{const c=fs.readFileSync(path.join(WEB,'scripts/app-v38-diagnostic.js'),'utf8');
  assert.ok(/donnees\?w:sansMontants\(w\)/.test(c)&&/if\(donnees\)\{/.test(c)&&/db\.s\.nom='\(retiré\)'/.test(c)&&/delete b\._ocrDebug/.test(c))});
const has=c=>{try{cp.execSync(c+' -version',{stdio:'ignore'});return true}catch(e){return false}};
if(has('javac')&&has('java')){
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'mh38j-'));
  t('JVM : JournalPlan (une ligne par incident, répétitions comptées, 100 lignes, JSON)',()=>{
    cp.execFileSync('javac',['-encoding','UTF-8','-d',out,path.join(J,'diagnostic/JournalPlan.java'),path.join(__dirname,'android/JournalAndroidTest.java')],{stdio:['ignore','pipe','pipe']});
    const r=cp.spawnSync('java',['-Dstdout.encoding=UTF-8','-cp',out,'JournalAndroidTest'],{encoding:'utf8'});process.stdout.write(r.stdout.replace(/^/gm,'   '));assert.equal(r.status,0)});
}else console.log('  --  javac indisponible : partie JVM ignorée');
console.log(fails?`\n${fails} échec(s)`:'\nTests V38.0.0 (diagnostic) : OK');process.exit(fails?1:0);
