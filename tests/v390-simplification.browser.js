#!/usr/bin/env node
/*
 * V39.0.0 : application plus simple à lire et à régler. Application réelle (Chromium), relevé de référence fictif
 * 21/09 → 18/10/2026, le 14/10 à 15h ; une journée fictive de 15h30 le 02/10 pour avoir des points à vérifier.
 *  1. Paie et Réglages rangés en groupes repliables : rien de perdu, état retenu, lien vers une carte rangée, pas de boucle.
 *  2. Vérifications : une seule liste en tête d'Analyse, bouton vers la journée, ligne sur l'Accueil.
 *  3. Réglages depuis le bulletin : comparaison, reprise confirmée, retour aux valeurs d'avant.
 *  4. Lexique (« ? ») et Texte plus grand (pont Android simulé).
 *  5. Largeurs 360 / 412 / 448 px : aucun débordement horizontal.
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
const base=extra=>{const days=JSON.parse(JSON.stringify(R2.days));days['2026-10-02']={t:'T',deb:'06:00',fin:'21:30'};
  return Object.assign({s:JSON.parse(JSON.stringify(R2.s)),days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},extra||{})};
async function ouvrir(b,W,db,android){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W,height:900},deviceScaleFactor:1,colorScheme:'light',isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.setFixedTime(new Date('2026-10-14T15:00:00'));
  await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},db||base());
  if(android)await pg.addInitScript(()=>{let v=Number(sessionStorage.getItem('zoom')||100);window.__zoomAppels=[];
    window.MesHeuresAndroid={texteTaille(){return v},texteTailleRegler(c){v=c;sessionStorage.setItem('zoom',String(c));window.__zoomAppels.push(c)}}});
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2200);
  return {ctx,pg,errs};
}
const repondre=async(pg,oui)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.waitForTimeout(400);return t};
const groupes=(pg,ecran)=>pg.evaluate(e=>[...document.querySelectorAll('#s-'+e+' > details.mh39-g')].map(d=>({id:d.dataset.groupe,open:d.open,hidden:d.hidden,
  cartes:[...d.querySelector('.mh39-gc').children].map(c=>c.id||((c.querySelector('h2,h3,.mh31-eyebrow')||{}).textContent||'').trim().slice(0,30))})),ecran);

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Paie et Réglages rangés');
    {const {ctx,pg,errs}=await ouvrir(b,412);
      await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(700);
      const g=await groupes(pg,'paie');
      ok(g.map(x=>x.id).join()==='points,calcul,bulletin,documents','Paie : quatre groupes dans l’ordre : '+g.map(x=>x.id).join());
      ok(g.every(x=>!x.open),'Paie : groupes fermés par défaut');
      const ids=['mh33PayCard','mhRomiReconciliation','mhV35PaieRomSource','mhRoadmapCard','pProSummary','pS'];
      const pres=await pg.evaluate(ids=>ids.filter(i=>!document.querySelector('#s-paie #'+i)),ids);
      ok(!pres.length,'Paie : aucune carte perdue ('+ids.join(', ')+') '+(pres.length?'manquantes '+pres:''));
      const tit=await pg.evaluate(()=>[...document.querySelectorAll('#s-paie details.mh39-g h2')].map(h=>h.textContent.trim()));
      ok(['KPIs','Détail quatorzaines','Brut estimé','Repos compensateur'].every(t=>tit.some(x=>x.startsWith(t))),'Paie : KPI, quatorzaines, brut, repos compensateur dans « Détail du calcul »');
      /* V39.5.0 : la carte « Paie de <mois> » (maquette) vient juste au-dessus du Contrôle du mois */
      const premier=await pg.evaluate(()=>(e=>e&&e.dataset.k==='paie-simple'?e.nextElementSibling.id:e&&e.id)(document.querySelector('#s-paie .nav').nextElementSibling));
      ok(premier==='mh38Controle','Paie : le Contrôle du mois reste en tête, visible ('+premier+')');
      /* pas de boucle : sans action, plus aucun déplacement dans l'écran */
      const mut=await pg.evaluate(()=>new Promise(r=>{let n=0;const o=new MutationObserver(m=>{n+=m.length});['s-paie','s-reg'].forEach(i=>o.observe(document.getElementById(i),{childList:true}));
        MHRangement.ranger('paie');MHRangement.ranger('reg');setTimeout(()=>{o.disconnect();r(n)},1500)}));
      ok(mut===0,'rangement stable : aucun déplacement quand tout est déjà rangé ('+mut+' mutation(s) en 1,5 s)');
      /* état retenu */
      await pg.locator('#s-paie details[data-groupe="calcul"] > summary').click();await pg.waitForTimeout(200);
      await pg.reload();await pg.waitForTimeout(2200);await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(500);
      const g2=await groupes(pg,'paie');
      ok(g2.find(x=>x.id==='calcul').open&&!g2.find(x=>x.id==='points').open,'Paie : groupe ouvert retenu après redémarrage, les autres restent fermés');
      /* un lien vers une carte rangée ouvre son groupe sans changer le choix retenu */
      const lien=await pg.evaluate(()=>{const c=document.getElementById('mhRoadmapCard');c.scrollIntoView();const d=c.closest('details');return {open:d.open,retenu:MHRangement.etats()['paie.documents']}});
      ok(lien.open&&!lien.retenu,'scrollIntoView vers une carte rangée : groupe ouvert, choix retenu inchangé');
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(600);
      const r=await groupes(pg,'reg');
      ok(r.map(x=>x.id).join()==='avances,imports,archives','Réglages : avancés, imports, archives : '+r.map(x=>x.id).join());
      /* V39.5.1 : carte « Apparence » (couleurs, thème) en premier sous l'en-tête ; le reste de l'ordre est inchangé */
      ok(await pg.evaluate(()=>{const e=document.querySelector('#s-reg > .mh-page-hero');return !!e&&e.nextElementSibling&&e.nextElementSibling.dataset.k==='apparence'}),'Réglages : « Apparence » juste sous l’en-tête');
      const ordre=await pg.evaluate(()=>[...document.querySelectorAll('#s-reg > *')].filter(e=>e.dataset.k!=='apparence').slice(0,4).map(e=>e.dataset.k||e.className.split(' ')[0]+':'+((e.querySelector('h2')||{}).textContent||'').trim()));
      ok(/mh-page-hero/.test(ordre[0])&&ordre[1]==='reglages-bulletin'&&/Identité & contrat/.test(ordre[2])&&/Tarifs/.test(ordre[3]),'Réglages : en-tête, bulletin, identité et contrat, tarifs : '+JSON.stringify(ordre));
      ok(r.find(x=>x.id==='avances').cartes.some(c=>/Quatorzaines/.test(c))&&r.find(x=>x.id==='imports').cartes.some(c=>/AmbuTrack/.test(c)),'Réglages : quatorzaines dans « avancés », AmbuTrack dans « imports »');
      const h=await pg.evaluate(()=>document.getElementById('s-reg').scrollHeight-((document.querySelector('#s-reg [data-k="apparence"]')||{}).offsetHeight||0)); /* hors carte Apparence (V39.5.1) */
      ok(h<2400,'Réglages : écran raccourci ('+h+' px, 3 710 px en V38)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('2. Vérifications');
    {const {ctx,pg,errs}=await ouvrir(b,412);
      const acc=await pg.evaluate(()=>{const l=document.querySelector('#s-home [data-k="verifications"]');return l&&{t:l.innerText,ton:l.dataset.ton}});
      ok(acc&&/Vérifications : \d+ à corriger/.test(acc.t)&&acc.ton==='bad','Accueil : ligne « Vérifications » dans Ma paie : '+(acc&&acc.t.replace(/\s+/g,' ')));
      await pg.locator('#s-home [data-k="verifications"]').click();await pg.waitForTimeout(800);
      const v=await pg.evaluate(()=>{const s=document.getElementById('s-analyse'),c=s.querySelector('[data-k="verifications"]');
        return {on:s.classList.contains('on'),premier:s.firstElementChild===c,resume:c.querySelector('[data-k="resume"]').innerText,
          items:[...c.querySelectorAll('.mh39v-l > li')].map(l=>({n:l.dataset.niveau,s:l.dataset.source,k:Number(l.dataset.n||1),t:l.innerText.replace(/\s+/g,' ')}))}});
      ok(v.on&&v.premier,'clic : onglet Analyse, carte Vérifications en tête');
      ok(v.items.some(i=>i.n==='b'&&/Amplitude/.test(i.t)&&/02\/10\/2026/.test(i.t)),'journée du 02/10 (15h30) : amplitude « à corriger »');
      const ordre=v.items.map(i=>i.n).join('');ok(/^b*w*i*$/.test(ordre),'classement : à corriger, puis à vérifier, puis pour info ('+ordre+')');
      const sc=await pg.evaluate(()=>MHControl.analyze({end:today()}).alerts.length);
      /* V39.4.0 : une même famille sur plusieurs jours est regroupée en une ligne (data-n = nombre de jours) */
      const nj=v.items.filter(i=>i.s==='journees').reduce((t,i)=>t+i.k,0);
      ok(nj===sc,'journées : tous les points du Smart Control sont présents, regroupés par famille ('+nj+'/'+sc+')');
      await pg.locator('#s-analyse [data-k="verifications"] li[data-niveau="b"]').first().locator('button').first().click();await pg.waitForTimeout(600);
      const j=await pg.evaluate(()=>({cur:curDate,on:document.getElementById('s-jour').classList.contains('on')}));
      ok(j.on&&j.cur==='2026-10-02','« Ouvrir la journée » : Saisie du 02/10 ('+j.cur+')');
      /* une modification met la liste à jour */
      await pg.evaluate(()=>{DB.days['2026-10-02']={t:'T',deb:'06:00',fin:'14:00',p:[{d:'10:00',f:'10:30'}]};save();mhRefresh();tab('analyse')});await pg.waitForTimeout(900);
      const v2=await pg.evaluate(()=>[...document.querySelectorAll('#s-analyse [data-k="verifications"] li')].map(l=>l.innerText));
      ok(!v2.some(t=>/Amplitude/.test(t)&&/02\/10/.test(t)),'journée corrigée : le point disparaît de la liste');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('3. Réglages depuis le bulletin');
    {const {ctx,pg}=await ouvrir(b,412);
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(500);
      const a=await pg.evaluate(()=>document.querySelector('[data-k="reglages-bulletin"] [data-k="etat"]').dataset.etat);
      ok(a==='absent','sans bulletin : la carte explique quoi importer');
      await ctx.close()}
    {const db=base({bulletins:[{mois:'2026-08',taux:13.10,habillageRate:13.10,anciennete:7},{mois:'2026-09',taux:13.2541,habillageRate:13.2541,anciennete:7}]});
      db.s.taux=12.9688;db.s.habT=12.9688;db.s.emb='2019-09-09';
      const {ctx,pg,errs}=await ouvrir(b,412,db);
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(500);
      const c=await pg.evaluate(()=>{const c=document.querySelector('[data-k="reglages-bulletin"]');return {etat:c.querySelector('[data-k="etat"]').innerText,
        L:Object.fromEntries([...c.querySelectorAll('li')].map(l=>[l.dataset.cle,l.dataset.statut]))}});
      ok(/2 valeurs différentes du bulletin de septembre 2026/i.test(c.etat),'dernier bulletin (septembre, pas août) : '+c.etat);
      ok(c.L.taux==='ecart'&&c.L.habT==='ecart'&&c.L.anciennete==='ok','taux et habillage différents, ancienneté identique (7 ans) '+JSON.stringify(c.L));
      await pg.locator('[data-k="reglages-bulletin"] [data-k="reprendre"]').click();let t=await repondre(pg,false);
      ok(/13,2541/.test(t)&&/12,9688/.test(t),'confirmation : nouvelle et ancienne valeur affichées');
      let s=await pg.evaluate(()=>({taux:DB.s.taux,habT:DB.s.habT}));ok(s.taux===12.9688&&s.habT===12.9688,'Annuler : rien ne change');
      await pg.locator('[data-k="reglages-bulletin"] [data-k="reprendre"]').click();await repondre(pg,true);
      s=await pg.evaluate(()=>({taux:DB.s.taux,habT:DB.s.habT,avant:DB.s.reglagesAvant,stocke:JSON.parse(localStorage.getItem('mesheures_v3')).s.taux,
        champ:[...document.querySelectorAll('#rg1 input')][0].value,etat:document.querySelector('[data-k="reglages-bulletin"] [data-k="etat"]').dataset.etat}));
      ok(s.taux===13.2541&&s.habT===13.2541&&s.stocke===13.2541,'Utiliser : taux et habillage repris et enregistrés');
      ok(s.avant&&s.avant.taux===12.9688&&s.avant.habT===12.9688&&/2026-09/.test(s.avant.source),'anciennes valeurs gardées');
      ok(s.champ==='13.2541','champ « Taux horaire » des Réglages mis à jour ('+s.champ+')');
      ok(s.etat==='ok','carte : réglages conformes au bulletin');
      await pg.locator('[data-k="reglages-bulletin"] [data-k="annuler"]').click();await repondre(pg,true);
      s=await pg.evaluate(()=>({taux:DB.s.taux,habT:DB.s.habT,avant:DB.s.reglagesAvant}));
      ok(s.taux===12.9688&&s.habT===12.9688&&!s.avant,'Revenir : anciennes valeurs rétablies');
      const jours=await pg.evaluate(()=>Object.keys(DB.days).length);ok(jours===Object.keys(db.days).length,'journées intactes');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('4. Lexique et texte plus grand');
    {const {ctx,pg,errs}=await ouvrir(b,412);
      await pg.locator('#mh39Lexique').click();const t=await repondre(pg,true);
      ok(['TTE','IDAJ','IRU','ROMI1','Quatorzaine','RC'].every(m=>t.includes(m+' :'))&&/15,70/.test(t)&&/9,69/.test(t),'« ? » : lexique (TTE, IDAJ, IR 15,70 €, IRU 9,69 €, ROMI1, RC…)');
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(400);
      ok(await pg.evaluate(()=>!document.querySelector('[data-k="texte-taille"]')),'hors Android : pas de carte « Taille du texte » (zoom du navigateur)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}
    {const {ctx,pg,errs}=await ouvrir(b,412,null,true);
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(400);
      let c=await pg.evaluate(()=>[...document.querySelectorAll('[data-k="texte-taille"] button')].map(x=>x.dataset.v+':'+x.getAttribute('aria-pressed')));
      ok(c.join()==='100:true,115:false,130:false','Android : trois tailles, « Normal » choisi');
      await pg.locator('[data-k="texte-taille"] button[data-v="115"]').click();await pg.waitForTimeout(200);
      c=await pg.evaluate(()=>({appels:window.__zoomAppels,p:document.querySelector('[data-k="texte-taille"] button[aria-pressed="true"]').dataset.v}));
      ok(c.appels.join()==='115'&&c.p==='115','« Plus grand » : Android reçoit 115, bouton coché');
      await pg.reload();await pg.waitForTimeout(2200);await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(400);
      const p=await pg.evaluate(()=>document.querySelector('[data-k="texte-taille"] button[aria-pressed="true"]').dataset.v);
      ok(p==='115','choix relu au redémarrage (texteTaille)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('5. Largeurs');
    for(const W of [360,412,448]){const {ctx,pg}=await ouvrir(b,W,null,true);
      const d=[];for(const e of ['paie','reg','analyse','home']){await pg.evaluate(e=>tab(e),e);await pg.waitForTimeout(400);
        await pg.evaluate(()=>document.querySelectorAll('details.mh39-g').forEach(d=>d.open=true));await pg.waitForTimeout(150);
        const x=await pg.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);if(x>0)d.push(e+' +'+x+'px')}
      const aide=await pg.evaluate(()=>{const r=document.getElementById('mh39Lexique').getBoundingClientRect();return r.width>=44&&r.height>=44&&r.right<=innerWidth});
      /* montants de l'Assistant Paie sur une seule ligne (« 1 524,5 / 3 € » coupé à 360 px avant la V39) */
      await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(300);
      const coupes=await pg.evaluate(()=>[...document.querySelectorAll('#s-paie .mh37p-kv>b')].filter(b=>b.offsetParent&&/^[−-]?[\d\s\u202f\u00a0]+,\d{2}\s?€$/.test(b.textContent.trim())&&b.getBoundingClientRect().height>parseFloat(getComputedStyle(b).fontSize)*1.9).map(b=>b.textContent));
      const nb=await pg.evaluate(()=>document.querySelectorAll('#s-paie .mh37p-kv>b[data-k="total"]').length);
      ok(nb>0&&!coupes.length,W+' px : montants de l’Assistant Paie sur une ligne '+coupes.join(' | '));
      ok(!d.length&&aide,W+' px : aucun débordement, bouton « ? » 44 px dans l’écran '+d.join(' '));
      await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V39.0.0 (simplification) : OK');process.exit(fails?1:0);
});
