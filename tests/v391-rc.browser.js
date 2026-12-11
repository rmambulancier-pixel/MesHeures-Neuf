#!/usr/bin/env node
/*
 * V39.1.0 : suivi des HS converties en repos compensateur (RC), relevés ROMI1 fictifs (Jean DUPONT).
 *  - relevé A (27/07 → 23/08) : 125 % 32 h dont 15 payées, 17 converties ; 150 % 21h50 converties ; RC crédité 53,99 h
 *    = 17 × 1,25 + 21,83 × 1,5 (majorations comprises) : conforme ;
 *  - relevé B (24/08 → 20/09) : 150 % 10,42 h éligibles, rien de payé ni de ligne « convertie » (déduite) ; RC crédité
 *    10,42 h au lieu de 15,63 h : écart (majoration de 50 % non créditée) ;
 *  - relevé C (21/09 → 18/10) : tout payé, aucune conversion.
 * Carte Paie (groupe Bulletin et ROMI1), Vérifications, Dossier (constats sur confirmation, mis à jour, non retirés),
 * texte de cadre neutre (plus d'« irrégulier sans demande écrite »).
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
const rec=(s,e,d)=>({schema:'romi1/1',engine:'35.0.0',method:'pdf',fileName:'ROMI1-fictif-'+s+'.pdf',savedAt:'2026-10-20T10:00:00Z',data:Object.assign({periodStart:s,periodEnd:e,ttePeriodH:150,presenceDays:16,hsPeriodH:30},d)});
const ROMI={
  '2026-07-27_2026-08-23':rec('2026-07-27','2026-08-23',{hs125EligibleH:32,hs125PaidH:15,hs125ToRcH:17,hs150EligibleH:21.83,hs150PaidH:null,hs150ToRcH:21.83,rcPreviousH:104.52,rcAcquiredH:53.99,rcTakenH:null,rcBalanceH:158.52}),
  '2026-08-24_2026-09-20':rec('2026-08-24','2026-09-20',{hs125EligibleH:16,hs125PaidH:16,hs125ToRcH:null,hs150EligibleH:10.42,hs150PaidH:0,hs150ToRcH:null,rcPreviousH:158.52,rcAcquiredH:10.42,rcTakenH:null,rcBalanceH:168.94}),
  '2026-09-21_2026-10-18':rec('2026-09-21','2026-10-18',{hs125EligibleH:16,hs125PaidH:16,hs125ToRcH:0,hs150EligibleH:4,hs150PaidH:4,hs150ToRcH:0,rcPreviousH:168.94,rcAcquiredH:0,rcTakenH:7,rcBalanceH:161.94})};
async function ouvrir(b,romi){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.install({time:new Date('2026-10-25T10:00:00')});
  const s=Object.assign(JSON.parse(JSON.stringify(R2.s)),{nom:'Jean DUPONT',taux:14.02});
  await pg.addInitScript(([db,romi])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));if(romi)localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi));
    localStorage.setItem('mh39_groupes',JSON.stringify({'paie.bulletin':true}));sessionStorage.setItem('s','1')}}catch(e){}},
    [{s,days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[{mois:'2026-08',taux:13.5},{mois:'2026-10',taux:14.02}],romi:{},cmp:{},constats:[]},romi]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(2500);
  return {ctx,pg,errs};
}
const repondre=async(pg,oui)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.clock.runFor(400);return t};

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Sans ROMI1');
    {const {ctx,pg}=await ouvrir(b,null);await pg.evaluate(()=>tab('paie'));await pg.clock.runFor(400);
      const e=await pg.evaluate(()=>document.querySelector('#mhRcSuivi [data-k="etat"]').dataset.etat);
      ok(e==='vide','aucun relevé : la carte explique quoi importer');await ctx.close()}

    console.log('2. Trois relevés');
    {const {ctx,pg,errs}=await ouvrir(b,ROMI);await pg.evaluate(()=>tab('paie'));await pg.clock.runFor(500);
      const r=await pg.evaluate(()=>{const l=MHConversionsRC.releves(),b=MHConversionsRC.bilan(),c=document.getElementById('mhRcSuivi');
        return {l:l.map(x=>({d:x.debut,c125:x.h125.converties,c150:x.h150.converties,ded:x.h150.deduite,att:x.rc.attendu,ecart:x.rc.ecart,es:x.rc.ecartSolde,v:x.valeur,t:x.taux&&x.taux.source,s:x.statut})),
          b:{h125:b.h125,h150:b.h150,avec:b.avecConversion,ecarts:b.ecarts,valeur:b.valeur,solde:b.solde},groupe:!!c.closest('details[data-groupe="bulletin"]'),txt:c.innerText,
          lignes:[...c.querySelectorAll('tr[data-releve]')].map(t=>t.dataset.s)}});
      const [A,B,C]=r.l;
      ok(A.c125===17&&A.c150===21.83&&A.att===54&&Math.abs(A.ecart)<=0.05&&A.s==='conversion','relevé A : 17h00 + 21h50 converties, RC attendu 54h00 (majorations comprises), crédité 53,99 h : conforme');
      ok(A.t==='bulletin de août 2026'&&A.v===Math.round((17*1.25+21.83*1.5)*13.5*100)/100,'relevé A : valeur au taux du bulletin d’août (13,50 €) : '+A.v+' €');
      ok(B.c150===10.42&&B.ded&&B.att===15.63&&B.ecart===-5.21&&B.s==='ecart','relevé B : 10h25 déduites (éligibles − payées), RC crédité 10,42 h pour 15,63 h : écart');
      ok(B.t==='bulletin de août 2026','relevé B (fin en septembre, pas de bulletin) : taux du bulletin précédent (août)');
      ok(C.c125===0&&C.c150===0&&C.s==='aucune'&&C.es===0,'relevé C : tout payé, solde enchaîné (168,94 − 7 = 161,94)');
      ok(r.b.h125===17&&r.b.h150===32.25&&r.b.avec===2&&r.b.ecarts===1&&r.b.solde.h===161.94&&r.b.solde.valeur===Math.round(161.94*14.02*100)/100,'bilan : 49h15 converties sur 2 relevés, 1 écart, solde 161,94 h');
      ok(r.groupe,'carte rangée dans Paie, groupe « Bulletin et ROMI1 »');
      ok(/49h15 d’HS converties sur 2 relevés/.test(r.txt)&&/s’ils avaient été payés/.test(r.txt)&&/1 relevé où le RC crédité ne correspond pas/.test(r.txt)&&r.lignes.join()==='conversion,ecart,aucune','carte : résumé, alerte, trois lignes');
      ok(/accord-cadre du 4 mai 2000 \(art\. 3\.2\)/.test(r.txt)&&/accord du 16 juin 2016/.test(r.txt)&&!/n’est régulier|n'est régulier/.test(r.txt),'cadre rappelé sans conclure (2000 : demande écrite ; 2016 : accord d’entreprise ou employeur sans opposition du CSE)');
      const v=await pg.evaluate(()=>MHVerifications.collecter().filter(x=>/^RC\|/.test(x.cle)).map(x=>x.titre+' | '+x.quand));
      ok(v.length===1&&/Repos compensateur crédité incomplet \| ROMI1 24\/08 → 20\/09/.test(v[0]),'Vérifications : relevé B « à vérifier »');
      /* Dossier */
      await pg.locator('#mhRcSuivi [data-k="dossier"]').click();let t=await repondre(pg,false);
      ok(/2 relevés ROMI1/.test(t)&&await pg.evaluate(()=>DB.constats.filter(c=>/^RC-/.test(c.id)).length)===0,'Annuler : aucun constat RC');
      await pg.locator('#mhRcSuivi [data-k="dossier"]').click();await repondre(pg,true);
      let c=await pg.evaluate(()=>DB.constats.filter(c=>/^RC-/.test(c.id)).map(c=>({id:c.id,n:c.niveau,m:c.calcul_montant_du,j:c.jour_concerne,r:c.regle_violie})));
      ok(c.length===2&&c[0].id==='RC-2026-07-27_2026-08-23'&&c[0].n==='a_verifier'&&c[0].m===0&&c[1].id==='RC-2026-08-24_2026-09-20'&&c[1].n==='critique'&&Math.abs(c[1].m-5.21*13.5)<0.011,
        'Ajouter : 2 constats (A à vérifier, non chiffré ; B critique, '+c[1].m+' € = 5,21 h × 13,50 €)');
      ok(await pg.evaluate(()=>!!document.querySelector('#mhRcSuivi [data-k="dossier-ok"]')&&MHConversionsRC.aEnregistrer().length===0),'carte : « présents dans le Dossier », plus rien à ajouter');
      const d=await pg.evaluate(()=>MHDossier.data().constats.filter(c=>/^RC-/.test(c.id)).map(c=>c.jour+' '+c.niveau+' '+c.montant));
      ok(d.length===2,'Dossier probatoire, section Constats : '+d.join(' ; '));
      /* relevé B corrigé par l'employeur : constat mis à jour, pas dupliqué */
      await pg.evaluate(()=>{const a=JSON.parse(localStorage.getItem('mh_romi_master_v35'));a['2026-08-24_2026-09-20'].data.rcAcquiredH=15.63;a['2026-08-24_2026-09-20'].data.rcBalanceH=174.15;
        localStorage.setItem('mh_romi_master_v35',JSON.stringify(a));document.dispatchEvent(new CustomEvent('mh:romi1-saved'))});await pg.clock.runFor(400);
      ok(await pg.evaluate(()=>MHConversionsRC.aEnregistrer().map(c=>c.id).join())==='RC-2026-08-24_2026-09-20','relevé B corrigé : un constat à mettre à jour');
      await pg.locator('#mhRcSuivi [data-k="dossier"]').click();await repondre(pg,true);
      c=await pg.evaluate(()=>DB.constats.filter(c=>c.id==='RC-2026-08-24_2026-09-20').map(c=>c.niveau+' '+c.calcul_montant_du+' '+!!c.date_maj));
      ok(c.length===1&&c[0]==='a_verifier 0 true','mise à jour : un seul constat B, à vérifier, non chiffré, date de mise à jour');
      /* les contrôles quotidiens ne retirent pas ces constats */
      await pg.reload();await pg.clock.runFor(2500);
      ok(await pg.evaluate(()=>DB.constats.filter(c=>/^RC-/.test(c.id)).length)===2,'après redémarrage (nettoyage des constats quotidiens) : constats RC conservés');
      const jours=await pg.evaluate(()=>JSON.stringify(DB.days)===JSON.stringify(JSON.parse(localStorage.getItem('mesheures_v3')).days)&&Object.keys(DB.days).length);
      ok(jours===Object.keys(R2.days).length,'journées intactes');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}

    console.log('3. Assistant ROMI1 : cadre neutre');
    {const {ctx,pg}=await ouvrir(b,ROMI);
      const t=await pg.evaluate(()=>{const s=[...document.scripts].map(x=>x.src).filter(x=>/app-parser|romi-reconciliation/.test(x));return s.length});
      const src=await pg.evaluate(async()=>(await Promise.all(['./scripts/app-parser.js','./scripts/app-v35-7-romi-reconciliation.js'].map(u=>fetch(u).then(r=>r.text())))).join('\n'));
      ok(t>=2&&!/n'est régulier que sur demande écrite|nécessite une demande écrite du salarié/.test(src)&&/MHConversionsRC\.CADRE_TXT/.test(src),'plus d’affirmation « irrégulier sans demande écrite » : texte de cadre commun');
      await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V39.1.0 (repos compensateur) : OK');process.exit(fails?1:0);
});
