#!/usr/bin/env node
/*
 * V39.4.0 : « C'est bon » dans Vérifications (Chromium, relevé de référence fictif 21/09 → 18/10/2026, le 14/10 à 15h).
 * Journées fictives : 02/10 de 15h30 (amplitude, à corriger) ; 05/10, 06/10, 07/10 de 7h sans pause (pause trop courte ×3).
 *  - phrases simples, une famille répétée = une ligne « N jours » ;
 *  - « C'est bon » : un appui, le point disparaît, il passe dans « Déjà validés » (DB.vus), DB.days inchangé ;
 *  - « Annuler » (avis) et « Annuler » (Déjà validés) le font revenir ;
 *  - « Tout est bon » valide les jours du groupe ; validation gardée après rechargement ;
 *  - une journée validée puis modifiée revient d'elle-même.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const days=JSON.parse(JSON.stringify(R2.days));
days['2026-10-02']={t:'T',deb:'06:00',fin:'21:30'};
['2026-10-05','2026-10-06','2026-10-07'].forEach(k=>{days[k]={t:'T',deb:'08:00',fin:'15:00',p:[]}});
const DB0={s:JSON.parse(JSON.stringify(R2.s)),days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}};

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900},isMobile:true,hasTouch:true});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.setFixedTime(new Date('2026-10-14T15:00:00'));
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},DB0);
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2200);
    await pg.evaluate(()=>tab('analyse'));await pg.waitForTimeout(800);
    const etat=()=>pg.evaluate(()=>{const c=document.querySelector('#s-analyse [data-k="verifications"]');
      return {lignes:[...c.querySelectorAll('.mh39v-l > li')].map(l=>({id:l.dataset.id||'',g:l.dataset.groupe||'',n:Number(l.dataset.n||1),t:l.innerText.replace(/\s+/g,' '),tc:l.textContent})),
        valides:[...c.querySelectorAll('[data-k="valides"] li')].map(l=>l.dataset.id),resume:c.querySelector('[data-k="resume"]').innerText,
        vus:Object.keys(DB.vus||{}),jours:JSON.stringify(DB.days)}});
    const e0=await etat();
    const amp=e0.lignes.find(l=>l.id==='AMPLITUDE|2026-10-02'),pause=e0.lignes.find(l=>l.g==='PAUSE');
    ok(amp&&/Journée trop longue \(amplitude\)/.test(amp.t)&&/C’est bon/.test(amp.t),'02/10 : « Journée trop longue (amplitude) » avec un bouton « C’est bon »');
    const N=pause?pause.n:0;
    ok(pause&&N>=3&&/Pause trop courte/.test(pause.t)&&new RegExp(N+' jours').test(pause.t)&&/Tout est bon/.test(pause.t)&&['05/10','06/10','07/10'].every(d=>pause.tc.includes(d)),
      'pauses (dont 05, 06 et 07/10) : une seule ligne « Pause trop courte · '+N+' jours » avec « Tout est bon »');
    ok(/Corrige ou dis que c’est bon/.test(e0.resume),'résumé : « Corrige ou dis que c’est bon »');

    /* C'est bon sur l'amplitude */
    await pg.locator('#s-analyse li[data-id="AMPLITUDE|2026-10-02"] [data-k="cest-bon"]').click();await pg.waitForTimeout(500);
    const e1=await etat();
    ok(!e1.lignes.some(l=>l.id==='AMPLITUDE|2026-10-02'),'« C’est bon » : le point disparaît, sans fenêtre de confirmation');
    ok(e1.valides.includes('AMPLITUDE|2026-10-02')&&e1.vus.includes('AMPLITUDE|2026-10-02'),'il passe dans « Déjà validés » (enregistré dans DB.vus)');
    ok(e1.jours===e0.jours,'aucune journée modifiée (DB.days identique)');
    const av=await pg.evaluate(()=>{const a=document.getElementById('mh394Avis');return a&&{on:a.classList.contains('on'),t:a.innerText}});
    ok(av&&av.on&&/Validé/.test(av.t)&&/Annuler/.test(av.t),'avis « Validé · Annuler »');
    await pg.locator('#mh394Avis [data-k="annuler"]').click();await pg.waitForTimeout(500);
    const e2=await etat();
    ok(e2.lignes.some(l=>l.id==='AMPLITUDE|2026-10-02')&&!e2.vus.includes('AMPLITUDE|2026-10-02'),'« Annuler » dans l’avis : le point revient');

    /* Tout est bon sur le groupe */
    await pg.locator('#s-analyse li[data-groupe="PAUSE"] > p [data-k="cest-bon"]').click();await pg.waitForTimeout(500);
    const e3=await etat();
    ok(!e3.lignes.some(l=>l.g==='PAUSE'||/^PAUSE\|/.test(l.id)),'« Tout est bon » : les 3 jours disparaissent');
    ok(['2026-10-05','2026-10-06','2026-10-07'].every(k=>e3.valides.includes('PAUSE|'+k)),'les 3 jours sont dans « Déjà validés »');
    const av2=await pg.evaluate(()=>document.getElementById('mh394Avis').innerText);
    ok(new RegExp(N+' points validés').test(av2),'avis « '+N+' points validés »');

    /* rechargement : gardé */
    await pg.reload();await pg.waitForTimeout(2200);await pg.evaluate(()=>tab('analyse'));await pg.waitForTimeout(800);
    const e4=await etat();
    ok(!e4.lignes.some(l=>l.g==='PAUSE')&&e4.valides.length===N,'après rechargement : toujours validés ('+e4.valides.length+')');

    /* Annuler depuis Déjà validés */
    await pg.evaluate(()=>{document.querySelector('[data-k="valides"]').open=true});
    await pg.locator('[data-k="valides"] li[data-id="PAUSE|2026-10-05"] button').click();await pg.waitForTimeout(500);
    const e5=await etat();
    ok(e5.lignes.some(l=>l.id==='PAUSE|2026-10-05')&&e5.valides.length===N-1,'« Annuler » dans Déjà validés : le 05/10 revient seul');

    /* journée validée puis modifiée : revient */
    await pg.evaluate(()=>{DB.days['2026-10-06']={t:'T',deb:'08:00',fin:'15:10',p:[]};save();mhRefresh();tab('analyse')});await pg.waitForTimeout(900);
    const e6=await etat();
    ok(e6.lignes.some(l=>l.g==='PAUSE'&&l.n===2||l.id==='PAUSE|2026-10-06'||l.t.includes('06/10')),'le 06/10 modifié : le point revient de lui-même');

    /* Saisie : alerte pause sans correction proposée, avec « C'est bon » */
    await pg.evaluate(()=>{curDate='2026-10-07';tab('jour');mhRefresh('test')});await pg.waitForTimeout(700);
    const sj=()=>pg.evaluate(()=>({al:[...document.querySelectorAll('#dAl .mh394-al')].map(a=>({id:a.dataset.id,t:a.innerText})),v:(document.querySelector('#dAl .mh394-alv')||{}).innerText||'',
      bandeau:(document.querySelector('#dWork .day-state b')||{}).textContent||''}));
    await pg.evaluate(()=>{MHVu.retablir('PAUSE|2026-10-07')});await pg.waitForTimeout(500);
    const s1=await sj();const a7=s1.al.find(a=>a.id==='PAUSE|2026-10-07');
    ok(a7&&!/Ajouter une pause/.test(a7.t)&&/C’est bon/.test(a7.t),'Saisie du 07/10 : alerte pause avec « C’est bon » seul, aucune correction proposée');
    await pg.locator('#dAl [data-id="PAUSE|2026-10-07"] [data-k="cest-bon"]').click();await pg.waitForTimeout(600);
    const s2=await sj();
    ok(!s2.al.some(a=>a.id==='PAUSE|2026-10-07')&&/1 alerte validée/.test(s2.v),'« C’est bon » dans Saisie : l’alerte est masquée, « 1 alerte validée · Annuler »');
    const nb=(s2.bandeau.match(/(\d+) alerte/)||[0,0])[1]*1;
    ok(nb===s2.al.length&&(s1.bandeau.match(/(\d+) alerte/)||[0,0])[1]*1===s1.al.length,'bandeau du jour : compte les seules alertes restantes ('+(s1.bandeau||'aucun')+' → '+(s2.bandeau||'aucun')+')');
    ok(await pg.evaluate(()=>!MHVerifications.collecter().some(x=>x.id==='PAUSE|2026-10-07')),'validée dans Saisie = validée dans Vérifications');
    await pg.locator('#dAl [data-k="annuler-valide"]').click();await pg.waitForTimeout(600);
    ok((await sj()).al.some(a=>a.id==='PAUSE|2026-10-07'),'« Annuler » dans Saisie : l’alerte revient');
    await pg.evaluate(()=>tab('analyse'));await pg.waitForTimeout(500);

    /* Accueil : compteur sans les points validés */
    const acc=await pg.evaluate(()=>MHVerifications.resume().total);
    const e7=await etat();
    ok(acc===e7.lignes.length/* V39.5.2 : une ligne regroupée compte pour 1, comme à l'écran */,'compteur = points encore à regarder ('+acc+')');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.4.0 (« C’est bon ») : OK');process.exit(fails?1:0);
});
