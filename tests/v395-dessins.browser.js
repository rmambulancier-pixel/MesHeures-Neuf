#!/usr/bin/env node
/*
 * V39.5.0 : dessins Material 3 Expressive (Chromium, données fictives Jean DUPONT, relevé de référence).
 * Accueil : bandeau « Bonjour Jean » + ambulance ; quatorzaine en anneau (mêmes valeurs que MH31.quatorzaine).
 * Saisie : cadran 24 h (service, pauses, TTE = cd(k).tte) ; absent un jour de repos ; quatorzaine et projection repliées.
 * Rien ne déborde à 360 px. 0 = OK, 1 = échec, 2 = Playwright absent.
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
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:360,height:800},isMobile:true,hasTouch:true});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.setFixedTime(new Date('2026-10-01T09:30:00'));
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
      {s:Object.assign({},R2.s,{nom:'DUPONT Jean'}),days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2200);
    const acc=await pg.evaluate(()=>{const h=document.querySelector('#s-home .mh31-home'),bd=h&&h.querySelector('[data-k="bandeau"]'),q=document.querySelector('[data-k="ma-quatorzaine"]');
      const a=q&&q.querySelector('svg.mh395-anneau'),m=MH31.quatorzaine();
      return {premier:h&&h.firstElementChild===bd,t:bd&&bd.innerText,amb:!!(bd&&bd.querySelector('svg[role="img"]')),aria:a&&a.getAttribute('aria-label'),actual:m.actual,objective:m.objective,
        vagues:a?a.querySelectorAll('path').length:0}});
    ok(acc.premier&&/Bonjour Jean/.test(acc.t)&&acc.amb,'Accueil : bandeau dessiné en tête, « Bonjour Jean » (prénom tiré de « DUPONT Jean »)');
    const hm=m=>Math.floor(m/60)+'h'+String(m%60).padStart(2,'0');
    ok(acc.aria==='Quatorzaine : '+hm(acc.actual)+' sur '+hm(acc.objective),'quatorzaine en anneau, valeurs de MH31.quatorzaine ('+acc.aria+')');
    ok(acc.vagues===(acc.actual>acc.objective?2:1),'au-delà du seuil : deuxième vague (heures sup.) ('+acc.vagues+')');
    await pg.evaluate(()=>MH31.renderHome());
    ok(await pg.evaluate(()=>document.querySelectorAll('#s-home [data-k="bandeau"]').length)===1,'nouveau rendu : un seul bandeau');
    ok(await pg.evaluate(()=>MHDessins.prenom())==='Jean'&&await pg.evaluate(()=>{DB.s.nom='';return MHDessins.prenom()})==='','sans nom : « Bonjour » seul');

    /* Saisie */
    await pg.evaluate(()=>{curDate='2026-09-29';tab('jour');mhRefresh('t')});await pg.waitForTimeout(600);
    const sj=await pg.evaluate(()=>{const c=document.querySelector('#mh395Cadran svg');const r=cd('2026-09-29'),d=gd('2026-09-29');
      return {aria:c&&c.getAttribute('aria-label'),centre:c&&c.querySelector('text').textContent,tte:r.tte,deb:d.deb,fin:d.fin,pauses:(d.p||[]).length,
        segs:c?c.querySelectorAll('path').length:0,det:(()=>{const x=document.querySelector('[data-k="quatorzaine-saisie"]');return x&&!x.open&&!!x.querySelector('#dQuat')&&!!x.querySelector('#dProj')})(),
        titre:document.querySelector('#dKpi').parentNode.querySelector('h2').textContent}});
    ok(sj.aria==='Cadran 24 h : service de '+sj.deb+' à '+sj.fin,'Saisie : cadran 24 h du service ('+sj.aria+')');
    ok(sj.centre===hm(sj.tte),'au centre : TTE de la journée ('+sj.centre+')');
    ok(sj.segs===1+sj.pauses,'service + une marque par pause ('+sj.segs+')');
    ok(sj.det&&sj.titre==='Ma journée','quatorzaine et projection repliées dans « Quatorzaine et projection » ; « Ma journée »');
    await pg.evaluate(()=>{DB.days['2026-09-30']={t:'REPOS'};curDate='2026-09-30';mhRefresh('t')});await pg.waitForTimeout(500);
    ok(await pg.evaluate(()=>document.getElementById('mh395Cadran').innerHTML==='')===true,'jour de repos : pas de cadran');
    await pg.evaluate(()=>{DB.days['2026-09-30']={t:'T',deb:'20:00',fin:'06:00',p:[]};mhRefresh('t')});await pg.waitForTimeout(500);
    ok(/de 20:00 à 06:00/.test(await pg.evaluate(()=>document.querySelector('#mh395Cadran svg').getAttribute('aria-label'))),'service de nuit (20:00 → 06:00) : tracé à cheval sur minuit');
    ok(await pg.evaluate(()=>{const a=MHDessins._test.arc(92,92,62,1200,1800);return /^M[\d.]+ [\d.]+ A62 62 0 0 1 [\d.]+ [\d.]+$/.test(a)}),'arc de nuit : 10 h, moins d’un demi-tour');

    /* régression : afficher un jour sans saisie ne crée pas de journée (gd créait {t:'REPOS'}) */
    const cree=await pg.evaluate(()=>{delete DB.days['2026-10-20'];const avant=JSON.stringify(DB.days);MHDessins.cadran('2026-10-20');const el=document.getElementById('dKpi');el.appendChild(document.createElement('i'));return new Promise(r=>setTimeout(()=>r(JSON.stringify(DB.days)===avant&&!('2026-10-20' in DB.days)),200))});
    ok(cree,'cadran d’un jour sans saisie : DB.days inchangé (aucune journée créée)');
    /* V39.5.2 : émoji de tête des titres masqué, texte intact ; aucun attribut ajouté (la carte Muse ne se redessine plus) */
    const em=await pg.evaluate(()=>{tab('paie');const h=document.querySelector('#pSimCard h2');const g=h.closest('details');if(g)g.open=true;return {txt:h.textContent,vis:h.innerText,attr:h.getAttribute('data-mh395e')}});
    /* V39.9.8 : les émojis ne sont plus affichés du tout (MHSansEmoji), texte intact */
    ok(!/💶/.test(em.vis)&&/Fiche de paie estimative/.test(em.vis)&&em.attr===null,'titre « Fiche de paie estimative » : sans émoji, texte intact, aucun attribut');
    await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(300);
    const stable=await pg.evaluate(()=>new Promise(r=>{const a=document.querySelector('#s-reg [data-k="muse"]');setTimeout(()=>r(!!a&&a===document.querySelector('#s-reg [data-k="muse"]')),5600)}));
    ok(stable,'carte Muse : pas redessinée toutes les 5 s');
    await pg.evaluate(()=>{curDate='2026-09-30';tab('jour')});
    const deb=await pg.evaluate(()=>{const o=[];document.querySelectorAll('#s-home [data-k="bandeau"] *,#s-home [data-k="ma-quatorzaine"] *,#mh395Cadran *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)o.push(e.tagName)});return o});
    ok(!deb.length,'rien ne déborde à 360 px'+(deb.length?' : '+deb.join(','):''));
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.5.0 (dessins) : OK');process.exit(fails?1:0);
});
