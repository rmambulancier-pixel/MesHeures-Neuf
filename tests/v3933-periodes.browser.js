#!/usr/bin/env node
/*
 * V39.3.3 : périodes de relevé réelles dans toute l'application (Chromium, données fictives, 12/12/2026).
 * ROMI1 importé du 19/10 au 29/11/2026 (3 quatorzaines) → relevé en cours 30/11 → 27/12 partout : Paie (carte
 * « Découpage des relevés »), MHPeriode, widget, contrôle du mois (6 semaines), compteur, export Muse.
 * Déclaration manuelle « le relevé en cours compte 3 quatorzaines », retrait, refus sur une période couverte par un ROMI1.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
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
function jours(){
  const d={};for(let x=new Date('2026-10-19T12:00:00');x<=new Date('2026-12-11T12:00:00');x.setDate(x.getDate()+1)){const k=x.toISOString().slice(0,10),w=x.getDay();
    d[k]=w===0||w===6?{t:'REPOS',p:[]}:{t:'T',deb:'07:00',fin:'16:00',p:[{d:'12:00',f:'12:30'}],panier:'EXT',mealV:3}}
  return d;
}
const ROMI={'2026-10-19_2026-11-29':{data:{periodStart:'2026-10-19',periodEnd:'2026-11-29',ttePeriodH:224.09,hsPeriodH:21.09,presenceDays:26,rcBalanceH:174.15,hs125PaidH:14.67}}};
async function ouvrir(b,avecRomi){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.install({time:new Date('2026-12-12T15:00:00')});
  await pg.addInitScript(([db,romi])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));if(romi)localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi));sessionStorage.setItem('s','1')}}catch(e){}},
    [{s:R2.s,days:jours(),periods:[],per:{start:'2026-11-16',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},avecRomi?ROMI:null]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(3000);
  return {ctx,pg,errs};
}
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    /* sans ROMI1 : rien ne change */
    {const {ctx,pg,errs}=await ouvrir(b,false);
      const c=await pg.evaluate(()=>MHPeriode.courante());
      ok(c.debut==='2026-11-16'&&c.fin==='2026-12-13'&&c.nb===2,'sans ROMI1 : relevé en cours 16/11 → 13/12 (inchangé)');
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));await ctx.close()}

    const {ctx,pg,errs}=await ouvrir(b,true);
    const x=await pg.evaluate(()=>{const c=MHPeriode.courante(),w=MHWidget.donnees().releve,ctl=MHControle.analyser('2026-10-19'),ctl2=MHControle.analyser('2026-12-10'),
      e=MHMuse.construire(),rel=e.releves.map(r=>r.debut+'→'+r.fin+'/'+r.quatorzaines);
      const G3=calcPer('2026-10-19',3).G;
      return {c,w:{debut:w&&w.debut,fin:w&&w.fin,tte:w&&w.tteMin},ctl:ctl&&ctl.periode,ctlTte:ctl&&(ctl.lignes.find(l=>l.cle==='tte')||{}).mh,G3tte:G3.tte,ctl2:ctl2&&ctl2.periode,rel,
        mois:MHPeriode.moisPaie('2026-10-19').mois,ass:MHAssistantPaie&&MHAssistantPaie.period?MHAssistantPaie.period():null}});
    ok(x.c.debut==='2026-11-30'&&x.c.fin==='2026-12-27'&&x.c.nb===2&&x.c.source==='suite','relevé en cours : 30/11 → 27/12 (2 quatorzaines à la suite du ROMI1)');
    ok(x.w.debut==='2026-11-30'&&x.w.fin==='2026-12-27','widget : même relevé ('+x.w.debut+' → '+x.w.fin+')');
    ok(x.ctl&&x.ctl.debut==='2026-10-19'&&x.ctl.fin==='2026-11-29','contrôle du mois : période du ROMI1 (19/10 → 29/11)');
    ok(x.ctlTte===x.G3tte&&x.G3tte>0,'contrôle du mois : TTE calculé sur les 3 quatorzaines ('+x.ctlTte+' min)');
    ok(x.ctl2&&x.ctl2.debut==='2026-11-30','contrôle du relevé en cours : 30/11');
    ok(x.rel.includes('2026-10-19→2026-11-29/3')&&x.rel.includes('2026-11-30→2026-12-27/2')&&!x.rel.some(r=>r.startsWith('2026-11-16')),'export Muse : relevés aux vraies dates ('+x.rel.slice(-3).join(', ')+')');
    ok(x.mois==='2026-11','mois de paie du ROMI1 : novembre 2026');

    /* carte Paie */
    await pg.evaluate(()=>{tab('paie');MHPeriodesPaie.rendre();let d=document.getElementById('mhPeriodesCard').closest('details');while(d){d.open=true;d=d.parentElement&&d.parentElement.closest('details')}});   /* groupe « Documents et période » */await pg.clock.runFor(500);
    const carte=await pg.evaluate(()=>{const c=document.getElementById('mhPeriodesCard');return c?{t:c.innerText,w:c.scrollWidth<=c.clientWidth+1}:null});
    ok(carte&&/Relevé en cours : 30\/11 → 27\/12\/2026/.test(carte.t)&&/à la suite du ROMI1 du 19\/10 au 29\/11\/2026/.test(carte.t)&&/ROMI1 · 19\/10 → 29\/11\/2026 \(3 quatorzaines\)/.test(carte.t)&&carte.w,
      'carte « Découpage des relevés » : relevé en cours, origine, ROMI1 listé, sans débordement');

    /* déclaration : le relevé en cours compte 3 quatorzaines, puis retrait */
    await pg.locator('#mhPeriodesCard [data-k="periode-declarer"]').click();await pg.clock.runFor(400);
    const d=await pg.evaluate(()=>({c:MHPeriode.courante(),s:JSON.parse(localStorage.getItem('mesheures_v3')).s.periodesPaie,t:document.getElementById('mhPeriodesCard').innerText,w:MHWidget.donnees().releve}));
    ok(d.c.debut==='2026-11-30'&&d.c.fin==='2027-01-10'&&d.c.nb===3&&d.s&&d.s.length===1&&d.s[0].fin==='2027-01-10','déclaré : 30/11 → 10/01/2027 (3 quatorzaines), enregistré dans les réglages');
    ok(d.w&&d.w.fin==='2027-01-10'&&/compte 2 quatorzaines/.test(d.t),'widget et carte suivent la déclaration');
    const refus=await pg.evaluate(()=>MHPeriodesPaie.declarer('2026-11-02',2));
    ok(!refus.ok&&/ROMI1/.test(refus.erreur),'déclaration refusée sur une période couverte par un ROMI1');
    await pg.evaluate(()=>{MHPeriodesPaie.retirer('2026-11-30')});await pg.clock.runFor(200);
    ok(await pg.evaluate(()=>MHPeriode.courante().fin)==='2026-12-27','retrait : retour à 30/11 → 27/12');

    /* compteur : navigation par relevés réels */
    const nav=await pg.evaluate(()=>{const C=window.MHCompteur;if(!C||typeof C.data!=='function')return null;const a=C.data({start:'2026-11-05'});return a&&a.periode});
    ok(!nav||(nav.debut==='2026-10-19'&&nav.fin==='2026-11-29'),'compteur : relevé du 19/10 au 29/11'+(nav?'':' (module sans accès direct, ignoré)'));
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+(e&&e.stack||e));fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'v3933-periodes : tout est conforme');process.exit(fails?1:0);
});
