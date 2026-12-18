#!/usr/bin/env node
/*
 * V37.6.0 (lot 1) — Services programmés dans l'application réelle (Chromium, horloge contrôlée).
 * Usage : NODE_PATH=… node tests/v376-programmation.browser.js   · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 *   Avec playwright-core et le Chromium du système : CHROMIUM_PATH=/usr/bin/chromium NODE_PATH=… node tests/v376-programmation.browser.js
 *
 * IMPORTANT : test sur ordinateur (Chromium). Il ne prouve rien sur le déclenchement Android en arrière-plan, écran éteint ou
 * après redémarrage du téléphone : c'est l'objet du lot 2 (alarmes Android) et des contrôles sur le Pixel.
 * V38.0.0 : Pilotage, Intelligence, Smart Control et Compteur heures sont dans « Tout le détail » de l'Accueil : ouvert ici
 *   (mh38_accueil_detail), comme l'utilisateur l'ouvre ; contenu vérifié inchangé.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible (ni playwright ni playwright-core)');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const J='2026-10-13';
const seed=(days)=>({s:R1.s,days:days||{'2026-10-12':{t:'T',deb:'08:00',fin:'16:00',p:[{d:'12:00',f:'12:30'}]}},periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
const SHA='5a'.repeat(32);
/* fiche Prévu validée (même chemin que l'application) : 13/10 Samu, 14/10 Jour 7h */
function fichePrevu(d){const P=MHPlanning,st=P.store();
  const imp=P.creerImport({sourceType:'fichier',format:'pdf',sha256:d.sha,localRef:'idb:'+d.sha+'.pdf',size:4321,originalFileName:'planning.pdf',importedAt:'2026-10-12T09:00:00Z'});st.importEnregistrer(imp);
  const p=P.creer({importeLe:imp.importedAt,source:{nom:'planning.pdf',mime:'application/pdf',taille:4321,sha256:d.sha},periode:{debut:'2026-10-13',fin:'2026-10-14',origine:'ocr'},
    salarie:{nom:'MOREAU Jean',ligne:3,confirme:true},ligne:{ligne:3,nomLu:'MOREAU Jean',nomConf:95,cellules:['Samu','Jour 7h'].map((x,i)=>({colonne:i,texte:x,conf:95,couleur:'#1f7a3d'}))},
    ocr:{moteur:'tesseract.js',statut:'complet'},origine:{importId:imp.id,sourceSha256:d.sha,page:1,tableId:0,orientation:{exif:1,rotation180:false}}});
  const r=st.enregistrer(Object.assign(p,{id:'pl-'+d.sha.slice(0,12)+'-t0-2026-10-13'}));st.importMaj(imp.id,{planningIds:[r.id],planningId:r.id});return r.id}

async function ouvrir(b,{at,days}){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}});const pg=await ctx.newPage(),errs=[];
  pg.on('pageerror',e=>errs.push(e.message));pg.on('dialog',d=>d.accept());
  await pg.clock.install({time:new Date(at)});
  await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mh38_accueil_detail','1');localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},seed(days));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(1200);
  return {ctx,pg,errs};
}
const jour=pg=>pg.evaluate(k=>JSON.parse(localStorage.getItem('mesheures_v3')).days[k]||null,J);
const relancer=async(pg)=>{await pg.reload();await pg.clock.runFor(1200)};
(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+'). Indiquer son chemin : CHROMIUM_PATH=/usr/bin/chromium');srv.close();process.exit(2)}
  console.log('Navigateur : '+b.version());
  try{
    console.log('Programmer depuis l’écran de la journée (12/10 à 22:00, pour le 13/10 07:00 → 15:00)');
    let {ctx,pg,errs}=await ouvrir(b,{at:'2026-10-12T22:00:00'});
    await pg.evaluate(k=>mhOpenDay(k),J);await pg.clock.runFor(300);await pg.evaluate(()=>{const d=document.querySelector('[data-k="programmer"]');if(d)d.open=true}); /* V39.5.2 : repliée le jour même */
    ok(await pg.locator('[data-k="prog-carte"]').count()===1,'carte « Programmer le service » affichée pour une journée future');
    await pg.fill('[data-k="prog-deb"]','07:00');await pg.fill('[data-k="prog-fin"]','15:00');await pg.click('[data-k="prog-valider"]');await pg.clock.runFor(300);
    let d=await jour(pg);ok(d&&d.prog&&d.prog.deb==='07:00'&&d.prog.fin==='15:00'&&d.prog.etat==='programme','programmation enregistrée (07:00 → 15:00)');
    ok(!d.deb&&!d.fin&&!d.running,'aucune journée réelle créée');
    ok(/Programmé[^]*07:00[^]*15:00/.test(await pg.locator('[data-k="prog-carte"]').innerText()),'la carte affiche la programmation');
    await pg.evaluate(()=>tab('home'));await pg.clock.runFor(300);
    ok(/prochain service \(programmé\)\s+\S+\s+13\/10 · 07:00 → 15:00/i.test((await pg.locator('#s-home').innerText()).replace(/\s+/g,' ')),'Accueil : prochain service programmé');

    console.log('Le lendemain : application laissée ouverte de 06:59 à 07:01');
    await pg.clock.setSystemTime(new Date(J+'T06:59:00'));await relancer(pg);
    d=await jour(pg);ok(!d.running&&!d.deb,'06:59 : pas encore démarré');
    await pg.clock.runFor(61000);await pg.clock.runFor(400);
    d=await jour(pg);ok(d.running===true&&d.deb==='07:00'&&d.t==='T','07:00 : démarré automatiquement, sans appui (minuterie de l’application ouverte)');
    await pg.clock.runFor(60000);await pg.evaluate(()=>tab('home'));await pg.clock.runFor(400);
    const clock=(await pg.locator('#s-home [data-live-clock]').first().innerText()).trim();ok(clock==='0h01','07:01 : Accueil, chrono du service 0h01 ('+clock+')');
    ok(/Arrêter/.test(await pg.locator('#s-home [data-live-action]').first().innerText()),'Accueil : bouton « Arrêter le service » (service actif)');
    /* TTE de l'écran Journée pendant le service : dépend des défauts D1 / D2 du moteur, testés par tests/v376-service-en-cours.browser.js */

    console.log('Fermeture et réouverture');
    await relancer(pg);await relancer(pg);d=await jour(pg);
    ok(d.running===true&&d.deb==='07:00'&&d.prog.etat==='demarre','deux relances : état inchangé, aucun double démarrage');
    ok(await pg.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('mesheures_v3')).days).filter(k=>k>='2026-10-13').length)===1,'aucune journée en double');

    console.log('Arrêt automatique (application rouverte à 15:20)');
    await pg.clock.setSystemTime(new Date(J+'T15:20:00'));await relancer(pg);d=await jour(pg);
    ok(d.running===false&&d.fin==='15:00'&&d.prog.etat==='cloture','clôturé à 15:00 (heure programmée, pas l’heure d’ouverture)');
    ok(errs.length===0,'aucune erreur JavaScript ('+errs.join(' | ')+')');await ctx.close();

    console.log('Réveil tardif : rien ouvert entre 22:00 et 09:30');
    ({ctx,pg,errs}=await ouvrir(b,{at:'2026-10-12T22:00:00'}));
    await pg.evaluate(k=>MHProgrammation.programmer(k,{deb:'07:00',fin:'15:00',type:'T'}),J);
    await pg.clock.setSystemTime(new Date(J+'T09:30:00'));await relancer(pg);d=await jour(pg);
    ok(d.running===true&&d.deb==='07:00','ouverture à 09:30 : service compté depuis 07:00');
    await pg.evaluate(()=>mhOpenDay('2026-10-13'));await pg.clock.runFor(300);
    ok(/2h30 TTE/.test((await pg.locator('#dKpi').innerText()).replace(/\s+/g,' ')),'TTE de la journée 2h30 à 09:30');await ctx.close();

    console.log('Annulation avant le début');
    ({ctx,pg,errs}=await ouvrir(b,{at:'2026-10-12T22:00:00'}));
    await pg.evaluate(k=>{MHProgrammation.programmer(k,{deb:'07:00',fin:'15:00'});mhOpenDay(k)},J);await pg.clock.runFor(300);
    await pg.click('[data-k="prog-annuler"]');await pg.clock.runFor(300);
    const ok2=await pg.locator('[data-k="mh-dialogue-ok"]').count();if(ok2){await pg.click('[data-k="mh-dialogue-ok"]');await pg.clock.runFor(300)}
    await pg.clock.setSystemTime(new Date(J+'T16:00:00'));await relancer(pg);d=await jour(pg);
    ok(!d||(!d.prog&&!d.deb&&!d.running),'programmation annulée : aucune journée réelle le 13/10');await ctx.close();

    console.log('Programmer depuis Prévu (Samu le 13/10)');
    ({ctx,pg,errs}=await ouvrir(b,{at:'2026-10-12T22:00:00'}));
    await pg.evaluate(fichePrevu,{sha:SHA});await pg.evaluate(k=>mhOpenDay(k),J);await pg.clock.runFor(300);
    const btn=pg.locator('[data-k="prog-prevu"]');ok(await btn.count()===1&&/Samu[^]*08:00[^]*20:00/.test(await btn.innerText()),'bouton « Reprendre Prévu : Samu 08:00 → 20:00 »');
    await btn.click();await pg.clock.runFor(200);await pg.click('[data-k="prog-valider"]');await pg.clock.runFor(300);
    d=await jour(pg);ok(d.prog&&d.prog.deb==='08:00'&&d.prog.fin==='20:00'&&d.prog.source&&d.prog.source.type==='prevu'&&d.prog.source.libelle==='Samu'&&/^pl-/.test(d.prog.source.planningId||''),'programmation Samu enregistrée avec sa provenance Prévu');
    const plan=await pg.evaluate(()=>localStorage.getItem('mh_planning_v372'));
    await pg.evaluate(k=>mhOpenDay('2026-10-14'),J);await pg.clock.runFor(300);
    ok(await pg.locator('[data-k="prog-prevu"]').count()===0,'« Jour 7h » (sans horaires) : pas de reprise automatique, saisie manuelle');
    await pg.evaluate(()=>tab('paie'));await pg.clock.runFor(300);   /* V39.9.8 : Pilotage dans Paie › Détail du calcul */
    const h=(await pg.locator('#mh40Detail').innerText()).replace(/\s+/g,' ');
    const m=h.match(/SERVICES À VENIR (\d+)/i);   /* V37.7 : libellé affiché en casse de phrase */ok(m&&m[1]==='2','pilotage : 13/10 (programmé, aussi Samu dans Prévu) + 14/10 (Jour 7h) = 2 services, aucun doublon ('+(m&&m[1])+')');
    ok(await pg.evaluate(()=>localStorage.getItem('mh_planning_v372'))===plan,'stockage Prévu jamais modifié');await ctx.close();

    console.log('Copier la veille ne recopie pas la programmation');
    ({ctx,pg,errs}=await ouvrir(b,{at:'2026-10-12T22:00:00'}));
    await pg.evaluate(()=>{MHProgrammation.programmer('2026-10-13',{deb:'07:00',fin:'15:00'});mhOpenDay('2026-10-14');dupliConfirm()});await pg.clock.runFor(300);
    const okb=await pg.locator('[data-k="mh-dialogue-ok"]').count();if(okb){await pg.click('[data-k="mh-dialogue-ok"]');await pg.clock.runFor(300)}
    const d14=await pg.evaluate(()=>JSON.parse(localStorage.getItem('mesheures_v3')).days['2026-10-14']);
    ok(d14&&!d14.prog,'14/10 copié depuis le 13/10 : sans programmation');ok(errs.length===0,'aucune erreur JavaScript');await ctx.close();
  }finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.6.0 (services programmés) : OK');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
