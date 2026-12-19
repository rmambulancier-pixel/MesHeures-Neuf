#!/usr/bin/env node
/*
 * V40.1.3 · audit de « Fin du relevé prévue » (Accueil), après un cas signalé le 19/12/2026 : écart inexpliqué entre « net
 * à ce jour » et « fin du relevé prévue », service du jour en cours, congés avant la fin du relevé. Journées et horaires
 * inventés (aucune donnée réelle) ; réglages de la copie anonymisée.
 *  1. l'écart vient du salaire de base mensuel (151h40 payées pour 140h00 normales) : montant exact, affiché ;
 *  2. le reste du service en cours est ajouté une seule fois, en HS selon la quatorzaine ;
 *  3. congés saisis : aucun jour ajouté ; aucun service prévu : rien d'ajouté ; service programmé sur un jour libre : sa durée ;
 *  4. sans fin programmée : rien d'inventé, hypothèse affichée ;
 *  5. écarts constatés : une journée n'est jamais dans deux natures ; les « HS non expliquées » sont calculées après
 *     retrait de toutes les natures.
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
const d2=k=>new Date(k+'T12:00:00Z');
const add=(k,n)=>{const d=d2(k);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
function jours(variante){
  const days={};
  for(const k of Object.keys(FX.days))if(k<'2026-11-30')days[k]=FX.days[k];
  for(let i=0;i<14;i++)days[add('2026-11-30',i)]=i%7===6?{t:'REPOS'}:{t:'T',deb:'06:00',fin:'18:15',p:[]};   /* Q1 : 12 × 12h15 = 147h */
  for(let i=0;i<5;i++)days[add('2026-12-14',i)]={t:'T',deb:'05:30',fin:'18:25',p:[]};                     /* 14 → 18/12 : 5 × 12h55 = 64h35 */
  const deb=new Date('2026-12-19T07:10:00+01:00').getTime();
  days['2026-12-19']={t:'T',deb:'07:10',p:[],running:true,startEpoch:deb,prog:variante.prog===false?undefined:{etat:'demarre',deb:'07:10',fin:'15:00',type:'T'}};
  if(variante.cp)for(let i=0;i<7;i++)days[add('2026-12-21',i)]={t:'CP'};
  if(variante.programme)days['2026-12-20']={prog:{etat:'programme',deb:'07:00',fin:'12:00',type:'T'}};
  return days;
}
async function ouvrir(b,variante){
  const db={s:FX.s,days:jours(variante),periods:[],per:{start:'2026-11-30',nb:2},bul:{},romi:{},cmp:{},bulletins:FX.bulletins};
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.install({time:new Date('2026-12-19T13:12:00+01:00')});
  await pg.addInitScript(db=>{if(!localStorage.getItem('mesheures_v3'))localStorage.setItem('mesheures_v3',JSON.stringify(db))},db);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(()=>window.MHPaieBulletin&&window.MHAccueil38,null,{timeout:20000});await pg.clock.runFor(1500);
  return {ctx,pg,errs};
}
const E=pg=>pg.evaluate(()=>{const R=calcPer('2026-11-30',2),E=MHPaieBulletin.estimations('2026-11-30',2,new Date());
  return {E,Q:R.Q.map(q=>({seuil:q.seuil,h25:q.h25,h50:q.h50})),G:R.G,expl:MHPaieBulletin.explication(E)}});
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Service 7 h 10 → 15 h 00 programmé, en cours à 13 h 12, congés non saisis');
    {const {ctx,pg,errs}=await ouvrir(b,{});
      const r=await E(pg),D=r.E.detail,P=D.projection;
      ok(r.Q[1].seuil===70*60+37&&r.Q[1].h25===37&&r.Q[1].h50===0,'quatorzaine 14/12 → 27/12 à 13 h 12 : 70h37, HS 25 % 0h37, HS 50 % 0h00');
      ok(r.G.nor===140*60&&D.baseMensuelleMin===9100&&D.base.min===700,'heures normales faites 140h00 (2 × 70h) ; bulletin : 151h40 (35 h × 52 / 12) ; complément 11h40');
      const tx=await pg.evaluate(()=>{const S=DB.s;return {T:S.taux,net:S.net,anc:calcAnc(S.emb,'2026-12-27').pct}});
      const attendu=Math.round(700/60*tx.T*(1+tx.anc/100)*tx.net*100)/100;
      ok(Math.abs(D.base.net-attendu)<0.02,'complément de base : 11h40 × '+tx.T+' € × (1 + '+tx.anc+' % ancienneté) × '+tx.net+' = '+attendu+' € net (calculé '+D.base.net+')');
      ok(P.enCours&&P.enCours.min===108&&P.enCours.fin==='15:00','reste du service en cours : 13 h 12 → 15 h 00 = 1h48, compté une fois');
      ok(r.E.fin.h25===r.G.h25+108&&P.h25===108&&P.h50===0,'HS projetées : quatorzaine 70h37 + 1h48 = 72h25 : HS 25 % 2h25 (+1h48), HS 50 % 0h00');
      ok(P.jours===0&&P.prevus.length===0,'aucune journée future ajoutée (21 → 27/12 : rien de programmé ni prévu)');
      const somme=Math.round((D.base.net+P.net)*100)/100,ecart=Math.round((r.E.fin.net-r.E.aCeJour.net)*100)/100;
      ok(Math.abs(somme-ecart)<0.011,'fin − à ce jour = complément de base + heures à venir ('+D.base.net+' + '+P.net+' = '+ecart+' €)');
      const hs=Math.round(108/60*tx.T*1.25*(1+tx.anc/100)*tx.net*100)/100;
      ok(Math.abs(P.net-hs)<0.02,'heures à venir : 1h48 × '+tx.T+' € × 1,25 × ancienneté × coefficient = '+hs+' € net');
      const t=await pg.evaluate(()=>{tab('home');MH31.renderHome();const el=document.querySelector('#s-home [data-k="ma-paie"]');return el?el.innerText:''});
      /* l'Accueil suit le relevé courant connu (ici sans ROMI1 : découpage par défaut) ; seules les lignes sont vérifiées */
      ok(/de salaire de base mensuel : 151h40 payées au bulletin pour \d+h\d\d normales faites/.test(t)&&/service en cours compté jusqu’à 15:00 \(\+1h48, sans pause\)/.test(t)&&/aucun service prévu d’ici le/.test(t)&&/d’heures à venir \(HS 25 % \+1h48\)/.test(t),
        'Accueil : écart expliqué ligne par ligne');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Congés saisis du 21 au 27/12 et service programmé le 20/12 (journée libre)');
    {const {ctx,pg,errs}=await ouvrir(b,{cp:true,programme:true});
      const avant=await pg.evaluate(()=>JSON.stringify(DB.days));
      const r=await E(pg),P=r.E.detail.projection;
      ok(P.jours===1&&P.prevus[0].date==='2026-12-20'&&P.prevus[0].min===300&&P.prevus[0].src==='programme','service programmé du 20/12 : 07:00 → 12:00, 5h00 ajoutées (auparavant « sans durée », 0)');
      ok(!P.prevus.some(x=>x.date>='2026-12-21'),'jours de congé saisis : jamais comptés comme travaillés');
      ok(await pg.evaluate(a=>JSON.stringify(DB.days)===a,avant),'aucune journée modifiée par le calcul');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('3. Service en cours sans fin programmée');
    {const {ctx,pg,errs}=await ouvrir(b,{prog:false});
      const r=await E(pg),P=r.E.detail.projection;
      ok(P.enCours&&P.enCours.min===0&&P.enCours.fin===null&&P.h25===0,'fin inconnue : rien d’ajouté au-delà de maintenant (pas de fin inventée)');
      ok(r.expl.some(x=>/service en cours compté jusqu’à maintenant : fin non programmée/.test(x)),'hypothèse affichée : « compté jusqu’à maintenant »');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('4. Écarts constatés : séparation des natures (relevé du 21/09 au 18/10, bulletin d’octobre abaissé de 10 h de HS 25 % pour créer un reste)');
    {const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
      const C=FX.clotures,romi={};[C.aoutRectifie,C.septembre,C.novembre].forEach(d=>{romi[d.periodStart+'_'+d.periodEnd]={data:d}});
      const bul=JSON.parse(JSON.stringify(FX.bulletins));const oct=bul.find(x=>x.mois==='2026-10');oct.hs25H=Number(oct.hs25H)-10;
      await pg.addInitScript(([db,romi])=>{if(sessionStorage.getItem('s'))return;sessionStorage.setItem('s','1');localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mh_romi_master_v35',JSON.stringify(romi))},
        [{s:FX.s,days:FX.days,periods:[],per:{start:'2026-11-30',nb:2},bul:{},romi:{},cmp:{},bulletins:bul},romi]);
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForFunction(()=>window.MHAnomaliesEmployeur&&window.MHClotureJours,null,{timeout:20000});
      await pg.evaluate(F=>{[F.details.aoutRectifie,F.details.septembre,F.details.novembre].forEach(MHClotureJours.garderDetail);MHRomiJournalier.stock.enregistrer(F.decompteOctobre)},FX);
      await pg.reload();await pg.waitForTimeout(2500);
      const r=await pg.evaluate(()=>{const A=MHAnomaliesEmployeur.analyser(),out=[];
        A.releves.forEach(R=>{const c=A.constats.filter(x=>x.periode.debut===R.debut&&x.periode.fin===R.fin);
          const par=t=>c.find(x=>x.type===t);const pa=par('pauses_deduites'),ho=par('horaires'),res=par('ecarts'),ab=par('jours_absents');
          const jp=pa?pa.jours:[],jh=ho?ho.jours:[];
          let recalc=null;
          if(res&&res.heures!=null&&R.decompte!==undefined){
            const S=DB.s,N=S.base*120,PL=S.pl*60,nb=Math.round(((new Date(R.fin)-new Date(R.debut))/864e5+1)/14);
            const Q=calcPer(R.debut,nb).Q.map(q=>({start:q.start,seuil:q.seuil}));
            const ret=(k,m)=>{const q=Q.find(q=>k>=q.start&&k<=addD(q.start,13));if(q)q.seuil-=m};
            (ab?ab.jours:[]).forEach(k=>ret(k,cd(k).seuil||0));
            c.filter(x=>Array.isArray(x.lignes)).forEach(x=>x.lignes.forEach(l=>ret(l.date,l.min)));
            const h=Q.reduce((t,q)=>{t.h25+=Math.min(Math.max(q.seuil-N,0),PL);t.h50+=Math.max(q.seuil-N-PL,0);return t},{h25:0,h50:0});
            recalc={h25:h.h25,h50:h.h50};
          }
          out.push({R:R.debut+'_'+R.fin,inter:jp.filter(k=>jh.includes(k)),natures:c.filter(x=>x.niveau==='ecart').map(x=>x.type+' '+x.euros),res:res?{heures:res.heures,euros:res.euros,detail:res.detail}:null,recalc})});
        return out});
      const oc=r.find(x=>x.R==='2026-09-21_2026-10-18');
      ok(r.every(x=>x.inter.length===0),'aucune journée à la fois en « pauses déduites » et en « horaires différents » ('+r.length+' relevés)');
      ok(oc&&oc.res&&oc.res.euros>0,'relevé 21/09 → 18/10 : reste « HS non expliquées » créé ('+(oc&&oc.res&&oc.res.euros)+' €) à côté de '+(oc&&oc.natures.join(', ')));
      const b25=Math.round((Number(oct.hs25H))*60);
      ok(oc&&/HS 25 % \+10h00 et HS 50 % 0h00/.test(oc.res.detail)&&oc.natures.includes('horaires 66.6'),'les HS non expliquées valent exactement les 10h00 retirées du bulletin ; « horaires différents » reste à 66,60 € : aucune heure comptée deux fois (« '+(oc&&oc.res.detail)+' »)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V40.1.3 (projection de fin de relevé, écarts par nature) : OK');process.exit(fails?1:0);
});
