#!/usr/bin/env node
/*
 * V37.7 (cache 37.7.0) — Interface Material 3 Expressive dans l'application réelle (Chromium).
 *  police chargée ; barre à 5 onglets avec icônes ; bascule Réel / Prévu ; types de journée (Travail, Repos, Nuit, Autre) ;
 *  contrastes du texte (WCAG AA) en sombre et en clair ; aucun débordement à 360 / 412 / 448 px ; calculs inchangés ; 0 erreur JS.
 * Usage : node tests/v377-interface.browser.js · 0 = OK, 1 = échec, 2 = Playwright/Chromium indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.woff':'font/woff'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const TABS=['home','jour','mois','paie','analyse','prevu','reg','audit'];
async function ouvrir(b,W,theme){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W,height:900},colorScheme:theme,isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.setFixedTime(new Date('2026-10-16T21:00:00'));
  await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));localStorage.setItem('mesheures_theme',d.__t);sessionStorage.setItem('s','1')}}catch(e){}},
    {s:R1.s,days:R1.days,periods:[{start:'2026-08-24',nb:2}],per:{start:'2026-08-24',nb:2},bul:{},bulletins:[],romi:{},cmp:{},__t:theme});
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(1500);pg.errs=errs;pg.ctx=ctx;return pg;
}
/* rapport de contraste WCAG d'un élément de texte sur le premier fond opaque de ses ancêtres */
const CONTRASTE=()=>{const rgb=s=>{const m=s.match(/[\d.]+/g)||[];return m.map(Number)};const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};
  const fond=e=>{for(let p=e;p;p=p.parentElement){const c=rgb(getComputedStyle(p).backgroundColor);if(c.length>=3&&(c.length<4||c[3]>.9))return c}return rgb(getComputedStyle(document.body).backgroundColor)};
  const r=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const pires=[];document.querySelectorAll('section.on h2, section.on b, section.on .mut, section.on label, section.on small, section.on .kpi span, section.on td, #mhV30Nav button span:not(.mh377-pill)').forEach(e=>{
    if(!e.offsetParent||!e.textContent.trim())return;const cs=getComputedStyle(e);if(+cs.opacity<.99)return;const v=r(rgb(cs.color),fond(e));const gros=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6&&+cs.fontWeight>=700);
    if(v<(gros?3:4.5))pires.push(e.tagName+'.'+String(e.className).slice(0,20)+' «'+e.textContent.trim().slice(0,18)+'» '+v.toFixed(2))});return pires.slice(0,4)};
(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  try{
    console.log('1. Police, navigation, bascule Planning');
    {const pg=await ouvrir(b,412,'dark');
      ok(await pg.evaluate(async()=>{await document.fonts.ready;return document.fonts.check('16px "MH Sans"')&&[...document.fonts].some(f=>f.family.replace(/"/g,'')==='MH Sans'&&f.status==='loaded')}),'Google Sans Flex embarquée chargée');
      ok(await pg.evaluate(()=>/tabular-nums/.test(getComputedStyle(document.body).fontVariantNumeric)),'V39.9.7 : chiffres tabulaires');
      const nav=await pg.evaluate(()=>[...document.querySelectorAll('#mhV30Nav button')].map(x=>({t:x.dataset.navTab,l:x.innerText.trim(),svg:!!x.querySelector('svg.mhi'),h:x.getBoundingClientRect().height})));
      ok(nav.length===5&&nav.map(x=>x.l).join(',')==='Accueil,Saisie,Planning,Paie,Écarts'&&nav.every(x=>x.svg&&x.h>=48),'5 onglets avec icônes, zones tactiles ≥ 48 px : '+nav.map(x=>x.l).join(' · '));
      await pg.locator('#mhV30Nav [data-nav-tab="mois"]').click();await pg.waitForTimeout(300);
      ok(await pg.evaluate(()=>document.querySelector('#s-mois [data-k="seg-reel"]').getAttribute('aria-pressed')==='true'),'Planning : bascule visible, « Réel » sélectionné');
      await pg.locator('#s-mois [data-k="seg-prevu"]').click();await pg.waitForTimeout(400);
      const pv=await pg.evaluate(()=>({tab:window.curTab,on:document.querySelector('#mhV30Nav [aria-current="page"]')?.dataset.navTab,seg:document.querySelector('#s-prevu [data-k="seg-prevu"]')?.getAttribute('aria-pressed')}));
      ok(pv.tab==='prevu'&&pv.on==='mois'&&pv.seg==='true','« Prévu » ouvre le planning prévisionnel, l’onglet Planning reste allumé : '+JSON.stringify(pv));
      await pg.locator('#s-prevu [data-k="seg-reel"]').click();await pg.waitForTimeout(300);ok(await pg.evaluate(()=>window.curTab)==='mois','« Réel » revient au calendrier réel');
      console.log('2. Saisie : types de journée');
      await pg.evaluate(()=>{mhOpenDay('2026-09-14')});await pg.waitForTimeout(400);
      const ty=await pg.evaluate(()=>({vis:[...document.querySelectorAll('#dType .mh377-types button')].map(x=>x.innerText.trim()),cach:getComputedStyle(document.querySelector('#dType .mh377-autres')).display}));
      ok(ty.vis.join('|')==='Travail|Repos|Nuit|Autre'&&ty.cach==='none','accès direct Travail / Repos / Nuit / Autre, autres types repliés : '+ty.vis.join(' · '));
      await pg.locator('#dType .mh377-autre').click();await pg.waitForTimeout(150);
      ok(await pg.evaluate(()=>document.querySelectorAll('#dType .mh377-autres button').length===8&&getComputedStyle(document.querySelector('#dType .mh377-autres')).display!=='none'),'« Autre » déplie les 8 autres types');
      const avant=await pg.evaluate(()=>JSON.stringify(DB.days['2026-09-14']));
      await pg.locator('#dType .mh377-autres button',{hasText:/^Formation$/}).click();await pg.waitForTimeout(300);
      const apres=await pg.evaluate(()=>({t:DB.days['2026-09-14'].t,l:document.querySelector('#dType .mh377-autre').innerText.trim()}));
      ok(apres.t==='FORMATION'&&/^Formation/.test(apres.l),'choix « Formation » enregistré, le bouton « Autre » l’affiche : '+JSON.stringify(apres));
      await pg.locator('#dType .mh377-types button',{hasText:/^Travail$/}).click();await pg.waitForTimeout(300);
      ok(await pg.evaluate(()=>DB.days['2026-09-14'].t)==='T','retour à Travail en un appui');
      ok(pg.errs.length===0,'aucune erreur JavaScript '+pg.errs.join(' | '));await pg.ctx.close()}

    console.log('3. Contrastes, débordements, calculs : 360 / 412 / 448 px, sombre et clair');
    for(const W of [360,412,448])for(const theme of ['dark','light']){const pg=await ouvrir(b,W,theme),bad=[],faibles=[];
      for(const t of TABS){await pg.evaluate(t=>tab(t),t);await pg.waitForTimeout(250);
        const o=await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1?document.documentElement.scrollWidth:0);if(o)bad.push(t+' '+o+' px');
        if(W===412){const c=await pg.evaluate(CONTRASTE);if(c.length)faibles.push(t+' : '+c.join(', '))}}
      const G=await pg.evaluate(()=>{const G=calcPer('2026-08-24',2).G;return F(G.tte)+'/'+F(G.amp)+'/'+G.trav});
      ok(!bad.length,W+' px · '+theme+' : aucun débordement horizontal sur '+TABS.length+' écrans'+(bad.length?' → '+bad.join(', '):''));
      if(W===412)ok(!faibles.length,'412 px · '+theme+' : contraste du texte ≥ 4,5:1 (≥ 3:1 en grand)'+(faibles.length?' → '+faibles.slice(0,3).join(' | '):''));
      ok(G==='167h55/173h25/18'&&pg.errs.length===0,W+' px · '+theme+' : référence inchangée ('+G+'), 0 erreur JS');
      await pg.ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.7 (interface) : OK');process.exit(fails?1:0);
})();
