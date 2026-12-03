#!/usr/bin/env node
/*
 * V39.0.1 : service non arrêté (constat du 28/11/2026 à 13h55, données reproduites avec des valeurs fictives).
 * Service du ven. 27/11 programmé à 12:15 sans fin, jamais arrêté ; service du 28/11 06:30 → 14:00 terminé. Avant :
 * Accueil et widget « En service depuis 12h15 · 25h40 », amplitude 1h40, et l'arrêt écrivait 13:56 comme fin du 27/11.
 * Attendu : plus de chronomètre de 25 h ; bandeau « Service du ven. 27/11 non arrêté » ; l'heure de fin réelle est
 * demandée et rien n'est écrit sans elle. Non-régression : nuit en cours après minuit, service normal, limite à 16 h.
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
const ep=(k,h)=>new Date(k+'T'+h+':00').getTime();
const db=days=>({s:JSON.parse(JSON.stringify(R2.s)),days,periods:[],per:{start:'2026-11-16',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
const constat=()=>({
  '2026-11-26':{t:'T',p:[{d:'11:30',f:'12:00'}],deb:'09:50',fin:'17:00',running:false,startEpoch:0},
  '2026-11-27':{t:'T',p:[],deb:'12:15',running:true,startEpoch:ep('2026-11-27','12:15'),
    prog:{deb:'12:15',fin:null,type:'T',etat:'demarre',source:{type:'manuel'},creeLe:'2026-11-26T19:04:55.882Z',majLe:'2026-11-26T19:04:55.882Z',jourCree:false,demarreLe:'2026-11-27T11:31:51.253Z'}},
  '2026-11-28':{t:'T',p:[],deb:'06:30',fin:'14:00',running:false,startEpoch:0,
    prog:{deb:'06:30',fin:'14:00',type:'T',etat:'cloture',source:{type:'manuel'},cloture:'manuelle',clotureLe:'2026-11-28T12:47:37.302Z'}}});
async function ouvrir(b,quand,days){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.install({time:new Date(quand)});
  await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},db(days));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(2500);
  return {ctx,pg,errs};
}
const etat=pg=>pg.evaluate(()=>{const a=MH30Live.activeRecord(),w=MHWidget.donnees().jour,h=document.getElementById('s-home');
  return {actif:a&&a.k,oublies:MH30Live.oublies().map(o=>o.k),horloge:(h.querySelector('[data-live-clock]')||{}).textContent,
    bandeau:(h.querySelector(':scope > [data-k="service-oublie"]')||{}).innerText||'',premier:(h.firstElementChild||{}).dataset&&h.firstElementChild.dataset.k,
    widget:{date:w.date,enService:w.enService},j27:Object.assign({},DB.days['2026-11-27']||{},{prog:undefined}),prog27:(DB.days['2026-11-27']||{}).prog,
    cd27:{amp:cd('2026-11-27').amp,tte:cd('2026-11-27').tte}}});

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Constat du 28/11 à 13h55');
    {const {ctx,pg,errs}=await ouvrir(b,'2026-11-28T13:55:00',constat());
      let e=await etat(pg);
      ok(e.actif===null,'plus « en service » : le service du 27/11 ouvert depuis 25h40 n’est plus le service en cours');
      ok(!/25h|25:/.test(e.horloge||''),'Accueil : plus de chronomètre 25h40 ('+e.horloge+')');
      ok(e.widget.enService===false&&e.widget.date==='2026-11-28','widget : plus « En service depuis 12h15 », journée du 28/11');
      ok(e.oublies.join()==='2026-11-27','service oublié détecté : 27/11');
      ok(e.premier==='service-oublie'&&/ven\. 27\/11 non arrêté/.test(e.bandeau)&&/12:15/.test(e.bandeau)&&/25h40/.test(e.bandeau),'bandeau rouge en tête de l’Accueil : '+e.bandeau.replace(/\s+/g,' '));
      const v=await pg.evaluate(()=>MHVerifications.collecter().filter(x=>/^OUBLI\|/.test(x.cle)).map(x=>x.niveau+' '+x.titre+' '+x.quand));
      ok(v.length===1&&/^b Service non arrêté 27\/11\/2026/.test(v[0]),'Vérifications : « à corriger » '+v[0]);
      await pg.evaluate(()=>tab('jour'));await pg.clock.runFor(400);
      ok(await pg.evaluate(()=>{const s=document.getElementById('s-jour');return s.firstElementChild&&s.firstElementChild.dataset.k==='service-oublie'}),'bandeau aussi en tête de la Saisie');
      await pg.evaluate(()=>tab('home'));await pg.clock.runFor(400);
      /* Plus tard : rien ne change */
      await pg.locator('#s-home [data-k="service-oublie"] [data-k="terminer"]').click();
      await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
      ok(/vendredi 27\/11/.test(t)&&/12:15/.test(t)&&/25h40/.test(t),'fenêtre : jour, début et durée affichés');
      await pg.locator('[data-k="mh-dialogue-annuler"]').click();await pg.clock.runFor(300);
      e=await etat(pg);ok(e.j27.running===true&&!e.j27.fin&&e.prog27.etat==='demarre','« Plus tard » : rien n’est écrit');
      /* fin réelle */
      await pg.locator('#s-home [data-k="service-oublie"] [data-k="terminer"]').click();
      await pg.waitForSelector('[data-k="mh-dialogue"] input');await pg.locator('[data-k="mh-dialogue"] input').fill('20:30');
      await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.clock.runFor(500);
      e=await etat(pg);
      ok(e.j27.fin==='20:30'&&e.j27.running===false&&e.j27.startEpoch===0&&e.j27.deb==='12:15','27/11 : fin 20:30 enregistrée, début conservé');
      ok(e.prog27.etat==='cloture'&&e.prog27.cloture==='manuelle','programmation du 27/11 clôturée (manuelle)');
      ok(e.cd27.amp===495&&e.cd27.tte===495,'27/11 : amplitude et TTE 8h15 (12:15 → 20:30)');
      ok(!e.bandeau&&!e.oublies.length,'bandeau retiré, plus aucun service oublié');
      const stocke=await pg.evaluate(()=>JSON.parse(localStorage.getItem('mesheures_v3')).days['2026-11-27'].fin);ok(stocke==='20:30','enregistré');
      const h=d=>JSON.stringify(['t','deb','fin','p','running'].map(c=>d[c]));
      const autres=await pg.evaluate(()=>[DB.days['2026-11-26'],DB.days['2026-11-28']]);
      ok(h(autres[0])===h(constat()['2026-11-26'])&&h(autres[1])===h(constat()['2026-11-28']),'26/11 et 28/11 intacts (type, horaires, pauses)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('2. Deux services ouverts : le plus récent est en cours, l’ancien est signalé');
    {const days=constat();days['2026-11-28']={t:'T',p:[],deb:'06:30',running:true,startEpoch:ep('2026-11-28','06:30')};
      days['2026-11-27']=Object.assign(days['2026-11-27'],{deb:'22:00',startEpoch:ep('2026-11-27','22:00')});
      const {ctx,pg}=await ouvrir(b,'2026-11-28T09:00:00',days);const e=await etat(pg);
      ok(e.actif==='2026-11-28'&&e.oublies.join()==='2026-11-27'&&/non arrêté/.test(e.bandeau),'28/11 en cours, 27/11 (11h ouvert) signalé');
      await ctx.close()}

    console.log('3. Non-régression');
    {const days={'2026-10-07':{t:'T',p:[],deb:'04:00',fin:'15:00',running:true,startEpoch:ep('2026-10-07','04:00')}};
      const {ctx,pg}=await ouvrir(b,'2026-11-28T13:55:00',days);const o=await pg.evaluate(()=>MH30Live.oublies().length);
      ok(o===0,'ancienne journée avec une fin mais encore marquée « running » : pas signalée (la fin existe)');
      await ctx.close()}
    {const days={'2026-11-27':{t:'NUIT',p:[],deb:'20:00',running:true,startEpoch:ep('2026-11-27','20:00')}};
      const {ctx,pg}=await ouvrir(b,'2026-11-28T05:00:00',days);const e=await etat(pg);
      ok(e.actif==='2026-11-27'&&!e.oublies.length&&!e.bandeau&&e.widget.enService===true,'nuit 20:00 en cours à 05:00 le lendemain : toujours en service, pas de bandeau');
      await ctx.close()}
    {const days={'2026-11-28':{t:'T',p:[],deb:'06:30',running:true,startEpoch:ep('2026-11-28','06:30')}};
      const {ctx,pg}=await ouvrir(b,'2026-11-28T13:55:00',days);let e=await etat(pg);
      ok(e.actif==='2026-11-28'&&!e.bandeau&&e.cd27!=null,'service normal du jour : en service');
      await pg.evaluate(()=>MH30Live.stop());e=await pg.evaluate(()=>DB.days['2026-11-28']);
      ok(e.fin==='13:55'&&e.running===false,'arrêt normal : fin = heure de l’arrêt (13:55)');
      await ctx.close()}
    {const days={'2026-11-27':{t:'NUIT',p:[],deb:'20:00',running:true,startEpoch:ep('2026-11-27','20:00')}};
      const {ctx,pg}=await ouvrir(b,'2026-11-28T11:59:00',days);let e=await etat(pg);
      ok(e.actif==='2026-11-27','15h59 ouvert : encore en service (limite = amplitude max 14 h + 2 h)');
      await pg.clock.runFor(2*60000+1000);await pg.evaluate(()=>MH30Live.render());await pg.clock.runFor(61000);e=await etat(pg);
      ok(e.actif===null&&e.oublies.join()==='2026-11-27'&&/non arrêté/.test(e.bandeau),'16h01 ouvert : service oublié, bandeau affiché sans relancer l’application');
      await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V39.0.1 (service non arrêté) : OK');process.exit(fails?1:0);
});
