#!/usr/bin/env node
/*
 * V39.3.4 : lecture du relevé de clôture ROMI1 quand le tableau des éléments de paie change (lignes repérées par leur
 * libellé). Constaté le 12/12/2026 sur le ROMI1 « Novembre 2026 » (19/10 → 29/11, 3 quatorzaines) : enregistrement
 * bloqué, salaire de base lu « 3 », HS 125 % « 0,42 », habillage « 1 », repas 20 et 16 (zones fixes décalées).
 * Fixtures fictives (tests/outils/fabriquer-cloture.js) : nouvelle maquette et ancienne disposition.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),FX=path.join(__dirname,'fixtures');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.gz':'application/gzip','.mjs':'text/javascript','.svg':'image/svg+xml','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const b64=n=>fs.readFileSync(path.join(FX,n)).toString('base64');
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const pg=await (await b.newContext({serviceWorkers:'block'})).newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2500);

    /* classement des libellés, tels que l'OCR les rend sur le vrai document (abîmés) */
    const cl=await pg.evaluate(()=>MHSpecializedReader._test.classerLignesPaie([
      {y0:213,y1:224,label:'',texte:'LG... |BaseH.| Base | Taux | Montant |RE.(H)]'},{y0:225,y1:235,label:'[Saaredsse |'},{y0:236,y1:247,label:'[Dépdampltade soon |'},
      {y0:248,y1:258,label:'Heuresmormales'},{y0:259,y1:269,label:'[Heures supplémentairesa125%'},{y0:270,y1:281,label:"[Primed'ancimets ||"},
      {y0:281,y1:292,label:'[indemnté(s) Dimanche &JoureyFeres'},{y0:293,y1:304,label:'[Indemnité Habilage /Déshabilage ||'},
      {y0:304,y1:315,label:'[indemnité dergas |'},{y0:316,y1:326,label:'|indemnitéderepas ||'},{y0:327,y1:338,label:'| Acompte dd'}]));
    ok(['entete','salaire','ampl','normales','hs125','prime','dimanche','habil','repas','repasU','acompte'].every(k=>cl[k])&&cl.repas.y0===304&&cl.repasU.y0===316&&!cl.hs150,
      'libellés abîmés reconnus ; ligne après « repas » = repas unique ; pas de HS 150 %');

    /* V39.3.4-B : bord de case pris dans la zone (case vide « CP N-1 acquis », lue « 1 » sur le téléphone) : effacé ; un vrai « 1 » reste */
    const tr=await pg.evaluate(()=>{const mk=(f)=>{const c=document.createElement('canvas');c.width=168;c.height=48;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,168,48);g.fillStyle='#000';f(g);return c};
      const noirs=c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<128)n++;return n};
      const E=MHSpecializedReader._test.effacerTraits;
      const vide=E(mk(g=>{g.fillRect(163,0,2,48);g.globalAlpha=0.4;g.fillRect(162,0,1,48);g.fillRect(165,0,1,48);g.globalAlpha=1;g.fillRect(0,44,168,1)}));
      const un=E(mk(g=>{g.font='bold 30px Arial';g.fillText('1',120,36);g.fillRect(163,0,2,48)}));
      return {vide:noirs(vide),un:noirs(un)}});
    ok(tr.vide===0&&tr.un>40,'traits du tableau effacés avant lecture (case vide : '+tr.vide+' point sombre ; un vrai « 1 » garde '+tr.un+' points)');

    const lire=n=>pg.evaluate(async x=>{await mhLoadLib('pdf');const u=Uint8Array.from(atob(x),c=>c.charCodeAt(0)),file=new File([u],'romi.pdf',{type:'application/pdf'});
      const r=await MHSpecializedReader.readRomi1(file,window.pdfjsLib);const v={};for(const k in r.fields)v[k]=r.fields[k].status==='ok'?r.fields[k].value:(r.fields[k].status==='empty'?'vide':'?'+r.fields[k].status);
      return {ok:r.ok,v,bl:r.check.blocking.map(x=>x.key+' : '+x.why),w:r.check.warnings.map(x=>x.why),parLignes:r.lignesPaie&&r.lignesPaie.parLignes}},b64(n));

    const n=await lire('romi1-cloture-3q-fictif.pdf'),v=n.v;
    ok(n.ok&&n.parLignes,'maquette de novembre (3 quatorzaines) : enregistrable'+(n.bl.length?' — bloqué : '+n.bl.join(' | '):''));
    ok(v.periodStart==='2026-10-19'&&v.periodEnd==='2026-11-29'&&v.ttePeriodH===210.5&&v.hsPeriodH===18.25&&v.presenceDays===24,'en-tête : période, TTE, HS, présence');
    ok(v.salaryBaseH===151.67&&v.amplitudeOverH===0.5&&v.hs125EligibleH===13&&v.hs125PaidH===13,'salaire de base 151,67 ; dépassement 0,50 ; HS 125 % 13,00 / 13,00 ('+[v.salaryBaseH,v.amplitudeOverH,v.hs125EligibleH,v.hs125PaidH].join(' ; ')+')');
    ok(v.hs150EligibleH==='vide'&&v.hs150PaidH==='vide'&&v.hs150ToRcH==='vide','pas de ligne HS 150 % : vide, rien d’inventé');
    ok(v.seniorityPct===2&&v.habillageEur===24&&v.mealCount===15&&v.uniqueMealCount===6,'ancienneté 2 %, habillage 24, repas 15, repas unique 6 ('+[v.seniorityPct,v.habillageEur,v.mealCount,v.uniqueMealCount].join(' ; ')+')');
    ok(v.rcAcquiredH==='vide'&&v.rcBalanceH===120&&v.cpN1Acquired==='vide'&&v.cpNBalance===14,'RC acquis vide accepté (solde 120,00 = 120,00 + 0) ; CP lus');
    ok(n.w.some(x=>/42 jours/.test(x)),'avertissement « période de 42 jours » conservé (non bloquant)');

    const o=await lire('romi1-cloture-2q-fictif.pdf'),u=o.v;
    ok(o.ok,'ancienne disposition : toujours enregistrable'+(o.bl.length?' — bloqué : '+o.bl.join(' | '):''));
    ok(u.hs125EligibleH===16&&u.hs125PaidH===8&&u.hs125ToRcH===8&&u.hs150EligibleH===12&&u.hs150ToRcH===12&&u.rcAcquiredH===12,'HS 125 % 16 = 8 payées + 8 en RC ; HS 150 % 12 en RC ; RC acquis 12');
    ok(u.salaryBaseH===151.67&&u.mealCount===13&&u.uniqueMealCount===2&&u.habillageEur===18,'salaire, repas 13, repas unique 2, habillage 18');
    /* V39.3.5 : enregistrement par l'écran, avec confirmation visible (12/12/2026 : « ça ne fait rien ») */
    await pg.evaluate(()=>{const s=document.getElementById('s-romi');document.querySelectorAll('main>section').forEach(x=>x.classList.remove('on'));s.classList.add('on');s.style.display='block'});
    const charger=async()=>{await pg.locator('#mhRomiFile').setInputFiles(path.join(FX,'romi1-cloture-3q-fictif.pdf'));await pg.waitForSelector('#mhRomiSave:not([disabled])',{timeout:240000})};
    await charger();
    await pg.locator('#mhRomiSave').click();await pg.waitForTimeout(300);
    const e1=await pg.evaluate(()=>({m:(document.querySelector('#s-romi [data-k="romi-enregistre"]')||{}).innerText||'',form:!(document.getElementById('mhRomiSave')||{disabled:true}).disabled,
      h:Object.keys(JSON.parse(localStorage.getItem('mh_romi_master_v35')||'{}')),c:MHPeriode.courante('2026-12-12')}));
    ok(/ROMI1 du 19\/10\/2026 au 29\/11\/2026 enregistré/.test(e1.m)&&!/remplace/.test(e1.m)&&!e1.form&&e1.h.includes('2026-10-19_2026-11-29'),'« Enregistrer » : confirmation affichée, formulaire vidé, ROMI1 dans l’historique');
    ok(e1.c.debut==='2026-11-30'&&e1.c.fin==='2026-12-27','après enregistrement : relevé en cours 30/11 → 27/12');
    await charger();
    const d=await pg.evaluate(()=>(document.querySelector('#s-romi [data-k="romi-deja"]')||{}).innerText||'');
    await pg.locator('#mhRomiSave').click();await pg.waitForTimeout(300);
    const e2=await pg.evaluate(()=>(document.querySelector('#s-romi [data-k="romi-enregistre"]')||{}).innerText||'');
    ok(/déjà enregistré/.test(d)&&/remplace celui de la même période/.test(e2),'même période relue : signalée, puis remplacée avec confirmation');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
  }catch(e){console.log('FAIL  exception : '+(e&&e.stack||e));fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'v3934-romi-cloture : tout est conforme');process.exit(fails?1:0);
});
