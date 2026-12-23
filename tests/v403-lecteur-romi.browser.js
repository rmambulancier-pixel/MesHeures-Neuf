#!/usr/bin/env node
/*
 * V40.3.0 : lecteur ROMI1 et ligne de Centre, dans l'application réelle (Chromium, OCR embarqué, hors ligne).
 * Relevé de clôture FICTIF (Jean DUPONT) fabriqué par tests/outils/fabriquer-cloture-tableau.js ; journées inventées.
 *  1. tableau jour par jour d'un relevé de clôture : page 2 sans en-tête, ligne d'habillage coupée par le saut de page,
 *     FN et HA de même couleur, gardes 26 et 30, case vide : TTE contrôlé, 10 min d'amplitude signalées, rien de comblé ;
 *  2. écran ROMI1 : « Enregistrer » annonce le résultat du tableau, le décompte apparaît avec son niveau de contrôle,
 *     boutons « Supprimer » (jamais « Écart »), version de l'application affichée ;
 *  3. lecture partielle visible et oubliable (confirmation) ; bulletin supprimé seulement après confirmation ;
 *  4. quatorzaine publiée pour Centre et carte de l'Accueil : travail seul, congés payés comptés pour les HS à part.
 * Usage : node tests/v403-lecteur-romi.browser.js · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),FX=path.join(__dirname,'fixtures');
const R1=JSON.parse(fs.readFileSync(path.join(FX,'ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const FIXTURE=path.join(FX,'romi1-cloture-tableau-fictif.pdf');

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  const url=`http://127.0.0.1:${srv.address().port}/index.html`;
  try{
    /* ---------- 1 et 2 : relevé de clôture fictif, écran ROMI1 ---------- */
    const days={};
    for(const [k,a,f] of [['2026-08-24','07:00','17:00'],['2026-09-06','08:00','20:00']])days[k]={t:'T',deb:a,fin:f,p:[],panier:'NON'};
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[],ext=[];
    pg.on('pageerror',e=>errs.push(e.message));
    pg.on('request',q=>{const u=q.url();if(!/^(http:\/\/127\.0\.0\.1:|blob:|data:)/.test(u))ext.push(u)});
    await pg.clock.setFixedTime(new Date('2026-10-02T10:00:00'));
    await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},
      {s:R1.s,days,periods:[],per:{start:'2026-08-24',nb:2},bul:{},bulletins:[{mois:'2026-09',brut:1000,net:800}],romi:{},cmp:{}});
    await pg.goto(url);await pg.waitForFunction(()=>window.MHClotureJours&&window.MHRomiJournalier&&window.MH_ROMI,null,{timeout:20000});

    console.log('1. Tableau jour par jour du relevé de clôture fictif (24/08 → 20/09/2026, deux pages)');
    const r=await pg.evaluate(async x=>{await mhLoadLib('pdf');const u=Uint8Array.from(atob(x),c=>c.charCodeAt(0));const R=await MHClotureJours.lire(u,window.pdfjsLib);
      return {...R,jours:R.jours.map(({brut,...j})=>j),semaines:R.semaines.map(({lignes,...s})=>s)}},fs.readFileSync(FIXTURE).toString('base64'));
    const code=d=>r.jours.filter(j=>j.date===d&&j.act!=='HA').map(j=>j.act);
    ok(r.type==='journalier'&&r.debut==='2026-08-24'&&r.fin==='2026-09-20','tableau reconnu, du 24/08 au 20/09');
    ok(r.semaines.map(s=>s.numero).join()==='35,36,37,38','semaines 35 à 38, dont la 37 en tête de la page 2 sans ligne d’en-tête');
    ok(!r.ok&&r.tteOk&&r.controle==='tte'&&r.ampManquante===10&&String(r.semainesAmp)==='36','TTE contrôlé ; 10 min d’amplitude non lues en semaine 36 (habillage coupé par le saut de page), signalées'+(r.ok?'':' : '+r.blocages.join(' | ')));
    ok(r.total.tte===168*60&&r.jours.reduce((a,j)=>a+(j.tte||0),0)===168*60,'TTE des journées = total du document (168h00)');
    ok(code('2026-09-02')[0]==='26'&&code('2026-09-06')[0]==='30'&&code('2026-09-13')[0]==='30','gardes lues dans leur case : 26 le 02/09, 30 les 06/09 et 13/09');
    ok(code('2026-09-09')[0]==='FN'&&r.jours.filter(j=>j.act==='HA').length===17,'férié chômé FN distingué de l’habillage HA (même rouge) ; 17 habillages lus (le 18e est coupé)');
    ok(code('2026-08-29')[0]===null,'samedi sans code : ligne sans code (et non « repos »)');
    ok(r.resume.joursTravailles===18,'18 jours travaillés, gardes comprises ('+r.resume.joursTravailles+')');

    console.log('2. Écran ROMI1 : enregistrer, résultat annoncé, décompte listé');
    await pg.evaluate(()=>{if(typeof tab==='function')tab('romi')});await pg.waitForTimeout(300);
    const v=await pg.evaluate(()=>({h:(document.querySelector('#s-romi h2')||{}).innerText||'',app:document.querySelector('meta[name="application-version"]').content,
      form:!!document.getElementById('mhRomiSave')}));
    ok(v.h.includes('Relevé ROMI1')&&v.h.includes('lecteur '+v.app)&&!/MASTER/.test(v.h)&&!v.form,'titre « Relevé ROMI1 · lecteur '+v.app+' » ; sans PDF, ni grille vide ni bouton inactif');
    await pg.locator('#mhRomiFile').setInputFiles(FIXTURE);
    await pg.waitForSelector('#mhRomiSave:not([disabled])',{timeout:240000});
    await pg.locator('#mhRomiSave').click();
    await pg.waitForFunction(()=>{const e=document.querySelector('#s-romi [data-k="romi-detail"]');return e&&e.dataset.etat!=='attente'},null,{timeout:240000});
    const e=await pg.evaluate(()=>({d:document.querySelector('#s-romi [data-k="romi-detail"]').dataset.etat,t:document.querySelector('#s-romi [data-k="romi-detail"]').innerText,
      dec:[...document.querySelectorAll('#s-romi [data-controle]')].map(x=>x.dataset.controle+'|'+x.innerText.replace(/\s+/g,' ')),
      boutons:[...document.querySelectorAll('#s-romi button')].map(x=>x.innerText.trim())}));
    ok(e.d==='tte'&&/18 jours travaillés/.test(e.t)&&/0h10 d’amplitude non lue \(semaine 36\)/.test(e.t),'après « Enregistrer » : « temps de travail effectif contrôlé (18 jours travaillés) … 0h10 d’amplitude non lue (semaine 36) »');
    ok(e.dec.some(x=>/^tte\|24\/08\/2026 → 20\/09\/2026/.test(x)&&/TTE contrôlé, amplitude incomplète/.test(x)),'décompte listé avec son niveau : « TTE contrôlé, amplitude incomplète »');
    ok(e.boutons.includes('Supprimer')&&!e.boutons.includes('Écart')&&!e.boutons.some(x=>/✕/.test(x)),'boutons de suppression : « Supprimer », aucun « Écart »');
    await pg.locator('[data-romij-voir]').first().click();await pg.waitForTimeout(300);
    const c=await pg.evaluate(()=>{const t=[...document.querySelectorAll('#s-romi table.mh-romij')].pop();
      return t?[...t.querySelectorAll('tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim())):[]});
    const l06=c.find(x=>x[0]==='06/09'),l09=c.find(x=>x[0]==='09/09');
    ok(l06&&l06[1]==='08:00–20:00'&&l06[2]==='11h10'&&l09&&l09[1]==='repos','comparaison : garde du dimanche 06/09 travaillée (11h10), férié chômé 09/09 sans travail');

    console.log('3. Lecture partielle, suppressions confirmées, croix des boutons');
    await pg.evaluate(()=>{MHClotureJours.garderDetail({debut:'2026-06-01',fin:'2026-06-28',ok:false,controle:'partiel',blocages:['Semaine 23 : TTE des journées 30:00 ≠ total 31:00'],
      jours:[{date:'2026-06-01',act:'AC',deb:420,fin:900,amp:480,tte:450}]});MH_ROMI.render()});
    const p=await pg.evaluate(()=>{const x=document.querySelector('#s-romi [data-k="romij-partiel"]');return x?x.innerText:''});
    ok(/01\/06\/2026 → 28\/06\/2026/.test(p)&&/lecture partielle/.test(p)&&/Oublier/.test(p),'lecture partielle d’un relevé de clôture visible dans les décomptes, « Oublier » proposé');
    await pg.locator('[data-romij-oubli]').click();await pg.waitForSelector('.mhdlg');
    await pg.locator('.mhdlg button',{hasText:'Oublier'}).click();await pg.waitForTimeout(300);
    ok(await pg.evaluate(()=>!MHClotureJours.details()['2026-06-01_2026-06-28']&&!document.querySelector('#s-romi [data-k="romij-partiel"]')),'« Oublier » confirmé : lecture partielle retirée, rien d’autre touché');
    await pg.evaluate(()=>{const el=document.createElement('div');el.id='tCroix';el.innerHTML='<button>✕</button><table><tr><td>✕</td></tr></table>';document.body.appendChild(el)});
    await pg.waitForTimeout(200);
    const x=await pg.evaluate(()=>({b:document.querySelector('#tCroix button').textContent,td:document.querySelector('#tCroix td').textContent}));
    ok(x.b==='Supprimer'&&x.td==='Écart','croix seule : « Supprimer » dans un bouton, « Écart » dans une case de tableau');
    await pg.evaluate(()=>{const s=document.getElementById('bulHist');if(s)renderBulHist()});
    const avant=await pg.evaluate(()=>DB.bulletins.length);
    await pg.evaluate(()=>document.querySelector('#bulHist button.r').click());await pg.waitForSelector('.mhdlg');
    const dlg=await pg.evaluate(()=>document.querySelector('.mhdlg').innerText);
    await pg.locator('.mhdlg button',{hasText:'Annuler'}).click();await pg.waitForTimeout(200);
    const garde=await pg.evaluate(()=>DB.bulletins.length);
    await pg.evaluate(()=>document.querySelector('#bulHist button.r').click());await pg.waitForSelector('.mhdlg');
    await pg.locator('.mhdlg button',{hasText:'Supprimer'}).click();await pg.waitForTimeout(200);
    ok(avant===1&&/Supprimer ce bulletin/.test(dlg)&&garde===1&&await pg.evaluate(()=>DB.bulletins.length)===0,'bulletin : confirmation demandée, « Annuler » le garde, « Supprimer » le retire');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    ok(!ext.length,'aucune ressource extérieure'+(ext.length?' : '+ext.slice(0,3).join(' '):''));
    await ctx.close();

    /* ---------- 4 : quatorzaine avec une semaine de congés (journées inventées) ---------- */
    console.log('4. Quatorzaine publiée et Accueil : travail seul, congés comptés à part');
    const j2={};
    for(const k of ['2026-11-30','2026-12-01','2026-12-02'])j2[k]={t:'T',deb:'07:00',fin:'15:00',p:[],panier:'NON'};
    for(const k of ['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'])j2[k]={t:'CP'};
    const ctx2=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg2=await ctx2.newPage(),errs2=[];pg2.on('pageerror',e=>errs2.push(e.message));
    await pg2.clock.install({time:new Date('2026-12-08T12:00:00+01:00')});
    await pg2.addInitScript(d=>{if(!localStorage.getItem('mesheures_v3'))localStorage.setItem('mesheures_v3',JSON.stringify(d))},{s:R1.s,days:j2,periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg2.goto(url);await pg2.waitForFunction(()=>window.MHWidget&&window.MH31,null,{timeout:20000});await pg2.clock.runFor(1500);
    const w=await pg2.evaluate(()=>{const o=MHWidget.donnees();return {q:o.quatorzaine,s:o.semaine,cp:DB.s.cp,av:(o.avance.find(x=>x.date==='2026-12-09')||{}).quatorzaine,n:o.avance.length,ds:o.derniereSaisie}});
    const cp=w.cp;
    ok(w.q&&w.q.debut==='2026-11-30'&&w.q.tteMin===1440&&w.s.tteMin===0,'barres sur la même base : Quat. 24h00 de travail, Sem. 0h00 (congés)');
    ok(w.q.congesMin===5*cp&&w.q.baseHsMin===1440+5*cp&&w.q.congesAVenirMin===3*cp,'congés payés comptés pour les HS à part : '+5*cp+' min, dont '+3*cp+' à venir ; base des HS '+(1440+5*cp)+' min');
    ok(w.av&&w.av.tteMin===1440&&w.av.congesAVenirMin===2*cp&&w.n===14,'ligne préparée du 09/12 : même travail, congés à venir comptés depuis ce jour ; 14 jours préparés');
    await pg2.evaluate(()=>{if(typeof tab==='function')tab('home')});await pg2.waitForTimeout(400);
    const card=await pg2.evaluate(()=>{const c=document.querySelector('[data-k="ma-quatorzaine"]');return c?c.innerText.replace(/\s+/g,' '):''});
    ok(/24h00 de travail effectif/.test(card)&&/de congés payés comptés pour les heures sup/.test(card),'Accueil : « 24h00 de travail effectif » et les congés sur une ligne à part ('+card.slice(0,140)+')');
    ok(!errs2.length,'aucune erreur JavaScript'+(errs2.length?' : '+errs2.join(' | '):''));
    await ctx2.close();
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V40.3.0 (lecteur ROMI1, ligne de Centre) : OK');process.exit(fails?1:0);
})();
