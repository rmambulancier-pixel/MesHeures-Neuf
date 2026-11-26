#!/usr/bin/env node
/*
 * V38.0.0 (chantier 5) : sauvegarde automatique. Branchements (Node) et logique Android pure (JVM).
 * Le comportement de l'écran et du chiffrement est testé par v380-sauvegarde.browser.js.
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web'),J=path.join(REPO,'app/src/main/java/com/mesheures/app');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const js=fs.readFileSync(path.join(WEB,'scripts/app-v38-sauvegarde.js'),'utf8'),act=fs.readFileSync(path.join(J,'LegacyWebViewActivity.java'),'utf8');
const man=fs.readFileSync(path.join(REPO,'app/src/main/AndroidManifest.xml'),'utf8'),auto=fs.readFileSync(path.join(J,'sauvegarde/SauvegardeAuto.java'),'utf8');
t('pont : sauvegardeChoisir, sauvegardeEtat, sauvegardeEcrire, sauvegardeOublier exposés au JavaScript',()=>{
  for(const m of ['void sauvegardeChoisir()','String sauvegardeEtat()','String sauvegardeEcrire(String contenu)','void sauvegardeOublier()'])
    assert.ok(new RegExp('@JavascriptInterface\\s+public '+m.replace(/[()]/g,'\\$&')).test(act),m)});
t('retour du sélecteur : droit durable (takePersistableUriPermission), application prévenue',()=>{
  assert.ok(/REQUEST_SAUVEGARDE_AUTO/.test(act)&&/SauvegardeAuto\.enregistrer\(this, data\.getData\(\), data\.getFlags\(\)\)/.test(act)&&/MHSauvegardeAuto\.choisi\(/.test(act));
  assert.ok(/takePersistableUriPermission/.test(auto)&&/FLAG_GRANT_PERSISTABLE_URI_PERMISSION/.test(auto)&&/ACTION_CREATE_DOCUMENT/.test(auto))});
t('aucune permission ajoutée (sélecteur Android : pas d’accès au stockage ni au compte Google)',()=>{
  const perms=[...man.replace(/<!--[\s\S]*?-->/g,'').matchAll(/uses-permission android:name="android\.permission\.([A-Z_]+)"/g)].map(m=>m[1]).sort();
  assert.deepEqual(perms,['INTERNET','POST_NOTIFICATIONS','RECEIVE_BOOT_COMPLETED','USE_EXACT_ALARM'],'mêmes permissions qu’en 37.9.2 : '+perms)});
t('Android refuse un contenu non chiffré avant toute écriture',()=>{const i=auto.indexOf('SauvegardePlan.refus(contenu)'),k=auto.indexOf('openOutputStream');assert.ok(i>0&&i<k)});
t('mot de passe jamais enregistré : clé non exportable (WebCrypto), seul le sel est gardé',()=>{
  const c=js.replace(/\/\*[\s\S]*?\*\//g,'');assert.ok(/deriveKey\([^)]*\},false,\['encrypt'\]\)/.test(c.replace(/\s+/g,'')));
  assert.ok(!/setItem\([^)]*mdp|localStorage\.setItem\([^)]*\bp\b/.test(c))});
t('même format que « Sauvegarde chiffrée » (restaurable par l’écran existant)',()=>{
  assert.ok(/format:FORMAT/.test(js)&&/'MesHeures Encrypted Backup'/.test(js)&&/kdf:'PBKDF2-SHA256'/.test(js)&&/cipher:'AES-256-GCM'/.test(js)&&/ITER=150000/.test(js))});
t('chargé par index.html et mis en cache hors ligne',()=>{const i=fs.readFileSync(path.join(WEB,'index.html'),'utf8'),s=fs.readFileSync(path.join(WEB,'sw.js'),'utf8');
  assert.ok(i.includes('scripts/app-v38-sauvegarde.js?v=')&&s.includes("'./scripts/app-v38-sauvegarde.js?v="))});
const has=c=>{try{cp.execSync(c+' -version',{stdio:'ignore'});return true}catch(e){return false}};
if(has('javac')&&has('java')){
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'mh38s-'));
  t('JVM : SauvegardePlan (refus du contenu non chiffré, état)',()=>{
    cp.execFileSync('javac',['-encoding','UTF-8','-d',out,path.join(J,'sauvegarde/SauvegardePlan.java'),path.join(__dirname,'android/SauvegardeAndroidTest.java')],{stdio:['ignore','pipe','pipe']});
    const r=cp.spawnSync('java',['-Dstdout.encoding=UTF-8','-cp',out,'SauvegardeAndroidTest'],{encoding:'utf8'});process.stdout.write(r.stdout.replace(/^/gm,'   '));assert.equal(r.status,0)});
}else console.log('  --  javac indisponible : partie JVM ignorée');
console.log(fails?`\n${fails} échec(s)`:'\nTests V38.0.0 (sauvegarde automatique) : OK');process.exit(fails?1:0);
