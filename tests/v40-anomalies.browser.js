#!/usr/bin/env node
/*
 * V40 · E3 : anomalies employeur (Chromium), sur la copie anonymisée des pièces réelles d'août à novembre 2026
 * (tests/fixtures/e3-anonymise.json : identité retirée, aucun montant de salaire ; heures, codes et valeurs tels que lus).
 * Résultats attendus = calibrage sur les pièces réelles :
 *  - septembre : 29/08 et 05/09 (samedis) lignes vides au relevé, 15h40 ; conversion de 10,42 h à 150 % en 15,63 h de repos ;
 *  - novembre : cinq samedis vides (24/10, 31/10, 14/11, 21/11, 28/11), 37h10 ; l'écart d'HS en est entièrement couvert ;
 *  - août, version initiale : férié du 15/08 en H3 (repos) ; version rectifiée : J1 14h00, « enregistré en repos puis
 *    rectifié », majoration de 14 h payée au bulletin de septembre ; conversions 17 h (125 %) et 21,83 h (150 %) → 53,99 h ;
 *  - octobre : aucun samedi absent ; journées différentes 26/09, 02/10, 03/10, 17/10 ;
 *  - totaux seuls : aucune date désignée (deux mercredis expliquaient l'écart de septembre à la minute près : faux) ;
 *  - copies modifiées pour éprouver la détection : repos crédité insuffisant, HS payées absentes du bulletin, ligne non lue.
 * Aussi : lecture du tableau d'un relevé à couche texte, bandeau du tableau, signalement à l'arrivée d'un bulletin,
 * Vérifications, carte Analyse, dossier opposable.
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
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const C=FX.clotures,romi={};[C.aoutInitial,C.septembre,C.novembre].forEach(d=>{romi[cle(d)]={data:d}});
    const DB0={s:FX.s,days:FX.days,periods:[],per:{start:'2026-10-19',nb:3},bul:{},romi:{},cmp:{},bulletins:FX.bulletins.filter(x=>x.mois!=='2026-11')};
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.addInitScript(([db,romi])=>{if(sessionStorage.getItem('s'))return;sessionStorage.setItem('s','1');
      localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi))},[DB0,romi]);
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
    await pg.waitForFunction(()=>window.MHAnomaliesEmployeur&&window.MHClotureJours&&window.MHPreuves&&MHPreuves.etat().tete,null,{timeout:20000});
    await pg.evaluate(([F])=>{[F.details.aoutInitial,F.details.septembre,F.details.novembre].forEach(MHClotureJours.garderDetail);MHRomiJournalier.stock.enregistrer(F.decompteOctobre);
      window.__dlg=[];const o=MHDialogue.info;MHDialogue.info=x=>{window.__dlg.push(x);return o.call(MHDialogue,x)}},[FX]);
    const A=()=>pg.evaluate(()=>MHAnomaliesEmployeur.analyser());
    const de=(a,debut,type)=>a.releves.find(r=>r.debut===debut).constats.filter(c=>c.type===type);
    let a=await A();
    ok(await pg.evaluate(()=>{const d=JSON.parse(localStorage.getItem('mesheures_v3')).days;return cd('2026-10-02').tte===270&&cd('2026-08-07').tte===270}),'journées réelles rejouées à l’identique par le moteur (minimum journalier de 4h30 compris)');

    console.log('1. Journées absentes du relevé (samedis)');
    let c=de(a,'2026-08-24','jours_absents')[0];
    ok(c&&c.certitude==='constaté'&&c.jours.join()==='2026-08-29,2026-09-05'&&c.heures===940&&/ligne vide/.test(c.detail)&&/samedis/.test(c.titre),'septembre : 29/08 et 05/09, lignes vides au relevé, 15h40'+(c?' ('+c.titre+')':''));
    ok(c&&c.euros===329.47,'septembre : effet chiffré 329,47 € brut (15h40 en HS 50 % au taux de 14,02 €)');
    c=de(a,'2026-10-19','jours_absents')[0];
    ok(c&&c.jours.join()==='2026-10-24,2026-10-31,2026-11-14,2026-11-21,2026-11-28'&&c.heures===2230,'novembre : cinq samedis vides, 37h10 (le samedi 07/11 présent au relevé n’est pas compté)');
    ok(c&&c.euros===692.82&&/25h20 HS 25 %, 11h50 HS 50 %/.test(c.detail),'novembre : 25h20 à 25 % et 11h50 à 50 %, 692,82 € brut estimé');
    ok(!de(a,'2026-09-21','jours_absents').length,'octobre : samedis présents au décompte, aucune journée absente');

    console.log('2. Heures supplémentaires converties en repos');
    c=de(a,'2026-07-27','conversion_rc');
    ok(c.length===1&&c[0].niveau==='info'&&/régulière en apparence/.test(c[0].titre)&&/17 h à 125 % → 21,25 h de repos ; 7,83 h à 150 % → 11,75 h/.test(c[0].detail)&&/32,99 h/.test(c[0].detail),'août (version initiale) : 17 h et 7,83 h converties, 32,99 h créditées : régulière en apparence');
    ok(c[0]&&/L3121-33/.test(c[0].detail)&&/L3121-37/.test(c[0].detail)&&c[0].euros==null&&/pas une somme due/.test(c[0].base),'base légale à vérifier citée ; valeur du repos donnée comme droit, pas comme somme due');
    c=de(a,'2026-08-24','conversion_rc');
    ok(c.length===1&&/10,42 h à 150 % → 15,63 h de repos/.test(c[0].detail),'septembre : 10,42 h à 150 % → 15,63 h de repos');

    console.log('3. Férié travaillé');
    c=de(a,'2026-07-27','ferie')[0];
    ok(c&&c.niveau==='info'&&c.certitude==='constaté'&&/enregistré en repos.*majoration payée/.test(c.titre)&&/H3 06:30 → 21:00 \(TTE 0h00\)/.test(c.detail),'août initial : 15/08 au relevé en H3 de 06:30 à 21:00, TTE 0 ; majoration payée : information, pas d’alerte');
    ok(c&&/14 h au bulletin de septembre 2026/.test(c.detail)&&c.euros==null,'majoration de 14 h retrouvée au bulletin de septembre, aucun montant');
    c=(await pg.evaluate(()=>{const s0=JSON.stringify(DB.bulletins);DB.bulletins=DB.bulletins.filter(x=>x.mois!=='2026-09');const r=MHAnomaliesEmployeur.analyser();DB.bulletins=JSON.parse(s0);return r})).releves.find(r=>r.debut==='2026-07-27').constats.find(x=>x.type==='ferie');
    ok(c&&c.niveau==='ecart'&&/enregistré en repos/.test(c.titre)&&c.euros===109.82&&/bulletin de septembre 2026 non importé/.test(c.detail),'avant le bulletin de septembre : alerte, 7h50 (MesHeures) × 14,02 € = 109,82 €');

    console.log('4. Écarts ventilés par nature, documentés jour par jour');
    c=de(a,'2026-08-24','pauses_deduites')[0];
    ok(c&&c.niveau==='ecart'&&c.certitude==='constaté'&&c.jours.join()==='2026-09-04,2026-09-16,2026-09-17,2026-09-18'&&c.heures===120&&c.euros===42.06,'septembre : 4 pauses de 30 min déduites au relevé (04, 16, 17, 18/09), 2h00, 42,06 €');
    ok(c&&/04\/09 : MesHeures 08:00 → 20:00, sans pause ; relevé 08:00 → 20:00, pause 12:00 → 12:30/.test(c.detail),'pause documentée : horaires MesHeures, ligne du relevé');
    c=de(a,'2026-08-24','conges_payes')[0];
    ok(c&&c.niveau==='info'&&c.certitude==='à qualifier'&&c.euros==null&&c.valeurIndicative===112.16&&/MesHeures 7h00, relevé 08:00 → 13:50 \(5h50\)/.test(c.detail)&&/23-14\.455/.test(c.detail),'septembre : 5 jours de CP à 7h00 contre 5h50 au relevé, 112,16 € indicatifs, à qualifier, pas un écart');
    ok(!de(a,'2026-08-24','ecarts').length,'septembre : plus aucun reste inexpliqué face au bulletin (samedis + pauses + CP = 483,69 €)');
    c=de(a,'2026-09-21','horaires')[0];
    ok(c&&c.jours.join()==='2026-09-26,2026-10-02,2026-10-03,2026-10-17'&&c.euros===66.6&&/03\/10 : MesHeures 06:30 → 13:30, sans pause ; relevé 08:00 → 13:30/.test(c.detail),'octobre : horaires différents (26/09, 02/10, 03/10, 17/10), 66,60 €, documentés');
    c=de(a,'2026-09-21','minimum_journalier')[0];
    ok(c&&c.niveau==='info'&&c.euros==null&&c.valeurIndicative===49.65&&/02\/10 : 2h00 travaillées, 4h30 comptées/.test(c.detail),'octobre : 02/10 compté 4h30 par le minimum de MesHeures : à qualifier, pas un écart');
    ok(!de(a,'2026-10-19','ecarts').length&&de(a,'2026-10-19','pauses_deduites')[0].euros===9.64,'novembre : samedis + pauses de 07/11 et 08/11 (0h20 de plus chacune), aucun reste');

    console.log('5. Relevé d’août rectifié');
    await pg.evaluate(([d,det])=>{const a=JSON.parse(localStorage.getItem('mh_romi_master_v35'));a[d.periodStart+'_'+d.periodEnd]={data:d};localStorage.setItem('mh_romi_master_v35',JSON.stringify(a));
      MHClotureJours.garderDetail(det);document.dispatchEvent(new CustomEvent('mh:romi1-saved'))},[C.aoutRectifie,FX.details.aoutRectifie]);
    await pg.waitForTimeout(300);a=await A();
    c=de(a,'2026-07-27','ferie')[0];
    ok(c&&c.niveau==='info'&&/enregistré en repos puis rectifié/.test(c.titre)&&/21 jours, 179,83 h/.test(c.detail)&&/22 jours, 193,83 h \(\+1 jour, \+14 h\)/.test(c.detail)&&/J1 06:30 → 21:00 \(TTE 14h00\)/.test(c.detail),'15/08 : deux versions gardées, réintégré en J1 14h00, majoration payée : information');
    c=de(a,'2026-07-27','conversion_rc')[0];
    ok(c&&/21,83 h à 150 % → 32,74 h/.test(c.detail)&&/53,99 h/.test(c.detail),'conversion du relevé rectifié : 17 h et 21,83 h → 53,99 h');
    c=de(a,'2026-07-27','horaires')[0];
    ok(c&&c.niveau==='info'&&/15\/08 : MesHeures 06:30 → 14:20, sans pause ; relevé 06:30 → 21:00, pause 12:00 → 12:30 \(−6h10\)/.test(c.detail),'15/08 : 14h00 au relevé, 7h50 dans MesHeures : information (saisie à vérifier)');
    ok(await pg.evaluate(()=>(MHAnomaliesEmployeur._test.lireVersions()['2026-07-27_2026-08-23']||[]).length===2),'historique des versions du relevé d’août : 2');

    console.log('6. Totaux seuls (aucune date déduite)');
    a=await pg.evaluate(()=>{const s=[localStorage.getItem('mh40_cloture_jours'),localStorage.getItem('mh_romi_jours_v1')];localStorage.removeItem('mh40_cloture_jours');localStorage.removeItem('mh_romi_jours_v1');
      const r=MHAnomaliesEmployeur.analyser();localStorage.setItem('mh40_cloture_jours',s[0]);localStorage.setItem('mh_romi_jours_v1',s[1]);return r});
    c=de(a,'2026-08-24','jours_absents')[0];
    ok(c&&c.certitude==='non localisé'&&!c.jours.length&&!/mercredi|02\/09|16\/09/.test(c.titre+c.detail)&&/2 journées de présence en moins/.test(c.titre),'septembre sans tableau : 2 jours et 17h40 en moins, aucune date désignée');

    console.log('7. Copies modifiées : détection des irrégularités');
    a=await pg.evaluate(()=>{const k='mh_romi_master_v35',s0=localStorage.getItem(k),o=JSON.parse(s0),d=o['2026-07-27_2026-08-23'].data;d.rcAcquiredH=40;d.rcBalanceH=144.52;localStorage.setItem(k,JSON.stringify(o));
      const r=MHAnomaliesEmployeur.analyser();localStorage.setItem(k,s0);return r});
    c=de(a,'2026-07-27','conversion_rc');
    ok(c.length===1&&c[0].niveau==='ecart'&&/irrégulier/.test(c[0].titre)&&/repos crédité 40 h pour 54 h dus/.test(c[0].detail)&&c[0].euros===196.28,'repos crédité 40 h au lieu de 54 h (17 × 1,25 + 21,83 × 1,5) : irrégulier, 14 h × 14,02 € = 196,28 €');
    a=await pg.evaluate(()=>{const s0=JSON.stringify(DB.bulletins);DB.bulletins.find(x=>x.mois==='2026-09').hs25H=10;const r=MHAnomaliesEmployeur.analyser();DB.bulletins=JSON.parse(s0);return r});
    c=de(a,'2026-08-24','conversion_rc').find(x=>x.niveau==='ecart');
    ok(c&&/HS 125 % payées au relevé 16 h, au bulletin 10 h/.test(c.detail)&&c.euros===105.15,'HS payées au relevé absentes du bulletin : 6 h × 14,02 € × 1,25 = 105,15 €');
    a=await pg.evaluate(()=>{const k='mh40_cloture_jours',s0=localStorage.getItem(k),o=JSON.parse(s0),n=o['2026-10-19_2026-11-29'];n.jours=n.jours.filter(j=>j.date!=='2026-11-14');localStorage.setItem(k,JSON.stringify(o));
      const r=MHAnomaliesEmployeur.analyser();localStorage.setItem(k,s0);return r});
    c=de(a,'2026-10-19','jours_absents')[0];
    ok(c&&c.jours.length===4&&!c.jours.includes('2026-11-14')&&/Lignes non lues \(non comptées\) : 14\/11/.test(c.detail),'lecture partielle : la ligne non lue du 14/11 n’est pas présentée comme absente');

    console.log('8. Lecture des relevés de clôture');
    let r=await pg.evaluate(async()=>{
      const cols=['Salariés/Jour/','Act','T.','Heu.','Rep.','Rep.','Heu.','Amplit.','Coef','T.T.E.','NonC.','Prim','DA75','DA100','Pauses','CPRTT'].map(t=>({t,w:/^Salari/.test(t)?75:/Pauses/.test(t)?55:30}));
      const L=(j,a,d,r1,r2,f,am,c,t,p,pa)=>[j,a,a&&a!=='H3'?'T0':'',d,r1,r2,f,am,c,t,'',p,'','',pa,''];
      const pdf=MHDossier.pdf({meta:{generatedAt:new Date().toISOString()}},{blocs:[{k:'p',t:'ROMI1 Anonyme Amplitude : 11h35 T.T.E. : 10h55'},{k:'table',cols,
        rows:[L('27/07/2026 lu','AC','06:50','12:30','13:00','18:15','11:25','100','10:55','15,54','12:30 - 13:00'),L('27/07/2026 lu','HA','18:15','','','18:25','00:10','','','2,06',''),
          L('28/07/2026 m','','','','','','','','','',''),L('29/07/2026 m','H3','12:00','','','12:00','','','','','')],empty:''},{k:'p',t:'Edité le 21/09/2026'}]});
      await mhLoadLib('pdf');const lib=window.pdfjsLib;if(lib.pret)await lib.pret;
      const copie=pdf.slice();const x=await MHClotureJours.lire(pdf,lib);if(!x.jours){const d=await lib.getDocument({data:copie}).promise,t=await (await d.getPage(1)).getTextContent();return {dbg:JSON.stringify(t.items.slice(0,30).map(i=>[i.str,Math.round(i.transform[4]),Math.round(i.transform[5])]))}}return {ok:x.ok,src:x.source,debut:x.debut,fin:x.fin,j:x.jours.map(j=>[j.date,j.act,j.deb,j.repDeb,j.repFin,j.fin,j.amp,j.tte].join('|'))}});
        ok(r.ok&&r.src==='texte'&&r.debut==='2026-07-27'&&r.fin==='2026-07-29','couche texte : tableau lu, totaux contrôlés (11h35, 10h55), « Edité le … » ignoré');
    ok(r.j[0]==='2026-07-27|AC|410|750|780|1095|685|655'&&r.j[1]==='2026-07-27|HA|1095|||1105|10|'&&r.j[2]==='2026-07-28|||||||','colonnes : début, repas, fin, amplitude, TTE ; ligne vide sans code');
    r=await pg.evaluate(()=>{const c=document.createElement('canvas');c.width=800;c.height=1000;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,800,1000);
      x.fillStyle='#747474';x.fillRect(40,300,720,2);x.fillStyle='#808080';x.fillRect(40,520,720,14);x.fillStyle='#fff';x.fillRect(60,524,40,6);
      return MHClotureJours._test.bandeauRomi(c)});
    ok(r&&r.y===520&&r.h===14,'bandeau gris du tableau trouvé (y 520), trait de cadre gris ignoré');

    console.log('9. Signalement, Vérifications, Analyse, dossier');
    await pg.evaluate(b=>{window.__dlg=[];DB.bulletins.push(b);save()},FX.bulletins.find(x=>x.mois==='2026-11'));
    await pg.waitForTimeout(400);
    r=await pg.evaluate(()=>{const a=document.getElementById('mh40aAvis');return a&&a.classList.contains('on')?[a.dataset.titre+' | '+a.dataset.message]:[]});
    ok(r.length===1&&/^Bulletin enregistré \| 2 anomalies employeur détectées : 702,46 € brut en jeu/.test(r[0]),'bulletin de novembre enregistré : signalement immédiat des écarts du relevé, bandeau non bloquant ('+r[0]+')');
    ok(await pg.evaluate(()=>!document.querySelector('.mhdlg-fond')||!document.querySelector('.mhdlg-fond').offsetParent),'aucune fenêtre bloquante');
    await pg.evaluate(()=>{document.getElementById('mh40aAvis').classList.remove('on');save()});await pg.waitForTimeout(300);
    ok(await pg.evaluate(()=>!document.getElementById('mh40aAvis').classList.contains('on')),'enregistrement suivant sans nouveau document : pas de nouveau signalement');
    r=await pg.evaluate(()=>MHVerifications.collecter().filter(v=>v.source==='employeur').map(v=>v.id));
    ok(r.some(x=>/JOURS_ABSENTS\|2026-10-19/.test(x))&&r.some(x=>/CONVERSION_RC/.test(x))&&!r.some(x=>/\|ECARTS\|/.test(x)),'Vérifications : samedis absents et conversions présents (écarts du relevé laissés à leur carte)');
    await pg.evaluate(()=>tab('audit'));await pg.waitForTimeout(700);
    r=await pg.evaluate(()=>{const c=document.querySelector('#s-audit [data-k="anomalies-employeur"]');return c&&{vis:!!c.offsetParent,t:c.innerText,n:c.querySelectorAll('.mh40a-c').length}});
    ok(r&&r.vis&&/Anomalies employeur/.test(r.t)&&/Relevé 19\/10 → 29\/11/.test(r.t)&&/pas des créances établies/.test(r.t)&&r.n>=8,'carte Analyse : relevés, constats, avertissement « pas des créances établies »');
    r=await pg.evaluate(async()=>JSON.stringify(MHDossierOpposable.blocs(await MHDossierOpposable.donnees('2026-10-19','2026-11-29'),{})));
    ok(/6 b\. Anomalies employeur/.test(r)&&/5 journées travaillées absentes du relevé employeur \(samedis\)/.test(r)&&/692,82/.test(r),'dossier opposable du relevé de novembre : section anomalies employeur');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V40 · E3 (anomalies employeur) : OK');process.exit(fails?1:0);
});
