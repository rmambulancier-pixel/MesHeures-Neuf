#!/usr/bin/env node
/*
 * V40.4.0 : lien avec Coffre 2.1.0 (Node, sans navigateur). Contrat : docs/echange-applications.md du dépôt Coffre (PR #41).
 * Vérifie le branchement Android (queries, pont, certificat, fil d'arrière-plan) et le module JavaScript (formats,
 * rendez-vous un jour de garde, documents déjà repris, lien coupé). Données INVENTÉES.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const REPO=path.join(__dirname,'..'),A=path.join(REPO,'app/src/main'),S=path.join(A,'assets/web/scripts'),read=f=>fs.readFileSync(f,'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};

console.log('1. Android : Coffre déclaré, certificat vérifié, lecture hors du fil principal');
const man=read(path.join(A,'AndroidManifest.xml')),pont=read(path.join(A,'java/com/mesheures/app/coffre/CoffrePont.kt'));
const contrat=read(path.join(A,'java/com/mesheures/app/coffre/CoffreContrat.kt')),act=read(path.join(A,'java/com/mesheures/app/LegacyWebViewActivity.java'));
t('<queries> déclare fr.coffre.app (sans quoi Android le cache)',()=>assert.ok(/<queries>[\s\S]*<package android:name="fr\.coffre\.app"\/>[\s\S]*<\/queries>/.test(man)));
t('certificat de Coffre 2C43DE4B…402A9F et autorité fr.coffre.app.echange',()=>{
  assert.ok(contrat.includes('"2C43DE4BA441EBEF96C6F1A0510B83CB6B49C9B6E06A696D179991DB99402A9F"'));assert.ok(contrat.includes('"fr.coffre.app.echange"'))});
t('paquet signé (hasSigningCertificate, SHA-256) et fournisseur tenu par ce paquet avant toute lecture',()=>{
  assert.ok(/hasSigningCertificate\(CoffreContrat\.PAQUET,[\s\S]*?CERT_INPUT_SHA256\)/.test(pont));assert.ok(/resolveContentProvider\(CoffreContrat\.AUTORITE/.test(pont));
  assert.ok(/fournisseur\.packageName == CoffreContrat\.PAQUET/.test(pont));
  for(const f of ['coffreLire','coffreDocument'])assert.ok(new RegExp('fun '+f+'[\\s\\S]*?fond\\.execute[\\s\\S]*?etat\\(app\\)').test(pont),f)});
t('SecurityException = lien coupé, dit simplement ; empreinte des octets reçus comparée à celle annoncée',()=>{
  assert.equal((pont.match(/catch \(s: SecurityException\)/g)||[]).length,2);assert.ok(/MessageDigest\.getInstance\("SHA-256"\)/.test(pont)&&/"empreinte"/.test(pont))});
t('aucune écriture vers Coffre : query et openInputStream seulement',()=>{assert.ok(!/\.(insert|update|delete|openOutputStream)\(/.test(pont))});
t('pont « MesHeuresCoffre » ajouté à la WebView',()=>assert.ok(/addJavascriptInterface\(new com\.mesheures\.app\.coffre\.CoffrePont\(this, web\), "MesHeuresCoffre"\)/.test(act)));

console.log('2. Module JavaScript');
const LS={},timers=[];
const ctx={console,localStorage:{getItem:k=>k in LS?LS[k]:null,setItem:(k,v)=>{LS[k]=String(v)}},setTimeout:(f)=>{timers.push(f);return 1},atob:s=>Buffer.from(s,'base64').toString('binary')};
ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(read(path.join(S,'app-v404-coffre.js')),ctx);
const C=ctx.MHCoffre,T=C._test;
const appels=[];
ctx.MesHeuresCoffre={coffreEtat:()=>ctx.__etat||'ok',coffreLire:t=>appels.push(t),coffreDocument:(u,s)=>appels.push('doc:'+s)};
const plan={};ctx.MHWidget={planDuJour:k=>plan[k]||{type:'INCONNU'}};
const sha=c=>c.repeat(64);

t('formats : date courte, heure, taille, période',()=>{
  assert.equal(T.dateCourte('2027-01-11'),'lun. 11 janv.');assert.equal(T.heure('09:00'),'9h00');assert.equal(T.heure(''),'');
  assert.equal(T.taille(48211),'47 ko');assert.equal(T.taille(2621440),'2,5 Mo');
  assert.equal(T.periode({debut:'2026-11-01',fin:'2026-11-30'}),'du 01/11/2026 au 30/11/2026');assert.equal(T.periode({}),'période non écrite')});
t('nom du fichier repris : genre et début de période, sans invention',()=>{
  assert.equal(T.nomFichier({genre:'bulletin',mime:'application/pdf',debut:'2026-11-01'}),'coffre-bulletin-2026-11-01.pdf');
  assert.equal(T.nomFichier({genre:'planning',mime:'image/jpeg'}),'coffre-planning.jpg')});
t('lecture des deux tables quand le lien est actif ; une seule fois par quart d’heure hors demande',()=>{
  assert.ok(C.rafraichir(true));assert.deepStrictEqual(appels.splice(0),['agenda','documents']);assert.ok(!C.rafraichir(false));assert.equal(appels.length,0)});
t('Coffre absent : rien n’est lu, rien n’est affiché sur l’Accueil',()=>{
  ctx.__etat='absent';assert.ok(!C.rafraichir(true));assert.equal(appels.length,0);assert.equal(C.etat(),'absent');assert.equal(C.accueil(),'');ctx.__etat='ok'});

console.log('3. Rendez-vous un jour de garde');
const aujK=(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})();
const plus=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const J1=plus(3),J2=plus(5),J3=plus(9),PASSE=plus(-2);
plan[J1]={type:'T',deb:'07:30',fin:'19:30'};plan[J2]={type:'REPOS'};plan[J3]={type:'NUIT',deb:null,fin:null};plan[PASSE]={type:'T',deb:'08:00',fin:'18:00'};
C.natif(JSON.stringify({evenement:'table',table:'agenda',ok:true,donnees:{version:1,genere:'x',rendezVous:[
  {jour:J1,nature:'Audience',heure:'09:00'},{jour:J2,nature:'Rendez-vous'},{jour:J3,nature:'Audience'},{jour:PASSE,nature:'Audience',heure:'10:00'}]}}));
t('garde et nuit signalées ; jour de repos et rendez-vous passé non',()=>{const c=C.conflits();assert.equal(JSON.stringify(c.map(x=>x.rdv.jour)),JSON.stringify([J1,J3]))});
t('texte : nature, jour, heure si connue, horaires de garde ou « non saisis »',()=>{const c=C.conflits();
  assert.equal(T.conflitTexte(c[0]),'Audience '+T.dateCourte(J1)+' à 9h00 · garde 7h30 à 19h30');
  assert.equal(T.conflitTexte(c[1]),'Audience '+T.dateCourte(J3)+' · nuit horaires non saisis')});
t('Accueil : carte des rendez-vous un jour de garde',()=>{const h=C.accueil();assert.ok(h.includes('data-k="coffre-conflits"')&&h.includes('2 rendez-vous tombent un jour de garde'))});

console.log('4. Documents : proposés une seule fois');
ctx.MHPlanning={store:()=>({importParEmpreinte:s=>s===sha('c')?{importedAt:'2026-12-01'}:null})};
C.natif({evenement:'table',table:'documents',ok:true,donnees:{version:1,documents:[
  {genre:'bulletin',mime:'application/pdf',taille:48211,sha256:sha('a'),uri:'content://fr.coffre.app.echange/document/12',debut:'2026-11-01',fin:'2026-11-30'},
  {genre:'romi',mime:'application/pdf',taille:9000,sha256:sha('b'),uri:'content://fr.coffre.app.echange/document/13'},
  {genre:'planning',mime:'application/pdf',taille:9000,sha256:sha('c'),uri:'content://fr.coffre.app.echange/document/14'}]}});
t('planning déjà importé à la main (même empreinte) non proposé',()=>assert.deepStrictEqual(C.aImporter().map(d=>d.genre),['bulletin','romi']));
t('Accueil : lien « 2 documents à importer »',()=>assert.ok(C.accueil().includes('Coffre : 2 documents à importer')));
t('Réglages : période écrite ou « période non écrite », bouton « Voir et importer »',()=>{const h=C.reglagesHtml();
  assert.ok(h.includes('du 01/11/2026 au 30/11/2026 · 47 ko')&&h.includes('période non écrite')&&(h.match(/Voir et importer/g)||[]).length===2);assert.ok(h.includes('1 déjà repris'))});
t('importer : demande le document à Coffre avec son empreinte ; un seul import à la fois',()=>{
  assert.ok(C.importer(sha('a')));assert.deepStrictEqual(appels.splice(0),['doc:'+sha('a')]);assert.ok(!C.importer(sha('b')))});
t('empreinte refusée par Android : rien n’est importé, message clair',()=>{
  C.natif({evenement:'document',uri:'content://fr.coffre.app.echange/document/12',sha256:sha('a'),ok:false,raison:'empreinte'});
  assert.ok(C.reglagesHtml().includes('ne correspond pas à son empreinte'));assert.ok(C.importer(sha('a')));appels.splice(0);
  C.natif({evenement:'document',sha256:sha('a'),ok:false,raison:'indisponible'})});

console.log('5. Lien coupé (SecurityException)');
C.natif({evenement:'table',table:'agenda',ok:false,raison:'coupe',message:'Le lien avec Coffre est coupé (lien désactivé pour MesHeures).'});
t('dit simplement, avec la marche à suivre ; anciennes données retirées',()=>{const h=C.reglagesHtml();
  assert.ok(h.includes('Le lien avec Coffre est coupé (lien désactivé pour MesHeures).')&&h.includes('Autres applications'));
  assert.equal(C.conflits().length,0);assert.equal(C.aImporter().length,0);assert.equal(C.accueil(),'')});
t('raison inconnue ou absente : message générique, jamais vide',()=>{assert.ok(T.raisonTexte('zzz').length>0);assert.ok(T.raisonTexte('ancien').includes('2.1.0'))});

console.log('6. Version et chargement');
const idx=read(path.join(A,'assets/web/index.html')),sw=read(path.join(A,'assets/web/sw.js')),home=read(path.join(S,'app-v31-home.js'));
t('module chargé par index.html et mis en cache hors ligne',()=>{assert.ok(/app-v404-coffre\.js\?v=40\.4\.0-A/.test(idx));assert.ok(/app-v404-coffre\.js\?v=40\.4\.0-A/.test(sw))});
t('bloc Coffre de l’Accueil',()=>assert.ok(/block\('Coffre', \(\) => \(window\.MHCoffre \? window\.MHCoffre\.accueil\(\) : ''\)\)/.test(home)));

console.log(fails?`\n${fails} échec(s)`:'\nTout est vert.');process.exit(fails?1:0);
