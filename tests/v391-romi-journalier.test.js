#!/usr/bin/env node
/*
 * V37.9.1 : décompte journalier ROMI1. Règles de contrôle (Node) et branchements.
 * Capture du 03/11/2026 : un décompte journalier (21/09 → 18/10) donné au lecteur ROMI1 : « Enregistrement bloqué »,
 * et des valeurs fausses marquées « lu » (HS 125 % éligibles 2,06 = forfait habillage, CP N-1 acquis 4).
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const REPO=path.join(__dirname,'..'),S=path.join(REPO,'app/src/main/assets/web/scripts'),read=f=>fs.readFileSync(path.join(S,f),'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const ctx={window:{},console,localStorage:{getItem:()=>null,setItem(){}},document:{}};ctx.globalThis=ctx.window;vm.createContext(ctx);
vm.runInContext(read('app-v391-romi-journalier.js'),ctx);
const J=ctx.window.MHRomiJournalier,T=J._test;

console.log('1. Lecture des valeurs');
t('heures : « 07:10 » → 430 min, « 0710 », « 07.10 » aussi ; invalide → null',()=>{assert.equal(T.hm('07:10'),430);assert.equal(T.hm('0710'),430);assert.equal(T.hm('07.10'),430);assert.equal(T.hm('7:61'),null);assert.equal(T.hm(''),null)});
t('durées « 195h25 » → 11725 min, « 03h50 » → 230',()=>{assert.equal(T.duree('195h25'),11725);assert.equal(T.duree('03h50'),230);assert.equal(T.duree('x'),null)});
t('montants « 15,54 » → 1554 centimes, « 2,06 » → 206',()=>{assert.equal(T.euro('15,54'),1554);assert.equal(T.euro('2,06'),206);assert.equal(T.euro('15'),null)});
t('dates « 21/09/2026 lu » → 2026-09-21',()=>{assert.equal(T.dateIso('21/09/2026 lu'),'2026-09-21');assert.equal(T.dateIso('Semaine 39'),null)});

console.log('2. Contrôle de chaque journée');
const j=(o)=>({act:'AC',deb:430,repDeb:780,repFin:810,fin:1080,amp:650,tte:620,...o});
t('22/09 du décompte : 07:10 → 18:00, pause 13:00–13:30, amplitude 10:50, TTE 10:20 : cohérente',()=>assert.equal(T.raisonIncoherence(j({})),''));
t('amplitude ≠ fin − début : signalée',()=>assert.ok(/amplitude/.test(T.raisonIncoherence(j({amp:640})))));
t('TTE ≠ amplitude − pause : signalée',()=>assert.ok(/TTE/.test(T.raisonIncoherence(j({tte:630})))));
t('sans pause : TTE = amplitude',()=>{assert.equal(T.raisonIncoherence(j({repDeb:null,repFin:null,tte:650})),'');assert.ok(T.raisonIncoherence(j({repDeb:null,repFin:null,tte:620})))});
t('habillage (HA) 18:00 → 18:10, amplitude 00:10, sans TTE : cohérent ; repos (H3) : ignoré',()=>{
  assert.equal(T.raisonIncoherence({act:'HA',deb:1080,fin:1090,amp:10,tte:null}),'');assert.equal(T.raisonIncoherence({act:'H3',deb:720,fin:720}),'')});
t('service après minuit : 21:00 → 05:00 = 8:00',()=>assert.equal(T.raisonIncoherence({act:'AC',deb:1260,fin:300,amp:480,tte:480}),''));

console.log('3. Contrôle des semaines et de la période');
const res=()=>{const l=[{date:'2026-09-22',act:'AC',amp:650,tte:620,prim:1554},{date:'2026-09-22',act:'HA',amp:10,prim:206}];
  return {jours:l.slice(),semaines:[{numero:39,amp:660,tte:620,prevu:2100,diff:1480,hs:null,lignes:l.slice(),texte:''}],total:{amp:660,tte:620},avertissements:[],blocages:[]}};
t('sommes justes : aucun blocage ; période et résumé (paniers, habillage, jours travaillés)',()=>{
  const r=res(),b=[];T.verifier(r,m=>b.push(m));assert.deepEqual(b,[]);assert.ok(r.ok);assert.equal(r.debut,'2026-09-22');
  assert.equal(r.resume.joursTravailles,1);assert.equal(r.resume.primesCents,1760);assert.deepEqual(r.resume.primes.map(p=>p.act+' '+p.montantCents+' × '+p.nombre),['AC 1554 × 1','HA 206 × 1'])});
t('semaine ≠ somme des journées : bloqué, semaine nommée',()=>{const r=res();r.semaines[0].tte=630;const b=r.blocages;T.verifier(r,m=>b.push(m));assert.ok(b.some(m=>/Semaine 39 : TTE/.test(m)));assert.ok(!r.ok)});
t('total du document ≠ somme des journées : bloqué',()=>{const r=res();r.total.amp=700;const b=r.blocages;T.verifier(r,m=>b.push(m));assert.ok(b.some(m=>/amplitude des journées/.test(m)))});
t('total illisible : bloqué (jamais d’enregistrement sans contrôle)',()=>{const r=res();r.total={amp:null,tte:null};const b=r.blocages;T.verifier(r,m=>b.push(m));assert.ok(b.length&&!r.ok)});

console.log('4. Branchements');
const rm=read('romi-master.js'),sr=read('specialized-reader.js'),mod=read('app-v391-romi-journalier.js');
t('lecteur de clôture : sans l’ancre « du … au … », document non reconnu, aucune zone lue, aucune valeur reprise',()=>{
  const i=sr.indexOf('if(!per){'),k=sr.indexOf("const spec=[");assert.ok(i>0&&i<k,'contrôle avant la lecture des zones');
  const bloc=sr.slice(i,k);assert.ok(/status:'missing',value:null/.test(bloc)&&/nonReconnu:true/.test(bloc)&&/Document non reconnu/.test(bloc))});
t('écran ROMI1 : un PDF sans couche texte passe d’abord par le décompte journalier',()=>{
  const i=rm.indexOf('MHRomiJournalier.lire('),k=rm.indexOf('MHSpecializedReader.readRomi1(');assert.ok(i>0&&i<k);
  assert.ok(/j\.type==='journalier'\)return \{journalier:j/.test(rm));assert.ok(/MHRomiJournalier\.html\(r\.journalier\)/.test(rm))});
t('comparaison seulement : le module ne crée ni ne modifie aucune journée',()=>{
  const code=mod.replace(/\/\*[\s\S]*?\*\//g,'');assert.ok(!/DB\.days\s*\[[^\]]*\]\s*=(?!=)|save\(\)|gd\(|dayData\(/.test(code))});
t('aucune ressource extérieure (OCR et PDF embarqués)',()=>assert.ok(!/https?:\/\//.test(mod.replace(/\/\*[\s\S]*?\*\//g,''))));
t('rapprochements : décomptes enregistrés fournis à MHRomiRecon (joints à une clôture de même période) et au bloc V35.7',()=>{
  const v37=read('app-v37-romi-reconciliation.js'),v35=read('app-v35-7-romi-reconciliation.js');
  assert.ok(/return avecDecomptes\(\(window\.MH_ROMI\.list\(\)\|\|\[\]\)\)/.test(v37)&&/\{\.\.\.x,jours:j\.jours,decompte:true\}/.test(v37));
  assert.ok(/MHRomiJournalier\.releves\(\)/.test(v35)&&/a\.concat\(d\)\.sort/.test(v35));
  assert.ok(/tteMin\+=j\.tte\|\|0/.test(mod)&&/presenceDays:jours\.filter\(x=>x\.presence\)\.length/.test(mod))});
t('historique : comparaison rouverte (« Voir la comparaison jour par jour »), recalculée avec les journées actuelles',()=>{
  /* V40.3.0 : titre « Relevé ROMI1 », sans pictogramme */
  assert.ok(/data-romij-voir/.test(mod)&&/el\.innerHTML='<div class="card"><h2>Relevé ROMI1<\/h2>/.test(mod)&&/Comparaison recalculée avec les journées actuelles de MesHeures/.test(mod))});
t('chargé par index.html avant romi-master.js et mis en cache hors ligne',()=>{
  const idx=fs.readFileSync(path.join(REPO,'app/src/main/assets/web/index.html'),'utf8'),sw=fs.readFileSync(path.join(REPO,'app/src/main/assets/web/sw.js'),'utf8');
  const a=idx.indexOf('scripts/app-v391-romi-journalier.js'),b=idx.indexOf('scripts/romi-master.js');assert.ok(a>0&&a<b);assert.ok(sw.includes("./scripts/app-v391-romi-journalier.js?v="))});
t('décompte réel absent du dépôt ; décomptes fictifs présents (Jean DUPONT)',()=>{
  const f=fs.readdirSync(path.join(REPO,'tests/fixtures'));assert.ok(f.includes('romi1-decompte-fictif.pdf')&&f.includes('romi1-decompte-fictif-faux.pdf'));
  assert.ok(!f.some(x=>/mick|roth/i.test(x)))});

console.log(fails?`\n${fails} échec(s)`:'\nTests V37.9.1 (décompte journalier ROMI1) : OK');process.exit(fails?1:0);
