#!/usr/bin/env node
/* V37.6.0 — Moteur : service en cours (running). Régression D1 : dans la minute du début, amplitude et TTE = 0, jamais +24 h.
 * Les services terminés et ceux qui passent minuit ne changent pas. Node + vm sur le vrai app-core.js. */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web/scripts');
function charger(hhmm,jour){
  const [h,m]=hhmm.split(':').map(Number),fixe=new Date(2026,9,13,h,m,5);
  const ctx={window:{},document:{getElementById:()=>null,dispatchEvent(){},addEventListener(){}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}},CustomEvent:function(){},
    console:{...console,info(){},warn(){}},setTimeout:()=>0,Math,JSON,Object,Date:class extends Date{constructor(...a){super(...(a.length?a:[fixe]))}static now(){return fixe.getTime()}}};
  ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+';DB.days='+JSON.stringify(jour)+';function save(){}function mhRefresh(){};globalThis.__x={cdRaw,DB,F};',ctx);
  return ctx.__x;
}
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+e.message)}};
const live=(deb,type)=>({'2026-10-13':{t:type||'T',deb,fin:null,p:[],running:true,startEpoch:1,mealV:3,panier:'NON'}});
t('minute du début (07:00 → 07:00) : amplitude 0, TTE 0, jamais 24h00',()=>{const X=charger('07:00',live('07:00')),r=X.cdRaw('2026-10-13');assert.equal(r.amp,0);assert.equal(r.tte,0)});
t('service de nuit en cours dans sa minute de début : 0 aussi',()=>{const X=charger('22:00',live('22:00','NUIT')),r=X.cdRaw('2026-10-13');assert.equal(r.amp,0);assert.equal(r.tte,0)});
t('07:01 pour un début à 07:00 : 1 minute',()=>{const X=charger('07:01',live('07:00')),r=X.cdRaw('2026-10-13');assert.equal(r.amp,1);assert.equal(r.tte,1)});
t('service commencé la veille au soir, 00:30 : franchit minuit (23:00 → 00:30 = 90 min)',()=>{const X=charger('00:30',live('23:00')),r=X.cdRaw('2026-10-13');assert.equal(r.amp,90)});
t('service terminé identique : fin = début (ex. 07:00 → 07:00 saisi à la main) reste 24 h (règle historique inchangée)',()=>{const X=charger('09:00',{'2026-10-13':{t:'T',deb:'07:00',fin:'07:00',p:[],mealV:3,panier:'NON'}}),r=X.cdRaw('2026-10-13');assert.equal(r.amp,1440)});
t('service terminé 08:00 → 17:00 : 9 h inchangé',()=>{const X=charger('20:00',{'2026-10-13':{t:'T',deb:'08:00',fin:'17:00',p:[],mealV:3,panier:'NON'}}),r=X.cdRaw('2026-10-13');assert.equal(r.amp,540)});
console.log(fails?`\n${fails} échec(s)`:'\nTests moteur V37.6.0 (service en cours) : OK');process.exit(fails?1:0);
