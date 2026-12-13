#!/usr/bin/env node
/*
 * V38.0.0 : Contrôle du mois (app-v38-controle.js). Application réelle (Chromium), relevé 21/09 → 18/10/2026.
 * Données : journées de référence (tests/fixtures/ref-2026-09-21.json), bulletin d'octobre et décompte ROMI1 FICTIFS,
 * construits depuis le moteur de l'application avec des écarts connus (aucun chiffre attendu écrit en dur).
 * 0 = OK, 1 = échec, 2 = Playwright indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const DEB='2026-09-21',FIN='2026-10-18',JOUR='2026-10-03';
async function ouvrir(b,W,db){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.setFixedTime(new Date('2026-11-03T10:00:00'));
  await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},db);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForFunction(()=>window.MHControle&&window.MHRomiJournalier&&typeof calcPer==='function');await pg.waitForTimeout(600);
  return {ctx,pg,errs};
}
const base=()=>({s:R2.s,days:JSON.parse(JSON.stringify(R2.days)),periods:[],per:{start:DEB,nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
/* bulletin et décompte fictifs, dérivés du moteur : HS 25 % payées 50 min de moins, 1 panier IR de moins, taux 14.02 ;
   décompte ROMI1 = journées saisies, sauf le 03/10 qui finit 90 min plus tôt */
const semer=(pg,o)=>pg.evaluate(([DEB,FIN,JOUR,o])=>{
  /* V39.5.0 : bulletin fictif cohérent avec son hNorm 151,67 h : brut « comme le bulletin » (base mensuelle) */
  const G=calcPer(DEB,2).G,B=window.MHPaieBulletin?MHPaieBulletin.brut(G):brutOf(G),m=t=>{const [h,x]=t.split(':').map(Number);return h*60+x};
  if(o.bulletin)DB.bulletins=[{mois:mhQuatorzaine.payMonth(DEB),brut:Math.round(B.tot*100)/100,net:Math.round(B.netEst*100)/100,hNorm:151.67,hs25H:(G.h25-50)/60,hs50H:G.h50/60,habH:G.hab/60,irN:G.ir-1,iruN:G.iru,taux:14.02}];
  if(o.decompte){const jours=[];let tte=0;
    for(let k=DEB;k<=FIN;k=addD(k,1)){const d=DB.days[k];if(!d||(d.t!=='T'&&d.t!=='NUIT')||!d.deb||!d.fin)continue;
      const p=(d.p||[])[0],fin=m(d.fin)-(k===JOUR?90:0),pz=p?m(p.f)-m(p.d):0,t=fin-m(d.deb)-pz;tte+=t;
      jours.push({date:k,act:'AC',deb:m(d.deb),fin,repDeb:p?m(p.d):null,repFin:p?m(p.f):null,amp:fin-m(d.deb),tte:t,prim:1554,semaine:1})}
    localStorage.setItem('mh_romi_jours_v1',JSON.stringify({[DEB+'_'+FIN]:{version:'1.0.0',debut:DEB,fin:FIN,nom:'Jean DUPONT',total:{amp:0,tte},semaines:[],jours,resume:{},luLe:'2026-11-03T09:00:00Z'}}))}
  save();mhRefresh('test');tab('paie');MHControle.rendre();
  return {h25:G.h25,h50:G.h50,ir:G.ir,tte:G.tte,taux:DB.s.taux,jour:JSON.stringify(DB.days[JOUR]),tteJour:cd(JOUR).tte};
},[DEB,FIN,JOUR,o]);
const carte=pg=>pg.evaluate(()=>{const c=document.querySelector('#s-paie [data-k="controle"]');if(!c)return null;
  const L={};c.querySelectorAll('tr[data-cle]').forEach(r=>{L[r.dataset.cle]={s:r.dataset.s,t:r.innerText.replace(/\s+/g,' ').trim()}});
  return {niveau:c.dataset.niveau,texte:c.innerText,L,taux:!!c.querySelector('[data-k="taux-appliquer"]'),
    jours:[...c.querySelectorAll('.mh38c-j')].map(j=>({date:j.dataset.date,reprendre:!!j.querySelector('[data-k="jour-reprendre"]'),retablir:!!j.querySelector('[data-k="jour-retablir"]')})),
    /* V39.5.0 : la carte « Paie de <mois> » (maquette) vient juste au-dessus du Contrôle du mois */
    premier:(e=>e&&e.dataset.k==='paie-simple'?e.nextElementSibling.id:e&&e.id)(document.querySelector('#s-paie .nav').nextElementSibling)}});
const repondre=async(pg,oui)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.waitForTimeout(400);return t};

srv.listen(0,async()=>{
  let b;try{b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  try{
    console.log('1. Sans bulletin ni ROMI1 : rien à comparer, rien de supposé');
    {const {ctx,pg,errs}=await ouvrir(b,412,base());await semer(pg,{});const c=await carte(pg);
      ok(c&&c.premier==='mh38Controle'&&/Relevé 21\/09 → 18\/10/.test(c.texte),'carte « Contrôle du mois » en tête de l’écran Paie, relevé 21/09 → 18/10');
      ok(c.niveau==='nc'&&/Rien à comparer/.test(c.texte)&&Object.values(c.L).every(l=>l.s==='nc')&&!c.taux&&!c.jours.length,'aucune source : « Rien à comparer », toutes les lignes non comparables, aucune action');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Bulletin et décompte ROMI1 : écarts, euros, taux, journée');
    {const {ctx,pg,errs}=await ouvrir(b,412,base());const ref=await semer(pg,{bulletin:true,decompte:true});let c=await carte(pg);
      const a=await pg.evaluate(()=>MHControle.analyser());const L=Object.fromEntries(a.lignes.map(l=>[l.cle,l]));
      ok(a.periode.debut===DEB&&a.periode.fin===FIN&&c.niveau==='ecart','relevé du contrôle = relevé de l’écran Paie ; verdict « écart »');
      ok(L.hs25.statut==='ecart'&&L.hs25.ecart===50&&L.hs25.mh===ref.h25,'HS 25 % : MesHeures − bulletin = + 50 min (écart semé)');
      ok(Math.abs(L.hs25.euros-Math.round(50/60*14.02*1.25*100)/100)<0.005,'HS 25 % : écart chiffré au taux du bulletin (14,02 × 1,25) : '+L.hs25.euros+' €');
      ok(L.hs50.statut==='ok'&&L.hab.statut==='ok'&&L.iru.statut==='ok'&&L.brut.statut==='ok'&&L.net.statut==='ok','HS 50 %, habillage, IRU, brut, net : concordants');
      /* V39.0.2 : paniers et habillage comptés par le bulletin sur sa propre base : écart indicatif, ni compté ni chiffré */
      ok(L.ir.statut==='info'&&L.ir.ecart===1&&L.ir.euros===null,'paniers IR : + 1, indicatif (ni écart, ni euros)');
      ok(a.ecarts===2&&/indicatif/.test(c.texte)&&/sa propre base/.test(c.texte),'écarts comptés : HS 25 % et TTE seulement ; mention « indicatif » et explication des bases ('+a.ecarts+')');
      ok(L.tte.statut==='ecart'&&L.tte.ecart===90&&L.tte.source==='ROMI1','TTE : MesHeures − ROMI1 = + 90 min');
      ok(Math.abs(a.totalEuros-L.hs25.euros)<0.005&&/MesHeures compte .* de plus que le bulletin/.test(c.texte),'total des écarts chiffrés = somme des lignes ('+a.totalEuros+' €), formulé sans désigner de responsable');
      ok(!/doit|dû|erreur de l.employeur|te vole/i.test(c.texte)&&/ne dit pas qui a raison/.test(c.texte),'aucune attribution de cause');
      ok(a.taux.ecart&&a.taux.bulletin===14.02&&a.taux.reglages===ref.taux&&c.taux,'taux horaire : bulletin 14,02 ≠ Réglages '+ref.taux+' : proposition affichée');
      ok(c.jours.length===1&&c.jours[0].date===JOUR&&c.jours[0].reprendre,'une journée diffère du ROMI1 (03/10) : « Reprendre le ROMI1 » proposé');

      console.log('3. Taux horaire : jamais changé sans confirmation');
      await pg.locator('[data-k="taux-appliquer"]').click();let t=await repondre(pg,false);
      ok(/14,02/.test(t)&&/toutes les estimations/.test(t)&&await pg.evaluate(()=>DB.s.taux)===ref.taux,'refus : taux des Réglages inchangé ('+ref.taux+'), conséquence expliquée');
      await pg.locator('[data-k="taux-appliquer"]').click();await repondre(pg,true);c=await carte(pg);
      const s2=await pg.evaluate(()=>({taux:DB.s.taux,avant:DB.s.tauxAvant,disque:JSON.parse(localStorage.getItem('mesheures_v3')).s.taux}));
      ok(s2.taux===14.02&&s2.disque===14.02&&s2.avant.taux===ref.taux&&!c.taux,'accord : taux 14,02 enregistré, ancien taux conservé (tauxAvant), proposition retirée');

      console.log('4. Journée : reprise de l’horaire du ROMI1, confirmée et réversible');
      await pg.locator('[data-k="jour-reprendre"]').click();t=await repondre(pg,false);
      ok(/Ta saisie/.test(t)&&/ROMI1/.test(t)&&await pg.evaluate(k=>JSON.stringify(DB.days[k]),JOUR)===ref.jour,'refus : journée inchangée ; la fenêtre montre la saisie et l’horaire du ROMI1');
      const autres=await pg.evaluate(k=>JSON.stringify(Object.fromEntries(Object.entries(DB.days).filter(([d])=>d!==k))),JOUR);
      await pg.locator('[data-k="jour-reprendre"]').click();await repondre(pg,true);c=await carte(pg);
      const j=await pg.evaluate(k=>({d:DB.days[k],tte:cd(k).tte,h:MHControle.horaireRomi(k),autres:JSON.stringify(Object.fromEntries(Object.entries(DB.days).filter(([d])=>d!==k)))}),JOUR);
      ok(j.d.deb===j.h.deb&&j.d.fin===j.h.fin&&j.tte===ref.tteJour-90&&j.tte===j.h.tte,'accord : horaire du ROMI1 repris ('+j.d.deb+' → '+j.d.fin+'), TTE du jour = TTE du ROMI1');
      ok(JSON.stringify({t:j.d.avantRomi.t,deb:j.d.avantRomi.deb,fin:j.d.avantRomi.fin})===JSON.stringify({t:JSON.parse(ref.jour).t,deb:JSON.parse(ref.jour).deb,fin:JSON.parse(ref.jour).fin})&&j.autres===autres,'saisie d’origine conservée ; aucune autre journée modifiée');
      ok(c.L.tte.s==='ok'&&c.jours.length===1&&c.jours[0].retablir&&!c.jours[0].reprendre,'TTE du relevé concordant ; la journée propose « Rétablir ma saisie »');
      await pg.locator('[data-k="jour-retablir"]').click();await repondre(pg,true);c=await carte(pg);
      ok(await pg.evaluate(k=>JSON.stringify(DB.days[k]),JOUR)===ref.jour&&c.L.tte.s==='ecart','rétablir : journée identique à la saisie d’origine, écart de TTE de nouveau signalé');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('5. Affichage à 360, 412 et 448 px');
    for(const W of [360,412,448]){const {ctx,pg,errs}=await ouvrir(b,W,base());await semer(pg,{bulletin:true,decompte:true});
      const o=await pg.evaluate(()=>{const c=document.querySelector('[data-k="controle"]'),out=[];if(document.documentElement.scrollWidth>innerWidth+1)out.push('page');
        c.querySelectorAll('*').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)out.push(e.tagName)});
        return {out,boutons:[...c.querySelectorAll('button')].map(x=>Math.round(x.getBoundingClientRect().height))}});
      ok(!o.out.length&&o.boutons.every(h=>h>=40)&&!errs.length,W+' px : aucun débordement, boutons d’au moins 40 px ('+o.boutons.join(', ')+')'+(o.out.length?' : '+o.out.slice(0,3).join(', '):''));
      await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (Contrôle du mois) : OK');process.exit(fails?1:0);
});
