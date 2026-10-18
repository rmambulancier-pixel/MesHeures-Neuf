#!/usr/bin/env node
/*
 * V37.6.0 (lot 1) — Services programmés : stockage, rapprochement, non-régression (tests Node, scripts réels en contexte vm).
 * Lancer : node tests/v376-programmation.test.js
 *
 * Règles vérifiées (décisions du 12/10/2026) :
 *  - une programmation (DB.days[k].prog) ne compte nulle part tant qu'elle n'est pas appliquée (TTE, HS, contrôles) ;
 *  - à l'heure de début : journée réelle t/deb/running avec l'heure PROGRAMMÉE ; à l'heure de fin : clôture avec l'heure programmée ;
 *  - réveil tardif : l'application ouverte plus tard reconstitue le service depuis les heures programmées ;
 *  - sans fin programmée : le service reste ouvert jusqu'à un arrêt manuel (aucune clôture à 14 h) ;
 *  - idempotence : rejouer le rapprochement ne change rien ; aucun doublon, aucune double comptabilisation ;
 *  - une journée réellement saisie n'est jamais écrasée (conflit signalé) ; arrêt manuel respecté ;
 *  - annulation avant début : aucune journée réelle ; après début : service conservé, correction explicite ;
 *  - service de nuit rattaché à sa date de début ;
 *  - pauses, panier, note jamais modifiés ; sauvegardes : export, import, anciens fichiers.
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
const J='2026-10-13',VEILLE='2026-10-12';
const day=(L,k)=>L.X.DB.days[k];
const F=(L,m)=>L.X.F(m);

console.log('Programmer une journée future');
t('module chargé, API attendue',()=>{const L=load();['programmer','annuler','detacher','rapprocher','etat','service','prochaineEcheance'].forEach(f=>assert.equal(typeof L.P[f],'function',f))});
t('programmer 07:00 → 15:00 le 13/10 depuis le 12/10 22:00 : stocké, et rien ne compte encore',()=>{
  const L=load(fx.days);const avant=JSON.stringify(L.X.calcPer('2026-10-05',1).G);
  const r=L.P.programmer(J,{deb:'07:00',fin:'15:00',type:'T'});assert.ok(r.ok,r.erreur);
  const d=day(L,J);assert.deepEqual([d.prog.deb,d.prog.fin,d.prog.type,d.prog.etat],['07:00','15:00','T','programme']);
  assert.ok(!d.deb&&!d.fin&&!d.running&&(d.t==null||d.t==='REPOS'),'aucune journée réelle');
  const r0=L.X.cd(J);assert.equal(r0.tte,0);assert.equal(r0.trav,0);assert.equal(JSON.stringify(L.X.calcPer('2026-10-05',1).G),avant,'quatorzaine inchangée');
  assert.equal(L.P.etat(J).statut,'programme')});
t('refus : heure invalide, début = fin, début déjà passé, journée déjà saisie',()=>{
  const L=load({'2026-10-14':{t:'CP',p:[]}});
  assert.ok(!L.P.programmer(J,{deb:'7h',fin:'15:00'}).ok);assert.ok(!L.P.programmer(J,{deb:'07:00',fin:'07:00'}).ok);
  assert.ok(!L.P.programmer('2026-10-12',{deb:'21:00',fin:'23:00'}).ok,'début passé (12/10 22:00)');
  const c=L.P.programmer('2026-10-14',{deb:'07:00',fin:'15:00'});assert.ok(!c.ok&&/saisie/.test(c.erreur),c.erreur);assert.equal(day(L,'2026-10-14').t,'CP');assert.ok(!day(L,'2026-10-14').prog)});
t('aujourd’hui avec un début encore à venir : accepté',()=>{const L=load();L.H.at('2026-10-12 21:00');assert.ok(L.P.programmer('2026-10-12',{deb:'22:00',fin:'23:30'}).ok)});

console.log('Démarrage automatique');
t('06:59 : rien ; 07:00 : service démarré à 07:00 ; 07:01 : TTE 0h01',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00',type:'T'});
  L.H.at(J+' 06:59');let r=L.P.rapprocher();assert.equal(r.demarres.length,0);assert.ok(!day(L,J).running);
  L.H.at(J+' 07:00');r=L.P.rapprocher();assert.deepEqual(r.demarres,[J]);
  const d=day(L,J);assert.deepEqual([d.t,d.deb,d.fin||null,d.running],['T','07:00',null,true]);
  assert.equal(d.startEpoch,new L.H.D(J+'T07:00:00').getTime());assert.equal(d.prog.etat,'demarre');
  L.H.at(J+' 07:01');L.X.DB&&L.ctx.MH30DataEngine.invalidate('t');assert.equal(F(L,L.X.cd(J).tte),'0h01')});
t('réveil tardif (application ouverte à 09:00) : début reconstitué à 07:00, TTE 2h00',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 09:00');L.P.rapprocher();
  assert.equal(day(L,J).deb,'07:00');assert.equal(F(L,L.X.cd(J).tte),'2h00')});
t('idempotence : rapprocher trois fois ne change rien et n’enregistre qu’une fois',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 07:30');
  L.P.rapprocher();const a=JSON.stringify(L.X.DB.days),s=L.saves();L.P.rapprocher();L.P.rapprocher();
  assert.equal(JSON.stringify(L.X.DB.days),a);assert.equal(L.saves(),s,'aucun enregistrement superflu');assert.equal(Object.keys(L.X.DB.days).length,1,'aucun doublon de journée')});

console.log('Arrêt automatique');
t('15:00 : clôture à l’heure programmée ; TTE 8h00 (sans pause)',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 07:00');L.P.rapprocher();
  L.H.at(J+' 15:00');const r=L.P.rapprocher();assert.deepEqual(r.clotures,[J]);
  const d=day(L,J);assert.deepEqual([d.deb,d.fin,d.running],['07:00','15:00',false]);assert.equal(d.prog.etat,'cloture');assert.equal(F(L,L.X.cd(J).tte),'8h00')});
t('application rouverte après la fin (16:30) : journée complète créée directement, une seule fois',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 16:30');const r=L.P.rapprocher();
  assert.deepEqual(r.demarres,[J]);assert.deepEqual(r.clotures,[J]);const d=day(L,J);assert.deepEqual([d.deb,d.fin,d.running],['07:00','15:00',false]);
  const a=JSON.stringify(L.X.DB.days);L.P.rapprocher();assert.equal(JSON.stringify(L.X.DB.days),a)});
t('sans fin programmée : service toujours ouvert à 23:00 (aucune clôture automatique)',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:''});L.H.at(J+' 23:00');L.P.rapprocher();
  const d=day(L,J);assert.equal(d.running,true);assert.ok(!d.fin);assert.equal(d.prog.etat,'demarre')});
t('pauses, panier et note ajoutés pendant le service : conservés après la clôture automatique',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 07:00');L.P.rapprocher();
  const d=day(L,J);d.p.push({d:'12:00',f:'12:30'});d.panier='EXT';d.mealV=3;d.note='Garde';
  L.H.at(J+' 15:05');L.P.rapprocher();assert.deepEqual(d.p,[{d:'12:00',f:'12:30'}]);assert.equal(d.panier,'EXT');assert.equal(d.note,'Garde');
  L.ctx.MH30DataEngine.invalidate('t');const r=L.X.cd(J);assert.equal(F(L,r.tte),'7h30');assert.equal(r.ir,1)});
t('arrêt manuel avant la fin : respecté, jamais réécrit à 15:00',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 07:00');L.P.rapprocher();
  const d=day(L,J);d.fin='12:10';d.running=false;d.startEpoch=0;           /* = Live.stop() / saisie de la fin */
  L.H.at(J+' 15:00');const r=L.P.rapprocher();assert.equal(r.clotures.length,0);assert.equal(d.fin,'12:10');assert.equal(d.prog.etat,'cloture');assert.equal(d.prog.cloture,'manuelle')});

console.log('Modification et annulation');
t('modifier avant le début : nouvelles heures appliquées',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});assert.ok(L.P.programmer(J,{deb:'08:30',fin:'16:00'}).ok);
  L.H.at(J+' 08:00');L.P.rapprocher();assert.ok(!day(L,J).running);L.H.at(J+' 08:30');L.P.rapprocher();assert.equal(day(L,J).deb,'08:30')});
t('annuler avant le début : aucune journée réelle, journée créée pour la programmation retirée',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});assert.ok(L.P.annuler(J).ok);assert.equal(day(L,J),undefined);
  L.H.at(J+' 16:00');L.P.rapprocher();assert.equal(day(L,J),undefined)});
t('annuler sur un « Repos » vide existant : la journée vide reste vide, sans programmation',()=>{
  const L=load({[J]:{t:'REPOS',p:[]}});L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.P.annuler(J);assert.deepEqual(day(L,J),{t:'REPOS',p:[]})});
t('annuler après le début : refusé ; « détacher » garde le service et ses heures, sans clôture automatique',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 07:00');L.P.rapprocher();
  const a=L.P.annuler(J);assert.ok(!a.ok&&/démarré/.test(a.erreur),a.erreur);assert.equal(day(L,J).running,true);
  assert.ok(L.P.detacher(J).ok);L.H.at(J+' 15:30');L.P.rapprocher();const d=day(L,J);assert.equal(d.running,true);assert.equal(d.deb,'07:00');assert.ok(!d.fin);assert.equal(d.prog.etat,'annule')});
t('modifier la fin après le début : la clôture suit la nouvelle heure ; le début n’est plus modifiable',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.H.at(J+' 07:00');L.P.rapprocher();
  assert.ok(!L.P.programmer(J,{deb:'06:00',fin:'15:00'}).ok,'début déjà appliqué');assert.ok(L.P.programmer(J,{deb:'07:00',fin:'16:00'}).ok);
  L.H.at(J+' 15:30');L.P.rapprocher();assert.equal(day(L,J).running,true);L.H.at(J+' 16:00');L.P.rapprocher();assert.equal(day(L,J).fin,'16:00')});

console.log('Journées réellement saisies et conflits');
[['congé',{t:'CP',p:[]}],['repos noté',{t:'REPOS',p:[],note:'Repos posé'}],['travail saisi',{t:'T',deb:'09:00',fin:'17:00',p:[]}],['maladie',{t:'MAL',p:[]}]].forEach(([n,reel])=>
  t('journée réelle ('+n+') saisie après la programmation : jamais écrasée, conflit signalé',()=>{
    const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});const prog=day(L,J).prog;L.X.DB.days[J]={...reel,prog};
    const avant=JSON.stringify({...reel});L.H.at(J+' 16:00');const r=L.P.rapprocher();assert.deepEqual(r.conflits,[J]);
    const d=day(L,J),{prog:p2,...reste}=d;assert.equal(JSON.stringify(reste),avant);assert.equal(p2.etat,'conflit')}));

console.log('Service de nuit');
t('20:00 → 04:00 (NUIT) : rattaché au 13/10, clôturé le 14/10 à 04:00, aucune journée créée le 14/10',()=>{
  const L=load();L.P.programmer(J,{deb:'20:00',fin:'04:00',type:'NUIT'});L.H.at(J+' 23:30');L.P.rapprocher();assert.equal(day(L,J).running,true);
  L.H.at('2026-10-14 00:30');L.P.rapprocher();assert.equal(day(L,J).running,true,'toujours en cours après minuit');
  L.ctx.MH30DataEngine.invalidate('t');assert.equal(F(L,L.X.cd(J).amp),'4h30','amplitude en cours après minuit');
  L.H.at('2026-10-14 04:00');L.P.rapprocher();const d=day(L,J);assert.deepEqual([d.t,d.deb,d.fin,d.running],['NUIT','20:00','04:00',false]);
  L.ctx.MH30DataEngine.invalidate('t');const r=L.X.cd(J);assert.equal(F(L,r.amp),'8h00');assert.ok(r.nuit>0);assert.equal(day(L,'2026-10-14'),undefined)});

console.log('Comptabilisation unique (heures supplémentaires)');
t('quatorzaine : avant le début rien ; après la clôture le TTE compte une seule fois',()=>{
  const days={};for(let i=0;i<8;i++){const k=new Date(Date.parse('2026-10-05T12:00:00Z')+i*864e5).toISOString().slice(0,10);days[k]={t:'T',deb:'06:00',fin:'17:00',p:[{d:'12:00',f:'12:30'}]}}
  const L=load(days);const Q=()=>{L.ctx.MH30DataEngine.invalidate('t');return L.X.calcPer('2026-10-05',1).Q[0]};const q0=Q();
  L.P.programmer(J,{deb:'07:00',fin:'15:00'});assert.equal(Q().tte,q0.tte,'programmation seule : aucun effet');
  L.H.at(J+' 15:00');L.P.rapprocher();L.P.rapprocher();const q1=Q();assert.equal(q1.tte,q0.tte+480);assert.equal(q1.h25+q1.h50+q1.nor,q1.seuil)});

console.log('Sauvegardes');
t('export JSON : la programmation est incluse ; import : restaurée telle quelle',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});L.ctx.mhV30Export();const f=JSON.parse(L.out.files.pop().text);
  assert.equal(f.data.days[J].prog.deb,'07:00');
  const M=load();M.ctx.mhV30Import({files:[{__text:JSON.stringify(f)}],value:'x'});assert.ok(/Import réussi/.test(M.out.alerts.pop()));
  assert.deepEqual(day(M,J).prog,day(L,J).prog);assert.equal(M.P.etat(J).statut,'programme')});
t('ancienne sauvegarde sans programmation : importée sans changement',()=>{
  const M=load();M.ctx.mhV30Import({files:[{__text:JSON.stringify({format:'MesHeures Backup',version:'37.4.1',data:{s:fx.s,days:fx.days}})}],value:'x'});
  assert.ok(/Import réussi/.test(M.out.alerts.pop()));assert.ok(Object.values(M.X.DB.days).every(d=>!d.prog))});

console.log('Lecture pour le pilotage');
t('service(k) : programmé = un service futur à durée inconnue (jamais l’amplitude comme TTE) ; rien une fois appliqué',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});const s=L.P.service(J);assert.equal(s.src,'programme');assert.equal(s.tte,0);assert.equal(s.deb,'07:00');
  L.H.at(J+' 07:00');L.P.rapprocher();assert.equal(L.P.service(J),null,'appliqué : la journée réelle prend le relais')});
t('prochaineEcheance : prochain début ou prochaine fin à venir',()=>{
  const L=load();L.P.programmer(J,{deb:'07:00',fin:'15:00'});assert.equal(L.P.prochaineEcheance(),new L.H.D(J+'T07:00:00').getTime());
  L.H.at(J+' 07:00');L.P.rapprocher();assert.equal(L.P.prochaineEcheance(),new L.H.D(J+'T15:00:00').getTime());
  L.H.at(J+' 15:00');L.P.rapprocher();assert.equal(L.P.prochaineEcheance(),null)});

console.log(fails?`\n${fails} échec(s)`:'\nTous les tests V37.6.0 (services programmés) passent.');process.exit(fails?1:0);
