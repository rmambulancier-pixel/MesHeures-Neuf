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
  await t('V40.7.0 : les journées hors des périodes enregistrées sont complétées, sans écriture ni double compte',async()=>{
    const r=await pg.evaluate(()=>{DB.periods=[{start:'2026-11-30',nb:1}];const a=mhPeriodesAudit(),vus={};let doubles=0;
      a.liste.forEach(p=>{for(let i=0;i<p.nb*14;i++){const k=addD(p.start,i);if(vus[k])doubles++;vus[k]=1}});
      const hors=Object.keys(DB.days).filter(k=>!vus[k]),n=DB.periods.length;DB.periods=[];return {auto:a.auto,doubles,hors,n}});
    assert.ok(r.auto>=1);assert.strictEqual(r.doubles,0);assert.strictEqual(r.n,1);
    assert.ok(r.hors.every(k=>k>='2026-12-14'),'seule la quatorzaine en cours reste hors audit : '+r.hors)});
  await t('V40.7.0 : une journée de 17h15 n’est pas rognée dans le graphique du Planning',async()=>{
    const r=await pg.evaluate(async()=>{const av=DB.days['2026-12-10'];DB.days['2026-12-10']={t:'T',deb:'06:30',fin:'00:45',p:[{d:'12:30',f:'13:00'},{d:'19:30',f:'20:00'}]};save();
      tab('mois');await new Promise(z=>setTimeout(z,900));
      const h=[...document.querySelectorAll('.mh395m-g rect.barre')].map(e=>[e.textContent,+e.getAttribute('height')]);DB.days['2026-12-10']=av;save();tab('audit');return h});
    const dix=r.find(x=>x[0].startsWith('10 :')),neuf=r.find(x=>x[0].startsWith('9 :'));assert.ok(dix&&neuf,JSON.stringify(r.slice(0,3)));
    assert.ok(Math.abs(dix[1]/neuf[1]-1035/540)<0.03,dix+' / '+neuf)});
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
