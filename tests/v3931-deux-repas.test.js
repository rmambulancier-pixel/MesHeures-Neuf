#!/usr/bin/env node
/*
 * V39.3.1 : deux indemnités de repas quand le service couvre la plage du midi (11h00–14h30) ET celle du soir
 * (18h30–22h00). Protocole du 30/04/1974 : l'indemnité est due par repas.
 * Cas réel (données fictives) : jeudi 10/12/2026, 06:30 → 00:45 le lendemain, 1 h de pause → 1 seul panier en V39.3.0.
 * Le choix JOUR (Auto / Extérieur / Intérieur / Aucun) s'applique à chaque repas ; aucune case repas par pause.
 * Référence 24/08 → 20/09/2026 inchangée (aucune journée n'y couvre les deux plages) : 13 IR, 2 IRU.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web/scripts');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
function boot(){
  const store={},ctx={window:{},document:{getElementById:()=>null,dispatchEvent(){},addEventListener(){}},
    localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}},
    CustomEvent:function(){},console,setTimeout,Date,Math,JSON,Object,Array,Map,Number,String,Promise,Intl,RegExp,Set};
  ctx.globalThis=ctx;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB,'app-core.js'),'utf8')+
    '\n;globalThis.__x={get DB(){return DB},cd,calcPer,brutOf,mhNormalizeMealSettings,mhMigrateLegacyMealChoices,MH30DataEngine,DEF};',ctx,{filename:'app-core.js'});
  return ctx.__x;
}
const clone=o=>JSON.parse(JSON.stringify(o));
function load(days,s){const X=boot();X.DB.s={...X.DEF,...clone(s||fx.s)};X.DB.days=clone(days);X.mhNormalizeMealSettings();X.mhMigrateLegacyMealChoices();X.MH30DataEngine.invalidate('test');return X}
let n=0,fails=0;const t=(m,f)=>{try{f();n++;console.log('  ok  '+m)}catch(e){fails++;console.log('FAIL  '+m+'\n      '+e.message)}};
const T=(deb,fin,panier,p)=>({t:'T',deb,fin,p:p||[{d:'12:30',f:'13:00'},{d:'19:30',f:'20:00'}],panier:panier===undefined?null:panier,mealV:3});
const jour=(d,k)=>{const X=load({[k||'2026-12-10']:d});return X.cd(k||'2026-12-10')};

t('10/12 06:30 → 00:45, Extérieur : 2 IR (midi et soir)',()=>{const r=jour(T('06:30','00:45','EXT'));assert.equal(r.ir,2);assert.equal(r.iru,0);assert.equal(r.tte,17*60+15);assert.equal(r.amp,18*60+15)});
t('même journée en Auto : 2 IR',()=>{const r=jour(T('06:30','00:45',null));assert.equal(r.ir,2)});
t('même journée en Intérieur : 2 IRU',()=>{const r=jour(T('06:30','00:45','ENT'));assert.equal(r.iru,2);assert.equal(r.ir,0)});
t('même journée en Aucun : 0',()=>{const r=jour(T('06:30','00:45','NON'));assert.equal(r.ir+r.iru,0)});
t('midi seulement (06:30 → 16:30) : 1 IR',()=>{const r=jour(T('06:30','16:30','EXT',[{d:'12:30',f:'13:00'}]));assert.equal(r.ir,1)});
t('soir seulement (14:00 → 23:00) : 1 IR',()=>{const r=jour(T('14:00','23:00',null,[{d:'19:30',f:'20:00'}]));assert.equal(r.ir,1)});
t('soir non couvert en entier (06:30 → 21:00) : 1 IR',()=>{const r=jour(T('06:30','21:00','EXT'));assert.equal(r.ir,1)});
t('Extérieur déclaré hors plage (06:00 → 10:00) : 1 IR et alerte',()=>{const r=jour(T('06:00','10:00','EXT',[]));assert.equal(r.ir,1);assert.ok(r.al.some(a=>/ne couvre pas une plage repas/.test(a.m)))});
t('Auto hors plage : 0',()=>{const r=jour(T('06:00','10:00',null,[]));assert.equal(r.ir,0)});
t('paie : 2 IR = 2 parts exonérées et 2 parts taxables',()=>{
  const X=load({'2026-12-10':T('06:30','00:45','EXT')}),G=X.calcPer('2026-11-30',1).G,B=X.brutOf(G);
  assert.equal(G.ir,2);assert.equal(Math.round(B.panIRExon*100),Math.round(2*X.DB.s.irT*100));
  const X1=load({'2026-12-10':T('06:30','16:30','EXT',[{d:'12:30',f:'13:00'}])}),B1=X1.brutOf(X1.calcPer('2026-11-30',1).G);
  assert.equal(Math.round((B.panIRExon-B1.panIRExon)*100),Math.round(X.DB.s.irT*100));
});
t('référence 24/08 → 20/09 inchangée : 13 IR, 2 IRU',()=>{const X=load(fx.days,fx.s),G=X.calcPer('2026-08-24',2).G;assert.equal(G.ir,13);assert.equal(G.iru,2)});
t('moteur : seule modification déclarée dans tests/lib/core-v376.js',()=>{
  const src=fs.readFileSync(path.join(WEB,'app-core.js'),'utf8'),annule=require('./lib/core-v376.js')(src);
  assert.ok(!/mealN/.test(annule)&&/else if\(mealCovered\)r\.ir=1;/.test(annule));
});
console.log(fails?fails+' échec(s)':'v3931-deux-repas : '+n+' contrôles');process.exit(fails?1:0);
