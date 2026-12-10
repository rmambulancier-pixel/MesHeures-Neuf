#!/usr/bin/env node
/*
 * V39.2.0 : conformité aux textes du transport sanitaire (vérifiés le 10/12/2026). Moteur chargé dans une VM, journées
 * fictives.
 *  - accord du 16/06/2016, art. 5 : pause déduite seulement si ≥ 20 min en continu ; plafond 1h30 lun.–sam. de jour
 *    (réglage pauseMax, 2h00 par accord d'entreprise), 2h00 dimanche, nuit, férié ;
 *  - CCN annexe I, art. 7 quater : dimanche de 0 h à 24 h sauf 0 h → 1 h 30 de la veille, non cumul avec le férié coché
 *    (sauf 1er mai), un dimanche compté une fois ;
 *  - C. transports D3312-7 : décompte des HS sur deux semaines seulement avec 3 jours de repos et aucune semaine > 48 h ;
 *  - D3312-6, art. 7 B, art. 8 (contingent), protocole art. 12 (casse-croûte), prime dimanche, SMIC au 01/12/2026 ;
 *  - référence 24/08 → 20/09/2026 inchangée (aucune pause courte ni au-delà du plafond dans le relevé de référence).
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web/scripts');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const clone=o=>JSON.parse(JSON.stringify(o));

function load(days,s,now){
  const win={};
  const doc={readyState:'complete',getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({style:{}}),dispatchEvent(){},addEventListener(){},head:{appendChild(){}}};
  const RealDate=Date,fixe=now?new RealDate(now).getTime():null;
  const D=fixe==null?RealDate:class extends RealDate{constructor(...a){if(a.length)super(...a);else super(fixe)}static now(){return fixe}};
  const ctx={window:win,document:doc,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},CustomEvent:function(){},console:{...console,info(){}},
    setTimeout:()=>0,Date:D,Math,JSON,Object,Array,Map,Number,String,Promise,Intl,RegExp,Set,Error};
  ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+
    ';DB.s={...DEF,...'+JSON.stringify(s||fx.s)+'};DB.days='+JSON.stringify(days||{})+';mhNormalizeMealSettings();mhMigrateLegacyMealChoices();'+
    'function save(){MH30DataEngine.invalidate("save")}function mhRefresh(){}'+
    ';globalThis.__x={get DB(){return DB},cd,calcPer,brutOf,F,Q:mhQuatorzaine};',ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-legal.js'),'utf8'),ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-v39-conformite.js'),'utf8'),ctx);
  return {X:ctx.__x,win,ctx};
}
const T=(deb,fin,p,extra)=>Object.assign({t:'T',deb,fin,p:p||[]},extra||{});
const pz=(d,f)=>({d,f});

console.log('1. Pauses (accord du 16/06/2016, art. 5)');
{const S={...fx.s,min:false,pauseMax:90};
 const {X}=load({
   '2026-11-04':T('08:00','16:00',[pz('12:00','12:15')]),                 // mercredi, 15 min
   '2026-11-05':T('08:00','16:00',[pz('12:00','12:20')]),                 // jeudi, 20 min
   '2026-11-06':T('08:00','18:00',[pz('10:00','10:45'),pz('12:00','13:00')]), // vendredi, 1h45
   '2026-11-08':T('08:00','18:00',[pz('10:00','10:45'),pz('12:00','13:00')]), // dimanche, 1h45
   '2026-11-15':T('08:00','19:00',[pz('10:00','11:00'),pz('12:00','13:30')]), // dimanche, 2h30
   '2026-11-11':T('08:00','18:00',[pz('10:00','10:45'),pz('12:00','13:00')],{fer:true}), // 11 novembre coché
   '2026-11-12':T('20:00','06:00',[pz('23:00','23:45'),pz('02:00','03:00')]), // nuit, 1h45
   '2026-11-13':T('08:00','16:00',[pz('12:00','12:10'),pz('12:10','12:30')]) // deux pauses accolées = 30 min continues
 },S);
 const cd=k=>X.cd(k);
 t('15 min : non déduite, comptée en travail effectif, alerte',()=>{const r=cd('2026-11-04');assert.equal(r.pz,0);assert.equal(r.tte,480);assert.ok(r.al.some(a=>/moins de 20 min en continu/.test(a.m)))});
 t('20 min : déduite',()=>{const r=cd('2026-11-05');assert.equal(r.pz,20);assert.equal(r.tte,460)});
 t('vendredi 1h45 : plafond 1h30',()=>{const r=cd('2026-11-06');assert.equal(r.pz,90);assert.equal(r.tte,600-90);assert.ok(r.al.some(a=>/seules 1h30 sont déduites/.test(a.m)))});
 t('dimanche 1h45 : sous le plafond de 2h00, tout déduit',()=>{const r=cd('2026-11-08');assert.equal(r.pz,105)});
 t('dimanche 2h30 : plafond 2h00',()=>{const r=cd('2026-11-15');assert.equal(r.pz,120);assert.equal(r.tte,660-120)});
 t('férié coché 1h45 : plafond 2h00',()=>assert.equal(cd('2026-11-11').pz,105));
 t('service de nuit 1h45 : plafond 2h00',()=>assert.equal(cd('2026-11-12').pz,105));
 t('pauses accolées : 30 min continues, déduites',()=>assert.equal(cd('2026-11-13').pz,30));
 const {X:X2}=load({'2026-11-06':T('08:00','18:00',[pz('10:00','10:45'),pz('12:00','13:00')])},{...S,pauseMax:120});
 t('accord d’entreprise (pauseMax 120) : 1h45 déduite un vendredi',()=>assert.equal(X2.cd('2026-11-06').pz,105));
 const {X:X3}=load({'2026-11-06':T('08:00','18:00',[pz('10:00','10:45'),pz('12:00','13:00')])},{...S,pauseMax:300});
 t('pauseMax hors bornes (300) : 1h30',()=>assert.equal(X3.cd('2026-11-06').pz,90));
}

console.log('2. Dimanche (CCN annexe I, art. 7 quater)');
{const S={...fx.s,min:false,dimPrime:23.9};
 const {X}=load({
   '2026-11-07':T('18:00','02:00'),                        // samedi → dimanche 2 h : dimanche dû
   '2026-11-14':T('18:00','01:00'),                        // samedi → dimanche 1 h : non
   '2026-11-21':T('18:00','01:30'),                        // pile 1 h 30 : non
   '2026-11-22':T('08:00','12:00'),                        // dimanche travaillé
   '2026-11-28':T('18:00','03:00'),'2026-11-29':T('09:00','12:00') // même dimanche deux fois
 },S);
 t('samedi → dimanche au-delà de 1 h 30 : dimanche dû (date du dimanche)',()=>{const r=X.cd('2026-11-07');assert.equal(r.dim,1);assert.equal(r.dimJour,'2026-11-08')});
 t('samedi → dimanche jusqu’à 1 h 30 : rien',()=>{assert.equal(X.cd('2026-11-14').dim,0);assert.equal(X.cd('2026-11-21').dim,0)});
 t('dimanche compté une seule fois sur la période',()=>{const G=X.calcPer('2026-11-16',1).G;assert.equal(G.dim,2);assert.deepEqual(G.dimJ,['2026-11-22','2026-11-29'])});
 const {X:Y}=load({'2026-11-01':T('08:00','16:00',[],{fer:true}),'2026-05-01':T('08:00','16:00',[],{fer:true}),'2026-03-01':T('08:00','16:00')},S);
 t('Toussaint un dimanche, férié coché : pas d’indemnité dimanche en plus (non-cumul)',()=>{const r=Y.cd('2026-11-01');assert.equal(r.dim,0);assert.equal(r.fer,480)});
 t('1er mai… un vendredi en 2026 : pas un dimanche',()=>assert.equal(Y.cd('2026-05-01').dim,0));
 const {X:Z}=load({'2033-05-01':T('08:00','16:00',[],{fer:true})},S);
 t('1er mai un dimanche (2033), férié coché : indemnité dimanche ET majoration (cumul permis)',()=>{const r=Z.cd('2033-05-01');assert.equal(r.dim,1);assert.equal(r.fer,480)});
}

console.log('3. Référence 24/08 → 20/09/2026 inchangée');
{const {X}=load(clone(fx.days),fx.s);const G=X.calcPer('2026-08-24',2).G,Q=X.calcPer('2026-08-24',2).Q;
 t('amplitude 173h25, TTE 167h55, IDAJ 0h45',()=>{assert.equal(X.F(G.amp),'173h25');assert.equal(X.F(G.tte),'167h55');assert.equal(X.F(G.idaj),'0h45')});
 t('Q1 HS 25 % 16h00, HS 50 % 26h35 ; Q2 16h00 / 4h20',()=>{assert.equal(X.F(Q[0].h25),'16h00');assert.equal(X.F(Q[0].h50),'26h35');assert.equal(X.F(Q[1].h25),'16h00');assert.equal(X.F(Q[1].h50),'4h20')});
}

console.log('4. Décompte sur deux semaines (C. transports, art. D3312-7)');
{const S={...fx.s,min:false,taux:14,base:35,pl:16,anchor:'2025-05-19'};
 /* quatorzaine du 02/11/2026 : semaine 1 = 5 × 10 h = 50 h (> 48 h), semaine 2 = 3 × 9 h = 27 h ; 6 jours de repos */
 const d={};['02','03','04','05','06'].forEach(j=>d['2026-11-'+j]=T('07:00','17:00'));['09','10','11'].forEach(j=>d['2026-11-'+j]=T('08:00','17:00'));
 ['07','08','12','13','14','15'].forEach(j=>d['2026-11-'+j]={t:'REPOS'});
 const {X,win}=load(d,S,'2026-12-10T10:00:00');const C=win.MHConformite;
 const q=C.quatorzaine('2026-11-02');
 t('semaine de 50 h : décompte sur deux semaines non permis',()=>{assert.equal(q.ok,false);assert.deepEqual(q.plus48,['2026-11-02']);assert.equal(q.repos,6)});
 t('quatorzaine : 77 h → 7 h à 25 % ; par semaine : 15 h → 8 h à 25 % + 7 h à 50 %',()=>{assert.equal(q.quatorzaine.h25,420);assert.equal(q.quatorzaine.h50,0);assert.equal(q.semaine.h25,480);assert.equal(q.semaine.h50,420)});
 t('écart chiffré : (8×1,25 + 7×1,5 − 7×1,25) × 14 € = 164,50 €',()=>assert.equal(q.ecartEur,164.5));
 const c=C.controles({debut:'2026-11-02',fin:'2026-11-15'}).filter(x=>x.code==='QUATORZAINE');
 t('contrôle : un point « HS à recalculer par semaine », 164,50 €',()=>{assert.equal(c.length,1);assert.equal(c[0].euros,164.5);assert.match(c[0].detail,/semaine de plus de 48 h/)});
 /* deux semaines de 40 h, 3 jours de repos : décompte permis */
 const e={};['02','03','04','05','09','10','11','12'].forEach(j=>e['2026-11-'+j]=T('07:00','17:00'));
 ['06','07','08','13','14','15'].forEach(j=>e['2026-11-'+j]={t:'REPOS'});
 const {win:w2}=load(e,S,'2026-12-10T10:00:00');
 t('deux semaines de 40 h avec 6 jours de repos : décompte sur deux semaines permis',()=>assert.equal(w2.MHConformite.quatorzaine('2026-11-02').ok,true));
 /* 12 jours travaillés de 6 h : 2 jours de repos seulement, pas de semaine > 48 h, aucun écart */
 const f={};for(let i=0;i<14;i++){const k=X.Q.between?null:null;void k}
 const jours=['02','03','04','05','06','07','09','10','11','12','13','14'];jours.forEach(j=>f['2026-11-'+j]=T('08:00','14:00'));f['2026-11-08']={t:'REPOS'};f['2026-11-15']={t:'REPOS'};
 const {win:w3}=load(f,S,'2026-12-10T10:00:00');const q3=w3.MHConformite.quatorzaine('2026-11-02');
 t('2 jours de repos : non permis ; sans écart d’argent, pas de point dans Vérifications',()=>{assert.equal(q3.ok,false);assert.equal(q3.repos,2);
   assert.equal(w3.MHConformite.controles({debut:'2026-11-02',fin:'2026-11-15'}).filter(x=>x.code==='QUATORZAINE').length,0)});
}

console.log('5. Autres contrôles');
{const S={...fx.s,min:false,taux:14,dimPrime:20};
 const d={};for(let i=0;i<7;i++){const k='2026-11-'+String(2+i).padStart(2,'0');d[k]=T('08:00','15:00')}   // 7 jours de suite
 ['09','10','11'].forEach(j=>d['2026-11-'+j]=T('07:00','18:00'));                                         // 3 × 11 h la même semaine
 d['2026-11-20']=T('21:00','05:00');                                                                      // casse-croûte
 d['2026-11-14']=T('08:00','12:00');d['2026-11-28']=T('08:00','12:00');                                       // aucun week-end libre en novembre
 const {win}=load(d,S,'2026-12-10T10:00:00');const C=win.MHConformite;
 const c=C.controles({debut:'2026-11-02',fin:'2026-11-30'}),codes=c.map(x=>x.code);
 t('7 jours travaillés dans la semaine : repos hebdomadaire',()=>{const r=c.find(x=>x.code==='REPOS_HEBDO');assert.ok(r);assert.match(r.detail,/7 jours travaillés/)});
 t('3 journées de plus de 10 h la même semaine',()=>assert.ok(c.some(x=>x.code==='TTE_FREQ'&&/3 journées/.test(x.detail))));
 t('travail de nuit 21 h → 5 h sans panier : casse-croûte 7,76 €',()=>{const k=c.find(x=>x.code==='CASSE_CROUTE');assert.ok(k);assert.equal(k.jour,'2026-11-20');assert.match(k.detail,/7,76/)});
 t('prime dimanche 20 € < 23,90 € : écart 3,90 € par dimanche travaillé, bouton « Appliquer »',()=>{const k=c.find(x=>x.code==='DIMANCHE');assert.ok(k);assert.equal(k.euros,3.9);assert.match(k.action.js,/appliquerDimanche/)});
 t('novembre : moins de 2 week-ends libres',()=>assert.ok(codes.includes('WEEKENDS')));
 const {win:w2}=load({},{...S,taux:12.4},'2026-12-10T10:00:00');
 t('taux 12,40 € < SMIC 12,51 € (01/12/2026)',()=>assert.ok(w2.MHConformite.controles().some(x=>x.code==='SMIC')));
}

console.log('6. Référentiel (MH_LEGAL)');
{const {win}=load({},fx.s);const L=win.MH_LEGAL.rules;
 t('SMIC 12,51 € au 01/12/2026 (décret n° 2026-1082)',()=>{assert.equal(L.smic.value,12.51);assert.equal(L.smic.depuis,'2026-12-01');assert.match(L.smic.source,/2026-1082/)});
 t('repas : IR 15,70, IRU 9,69, casse-croûte 7,76, spéciale 4,38 au 01/03/2026 (avenant n° 82)',()=>{assert.deepEqual([L.repas.ir,L.repas.iru,L.repas.casseCroute,L.repas.speciale,L.repas.depuis],[15.7,9.69,7.76,4.38,'2026-03-01'])});
 t('pauses, quatorzaine, contingent, IDAJ, dimanche, classifications présents avec leur source',()=>{
   ['pauseMin','pauseCap','quatorzaine','contingent','idaj','dimanche','classifications','weeklyRest','tteFreq'].forEach(k=>assert.ok(L[k]&&L[k].source,k));
   assert.equal(L.contingent.value,480);assert.equal(L.idaj.taux,1);assert.match(L.classifications.methode,/12 février 2026/)});
 t('carte : 16 règles, dont « aucune nouvelle grille » pour les classifications',()=>{const r=win.MHConformite.regles();assert.equal(r.length,16);assert.ok(r.some(x=>/aucune nouvelle grille/.test(x[1])))});
}
console.log(fails?`\n${fails} échec(s)`:'\nTests V39.2.0 (conformité) : OK');process.exit(fails?1:0);
