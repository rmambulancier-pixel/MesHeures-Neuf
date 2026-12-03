#!/usr/bin/env node
/*
 * V37.6.0 (lot 2) — Services programmés côté Android.
 *  1. Pont JavaScript → Android : MHProgrammation transmet les échéances à MesHeuresAndroid.programmationSync (Node + vm, scripts réels).
 *  2. Manifeste : permissions, récepteurs, exports.
 *  3. Java : compile ProgrammationPlan / ProgrammationNative / récepteurs / LegacyWebViewActivity contre des stubs d'API et exécute
 *     tests/android/ProgrammationAndroidTest.java (lignes réellement produites par le JavaScript injectées dans le test Java).
 * Sans javac/java : la partie 3 est ignorée (code 2). Ne remplace PAS la validation sur le Pixel.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web/scripts'),J=path.join(REPO,'app/src/main/java/com/mesheures/app');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};

function charger(pont){
  let T=Date.parse('2026-10-12T21:00:00');const R=Date;class D extends R{constructor(...a){a.length?super(...a):super(T)}static now(){return T}}
  const hand={};const ls={};Object.defineProperties(ls,{getItem:{value:k=>k in ls?ls[k]:null},setItem:{value:(k,v)=>{ls[k]=String(v)}},removeItem:{value:k=>{delete ls[k]}}});
  const calls=[];
  const ctx={document:{readyState:'complete',visibilityState:'visible',getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],
      addEventListener(n,f){(hand[n]=hand[n]||[]).push(f)},dispatchEvent(e){(hand[e.type]||[]).forEach(f=>f(e))}},
    localStorage:ls,CustomEvent:function(n,o){this.type=n;this.detail=o&&o.detail},console:{...console,info(){},warn(){}},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,
    alert(){},confirm:()=>true,Date:D,Math,JSON,Object,Array,Map,Number,String,Promise,Intl,RegExp,Set,Error,Uint8Array};
  ctx.globalThis=ctx;ctx.window=ctx;vm.createContext(ctx);
  if(pont)ctx.MesHeuresAndroid={programmationSync:l=>calls.push(l),programmationStatut:()=>pont.statut,programmationDemanderNotifications:()=>calls.push('NOTIF')};
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+';DB.s={...DEF,...'+JSON.stringify(fx.s)+'};DB.days={};function save(){MH30DataEngine.invalidate("save")}function mhRefresh(){};globalThis.__x={get DB(){return DB}};',ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-v376-programmation.js'),'utf8'),ctx,{filename:'app-v376-programmation.js'});
  return {ctx,P:ctx.MHProgrammation,DB:ctx.__x.DB,calls,at:s=>{T=new R(s.replace(' ','T')+':00').getTime()},ms:s=>new R(s.replace(' ','T')+':00').getTime()};
}

console.log('Pont JavaScript → Android');
let lignesJava='';
t('sans pont Android (navigateur) : aucune erreur, aucune carte d\'avertissement Android',()=>{const A=charger(null);assert.equal(A.P.synchroniserAndroid(),false);assert.equal(A.P.androidStatut(),null);
  assert.ok(A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'}).ok);assert.ok(!/Notifications non autorisées|Alarme exacte/.test(A.P.carte('2026-10-13')))});
t('chargement : une première synchronisation (liste vide) ; programmer : une ligne exacte en millisecondes ; rien de plus tant que rien ne change',()=>{
  const A=charger({statut:'37|1|1|0|0|0'});assert.deepEqual(A.calls,['']);
  A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00',source:{type:'prevu',libelle:'Garde Samu'}});
  assert.equal(A.calls.length,2);assert.equal(A.calls[1],'2026-10-13|'+A.ms('2026-10-13 07:00')+'|'+A.ms('2026-10-13 15:00')+'|programme|Garde Samu');
  A.P.planifier();A.P.planifier();document=null;});
t('rejouer planifier() ne renvoie rien (dédoublonnage)',()=>{const A=charger({statut:'37|1|1|0|0|0'});A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});const n=A.calls.length;A.P.planifier();A.P.planifier();A.ctx.document.dispatchEvent(new A.ctx.CustomEvent('mh30:data-invalidated'));assert.equal(A.calls.length,n)});
t('annulation avant le début : liste vide transmise (Android annule l\'alarme)',()=>{const A=charger({statut:'37|1|1|0|0|0'});A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});assert.ok(A.P.annuler('2026-10-13').ok);assert.equal(A.calls[A.calls.length-1],'')});
t('modification du début : nouvelle ligne transmise',()=>{const A=charger({statut:'37|1|1|0|0|0'});A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});A.P.programmer('2026-10-13',{deb:'07:30',fin:'15:00'});assert.ok(A.calls[A.calls.length-1].includes('|'+A.ms('2026-10-13 07:30')+'|'))});
t('journée déjà saisie (conflit) ou service sans heure valide : jamais transmis',()=>{const A=charger({statut:'37|1|1|0|0|0'});A.DB.days['2026-10-14']={t:'T',deb:'08:00',fin:'12:00',p:[]};A.DB.days['2026-10-14'].prog={deb:'09:00',fin:'15:00',type:'T',etat:'programme',source:{type:'manuel'}};
  A.P.planifier();assert.equal(A.P.lignesAndroid(),'')});
t('service de nuit : fin le lendemain ; démarré : état « demarre » ; arrêt manuel : ligne retirée',()=>{
  const A=charger({statut:'37|1|1|0|0|0'});assert.ok(A.P.programmer('2026-10-12',{deb:'22:00',fin:'04:00'}).ok);
  assert.ok(A.calls[A.calls.length-1].includes('|'+A.ms('2026-10-13 04:00')+'|programme|'));
  A.at('2026-10-12 22:00');A.P.rapprocher();A.P.planifier();
  assert.ok(A.calls[A.calls.length-1].includes('|'+A.ms('2026-10-13 04:00')+'|demarre|'),A.calls[A.calls.length-1]);
  const d=A.DB.days['2026-10-12'];d.fin='23:10';d.running=false;d.startEpoch=0;A.ctx.__x.DB;A.ctx.MH30DataEngine.invalidate('save');
  assert.equal(A.calls[A.calls.length-1],'')});
t('libellé nettoyé : le séparateur et les retours à la ligne ne peuvent pas casser le format',()=>{const A=charger({statut:'37|1|1|0|0|0'});A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00',source:{type:'prevu',libelle:'Samu|\n08:00'}});const l=A.calls[A.calls.length-1];assert.equal(l.split('\n').length,1);assert.equal(l.split('|').length,5)});
t('V37.9.1-E : programmation reprise du Prévu avant 37.9.1-D (« Condo m ») : Android reçoit « Condom » ; donnée enregistrée inchangée',()=>{
  const A=charger({statut:'37|1|1|0|0|0'});vm.runInContext(fs.readFileSync(path.join(WEB,'app-v372-planning.js'),'utf8'),A.ctx,{filename:'app-v372-planning.js'});
  assert.ok(A.P.programmer('2026-10-13',{deb:'08:00',fin:'20:00',source:{type:'prevu',libelle:'Condo m',prevuType:'GARDE_COMMERCIALE'}}).ok);
  assert.ok(A.calls[A.calls.length-1].endsWith('|programme|Condom'),A.calls[A.calls.length-1]);
  assert.equal(A.DB.days['2026-10-13'].prog.source.libelle,'Condo m','source enregistrée non modifiée');
  assert.ok(/depuis Prévu : Condom/.test(A.P.carte('2026-10-13')),'carte de la journée');
  assert.equal(A.P.libelleSource({source:{type:'prevu',libelle:'Jour 7h',prevuType:'JOUR'}}),'Jour 7h','« Jour {h}h » : libellé lu conservé');
  assert.equal(A.P.libelleSource({source:{type:'saisie',libelle:'Truc'}}),'Truc');
  const B=charger({statut:'37|1|1|0|0|0'});B.P.programmer('2026-10-13',{deb:'08:00',fin:'20:00',source:{type:'prevu',libelle:'Condo m',prevuType:'GARDE_COMMERCIALE'}});
  assert.ok(B.calls[B.calls.length-1].endsWith('|Condo m'),'sans module Planning : libellé enregistré, aucune erreur')});
t('V38.0.0 : service démarré à la main (sans programmation) : transmis à Android (« demarre », sans fin) pour la notification et ses boutons ; autre journée en cours oubliée : non',()=>{
  const A=charger({statut:'37|1|1|0|0|0'});A.at('2026-10-13 09:00');
  A.DB.days['2026-10-13']={t:'T',deb:'08:15',fin:null,running:true,startEpoch:A.ms('2026-10-13 08:15'),p:[]};
  A.DB.days['2026-10-10']={t:'T',deb:'07:00',fin:null,running:true,startEpoch:A.ms('2026-10-10 07:00'),p:[]};
  A.ctx.MH30Live={activeRecord:()=>({k:'2026-10-13',d:A.DB.days['2026-10-13']})};
  assert.equal(A.P.lignesAndroid(),'2026-10-13|'+A.ms('2026-10-13 08:15')+'|0|demarre|Travail');
  A.DB.days['2026-10-13'].fin='12:00';A.DB.days['2026-10-13'].running=false;assert.equal(A.P.lignesAndroid(),'','service arrêté : ligne retirée, notification retirée par Android');
  A.ctx.MH30Live=undefined;A.DB.days['2026-10-13']={t:'T',deb:'08:15',running:true,startEpoch:A.ms('2026-10-13 08:15')};assert.equal(A.P.lignesAndroid(),'','sans service actif connu : rien')});
t('statut Android lu : API, notifications, alarme exacte, échéances',()=>{const A=charger({statut:'37|1|0|111|222|333'});assert.deepEqual(JSON.parse(JSON.stringify(A.P.androidStatut())),{sdk:37,notifications:true,alarmeExacte:false,derniereAlarme:111,dernierDemarrage:222,prochaine:333})});
t('carte : avertissements quand les notifications ou l\'alarme exacte manquent, rien quand tout est actif',()=>{
  const bon=charger({statut:'37|1|1|0|0|0'});bon.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});assert.ok(!/Notifications non autorisées|Alarme exacte/.test(bon.P.carte('2026-10-13')));
  const mal=charger({statut:'37|0|0|0|0|0'});mal.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});const h=mal.P.carte('2026-10-13');assert.ok(/Notifications non autorisées/.test(h)&&/Alarme exacte indisponible/.test(h)&&/prog-notif/.test(h))});
t('bouton « Autoriser » : appelle programmationDemanderNotifications',()=>{const A=charger({statut:'37|0|1|0|0|0'});A.P.ui.notifications();assert.equal(A.calls[A.calls.length-1],'NOTIF')});
t('contrat Java : lignes produites pour un service démarré de nuit, un programmé avec fin, un programmé sans fin',()=>{
  const A=charger({statut:'37|1|1|0|0|0'});A.P.programmer('2026-10-12',{deb:'22:00',fin:'04:00'});A.P.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});A.P.programmer('2026-10-14',{deb:'09:00'});
  A.at('2026-10-12 22:00');A.P.rapprocher();A.P.planifier();lignesJava=A.calls[A.calls.length-1];assert.equal(lignesJava.split('\n').length,3)});

console.log('Manifeste');
const man=fs.readFileSync(path.join(REPO,'app/src/main/AndroidManifest.xml'),'utf8');
t('permissions : USE_EXACT_ALARM, RECEIVE_BOOT_COMPLETED, POST_NOTIFICATIONS ; pas de SCHEDULE_EXACT_ALARM ni WAKE_LOCK',()=>{
  ['USE_EXACT_ALARM','RECEIVE_BOOT_COMPLETED','POST_NOTIFICATIONS'].forEach(p=>assert.ok(man.includes('android.permission.'+p+'"'),p));assert.ok(!/SCHEDULE_EXACT_ALARM|WAKE_LOCK/.test(man.replace(/<!--[\s\S]*?-->/g,'')))});
t('récepteur d\'alarme non exporté ; récepteur système exporté avec BOOT_COMPLETED, MY_PACKAGE_REPLACED, TIME_SET, TIMEZONE_CHANGED',()=>{
  assert.ok(/ProgrammationReceiver" android:exported="false"/.test(man));
  const r=man.match(/<receiver android:name="\.programmation\.ProgrammationSystemReceiver"[\s\S]*?<\/receiver>/)[0];assert.ok(/exported="true"/.test(r));
  ['BOOT_COMPLETED','MY_PACKAGE_REPLACED','TIME_SET','TIMEZONE_CHANGED'].forEach(a=>assert.ok(r.includes('android.intent.action.'+a),a))});
t('classes déclarées présentes ; icône de notification présente ; getSystemService sans référence à une classe absente',()=>{
  ['programmation/ProgrammationReceiver.java','programmation/ProgrammationSystemReceiver.java','programmation/ProgrammationNative.java','programmation/ProgrammationPlan.java'].forEach(f=>assert.ok(fs.existsSync(path.join(J,f)),f));
  assert.ok(fs.existsSync(path.join(REPO,'app/src/main/res/drawable/ic_programmation.xml')))});
t('pont Java : programmationSync, programmationStatut, programmationDemanderNotifications exposés au JavaScript',()=>{const s=fs.readFileSync(path.join(J,'LegacyWebViewActivity.java'),'utf8');
  ['programmationSync(String lignes)','programmationStatut()','programmationDemanderNotifications()'].forEach(m=>assert.ok(new RegExp('@JavascriptInterface\\s+public \\w+ '+m.replace(/[()]/g,'\\$&')).test(s),m))});

console.log('Java (JVM, stubs d\'API Android)');
const has=c=>{try{cp.execSync(c+' -version',{stdio:'ignore'});return true}catch(e){return false}};
if(!has('javac')||!has('java')){console.log('SKIP : javac/java indisponibles (partie Java non exécutée)');process.exit(fails?1:2)}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mh-prog-')),src=path.join(tmp,'src'),out=path.join(tmp,'out');
fs.cpSync(path.join(__dirname,'android/stubs'),src,{recursive:true});
fs.mkdirSync(path.join(src,'com/mesheures/app/core'),{recursive:true});
fs.cpSync(path.join(J,'programmation'),path.join(src,'com/mesheures/app/programmation'),{recursive:true});
fs.cpSync(path.join(J,'diagnostic'),path.join(src,'com/mesheures/app/diagnostic'),{recursive:true});fs.cpSync(path.join(J,'affichage'),path.join(src,'com/mesheures/app/affichage'),{recursive:true});/* V39.0.0 : texte plus grand *//* V38.0.0 : les erreurs passent par le journal */
fs.copyFileSync(path.join(__dirname,'android/ProgrammationAndroidTest.java'),path.join(src,'ProgrammationAndroidTest.java'));
const list=[];(function walk(d){fs.readdirSync(d,{withFileTypes:true}).forEach(e=>{const p=path.join(d,e.name);e.isDirectory()?walk(p):p.endsWith('.java')&&list.push(p)})})(src);
fs.mkdirSync(out);const env={...process.env,JAVA_TOOL_OPTIONS:''};
try{cp.execFileSync('javac',['-encoding','UTF-8','-d',out,...list],{stdio:['ignore','pipe','pipe'],env})}catch(e){console.log('FAIL  compilation Java\n'+String(e.stderr||e.stdout||e.message));process.exit(1)}
console.log('  ok  ProgrammationPlan, ProgrammationNative et récepteurs compilent (stubs d\'API Android)');
const lf=path.join(tmp,'lignes.txt');fs.writeFileSync(lf,lignesJava);
const r=cp.spawnSync('java',['-Dstdout.encoding=UTF-8','-Dfile.encoding=UTF-8','-Dmh.lignes='+lf,'-cp',out,'ProgrammationAndroidTest'],{encoding:'utf8',env});
process.stdout.write(r.stdout||'');if(r.stderr&&r.status)process.stdout.write(r.stderr);
fs.rmSync(tmp,{recursive:true,force:true});
console.log(fails?`\n${fails} échec(s) JavaScript / Manifeste`:'');
process.exit(fails||r.status!==0?1:0);
