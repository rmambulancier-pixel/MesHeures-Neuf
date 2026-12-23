#!/usr/bin/env node
/*
 * V40.4.0 : lien avec Coffre dans l'application réelle (Chromium, hors ligne), pont Android simulé au plus près du contrat
 * (réponses asynchrones par MHCoffre.natif, comme le fil d'arrière-plan natif). Documents FICTIFS du dépôt, dates inventées.
 *  1. Accueil : audience un jour de garde signalée, documents à importer annoncés ;
 *  2. bulletin : lu puis montré ; Annuler n'enregistre rien ; Enregistrer l'ajoute, il n'est plus proposé ;
 *  3. ROMI1 : ouvert dans l'écran ROMI1, valeurs lues, repris à l'enregistrement ;
 *  4. planning : rangé dans les sources du Planning après confirmation, aucune journée modifiée ;
 *  5. lien coupé (SecurityException côté Android) : dit simplement, anciennes données retirées.
 * Usage : node tests/v404-coffre.browser.js · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),FX=path.join(__dirname,'fixtures');
const R1=JSON.parse(fs.readFileSync(path.join(FX,'ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const doc=(genre,f,n,extra)=>{const b=fs.readFileSync(f);return Object.assign({genre,mime:'application/pdf',taille:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex'),
  uri:'content://fr.coffre.app.echange/document/'+n,b64:b.toString('base64')},extra||{})};
const DOCS=[doc('bulletin',path.join(FX,'pdf/bulletin-colonnes-fictif.pdf'),12,{debut:'2026-11-01',fin:'2026-11-30'}),
  doc('romi',path.join(FX,'romi1-cloture-3q-fictif.pdf'),13,{debut:'2026-10-19',fin:'2026-11-29'}),
  doc('planning',path.join(FX,'pdf/scan-jpeg-synthetique.pdf'),14)];

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  const url=`http://127.0.0.1:${srv.address().port}/index.html`;
  try{
    const days={'2026-12-21':{t:'T',deb:'07:00',fin:'17:00',p:[],panier:'NON'},'2026-12-28':{t:'T',deb:'07:30',fin:'19:30',p:[],panier:'NON'}};
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[],ext=[];
    pg.on('pageerror',e=>errs.push(e.message));
    pg.on('request',q=>{const u=q.url();if(!/^(http:\/\/127\.0\.0\.1:|blob:|data:)/.test(u))ext.push(u)});
    await pg.clock.setFixedTime(new Date('2026-12-23T10:00:00'));
    await pg.addInitScript(([d,docs])=>{
      try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}
      const rep=t=>sessionStorage.getItem('coupe')?{evenement:'table',table:t,ok:false,raison:'coupe',message:'Le lien avec Coffre est coupé (lien désactivé pour MesHeures).'}
        :t==='agenda'?{evenement:'table',table:t,ok:true,donnees:{version:1,genere:'2026-12-23T09:59:00+01:00',rendezVous:[{jour:'2026-12-28',nature:'Audience',heure:'09:00'},{jour:'2027-01-04',nature:'Rendez-vous'}]}}
        :{evenement:'table',table:t,ok:true,donnees:{version:1,genere:'2026-12-23T09:59:00+01:00',documents:docs.map(({b64,...x})=>x)}};
      window.__lectures=[];
      window.MesHeuresCoffre={coffreEtat:()=>'ok',
        coffreLire:t=>{window.__lectures.push(t);setTimeout(()=>window.MHCoffre.natif(JSON.stringify(rep(t))),80)},
        coffreDocument:(u,s)=>{window.__lectures.push('doc');setTimeout(()=>{const x=docs.find(y=>y.sha256===s);
          window.MHCoffre.natif(JSON.stringify(x?{evenement:'document',uri:u,sha256:s,ok:true,base64:x.b64}:{evenement:'document',uri:u,sha256:s,ok:false,raison:'vide'}))},120)}};
    },[{s:R1.s,days,periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},DOCS]);
    await pg.goto(url);await pg.waitForFunction(()=>window.MHCoffre&&window.MH31&&window.MHWidget,null,{timeout:20000});
    await pg.waitForFunction(()=>window.__lectures.length>=2&&window.MHCoffre.aImporter().length===3,null,{timeout:10000});

    console.log('1. Accueil');
    await pg.evaluate(()=>{tab('home');MH31.renderHome()});await pg.waitForTimeout(200);
    const a=await pg.evaluate(()=>({c:(document.querySelector('#s-home [data-k="coffre-conflits"]')||{}).innerText||'',d:(document.querySelector('#s-home [data-k="coffre-docs"]')||{}).innerText||'',l:window.__lectures.slice()}));
    ok(JSON.stringify(a.l)==='["agenda","documents"]','au démarrage : les deux tables lues une fois');
    ok(/Un rendez-vous tombe un jour de garde/.test(a.c)&&/Audience lun\. 28 déc\. à 9h00 · garde 7h30 à 19h30/.test(a.c)&&!/4 janv/.test(a.c),'audience du 28/12 à 9h00 un jour de garde (7h30 à 19h30) signalée ; rendez-vous du 4 janvier sans garde : rien');
    ok(/Coffre : 3 documents à importer/.test(a.d),'« Coffre : 3 documents à importer »');

    console.log('2. Bulletin : montré avant d’être enregistré');
    await pg.locator('#s-home [data-k="coffre-docs"]').click();await pg.waitForTimeout(300);
    const r0=await pg.evaluate(()=>{const c=document.querySelector('#s-reg [data-k="coffre"]');return {on:document.getElementById('s-reg').classList.contains('on'),t:c?c.innerText:'',n:c?c.querySelectorAll('[data-k="coffre-doc"]').length:0}});
    ok(r0.on&&r0.n===3&&/Lien actif/.test(r0.t)&&/du 01\/11\/2026 au 30\/11\/2026 · 25 ko/.test(r0.t)&&/période non écrite/.test(r0.t),'Réglages › Coffre : lien actif, 3 documents avec leur période (ou « période non écrite ») et leur taille');
    ok(/2 à venir, dont 1 un jour de garde/.test(r0.t),'rendez-vous : 2 à venir, dont 1 un jour de garde');
    const bouton=g=>pg.locator('#s-reg [data-k="coffre-doc"][data-genre="'+g+'"] [data-k="coffre-importer"]');
    await bouton('bulletin').click();await pg.waitForSelector('.mhdlg',{timeout:180000});
    const dl=await pg.evaluate(()=>document.querySelector('.mhdlg').innerText);
    ok(/Bulletin venu de Coffre/.test(dl)&&/Mois :/.test(dl)&&/Brut :/.test(dl)&&/Net :/.test(dl)&&/HS 25 % :/.test(dl)&&/Paniers :/.test(dl),'valeurs lues montrées (mois, brut, net, HS, paniers) avant tout enregistrement');
    ok(/Coffre le range du 01\/11\/2026 au 30\/11\/2026 ; le bulletin indique octobre 2026\./.test(dl),'période annoncée par Coffre (novembre) différente du mois lu (octobre) : écart montré, le bulletin fait foi');
    ok(await pg.evaluate(()=>DB.bulletins.length===0),'rien d’enregistré pendant l’aperçu');
    await pg.locator('.mhdlg button',{hasText:'Annuler'}).click();await pg.waitForTimeout(200);
    ok(await pg.evaluate(()=>DB.bulletins.length===0&&MHCoffre.aImporter().length===3),'Annuler : rien d’enregistré, le bulletin reste proposé');
    await bouton('bulletin').click();await pg.waitForSelector('.mhdlg',{timeout:180000});
    await pg.locator('.mhdlg button',{hasText:'Enregistrer le bulletin'}).click();await pg.waitForTimeout(300);
    const b1=await pg.evaluate(()=>({n:DB.bulletins.length,m:DB.bulletins[0]&&DB.bulletins[0].mois,reste:MHCoffre.aImporter().map(d=>d.genre),msg:(document.querySelector('[data-k="coffre-message"]')||{}).innerText||'',
      rep:Object.keys(JSON.parse(localStorage.getItem('mh404_coffre_repris')||'{}')).length}));
    ok(b1.n===1&&b1.rep===1&&JSON.stringify(b1.reste)==='["romi","planning"]'&&/enregistré/.test(b1.msg),'Enregistrer : bulletin ajouté ('+b1.m+'), empreinte retenue, plus proposé');

    console.log('3. ROMI1 : écran ROMI1, valeurs lues, repris à l’enregistrement');
    await bouton('romi').click();
    await pg.waitForSelector('#mhRomiSave:not([disabled])',{timeout:240000});
    const r1=await pg.evaluate(()=>({on:document.getElementById('s-romi').classList.contains('on'),src:(document.querySelector('#s-romi .mh403-src')||{}).innerText||'',rep:Object.keys(JSON.parse(localStorage.getItem('mh404_coffre_repris')||'{}')).length}));
    ok(r1.on&&/coffre-romi-2026-10-19\.pdf/.test(r1.src)&&r1.rep===1,'relevé ouvert dans l’écran ROMI1 (valeurs lues, bouton Enregistrer) ; pas encore repris');
    await pg.locator('#mhRomiSave').click();await pg.waitForTimeout(400);
    const r2=await pg.evaluate(()=>({h:Object.keys(JSON.parse(localStorage.getItem('mh_romi_master_v35')||'{}')),reste:MHCoffre.aImporter().map(d=>d.genre)}));
    ok(r2.h.includes('2026-10-19_2026-11-29')&&JSON.stringify(r2.reste)==='["planning"]','Enregistrer dans l’écran ROMI1 : relevé enregistré et repris');

    console.log('4. Planning : sources du Planning, aucune journée modifiée');
    const avant=await pg.evaluate(()=>JSON.stringify(DB.days));
    await pg.evaluate(()=>MHCoffre.ouvrir());await pg.waitForTimeout(200);
    await bouton('planning').click();await pg.waitForSelector('.mhdlg',{timeout:30000});
    const pd=await pg.evaluate(()=>document.querySelector('.mhdlg').innerText);
    ok(/Planning venu de Coffre/.test(pd)&&/période non écrite/.test(pd)&&/Aucune journée n’est modifiée/.test(pd),'aperçu : type, taille, « période non écrite », aucune journée modifiée');
    await pg.locator('.mhdlg button',{hasText:'Importer'}).click();
    await pg.waitForFunction(()=>MHCoffre.aImporter().length===0,null,{timeout:30000});
    const p1=await pg.evaluate(()=>({n:MHPlanning.store().importsListe().length,days:JSON.stringify(DB.days)}));
    ok(p1.n===1&&p1.days===avant,'planning rangé dans les sources (1 import), journées inchangées');
    const r3=await pg.evaluate(()=>(document.querySelector('#s-reg [data-k="coffre"]')||{}).innerText||'');
    ok(/Aucun nouveau document/.test(r3)&&/3 déjà repris/.test(r3),'Réglages : « Aucun nouveau document », 3 déjà repris');
    await pg.evaluate(()=>{tab('home');MH31.renderHome()});await pg.waitForTimeout(200);
    ok(await pg.evaluate(()=>!document.querySelector('#s-home [data-k="coffre-docs"]')&&!!document.querySelector('#s-home [data-k="coffre-conflits"]')),'Accueil : plus de documents à importer, audience un jour de garde toujours signalée');

    console.log('5. Lien coupé');
    await pg.evaluate(()=>{sessionStorage.setItem('coupe','1');MHCoffre.rafraichir(true)});await pg.waitForTimeout(400);
    const c=await pg.evaluate(()=>({t:(document.querySelector('#s-reg [data-k="coffre-etat"]')||{}).innerText||'',acc:MHCoffre.accueil()}));
    ok(/Le lien avec Coffre est coupé \(lien désactivé pour MesHeures\)\./.test(c.t)&&/Autres applications/.test(c.t)&&c.acc==='','dit simplement, marche à suivre donnée ; Accueil sans anciennes données');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    ok(!ext.length,'aucune requête hors de l’application'+(ext.length?' : '+ext.slice(0,3).join(' '):''));
  }catch(e){console.log('FAIL  exception : '+(e&&e.stack||e));fails++}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTout est vert.');process.exit(fails?1:0);
})();
