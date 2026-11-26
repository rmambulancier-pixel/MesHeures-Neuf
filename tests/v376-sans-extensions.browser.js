#!/usr/bin/env node
/*
 * V37.6.0-H — Section « Extensions » retirée : vérification dans l'application réelle (Chromium).
 *  - Réglages : plus de section Extensions, les autres sections sont là (contrat, tarifs, sauvegarde, archive) ;
 *  - aucun cadre d'extension créé, aucune erreur JavaScript sur tous les onglets ;
 *  - les modules déjà enregistrés (mesheures_plugins_v2) restent intacts dans le stockage, même après un enregistrement ;
 *  - calculs inchangés (référence 24/08 → 20/09/2026).
 * Usage : node tests/v376-sans-extensions.browser.js · 0 = OK, 1 = échec, 2 = Playwright/Chromium indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const PLUG=JSON.stringify([{id:'test-perso',name:'Module personnel',version:'1.0',enabled:true,html:'<b>x</b>',script:''}]);
(async()=>{
  const srvP=new Promise(r=>srv.listen(0,r));await srvP;const port=srv.address().port;let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}});
    await ctx.addInitScript(([d,pl])=>{try{if(!localStorage.getItem('mesheures_v3')){localStorage.setItem('mesheures_v3',JSON.stringify(d));localStorage.setItem('mesheures_plugins_v2',pl)}}catch(e){}},
      [{s:R1.s,days:R1.days,periods:[],per:{start:'2026-08-24',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},PLUG]);
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.setFixedTime(new Date('2026-10-16T10:00:00'));
    await pg.goto(`http://127.0.0.1:${port}/index.html`);await pg.waitForTimeout(1500);
    for(const t of ['home','jour','mois','paie','audit','bul','romi','analyse','prevu','reg']){await pg.evaluate(t=>{try{tab(t)}catch(e){}},t);await pg.waitForTimeout(350)}
    const reg=await pg.evaluate(()=>{const s=document.getElementById('s-reg');return {txt:s?s.textContent:'',/* V39 : sections rangées en groupes fermés, présentes mais non affichées */frames:document.querySelectorAll('.mhx-frame,iframe[sandbox]').length,
      fn:typeof window.mhRenderPlugins,imp:!!document.getElementById('mhPluginFile')}});
    ok(!/Extensions|Installer \.mhplugin|Export plugins/.test(reg.txt)&&!reg.imp,'Réglages : plus de section Extensions ni d’installation');
    ok(['Identité & contrat','Tarifs','Sauvegarde JSON','Archive PDF pré-chargée'].every(x=>reg.txt.includes(x)),'Réglages : les autres sections sont présentes');
    ok(reg.frames===0&&reg.fn==='undefined','aucun module d’extension chargé ni affiché');
    await pg.evaluate(()=>{save()});
    ok(await pg.evaluate(()=>localStorage.getItem('mesheures_plugins_v2'))===PLUG,'modules déjà enregistrés conservés tels quels dans le stockage');
    const G=await pg.evaluate(()=>{const G=calcPer('2026-08-24',2).G;return {tte:F(G.tte),amp:F(G.amp),j:G.trav}});
    ok(G.tte==='167h55'&&G.amp==='173h25'&&G.j===18,'référence 24/08 → 20/09/2026 inchangée : '+JSON.stringify(G));
    ok(errs.length===0,'aucune erreur JavaScript sur les 10 onglets '+errs.join(' | '));
    await ctx.close();
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.6.0-H (extensions retirées) : OK');process.exit(fails?1:0);
})();
