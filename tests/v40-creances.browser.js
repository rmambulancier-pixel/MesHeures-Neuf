#!/usr/bin/env node
/*
 * V40 · E4 : compteur de créance, et régression E3 sur le férié du 15/08/2026 (Chromium, copie anonymisée des pièces réelles).
 *
 * Régression (signalée sur le Pixel le 13/12/2026) : « Férié travaillé le 15/08/2026 : majoration non retrouvée, 109,82 € ».
 * Cause : le bulletin de septembre, importé avant la V39.9.0, n'a pas le champ « ferieH » (lu depuis la 39.9.0) ; le
 * détecteur le prenait pour un bulletin sans majoration et chiffrait les 7h50 de MesHeures (7,83 h × 14,02 €).
 * Attendu : la majoration (14 h) est retrouvée dans le texte lu conservé avec le bulletin ; aucune alerte ; la différence
 * de saisie (7h50 dans MesHeures, 14 h payées) est signalée pour information, sans montant. Sans texte lu : « à vérifier »,
 * sans montant. Majoration payée en partie : seul le reste est chiffré.
 *
 * E4 : écarts chiffrés nés « constatés » (dont les journées absentes de septembre et de novembre), brut et net estimés,
 * droits en repos, prescription (3 ans, L3245-1, à compter de la fin du mois de paie), alerte six mois avant ;
 * « C'est bon » refusé pour un écart chiffré : choix explicite régularisé, réclamé ou abandonné, daté, conservé.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const FX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/e3-anonymise.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.mjs':'text/javascript','.wasm':'application/wasm'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const cle=d=>d.periodStart+'_'+d.periodEnd;
async function ouvrir(b,db,romi,avant){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.addInitScript(([db,romi])=>{if(sessionStorage.getItem('s'))return;sessionStorage.setItem('s','1');
    localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi))},[db,romi]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(()=>window.MHCreances&&window.MHAnomaliesEmployeur&&window.MHPreuves&&MHPreuves.etat().tete,null,{timeout:20000});
  if(avant)await pg.evaluate(avant[0],avant[1]);
  return {ctx,pg,errs};
}
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const C=FX.clotures,sept=FX.bulletins.find(x=>x.mois==='2026-09');
    const ferie=a=>a.releves.find(r=>r.debut==='2026-07-27').constats.filter(c=>c.type==='ferie');

    console.log('1. Régression : férié du 15/08, majoration payée en septembre (bulletin importé avant la 39.9.0)');
    /* état du téléphone : relevé d'août rectifié seul (pas de version antérieure, pas de tableau lu), bulletin de septembre
       sans champ « ferieH », avec son texte lu */
    const ancien={...sept};delete ancien.ferieH;ancien._ocrDebug=[{page:1,text:'Heures supplémentaires 25% 29.00'},{page:1,text:'Majoration heures de jour férié 14.00'}];
    const base=bul=>({s:FX.s,days:FX.days,periods:[],per:{start:'2026-07-27',nb:2},bul:{},romi:{},cmp:{},bulletins:bul});
    let {ctx,pg,errs}=await ouvrir(b,base(FX.bulletins.filter(x=>x.mois!=='2026-09').concat([ancien])),{[cle(C.aoutRectifie)]:{data:C.aoutRectifie}});
    let f=ferie(await pg.evaluate(()=>MHAnomaliesEmployeur.analyser()));
    ok(!f.some(c=>c.niveau==='ecart')&&!f.some(c=>c.euros!=null),'aucune alerte ni montant pour le 15/08 ('+f.map(c=>c.titre).join(' | ')+')');
    ok(f.length===1&&f[0].niveau==='info'&&/14 h au bulletin de septembre 2026/.test(f[0].detail)&&/MesHeures n’a que 7h50 \(06:30 → 14:20\) ce jour-là pour 14h00 payées : saisie MesHeures à vérifier/.test(f[0].detail),
      'information : majoration de 14 h retrouvée dans le texte du bulletin ; 7h50 dans MesHeures, saisie à vérifier');
    ok(await pg.evaluate(()=>MHAnomaliesEmployeur._test.ferieBulletin({mois:'2026-09',_ocrDebug:[{text:'MAJORATION HEURES DE JOUR FERIE 14,00 14,0200'}]})===14&&
      MHAnomaliesEmployeur._test.ferieBulletin({mois:'2026-09',ferieH:null})===null&&MHAnomaliesEmployeur._test.ferieBulletin({mois:'2026-09'})===undefined),
      'lecture de la majoration : champ, texte lu (majuscules, virgule), ligne absente (null), non vérifiable (undefined)');
    ok(!(await pg.evaluate(()=>MHCreances.liste())).some(c=>c.type==='ferie'),'le 15/08 n’entre pas dans le compteur de créance');
    await ctx.close();

    ({ctx,pg,errs}=await ouvrir(b,base(FX.bulletins.filter(x=>x.mois!=='2026-09').concat([{...sept,ferieH:undefined}].map(x=>{const y={...x};delete y.ferieH;return y}))),{[cle(C.aoutRectifie)]:{data:C.aoutRectifie}}));
    f=ferie(await pg.evaluate(()=>MHAnomaliesEmployeur.analyser()));
    ok(f.length===1&&f[0].niveau==='info'&&f[0].certitude==='à vérifier'&&f[0].euros==null&&/Réimporte ce bulletin/.test(f[0].detail),'bulletin ancien sans texte lu : « à vérifier », sans montant');
    await ctx.close();

    ({ctx,pg,errs}=await ouvrir(b,base(FX.bulletins.map(x=>x.mois==='2026-09'?{...x,ferieH:10}:x)),{[cle(C.aoutRectifie)]:{data:C.aoutRectifie}},
      [d=>MHClotureJours.garderDetail(d),FX.details.aoutRectifie]));
    f=ferie(await pg.evaluate(()=>MHAnomaliesEmployeur.analyser()));
    ok(f.length===1&&f[0].niveau==='ecart'&&/payée en partie/.test(f[0].titre)&&/due sur 14h00 \(relevé employeur\), payée sur 10h00 : reste 4h00/.test(f[0].detail)&&f[0].euros===56.08,
      'copie modifiée : 10 h payées pour 14 h au relevé : reste 4h00 × 14,02 € = 56,08 € ('+(f[0]&&f[0].euros)+')');
    await ctx.close();

    console.log('2. Compteur de créance');
    const romi={};[C.aoutInitial,C.septembre,C.novembre].forEach(d=>{romi[cle(d)]={data:d}});
    ({ctx,pg,errs}=await ouvrir(b,base(FX.bulletins),romi,[F=>{[F.details.aoutInitial,F.details.septembre,F.details.novembre].forEach(MHClotureJours.garderDetail);MHRomiJournalier.stock.enregistrer(F.decompteOctobre)},FX]));
    let L=await pg.evaluate(()=>MHCreances.liste('2026-12-13'));
    const j=(deb,t)=>L.find(c=>c.periode.debut===deb&&c.type===t);
    ok(j('2026-08-24','jours_absents')&&j('2026-08-24','jours_absents').statut==='constate'&&j('2026-08-24','jours_absents').euros===329.47,'septembre : samedis absents, 329,47 €, statut constaté à la naissance');
    ok(j('2026-10-19','jours_absents')&&j('2026-10-19','jours_absents').statut==='constate'&&j('2026-10-19','jours_absents').euros===692.82,'novembre : samedis absents, 692,82 €, statut constaté à la naissance');
    ok(L.every(c=>c.statut==='constate')&&L.every(c=>c.net===Math.round(c.euros*0.787*100)/100),'tous constatés ; net estimé = brut × 0,787 (Réglages)');
    const sj=j('2026-08-24','jours_absents');
    ok(sj.exigibilite==='2026-09-30'&&sj.prescription==='2029-09-30'&&sj.joursRestants===1022&&!sj.alerte,'septembre : exigible le 30/09/2026, prescrit le 30/09/2029 (1 022 jours), pas d’alerte');
    let B=await pg.evaluate(()=>MHCreances.bilan('2029-05-01'));
    ok(B.alertes.length>=1&&B.alertes.every(c=>c.joursRestants<=183)&&B.prochainePrescription.date==='2029-09-30','au 01/05/2029 : alerte six mois avant la prescription du 30/09/2029');
    B=await pg.evaluate(()=>MHCreances.bilan('2026-12-13'));
    ok(B.droitsRepos&&B.droitsRepos.heures===174.15,'droits en repos : solde RC du dernier relevé, 174,15 h');
    const total=Math.round(L.reduce((x,c)=>x+c.euros,0)*100)/100;
    ok(B.ouvert.brut===total&&B.totaux.constate.n===L.length,'total ouvert = somme des écarts constatés ('+total+' €)');

    console.log('3. « C’est bon » refusé pour un écart chiffré');
    await pg.evaluate(()=>{tab('audit')});await pg.waitForTimeout(600);
    const idN=j('2026-10-19','jours_absents').id;
    let r=await pg.evaluate(id=>{MHVerifications.collecter();const n=MHVerifications.valider(['EMPLOYEUR|'+id]);return {n,choix:!!document.getElementById('mh40cChoix'),vu:!!MHVu.vu('EMPLOYEUR|'+id)}},idN);
    ok(r.n===0&&r.choix&&!r.vu,'« C’est bon » sur les samedis de novembre : rien n’est classé, choix demandé');
    ok(await pg.evaluate(()=>[...document.querySelectorAll('#mh40cChoix [data-statut]')].map(x=>x.textContent).join()==='Régularisé,Réclamé,Abandonné'),'choix proposés : régularisé, réclamé, abandonné');
    await pg.click('#mh40cChoix [data-statut="reclame"]');
    r=await pg.evaluate(id=>({s:MHCreances.statut(id),h:DB.creances[id].historique.length,v:MHVerifications.collecter().find(x=>x.id==='EMPLOYEUR|'+id)}),idN);
    ok(r.s==='reclame'&&r.h===1&&r.v&&r.v.niveau==='i'&&/^Réclamé · /.test(r.v.titre),'réclamé : daté, historique, encore suivi dans Vérifications pour information');
    r=await pg.evaluate(()=>{MHVerifications.collecter();const c=MHVerifications.collecter().find(x=>/CONVERSION_RC\|2026-08-24/.test(x.id));return c?MHVerifications.valider([c.id]):-1});
    ok(r===1,'écart non chiffré (conversion régulière, information) : « C’est bon » fonctionne normalement');
    await pg.evaluate(id=>MHCreances.statuer(id,'regularise','payé au bulletin de décembre'),idN);
    r=await pg.evaluate(id=>({v:MHVerifications.collecter().some(x=>x.id==='EMPLOYEUR|'+id),b:MHCreances.bilan('2026-12-13').totaux.regularise,h:DB.creances[id].historique.map(x=>x.statut+':'+(x.note||'')).join(',')}),idN);
    ok(!r.v&&r.b.n===1&&r.b.brut===692.82&&r.h==='reclame:,regularise:payé au bulletin de décembre','régularisé : retiré des Vérifications, compté à part (692,82 €), historique complet');
    await pg.evaluate(()=>{tab('audit');MHCreances.rendre()});await pg.waitForTimeout(300);
    r=await pg.evaluate(()=>{const c=document.querySelector('#s-audit [data-k="creances"]');return c&&{t:c.innerText,vis:!!c.offsetParent}});
    ok(r&&r.vis&&/Ce que l’entreprise me doit/.test(r.t)&&/Régularisé \(1\)/.test(r.t)&&/Droits en repos/.test(r.t)&&/L3245-1/.test(r.t)&&/pas des créances établies/.test(r.t),'carte Analyse : totaux par statut, repos, prescription, avertissement');
    r=await pg.evaluate(async()=>JSON.stringify(MHDossierOpposable.blocs(await MHDossierOpposable.donnees('2026-10-19','2026-11-29'),{})));
    ok(/692,82 € · régularisé/.test(r),'dossier opposable : statut de l’écart');
    await pg.reload();await pg.waitForFunction(()=>window.MHCreances,null,{timeout:20000});
    ok(await pg.evaluate(id=>MHCreances.statut(id)==='regularise',idN),'statut conservé après redémarrage (DB.creances)');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V40 · E4 (créance) et régression du férié : OK');process.exit(fails?1:0);
});
