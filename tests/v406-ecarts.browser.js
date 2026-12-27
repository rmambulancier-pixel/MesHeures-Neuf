#!/usr/bin/env node
/* V40.6.0 (données fictives) : l'écran Écarts se calcule sans période enregistrée et sans rien écrire ;
 * « à ce jour » + détail = « fin prévue », au centime. */
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');
let chromium;try{({chromium}=require('playwright'))}catch(e){console.log('Playwright absent : test ignoré');process.exit(2)}
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),T={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json'};
const s=http.createServer((q,r)=>{const p=q.url.split('?')[0].replace(/^\/$/,'/index.html');fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':T[path.extname(p)]||'application/octet-stream'});r.end(b)})});
s.listen(0,async()=>{
  const b=await chromium.launch();let fails=0;
  const t=async(n,f)=>{try{await f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+e.message)}};
  const pg=await b.newPage({serviceWorkers:'block'}),erreurs=[];pg.on('pageerror',e=>erreurs.push(e.message));
  await pg.clock.setFixedTime(new Date('2026-12-27T10:00:00+01:00'));
  await pg.goto('http://127.0.0.1:'+s.address().port);await pg.waitForTimeout(1500);
  await pg.evaluate(()=>{DB.periods=[];DB.days={};
    for(let k='2026-11-02';k<'2026-12-24';k=addD(k,1)){const j=new Date(k+'T12:00').getDay();if(j&&j<6)DB.days[k]={t:'T',deb:'08:00',fin:'18:00',p:[{d:'12:00',f:'13:00'}]}}
    DB.per={start:'2026-11-30',nb:2};DB.s.net=0.78;save()});
  const etat=()=>pg.evaluate(()=>JSON.stringify([DB,Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])]));
  await pg.evaluate(()=>tab('audit'));await pg.waitForTimeout(800);
  await t('sans période enregistrée : score calculé, mention affichée',async()=>{
    const x=await pg.locator('#s-audit').innerText();
    assert.ok(!/Données insuffisantes/.test(x));assert.ok(/rien n.est enregistré/.test(x),x.slice(0,300))});
  await t('afficher les Écarts ne modifie ni la base ni le stockage',async()=>{
    const av=await etat();await pg.evaluate(()=>renderAudit());await pg.waitForTimeout(300);
    assert.strictEqual(await etat(),av);assert.strictEqual(await pg.evaluate(()=>DB.periods.length),0)});
  await t('une période enregistrée : seules les périodes enregistrées comptent',async()=>{
    const r=await pg.evaluate(()=>{DB.periods=[{start:'2026-11-30',nb:2}];const a=mhPeriodesAudit();DB.periods=[];return [a.auto,a.liste.length]});
    assert.deepStrictEqual(r,[false,1])});
  await t('écart « à ce jour » → « fin prévue » juste au centime (200 taux)',async()=>{
    const faux=await pg.evaluate(()=>{let n=0;const net=DB.s.net;for(let i=0;i<200;i++){DB.s.net=0.70+i*0.000537;save();const E=MHPaieBulletin.estimations();
      const c=v=>Math.round((v||0)*100);if(c(E.fin.net)-c(E.aCeJour.net)!==c(E.detail.base.net)+c(E.detail.projection.net))n++}DB.s.net=net;return n});
    assert.strictEqual(faux,0)});
  await t('aucune erreur JavaScript',async()=>assert.deepStrictEqual(erreurs,[]));
  await t('installation neuve : base vide, tous les écrans s’ouvrent sans erreur',async()=>{
    const c=await b.newContext({serviceWorkers:'block'}),n=await c.newPage(),er=[],al=[];n.on('pageerror',e=>er.push(e.message));n.on('dialog',d=>{al.push(d.message());d.accept()});
    await n.goto('http://127.0.0.1:'+s.address().port);await n.waitForTimeout(1500);
    for(const x of ['home','jour','mois','paie','audit','bul','romi','reg']){await n.evaluate(v=>tab(v),x);await n.waitForTimeout(250)}
    assert.deepStrictEqual(await n.evaluate(()=>[Object.values(DB.days).filter(d=>d.t==="T").length,DB.periods.length,Object.keys(JSON.parse(localStorage.getItem("mesheures_v3")||"{}").days||{}).length]),[0,0,0]);
    assert.deepStrictEqual(er,[]);assert.ok(!al.some(m=>/Archive/.test(m)),al.join(' | '));await c.close()});
  await b.close();s.close();console.log(fails?`\n${fails} échec(s)`:'\nTout est vert.');process.exit(fails?1:0);
});
