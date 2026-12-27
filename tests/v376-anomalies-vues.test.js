#!/usr/bin/env node
/*
 * V37.6.0-F (tests unitaires, Node + vm sur les vrais scripts) — anomalies « Vu, rien à traiter » (MHVu).
 * Choix validés le 16/10/2026 :
 *  1. si la journée (ou la semaine, ou la veille pour le repos) est modifiée, l'anomalie revient ;
 *  2. les critiques sont ignorables comme les autres ;
 *  3. le score du Smart Control ne change pas.
 * Lancer : node tests/v376-anomalies-vues.test.js
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web/scripts');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const clone=o=>JSON.parse(JSON.stringify(o));
let fails=0;
function t(name,fn){try{fn();console.log('  ok  '+name)}catch(e){fails++;console.log('FAIL  '+name+'\n      '+(e&&e.message))}}
function deepFreeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(deepFreeze)}return o}

function load(days,opts={}){
  const win={},saves=[],refresh=[];
  const ctx={window:win,document:{getElementById:()=>null,dispatchEvent(){},addEventListener(){}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}},
    CustomEvent:function(){},console,setTimeout:()=>0,Date,Math,JSON,Object,Array,Map,Number,String,Promise,Intl,RegExp,Set};
  ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+
    ';DB.s={...DEF,...'+JSON.stringify(opts.s||fx.s)+'};DB.days='+JSON.stringify(days)+';mhNormalizeMealSettings();mhMigrateLegacyMealChoices();'+
    (opts.vus?'DB.vus='+JSON.stringify(opts.vus)+';':'')+
    'globalThis.__x={get DB(){return DB},cd,calcPer,F};',ctx);
  ctx.save=()=>saves.push(1);ctx.mhRefresh=r=>refresh.push(r);
  if(opts.romi)win.MH_ROMI={list:()=>clone(opts.romi)};
  if(opts.vu!==false)vm.runInContext(fs.readFileSync(path.join(WEB,'app-v376-vu.js'),'utf8'),ctx,{filename:'app-v376-vu.js'});
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-legal.js'),'utf8'),ctx,{filename:'app-legal.js'});
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-v37-control.js'),'utf8'),ctx,{filename:'app-v37-control.js'});
  if(opts.freeze)deepFreeze(ctx.__x.DB);
  return {V:win.MHVu,C:win.MHControl,X:ctx.__x,win,ctx,saves,refresh};
}
const day=(deb,fin,p,extra)=>Object.assign({t:'T',deb,fin,p:p||[],mealV:3,panier:'NON'},extra||{});
/* Semaine du 05/10/2026 : 6 jours, 49h10 de TTE (comme sur le Pixel), lundi 13/10 sans pause, repos de 9h45 le 14/10 */
function semaine(){
  const d={};
  ['2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-09'].forEach(k=>d[k]=day('07:00','15:40',[{d:'12:00',f:'12:30'}]));  /* 8h10 x 5 = 40h50 */
  d['2026-10-10']=day('07:00','15:50',[{d:'12:00',f:'12:30'}]);                                                                    /* 8h20 : 49h10 */
  d['2026-10-13']=day('12:00','19:00');                                                                                             /* 7h sans pause */
  d['2026-10-14']=day('04:45','06:00',[]);                                                                                          /* repos 9h45 après 19:00 */
  return d;
}
const END='2026-10-16';
const ids=s=>s.alerts.map(a=>a.id).sort();

console.log('Familles et identifiants communs');
t('chaque message de période ou du moteur est rattaché à la famille du Smart Control',()=>{const {V}=load({});
  const cas={'Horaires incomplets':'HORAIRES','≥ 6h travaillées sans pause — 20 min dues (art. L3121-16)':'PAUSE','Pause minimale de 20 min à contrôler dès 6 h de TTE.':'PAUSE',
    'Amplitude 14h30 > 14h réglementaires':'AMPLITUDE','Amplitude > 12 h : vérifier le motif permettant l’extension conventionnelle.':'AMPLITUDE','TTE > 11h — journée exceptionnellement longue':'TTE',
    'Pause 1 invalide (fin avant début) — non déduite du TTE':'SAISIE','Pauses qui se chevauchent — le temps commun n\'est déduit qu\'une fois':'SAISIE',
    'Repas déclaré, mais le service ne couvre pas une plage repas complète (11h00–14h30 ou 18h30–22h00).':'REPAS','Jour férié travaillé — majoration 100 % non cochée':'FERIE',
    'Repos quotidien de 9h45 seulement (11h requises entre deux postes)':'REPOS','Semaine à 49h10 — plafond légal 48h dépassé':'SEMAINE','Semaine > 48 h : 49h10':'SEMAINE',
    'Moyenne > 46 h sur 12 semaines : 47h00/semaine':'MOYENNE','message inconnu':'MOTEUR'};
  for(const [m,f] of Object.entries(cas))assert.equal(V.famille(m),f,m)});
t('même fait, même identifiant dans le Smart Control et dans les alertes de période (pause, semaine, repos)',()=>{const {V,C,X}=load(semaine());
  const sc=ids(C.analyze({end:END}));const {AL}=X.calcPer('2026-10-05',1);const al=AL.map(V.idAlerte);
  for(const id of ['PAUSE|2026-10-13','SEMAINE|2026-10-05','REPOS|2026-10-14']){assert.ok(sc.includes(id),'Smart Control '+id+' '+sc);assert.ok(al.includes(id),'période '+id+' '+al)}});

console.log('Vu, rien à traiter');
t('ignorer : enregistré une fois (DB.vus), sauvegardé, écran rafraîchi, motif conservé',()=>{const L=load(semaine());
  assert.equal(L.V.vu('PAUSE|2026-10-13'),null);assert.ok(L.V.ignorer('PAUSE|2026-10-13','pause prise sur la route'));
  const e=L.X.DB.vus['PAUSE|2026-10-13'];assert.equal(e.code,'PAUSE');assert.equal(e.key,'2026-10-13');assert.equal(e.motif,'pause prise sur la route');
  assert.ok(L.V.vu('PAUSE|2026-10-13'));assert.equal(L.saves.length,1);assert.deepEqual(L.refresh,['anomalie-vue']);
  assert.match(L.V.mention(e),/^vue le \d\d\/\d\d\/\d{4}, sans action : pause prise sur la route$/)});
t('choix 1 : journée modifiée (fin, pause, type, repas) → l’anomalie revient ; l’entrée n’est pas effacée',()=>{
  for(const modif of [d=>d.fin='13:05',d=>d.p.push({d:'10:00',f:'10:20'}),d=>d.t='NUIT',d=>d.panier='EXT']){
    const L=load(semaine());L.V.ignorer('PAUSE|2026-10-13');modif(L.X.DB.days['2026-10-13']);
    assert.equal(L.V.vu('PAUSE|2026-10-13'),null);assert.ok(L.X.DB.vus['PAUSE|2026-10-13'])}});
t('note, programmation, compteur ou autre journée modifiés : l’anomalie reste vue',()=>{const L=load(semaine());L.V.ignorer('PAUSE|2026-10-13');
  const d=L.X.DB.days['2026-10-13'];d.note='vu avec le chef';d.prog={etat:'cloture'};L.X.DB.days['2026-10-12']=day('08:00','12:00');
  assert.ok(L.V.vu('PAUSE|2026-10-13'))});
t('repos entre deux services : la veille modifiée fait revenir l’anomalie',()=>{const L=load(semaine());L.V.ignorer('REPOS|2026-10-14');
  assert.ok(L.V.vu('REPOS|2026-10-14'));L.X.DB.days['2026-10-13'].fin='18:00';assert.equal(L.V.vu('REPOS|2026-10-14'),null)});
t('semaine : un jour de la semaine modifié la fait revenir, un jour de la semaine suivante non',()=>{const L=load(semaine());L.V.ignorer('SEMAINE|2026-10-05');
  L.X.DB.days['2026-10-12']=day('08:00','12:00');assert.ok(L.V.vu('SEMAINE|2026-10-05'),'12/10 = semaine suivante');
  L.X.DB.days['2026-10-11']=day('08:00','09:00');assert.equal(L.V.vu('SEMAINE|2026-10-05'),null)});
t('rétablir : l’anomalie revient, entrée retirée, sauvegardé',()=>{const L=load(semaine());L.V.ignorer('PAUSE|2026-10-13');assert.ok(L.V.retablir('PAUSE|2026-10-13'));
  assert.equal(L.X.DB.vus['PAUSE|2026-10-13'],undefined);assert.equal(L.V.vu('PAUSE|2026-10-13'),null);assert.equal(L.saves.length,2);assert.equal(L.V.retablir('PAUSE|2026-10-13'),false)});
t('identifiant invalide refusé, rien enregistré',()=>{const L=load(semaine());assert.equal(L.V.ignorer(''),false);assert.equal(L.V.ignorer('sans-separateur'),false);assert.equal(L.X.DB.vus,undefined);assert.equal(L.saves.length,0)});

console.log('Smart Control');
t('choix 3 : score inchangé ; compteurs, liste et niveau sans l’anomalie vue',()=>{const L=load(semaine());const a=L.C.analyze({end:END});
  L.V.ignorer('PAUSE|2026-10-13');const b=L.C.analyze({end:END});
  assert.equal(b.score,a.score);assert.equal(b.counts.ok,a.counts.ok);assert.equal(b.counts.total,a.counts.total);
  assert.equal(b.counts.warn,a.counts.warn); /* V40.7.0 : la pause est hors compteurs */assert.equal(b.counts.bad,a.counts.bad);assert.equal(b.vus,1);
  assert.ok(!ids(b).includes('PAUSE|2026-10-13'));assert.ok(b.alertsAll.some(x=>x.id==='PAUSE|2026-10-13'));
  assert.deepEqual(b.ignored.map(x=>x.id),['PAUSE|2026-10-13']);assert.ok(!b.groups.some(g=>g.alerts.some(x=>x.id==='PAUSE|2026-10-13')));
  assert.match(b.explanation,/1 anomalie vue sans action : retirée des alertes, toujours comptée dans le score\./)});
t('choix 2 : critique ignorable (semaine à 49h10) ; le niveau global retombe au point suivant le plus grave',()=>{const L=load(semaine());
  const a=L.C.analyze({end:END});assert.equal(a.status,'bad');const crit=a.alerts.filter(x=>x.level==='bad').map(x=>x.id);
  crit.forEach(id=>L.V.ignorer(id));const b=L.C.analyze({end:END});
  assert.equal(b.counts.bad,0);assert.equal(b.status,'warn');assert.equal(b.score,a.score)});
t('tout vu : niveau « Points vus, rien à traiter », score toujours inférieur à 100 %',()=>{const L=load(semaine());
  L.C.analyze({end:END}).alerts.forEach(a=>L.V.ignorer(a.id,'',a.code==='ROMI_TTE'?a.result:undefined));const b=L.C.analyze({end:END});
  assert.equal(b.alerts.length,0);assert.equal(b.status,'ok');assert.equal(b.label,'Points vus, rien à traiter');assert.ok(b.score<100);assert.equal(b.next,null)});
t('analyse en lecture seule : aucune écriture avec des anomalies vues (DB gelé)',()=>{const L0=load(semaine());L0.V.ignorer('PAUSE|2026-10-13');
  const L=load(semaine(),{vus:L0.X.DB.vus,freeze:true});const s=L.C.analyze({end:END});assert.equal(s.vus,1);assert.equal(L.saves.length,0)});
t('sans DB.vus (données existantes) : analyse identique à la V37.6.0-E',()=>{const a=load(semaine(),{vu:false}).C.analyze({end:END}),b=load(semaine()).C.analyze({end:END});
  const net=s=>{const c=clone(s);delete c.alertsAll;delete c.ignored;delete c.vus;return c};assert.deepEqual(net(b),net(a));assert.equal(b.vus,0)});
t('ROMI1 : l’écart vu revient si le relevé change',()=>{const romi=[{periodStart:'2026-10-05',periodEnd:'2026-10-11',ttePeriodH:40}];
  const L=load(semaine(),{romi});const a=L.C.analyze({end:END}).alerts.find(x=>x.code==='ROMI_TTE');assert.ok(a,'écart ROMI1 attendu');
  L.V.ignorer(a.id,'',a.result);assert.ok(!L.C.analyze({end:END}).alerts.some(x=>x.code==='ROMI_TTE'));
  romi[0].ttePeriodH=41;assert.ok(L.C.analyze({end:END}).alerts.some(x=>x.code==='ROMI_TTE'))});

console.log('Alertes de période (Paie, Audit, pastille, Dossier)');
t('partager() : actives / vues, sans modifier la liste du moteur',()=>{const L=load(semaine());const {AL}=L.X.calcPer('2026-10-05',1);const avant=JSON.stringify(AL);
  L.V.ignorer('SEMAINE|2026-10-05');const p=L.V.partager(AL);assert.equal(p.actives.length+p.vues.length,AL.length);
  assert.ok(p.vues.every(a=>L.V.idAlerte(a)==='SEMAINE|2026-10-05'));assert.ok(p.vues.length>=1);assert.equal(JSON.stringify(AL),avant)});
t('mhLegalAudit : la pause vue dans le Smart Control est vue aussi dans l’audit réglementaire',()=>{const L=load(semaine());L.V.ignorer('PAUSE|2026-10-13');
  const leg=L.win.mhLegalAudit('2026-10-05',1).filter(a=>a.k==='2026-10-13'&&/Pause minimale/.test(a.m));assert.ok(leg.length);assert.ok(leg.every(a=>L.V.vuAlerte(a)))});
t('référence 24/08 → 20/09/2026 : TTE 167h55, amplitude 173h25, HS inchangés après avoir tout vu',()=>{const L=load(fx.days);
  const avant=L.X.calcPer('2026-08-24',2);avant.AL.forEach(a=>L.V.ignorer(L.V.idAlerte(a)));const G=L.X.calcPer('2026-08-24',2).G;
  assert.equal(L.X.F(G.tte),'167h55');assert.equal(L.X.F(G.amp),'173h25');assert.equal(G.h25,avant.G.h25);assert.equal(G.h50,avant.G.h50);assert.equal(G.ir+G.iru,avant.G.ir+avant.G.iru)});

console.log('Tout vu (points à vérifier)');
t('ignorerTout : toutes les anomalies du lot vues, un seul enregistrement, motif commun',()=>{const L=load(semaine());
  const w=L.C.analyze({end:END}).alerts.filter(a=>a.level!=='bad');assert.ok(w.length>=2,'au moins 2 points non critiques');
  assert.equal(L.V.ignorerTout(w.map(a=>({id:a.id})),'semaine chargée'),w.length);assert.equal(L.saves.length,1);assert.deepEqual(L.refresh,['anomalies-vues']);
  w.forEach(a=>{assert.ok(L.V.vu(a.id));assert.equal(L.X.DB.vus[a.id].motif,'semaine chargée')})});
t('Tout vu : les critiques restent ; plus aucun point à vérifier ; score inchangé',()=>{const L=load(semaine());const a=L.C.analyze({end:END});
  L.V.ignorerTout(a.alerts.filter(x=>x.level!=='bad').map(x=>({id:x.id})));const b=L.C.analyze({end:END});
  assert.equal(b.counts.warn,0);assert.equal(b.counts.bad,a.counts.bad);assert.equal(b.status,'bad');assert.equal(b.score,a.score)});
t('Tout vu : journée modifiée → seules les anomalies qui en dépendent reviennent (pause du 13/10, repos du 14/10 qui dépend de la veille)',()=>{const L=load(semaine());const a=L.C.analyze({end:END});
  L.V.ignorerTout(a.alerts.filter(x=>x.level!=='bad').map(x=>({id:x.id})));L.X.DB.days['2026-10-13'].fin='19:10';
  const b=L.C.analyze({end:END});assert.deepEqual(b.alerts.filter(x=>x.level!=='bad').map(x=>x.id).sort(),['PAUSE|2026-10-13','REPOS|2026-10-14'])});
t('V37.7-K : « Vues, rien à traiter » affiche le total réel (74) même si 50 lignes seulement sont listées',()=>{const L=load(semaine());
  const lignes=Array.from({length:74},(_,i)=>({id:'PAUSE|2026-01-'+String(i+1).padStart(2,'0'),libelle:'j'+i,texte:'pause'}));
  const h=L.V.section(lignes,50);assert.match(h,/Vues, rien à traiter \(74\)/);assert.equal((h.match(/class="al i mh376-vue"/g)||[]).length,50);
  assert.match(h,/… et 24 autres anomalies vues/);
  const h2=L.V.section(lignes.slice(0,17),50);assert.match(h2,/\(17\)/);assert.equal((h2.match(/mh376-vue"/g)||[]).length,17);assert.ok(!/mh376-reste/.test(h2));
  assert.match(L.V.section(lignes),/\(74\)/);assert.equal((L.V.section(lignes).match(/mh376-vue"/g)||[]).length,74,'sans limite : tout est listé (Smart Control, Paie)');
  const ui=fs.readFileSync(path.join(WEB,'app-ui.js'),'utf8');assert.ok(!/_VU\.section\(_al\.vues\.slice\(/.test(ui),'l’Audit ne doit plus tronquer avant de compter')});
t('V37.7-L : constats du Dossier, mention « vu » à l’écran seulement ; export PDF et estimation inchangés',()=>{
  const ev=fs.readFileSync(path.join(WEB,'app-evidence.js'),'utf8');
  const pdf=ev.slice(ev.indexOf('function constatsPdfBytes'),ev.indexOf('function',ev.indexOf('function constatsPdfBytes')+10));
  assert.ok(pdf.length>100,'fonction PDF trouvée');assert.ok(!/vuDe|MHVu|rien à traiter/.test(pdf),'le PDF ne doit pas porter la mention');
  const rend=ev.slice(ev.indexOf('function renderEvidence'),ev.indexOf('function constatsPdfBytes'));
  assert.ok(/vuDe\(x\)/.test(rend)&&/mh377-vu-note/.test(rend),'mention à l’écran');
  const cache=ev.slice(ev.indexOf('function buildCache'),ev.indexOf('function journalHtml'));assert.ok(!/vuDe|MHVu/.test(cache),'total chiffré calculé sans les vues')});
t('Tout vu : lot vide ou identifiants invalides, rien enregistré',()=>{const L=load(semaine());assert.equal(L.V.ignorerTout([]),0);assert.equal(L.V.ignorerTout([{id:'x'},{}]),0);
  assert.equal(L.saves.length,0);assert.equal(L.X.DB.vus,undefined)});
t('bouton « Tout vu » proposé seulement à partir de 2 anomalies',()=>{const {V}=load({});assert.equal(V.boutonTout('a',[{id:'PAUSE|2026-10-13'}]),'');
  assert.match(V.boutonTout('a',[{id:'PAUSE|2026-10-13'},{id:'TTE|2026-10-12'}]),/data-tout="a"/)});
t('fenêtre de confirmation : le champ motif ne prend pas le focus (le clavier ne s’ouvre qu’au toucher)',()=>{
  const src=fs.readFileSync(path.join(WEB,'app-v376-vu.js'),'utf8');assert.equal((src.match(/focusChamp:false/g)||[]).length,2);
  const dl=fs.readFileSync(path.join(WEB,'app-v3741-dialogue.js'),'utf8');assert.ok(/o\.focusChamp===false\?bOk/.test(dl))});

(async()=>{
  /* demander() : fenêtre intégrée (motif), Annuler = rien n'est enregistré ; contexte ROMI1 repris du bouton */
  const L=load(semaine());let vu=null;
  L.win.MHDialogue={saisir:async o=>{vu=o;return null}};
  assert.equal(await L.V.demander('PAUSE|2026-10-13'),false);
  try{assert.equal(L.X.DB.vus,undefined);assert.match(vu.message,/Pause insuffisante » du 13\/10/);assert.equal(vu.facultatif,true);console.log('  ok  Annuler dans la fenêtre : rien n’est enregistré')}
  catch(e){fails++;console.log('FAIL  Annuler dans la fenêtre\n      '+e.message)}
  L.win.MHDialogue={saisir:async()=>'repas sur la route'};L.V.bouton('ROMI_TTE|2026-10-11','contexte-romi');
  await L.V.demander('PAUSE|2026-10-13');await L.V.demander('ROMI_TTE|2026-10-11');
  try{assert.equal(L.X.DB.vus['PAUSE|2026-10-13'].motif,'repas sur la route');assert.ok(L.V.vu('ROMI_TTE|2026-10-11','contexte-romi'));assert.equal(L.V.vu('ROMI_TTE|2026-10-11','autre'),null);
    console.log('  ok  Valider : motif enregistré ; contexte ROMI1 du bouton repris')}
  catch(e){fails++;console.log('FAIL  Valider\n      '+e.message)}
  const b=L.V.bouton("X|2026-10-13'\"><img>");
  try{assert.ok(!/<img>/.test(b)&&!/'\\"/.test(b));console.log('  ok  bouton : identifiant échappé (aucune injection HTML)')}catch(e){fails++;console.log('FAIL  bouton échappé\n      '+e.message)}
  /* demanderTout : Annuler → rien ; Valider → tout le lot */
  const L2=load(semaine());const w=L2.C.analyze({end:END}).alerts.filter(a=>a.level!=='bad');L2.V.boutonTout('lot',w.map(a=>({id:a.id})));
  L2.win.MHDialogue={saisir:async o=>{L2.vuOpts=o;return null}};await L2.V.demanderTout('lot');
  const vide=L2.X.DB.vus===undefined;
  L2.win.MHDialogue={saisir:async()=>''};const r=await L2.V.demanderTout('lot');
  try{assert.ok(vide,'Annuler');assert.equal(r,true);assert.equal(Object.keys(L2.X.DB.vus).length,w.length);assert.equal(L2.saves.length,1);assert.match(L2.vuOpts.message,/Les critiques ne sont pas concernées/);
    assert.equal(L2.vuOpts.focusChamp,false);console.log('  ok  « Tout vu » : Annuler ne fait rien, Valider marque tout le lot en un enregistrement')}
  catch(e){fails++;console.log('FAIL  « Tout vu » confirmation\n      '+e.message)}
  /* V37.7-J : lot de l'Audit, critiques comprises */
  const L3=load(semaine());const tous=L3.C.analyze({end:END}).alerts;L3.V.boutonTout('audit',tous.map(a=>({id:a.id})),'',{critiques:true});
  L3.win.MHDialogue={saisir:async o=>{L3.opts=o;return ''}};await L3.V.demanderTout('audit');
  try{assert.match(L3.opts.message,/de l’Audit, critiques comprises/);assert.ok(!/Les critiques ne sont pas concernées/.test(L3.opts.message));
    assert.equal(Object.keys(L3.X.DB.vus).length,tous.length);assert.equal(L3.C.analyze({end:END}).counts.bad,0);assert.equal(L3.saves.length,1);
    console.log('  ok  Audit : « Tout vu » critiques comprises, message adapté, un seul enregistrement')}
  catch(e){fails++;console.log('FAIL  Audit « Tout vu »\n      '+e.message)}
  console.log(fails?`\n${fails} échec(s)`:'\nTests V37.6.0-F (anomalies vues) : OK');process.exit(fails?1:0);
})();
