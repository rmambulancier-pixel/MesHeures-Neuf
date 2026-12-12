#!/usr/bin/env node
/*
 * V39.3.2 : feuille de route hebdomadaire.
 *  - numéro de semaine ISO affiché sous chaque date (« Semaine 50 · du 07/12 au 13/12/2026 ») ;
 *  - nom du fichier « Semaine 50 2026.pdf » (même numéro que le titre de la feuille) ;
 *  - plusieurs semaines d'un coup : un PDF par semaine, envoyés un par un à Android (pdfEnregistrer), bilan final ;
 *  - deux repas sur une journée : « Repas · 2 × EXTÉRIEUR ».
 * Pont Android simulé (le rendu PDF et l'écriture dans Téléchargements sont natifs : à vérifier sur le téléphone).
 * Données fictives. 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.install({time:new Date('2026-12-12T14:15:00')});
    const days={'2026-12-10':{t:'T',deb:'06:30',fin:'00:45',p:[{d:'12:30',f:'13:00'},{d:'19:30',f:'20:00'}],panier:'EXT',mealV:3},
      '2026-12-08':{t:'T',deb:'07:00',fin:'16:00',p:[{d:'12:00',f:'12:45'}],panier:'ENT',mealV:3}};
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
      {s:R2.s,days,periods:[],per:{start:'2026-11-16',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(3000);

    /* numéros de semaine et noms */
    const w=await pg.evaluate(()=>['2026-09-07','2026-11-16','2026-12-07','2026-12-10','2026-12-28','2027-01-04','2025-12-29'].map(k=>MHRoadmap.nomPdf(k)));
    ok(w.join('|')==='Semaine 37 2026.pdf|Semaine 47 2026.pdf|Semaine 50 2026.pdf|Semaine 50 2026.pdf|Semaine 53 2026.pdf|Semaine 1 2027.pdf|Semaine 1 2026.pdf',
      'noms : semaine ISO et année de la semaine ('+w.join(', ')+')');
    const titre=await pg.evaluate(()=>/Semaine (\d+) —/.exec(MHRoadmap.generate('2026-12-07'))[1]);
    ok(titre==='50','titre de la feuille = numéro du fichier (50)');
    ok(await pg.evaluate(()=>MHRoadmap.semaines('2026-12-09','2026-12-21').join())==='2026-12-07,2026-12-14,2026-12-21','plusieurs semaines : du lundi de la première au lundi de la dernière');

    /* carte */
    await pg.evaluate(()=>{tab('paie');const c=document.getElementById('mhRoadmapCard');let d=c&&c.closest('details');while(d){d.open=true;d=d.parentElement&&d.parentElement.closest('details')}});
    await pg.clock.runFor(500);
    await pg.locator('#mhRoadmapDate').fill('2026-12-09');await pg.locator('#mhRoadmapDate').dispatchEvent('change');
    const c1=await pg.evaluate(()=>({du:document.getElementById('mhRoadmapDu').textContent,au:document.getElementById('mhRoadmapAuTxt').textContent,v:document.getElementById('mhRoadmapDate').value,b:document.getElementById('mhRoadmapPdf').textContent,t:document.getElementById('mhRoadmapCard').innerText}));
    ok(c1.v==='2026-12-07'&&c1.du==='Semaine 50 · du 07/12 au 13/12/2026'&&c1.au===c1.du,'date ramenée au lundi, numéro de semaine affiché : '+c1.du);
    ok(/Semaine 50 2026\)/.test(c1.b)&&/Téléchargements › amplitude semaine/.test(c1.t),'bouton « Enregistrer le PDF (Semaine 50 2026) » et destination annoncée');
    await pg.locator('#mhRoadmapAu').fill('2026-12-24');await pg.locator('#mhRoadmapAu').dispatchEvent('change');
    const c2=await pg.evaluate(()=>({au:document.getElementById('mhRoadmapAuTxt').textContent,b:document.getElementById('mhRoadmapPdf').textContent}));
    ok(c2.au==='Semaine 52 · du 21/12 au 27/12/2026'&&/Enregistrer les 3 PDF \(semaines 50 à 52\)/.test(c2.b),'trois semaines : '+c2.b);
    const larg=await pg.evaluate(()=>{const c=document.getElementById('mhRoadmapCard');return c.scrollWidth<=c.clientWidth+1});
    ok(larg,'carte sans débordement à 412 px');

    /* pont Android simulé : un PDF à la fois, bilan à la fin */
    await pg.evaluate(()=>{window.__pdf=[];window.MesHeuresAndroid={pdfEnregistrer:(id,html,nom)=>{window.__pdf.push({id,nom,titre:(/Semaine (\d+) —/.exec(html)||[])[1],deux:/Repas · 2 × EXTÉRIEUR/.test(html),
      enCours:window.__pdf.filter(x=>!x.fini).length});setTimeout(()=>{window.__pdf[window.__pdf.length-1].fini=true;MHRoadmap.retour(id,true,'Download/amplitude semaine/'+nom)},200)}}});
    await pg.locator('#mhRoadmapPdf').click();
    for(let i=0;i<6;i++)await pg.clock.runFor(300);
    const p=await pg.evaluate(()=>window.__pdf);
    ok(p.map(x=>x.nom).join('|')==='Semaine 50 2026.pdf|Semaine 51 2026.pdf|Semaine 52 2026.pdf'&&p.every(x=>x.titre===x.nom.split(' ')[1]),'3 PDF demandés, noms et titres concordants');
    ok(p.every(x=>x.enCours===0),'un seul PDF en cours à la fois');
    ok(p[0].deux,'10/12 : « Repas · 2 × EXTÉRIEUR » sur la feuille');
    await pg.waitForSelector('[data-k="mh-dialogue"]',{timeout:3000});
    const bilan=await pg.locator('[data-k="mh-dialogue"]').innerText();
    ok(/3 PDF enregistré\(s\) dans Téléchargements › amplitude semaine/.test(bilan)&&/Semaine 52 2026\.pdf/.test(bilan),'bilan : 3 PDF enregistrés, noms listés');
    await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.clock.runFor(300);

    /* échec d'une semaine : signalé, les autres continuent */
    await pg.evaluate(()=>{window.__pdf=[];window.MesHeuresAndroid.pdfEnregistrer=(id,html,nom)=>{window.__pdf.push(nom);setTimeout(()=>MHRoadmap.retour(id,!/51/.test(nom),'rendu vide'),100)}});
    await pg.locator('#mhRoadmapPdf').click();for(let i=0;i<6;i++)await pg.clock.runFor(200);
    await pg.waitForSelector('[data-k="mh-dialogue"]',{timeout:3000});
    const b2=await pg.locator('[data-k="mh-dialogue"]').innerText();
    ok(await pg.evaluate(()=>window.__pdf.length)===3&&/2 PDF enregistré/.test(b2)&&/Échec :\s*Semaine 51 2026\.pdf : rendu vide/.test(b2),'échec d’une semaine signalé, les deux autres enregistrées');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+(e&&e.stack||e));fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'v3932-feuille-route : tout est conforme');process.exit(fails?1:0);
});
