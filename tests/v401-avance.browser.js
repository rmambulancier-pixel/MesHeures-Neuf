#!/usr/bin/env node
/*
 * V40.1.2 · lignes des prochains jours préparées d'avance (résumé du widget, champ « avance »), après le constat du
 * 19/12/2026 : le matin, avant l'ouverture de l'application, « Ouvre MesHeures pour mettre à jour », puis, une fois le
 * service démarré par Android, ni barres ni prochain service. Copie anonymisée (e3-anonymise.json), journées futures
 * inventées. Les mêmes calculs que pour aujourd'hui sont appliqués à chaque jour ; rien n'est inventé.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const FX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/e3-anonymise.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.mjs':'text/javascript','.wasm':'application/wasm'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const days=JSON.parse(JSON.stringify(FX.days));
    /* journées futures inventées : service saisi d'avance le lundi 07/12, repos le 08/12, service le 10/12 */
    days['2026-12-07']={t:'T',deb:'07:00',fin:'19:00',p:[{d:'12:00',f:'12:30'}]};
    days['2026-12-08']={t:'REPOS'};
    days['2026-12-10']={t:'T',deb:'06:20',fin:'18:30',p:[]};
    const db={s:FX.s,days,periods:[],per:{start:'2026-11-30',nb:2},bul:{},romi:{},cmp:{},bulletins:FX.bulletins};
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.install({time:new Date('2026-12-05T20:00:00+01:00')});
    await pg.addInitScript(db=>{if(!localStorage.getItem('mesheures_v3'))localStorage.setItem('mesheures_v3',JSON.stringify(db))},db);
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
    await pg.waitForFunction(()=>window.MHWidget&&window.MH31,null,{timeout:20000});await pg.clock.runFor(1500);
    const r=await pg.evaluate(()=>{const o=MHWidget.donnees();return {o,taille:JSON.stringify(o).length,
      sem07:MHWidget.donnees&&JSON.stringify((o.avance.find(e=>e.date==='2026-12-07')||{}).semaine)}});
    const o=r.o,A=o.avance||[],e=d=>A.find(x=>x.date===d)||{};
    /* V40.3.0 : horizon porté à 14 jours (une quatorzaine), pour que Centre ait ses barres même sans ouverture de l'application */
    ok(o.date==='2026-12-05'&&A.length===14&&A[0].date==='2026-12-06'&&A[13].date==='2026-12-19','14 jours préparés, du 06/12 au 19/12');
    ok(e('2026-12-06').jour.type==='REPOS'&&e('2026-12-07').jour.type==='T'&&e('2026-12-07').jour.deb==='07:00'&&e('2026-12-07').jour.fin==='19:00','journées saisies d’avance : repos le 06/12, service 07:00 → 19:00 le 07/12');
    ok(e('2026-12-09').jour.type==='INCONNU'&&e('2026-12-09').jour.libelle==='Rien de prévu','jour sans rien de saisi ni de prévu : publié comme tel (« Rien de prévu »), pas comme un repos');
    ok(A.every(x=>x.jour.enService===false&&x.jour.debutEpoch===0),'aucun jour préparé n’est présenté comme en service');
    ok(e('2026-12-06').prochain&&e('2026-12-06').prochain.date==='2026-12-07'&&e('2026-12-07').prochain.date==='2026-12-10'&&e('2026-12-07').prochain.deb==='06:20','prochain service de chaque jour : 06/12 → 07/12 ; 07/12 → 10/12 06:20');
    ok(e('2026-12-19').prochain===null,'au-delà de l’horizon : aucun prochain service annoncé');
    const s07=e('2026-12-07').semaine,s06=e('2026-12-06').semaine;
    ok(s06.debut==='2026-11-30'&&s07.debut==='2026-12-07'&&s07.fin==='2026-12-13'&&s07.maxMin===2880,'semaine de chaque jour : 30/11 pour le 06/12, nouvelle semaine 07/12 → 13/12 sur 48 h');
    ok(s07.tteMin===e('2026-12-07').jour.tteMin+e('2026-12-10').jour.tteMin&&s07.tteMin>0,'semaine du 07/12 = journées saisies de cette semaine ('+s07.tteMin+' min)');
    const q06=e('2026-12-06').quatorzaine,qAuj=o.quatorzaine;
    ok(q06&&qAuj&&q06.debut===qAuj.debut&&q06.tteMin===qAuj.tteMin&&q06.objectifMin===qAuj.objectifMin,'même quatorzaine qu’aujourd’hui : mêmes chiffres que le bandeau de l’Accueil');
    const q07=e('2026-12-07').quatorzaine;
    ok(q07&&q07.debut!==qAuj.debut?q07.objectifMin>0:true,'quatorzaine suivante calculée par le moteur (calcPer), objectif '+(q07&&q07.objectifMin)+' min');
    ok(A.every(x=>x.semaine&&x.semaine.maxMin>0&&x.quatorzaine&&x.quatorzaine.objectifMin>0),'chaque jour a de quoi tracer Sem. et Quat. (plafonds connus)');
    ok(r.taille<120000,'résumé de taille raisonnable ('+Math.round(r.taille/1024)+' Ko)');
    const avant=await pg.evaluate(()=>JSON.stringify(DB.days));await pg.evaluate(()=>MHWidget.donnees());
    ok(await pg.evaluate(a=>JSON.stringify(DB.days)===a,avant),'préparer les lignes ne modifie aucune journée');
    ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
    await ctx.close();
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V40.1.2 (lignes préparées d’avance) : OK');process.exit(fails?1:0);
});
