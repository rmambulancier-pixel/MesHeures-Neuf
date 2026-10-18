#!/usr/bin/env node
/*
 * V37.6.0 — Service en cours : TTE et amplitude affichés pendant le service (application réelle, Chromium, horloge contrôlée).
 * Usage : NODE_PATH=… node tests/v376-service-en-cours.browser.js   · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 *
 * Défauts démontrés le 12/10/2026 (antérieurs à V37.6.0, touchent aussi le démarrage MANUEL) :
 *  D1 (app-core.js cdRaw) : pendant la minute du début, la fin provisoire (heure actuelle) égale le début → +24 h :
 *     amplitude et TTE affichés 24h00.
 *  D2 (app-v30.js liveTick) : la boucle de la minute redessine sans invalider le cache du moteur : le TTE de la journée
 *     reste figé pendant le service tant que rien n'est enregistré.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const kpi=async pg=>{const t=(await pg.locator('#dKpi').innerText()).replace(/\s+/g,' ');return {amp:(t.match(/(\S+) Amplitude/)||[])[1],tte:(t.match(/(\S+) TTE/)||[])[1]}};
(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  try{
    for(const [nom,demarrer] of [['démarrage manuel (bouton)',pg=>pg.evaluate(()=>MH30Live.start())],
                                 ['démarrage programmé',pg=>pg.evaluate(()=>{MHProgrammation.programmer('2026-10-13',{deb:'07:00',fin:'15:00'})})]]){
      console.log('Service du 13/10 à 07:00, '+nom+', application ouverte');
      const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
      const debut=nom.startsWith('démarrage manuel')?'2026-10-13T07:00:05':'2026-10-12T22:00:00';
      await pg.clock.install({time:new Date(debut)});
      await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},{s:R1.s,days:{},periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(1500);
      await demarrer(pg);if(!nom.startsWith('démarrage manuel')){await pg.clock.setSystemTime(new Date('2026-10-13T07:00:05'));await pg.reload();await pg.clock.runFor(1500)}
      await pg.evaluate(()=>mhOpenDay('2026-10-13'));await pg.clock.runFor(300);
      let k=await kpi(pg);ok(k.amp==='0h00'&&k.tte==='0h00','07:00 (minute du début) : amplitude et TTE 0h00, jamais 24h00 (D1) : '+k.amp+' / '+k.tte);
      await pg.clock.runFor(76000);k=await kpi(pg);ok(k.tte==='0h01','07:01 (rafraîchi par la boucle de 15 s) : TTE 0h01 sans aucune action (D2) : '+k.tte);
      await pg.clock.runFor(29*60000);k=await kpi(pg);ok(k.tte==='0h30'&&k.amp==='0h30','07:30 : TTE 0h30, amplitude 0h30 : '+k.tte+' / '+k.amp);
      ok(!errs.length,'aucune erreur JavaScript');await ctx.close();
    }
    console.log('Service de nuit programmé 22:00 → 06:00, contrôlé après minuit (rattaché au 12/10)');
    {const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
      await pg.clock.install({time:new Date('2026-10-12T21:00:00')});
      await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},{s:R1.s,days:{},periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(1500);
      await pg.evaluate(()=>{MHProgrammation.programmer('2026-10-12',{deb:'22:00',fin:'06:00',type:'NUIT'})});
      await pg.clock.setSystemTime(new Date('2026-10-12T22:00:05'));await pg.reload();await pg.clock.runFor(1500);
      await pg.clock.runFor(150*60000+20000);   /* 00:30 le 13/10 */
      const etat=()=>pg.evaluate(()=>{const d=DB.days['2026-10-12'];return {active:MH30Live.active(),cle:MH30Live.activeKey(),t:d.t,running:!!d.running,fin:d.fin||null,tte:cd('2026-10-12').tte,aujourdhui:today(),hero:document.body.innerText.includes('En service')}});
      let e=await etat();
      ok(e.aujourdhui==='2026-10-13'&&e.t==='NUIT'&&e.running,'00:30 le 13/10 : le service de nuit du 12/10 est toujours ouvert (type NUIT)');
      ok(e.active&&e.cle==='2026-10-12','après minuit : le direct reste actif et rattaché au 12/10 (date de début) : '+e.active+' / '+e.cle);
      ok(e.tte>=150&&e.tte<=152,'00:30 : TTE continu après minuit (2h30) : '+e.tte+' min');
      ok(e.hero,'Accueil : « En service » affiché après minuit');
      await pg.clock.runFor(5*3600000+30*60000);   /* 06:00 */
      e=await etat();
      ok(!e.running&&e.fin==='06:00'&&e.tte===480&&!e.active,'06:00 : clôture automatique à l\'heure programmée, 8h00 de TTE, direct arrêté : '+e.fin+' / '+e.tte);
      ok(!errs.length,'aucune erreur JavaScript');await ctx.close();}
  }finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.6.0 (service en cours) : OK');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
