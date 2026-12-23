#!/usr/bin/env node
/*
 * V37.8.0 : données du widget Android (application réelle, Chromium, horloge contrôlée, pont Android simulé).
 * Usage : node tests/v378-widget.browser.js · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 *
 * Défauts démontrés le 22/10/2026 sur le Pixel (V37.7.0) :
 *  W1 plusieurs écritures concurrentes (app-pwa.js, V33, V34.1.2) : la dernière gagnait (« 34.1.2 », « MH30DataEngine ») ;
 *  W2 HS, brut et net suivaient la période de l'écran Paie (DB.per), pas le relevé en cours ;
 *  W3 « Net estimé » affichait le total versé ;
 *  W4 prochain service jamais transmis (« Aucune journée planifiée »).
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});

async function ouvrir(b,heure,donnees){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.install({time:new Date(heure)});
  await pg.addInitScript(d=>{window.MesHeuresAndroid={updateWidgetData:j=>{(window.__W=window.__W||[]).push(j)}};
    try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},donnees);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(14000);
  return {ctx,pg,errs};
}
const dernier=pg=>pg.evaluate(()=>{const w=window.__W||[];return w.length?JSON.parse(w[w.length-1]):null});

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  try{
    console.log('1. Relevé de référence 24/08 → 20/09/2026, le 10/09 à 12h ; écran Paie réglé sur une AUTRE période (27/07)');
    {const {ctx,pg,errs}=await ouvrir(b,'2026-09-10T12:00:00',{s:R1.s,days:R1.days,periods:[],per:{start:'2026-07-27',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
      const tous=await pg.evaluate(()=>(window.__W||[]).map(j=>{try{return JSON.parse(j)}catch(e){return {}}}));
      ok(tous.length>0&&tous.every(o=>o.schema==='mesheures.widget.v378'),'W1 : une seule source, chaque envoi au widget au format v378 ('+tous.length+' envoi(s), formats : '+[...new Set(tous.map(o=>o.schema||o.version))].join(', ')+')');
      ok(!tous.some(o=>o.version==='34.1.2'||o.source==='MH30DataEngine'),'W1 : plus d’envoi V34.1.2 ni V33');
      const w=await dernier(pg);
      const ref=await pg.evaluate(()=>{const G=calcPer('2026-08-24',2).G,B=brutOf(G),P=mhCurrentPaySummary();
        return {tte:Math.round(G.tte),h25:Math.round(G.h25),h50:Math.round(G.h50),brut:Math.round(B.tot*100),net:Math.round(B.netSal*100),total:Math.round(B.netEst*100),paieStart:P.start,paieBrut:Math.round(P.grossEst*100)}});
      ok(w.releve&&w.releve.debut==='2026-08-24'&&w.releve.fin==='2026-09-20','W2 : relevé en cours 24/08 → 20/09 (écran Paie sur '+ref.paieStart+')');
      ok(w.releve.tteMin===10075,'relevé : TTE 167h55 (référence) : '+w.releve.tteMin+' min');
      ok(w.releve.tteMin===ref.tte&&w.releve.hs25Min===ref.h25&&w.releve.hs50Min===ref.h50,'relevé : TTE, HS 25 %, HS 50 % = calcPer du relevé ('+w.releve.hs25Min+' / '+w.releve.hs50Min+' min)');
      ok(w.releve.brutCents===ref.brut&&w.releve.brutCents!==ref.paieBrut,'W2 : brut = celui du relevé ('+ref.brut/100+' €), pas celui de l’écran Paie ('+ref.paieBrut/100+' €)');
      ok(w.releve.netCents===ref.net&&w.releve.totalCents===ref.total&&w.releve.netCents<w.releve.totalCents,'W3 : net salaire ('+ref.net/100+' €) distinct du total versé ('+ref.total/100+' €)');
      ok(w.releve.bulletinNetCents===null,'V37.9.1-D : aucun bulletin importé : pas de net payé (le widget montre le total versé estimé)');
      const bn=await pg.evaluate(()=>{DB.bulletins=[{mois:'2026-08',net:2108.84},{mois:'2026-09',net:2722.62}];return MHWidget.donnees().releve.bulletinNetCents});
      ok(bn===272262,'V37.9.1-D : bulletin de septembre (mois de fin du relevé 24/08 → 20/09) : net payé 2 722,62 € repris, août ignoré ('+bn+')');
      await pg.evaluate(()=>{DB.bulletins=[]});
      const sem=await pg.evaluate(()=>{let t=0;for(let i=0;i<7;i++)t+=cd(addD('2026-09-07',i)).tte;return Math.round(t)});
      ok(w.semaine.debut==='2026-09-07'&&w.semaine.fin==='2026-09-13'&&w.semaine.tteMin===sem&&w.semaine.maxMin===2880,'semaine du 07/09 : '+w.semaine.tteMin+' min, plafond 48 h');
      const js=await pg.evaluate(()=>[0,1,2,3,4,5,6].map(i=>{const k=addD('2026-09-07',i);return {date:k,tte:Math.round(cd(k).tte),t:(DB.days[k]||{}).t||''}}));
      ok(w.semaine.jours.length===7&&w.semaine.jours.every((x,i)=>x.date===js[i].date&&x.tteMin===js[i].tte&&x.type===js[i].t)&&w.semaine.jourMaxMin===600,
        'V37.8.0 : sept jours de la semaine, TTE de chacun = moteur ('+w.semaine.jours.map(x=>x.date.slice(8)+':'+(x.tteMin||x.texte||'—')).join(' ')+'), maximum quotidien 10 h');
      const j=await pg.evaluate(()=>({t:DB.days['2026-09-10'].t,tte:Math.round(cd('2026-09-10').tte),amp:Math.round(cd('2026-09-10').amp)}));
      ok(w.date==='2026-09-10'&&w.jour.type===j.t&&w.jour.tteMin===j.tte&&w.jour.ampMin===j.amp&&!w.jour.enService,'aujourd’hui (10/09) : '+w.jour.libelle+', TTE '+w.jour.tteMin+' min, pas de service en cours');
      /* V37.8.1-B : bandeau Quatorzaine de l'Accueil repris par le widget, mêmes chiffres que l'écran */
      const acc=await pg.evaluate(()=>{const q=document.querySelector('.mh31-quat');if(!q)return null;
        const tx=s=>(q.querySelector(s)||{}).textContent||'';return {tete:tx('.mh31-quat-head'),ligne:tx('.mh31-quat-row'),brut:tx('.mh31-quat-pay b')}});
      const fh=m=>Math.floor(m/60)+'h'+String(m%60).padStart(2,'0');
      ok(!!acc&&!!w.quatorzaine&&w.quatorzaine.debut==='2026-09-07'&&w.quatorzaine.fin==='2026-09-20','V37.8.1-B : quatorzaine en cours 07/09 → 20/09 transmise (Accueil : « '+(acc&&acc.tete)+' »)');
      if(acc&&w.quatorzaine){const q=w.quatorzaine;
        /* V40.3.0 : le bandeau du détail montre la base des HS (congés payés compris) : baseHsMin ; tteMin = travail seul */
        ok(acc.tete.includes(fh(q.baseHsMin)+' / '+fh(q.objectifMin))&&q.objectifMin===4200,'V37.8.1-B : '+fh(q.baseHsMin)+' / '+fh(q.objectifMin)+' = Accueil (base des HS)');
        const nb=t=>t.replace(/[\s\u00a0\u202f]+/g,' ');
        ok(nb(acc.ligne).includes('Restant '+fh(q.restantMin))&&nb(acc.ligne).includes('25 % '+fh(q.hs25Min))&&nb(acc.ligne).includes('50 % '+fh(q.hs50Min)),'V37.8.1-B : restant '+fh(q.restantMin)+', HS 25 % '+fh(q.hs25Min)+', HS 50 % '+fh(q.hs50Min)+' = Accueil (« '+nb(acc.ligne)+' »)');
        const brutAcc=Math.round(parseFloat(nb(acc.brut).replace(/[^0-9,]/g,'').replace(',','.'))*100);
        ok(q.brutCents===brutAcc&&q.brutCents>0,'V37.8.1-B : brut '+q.brutCents/100+' € = Accueil (« '+acc.brut.trim()+' »)');
        const per=await pg.evaluate(()=>{const r=calcPer('2026-09-07',1).Q[0];return Math.round(r.seuil??r.tte)});
        ok(q.baseHsMin===per,'V37.8.1-B : TTE retenu pour les HS = calcPer de la quatorzaine ('+q.baseHsMin+' min)');
        const trav=await pg.evaluate(()=>Math.round(calcPer('2026-09-07',1).Q[0].tte));
        ok(q.tteMin===trav&&q.congesMin===q.baseHsMin-q.tteMin,'V40.3.0 : barre Quat. = travail seul ('+q.tteMin+' min), congés comptés à part ('+q.congesMin+' min)')}
      /* lecture seule : construire les données ne crée ni ne modifie aucune journée */
      const ro=await pg.evaluate(()=>{const a=localStorage.getItem('mesheures_v3'),n=Object.keys(DB.days).length;for(let i=0;i<5;i++)MHWidget.donnees();return a===localStorage.getItem('mesheures_v3')&&n===Object.keys(DB.days).length});
      ok(ro,'lecture seule : stockage et journées inchangés');
      const n0=await pg.evaluate(()=>(window.__W||[]).length);await pg.evaluate(()=>{MHWidget.envoyer();MHWidget.envoyer();mhRefresh('test')});await pg.clock.runFor(1000);
      ok(await pg.evaluate(()=>(window.__W||[]).length)===n0,'rien de nouveau : aucun envoi supplémentaire (contenu identique)');
      /* le résumé réel, lu par le modèle Android (JVM) : même chaîne de bout en bout */
      if(require('child_process').spawnSync('javac',['-version']).status===0){
        const f=path.join(require('os').tmpdir(),'mh-widget-reel.json');fs.writeFileSync(f,await pg.evaluate(()=>window.__W[window.__W.length-1]));
        const r=require('child_process').spawnSync('node',[path.join(__dirname,'v378-widget-android.test.js')],{env:{...process.env,MH_WIDGET_JSON:f},encoding:'utf8'});
        const l=(r.stdout||'').split('\n').filter(x=>/application réelle|167h55|brut « |quatorzaine : /.test(x));
        ok(r.status===0&&l.some(x=>/ok .*Relevé 24\/08 → 20\/09.*TTE 167h55 · HS 25 % 32h00 · HS 50 % 30h55/.test(x))&&l.some(x=>/ok .*Quatorzaine 07\/09 → 20\/09/.test(x)),'résumé réel lu par le modèle Android : '+(l.filter(x=>/ok|FAIL/.test(x)).map(x=>x.trim()).join(' ; ')||'aucune ligne'))}
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Service en cours le 22/10 (démarrage manuel 08:15), puis prochain service programmé');
    {const {ctx,pg,errs}=await ouvrir(b,'2026-10-22T08:15:00',{s:R1.s,days:{},periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
      await pg.evaluate(()=>MH30Live.start());await pg.clock.runFor(16*60000+5000);
      let w=await dernier(pg);
      ok(w.jour.enService&&w.jour.deb==='08:15'&&w.jour.debutEpoch===new Date('2026-10-22T08:15:00').getTime(),'08:31 : en service depuis 08:15, début transmis pour le chronomètre');
      ok(w.jour.tteMin>=15&&w.jour.tteMin<=16,'08:31 : TTE du service transmis sans action (rafraîchi chaque minute) : '+w.jour.tteMin+' min');
      ok(w.releve.debut==='2026-10-19'&&w.releve.fin==='2026-11-15','relevé en cours 19/10 → 15/11 (écran Paie sur 21/09)');
      await pg.evaluate(()=>MHProgrammation.programmer('2026-10-23',{deb:'08:00',fin:'18:00'}));await pg.clock.runFor(1000);
      w=await dernier(pg);
      ok(w.prochain&&w.prochain.date==='2026-10-23'&&w.prochain.source==='programme'&&w.prochain.deb==='08:00'&&w.prochain.fin==='18:00','W4 : prochain service transmis : 23/10 08:00 → 18:00 (programmé)');
      await pg.evaluate(()=>MH30Live.stop());await pg.clock.runFor(1000);
      w=await dernier(pg);
      ok(!w.jour.enService&&w.jour.debutEpoch===0&&w.jour.fin,'arrêt : plus de service en cours, fin '+w.jour.fin);
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('4. V37.8.1-D : estimation du widget (application fermée) = calcul réel de l’application, 5 h plus tard');
    if(require('child_process').spawnSync('javac',['-version']).status===0){
      const jours={};for(const k of ['2026-10-19','2026-10-20','2026-10-21','2026-10-22','2026-10-23','2026-10-24'])jours[k]={t:'T',deb:'07:00',fin:'18:00',p:[{d:'12:00',f:'12:30'}],panier:'NON'};
      const {ctx,pg,errs}=await ouvrir(b,'2026-10-26T07:00:00',{s:R1.s,days:jours,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
      await pg.evaluate(()=>{MH30Live.start();const d=DB.days['2026-10-26'];d.p=[{d:'12:00',f:'12:30'}];d.panier='NON';save();mhRefresh('test')});
      await pg.clock.fastForward('03:00:00');await pg.clock.runFor(61000);
      const w1=await dernier(pg);
      await pg.clock.fastForward('05:00:00');await pg.clock.runFor(61000);
      const w2=await dernier(pg);
      ok(w1.jour.enService&&w2.jour.enService&&w2.genereLe-w1.genereLe>=4.9*3600000,'deux calculs de l’application pendant le service : '+new Date(w1.genereLe).toTimeString().slice(0,5)+' et '+new Date(w2.genereLe).toTimeString().slice(0,5));
      ok(Array.isArray(w1.jour.pauses)&&w1.jour.pauses.length===1&&w1.jour.pauses[0][0]===new Date('2026-10-26T12:00:00').getTime(),'pause saisie 12h00 → 12h30 transmise avant d’être commencée');
      const tx=w1.quatorzaine&&w1.quatorzaine.tauxHeureCents;
      ok(tx&&tx.nor>0&&Math.abs(tx.h25-tx.nor*1.25)<=1&&Math.abs(tx.h50-tx.nor*1.5)<=1&&w1.quatorzaine.hs25MaxMin===R1.s.pl*60,'brut d’une heure (moteur de paie) : normale '+(tx&&tx.nor/100)+' €, HS 25 % '+(tx&&tx.h25/100)+' €, HS 50 % '+(tx&&tx.h50/100)+' € ; plafond HS 25 % '+(w1.quatorzaine&&w1.quatorzaine.hs25MaxMin/60)+' h');
      ok(w1.quatorzaine.tteMin<4200&&w2.quatorzaine.tteMin>4200,'le palier de 70 h est franchi entre les deux calculs ('+w1.quatorzaine.tteMin+' → '+w2.quatorzaine.tteMin+' min)');
      const os=require('os'),cp=require('child_process'),out=fs.mkdtempSync(path.join(os.tmpdir(),'mhe-')),J=path.join(__dirname,'../app/src/main/java/com/mesheures/app');
      const c=cp.spawnSync('javac',['-encoding','UTF-8','-d',out,path.join(J,'programmation/ProgrammationPlan.java'),path.join(J,'programmation/ActionsPlan.java'),path.join(J,'widget/WidgetModele.java'),path.join(__dirname,'android/WidgetEstimation.java')],{encoding:'utf8'});
      ok(c.status===0,'compilation WidgetModele '+(c.status===0?'':c.stderr));
      const vue=(o,quand)=>{const f=path.join(out,'r'+quand+'.json');fs.writeFileSync(f,JSON.stringify(o));
        const r=cp.spawnSync('java',['-Dfile.encoding=UTF-8','-Dstdout.encoding=UTF-8','-cp',out,'WidgetEstimation',f,String(quand)],{encoding:'utf8'});
        return Object.fromEntries((r.stdout||'').trim().split('\n').map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]))};
      const est=vue(w1,w2.genereLe),off=vue(w2,w2.genereLe),E='≈ ';
      ok(off.estimationMin==='0'&&est.estimationMin===String(Math.round((w2.jour.tteMin-w1.jour.tteMin))),'estimation : + '+est.estimationMin+' min = TTE recalculé par l’application (+ '+(w2.jour.tteMin-w1.jour.tteMin)+' min, pause déduite)');
      for(const k of ['semaineTotal','quatorzaineTotal','quatorzaineDetail','quatorzaineMontant','releve','brut','net','releveNet'])
        ok(est[k]===E+off[k],k+' : estimé « '+est[k]+' » = calcul de l’application « '+off[k]+' »');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}
    else console.log('  --  javac indisponible : partie 4 ignorée');

    console.log('5. V37.9.0 : dimanche 01/11 férié coché, 10h → 23h : panier Auto, nuit, IDAJ, férié estimés = calcul de l’application');
    if(require('child_process').spawnSync('javac',['-version']).status===0){
      const jours={};for(const k of ['2026-10-19','2026-10-20','2026-10-21','2026-10-22','2026-10-23'])jours[k]={t:'T',deb:'07:00',fin:'18:00',p:[{d:'12:00',f:'12:30'}],panier:'NON'};
      const s5={...R1.s,nuitMaj:25,dimPrime:20};
      const {ctx,pg,errs}=await ouvrir(b,'2026-11-01T10:00:00',{s:s5,days:jours,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
      await pg.evaluate(()=>{MH30Live.start();const d=DB.days['2026-11-01'];d.p=[{d:'13:00',f:'13:30'}];d.fer=true;delete d.panier;save();mhRefresh('test')});
      await pg.clock.fastForward('00:55:00');await pg.clock.runFor(61000);
      const w1=await dernier(pg);
      await pg.clock.fastForward('12:00:00');await pg.clock.runFor(61000);
      const w2=await dernier(pg);
      const g=await pg.evaluate(()=>{const r=cd('2026-11-01');return {ir:r.ir,nuit:r.nuit,idaj:r.idaj,fer:r.fer,dim:r.dim}});
      ok(w1.jour.repas&&w1.jour.repas.choix==='AUTO'&&w1.jour.repas.compte===0&&w1.jour.ferie===true&&w1.regles&&w1.regles.nuit[0]===21*60,'11h : panier Auto pas encore compté, férié coché, plage de nuit 21h transmise');
      /* V39.2.0 : dimanche férié coché (hors 1er mai) : l'indemnité de dimanche ne se cumule pas avec le férié (CCN annexe I, art. 7 quater) */
      /* V39.3.1 : service de 10h à 23h = plages du midi et du soir couvertes : 2 paniers (un par repas) */
      ok(g.ir===2&&g.nuit>0&&g.idaj>0&&g.fer>0&&g.dim===0,'23h, calcul de l’application : panier '+g.ir+', nuit '+g.nuit+' min, IDAJ '+g.idaj+' min, férié '+g.fer+' min, pas d’indemnité dimanche en plus (non-cumul)');
      const os=require('os'),cp=require('child_process'),out=fs.mkdtempSync(path.join(os.tmpdir(),'mhe5-')),J=path.join(__dirname,'../app/src/main/java/com/mesheures/app');
      cp.spawnSync('javac',['-encoding','UTF-8','-d',out,path.join(J,'programmation/ProgrammationPlan.java'),path.join(J,'programmation/ActionsPlan.java'),path.join(J,'widget/WidgetModele.java'),path.join(__dirname,'android/WidgetEstimation.java')],{encoding:'utf8'});
      const vue=(o,quand)=>{const f=path.join(out,'r'+quand+'.json');fs.writeFileSync(f,JSON.stringify(o));
        const r=cp.spawnSync('java',['-Dfile.encoding=UTF-8','-Dstdout.encoding=UTF-8','-cp',out,'WidgetEstimation',f,String(quand)],{encoding:'utf8'});
        return Object.fromEntries((r.stdout||'').trim().split('\n').map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]))};
      const est=vue(w1,w2.genereLe),off=vue(w2,w2.genereLe),E='≈ ';
      ok(est.estimationMin===String(w2.jour.tteMin-w1.jour.tteMin),'estimation : + '+est.estimationMin+' min = TTE recalculé (+ '+(w2.jour.tteMin-w1.jour.tteMin)+' min)');
      for(const k of ['quatorzaineMontant','brut','net','releveNet'])ok(est[k]===E+off[k],k+' : estimé « '+est[k]+' » = calcul de l’application « '+off[k]+' » (panier, nuit, IDAJ, férié compris)');
      ok(/ net$/.test(off.releveNet||'')&&w2.quatorzaine.tauxHeureCents.irVerse>w2.quatorzaine.tauxHeureCents.ir,'V37.9.1-D : net du relevé « '+off.releveNet+' » ; un panier IR ajoute '+w2.quatorzaine.tauxHeureCents.irVerse/100+' € au total versé (part exonérée comprise)');
      for(const k of ['semaineTotal','quatorzaineTotal','quatorzaineDetail','releve'])ok(est[k]===E+off[k],k+' : « '+est[k]+' »');
      /* contrôle : sans ces éléments, l'estimation du brut serait fausse (le test serait sans objet) */
      const sans=JSON.parse(JSON.stringify(w1));delete sans.regles;sans.jour.ferie=false;sans.jour.repas={choix:'NON',compte:0};
      ok(vue(sans,w2.genereLe).quatorzaineMontant!==est.quatorzaineMontant,'sans panier, nuit, IDAJ et férié, le brut estimé diffère : ces éléments comptent');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}
    else console.log('  --  javac indisponible : partie 5 ignorée');

    console.log('3. Sans pont Android (navigateur) : aucune erreur, rien envoyé');
    {const ctx=await b.newContext({serviceWorkers:'block'}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(1500);
      ok(await pg.evaluate(()=>MHWidget.envoyer()===false&&!!MHWidget.donnees()),'envoyer() sans pont : false ; donnees() disponible');
      ok(!errs.length,'aucune erreur JavaScript');await ctx.close()}
  }finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.8.0 (widget) : OK');process.exit(fails?1:0);
})();
