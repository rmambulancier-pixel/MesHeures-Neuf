#!/usr/bin/env node
/*
 * V39.9.7 · refonte visuelle (V40) et E5 (Chromium, copie anonymisée des pièces réelles, e3-anonymise.json).
 *  1. apparence par défaut : thème clair, palette neutre à accent bleu (#1f4fd1) ; l'ancien défaut vert est repris une fois ;
 *     un choix explicite (sombre) est gardé ;
 *  2. Accueil : journée, quatorzaine, paie, écarts (seulement s'il y en a), sans pictogramme émoji ; écarts ventilés par
 *     nature, libellé « natures différentes, brut estimé », somme des natures = brut ouvert de MHCreances (aucun calcul nouveau) ;
 *  3. écran Écarts (onglet Analyse) : panneau en tête, filtre par statut, quatre actions nommées, « Pour information » replié ;
 *     un écart chiffré n'apparaît plus en double dans les Vérifications ; une pause courte n'est jamais orange ;
 *  4. E5 : limites de la journée ; V40.1 : lignes transmises à Android (MesHeuresAndroid.limitesSync) (amplitude 12 h / 14 h, TTE 10 h, 48 h, repos 11 h, reprise), neutres avant la limite,
 *     « Limite franchie » au-delà ; moteur et journées inchangés.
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
const cle=d=>d.periodStart+'_'+d.periodEnd;
const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FF0B}\u{25A0}\u{25B6}]/u;
async function ouvrir(b,extra){
  const C=FX.clotures,romi={};[C.aoutRectifie,C.septembre,C.novembre].forEach(d=>{romi[cle(d)]={data:d}});
  const db={s:FX.s,days:JSON.parse(JSON.stringify(FX.days)),periods:[],per:{start:'2026-11-30',nb:2},bul:{},romi:{},cmp:{},bulletins:FX.bulletins};
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900},colorScheme:'dark'}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.addInitScript(([db,romi,extra])=>{if(sessionStorage.getItem('s'))return;sessionStorage.setItem('s','1');
    localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi));
    Object.entries(extra||{}).forEach(([k,v])=>localStorage.setItem(k,v))},[db,romi,extra]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(()=>window.MHCreances&&window.MHEcarts&&window.MHClotureJours,null,{timeout:20000});
  await pg.evaluate(F=>{[F.details.aoutRectifie,F.details.septembre,F.details.novembre].forEach(MHClotureJours.garderDetail);MHRomiJournalier.stock.enregistrer(F.decompteOctobre)},FX);
  await pg.reload();await pg.waitForTimeout(2500);
  return {ctx,pg,errs};
}
const v=(pg,n)=>pg.evaluate(n=>getComputedStyle(document.documentElement).getPropertyValue('--m-'+n).trim().toLowerCase(),n);
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Apparence par défaut');
    {const {ctx,pg,errs}=await ouvrir(b,{mesheures_couleurs:'mesheures'});
      ok(await pg.evaluate(()=>document.documentElement.dataset.theme)==='light','thème clair par défaut (téléphone en sombre, aucun choix enregistré)');
      ok(await pg.evaluate(()=>MHCouleurs.choix())==='instrument'&&await v(pg,'p')==='#1f4fd1','palette MesHeures : accent bleu #1f4fd1 (ancien défaut vert repris une fois)');
      ok(await v(pg,'ok')==='#1e7a3e'&&await v(pg,'w')==='#a04a07','vert réservé au conforme, orange au montant d’écart');
      await pg.evaluate(()=>MHCouleurs.regler('mesheures'));await pg.reload();await pg.waitForTimeout(1200);
      ok(await pg.evaluate(()=>MHCouleurs.choix())==='mesheures','vert d’origine choisi ensuite : gardé (reprise une seule fois)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}
    {const {ctx,pg}=await ouvrir(b,{mesheures_theme:'dark'});
      ok(await pg.evaluate(()=>document.documentElement.dataset.theme)!=='light'&&await v(pg,'p')==='#9db8ff','choix « Sombre » enregistré : gardé, accent bleu clair #9db8ff');await ctx.close()}

    console.log('2. Accueil');
    {const {ctx,pg,errs}=await ouvrir(b);
      const a=await pg.evaluate(()=>{const h=document.querySelector('#s-home .mh31-home'),k=[...h.children].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.k||e.className.split(' ')[0]);
        const B=MHCreances.bilan(),D=MHEcarts.donnees();
        return {k,txt:h.innerText,vent:D.ventilation,ouvert:B.ouvert.brut,carte:(document.querySelector('[data-k="ecarts-accueil"]')||{}).innerText||''}});
      ok(a.k.indexOf('ma-quatorzaine')<a.k.indexOf('ma-paie')&&a.k.indexOf('ma-paie')<a.k.indexOf('ecarts-accueil'),'ordre : journée, quatorzaine, paie, écarts '+JSON.stringify(a.k));
      ok(!EMOJI.test(a.txt),'aucun pictogramme émoji sur l’Accueil');
      const somme=Math.round(a.vent.reduce((s,x)=>s+x.euros,0)*100)/100;
      ok(Math.abs(somme-a.ouvert)<0.005,'somme des natures = brut ouvert de MHCreances ('+somme+' = '+a.ouvert+')');
      ok(/natures différentes, brut estimé/.test(a.carte)&&a.vent.length>=2&&a.vent.every(x=>a.carte.includes(x.libelle)),'carte écarts : une ligne par nature, « natures différentes, brut estimé » ('+a.vent.map(x=>x.libelle+' '+x.euros).join(' · ')+')');
      ok(!/\d+ écarts? · /.test(a.carte)&&!/créance/i.test(a.carte),'aucun cumul présenté comme une créance');
      const ja=a.vent.find(x=>x.nature==='jours_absents');
      ok(ja&&Math.abs(ja.euros-1022.29)<0.005,'journées retirées : 692,82 € (nov.) + 329,47 € (sept.) = 1 022,29 €');
      const paie=await pg.evaluate(()=>{const r=MHWidget.donnees().releve,E=MHPaieBulletin.estimations(r.debut);return {E:E.aCeJour.net,F:E.fin.net,t:document.querySelector('[data-k="ma-paie"]').innerText}});
      const fr=n=>n.toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ');
      ok(paie.t.includes(fr(paie.E))&&/net à ce jour/.test(paie.t)&&paie.t.includes(fr(paie.F))&&/Fin du relevé prévue/.test(paie.t),'paie : net à ce jour et fin prévue, au centime (mêmes valeurs que l’écran Paie)');
      await pg.locator('[data-k="ecarts-accueil"] button',{hasText:'Voir'}).click();await pg.waitForTimeout(700);
      ok(await pg.evaluate(()=>document.getElementById('s-analyse').classList.contains('on')),'« Voir » : écran Écarts');
      const nav=await pg.evaluate(()=>document.querySelector('#mhV30Nav [data-nav-tab="analyse"]').innerText.trim());
      ok(nav==='Écarts','navigation : « Analyse » devient « Écarts »');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('3. Écran Écarts');
    {const {ctx,pg,errs}=await ouvrir(b);
      await pg.evaluate(()=>tab('analyse'));await pg.waitForTimeout(900);
      const e=await pg.evaluate(()=>{const s=document.getElementById('s-analyse'),p=s.querySelector('[data-k="ecarts-employeur"]');
        return {premier:s.firstElementChild===p,suivant:p&&p.nextElementSibling&&p.nextElementSibling.dataset.k,lignes:p?p.querySelectorAll('details.mh40r-e').length:0,
          info:!!p.querySelector('details[data-k="pour-information"]:not([open])'),txt:p.innerText,
          verifEmp:[...s.querySelectorAll('[data-k="verifications"] li[data-source="employeur"]')].map(l=>l.innerText),
          pauses:[...s.querySelectorAll('[data-k="verifications"] ul.mh39v-l>li[data-groupe="PAUSE"],[data-k="verifications"] ul.mh39v-l>li[data-id^="PAUSE|"]')].map(l=>l.dataset.niveau)}});
      ok(e.premier&&e.suivant==='verifications','panneau Écarts en tête, Vérifications dessous');
      ok(e.lignes===5&&e.info,'5 écarts constatés, « Pour information » replié');
      ok(!EMOJI.test(e.txt)&&!/C’est bon/.test(e.txt),'document sobre : aucun émoji, aucun « C’est bon »');
      ok(e.verifEmp.every(t=>!/€/.test(t)),'écarts chiffrés absents des Vérifications (pas de doublon) ('+e.verifEmp.length+' ligne(s) employeur sans montant)');
      ok(e.pauses.every(n=>n==='i'),'pauses courtes : « pour information », jamais orange ('+e.pauses.join(',')+')');
      const id=await pg.evaluate(()=>document.querySelector('[data-k="ecarts-employeur"] details.mh40r-e').dataset.id);
      await pg.locator('[data-k="ecarts-employeur"] details.mh40r-e >> nth=0 >> summary').click();await pg.waitForTimeout(200);
      const btn=await pg.evaluate(()=>[...document.querySelectorAll('[data-k="ecarts-employeur"] details.mh40r-e[open] .mh40r-statuts button')].map(x=>x.innerText+(x.getAttribute('aria-pressed')==='true'?'*':'')));
      ok(btn.join(',')==='Constaté*,Réclamé,Régularisé,Abandonné','quatre actions nommées, statut courant marqué ('+btn.join(',')+')');
      await pg.locator('[data-k="ecarts-employeur"] details.mh40r-e[open] button[data-statut="reclame"]').click();await pg.waitForTimeout(300);
      const r=await pg.evaluate(id=>({s:MHCreances.statut(id),h:DB.creances[id].historique.length,n:document.querySelectorAll('[data-k="ecarts-employeur"] details.mh40r-e').length,
        f:document.querySelector('[data-filtre="reclame"] small').innerText}),id);
      ok(r.s==='reclame'&&r.h===1&&r.n===4&&r.f==='1','« Réclamé » : statut daté dans l’historique, sort du filtre « Constaté », compteur Réclamé = 1');
      await pg.locator('[data-filtre="reclame"]').click();await pg.waitForTimeout(200);
      ok(await pg.evaluate(id=>!!document.querySelector('[data-k="ecarts-employeur"] details[data-id="'+id+'"]'),id),'filtre « Réclamé » : l’écart y est');
      const vent=await pg.evaluate(()=>MHEcarts.donnees().ventilation.reduce((s,x)=>s+x.euros,0));
      ok(Math.abs(vent-await pg.evaluate(()=>MHCreances.bilan().ouvert.brut))<0.005,'un écart réclamé reste dans le total ouvert (constaté et réclamé)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('5. Sans émoji (tous les écrans), symboles seuls remplacés par un mot');
    {const {ctx,pg,errs}=await ouvrir(b);
      const u=await pg.evaluate(()=>[MHSansEmoji.sansPicto('🛡️ Contrôle légal · Dossier'),MHSansEmoji.sansPicto('✓'),MHSansEmoji.sansPicto(' ⚠️ '),MHSansEmoji.sansPicto('🔴'),MHSansEmoji.sansPicto('24/08 → 20/09'),MHSansEmoji.sansPicto('Écart 17h40 ⚠️')]);
      ok(u[0]==='Contrôle légal · Dossier'&&u[1]==='OK'&&u[2].trim()==='À vérifier'&&u[3]==='À corriger'&&u[4]==='24/08 → 20/09'&&u[5].trim()==='Écart 17h40','retrait et remplacement : '+JSON.stringify(u));
      const restes={};
      for(const t of ['home','jour','mois','paie','analyse','audit','bul','romi','reg']){await pg.evaluate(t=>tab(t),t);await pg.waitForTimeout(500);
        const x=await pg.evaluate(t=>{const s=document.getElementById('s-'+t);const m=(s?s.innerText:'').match(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF\u2139\uFF0B]/gu);return m?[...new Set(m)].join(''):''},t);if(x)restes[t]=x}
      ok(!Object.keys(restes).length,'aucun émoji affiché sur les 9 écrans '+JSON.stringify(restes));
      const tape=await pg.evaluate(()=>{tab('jour');const i=document.querySelector('#s-jour textarea, #s-jour input[type=text]');if(!i)return 'aucun champ';i.value='note ✓';i.dispatchEvent(new Event('input'));return i.value});
      ok(tape==='aucun champ'||tape==='note ✓','saisie de l’utilisateur jamais modifiée');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('4. E5 : limites de la journée');
    {const {ctx,pg,errs}=await ouvrir(b);
      const avant=await pg.evaluate(()=>JSON.stringify(DB.days));
      const L=await pg.evaluate(()=>{
        const inv=()=>{try{MH30DataEngine.invalidate('test')}catch(e){}};const _l=MHConformiteJour.limites;const lim=(k,n)=>{inv();return _l(k,n)};
        DB.days['2026-12-14']={t:'T',deb:'06:00',fin:'21:00',p:[]};DB.days['2026-12-15']={t:'T',deb:'05:00',fin:'12:00',p:[]};
        const a=lim('2026-12-14',600),c=lim('2026-12-15',600);
        DB.days['2026-12-14']={t:'T',deb:'06:00',fin:'18:30',p:[{d:'12:00',f:'12:30'}]};const m=lim('2026-12-14',600);
        DB.days['2026-12-14']={t:'T',deb:'06:00',fin:'14:00',p:[{d:'12:00',f:'12:30'}]};const n=lim('2026-12-14',600);
        /* régression (capture du 13/12) : service commencé à 05:46, 18:16 : pas de « travail de nuit en cours » */
        DB.days['2026-12-14']={t:'T',deb:'05:46',p:[],running:true,startEpoch:1};const j=lim('2026-12-14',18*60+16),q=lim('2026-12-14',22*60+30);
        delete DB.days['2026-12-14'];delete DB.days['2026-12-15'];inv();
        return {a,c,m,n,j,q}});
      const t=(l,c)=>l.find(x=>x.code===c)||{};
      ok(t(L.a,'AMPLITUDE').critique&&/au-delà de 14h00/.test(t(L.a,'AMPLITUDE').texte),'15h d’amplitude : limite franchie (14 h) — '+t(L.a,'AMPLITUDE').texte);
      ok(t(L.c,'REPOS').critique&&/8h00/.test(t(L.c,'REPOS').texte),'reprise à 05:00 après une fin à 21:00 : 8h00 de repos, limite franchie');
      ok(!t(L.m,'AMPLITUDE').critique&&/extension à justifier/.test(t(L.m,'AMPLITUDE').texte),'12h30 d’amplitude : neutre, extension à justifier (pas rouge)');
      ok(!L.n.some(x=>x.critique)&&/18:30|demain|à partir de 01:00/.test(t(L.n,'REPRISE').texte)&&/01:00/.test(t(L.n,'REPRISE').texte),'journée normale : rien de franchi ; reprise possible 11 h après la fin ('+t(L.n,'REPRISE').texte+')');
      ok(!L.j.some(x=>x.code==='NUIT')&&L.q.some(x=>x.code==='NUIT'&&/en cours/.test(x.texte)),'nuit : seulement entre 22:00 et 07:00 (pas pour un début à 05:46 vu à 18:16)');
      /* service en cours : limites horaires annoncées, neutres */
      const now=await pg.evaluate(()=>{const d=new Date();return d.getHours()*60+d.getMinutes()});
      if(now>=120&&now<1380){
        const r=await pg.evaluate(()=>{const k=today(),d=new Date(),deb=new Date(d.getTime()-90*60000),hh=String(deb.getHours()).padStart(2,'0')+':'+String(deb.getMinutes()).padStart(2,'0');
          DB.days[k]={t:'T',deb:hh,p:[],running:true,startEpoch:deb.getTime()};save();MH31.renderHome();
          const el=document.querySelector('#s-home [data-k="limites"]');return {html:el?el.innerText:'',crit:el?el.querySelectorAll('[data-critique]').length:-1}});
        ok(/12 h atteintes à/.test(r.html)&&/Si tu termines maintenant/.test(r.html)&&r.crit===0,'service en cours : heure des 12 h, limite, reprise possible ; rien en rouge');
        /* V40.1 : contrat avec Android (LimitesPlan.parse : « AAAA-MM-JJ:CODE|ms|titre|texte ») */
        const a=await pg.evaluate(()=>{const envois=[];window.MesHeuresAndroid=Object.assign(window.MesHeuresAndroid||{},{limitesSync:l=>envois.push(l)});
          MHConformiteJour.synchroniserAndroid();MHConformiteJour.synchroniserAndroid();
          const k=today(),d=DB.days[k],deb=new Date(k+'T'+d.deb+':00').getTime();
          const l1=envois[0]||'';d.fin=(()=>{const x=new Date();return String(x.getHours()).padStart(2,'0')+':'+String(x.getMinutes()).padStart(2,'0')})();d.running=false;save();
          MHConformiteJour.synchroniserAndroid();return {n:envois.length,l1,dernier:envois[envois.length-1],deb}});
        const L1=a.l1.split('\n'),re=/^\d{4}-\d{2}-\d{2}:[A-Z0-9_]+\|\d+\|[^|]+\|[^|]*$/;
        const q=c=>{const x=L1.find(l=>l.includes(':'+c+'|'));return x?Number(x.split('|')[1]):null};
        ok(L1.length>=3&&L1.every(l=>re.test(l)),'Android : lignes au format LimitesPlan ('+L1.map(l=>l.split('|')[0]).join(', ')+')');
        ok(q('AMP12')===a.deb+(11*60+30)*60000&&q('AMP14')===a.deb+(13*60+30)*60000,'Android : alertes 30 min avant 12 h et 14 h d’amplitude');
        ok(a.n===2&&a.dernier==='','Android : rien renvoyé tant que rien ne change ; service terminé → liste vide');
      }else ok(true,'service en cours : vérification sautée (heure proche de minuit)');
      ok(await pg.evaluate(a=>{const o=JSON.parse(a),k=today();const d=JSON.parse(JSON.stringify(DB.days));delete d[k];delete o[k];return JSON.stringify(o)===JSON.stringify(d)},avant),'aucune autre journée modifiée');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V39.9.7 (refonte et E5) : OK');process.exit(fails?1:0);
});
