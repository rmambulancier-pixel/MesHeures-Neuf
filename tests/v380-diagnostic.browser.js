#!/usr/bin/env node
/*
 * V38.0.0 : fichier de diagnostic. Application réelle (Chromium), pont Android simulé (export de fichier, état Android).
 * Vérifie : erreurs JavaScript, promesses rejetées, console.error, ressource absente enregistrées avec l'écran ; incident
 * répété compté ; 200 entrées au plus ; signalement daté ; contrôles de cohérence (anomalies semées) ; rapport anonyme
 * sans nom, sans montant, sans journées ; rapport avec données (nom retiré) après confirmation ; export par le pont
 * Android, et en téléchargement sans Android ; carte de Réglages (journal, vider) à 360 / 412 / 448 px.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const VERSION=fs.readFileSync(path.join(__dirname,'..','version.properties'),'utf8').match(/^VERSION=(.+)$/m)[1].trim();/* V39 : version lue, plus en dur */
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
/* anomalies semées (journées fictives) */
const DAYS=Object.assign({},R2.days,{
  '2026-10-20':{t:'T',deb:'08:00',fin:'16:00',p:[{d:'17:00',f:'17:30'}]},                 /* pause hors service */
  '2026-10-21':{t:'T',deb:'08:00',fin:'16:00',p:[{d:'12:00',f:'12:40'},{d:'12:30',f:'13:00'}]}, /* pauses qui se chevauchent */
  '2026-10-22':{t:'T',deb:'09:00',fin:'09:00',p:[]},                                       /* début = fin */
  '2026-10-02':{t:'T',deb:'07:00',fin:null,running:true,startEpoch:1,p:[]},                /* resté « en cours » */
  '2026-10-23':{t:'T',deb:'25:00',p:[]}                                                    /* heure invalide */
});
const S=Object.assign({},R2.s,{nom:'Jean DUPONT'});
async function ouvrir(b,W,android){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W,height:900},deviceScaleFactor:1,isMobile:true,hasTouch:true,acceptDownloads:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.setFixedTime(new Date('2026-10-24T10:00:00'));
  await pg.addInitScript(([db,android])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}
    if(android){window.__F=[];let cur=null;
      window.MesHeuresAndroid={beginFileExport:(n,m)=>{cur={n,m,t:''};return true},appendFileExportChunk:c=>{cur.t+=c},finishFileExport:()=>{window.__F.push(cur);cur=null;return true},
        diagnosticAndroid:()=>JSON.stringify({sdk:37,android:'17',police:1.15,notifications:true,alarmeExacte:true,economieBatterie:'economiseur inactif, optimisation active',widgets:'Service 1, Semaine et paie 0',journal:'1700000000000|erreur|MesHeuresWidget|refreshAll : NullPointerException'}),
        journalNatifVider:()=>{window.__vide=true}}}},
    [{s:db0().s,days:db0().days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[{mois:'2026-10',net:2621.44,brut:3062.98,_ocrDebug:[{text:'Jean DUPONT 799 ROUTE'}]}],romi:{},cmp:{}},android]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2200);
  return {ctx,pg,errs};
}
function db0(){return {s:S,days:DAYS}}
const dialogue=async(pg,champs,oui=true)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  for(const [n,v] of Object.entries(champs||{}))await pg.locator('[data-k="mh-dialogue"] [name="'+n+'"]').fill(v);
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.waitForTimeout(300);return t};

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Journal des incidents');
    {const {ctx,pg}=await ouvrir(b,412,true);
      await pg.evaluate(()=>tab('paie'));await pg.waitForTimeout(200);
      await pg.evaluate(()=>{/* erreur non rattrapée (horloge simulée de Playwright : un setTimeout qui lève passe par console.error, d'où un script) */const x=document.createElement('script');x.textContent='throw new Error("panne test")';document.head.appendChild(x);Promise.reject(new Error('rejet test'));console.error('erreur répétée');console.error('erreur répétée');
        const i=document.createElement('img');i.src='./absent-test.png';document.body.appendChild(i)});
      await pg.waitForTimeout(600);
      const j=await pg.evaluate(()=>MHJournal.lire());
      const t=s=>j.find(e=>e.message.includes(s));
      ok(t('panne test')&&t('panne test').niveau==='erreur'&&t('panne test').source==='javascript'&&t('panne test').ecran==='s-paie','erreur JavaScript enregistrée avec l’écran (s-paie)');
      ok(t('rejet test')&&t('rejet test').source==='promesse','promesse rejetée enregistrée');
      ok(t('erreur répétée')&&t('erreur répétée').n===2,'même incident répété : une entrée, compté 2 fois');
      ok(t('absent-test.png')&&t('absent-test.png').source==='ressource','ressource non chargée enregistrée');
      await pg.evaluate(()=>{for(let i=0;i<230;i++)MHJournal.ajouter('alerte','test','n°'+i,'')});
      ok(await pg.evaluate(()=>MHJournal.lire().length)===200&&await pg.evaluate(()=>MHJournal.lire()[199].message==='n°229'),'200 entrées au plus, les plus anciennes partent');
      await pg.evaluate(()=>MHJournal.vider());
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(700);
      await pg.locator('#s-reg [data-k="signaler"]').click();await dialogue(pg,{t:'le widget n’a pas bougé à 14h'});await pg.waitForSelector('[data-k="mh-dialogue"]');await dialogue(pg,{});
      const sg=await pg.evaluate(()=>MHJournal.lire().find(e=>e.niveau==='signalement'));
      ok(sg&&sg.message==='le widget n’a pas bougé à 14h'&&sg.t===new Date('2026-10-24T10:00:00').getTime(),'signalement daté : « '+(sg&&sg.message)+' »');
      await ctx.close()}

    console.log('2. Contrôles de cohérence');
    {const {ctx,pg}=await ouvrir(b,412,true);
      const c=await pg.evaluate(()=>MHDiagnostic.controles());
      const a=(d,code,re)=>c.some(x=>x.date===d&&x.code===code&&re.test(x.texte));
      ok(a('2026-10-20','PAUSE',/hors du service/),'pause hors du service');
      ok(a('2026-10-21','PAUSE',/se chevauchent/),'pauses qui se chevauchent');
      ok(a('2026-10-22','DUREE',/identiques/),'début et fin identiques');
      ok(a('2026-10-02','EN_COURS',/en cours/),'service resté « en cours »');
      ok(a('2026-10-23','HEURE',/invalide/),'heure invalide');
      const ref=await pg.evaluate(()=>{const R=Object.keys(DB.days).filter(k=>!['2026-10-20','2026-10-21','2026-10-22','2026-10-02','2026-10-23'].includes(k));return MHDiagnostic.controles().filter(x=>x.date&&R.includes(x.date))});
      ok(ref.length===0,'relevé de référence (journées réelles) : aucune fausse alerte '+JSON.stringify(ref.slice(0,3)));
      /* rapport réel du 26/11/2026 : réglage « minimum 4h30 », service de 14:45 à 16:10 (1h25) → TTE 4h30 : normal */
      const mini=await pg.evaluate(()=>{const inv=()=>{try{MH30DataEngine.invalidate('test')}catch(e){}};DB.s.min=true;DB.days['2026-10-26']={t:'T',deb:'14:45',fin:'16:10',p:[]};inv();const r=cd('2026-10-26'),c=MHDiagnostic.controles().filter(x=>x.date==='2026-10-26');
        DB.s.min=false;inv();const c2=MHDiagnostic.controles().filter(x=>x.date==='2026-10-26');delete DB.days['2026-10-26'];inv();return {tte:r.tte,amp:r.amp,c,c2}});
      ok(mini.tte===270&&mini.amp===85&&!mini.c.length&&!mini.c2.length,'minimum 4h30 : service de 1h25 compté 4h30, aucune alerte « TTE supérieur à l’amplitude »');
      await ctx.close()}

    console.log('3. Rapport anonyme et rapport avec données');
    {const {ctx,pg}=await ouvrir(b,412,true);
      await pg.evaluate(()=>{console.error('incident avant export')});
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(700);
      await pg.locator('#s-reg [data-k="exporter"]').click();await pg.waitForTimeout(600);
      const f=await pg.evaluate(()=>window.__F[0]);
      ok(f&&/^MesHeures-diagnostic-2026-10-24-1000\.json$/.test(f.n)&&f.m==='application/json','export par le pont Android : '+(f&&f.n));
      const r=JSON.parse(f.t);
      ok(r.format==='MesHeures Diagnostic'&&r.donneesPersonnelles===false&&r.application.version===VERSION&&r.application.cache,'en-tête : format, version '+r.application.version+', cache '+r.application.cache);
      ok(r.android&&r.android.etat.sdk===37&&/NullPointerException/.test(r.android.etat.journal)&&r.android.pont.includes('beginFileExport'),'état Android et journal Android inclus');
      ok(r.journal.some(e=>e.message==='incident avant export'&&e.quand)&&r.controles.length>=5&&r.resume.controles===r.controles.length,'journal et contrôles inclus ('+r.resume.incidents+' erreur(s), '+r.resume.controles+' contrôle(s))');
      ok(r.modules.MHWidget&&r.modules.MHDiagnostic&&Object.keys(r.stockage).includes('mesheures_v3')&&typeof r.stockage.mesheures_v3==='number','versions des modules ; stockage : tailles seulement');
      ok(!f.t.includes('DUPONT')&&!f.t.includes('2621')&&!f.t.includes('3062')&&!/Cents"/.test(f.t)&&!r.donnees&&!f.t.includes('"days"'),'anonyme : ni nom, ni montant, ni journées');
      await pg.locator('#s-reg [data-k="exporter-donnees"]').click();const tx=await dialogue(pg,{},false);await pg.waitForTimeout(300);
      ok(/sans ton nom/.test(tx)&&await pg.evaluate(()=>window.__F.length)===1,'avec données : fenêtre d’explication ; Annuler : rien exporté');
      await pg.locator('#s-reg [data-k="exporter-donnees"]').click();await dialogue(pg,{});await pg.waitForTimeout(600);
      const g=await pg.evaluate(()=>window.__F[1]),r2=JSON.parse(g.t);
      ok(/-donnees\.json$/.test(g.n)&&r2.donneesPersonnelles===true&&r2.donnees.DB.s.nom==='(retiré)'&&Object.keys(r2.donnees.DB.days).length===Object.keys(await pg.evaluate(()=>DB.days)).length,'avec données : journées et réglages, nom retiré');
      ok(!g.t.includes('DUPONT')&&!g.t.includes('799 ROUTE')&&r2.donnees.DB.bulletins[0].net===2621.44,'texte OCR des bulletins retiré (adresse), valeurs lues conservées');
      ok(await pg.evaluate(()=>JSON.stringify(DB.s.nom))==='"Jean DUPONT"','données de l’application inchangées');
      await ctx.close()}

    console.log('4. Sans Android : téléchargement');
    {const {ctx,pg}=await ouvrir(b,412,false);await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(700);
      const [d]=await Promise.all([pg.waitForEvent('download'),pg.locator('#s-reg [data-k="exporter"]').click()]);
      const r=JSON.parse(fs.readFileSync(await d.path(),'utf8'));
      ok(/^MesHeures-diagnostic-.*\.json$/.test(d.suggestedFilename())&&r.android===null&&r.format==='MesHeures Diagnostic','fichier téléchargé : '+d.suggestedFilename());
      await ctx.close()}

    console.log('5. Carte de Réglages');
    for(const W of [360,412,448]){const {ctx,pg,errs}=await ouvrir(b,W,true);
      await pg.evaluate(()=>{console.warn('alerte de test')});await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(700);
      await pg.locator('#s-reg [data-k="voir"]').click();await pg.waitForTimeout(200);
      const o=await pg.evaluate(()=>{const c=document.querySelector('#s-reg [data-k="diagnostic"]'),out=[];if(document.documentElement.scrollWidth>innerWidth+1)out.push('page');
        c.querySelectorAll('*').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)out.push(e.tagName)});
        return {out,j:c.querySelectorAll('[data-k="journal"] li').length,ctl:c.querySelectorAll('[data-k="controles"] li').length,h:Math.min(...[...c.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height))}});
      ok(!o.out.length&&o.j>=1&&o.ctl>=5&&o.h>=44,W+' px : journal ('+o.j+') et contrôles ('+o.ctl+') affichés, boutons ≥ 44 px, sans débordement');
      if(W===412){await pg.locator('#s-reg [data-k="vider"]').click();await dialogue(pg,{});
        ok(await pg.evaluate(()=>MHJournal.lire().length===0&&window.__vide===true),'vider : journal de l’application et journal Android effacés')}
      ok(!errs.length,'aucune erreur non prévue '+errs.join(' | '));await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (diagnostic) : OK');process.exit(fails?1:0);
});
