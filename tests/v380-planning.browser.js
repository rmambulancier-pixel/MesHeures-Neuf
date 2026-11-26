#!/usr/bin/env node
/*
 * V38.0.0 (chantier 3) : le planning qui travaille pour toi. Application réelle (Chromium), horloge figée au 01/11/2026 10h.
 * Planning prévu validé (fictif) du 02/11 au 15/11 : Samu, Condom, Jour 7h, Repos. Services programmés à la main pour
 * provoquer les alertes (repos de 11 h, amplitude) ; semaine qui peut dépasser 48 h.
 * Vérifie : services programmables (avec horaires seulement), programmation en une fois après confirmation (refus : rien),
 * alertes, aucune autre journée modifiée, carte sous le calendrier, 360 / 412 / 448 px sans débordement.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
/* 02/11 (lun.) → 15/11 (dim.) */
const LAB=['Samu','Samu','Jour 7h','Jour 7h','Jour 7h','Condo m','Repos', 'Jour 7h','Jour 7h','Jour 7h','Samu','Jour 7h','Repos','Repos'];
function creerFiche(labels){const P=MHPlanning,st=P.store(),add=(k,n)=>new Date(Date.parse(k+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
  const p=P.creer({importeLe:'2026-10-30T09:00:00Z',source:{nom:'planning-fictif.pdf',mime:'application/pdf',taille:1000,sha256:'e5'.repeat(32)},periode:{debut:'2026-11-02',fin:add('2026-11-02',labels.length-1),origine:'ocr'},
    salarie:{nom:'DUPONT Jean',ligne:2,confirme:true},ligne:{ligne:2,nomLu:'DUPONT Jean',nomConf:95,cellules:labels.map((x,i)=>({colonne:i,texte:x,conf:95,couleur:'#1f7a3d'}))},
    ocr:{moteur:'tesseract.js',statut:'complet'},origine:{importId:null,sourceSha256:'e5'.repeat(32),page:1,tableId:0,orientation:{exif:1,rotation180:false}}});
  return st.enregistrer(Object.assign(p,{id:'pl-e5e5e5e5e5e5-t0-2026-11-02'})).id}
async function ouvrir(b,W){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W,height:900},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/planning-source|Failed to load resource/.test(m.text()))errs.push(m.text())});
  pg.__rep=[];pg.on('dialog',d=>{const a=pg.__rep.shift();a===false?d.dismiss():d.accept()});
  await pg.clock.setFixedTime(new Date('2026-11-01T10:00:00'));
  await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
    {s:R1.s,days:{},periods:[],per:{start:'2026-10-19',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(1800);
  await pg.evaluate(creerFiche,LAB);
  return {ctx,pg,errs};
}
const prevu=async pg=>{await pg.evaluate(()=>{document.querySelector('#s-mois [data-k="seg-prevu"]').click()});await pg.waitForTimeout(250);
  await pg.evaluate(()=>{MHPrevu.onglet&&MHPrevu.onglet('planning')});await pg.waitForTimeout(250)};
/* dialogue de l'application (MHDialogue) : bouton d'action ou d'annulation */
const repondre=async(pg,oui)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.waitForTimeout(300);return t};

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Services programmables et programmation en une fois');
    {const {ctx,pg,errs}=await ouvrir(b,412);await prevu(pg);
      const l=await pg.evaluate(()=>MHPlanningAvenir.programmables().map(x=>[x.k,x.libelle,x.o.deb,x.o.fin]));
      ok(JSON.stringify(l)===JSON.stringify([['2026-11-02','Samu','08:00','20:00'],['2026-11-03','Samu','08:00','20:00'],['2026-11-07','Condom','08:00','20:00'],['2026-11-12','Samu','08:00','20:00']]),
        'programmables : Samu 02, 03, 12/11 et Condom 07/11 (08:00 → 20:00) ; « Jour 7h » sans horaires exclu : '+JSON.stringify(l));
      const carte=await pg.evaluate(()=>{const c=document.querySelector('#s-prevu [data-k="planning-avenir"]'),cal=document.querySelector('#s-prevu [data-k="calendrier"]');
        return c?{apres:cal&&cal.nextElementSibling===c,bouton:(c.querySelector('[data-k="programmer-tout"]')||{}).textContent||''}:null});
      ok(carte&&carte.apres&&/Programmer les 4 services prévus/.test(carte.bouton),'carte sous le calendrier, bouton « '+(carte&&carte.bouton)+' »');
      const avant=await pg.evaluate(()=>JSON.stringify(DB.days));
      const p1=pg.evaluate(()=>MHPlanningAvenir.programmerTout());const t1=await repondre(pg,false);const r1=await p1;
      ok(/Samu 08:00 → 20:00/.test(t1)&&/Condom/.test(t1)&&/4 services/.test(t1),'fenêtre de confirmation : la liste des services');
      ok(r1.annule&&await pg.evaluate(()=>JSON.stringify(DB.days))===avant,'confirmation refusée : rien programmé, journées inchangées');
      const p2=pg.evaluate(()=>MHPlanningAvenir.programmerTout());await repondre(pg,true);const r2=await p2;
      const progs=await pg.evaluate(()=>Object.keys(DB.days).sort().filter(k=>DB.days[k].prog).map(k=>[k,DB.days[k].prog.deb,DB.days[k].prog.fin,DB.days[k].prog.source.type,DB.days[k].prog.etat]));
      ok(r2.ok===4&&!r2.echecs.length&&progs.length===4&&progs.every(p=>p[1]==='08:00'&&p[2]==='20:00'&&p[3]==='prevu'&&p[4]==='programme'),'confirmée : 4 services programmés 08:00 → 20:00, source « prévu » : '+JSON.stringify(progs));
      const autres=await pg.evaluate(a=>{const A=JSON.parse(a),D=DB.days;return Object.keys(D).filter(k=>!D[k].prog&&JSON.stringify(D[k])!==JSON.stringify(A[k]))},avant);
      ok(!autres.length,'aucune autre journée créée ou modifiée '+autres.join(','));
      ok(await pg.evaluate(()=>MHPlanningAvenir.programmables().length===0&&!!document.querySelector('#s-prevu [data-k="rien-a-programmer"]')&&/4 services programmés/.test(document.querySelector('#s-prevu [data-k="resultat"]').textContent)),
        'après : plus rien à programmer, « 4 services programmés » affiché');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Alertes avant les services');
    {const {ctx,pg,errs}=await ouvrir(b,412);await prevu(pg);
      const a0=await pg.evaluate(()=>MHPlanningAvenir.alertes().map(x=>x.code+' '+x.niveau+' '+x.k));
      ok(a0.length===1&&a0[0]==='SEMAINE w 2026-11-02','planning seul : semaine du 02/11 peut dépasser 48 h (3 × 7 h + 2 Samu + 1 Condom de 12 h, TTE non indiqué), rien d’autre : '+JSON.stringify(a0));
      /* 11/11 (Jour 7h prévu) : service programmé 06:00 → 22:00, veille de la Samu du 12/11 à 08:00 */
      await pg.evaluate(()=>MHProgrammation.programmer('2026-11-11',{deb:'06:00',fin:'22:00'}));
      const a=await pg.evaluate(()=>MHPlanningAvenir.alertes());
      const rep=a.find(x=>x.code==='REPOS'),amp=a.find(x=>x.code==='AMPLITUDE');
      ok(rep&&rep.k==='2026-11-12'&&rep.niveau==='b'&&/10h00 de repos/.test(rep.texte)&&/moins de 11h00/.test(rep.texte),'repos (après une amplitude > 12 h : rouge) : '+(rep&&rep.texte));
      ok(amp&&amp.k==='2026-11-11'&&amp.niveau==='b'&&/amplitude 16h00/.test(amp.texte)&&/14h00/.test(amp.texte),'amplitude : '+(amp&&amp.texte));
      const s2=a.find(x=>x.code==='SEMAINE'&&x.k==='2026-11-09');
      ok(s2&&s2.niveau==='w'&&/jusqu’à/.test(s2.texte),'semaine du 09/11 : '+(s2&&s2.texte));
      await pg.waitForTimeout(200);
      const li=await pg.evaluate(()=>[...document.querySelectorAll('#s-prevu [data-k="planning-avenir"] li')].map(l=>l.dataset.niveau+' '+l.textContent));
      ok(li.length===a.length&&li.some(x=>/^b 🔴/.test(x)),'alertes affichées dans la carte ('+li.length+')');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('3. 360 / 412 / 448 px');
    for(const W of [360,412,448]){const {ctx,pg,errs}=await ouvrir(b,W);await prevu(pg);
      const o=await pg.evaluate(()=>{const c=document.querySelector('#s-prevu [data-k="planning-avenir"]');if(!c)return 'absente';const out=[];
        if(document.documentElement.scrollWidth>innerWidth+1)out.push('page');[...c.querySelectorAll('*')].forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)out.push(e.tagName)});
        const btn=c.querySelector('button');return {out,h:btn?btn.getBoundingClientRect().height:0}});
      ok(o!=='absente'&&!o.out.length&&o.h>=44&&!errs.length,W+' px : carte sans débordement, bouton de '+(o&&o.h)+' px');await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (planning : programmation et alertes) : OK');process.exit(fails?1:0);
});
