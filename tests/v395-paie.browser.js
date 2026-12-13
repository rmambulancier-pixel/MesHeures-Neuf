#!/usr/bin/env node
/*
 * V39.5.0 : Paie simple, calculée comme le bulletin (Chromium, données fictives).
 *  - MHPaieBulletin.brut(G) = brutOf du moteur avec la base mensuelle (35 h × 52 / 12 = 151,67 h) en heures normales ;
 *    le Contrôle du mois compare ce brut au bulletin.
 *  - ‹ › va d'un relevé réel au suivant : ROMI1 « novembre » 19/10 → 29/11 (3 quatorzaines), puis 30/11 → 27/12 ;
 *    un DB.per resté à 2 quatorzaines sur un relevé de 3 est réaligné.
 *  - Carte « Paie de <mois> » : quatorzaines, net, tableau Bulletin / MesHeures, écart TTE avec « C'est bon », documents.
 *  - Aucune journée modifiée. 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const ROMI={'2026-10-19_2026-11-29':{data:{periodStart:'2026-10-19',periodEnd:'2026-11-29',ttePeriodH:224.09,hsPeriodH:21.09,presenceDays:26,rcBalanceH:174.15,hs125PaidH:14.67}}};
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:360,height:900},isMobile:true,hasTouch:true});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.setFixedTime(new Date('2026-12-12T15:00:00'));
    await pg.addInitScript(([db,romi])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi));sessionStorage.setItem('s','1')}}catch(e){}},
      [{s:R2.s,days:R2.days,periods:[],per:{start:'2026-10-19',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},ROMI]);
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2200);
    const jours0=await pg.evaluate(()=>JSON.stringify(DB.days));

    /* 1. calcul */
    const c=await pg.evaluate(()=>{const G=calcPer('2026-09-21',2).G,B=MHPaieBulletin.brut(G),R=brutOf(Object.assign({},G,{nor:9100})),O=brutOf(G);
      return {base:MHPaieBulletin.baseMensuelleMin(),tot:B.tot,ref:R.tot,ancien:O.tot,nor:B.L[0][1],h25:B.L.some(l=>/HS 25/.test(l[0])),
        ctl:(MHControle.analyser('2026-09-21').lignes.find(l=>l.cle==='brut')||{}).mh}});
    ok(c.base===9100,'base mensuelle : 35 h × 52 / 12 = 151,67 h (9 100 min)');
    ok(Math.abs(c.tot-c.ref)<1e-9&&c.nor==='151h40'&&c.h25,'brut comme le bulletin = moteur brutOf avec 151,67 h normales, HS et variables gardées ('+c.tot.toFixed(2)+' €)');
    ok(Math.abs(c.ctl-Math.round(c.tot*100)/100)<0.005,'Contrôle du mois : brut MesHeures = brut comme le bulletin ('+c.ctl+')');

    /* 2. navigation par relevés réels */
    await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(700);
    const n0=await pg.evaluate(()=>({per:DB.per,lbl:document.getElementById('pLbl').innerText.replace(/\s+/g,' ')}));
    ok(n0.per.start==='2026-10-19'&&n0.per.nb===3,'DB.per à 2 quatorzaines sur le relevé ROMI1 de 3 : réaligné (nb '+n0.per.nb+')');
    ok(n0.lbl==='Paie de novembre Heures du 19/10 au 29/11','titre « Paie de novembre · Heures du 19/10 au 29/11 » ('+n0.lbl+')');
    const nav=[];for(const s of [1,-1,-1,1])nav.push(await pg.evaluate(s=>{goPer(s);return DB.per.start+'/'+DB.per.nb},s));
    ok(nav.join(' ')==='2026-11-30/2 2026-10-19/3 2026-09-21/2 2026-10-19/3','‹ › : 30/11 (2 q.), 19/10 (3 q.), 21/09 (2 q.), 19/10 ('+nav.join(' ')+')');
    await pg.waitForTimeout(400);
    await pg.evaluate(()=>goPer(-1));await pg.waitForTimeout(400);
    const oct=await pg.evaluate(()=>document.getElementById('pLbl').innerText);
    ok(/^Paie d’octobre/.test(oct),'« Paie d’octobre » (élision) ('+oct.replace(/\s+/g,' ')+')');
    await pg.evaluate(()=>goPer(1));await pg.waitForTimeout(400);

    /* 3. carte */
    const k=await pg.evaluate(()=>{const c=document.querySelector('#s-paie [data-k="paie-simple"]'),nav=document.querySelector('#s-paie .nav');
      return {apres:nav.nextElementSibling===c,segs:[...c.querySelectorAll('.mh395p-seg span')].map(s=>s.textContent),net:c.querySelector('[data-k="net"]').textContent,
        t:c.innerText.replace(/\s+/g,' '),docs:[...c.querySelectorAll('.mh395p-docs>div')].map(d=>d.dataset.ok)}});
    ok(k.apres&&k.segs.join('|')==='19/10 → 01/11|02/11 → 15/11|16/11 → 29/11','carte sous la navigation, 3 quatorzaines ('+k.segs.join(' | ')+')');
    ok(/€$/.test(k.net)&&/Net estimé par MesHeures/.test(k.t)&&/Calculé comme le bulletin/.test(k.t),'sans bulletin : net estimé, « Calculé comme le bulletin » ('+k.net+')');
    ok(/Salaire de base — 151,67 h/.test(k.t.replace(/ /g,' '))&&/Heures sup. 25 %/.test(k.t.replace(/ /g,' ')),'tableau Bulletin / MesHeures : salaire de base 151,67 h, HS 25 % et 50 %');
    ok(k.docs.join('')==='10'&&/ROMI1 du 19\/10 au 29\/11 enregistré/.test(k.t)&&/Bulletin de novembre à ajouter/.test(k.t),'documents : ROMI1 enregistré, bulletin à ajouter');

    /* 4. écart TTE avec C'est bon (Contrôle simulé) */
    const e=await pg.evaluate(()=>{const o=MHControle.analyser;MHControle.analyser=d=>{const r=o(d);r.lignes=r.lignes.map(l=>l.cle==='tte'?Object.assign({},l,{mh:15685,ref:13445,statut:'ecart'}):l);return r};
      MHPaieBulletin.poser();const c=document.querySelector('[data-k="ecart-tte"]');const t=c&&c.innerText.replace(/\s+/g,' ');window.__o=o;return t});
    ok(e&&/37h20 de plus que le ROMI1/.test(e)&&/261h25/.test(e)&&/224h05/.test(e),'écart TTE en barres : « 37h20 de plus que le ROMI1 », 261h25 / 224h05');
    await pg.locator('[data-k="ecart-tte"] [data-k="cest-bon"]').click();await pg.waitForTimeout(300);
    ok(await pg.evaluate(()=>!document.querySelector('[data-k="ecart-tte"]')&&!!MHVu.vu('PAIE_TTE|2026-10-19','15685/13445')),'« C’est bon » : l’écart disparaît (DB.vus)');
    ok(await pg.evaluate(()=>{MHControle.analyser=d=>{const r=window.__o(d);r.lignes=r.lignes.map(l=>l.cle==='tte'?Object.assign({},l,{mh:15700,ref:13445,statut:'ecart'}):l);return r};MHPaieBulletin.poser();return !!document.querySelector('[data-k="ecart-tte"]')}),'chiffres changés : l’écart revient');
    await pg.evaluate(()=>{MHControle.analyser=window.__o});

    ok(await pg.evaluate(()=>JSON.stringify(DB.days))===jours0,'aucune journée modifiée');
    const deb=await pg.evaluate(()=>{const o=[];document.querySelectorAll('#s-paie [data-k="paie-simple"] *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)o.push(e.tagName)});return o});
    ok(!deb.length,'rien ne déborde à 360 px'+(deb.length?' : '+deb.join(','):''));
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.5.0 (Paie comme le bulletin) : OK');process.exit(fails?1:0);
});
