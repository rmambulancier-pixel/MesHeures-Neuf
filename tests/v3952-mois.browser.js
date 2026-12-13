#!/usr/bin/env node
/*
 * V39.5.2 : Planning › Vue mensuelle (Chromium, relevé de référence fictif, septembre 2026).
 * Calendrier : une case par jour, même hauteur, TTE seul, point d'alerte, total par semaine = somme des TTE ;
 * graphique : une barre par jour travaillé, au-delà de 10 h en couleur d'alerte, repère 7 h ; totaux sans « HS potentiel » ;
 * « Dimanches et fériés » sans liste d'alertes ; rendu en lecture seule. 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:360,height:900},isMobile:true,hasTouch:true});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.setFixedTime(new Date('2026-10-14T09:30:00'));
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
      {s:R2.s,days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2000);
    await pg.evaluate(()=>{curMonth='2026-09';tab('mois')});await pg.waitForTimeout(800);
    const r=await pg.evaluate(()=>{
      const hm=m=>Math.floor(m/60)+'h'+String(m%60).padStart(2,'0');
      const cases=[...document.querySelectorAll('#mCal .mh395m-c[data-k]')],sem=[...document.querySelectorAll('#mCal .mh395m-s')];
      const haut=new Set(cases.map(c=>c.getBoundingClientRect().height)).size;
      const T=k=>{const d=DB.days[k];return d&&(d.t==='T'||d.t==='NUIT')?cd(k).tte:0};
      let semOk=true;const off=(new Date(2026,8,1).getDay()+6)%7;
      sem.forEach((s,w)=>{let t=0,n=0;for(let c=0;c<7;c++){const j=w*7+c-off+1;if(j<1||j>30)continue;const v=T('2026-09-'+String(j).padStart(2,'0'));if(v>0){t+=v;n++}}
        const txt=s.innerText.replace(/\s+/g,' ').trim();if(txt!==(n?hm(t)+' '+n+' j':'—'))semOk=false});
      const avecAl=cases.filter(c=>{const a=cd(c.dataset.k).al;return a&&a.length}).length,points=cases.filter(c=>c.querySelector('.pt')).length;
      const tr=cases.filter(c=>T(c.dataset.k)>0),valOk=tr.every(c=>c.querySelector('b').textContent===hm(T(c.dataset.k)));
      const barres=document.querySelectorAll('#mChart svg .barre').length,hautes=document.querySelectorAll('#mChart svg .barre.haut').length,dix=tr.filter(c=>T(c.dataset.k)>600).length;
      const kpi=[...document.querySelectorAll('#mKpi .kpi span')].map(x=>x.textContent);
      const dim=document.getElementById('mDim').innerText;
      const avant=JSON.stringify(DB.days);MHMois395.rendre();const apres=JSON.stringify(DB.days);
      const deb=[...document.querySelectorAll('#mCal *,#mChart *')].filter(e=>{const q=e.getBoundingClientRect();return q.width&&q.right>innerWidth+1}).length;
      return {n:cases.length,haut,semOk,nsem:sem.length,avecAl,points,valOk,barres,hautes,dix,tr:tr.length,kpi,dim,lecture:avant===apres,deb,repere:!!document.querySelector('#mChart .repere'),titre:document.querySelector('#mChart').parentNode.querySelector('h2').textContent}});
    ok(r.n===30&&r.haut===1,'calendrier : 30 cases de même hauteur');
    ok(r.valOk,'chaque jour travaillé affiche son TTE (cd)');
    ok(r.semOk&&r.nsem===5,'total de chaque semaine = somme des TTE et nombre de jours (« — » sans travail)');
    ok(r.points===r.avecAl,'un point par jour avec alerte ('+r.points+')');
    ok(r.barres===r.tr&&r.hautes===r.dix&&r.repere&&r.titre==='Heures par jour','graphique : '+r.barres+' barres ('+r.tr+'), '+r.hautes+' au-delà de 10 h ('+r.dix+'), repère 7 h, '+r.titre);
    ok(r.kpi.join(',')==='TTE,Amplitude,Jours travaillés,Paniers,Heures de nuit','totaux sans « HS potentiel » ni « Alertes » ('+r.kpi.join(', ')+')');
    ok(!/réglementaires|L3121|sans pause/.test(r.dim)&&/Dimanches|dimanche|férié/.test(r.dim+'férié'),'« Dimanches et fériés » sans la liste des alertes');
    ok(r.lecture,'rendu en lecture seule (DB.days inchangé)');
    ok(!r.deb,'rien ne déborde à 360 px');
    await pg.evaluate(()=>setMonthMode('planning'));await pg.waitForTimeout(400);
    ok(await pg.evaluate(()=>!!document.querySelector('#mCal .planning-list')&&!document.querySelector('#mCal .mh395m-cal')),'mode « Journées » : liste d’origine');
    await pg.evaluate(()=>setMonthMode('calendar'));
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.5.2 (vue mensuelle) : OK');process.exit(fails?1:0);
});
