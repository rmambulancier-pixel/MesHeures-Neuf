#!/usr/bin/env node
/*
 * V37.9.1 : décompte journalier ROMI1 dans l'application réelle (Chromium), OCR réel (tesseract.js embarqué), hors ligne.
 * Décomptes FICTIFS (Jean DUPONT, 02/11 → 15/11/2026, sans couche texte) fabriqués par tests/outils/fabriquer-decompte.js.
 *  1. lecture : chaque journée, chaque semaine, total, paniers et habillage, HS de la quatorzaine ;
 *  2. décompte falsifié (TTE du 10/11 + 10 min) : bloqué, journée et totaux en cause nommés ;
 *  3. lecteur de clôture (zones) sur un décompte journalier : document non reconnu, AUCUNE valeur « lue » (avant :
 *     « HS 125 % éligibles 2,06 », le forfait habillage) ;
 *  4. écran ROMI1 : comparaison jour par jour avec MesHeures (une journée volontairement différente), enregistrement,
 *     journées de MesHeures inchangées.
 * Usage : node tests/v391-romi-journalier.browser.js · 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),FX=path.join(__dirname,'fixtures');
const R1=JSON.parse(fs.readFileSync(path.join(FX,'ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const b64=f=>fs.readFileSync(path.join(FX,f)).toString('base64');
const P=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
/* vérité du décompte fictif (même plan que fabriquer-decompte.js) */
const PLAN=[['2026-11-02','07:00','15:30','12:00','12:30',1554],['2026-11-03','06:40','17:10','12:15','12:45',1554],['2026-11-04','09:00','14:00'],['2026-11-05','05:30','16:00','11:30','12:00',959],
  ['2026-11-06','07:15','18:45','13:00','13:30',1554],['2026-11-07','08:00','12:30'],['2026-11-09','06:00','17:30','12:00','12:30',1554],['2026-11-10','10:10','19:40','13:20','13:50',1554],
  ['2026-11-11','07:30','13:30'],['2026-11-12','04:30','15:15','11:45','12:15',1554],['2026-11-13','07:00','16:50','12:30','13:00',959],['2026-11-14','06:30','13:00']];

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  try{
    /* MesHeures : mêmes journées que le décompte, sauf le 12/11 (fin 15:45 au lieu de 15:15 : + 30 min) */
    const days={};for(const [k,a,f,pd,pf] of PLAN)days[k]={t:'T',deb:a,fin:k==='2026-11-12'?'15:45':f,p:pd?[{d:pd,f:pf}]:[],panier:'NON'};
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[],ext=[];
    pg.on('pageerror',e=>errs.push(e.message));
    pg.on('request',q=>{const u=q.url();if(!/^(http:\/\/127\.0\.0\.1:|blob:|data:)/.test(u))ext.push(u)});
    await pg.clock.setFixedTime(new Date('2026-11-20T10:00:00'));
    await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},{s:R1.s,days,periods:[],per:{start:'2026-11-02',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(1500);
    const lire=f=>pg.evaluate(async b=>{await mhLoadLib('pdf');if(pdfjsLib.pret)await pdfjsLib.pret;const u=Uint8Array.from(atob(b),c=>c.charCodeAt(0));
      const r=await MHRomiJournalier.lire(u,pdfjsLib);return {...r,jours:r.jours.map(({brut,...j})=>j),semaines:r.semaines.map(({lignes,...s})=>s)}},b64(f));

    console.log('1. Décompte fictif 02/11 → 15/11/2026 (sans couche texte)');
    const r=await lire('romi1-decompte-fictif.pdf');
    ok(r.type==='journalier'&&r.nom.replace(/\s/g,'')==='JeanDUPONT','document reconnu : décompte journalier de « '+r.nom+' »');
    ok(r.ok&&r.blocages.length===0,'lu et contrôlé, aucun blocage'+(r.blocages.length?' : '+r.blocages.join(' | '):''));
    ok(r.total.amp===106*60+35&&r.total.tte===100*60+35&&r.debut==='2026-11-02'&&r.fin==='2026-11-15','total : amplitude 106h35, TTE 100h35, du 02/11 au 15/11');
    const ac=r.jours.filter(j=>j.act==='AC'),faux=PLAN.filter(([k,a,f,pd,pf,prim])=>{const j=ac.find(x=>x.date===k);
      return !j||j.deb!==P(a)||j.fin!==P(f)||j.amp!==P(f)-P(a)||j.tte!==P(f)-P(a)-(pd?P(pf)-P(pd):0)||(j.repDeb||null)!==(pd?P(pd):null)||(j.prim||null)!==(prim||null)});
    ok(ac.length===12&&faux.length===0,'12 journées : début, fin, pause, amplitude, TTE et panier exacts'+(faux.length?' ; fausses : '+faux.map(x=>x[0]).join(', '):''));
    ok(r.jours.filter(j=>j.act==='HA').length===12&&r.jours.filter(j=>j.act==='HA').every(j=>j.amp===10&&j.prim===206)&&r.jours.filter(j=>j.act==='H3').length===2,'12 habillages (10 min, 2,06 €), 2 repos');
    ok(r.semaines.length===2&&r.semaines[0].numero===45&&r.semaines[0].tte===48*60+30&&r.semaines[1].amp===55*60+5&&r.semaines[0].hs===30*60+35,'semaines 45 et 46 (48h30 ; 55h05), HS de la quatorzaine 30h35');
    const pr=Object.fromEntries(r.resume.primes.map(p=>[p.act+' '+p.montantCents,p.nombre]));
    ok(pr['AC 1554']===6&&pr['AC 959']===2&&pr['HA 206']===12&&r.resume.primesCents===6*1554+2*959+12*206&&r.resume.joursTravailles===12,'paniers 6 × 15,54 € et 2 × 9,59 €, 12 habillages : '+r.resume.primesCents/100+' €');

    console.log('2. Décompte falsifié (TTE du 10/11 + 10 min)');
    const f=await lire('romi1-decompte-fictif-faux.pdf');
    ok(!f.ok&&f.blocages.some(m=>/10\/11\/2026.*TTE/.test(m))&&f.blocages.some(m=>/Semaine 46 : TTE/.test(m))&&f.blocages.some(m=>/total du document/.test(m)),'bloqué : journée du 10/11, semaine 46 et total nommés ('+f.blocages.length+' motif(s))');

    console.log('3. Lecteur de clôture (zones) sur ce décompte : document non reconnu');
    const z=await pg.evaluate(async b=>{const u=Uint8Array.from(atob(b),c=>c.charCodeAt(0)),file=new File([u],'decompte.pdf',{type:'application/pdf'});
      const r=await MHSpecializedReader.readRomi1(file,pdfjsLib);return {ok:r.ok,nonReconnu:!!r.nonReconnu,lus:Object.values(r.fields).filter(x=>x.status==='ok'||x.value!=null).map(x=>x.key),why:r.check.blocking.map(x=>x.why)}},b64('romi1-decompte-fictif.pdf'));
    ok(z.nonReconnu&&!z.ok&&z.lus.length===0&&/Document non reconnu/.test(z.why.join(' ')),'aucune valeur « lue » ('+(z.lus.join(', ')||'aucune')+'), motif : « '+(z.why[0]||'').slice(0,60)+'… »');

    console.log('4. Écran ROMI1 : comparaison jour par jour avec MesHeures');
    const avant=await pg.evaluate(()=>localStorage.getItem('mesheures_v3'));
    await pg.evaluate(()=>tab('romi'));await pg.waitForTimeout(300);
    await pg.setInputFiles('#mhRomiFile',path.join(FX,'romi1-decompte-fictif.pdf'));
    await pg.waitForFunction(()=>/Décompte journalier ROMI1/.test(document.getElementById('s-romi').innerText),null,{timeout:120000});
    const e=await pg.evaluate(()=>{const s=document.getElementById('s-romi'),t=s.innerText;
      const lignes=[...s.querySelectorAll('table.mh-romij')[1].querySelectorAll('tr')].slice(1).map(tr=>[...tr.children].map(td=>td.textContent.trim()));
      return {t,lignes,save:!document.getElementById('mhRomiJSave').disabled,larg:document.documentElement.scrollWidth}});
    ok(/Décompte lu et contrôlé/.test(e.t)&&/02\/11\/2026 → 15\/11\/2026/.test(e.t)&&e.save,'écran : décompte lu et contrôlé, période, enregistrement possible');
    const d12=e.lignes.find(l=>l[0]==='12/11'),autres=e.lignes.filter(l=>l[0]!=='12/11'&&l[2]!=='—');
    ok(d12&&d12[2]==='10h15'&&d12[3]==='10h45'&&d12[4]==='+0h30'&&/1 journée\(s\) où le TTE diffère/.test(e.t),'12/11 : ROMI1 10h15, MesHeures 10h45, écart + 0h30 signalé');
    ok(autres.length===11&&autres.every(l=>l[4]==='='),'11 autres journées : même TTE');
    ok(/ROMI1\s+100h35\s+30h35/.test(e.t.replace(/\s+/g,' '))&&/MesHeures 101h05 \(\+0h30\)/.test(e.t.replace(/\s+/g,' ')),'quatorzaine : ROMI1 100h35 et HS 30h35 ; MesHeures 101h05 (+ 0h30)');
    ok(e.larg<=412,'412 px : aucun débordement horizontal de la page ('+e.larg+' px)');
    await pg.click('#mhRomiJSave');await pg.waitForTimeout(900);
    const st=await pg.evaluate(()=>({cles:Object.keys(MHRomiJournalier.stock.tous()),jours:(Object.values(MHRomiJournalier.stock.tous())[0]||{}).jours,txt:document.getElementById('s-romi').innerText}));
    ok(st.cles.length===1&&st.cles[0]==='2026-11-02_2026-11-15'&&st.jours.length===26&&/Décomptes journaliers enregistrés/.test(st.txt),'enregistré (2026-11-02 → 2026-11-15, 26 lignes), visible dans l’historique');
    ok(await pg.evaluate(a=>localStorage.getItem('mesheures_v3')===a,avant),'journées de MesHeures inchangées (comparaison seulement)');

    console.log('5. Décompte enregistré : historique, rapprochements (capture du 03/11, 14h09)');
    await pg.waitForFunction(()=>!!document.querySelector('[data-romij-voir]'),null,{timeout:5000});
    await pg.click('[data-romij-voir]');await pg.waitForTimeout(300);
    const v=await pg.evaluate(()=>{const t=document.getElementById('s-romi').innerText;const tb=document.querySelectorAll('#s-romi table.mh-romij')[1];
      const l=tb?[...tb.querySelectorAll('tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim())).find(x=>x[0]==='12/11'):null;return {t,l,retour:!!document.getElementById('mhRomiJRetour'),save:!!document.getElementById('mhRomiJSave')}});
    ok(v.l&&v.l[4]==='+0h30'&&v.retour&&!v.save&&/Enregistré le/.test(v.t),'« Voir la comparaison jour par jour » : comparaison rouverte (12/11 + 0h30), retour, pas de second enregistrement');
    await pg.click('#mhRomiJRetour');await pg.waitForTimeout(300);
    ok(await pg.evaluate(()=>/Décomptes journaliers enregistrés/.test(document.getElementById('s-romi').innerText)&&!!document.getElementById('mhRomiFile')),'retour à l’écran ROMI1');
    const rr=await pg.evaluate(()=>{const a=MHRomiRecon.analyze({start:'2026-11-02',end:'2026-11-15'});return {statut:a.statut,ecart:a.ecartTte,tteR:a.employeur.tte,hs:a.employeur.hs,dispo:a.journalier.disponible,
      aVerifier:a.journalier.aVerifier,comparables:a.journalier.comparables,l12:(a.journalier.lignes.find(x=>x.date==='2026-11-12')||{}).diff,reste:a.journalier.ecartRestant}});
    ok(rr.statut==='comparable'&&rr.tteR===6035&&rr.hs===1835&&rr.ecart===30,'MHRomiRecon (Compteur, Assistant paie, Dossier) : relevé 02/11 → 15/11 du décompte, TTE 100h35, HS 30h35, écart + 0h30');
    ok(rr.dispo&&rr.comparables===12&&rr.aVerifier===1&&rr.l12===30&&rr.reste===0,'écart localisé jour par jour : 12/11 (+ 30 min), 12 journées comparées (dimanches de repos non saisis : non comparables), écart restant 0');
    const v35=await pg.evaluate(()=>{const b=mhRomiReconciliation.build();return {s:b.r&&b.r.start,e:b.r&&b.r.end,dec:!!(b.r&&b.r.decompte),tte:b.checks&&b.checks[0].delta}});
    ok(v35.s==='2026-11-02'&&v35.e==='2026-11-15'&&v35.dec&&v35.tte===30,'bloc « Rapprochement ROMI1 ↔ MesHeures » : le décompte (le plus récent) est utilisé, écart TTE + 0h30');
    /* clôture et décompte de la même période : le détail journalier est joint à la clôture, ses totaux sont conservés */
    const fu=await pg.evaluate(()=>{const k='mh_romi_master_v35',a=JSON.parse(localStorage.getItem(k)||'{}');
      a['2026-11-02_2026-11-15']={schema:'romi1/1',data:{periodStart:'2026-11-02',periodEnd:'2026-11-15',ttePeriodH:100.5,hsPeriodH:30.5,presenceDays:12,rcBalanceH:10}};localStorage.setItem(k,JSON.stringify(a));
      const r=MHRomiRecon.analyze({start:'2026-11-02',end:'2026-11-15'});return {tteR:r.employeur.tte,rc:r.employeur.rcCumul,dispo:r.journalier.disponible,n:MHRomiRecon.analyze&&r.journalier.comparables}});
    ok(fu.tteR===6030&&fu.rc===600&&fu.dispo&&fu.n===12,'clôture de la même période : totaux de la clôture (100h30, RC 10h), détail du décompte joint');
    ok(!ext.length,'aucune requête extérieure'+(ext.length?' : '+ext.slice(0,2).join(', '):''));
    ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
    await ctx.close();
  }finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.9.1 (décompte journalier ROMI1) : OK');process.exit(fails?1:0);
})();
