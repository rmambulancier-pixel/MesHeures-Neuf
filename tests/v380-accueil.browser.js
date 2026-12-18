#!/usr/bin/env node
/*
 * V38.0.0 (chantier 4) : Accueil en trois blocs (ma journée, ma quatorzaine, ma paie), prochaine action, puis « Tout le
 * détail » replié ; Saisie : « Autre » en deux colonnes sans chevauchement (capture du 07/11/2026, 15h26).
 * Application réelle (Chromium), relevé de référence 21/09 → 18/10/2026, le 14/10 à 15h.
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
async function ouvrir(b,W,theme){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W,height:900},deviceScaleFactor:1,colorScheme:theme||'dark',isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.setFixedTime(new Date('2026-10-14T15:00:00'));
  await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
    {s:R2.s,days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2200);
  return {ctx,pg,errs};
}
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Accueil en trois blocs');
    {const {ctx,pg,errs}=await ouvrir(b,412);
      const o=await pg.evaluate(()=>{const h=document.querySelector('#s-home .mh31-home');return [...h.children].filter(e=>e.dataset.k!=='bandeau'/* V39.5.0 : bandeau dessiné en tête (v395-dessins) */).map(e=>e.dataset.k||(e.querySelector('.mh31-eyebrow')||{}).textContent||e.className.split(' ')[0])});
      /* V39.5.2 : « Prochaine action » retirée (doublon de la ligne Vérifications de « Ma paie ») */
      const sv=o.indexOf('prochain-service'),od=o.filter(x=>x!=='prochain-service');
      const od2=od.filter(x=>x!=='ecarts-accueil'&&x!=='verifications');   /* V39.9.7 : écarts et points à corriger, seulement s'il y en a */
      ok(od2[1]==='ma-quatorzaine'&&od2[2]==='ma-paie'&&!o.includes('tout-le-detail'),'ordre : journée, ma quatorzaine, ma paie, (écarts, vérifications, prochain service) ; détail du calcul hors de l’Accueil : '+JSON.stringify(o));
      /* V39.9.8 : « Détail du calcul » en bas de l'écran Paie */
      const det=await pg.evaluate(()=>{const d=document.querySelector('#s-paie [data-k="tout-le-detail"]'),g=d.closest('[data-groupe="calcul"]');return {open:d.open,txt:(g?g.querySelector('summary').textContent:'')+d.textContent,n:document.querySelectorAll('[data-k="tout-le-detail"]').length,dernier:document.getElementById('mh40Detail').closest('section').id}});
      ok(det.n===1&&det.dernier==='s-paie'&&/Détail du calcul/.test(det.txt),'un seul « Détail du calcul », dans l’écran Paie');
      ok(!det.open&&/SMART CONTROL/i.test(det.txt)&&/PILOTAGE/.test(det.txt)&&/INTELLIGENCE/.test(det.txt)&&/Compteur heures/i.test(det.txt),'« Tout le détail » replié, avec Smart Control, Pilotage, Intelligence, Compteur heures (rien de supprimé)');
      const q=await pg.evaluate(()=>{const q=MH31.quatorzaine(),t=document.querySelector('[data-k="ma-quatorzaine"]').innerText;return {q,t}});
      ok(new RegExp(Math.floor(q.q.actual/60)+'h'+String(Math.round(q.q.actual)%60).padStart(2,'0')).test(q.t)&&/70h00/.test(q.t)&&/05\/10 → 18\/10/.test(q.t),'ma quatorzaine = bandeau (MH31.quatorzaine) : '+q.t.replace(/\s+/g,' '));
      /* V39.5.2 : relevé en cours = deux chiffres distincts : « fin prévue » en grand, « À ce jour » (= widget) dessous */
      const p=await pg.evaluate(()=>{const r=MHWidget.donnees().releve,E=MHPaieBulletin.estimations(r.debut),t=document.querySelector('[data-k="ma-paie"]').innerText;
        return {r,t:t.replace(/[  ]/g,' '),fin:E.fin.net,al:MHPlanningAvenir.alertes().length}});
      /* V39.9.7 (refonte) : net à ce jour en grand (= widget), fin de relevé prévue dessous, au centime ; plus de ligne de contrôle
         ni d'alertes dans la carte (contrôle : écran Paie ; alertes du planning : bloc de la journée) */
      const fr=n=>n.toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ');   /* p.t : espaces insécables déjà ramenés à des espaces */
      const net=fr(p.r.totalCents/100),fin=fr(p.fin);
      ok(p.r.debut==='2026-09-21'&&p.t.includes(net+' €')&&/net à ce jour/.test(p.t),'ma paie : en grand, net à ce jour = widget ('+net+' €)');
      ok(p.t.includes(fin+' € net')&&/Fin du relevé prévue/.test(p.t),'ma paie : fin du relevé prévue ('+fin+' €)');
      ok(!/Dernier relevé/.test(p.t)&&!/prochains jours/.test(p.t),'ma paie : un seul sujet (ni contrôle, ni alertes)');
      await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(300);
      await pg.locator('#s-paie details[data-groupe="calcul"] > summary').click();await pg.waitForTimeout(200);
      await pg.locator('[data-k="tout-le-detail"] > summary').click();await pg.waitForTimeout(200);
      ok(await pg.evaluate(()=>localStorage.getItem('mh38_accueil_detail')==='1'),'détail ouvert : état retenu');
      await pg.evaluate(()=>{MH31.renderHome&&MH31.renderHome();renderPay()});await pg.evaluate(()=>{mhRefresh&&mhRefresh('test')});await pg.waitForTimeout(300);
      ok(await pg.evaluate(()=>document.querySelector('[data-k="tout-le-detail"]').open),'après un nouveau rendu : toujours ouvert');
      await pg.evaluate(()=>MHAccueil38.controle('2026-08-24'));await pg.waitForTimeout(500);
      ok(await pg.evaluate(()=>DB.per.start==='2026-08-24'&&document.getElementById('s-paie').classList.contains('on')),'contrôle du relevé : écran Paie sur le relevé 24/08');
      await pg.evaluate(()=>tab('home'));await pg.waitForTimeout(300);
      /* V39.9.7 : les alertes des 14 prochains jours sont dans le bloc de la journée (E5), seulement s'il y en a */
      if(await pg.evaluate(()=>!!document.querySelector('#s-home [data-k="limites"] [data-k="alertes"]'))){
        await pg.locator('#s-home [data-k="alertes"]').click();await pg.waitForTimeout(900);
        ok(await pg.evaluate(()=>!!document.querySelector('#s-prevu [data-k="planning-avenir"]')||!!document.querySelector('#s-prevu')),'lien des alertes : Planning, vue Prévu');
      }else ok(await pg.evaluate(()=>MHPlanningAvenir.alertes().length===0),'pas d’alerte sur 14 jours : pas de ligne');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Saisie : « Autre » en deux colonnes, sans chevauchement ; 360 / 412 / 448 px');
    for(const W of [360,412,448]){const {ctx,pg,errs}=await ouvrir(b,W,W===412?'light':'dark');
      await pg.evaluate(()=>tab('jour'));await pg.waitForTimeout(400);
      await pg.locator('#dType .mh377-autre').click();await pg.waitForTimeout(200);
      const g=await pg.evaluate(()=>{const bs=[...document.querySelectorAll('#dType .mh377-autres button')].map(x=>{const r=x.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,sw:x.scrollWidth,cw:x.clientWidth,txt:x.innerText}});
        let chev=0;for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){const a=bs[i],c=bs[j];if(a.l<c.r-1&&c.l<a.r-1&&a.t<c.b-1&&c.t<a.b-1)chev++}
        return {n:bs.length,chev,deb:bs.filter(x=>x.sw>x.cw+1).map(x=>x.txt),cols:new Set(bs.map(x=>Math.round(x.l))).size,droite:Math.max(...bs.map(x=>x.r))}});
      ok(g.n===8&&g.chev===0&&!g.deb.length&&g.cols===2&&g.droite<=W,W+' px : 8 boutons, 2 colonnes, aucun chevauchement ni texte débordant '+JSON.stringify(g.deb));
      await pg.evaluate(()=>tab('home'));await pg.waitForTimeout(300);
      const o=await pg.evaluate(()=>{const out=[];if(document.documentElement.scrollWidth>innerWidth+1)out.push('page');
        document.querySelectorAll('[data-k="ma-quatorzaine"] *,[data-k="ma-paie"] *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)out.push(e.tagName)});return out});
      ok(!o.length&&!errs.length,W+' px : Accueil sans débordement '+o.join(','));await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (Accueil et Saisie) : OK');process.exit(fails?1:0);
});
