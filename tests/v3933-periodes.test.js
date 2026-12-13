#!/usr/bin/env node
/*
 * V39.3.3 : périodes de relevé réelles de l'employeur (moteur, mhQuatorzaine.payPeriod / mhPeriodeDans).
 * Cas réel : ROMI1 « Novembre 2026 » du 19/10 au 29/11/2026 = 3 quatorzaines (6 semaines) ; le relevé suivant commence
 * le 30/11 et dure 2 quatorzaines par défaut (30/11 → 27/12). Sans période connue : règle d'origine inchangée.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web/scripts');
function boot(L){
  const store={},win={mhPeriodesConnues:()=>L||[]},ctx={window:win,document:{getElementById:()=>null,dispatchEvent(){},addEventListener(){}},
    localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}},
    CustomEvent:function(){},console,setTimeout,Date,Math,JSON,Object,Array,Map,Number,String,Promise,Intl,RegExp,Set};
  ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+'\n;globalThis.__x={mhQuatorzaine,mhPeriodeDans,calcPer,get DB(){return DB}};',ctx,{filename:'app-core.js'});
  return ctx.__x;
}
let n=0,fails=0;const t=(m,f)=>{try{f();n++;console.log('  ok  '+m)}catch(e){fails++;console.log('FAIL  '+m+'\n      '+e.message)}};
const P=p=>p.start+'→'+p.end+'/'+p.nb;
const ROMI=[{start:'2026-07-27',end:'2026-08-23',source:'ROMI1'},{start:'2026-08-24',end:'2026-09-20',source:'ROMI1'},{start:'2026-10-19',end:'2026-11-29',source:'ROMI1'}];

t('sans période connue : règle d’origine (24/08 → 20/09, 19/10 → 15/11, 16/11 → 13/12)',()=>{
  const X=boot([]);assert.equal(P(X.mhQuatorzaine.payPeriod('2026-09-01')),'2026-08-24→2026-09-20/2');
  assert.equal(P(X.mhQuatorzaine.payPeriod('2026-10-25')),'2026-10-19→2026-11-15/2');assert.equal(P(X.mhQuatorzaine.payPeriod('2026-12-10')),'2026-11-16→2026-12-13/2')});
const X=boot(ROMI),pp=k=>X.mhQuatorzaine.payPeriod(k);
t('ROMI1 du 19/10 au 29/11 : 3 quatorzaines pour toute date de la période',()=>{for(const k of ['2026-10-19','2026-11-05','2026-11-20','2026-11-29'])assert.equal(P(pp(k)),'2026-10-19→2026-11-29/3')});
t('10/12/2026 : relevé en cours du 30/11 au 27/12 (2 quatorzaines à la suite)',()=>{assert.equal(P(pp('2026-12-10')),'2026-11-30→2026-12-27/2');assert.equal(pp('2026-12-10').source,'suite')});
t('relevés suivants : 28/12 → 24/01/2027, 25/01 → 21/02/2027',()=>{assert.equal(P(pp('2027-01-10')),'2026-12-28→2027-01-24/2');assert.equal(P(pp('2027-02-21')),'2027-01-25→2027-02-21/2')});
t('entre deux ROMI1 : 21/09 → 18/10 (règle d’origine, raccourcie si besoin)',()=>{assert.equal(P(pp('2026-10-01')),'2026-09-21→2026-10-18/2')});
t('mois de paie = mois de la date de fin (19/10 → 29/11 = novembre ; 30/11 → 27/12 = décembre)',()=>{assert.equal(X.mhQuatorzaine.payMonth('2026-10-19'),'2026-11');assert.equal(X.mhQuatorzaine.payMonth('2026-11-02'),'2026-11');assert.equal(X.mhQuatorzaine.payMonth('2026-12-07'),'2026-12')});
t('période déclarée de 3 quatorzaines en cours (30/11 → 10/01) puis 2 à la suite',()=>{
  const Y=boot(ROMI.concat([{start:'2026-11-30',end:'2027-01-10',source:'déclarée'}]));
  assert.equal(P(Y.mhQuatorzaine.payPeriod('2026-12-31')),'2026-11-30→2027-01-10/3');assert.equal(P(Y.mhQuatorzaine.payPeriod('2027-01-11')),'2027-01-11→2027-02-07/2')});
t('trou plus court que 4 semaines avant une période connue : relevé raccourci (pas de chevauchement)',()=>{
  const Y=boot([{start:'2026-10-19',end:'2026-11-29',source:'ROMI1'},{start:'2026-12-14',end:'2027-01-10',source:'ROMI1'}]);
  assert.equal(P(Y.mhQuatorzaine.payPeriod('2026-12-01')),'2026-11-30→2026-12-13/1')});
t('calcPer sur 3 quatorzaines : 3 quatorzaines (Q) de 14 jours',()=>{const R=X.calcPer('2026-10-19',3);assert.equal(R.Q.length,3);assert.equal(R.Q[2].start,'2026-11-16')});
t('moteur : modification déclarée dans tests/lib/core-v376.js',()=>{
  const a=require('./lib/core-v376.js')(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8'));assert.ok(!/mhPeriodeDans|mhPeriodesConnues/.test(a))});
console.log(fails?fails+' échec(s)':'v3933-periodes : '+n+' contrôles');process.exit(fails?1:0);
