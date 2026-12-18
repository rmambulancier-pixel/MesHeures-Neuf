#!/usr/bin/env node
/*
 * V40 · E1 : coffre de preuves (Chromium, données fictives Jean DUPONT, relevé de référence).
 *  - scellement initial : une ligne par journée non vide, origine « existant », DB.days jamais modifié ;
 *  - chaque changement inscrit une fois (pas de doublon), avec son origine ; journée vide créée à l'affichage ignorée ;
 *  - historique d'une journée ; suppression inscrite ;
 *  - vérification : chaîne intacte ; ligne modifiée, contenu altéré, ligne retirée, tête différente : détectés ;
 *  - ancrage : uniquement {format, application, creeLe, lignes, empreinte} ; pas deux fois la même semaine ;
 *  - stockage du journal en panne : l'enregistrement de l'application continue, erreur signalée, reprise sans rupture ;
 *  - volume : 600 journées et 1 500 modifications ;
 *  - carte « Coffre de preuves » dans Réglages.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
async function ouvrir(b,db,avant){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.addInitScript(([db,avant])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}
    window.__ancres=[];window.MesHeuresAndroid=Object.assign(window.MesHeuresAndroid||{},{ancrerPreuves:j=>{window.__ancres.push(j);return 'ok'},etatAncrage:()=>'{"dernier":null,"fichier":null,"erreur":null}'});
    if(avant)eval(avant)},[db,avant||'']);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(()=>window.MHPreuves&&MHPreuves.etat().tete,null,{timeout:20000});await pg.evaluate(()=>MHPreuves._test.attendre());
  return {ctx,pg,errs};
}
const attendre=pg=>pg.evaluate(()=>MHPreuves._test.attendre());
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const DB0={s:R2.s,days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}};
    const nonVides=Object.values(R2.days).filter(d=>!(d.t==='REPOS'&&Object.keys(d).every(k=>k==='t'||(k==='p'&&!(d.p||[]).length)))).length;
    console.log('1. Scellement initial');
    let {ctx,pg,errs}=await ouvrir(b,DB0);
    let r=await pg.evaluate(async()=>{const L=await MHPreuves._test.toutes(),v=await MHPreuves.verifier();
      /* le module ne modifie jamais DB.days : différence calculée, inscription, vérification, ancrage */
      const avant=JSON.stringify(DB.days);MHPreuves._test.differences({},'test');MHPreuves.inscrire();await MHPreuves._test.attendre();await MHPreuves.verifier();MHPreuves.charge();
      return {n:L.length,orig:[...new Set(L.map(l=>l.origine))],v,inchange:avant===JSON.stringify(DB.days)}});
    ok(r.n===nonVides&&r.orig.join()==='existant','une ligne par journée non vide, origine « existant » ('+r.n+'/'+nonVides+')');
    ok(r.v.ok&&r.v.lignes===r.n&&!r.v.nonInscrites.length,'chaîne intacte, toutes les journées scellées');
    ok(r.inchange,'DB.days jamais modifié par le coffre (différence, inscription, vérification, ancrage)');
    ok(await pg.evaluate(()=>MHPreuves.sha256('abc'))==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad','SHA-256 conforme (vecteur FIPS « abc »)');

    console.log('2. Changements');
    const k=Object.keys(R2.days).find(x=>R2.days[x].t==='T'&&R2.days[x].fin);
    r=await pg.evaluate(async k=>{const n0=MHPreuves.etat().tete.n;DB.days[k].fin='23:59';save();DB.days[k].fin='23:58';save();save();await MHPreuves._test.attendre();
      const h=await MHPreuves.historique(k);return {n:MHPreuves.etat().tete.n-n0,h:h.map(x=>x.origine+':'+(x.contenu&&x.contenu.fin))}},k);
    ok(r.n===2&&r.h.length===3&&r.h[1]==='saisie:23:59'&&r.h[2]==='saisie:23:58','deux changements, deux lignes, aucun doublon ; historique de la journée ('+r.h.join(' | ')+')');
    r=await pg.evaluate(async()=>{const n0=MHPreuves.etat().tete.n;gd('2027-03-01');save();await MHPreuves._test.attendre();return MHPreuves.etat().tete.n-n0});
    ok(r===0,'journée vide créée à l’affichage (gd) : aucune inscription');
    r=await pg.evaluate(async k=>{MHPreuves.avec('ROMI1 (horaire repris)',()=>{DB.days[k].deb='06:00';save()});await MHPreuves._test.attendre();const h=await MHPreuves.historique(k);return h[h.length-1].origine},k);
    ok(r==='ROMI1 (horaire repris)','origine d’un changement fait par un module (ROMI1)');
    r=await pg.evaluate(async k=>{delete DB.days[k];save();await MHPreuves._test.attendre();const h=await MHPreuves.historique(k);return h[h.length-1].contenu},k);
    ok(r===null,'suppression d’une journée inscrite (contenu vide)');
    ok((await pg.evaluate(()=>MHPreuves.verifier())).ok,'chaîne toujours intacte');

    console.log('3. Altérations détectées');
    const alterer=async(code)=>pg.evaluate(async code=>{
      const db=await new Promise(ok=>{const q=indexedDB.open('mh_preuves');q.onsuccess=()=>ok(q.result)});
      const tx=(m,f)=>new Promise(ok=>{const t=db.transaction('journal',m);const r=f(t.objectStore('journal'));t.oncomplete=()=>ok(r&&r.result)});
      const l=await tx('readonly',s=>s.get(5)),copie=JSON.parse(JSON.stringify(l));
      if(code==='ligne'){l.origine='saisie modifiée';await tx('readwrite',s=>s.put(l))}
      if(code==='contenu'){l.contenu=l.contenu.replace(/"fin":"\d\d/,'"fin":"21');l.h=MHPreuves._test.empreinteLigne(l);await tx('readwrite',s=>s.put(l))}
      if(code==='retrait')await tx('readwrite',s=>s.delete(5));
      const v=await MHPreuves.verifier();await tx('readwrite',s=>s.put(copie));return v.ok?'intacte':v.raison},code);
    ok(/ligne 5 modifiée/.test(await alterer('ligne')),'ligne modifiée après son inscription : détectée');
    ok(/chaînage rompu à la ligne 6|contenu de la ligne 5 altéré/.test(await alterer('contenu')),'contenu remplacé et empreinte recalculée : chaînage rompu détecté');
    ok(/ligne 5 manquante/.test(await alterer('retrait')),'ligne retirée : détectée');
    ok((await pg.evaluate(()=>MHPreuves.verifier())).ok,'remise en état : chaîne intacte');

    console.log('4. Ancrage (empreinte seule)');
    r=await pg.evaluate(()=>{const a=MHPreuves.ancrer(true),j=JSON.parse(window.__ancres[window.__ancres.length-1]);return {a,j,t:MHPreuves.etat().tete,auto:MHPreuves.ancrer(false)}});
    ok(r.a.ok&&Object.keys(r.j).sort().join()==='application,creeLe,empreinte,format,lignes','dépôt : exactement format, application, creeLe, lignes, empreinte');
    ok(r.j.empreinte===r.t.h&&/^[0-9a-f]{64}$/.test(r.j.empreinte)&&r.j.lignes===r.t.n,'empreinte = tête du journal (64 hexadécimaux)');
    ok(!/"(deb|fin|tte|brut|net|p|t)"/.test(window=JSON.stringify(r.j)),'aucune heure ni donnée de paie dans le dépôt');
    ok(!r.auto.ok&&/semaine/.test(r.auto.texte),'pas de second dépôt automatique la même semaine');

    console.log('5. Journal en panne : l’application continue');
    r=await pg.evaluate(async()=>{const P=IDBObjectStore.prototype,o=P.add;
      /* panne : le stockage du journal refuse d'écrire */
      P.add=function(){throw new Error('stockage indisponible')};
      const k=Object.keys(DB.days).find(x=>DB.days[x].t==='T'&&DB.days[x].fin);const n0=MHPreuves.etat().tete.n;
      DB.days[k].note='panne';save();await MHPreuves._test.attendre();
      const enregistre=JSON.parse(localStorage.getItem('mesheures_v3')).days[k].note==='panne',err=MHPreuves.etat().erreur;
      P.add=o;
      DB.days[k].note='après';save();await MHPreuves._test.attendre();const v=await MHPreuves.verifier(),h=await MHPreuves.historique(k);
      return {enregistre,err:err&&err.message,n:MHPreuves.etat().tete.n-n0,v,der:h[h.length-1].contenu.note}});
    ok(r.enregistre,'panne du journal : la journée est quand même enregistrée par l’application');
    ok(/stockage indisponible/.test(r.err||''),'erreur signalée ('+r.err+')');
    ok(r.v.ok&&r.n===1&&r.der==='après'&&!r.v.nonInscrites.length,'reprise : changement inscrit, chaîne intacte, rien de perdu');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));

    console.log('6. Carte « Coffre de preuves »');
    await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(500);
    ok(await pg.evaluate(()=>{const c=document.querySelector('#s-reg [data-k="preuves"]');return !!c.closest('details[data-groupe="archives"]')&&!c.querySelector('details').open}),'carte rangée dans « Sauvegarde manuelle et archive », détail replié');
    await pg.locator('#s-reg details[data-groupe="archives"] > summary').click();
    await pg.locator('#s-reg [data-k="preuves"] summary').click();
    await pg.locator('[data-k="preuves"] button',{hasText:'Vérifier la chaîne'}).click();await pg.waitForTimeout(400);
    r=await pg.evaluate(()=>{const c=document.querySelector('#s-reg [data-k="preuves"]');return c&&{t:c.innerText,vis:!!c.offsetParent,ok:c.querySelector('[data-k="verif"]').dataset.ok,ouvert:c.querySelector('details').open}});
    ok(r&&r.vis&&/Coffre de preuves/.test(r.t)&&/Chaîne intacte/.test(r.t)&&r.ok==='1'&&/aucune heure ni donnée de paie/.test(r.t)&&r.ouvert,'Réglages : carte visible, chaîne intacte, rappel « empreinte seule », détail resté ouvert');
    await ctx.close();

    console.log('7. Volume : 600 journées, 1 500 modifications');
    const gros={};const d0=new Date('2025-01-01T12:00:00');
    for(let i=0;i<600;i++){const d=new Date(d0);d.setDate(d.getDate()+i);gros[d.toISOString().slice(0,10)]={t:'T',deb:'07:00',fin:'17:00',p:[{d:'12:00',f:'12:30'}],note:'jour '+i}}
    ({ctx,pg,errs}=await ouvrir(b,Object.assign({},DB0,{days:gros})));
    r=await pg.evaluate(async()=>{const t0=performance.now(),ks=Object.keys(DB.days);let pire=0;
      for(let i=0;i<1500;i++){const k=ks[i%ks.length],a=performance.now();DB.days[k].note='modif '+i;save();pire=Math.max(pire,performance.now()-a)}
      await MHPreuves._test.attendre();const v=await MHPreuves.verifier();return {ms:Math.round(performance.now()-t0),pire:Math.round(pire),v,n:MHPreuves.etat().tete.n}});
    ok(r.v.ok&&r.n===2100&&!r.v.nonInscrites.length,'2 100 lignes, chaîne intacte ('+r.ms+' ms au total)');
    ok(r.pire<250,'un enregistrement reste rapide malgré le journal (pire : '+r.pire+' ms)');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V40 · E1 (coffre de preuves) : OK');process.exit(fails?1:0);
});
