#!/usr/bin/env node
/*
 * V40 · E2 : dossier opposable par relevé (Chromium, données fictives du relevé de référence 24/08 → 20/09/2026).
 *  - carte dans Paie › Documents et période, relevés proposés ;
 *  - PDF lisible par pdf.js : sections, ROMI1 jour par jour, bulletin, journées scellées, historique, intégrité ;
 *  - portée du scellement initial dite explicitement (il ne prouve pas le passé) ;
 *  - deux pièces jointes : journal complet (JSON) et page de vérification (HTML) ; empreintes imprimées = empreintes réelles ;
 *  - page de vérification : chaîne intacte, ancrages concordants ; journal falsifié : détecté ;
 *  - chaîne rompue : le dossier le dit ; aucune écriture dans les données ni dans le coffre.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.mjs':'text/javascript','.wasm':'application/wasm'};
const BAD=/undefined|NaN|\[object|Infinity/;
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
let verifHtml='';
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);
  if(u==='/__verif.html'){r.writeHead(200,{'content-type':'text/html'});return r.end(verifHtml)}
  const p=u.replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const days=JSON.parse(JSON.stringify(fx.days));days['2026-10-05']={t:'T',deb:'07:00',fin:'15:00',p:[{d:'12:00',f:'12:30'}]};
    const DB0={s:fx.s,days,periods:[],per:{start:'2026-08-24',nb:2},bul:{},romi:{},cmp:{},
      bulletins:[{mois:'2026-09',brut:2500,net:1950,hNorm:151.67,hs25H:16,hs50H:20,habH:3,irN:11,iruN:3}]};
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}
      window.__ancres=[];window.__exports=[];
      window.MesHeuresAndroid=Object.assign(window.MesHeuresAndroid||{},{ancrerPreuves:j=>{window.__ancres.push(j);return 'ok'},etatAncrage:()=>'{"dernier":null}'})},DB0);
    const url=`http://127.0.0.1:${srv.address().port}/index.html`;
    await pg.goto(url);
    await pg.waitForFunction(()=>window.MHPreuves&&MHPreuves.etat().tete&&window.MHDossierOpposable,null,{timeout:20000});
    /* ROMI1 fictif jour par jour = moteur, sauf 16/09 (−7h00) et 17/09 (absente du relevé) */
    await pg.evaluate(()=>{const j=[];for(let k='2026-08-24';k<='2026-09-20';k=addD(k,1)){if(k==='2026-09-17')continue;const d=DB.days[k],w=d&&(d.t==='T'||d.t==='NUIT'),r=cd(k);
      const x={date:k,presence:!!w,tteMin:w?r.tte-(k==='2026-09-16'?420:0):0};if(w){x.debut=d.deb;x.fin=d.fin;x.pauseMin=r.pz}j.push(x)}
      localStorage.setItem('mh_romi_master_v35',JSON.stringify({'2026-08-24_2026-09-20':{data:{periodStart:'2026-08-24',periodEnd:'2026-09-20',ttePeriodH:150.25,hsPeriodH:30,presenceDays:16,rcBalanceH:20,jours:j}}}))});
    await pg.reload();
    await pg.waitForFunction(()=>window.MHPreuves&&MHPreuves.etat().tete&&window.MHDossierOpposable,null,{timeout:20000});
    await pg.evaluate(()=>MHPreuves._test.attendre());
    /* une modification après l'installation, puis un ancrage */
    const k='2026-09-02';
    await pg.evaluate(async k=>{DB.days[k].fin='18:00';save();await MHPreuves._test.attendre();MHPreuves.ancrer(true)},k);

    console.log('1. Carte Paie');
    await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(1200);
    let r=await pg.evaluate(()=>{const c=document.querySelector('#s-paie [data-k="dossier-opposable"]');return c&&{g:!!c.closest('details[data-groupe="documents"]'),o:[...c.querySelectorAll('option')].map(o=>o.value),sel:c.querySelector('select').value}});
    ok(r&&r.g,'carte « Dossier opposable » dans « Documents et période »');
    ok(r&&r.o.length===2&&r.sel==='2026-09-21|2026-10-18','relevés proposés ('+(r&&r.o.join(' ; '))+'), le dernier relevé terminé par défaut');

    console.log('2. PDF du relevé 24/08 → 20/09');
    const avant=await pg.evaluate(()=>[localStorage.getItem('mesheures_v3'),JSON.stringify(MHPreuves.etat().tete)]);
    r=await pg.evaluate(async()=>{const x=await MHDossierOpposable.pdf('2026-08-24','2026-09-20');
      await mhLoadLib('pdf');const lib=window.pdfjsLib;if(lib.pret)await lib.pret;
      const doc=await lib.getDocument({data:x.bytes.slice()}).promise;let t='';
      for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),c=await p.getTextContent();t+=c.items.map(a=>a.str).join(' ')+'\n'}
      const att=await doc.getAttachments(),A={};window.__att=att;for(const [id,a] of (att instanceof Map?[...att.entries()]:Object.entries(att||{}))){const c=a.content||await doc.getAttachmentContent(id);A[a.filename]=new TextDecoder().decode(c)}
      return {b64:btoa(String.fromCharCode(...x.bytes)),pages:doc.numPages,t:t.replace(/\s+/g,' '),A,emp:x.empreintes,tete:MHPreuves.etat().tete,head:String.fromCharCode(...x.bytes.slice(0,8)),attRaw:JSON.stringify((att instanceof Map?[...att.values()]:Object.values(att||{})).map(a=>Object.keys(a).map(k=>k+':'+(a[k]&&a[k].length)))),j:x.donnees.journees.length}});
    if(process.env.DUMP)fs.writeFileSync('/tmp/dossier.pdf',Buffer.from(r.b64,'base64'));
    const t=r.t;if(process.env.DUMP)console.log(t,JSON.stringify(Object.keys(r.A)),r.attRaw);
    ok(r.head==='%PDF-1.4'&&r.pages>=3,'PDF valide, lu par pdf.js ('+r.pages+' pages)');
    ['1. Salarié et période','2. Synthèse MesHeures','3. Relevé de l','4. Heures supplémentaires','5. Bulletin de paie','6. Anomalies','7. Journées scellées','8. Historique des modifications','9. Intégrité']
      .forEach(h=>ok(t.includes(h),'section « '+h+' »'));
    ok(!BAD.test(t),'aucune valeur technique brute (undefined, NaN…)');
    ok(/16\/09\/2026[^]{0,200}\+7h00 à vérifier/.test(t),'ROMI1 jour par jour : 16/09 écart +7h00 (MesHeures au-dessus), à vérifier');
    ok(/17\/09\/2026[^]{0,80}absente du relevé/.test(t),'ROMI1 jour par jour : 17/09 absente du relevé employeur');
    ok(/Brut \/ net 2 500,00 € \/ 1 950,00 €/.test(t),'bulletin de septembre repris');
    ok(/Portée de la preuve/.test(t)&&/pas qu’elles ont été saisies au jour le jour ni qu’elles sont exactes/.test(t),'portée du scellement initial dite explicitement');
    ok(/\(scellement initial\)/.test(t)&&/ne prouve ni la date de leur saisie ni leur exactitude avant elle/.test(t),'journées existantes marquées « scellement initial »');
    ok(/02\/09\/2026 saisie Fin : \d\d:\d\d -> 18:00/.test(t),'historique : modification du 02/09 (Fin → 18:00, origine saisie)');
    ok(/Scellement initial : Travail/.test(t),'historique : scellement initial en clair');
    ok(/Chaîne du journal intacte/.test(t)&&t.includes(r.tete.h),'intégrité : chaîne intacte, tête complète imprimée');
    ok(/identique/.test(t.split('9. Intégrité')[1]||''),'ancrage concordant avec le journal');

    console.log('3. Pièces jointes');
    const noms=Object.keys(r.A).sort();
    ok(noms.join()==='MesHeures-dossier-2026-08-24_2026-09-20-journal.json,MesHeures-dossier-2026-08-24_2026-09-20-verification.html','deux pièces jointes : '+noms.join(', '));
    const J=JSON.parse(r.A[noms[0]]);
    ok(J.format==='mesheures-preuves-export-1'&&J.lignes.length===r.tete.n&&J.tete.h===r.tete.h,'journal joint complet ('+J.lignes.length+' lignes, tête identique)');
    ok(sha(r.A[noms[0]])===r.emp.shaJournal&&t.includes(r.emp.shaJournal)&&sha(r.A[noms[1]])===r.emp.shaVerif&&t.includes(r.emp.shaVerif),'empreintes imprimées = empreintes des pièces jointes');
    const after=await pg.evaluate(()=>[localStorage.getItem('mesheures_v3'),JSON.stringify(MHPreuves.etat().tete)]);
    ok(avant[0]===after[0]&&avant[1]===after[1],'aucune écriture : données et coffre inchangés');

    console.log('4. Page de vérification autonome');
    verifHtml=r.A[noms[1]];
    const pv=await ctx.newPage();await pv.goto(`http://127.0.0.1:${srv.address().port}/__verif.html`);
    await pv.waitForSelector('#resultat',{timeout:20000});
    let v=await pv.evaluate(()=>({ok:document.getElementById('resultat').dataset.ok,t:document.body.innerText,a:[...document.querySelectorAll('[data-ancrage]')].map(x=>x.dataset.ancrage)}));
    ok(v.ok==='1'&&new RegExp(J.lignes.length+' lignes recalculées').test(v.t),'chaîne intacte recalculée hors application');
    ok(v.a.length===1&&v.a[0]==='1','ancrage Drive : empreinte identique');
    ok(/scellement initial/.test(v.t),'la page rappelle la portée du scellement initial');
    /* falsification : une heure changée dans une ligne */
    const L=J.lignes.find(l=>l.k==='2026-09-03'&&l.contenu);
    verifHtml=r.A[noms[1]].replace(JSON.stringify(L.contenu).slice(1,-1),JSON.stringify(L.contenu.replace(/"fin":"(\d\d)/,(m,h)=>'"fin":"'+String((+h+1)%24).padStart(2,'0'))).slice(1,-1));
    ok(verifHtml!==r.A[noms[1]],'journal falsifié pour le test');
    await pv.reload();await pv.waitForSelector('#resultat',{timeout:20000});
    v=await pv.evaluate(()=>({ok:document.getElementById('resultat').dataset.ok,t:document.getElementById('resultat').innerText}));
    ok(v.ok==='0'&&/ligne \d+ modifiée|altéré|chaînage rompu/.test(v.t),'falsification détectée ('+v.t+')');
    await pv.close();

    console.log('5. Autre relevé, chaîne rompue, export');
    r=await pg.evaluate(async()=>{const x=await MHDossierOpposable.pdf('2026-09-21','2026-10-18');return x.donnees});
    ok(r.romi&&r.romi.statut==='absent'&&r.journees.length===1&&!r.bulletin,'relevé sans ROMI1 ni bulletin : sections vides, sans erreur');
    r=await pg.evaluate(async()=>{
      const db=await new Promise(ok=>{const q=indexedDB.open('mh_preuves');q.onsuccess=()=>ok(q.result)});
      const tx=(m,f)=>new Promise(ok=>{const t=db.transaction('journal',m);const r=f(t.objectStore('journal'));t.oncomplete=()=>ok(r&&r.result)});
      const l=await tx('readonly',s=>s.get(3)),c=JSON.parse(JSON.stringify(l));l.origine='falsifié';await tx('readwrite',s=>s.put(l));
      const x=MHDossierOpposable.blocs(await MHDossierOpposable.donnees('2026-08-24','2026-09-20'),{});await tx('readwrite',s=>s.put(c));
      return JSON.stringify(x)});
    ok(/ROMPUE : ligne 3 modifiée/.test(r),'chaîne rompue : le dossier l’écrit');
    r=await pg.evaluate(async()=>{const o=window.mhDownloadBinary;let a=null;window.mhDownloadBinary=(n,b,t)=>{a={n,t,l:b.length};return 'web'};
      const x=await MHDossierOpposable.exporter('2026-08-24','2026-09-20');window.mhDownloadBinary=o;return {a,x}});
    ok(r.a&&r.a.n==='MesHeures-dossier-2026-08-24_2026-09-20.pdf'&&r.a.t==='application/pdf'&&r.x&&/^[0-9a-f]{64}$/.test(r.x.sha),'export : un seul fichier PDF, empreinte affichée');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V40 · E2 (dossier opposable) : OK');process.exit(fails?1:0);
});
