#!/usr/bin/env node
/*
 * V39.0.2 : améliorations après le diagnostic du 03/12/2026 (données fictives).
 *  1. En service depuis 9h45, 12h40, minimum 4h30 : données du widget (le texte est testé dans la JVM).
 *  2. Copies de sécurité internes : 2 gardées quand la sauvegarde automatique a réussi depuis moins de 7 jours, 5 sinon.
 * (Contrôle du mois, paniers et habillage indicatifs : v380-controle ; widget Android : v378-widget-android.)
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
async function ouvrir(b,quand,days,extra){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.install({time:new Date(quand)});
  const s=Object.assign(JSON.parse(JSON.stringify(R2.s)),{min:true});
  await pg.addInitScript(([db,extra])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));Object.entries(extra||{}).forEach(([k,v])=>localStorage.setItem(k,v));sessionStorage.setItem('s','1')}}catch(e){}},
    [{s,days,periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},extra]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(2500);
  return {ctx,pg,errs};
}
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Minimum 4h30 pendant le service : données transmises au widget Android');
    {const {ctx,pg,errs}=await ouvrir(b,'2026-12-03T12:40:00',{'2026-12-03':{t:'T',p:[],deb:'09:45',running:true,startEpoch:ep('2026-12-03','09:45')}});
      const j=await pg.evaluate(()=>MHWidget.donnees().jour);
      ok(j.enService&&j.tteMin===270&&j.ampMin===175&&j.pauseMin===0&&j.ttePlancherMin===270,'widget : TTE 4h30 (minimum), amplitude 2h55, pause 0, minimum 4h30 : le widget affiche « travaillé 2h55 · compté 4h30 (minimum) » (WidgetModele.tteService, test JVM)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('2. Copies de sécurité internes');
    const cinq={};for(let i=1;i<=5;i++)cinq['mesheures_v3_v30_backup_'+(1790000000000+i)]=JSON.stringify({format:'MesHeures Backup',n:i});
    const copies=pg=>pg.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mesheures_v3_v30_backup_')).sort());
    {const {ctx,pg}=await ouvrir(b,'2026-12-03T12:40:00',{},Object.assign({},cinq,{mh38s_ok:String(ep('2026-12-02','23:00'))}));
      const r=await pg.evaluate(()=>mhV30Backup('test'));const k=await copies(pg);
      ok(r.ok&&k.length===2&&k[1]===r.key&&k[0]==='mesheures_v3_v30_backup_1790000000005','sauvegarde automatique réussie hier : 2 copies gardées, les plus récentes');
      await ctx.close()}
    {const {ctx,pg}=await ouvrir(b,'2026-12-03T12:40:00',{},Object.assign({},cinq));
      await pg.evaluate(()=>mhV30Backup('test'));const k=await copies(pg);
      ok(k.length===5&&!k.includes('mesheures_v3_v30_backup_1790000000001'),'sans sauvegarde automatique : 5 copies, comme avant');
      await ctx.close()}
    {const {ctx,pg}=await ouvrir(b,'2026-12-03T12:40:00',{},Object.assign({},cinq,{mh38s_ok:String(ep('2026-11-20','10:00'))}));
      await pg.evaluate(()=>mhV30Backup('test'));const k=await copies(pg);
      ok(k.length===5,'dernière sauvegarde automatique il y a 13 jours : 5 copies');
      await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V39.0.2 (améliorations) : OK');process.exit(fails?1:0);
});
