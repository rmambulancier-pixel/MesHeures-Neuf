#!/usr/bin/env node
/*
 * V40.2.0 : net attendu des relevés terminés, publié pour MoneyPilot (application réelle, Chromium, horloge contrôlée).
 * Usage : node tests/v402-paie-moneypilot.browser.js · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 * Données : relevé de référence des tests (fixtures/ref-2026-08-24.json), aucune donnée réelle.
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

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  try{
    console.log('1. Le 01/10/2026 : le relevé de référence 24/08 → 20/09 est terminé');
    const {ctx,pg,errs}=await ouvrir(b,'2026-10-01T12:00:00',{s:R1.s,days:R1.days,periods:[],per:{start:'2026-07-27',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    const w=await pg.evaluate(()=>{const W=window.__W||[];return W.length?JSON.parse(W[W.length-1]):null});
    ok(w&&Array.isArray(w.paies),'résumé envoyé au widget avec la liste « paies »');
    const p=(w.paies||[]).find(x=>x.debut==='2026-08-24');
    ok(!!p&&p.fin==='2026-09-20','relevé 24/08 → 20/09 publié parmi les relevés terminés');
    const ref=await pg.evaluate(()=>Math.round(brutOf(calcPer('2026-08-24',2).G).netEst*100));
    ok(p&&p.totalCents===ref,'net attendu = total versé estimé du moteur pour ce relevé ('+(p&&p.totalCents)+' = '+ref+')');
    ok(p&&p.bulletinNetCents===null,'aucun bulletin importé : pas de net payé');
    ok(w.paies.length<=3&&w.paies.every(x=>x.fin<w.releve.debut),'au plus 3 relevés, tous terminés avant le relevé en cours ('+w.paies.map(x=>x.debut+'→'+x.fin).join(', ')+')');
    ok(w.paies.every((x,i)=>i===0||x.fin<w.paies[i-1].debut),'du plus récent au plus ancien, sans chevauchement');
    ok(w.paies.every(x=>Object.keys(x).sort().join()==='bulletinNetCents,debut,fin,totalCents'),'quatre champs seulement : ni brut, ni heures, ni écart');
    const bn=await pg.evaluate(()=>{DB.bulletins=[{mois:'2026-09',net:2722.62}];return MHWidget.donnees().paies.find(x=>x.debut==='2026-08-24').bulletinNetCents});
    ok(bn===272262,'bulletin de septembre importé : net payé repris pour ce relevé ('+bn+')');
    const releve=await pg.evaluate(()=>{DB.bulletins=[];const d=MHWidget.donnees();return d.releve&&d.releve.debut});
    ok(!!releve&&releve>'2026-09-20','le relevé en cours reste celui qui contient aujourd’hui ('+releve+')');
    ok(errs.length===0,'aucune erreur JavaScript '+errs.join(' | '));
    await ctx.close();
  }catch(e){fails++;console.log('FAIL  '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?'\nTest navigateur V40.2.0 (paie pour MoneyPilot) : '+fails+' échec(s)':'\nTest navigateur V40.2.0 (paie pour MoneyPilot) : OK');
  process.exit(fails?1:0);
})();
