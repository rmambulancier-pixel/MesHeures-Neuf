#!/usr/bin/env node
/*
 * V37.6.0-F — Anomalies « Vu, rien à traiter » dans l'application réelle (Chromium), et deux corrections d'affichage.
 *  - Accueil (Smart Control) : bouton, fenêtre de confirmation avec motif, compteurs sans l'anomalie vue, score inchangé,
 *    partie « Vues, rien à traiter » ; critique ignorable ; pastille d'en-tête ; persistance après rechargement ;
 *  - Paie : liste des anomalies de la période et compte sans les anomalies vues, « Rétablir » ;
 *  - journée modifiée : l'anomalie revient ; Dossier : les anomalies vues restent, avec la mention ;
 *  - ROMI1 ↔ MesHeures : la colonne ROMI1 affichait des minutes comme des heures (« 9015,00 h » pour 150,25 h) ;
 *  - Feuille de route : le texte citait encore le lieu ENT / DOM / EXT des pauses.
 * Usage : node tests/v376-anomalies-vues.browser.js · 0 = OK, 1 = échec, 2 = Playwright/Chromium indisponible.
 * V38.0.0 : Pilotage, Intelligence, Smart Control et Compteur heures sont dans « Tout le détail » de l'Accueil : ouvert ici
 *   (mh38_accueil_detail), comme l'utilisateur l'ouvre ; contenu vérifié inchangé.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const ouvrirGroupes=require('./lib/groupes-ouverts');/* V39.0.0 : groupes Paie / Réglages ouverts */
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const day=(deb,fin,p)=>({t:'T',deb,fin,p:p||[],mealV:3,panier:'NON'});
const DAYS=Object.assign({},R1.days);
['2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-09'].forEach(k=>DAYS[k]=day('07:00','15:40',[{d:'12:00',f:'12:30'}]));
DAYS['2026-10-10']=day('07:00','15:50',[{d:'12:00',f:'12:30'}]);   /* semaine du 05/10 : 49h10 */
DAYS['2026-10-02']=day('07:00','18:30',[{d:'12:00',f:'12:30'}]);   /* V40.7.0 : second point « à vérifier » (TTE 11h), la pause n'en étant plus un */
DAYS['2026-10-13']=day('12:00','19:00');                            /* 7h sans pause */
DAYS['2026-10-14']=day('04:45','06:00');                            /* repos de 9h45 */
let b,port;
async function ouvrir(ctx){
  const pg=await ouvrirGroupes(await ctx.newPage()),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.setFixedTime(new Date('2026-10-16T10:00:00'));
  await pg.goto(`http://127.0.0.1:${port}/index.html`);await pg.waitForTimeout(1500);
  await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(400);   /* V39.9.8 : Smart Control dans Paie › Détail du calcul */
  pg.errs=errs;return pg;
}
const sc=pg=>pg.evaluate(()=>{const c=document.querySelector('.mh37-card');if(!c)return null;const n=[...c.querySelectorAll('.mh31-count strong')].map(x=>+x.textContent);
  return {bad:n[0],warn:n[1],ok:n[2],score:(c.querySelector('.mh31-badge')||{}).textContent,vues:(c.querySelector('[data-k="vues"] summary')||{}).textContent||'',texte:c.innerText}});
const badge=pg=>pg.evaluate(()=>{const x=document.getElementById('hBadge');return x&&x.style.display!=='none'?+x.textContent:0});
async function voir(pg,groupe,id,motif){
  await pg.evaluate(g=>{const s=[...document.querySelectorAll('.mh37-card summary')].find(x=>x.innerText.includes(g));let e=s&&s.parentElement;
    while(e&&!e.classList.contains('mh37-card')){if(e.tagName==='DETAILS')e.open=true;e=e.parentElement}},groupe);
  await pg.locator('.mh37-card [data-vu="'+id+'"]').first().click();
  await pg.locator('[data-k="mh-dialogue"]').waitFor();
  if(motif)await pg.locator('[data-k="mh-dialogue"] input, [data-k="mh-dialogue"] textarea').first().fill(motif);
  await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.waitForTimeout(400);
}

(async()=>{
  await new Promise(r=>srv.listen(0,r));port=srv.address().port;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}});
    await ctx.addInitScript(d=>{try{localStorage.setItem('mh38_accueil_detail','1');if(!localStorage.getItem('mesheures_v3'))localStorage.setItem('mesheures_v3',JSON.stringify(d))}catch(e){}},
      {s:R1.s,days:DAYS,periods:[{start:'2026-10-05',nb:1}],per:{start:'2026-10-05',nb:1},bul:{},bulletins:[],romi:{},cmp:{}});
    let pg=await ouvrir(ctx);

    console.log('1. Paie › Détail du calcul : Smart Control');
    const a0=await sc(pg),b0=await badge(pg);
    ok(a0&&a0.bad>=1&&a0.warn>=1,'situation de départ : '+JSON.stringify(a0&&{bad:a0.bad,warn:a0.warn,score:a0.score})+' · pastille '+b0);
    await pg.locator('.mh37-card summary',{hasText:'Pour information'}).first().click();   /* V40.7.0 : pause courte hors compteurs */
    ok(await pg.locator('.mh37-card [data-vu="PAUSE|2026-10-13"]').first().isVisible(),'bouton « Vu, rien à traiter » sur l’anomalie (pause du 13/10)');
    await pg.locator('.mh37-card [data-vu="PAUSE|2026-10-13"]').first().click();
    await pg.locator('[data-k="mh-dialogue"]').waitFor();
    const txt=(await pg.locator('[data-k="mh-dialogue"]').innerText()).replace(/\s+/g,' ');
    ok(/reviendra si la journée est modifiée/.test(txt)&&/score du Smart Control ne change pas/.test(txt),'la fenêtre explique les conséquences');
    await pg.locator('[data-k="mh-dialogue-annuler"]').click();await pg.waitForTimeout(300);
    ok(await pg.evaluate(()=>!DB.vus||!DB.vus['PAUSE|2026-10-13']),'Annuler : rien n’est enregistré');
    await voir(pg,'Pour information','PAUSE|2026-10-13','pause prise en route');
    let a1=await sc(pg);
    ok(a1.warn===a0.warn&&a1.bad===a0.bad,'la pause ne comptait pas : « à vérifier » '+a0.warn+' → '+a1.warn+' ; critiques inchangés');
    ok(a1.score===a0.score&&a1.ok===a0.ok,'score inchangé : '+a0.score+' → '+a1.score);
    ok(/Vues, rien à traiter \(1\)/.test(a1.vues),'partie « Vues, rien à traiter (1) »');
    ok(await pg.evaluate(()=>DB.vus['PAUSE|2026-10-13'].motif)==='pause prise en route','motif enregistré');
    ok(await pg.evaluate(()=>JSON.parse(localStorage.getItem('mesheures_v3')).vus['PAUSE|2026-10-13']!=null),'enregistré dans les données de l’application');

    console.log('2. Critique ignorable : semaine à 49h10');
    await voir(pg,'Semaine du 05/10','SEMAINE|2026-10-05','');
    const a2=await sc(pg),b2=await badge(pg);
    ok(a2.bad===a0.bad-1&&a2.score===a0.score,'critiques : '+a0.bad+' → '+a2.bad+', score toujours '+a2.score);
    ok(b2===b0-1,'pastille d’en-tête : '+b0+' → '+b2);

    console.log('3. Rechargement : le choix est conservé');
    await pg.close();pg=await ouvrir(ctx);
    const a3=await sc(pg);ok(a3.bad===a2.bad&&a3.warn===a2.warn&&/\(2\)/.test(a3.vues),'après rechargement : mêmes compteurs, 2 anomalies vues');

    console.log('4. Paie : anomalies de la période');
    await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(600);
    const paie=await pg.evaluate(()=>({n:document.getElementById('pAlCount').textContent,t:document.getElementById('pAl').innerText,
      vues:(document.querySelector('#pAl [data-k="vues"] summary')||{}).textContent||'',actives:[...document.querySelectorAll('#pAl > .al')].map(x=>x.innerText)}));
    ok(!paie.actives.some(x=>/Semaine à/.test(x))&&!paie.actives.some(x=>/13\/10.*sans pause/.test(x)),'les anomalies vues ne sont plus dans la liste active');
    ok(/Vues, rien à traiter \(2\)/.test(paie.vues),'Paie : « Vues, rien à traiter (2) »');
    const nAl=await pg.evaluate(()=>{const {AL}=calcPer('2026-10-05',1);return AL.length});
    ok(paie.n===(nAl-2?(nAl-2)+' alerte(s)':''),'compte affiché : '+JSON.stringify(paie.n)+' (moteur : '+nAl+', dont 2 vues)');
    await pg.locator('#pAl details[data-k="vues"] summary').click();
    await pg.locator('#pAl [data-retablir="PAUSE|2026-10-13"]').click();await pg.waitForTimeout(500);
    ok(await pg.evaluate(()=>!DB.vus['PAUSE|2026-10-13']),'« Rétablir » : l’anomalie redevient active');
    ok(await pg.evaluate(()=>[...document.querySelectorAll('#pAl > .al')].some(x=>/13\/10/.test(x.innerText))),'Paie : la pause du 13/10 est de nouveau listée');

    console.log('5. Journée modifiée : l’anomalie revient');
    await pg.evaluate(()=>{DB.days['2026-10-06'].fin='15:45';save();mhRefresh('test')});await pg.evaluate(()=>tab('home'));await pg.waitForTimeout(600);
    const a5=await sc(pg);ok(a5.bad===a0.bad,'semaine modifiée (06/10) : la critique revient ('+a5.bad+')');
    ok(await pg.evaluate(()=>!!DB.vus['SEMAINE|2026-10-05']),'l’entrée n’est pas effacée (rien n’est supprimé)');

    console.log('6. Dossier : les anomalies vues restent, avec la mention');
    await pg.evaluate(()=>{DB.days['2026-10-06'].fin='15:40';save();mhRefresh('test')});await pg.waitForTimeout(300);
    const dz=await pg.evaluate(()=>{const d=MHDossier.data(),h=MHDossier.html(d,{});const div=document.createElement('div');div.innerHTML=h;
      return {vus:d.smartControl&&d.smartControl.vus,an:(d.anomalies||[]).filter(a=>a.vu).map(a=>a.message+' / '+a.vu),texte:div.innerText.replace(/\s+/g,' ')}});
    ok(dz.vus===1,'Dossier : 1 point Smart Control vu (semaine)');
    ok(dz.an.length>=1&&dz.an.every(x=>/vue le 16\/10\/2026, sans action/.test(x)),'anomalies réglementaires vues gardées avec la mention : '+dz.an.join(' | '));
    ok(/Anomalies vues, sans action demandée/.test(dz.texte)&&/vue le 16\/10\/2026, sans action/.test(dz.texte),'texte du Dossier : mention présente');

    console.log('7. Corrections d’affichage');
    const romi=await pg.evaluate(()=>{window.MH_ROMI_SOURCE={list:()=>[{periodStart:'2026-08-24',periodEnd:'2026-09-20',ttePeriodH:150.25,hsPeriodH:39.42,presenceDays:16}]};
      tab('paie');window.mhRomiReconciliation.render();const c=document.querySelector('.mh-romi35-card');if(!c)return null;
      const l=[...c.querySelectorAll('tr')].map(r=>[...r.children].map(x=>x.innerText.trim()));return l.filter(r=>/^(TTE|HS période)$/.test(r[0]))});
    ok(romi&&romi.length===2,'tableau ROMI1 ↔ MesHeures affiché : '+JSON.stringify(romi));
    ok(romi&&romi[0][2]==='150,25 h'&&romi[1][2]==='39,42 h','colonne ROMI1 en heures : '+(romi&&romi[0][2])+' · '+(romi&&romi[1][2]));
    ok(romi&&romi[0][3]==='+17h40','écart TTE inchangé : '+(romi&&romi[0][3]));
    const fr=await pg.evaluate(()=>{const c=document.getElementById('mhRoadmapCard');return c?c.innerText:''});
    ok(!/ENT \/ DOM \/ EXT/.test(fr)&&/choisi dans la saisie de la journée/.test(fr),'Feuille de route : texte du repas à la journée');

    console.log('8. Fenêtre flottante et clavier (constaté sur le Pixel le 16/10 : le clavier recouvrait la fenêtre)');
    await pg.evaluate(()=>tab('paie'));   /* V39.9.8 : Smart Control dans Paie › Détail du calcul */await pg.waitForTimeout(500);
    await pg.evaluate(()=>{const s=[...document.querySelectorAll('.mh37-card summary')].find(x=>x.innerText.includes('Pour information'));let e=s&&s.parentElement;
      while(e&&!e.classList.contains('mh37-card')){if(e.tagName==='DETAILS')e.open=true;e=e.parentElement}});
    await pg.locator('.mh37-card [data-vu="PAUSE|2026-10-13"]').first().click();await pg.locator('[data-k="mh-dialogue"]').waitFor();await pg.waitForTimeout(200);
    const geo=()=>pg.evaluate(()=>{const d=document.querySelector('[data-k="mh-dialogue"]').getBoundingClientRect(),H=innerHeight;
      return {haut:Math.round(d.top),bas:Math.round(d.bottom),H,centre:Math.round((d.top+d.bottom)/2),focus:document.activeElement&&document.activeElement.tagName}});
    let g=await geo();
    ok(g.bas<g.H-8&&Math.abs(g.centre-g.H/2)<24,'fenêtre flottante, centrée (haut '+g.haut+', bas '+g.bas+', écran '+g.H+')');
    ok(g.focus!=='INPUT'&&g.focus!=='TEXTAREA','le champ motif ne prend pas le focus à l’ouverture : pas de clavier tant qu’on ne le touche pas ('+g.focus+')');
    await pg.setViewportSize({width:412,height:520});await pg.waitForTimeout(300);   /* page réduite par le clavier (marge basse Android) */
    await pg.locator('[data-k="mh-dialogue"] input').first().click();g=await geo();
    ok(g.haut>=0&&g.bas<=g.H,'clavier ouvert (page réduite à '+g.H+' px) : fenêtre entièrement visible (haut '+g.haut+', bas '+g.bas+')');
    ok(await pg.locator('[data-k="mh-dialogue-ok"]').isVisible(),'bouton « Ne plus signaler » visible avec le clavier ouvert');
    await pg.locator('[data-k="mh-dialogue-annuler"]').click();await pg.setViewportSize({width:412,height:915});await pg.waitForTimeout(300);

    console.log('9. Tout vu (points à vérifier)');
    const avantTout=await sc(pg);
    const bt=pg.locator('.mh37-card [data-tout="sc-warn"]');
    ok(await bt.count()===1,'Smart Control : bouton « Tout vu » présent ('+(await bt.count()?await bt.innerText():'absent')+')');
    await bt.click();await pg.locator('[data-k="mh-dialogue"]').waitFor();
    ok(/Les critiques ne sont pas concernées/.test(await pg.locator('[data-k="mh-dialogue"]').innerText()),'la fenêtre précise que les critiques ne sont pas concernées');
    await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.waitForTimeout(500);
    const apresTout=await sc(pg);
    ok(apresTout.warn===0&&apresTout.bad===avantTout.bad&&apresTout.score===avantTout.score,'après « Tout vu » : 0 à vérifier, critiques '+apresTout.bad+' (inchangé), score '+apresTout.score+' (inchangé)');
    await pg.evaluate(()=>{DB.vus={};save();mhRefresh('test');tab('paie')});await pg.waitForTimeout(600);
    const bp=pg.locator('#pAl [data-tout="paie-w"]');
    ok(await bp.count()===1,'Paie : bouton « Tout vu » des alertes orange ('+(await bp.count()?await bp.innerText():'absent')+')');
    if(await bp.count()){await bp.click();await pg.locator('[data-k="mh-dialogue"]').waitFor();await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.waitForTimeout(500);
      const rest=await pg.evaluate(()=>[...document.querySelectorAll('#pAl > .al')].map(x=>x.className));
      ok(rest.every(c=>!/\bw\b/.test(c)),'Paie : plus aucune alerte orange active, les rouges restent ('+rest.length+')')}

    console.log('10. Audit : « Tout vu » sur toute la liste (V37.7-J)');
    await pg.evaluate(()=>{DB.vus={};DB.periods=[{start:'2026-08-24',nb:2},{start:'2026-10-05',nb:1}];save();mhRefresh('test');tab('audit')});await pg.waitForTimeout(700);
    const kpi=()=>pg.evaluate(()=>{const h=document.querySelector('#aKpi .audit-health'),s=document.querySelector('#aKpi .audit-strip');
      return {score:h&&h.dataset.score,etat:h?(h.querySelector('strong')||{}).textContent:'',detail:h?(h.querySelector('small')||{}).textContent:'',strip:s?s.textContent:''}});
    /* V37.7-L : constats du Dossier issus des mêmes anomalies, plus un constat étranger (hors périodes, jamais vu) */
    const nC=await pg.evaluate(()=>{const al=[...window.mhLegalAudit('2026-08-24',2),...window.mhLegalAudit('2026-10-05',1)];
      DB.constats=al.map((a,i)=>({id:'C18-t'+i,date_constat:'2026-10-18T10:00:00Z',jour_concerne:a.k,regle_violie:a.m,message:a.m,article_source:'test',calcul_montant_du:i%2?7.38:0,niveau:'critique'}));
      DB.constats.push({id:'C18-autre',date_constat:'2026-10-18T10:00:00Z',jour_concerne:'2025-03-03',regle_violie:'TTE > 10 h : dépassement quotidien encadré à justifier.',message:'',article_source:'test',calcul_montant_du:7.38,niveau:'critique'});
      save();mhRefresh('test');tab('audit');return DB.constats.length});await pg.waitForTimeout(500);
    const preuves=()=>pg.evaluate(()=>{const d=[...document.querySelectorAll('#mhV30Evidence details')].find(x=>/Constats persistants/.test(x.querySelector('summary').textContent));
      return d?{titre:d.querySelector('summary').textContent,n:d.querySelectorAll('.mh-v30-proof').length,vus:d.querySelectorAll('.mh-v30-proof[data-vu]').length,
        autreVu:!!d.querySelector('.mh-v30-proof[data-vu] b')&&[...d.querySelectorAll('.mh-v30-proof[data-vu] b')].some(b=>b.textContent==='C18-autre'),
        note:(d.querySelector('.mh377-vu-note')||{}).textContent||'',total:(document.querySelector('#mhV30Evidence .mh-v30-kpis')||{}).textContent||''}:null});
    const pAvant=await preuves();
    ok(pAvant&&pAvant.n>=nC&&pAvant.vus===0&&!/dont/.test(pAvant.titre),'Dossier avant : '+(pAvant&&pAvant.n)+' constats (dont '+nC+' du test), aucune mention « vu »');
    const kAvant=await kpi();
    const ba=pg.locator('#aAl [data-tout="audit"]');const nA=await pg.evaluate(()=>document.querySelectorAll('#aAl > .al').length);
    ok(await ba.count()===1&&nA>=2,'Audit : bouton « Tout vu » présent ('+(await ba.count()?await ba.innerText():'absent')+', '+nA+' lignes)');
    if(await ba.count()){await ba.click();await pg.locator('[data-k="mh-dialogue"]').waitFor();
      const tx=await pg.locator('[data-k="mh-dialogue"]').innerText();await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.waitForTimeout(600);
      const reste=await pg.evaluate(()=>({actives:document.querySelectorAll('#aAl > .al.mh376-ligne').length,vues:(document.querySelector('#aAl [data-k="vues"] summary')||{}).textContent||''}));
      ok(/Audit/.test(tx)&&reste.actives===0&&/Vues, rien à traiter \(\d+\)/.test(reste.vues),'Audit : une confirmation, plus aucune ligne active, tout dans « Vues » ('+reste.vues+')');
      /* V37.7-L : la Vue globale suit la liste (0 critique, 0 attention, état « vus »), score inchangé */
      const kApres=await kpi(),nV=+((reste.vues.match(/\((\d+)\)/)||[])[1]||0);
      ok(/[1-9]\d* critique/.test(kAvant.strip)&&/critique|Contrôle nécessaire/i.test(kAvant.etat)/* V39.9.8 : l'état se lit au mot, sans émoji */,'Vue globale avant : critiques affichées ('+kAvant.etat.trim()+' · '+kAvant.strip.trim()+')');
      ok(/\b0 critique\(s\)/.test(kApres.strip)&&/\b0 attention\(s\)/.test(kApres.strip)&&/Points vus, rien à traiter/.test(kApres.etat)&&kApres.score===kAvant.score,
        'Vue globale après : '+kApres.etat.trim()+' · '+kApres.strip.trim()+' · score '+kApres.score+' % (avant '+kAvant.score+' %)');
      const pApres=await preuves();
      ok(pApres&&pApres.n===pAvant.n&&pApres.vus>=nC-1&&pApres.vus<pApres.n&&!pApres.autreVu&&/dont \d+ vus?, rien à traiter/.test(pApres.titre)&&pApres.total===pAvant.total,
        'Dossier après : '+pApres.n+' constats conservés, '+pApres.vus+' marqués « vu », constat étranger sans mention, total inchangé ('+pApres.titre.trim()+')');
      ok(/vue le \d{2}\/\d{2}(\/\d{4})?, sans action/.test(pApres.note)&&/conservés/.test(pApres.note),'mention : '+pApres.note.trim());
      ok(new RegExp('dont '+nV+' vu\\(s\\), rien à traiter').test(kApres.detail),'Vue globale : « dont '+nV+' vu(s) » ('+kApres.detail.trim()+')')}
    /* le bouton tient dans la ligne du titre sans le chevaucher, à 360 px */
    await pg.setViewportSize({width:360,height:800});await pg.evaluate(()=>{DB.vus={};save();mhRefresh('test');tab('audit')});await pg.waitForTimeout(600);
    const chev=await pg.evaluate(()=>{const b=document.querySelector('#aAl [data-tout="audit"]'),h=b&&b.closest('.card').querySelector('h2');if(!b||!h)return null;
      const r=document.createRange();r.selectNodeContents(h);const t=r.getBoundingClientRect(),q=b.getBoundingClientRect();return {titreFin:Math.round(t.right),bouton:Math.round(q.left),droite:Math.round(q.right),W:innerWidth}});
    ok(chev&&chev.bouton>chev.titreFin&&chev.droite<=chev.W,'360 px : « Tout vu » à droite du titre, sans chevauchement '+JSON.stringify(chev));
    await pg.setViewportSize({width:412,height:915});

    ok(pg.errs.length===0,'aucune erreur JavaScript '+pg.errs.join(' | '));
    await ctx.close();
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.6.0-F (anomalies vues) : OK');process.exit(fails?1:0);
})();
