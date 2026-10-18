#!/usr/bin/env node
/*
 * V37.6.0-E (tests unitaires, Node + vm sur les vrais scripts) — Programmation par la SAISIE HABITUELLE de la journée.
 * Règles de MHProgrammation.libre() et MHProgrammation.saisie() (appelées par app-ui.js setD) :
 *  - Début à venir sur une journée programmable (Repos, Travail ou Nuit sans heure réelle) : programmation, aucune heure réelle écrite ;
 *  - Début passé : saisie réelle inchangée ; Début effacé : annulation ;
 *  - Fin : clôture programmée (avant ou après le démarrage si elle est à venir) ; fin passée sur un service en cours : arrêt manuel ;
 *  - absences et journées réellement saisies : jamais programmées ni modifiées ;
 *  - rapprochement idempotent, déclenchement manqué, pause en cours, service de nuit.
 * Lancer : node tests/v376-programmation-saisie.test.js
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web/scripts');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};

/* Horloge contrôlée : new Date() et Date.now() renvoient l'instant fixé par c.at('AAAA-MM-JJ HH:MM'). */
function horloge(){let T=Date.parse('2026-10-12T22:00:00');const R=Date;
  class D extends R{constructor(...a){a.length?super(...a):super(T)}static now(){return T}}
  return {D,at:s=>{T=new R(s.replace(' ','T')+':00').getTime()}}}
function makeStorage(){const ls={};Object.defineProperties(ls,{getItem:{value:k=>Object.prototype.hasOwnProperty.call(ls,k)?ls[k]:null},
  setItem:{value:(k,v)=>{ls[k]=String(v)}},removeItem:{value:k=>{delete ls[k]}}});return ls}
function load(days,opts={}){
  const H=horloge(),ls=makeStorage(),out={alerts:[],confirms:[],files:[],saves:0,refresh:0};
  const ctx={document:{readyState:'complete',visibilityState:'visible',getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],dispatchEvent(){},addEventListener(){},createElement:()=>({style:{},click(){},remove(){}}),body:{appendChild(){}}},
    localStorage:ls,CustomEvent:function(n,o){this.type=n;this.detail=o&&o.detail},console:{...console,info(){},warn(){}},
    setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,alert:m=>out.alerts.push(String(m)),confirm:m=>{out.confirms.push(String(m));return opts.confirm!==false},
    Date:H.D,Math,JSON,Object,Array,Map,Number,String,Promise,Intl,RegExp,Set,Error,Uint8Array};
  ctx.globalThis=ctx;ctx.window=ctx;vm.createContext(ctx);
  ctx.FileReader=function(){this.readAsText=f=>this.onload({target:{result:f.__text}})};
  ctx.MesHeuresAndroid={beginFileExport:n=>{out.files.push({name:n,text:''});return true},appendFileExportChunk:c=>{out.files[out.files.length-1].text+=c},finishFileExport(){}};
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+
    ';DB.s={...DEF,...'+JSON.stringify(fx.s)+'};DB.days='+JSON.stringify(days||{})+';mhNormalizeMealSettings();mhMigrateLegacyMealChoices();'+
    'function save(){localStorage.setItem(LS,JSON.stringify(DB));MH30DataEngine.invalidate("save");globalThis.__saves=(globalThis.__saves||0)+1}function mhRefresh(){globalThis.__refresh=(globalThis.__refresh||0)+1}'+
    ';globalThis.__x={get DB(){return DB},cd,calcPer,F,LS};',ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-backup.js'),'utf8'),ctx,{filename:'app-backup.js'});
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-v376-programmation.js'),'utf8'),ctx,{filename:'app-v376-programmation.js'});
  return {ctx,X:ctx.__x,P:ctx.MHProgrammation,H,out,ls,saves:()=>ctx.__saves||0};
}
const J='2026-10-17',VEILLE='2026-10-16';
const C=d=>JSON.parse(JSON.stringify(d));

console.log('Journée programmable (libre)');
t('Repos vide, Travail ou Nuit sans heure (même avec pause prévue ou note) : programmable',()=>{const {P}=load({});
  for(const d of [undefined,{t:'REPOS',p:[]},{t:'T',p:[]},{t:'NUIT',p:[]},{t:'T',p:[{d:'12:00',f:'12:30'}],note:'Samu'}])assert.ok(P.libre(d),JSON.stringify(d))});
t('heure réelle, service en cours, absence, repos noté : jamais programmable',()=>{const {P}=load({});
  for(const d of [{t:'T',deb:'08:00',p:[]},{t:'T',fin:'12:00',p:[]},{t:'T',running:true,startEpoch:1,p:[]},{t:'CP',p:[]},{t:'MAL',p:[]},{t:'RC',p:[]},{t:'FORMATION',p:[]},{t:'REPOS',p:[],note:'Repos posé'},{t:'REPOS',p:[{d:'12:00',f:'12:30'}]}])assert.ok(!P.libre(d),JSON.stringify(d))});

console.log('Début');
t('veille 20:00, Travail sans heure, Début 07:00 : programmé, aucune heure réelle',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(VEILLE+' 20:00');
  assert.equal(L.P.saisie(J,'deb','07:00'),true);const d=L.X.DB.days[J];assert.equal(d.deb,undefined);assert.equal(d.prog.etat,'programme');assert.equal(d.prog.deb,'07:00');assert.equal(d.prog.type,'T');assert.equal(L.X.cd(J).tte,0)});
t('Nuit sans heure : type Nuit conservé dans la programmation',()=>{const L=load({[J]:{t:'NUIT',p:[]}});L.H.at(J+' 18:00');assert.ok(L.P.saisie(J,'deb','22:00'));assert.equal(L.X.DB.days[J].prog.type,'NUIT')});
t('Début passé (07:05 → 07:00) : non pris en charge, la saisie réelle s’applique',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(J+' 07:05');assert.equal(L.P.saisie(J,'deb','07:00'),false);assert.ok(!L.X.DB.days[J].prog)});
t('Début à venir sur une journée déjà saisie ou une absence : non pris en charge, rien modifié',()=>{const L=load({[J]:{t:'T',deb:'08:00',fin:'12:00',p:[]},'2026-10-18':{t:'CP',p:[]}});L.H.at(VEILLE+' 20:00');
  const avant=C(L.X.DB.days);assert.equal(L.P.saisie(J,'deb','09:00'),false);assert.equal(L.P.saisie('2026-10-18','deb','07:00'),false);assert.deepEqual(C(L.X.DB.days),avant)});
t('modification 07:00 → 07:30 : une seule programmation, déplacée ; même jour, même type',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(VEILLE+' 20:00');L.P.saisie(J,'deb','07:00');L.P.saisie(J,'deb','07:30');
  const d=L.X.DB.days[J];assert.equal(d.prog.deb,'07:30');assert.equal(Object.keys(L.X.DB.days).length,1);L.H.at(J+' 07:10');L.P.rapprocher();assert.ok(!d.running);L.H.at(J+' 07:31');L.P.rapprocher();assert.ok(d.running);assert.equal(d.deb,'07:30')});
t('Début effacé : programmation annulée, rien ne démarre',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(VEILLE+' 20:00');L.P.saisie(J,'deb','07:00');assert.equal(L.P.saisie(J,'deb',''),true);
  assert.ok(!L.X.DB.days[J].prog);L.H.at(J+' 08:00');L.P.rapprocher();assert.ok(!L.X.DB.days[J].running)});
t('Début ramené dans le passé sur une programmation : programmation retirée, saisie réelle normale',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(J+' 06:00');L.P.saisie(J,'deb','07:00');L.H.at(J+' 06:40');
  assert.equal(L.P.saisie(J,'deb','06:30'),false);assert.ok(!L.X.DB.days[J].prog)});
t('service démarré : le début n’est jamais réécrit par la programmation',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(J+' 06:00');L.P.saisie(J,'deb','07:00');L.H.at(J+' 07:05');L.P.rapprocher();
  assert.equal(L.P.saisie(J,'deb','07:10'),false);assert.equal(L.X.DB.days[J].prog.deb,'07:00')});

console.log('Démarrage, TTE, idempotence');
t('07:00 démarrage, 07:01 TTE = 1 min, rapprochements répétés sans effet',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(VEILLE+' 20:00');L.P.saisie(J,'deb','07:00');
  L.H.at(J+' 06:59');L.P.rapprocher();assert.ok(!L.X.DB.days[J].running);L.H.at(J+' 07:00');const r=L.P.rapprocher();assert.deepEqual([...r.demarres],[J]);
  L.H.at(J+' 07:01');const s0=L.saves();const avant=C(L.X.DB.days[J]);for(let i=0;i<5;i++)L.P.rapprocher();assert.equal(L.saves(),s0,'aucun enregistrement');assert.deepEqual(C(L.X.DB.days[J]),avant);
  assert.equal(L.X.cd(J).tte,1)});
t('déclenchement manqué : rapprochement à 09:30, début 07:00 conservé, TTE 2h30',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(VEILLE+' 20:00');L.P.saisie(J,'deb','07:00');L.H.at(J+' 09:30');L.P.rapprocher();
  assert.equal(L.X.DB.days[J].deb,'07:00');assert.equal(L.X.cd(J).tte,150)});
t('pause terminée déduite ; pause en cours (sans fin) non déduite tant qu’elle n’est pas terminée',()=>{const L=load({[J]:{t:'T',p:[{d:'09:00',f:'09:20'},{d:'10:00',f:''}]}});L.H.at(VEILLE+' 20:00');L.P.saisie(J,'deb','07:00');
  L.H.at(J+' 10:10');L.P.rapprocher();const r=L.X.cd(J);assert.equal(r.amp,190);assert.equal(r.pz,20);assert.equal(r.tte,170)});

console.log('Fin');
t('fin saisie avant le démarrage : clôture programmée (aucune fin réelle écrite), clôture à l’heure, pause déduite',()=>{const L=load({[J]:{t:'T',p:[{d:'12:00',f:'12:30'}]}});L.H.at(VEILLE+' 20:00');L.P.saisie(J,'deb','07:00');
  assert.ok(L.P.saisie(J,'fin','15:00'));const d=L.X.DB.days[J];assert.equal(d.fin,undefined);assert.equal(d.prog.fin,'15:00');L.H.at(J+' 15:00');L.P.rapprocher();
  assert.equal(d.fin,'15:00');assert.ok(!d.running);assert.equal(d.prog.cloture,'automatique');assert.equal(L.X.cd(J).tte,450)});
t('fin à venir saisie pendant le service : clôture programmée ; fin effacée : plus de clôture automatique',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(J+' 06:00');L.P.saisie(J,'deb','07:00');L.H.at(J+' 07:01');L.P.rapprocher();
  assert.ok(L.P.saisie(J,'fin','09:00'));assert.equal(L.X.DB.days[J].prog.fin,'09:00');assert.ok(L.P.saisie(J,'fin',''));assert.equal(L.X.DB.days[J].prog.fin,null);L.H.at(J+' 23:00');L.P.rapprocher();assert.ok(L.X.DB.days[J].running)});
t('fin passée saisie pendant le service : non prise en charge (arrêt manuel) ; au rapprochement : clôture manuelle, compteur arrêté',()=>{const L=load({[J]:{t:'T',p:[]}});L.H.at(J+' 06:00');L.P.saisie(J,'deb','07:00');L.H.at(J+' 08:00');L.P.rapprocher();
  assert.equal(L.P.saisie(J,'fin','07:45'),false);const d=L.X.DB.days[J];d.fin='07:45';L.P.rapprocher();assert.equal(d.prog.cloture,'manuelle');assert.ok(!d.running);assert.equal(d.startEpoch,0);assert.equal(L.X.cd(J).tte,45)});
t('nuit 22:00 → 06:00 : clôture le lendemain, rattachée au jour de début, TTE 8h00',()=>{const L=load({[J]:{t:'NUIT',p:[]}});L.H.at(J+' 18:00');L.P.saisie(J,'deb','22:00');L.P.saisie(J,'fin','06:00');
  L.H.at('2026-10-18 05:59');L.P.rapprocher();assert.ok(L.X.DB.days[J].running);L.H.at('2026-10-18 06:00');L.P.rapprocher();const d=L.X.DB.days[J];assert.equal(d.fin,'06:00');assert.equal(L.X.cd(J).tte,480);assert.ok(!L.X.DB.days['2026-10-18'])});

console.log('Non-régression');
t('journées de référence 24/08 → 20/09/2026 : TTE 167h55, amplitude 173h25 inchangés avec le module chargé',()=>{const L=load(fx.days);L.H.at('2026-10-16 10:00');L.P.rapprocher();
  const G=L.X.calcPer('2026-08-24',2).G;assert.equal(L.X.F(G.tte),'167h55');assert.equal(L.X.F(G.amp),'173h25')});
console.log(fails?`\n${fails} échec(s)`:'\nTests V37.6.0-E (programmation par la saisie, unitaires) : OK');process.exit(fails?1:0);
