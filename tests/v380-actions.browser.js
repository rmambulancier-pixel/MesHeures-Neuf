#!/usr/bin/env node
/*
 * V38.0.0 : saisie sans ouvrir l'application (app-v38-actions.js). Application réelle (Chromium), horloge pilotée.
 * Le journal Android est simulé par un pont de test (mêmes méthodes que LegacyWebViewActivity : actionsLire,
 * actionsAcquitter, actionsAjouter) ; la logique Android elle-même est testée dans la JVM
 * (tests/android/ProgrammationAndroidTest.java, WidgetAndroidTest.java).
 * 0 = OK, 1 = échec, 2 = Playwright indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const K='2026-11-07',ms=s=>new Date(s.replace(' ','T')+':00').getTime();
const db=days=>({s:R1.s,days,periods:[],per:{start:'2026-10-19',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
const service=()=>({[K]:{t:'T',deb:'08:00',p:[],running:true,startEpoch:ms(K+' 08:00')}});
/* journal : null = sans pont Android (navigateur) ; sinon lignes du journal Android au lancement */
async function ouvrir(b,quand,base,journal,W){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W||412,height:915},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.install({time:new Date(quand.replace(' ','T')+':00')});
  await pg.addInitScript(([d,j])=>{try{
    if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));if(j!==null)localStorage.setItem('__journal',j);sessionStorage.setItem('s','1')}
    if(j!==null){const lire=()=>localStorage.getItem('__journal')||'',ecrire=v=>localStorage.setItem('__journal',v);window.__acq=[];
      window.MesHeuresAndroid={actionsLire:lire,actionsAcquitter:l=>{window.__acq.push(l);const s=new Set(String(l).split('\n'));ecrire(lire().split('\n').filter(x=>x&&!s.has(x)).join('\n'))},
        actionsAjouter:(k,t)=>ecrire((lire()?lire()+'\n':'')+k+'|'+t+'|'+Date.now())}}
  }catch(e){}},[base,journal]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForFunction(()=>window.MHActions&&window.MH30Live&&typeof cd==='function');
  await pg.clock.runFor(1500);
  return {ctx,pg,errs};
}
const jour=(pg,k)=>pg.evaluate(k=>{const d=DB.days[k];return d?{t:d.t,deb:d.deb,fin:d.fin||null,p:JSON.stringify(d.p||[]),running:!!d.running,tte:cd(k).tte,prog:d.prog?d.prog.etat+'/'+(d.prog.cloture||''):null}:null},k||K);
const barre=pg=>pg.evaluate(()=>{const e=[...document.querySelectorAll('.mh38a')].find(x=>x.offsetParent!==null)||document.querySelector('.mh38a');
  return e?{cache:e.hidden,pause:e.dataset.pause,texte:e.innerText.replace(/\s+/g,' ').trim(),nb:document.querySelectorAll('.mh38a').length}:null});
const journal=pg=>pg.evaluate(()=>window.MesHeuresAndroid?window.MesHeuresAndroid.actionsLire():localStorage.getItem('mh_actions_v1')||'');

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  try{
    console.log('1. Dans l’application (sans Android) : « Pause » puis « Reprendre »');
    {const {ctx,pg,errs}=await ouvrir(b,K+' 12:03',db(service()),null);
      const a=await jour(pg),b0=await barre(pg);
      ok(b0&&!b0.cache&&/Pause/.test(b0.texte)&&b0.pause==='0','service en cours : bouton « Pause » sous le bouton du service ('+(b0&&b0.texte)+')');
      await pg.evaluate(()=>MHActions.pause());await pg.clock.runFor(300);
      const b1=await barre(pg),j1=await jour(pg);
      ok(b1.pause==='1'&&/En pause depuis 12:03/.test(b1.texte)&&/Reprendre/.test(b1.texte),'12:03 : « En pause depuis 12:03 », bouton « Reprendre »');
      const l1=(await journal(pg)).split('|');
      ok(j1.p===a.p&&j1.running&&l1.length===3&&l1[0]===K&&l1[1]==='P'&&Math.floor(l1[2]/60000)===ms(K+' 12:03')/60000,'pause ouverte : journée inchangée (une pause sans fin n’existe pas), une ligne au journal');
      ok(!(await pg.evaluate(()=>MHActions.pause())),'second « Pause » : refusé');
      await pg.clock.fastForward('00:30:00');await pg.clock.runFor(300);
      const t0=(await jour(pg)).tte;
      await pg.evaluate(()=>MHActions.reprendre());await pg.clock.runFor(300);
      const j2=await jour(pg),b2=await barre(pg);
      ok(j2.p==='[{"d":"12:03","f":"12:33"}]'&&j2.running&&j2.tte===t0-30,'12:33, « Reprendre » : pause 12:03–12:33 écrite dans la journée, TTE − 30 min ('+t0+' → '+j2.tte+')');
      ok((await journal(pg))===''&&b2.pause==='0'&&/Repris : pause 12:03–12:33/.test(b2.texte),'journal vide ; rappel « Repris : pause 12:03–12:33 »');
      await pg.evaluate(()=>{MHActions.pause()});await pg.clock.fastForward('00:00:20');await pg.evaluate(()=>MHActions.reprendre());await pg.clock.runFor(300);
      ok((await jour(pg)).p==='[{"d":"12:03","f":"12:33"}]'&&(await journal(pg))==='','pause commencée et finie dans la même minute : rien d’écrit, journal vidé');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Notification : pause 12:03 → 12:33 et fin de service 17:50, application ouverte à 18:30');
    {const J=[K+'|P|'+ms(K+' 12:03'),K+'|R|'+ms(K+' 12:33'),K+'|F|'+ms(K+' 17:50')].join('\n');
      const {ctx,pg,errs}=await ouvrir(b,K+' 18:30',db(service()),J);
      const j=await jour(pg),acq=await pg.evaluate(()=>window.__acq.join('\n').split('\n').filter(Boolean).sort());
      ok(j.p==='[{"d":"12:03","f":"12:33"}]'&&j.fin==='17:50'&&!j.running,'journée : pause 12:03–12:33, fin 17:50, service arrêté');
      ok(j.tte===9*60+50-30,'TTE = 08:00 → 17:50 moins 30 min de pause : '+j.tte+' min');
      ok(acq.length===3&&(await journal(pg))==='','les trois lignes sont acquittées, journal vide');
      ok(Object.keys(await pg.evaluate(()=>DB.days)).length===1,'aucune autre journée créée ou modifiée');
      await pg.reload();await pg.waitForFunction(()=>window.MHActions&&typeof cd==='function');await pg.clock.runFor(1500);
      const j2=await jour(pg);
      ok(j2.p===j.p&&j2.fin==='17:50','application relancée : rien appliqué deux fois');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('3. Service programmé 08:00 → 20:00, fin demandée à 17:50, application ouverte à 21:00');
    {const d={[K]:{t:'REPOS',p:[],prog:{deb:'08:00',fin:'20:00',type:'T',etat:'programme',source:{type:'manuel'}}}};
      const {ctx,pg,errs}=await ouvrir(b,K+' 21:00',db(d),K+'|F|'+ms(K+' 17:50'));
      const j=await jour(pg);
      ok(j.deb==='08:00'&&j.fin==='17:50'&&!j.running&&j.prog==='cloture/manuelle','la fin demandée (17:50) prime sur la clôture automatique de 20:00 ('+j.fin+', '+j.prog+')');
      ok((await journal(pg))==='','ligne acquittée');ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('4. Pause ouverte depuis la notification, application ouverte pendant la pause');
    {const {ctx,pg,errs}=await ouvrir(b,K+' 12:10',db(service()),K+'|P|'+ms(K+' 12:03'));
      const j=await jour(pg),br=await barre(pg);
      ok(j.p==='[]'&&j.running&&(await journal(pg))===K+'|P|'+ms(K+' 12:03'),'journée inchangée, ligne gardée au journal (non acquittée)');
      ok(br.pause==='1'&&/En pause depuis 12:03/.test(br.texte),'l’application affiche « En pause depuis 12:03 »');
      await pg.clock.fastForward('00:20:00');await pg.evaluate(()=>MH30Live.stop());await pg.clock.runFor(400);
      const j2=await jour(pg);
      ok(j2.fin==='12:30'&&j2.p==='[{"d":"12:03","f":"12:30"}]'&&(await journal(pg))==='','service arrêté dans l’application pendant la pause : pause fermée à la fin du service (12:03–12:30)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('5. Journal sans service correspondant, lignes illisibles');
    {const {ctx,pg,errs}=await ouvrir(b,K+' 18:30',db({}),'2026-11-06|P|'+ms('2026-11-06 12:00')+'\n2026-11-06|R|'+ms('2026-11-06 12:30')+'\nn’importe quoi\n2026-13-40|P|5');
      const r5=await pg.evaluate(()=>({j:JSON.stringify(DB.days['2026-11-06']||null),n:Object.keys(DB.days).length}));
      ok(r5.j==='null'&&(await journal(pg)).split('\n').filter(l=>/^2026-11-06/.test(l)).length===0,'service inconnu de l’application : aucune journée créée, lignes retirées ('+r5.j+' ; journal « '+(await journal(pg))+' »)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('6. Affichage à 360, 412 et 448 px');
    for(const W of [360,412,448]){const {ctx,pg,errs}=await ouvrir(b,K+' 12:10',db(service()),K+'|P|'+ms(K+' 12:03'),W);
      const m=await pg.evaluate(()=>{const e=[...document.querySelectorAll('.mh38a')].find(x=>x.offsetParent!==null);if(!e)return null;
        const bt=e.querySelector('button').getBoundingClientRect(),r=e.getBoundingClientRect();return {h:Math.round(bt.height),droite:Math.round(r.right),large:document.documentElement.scrollWidth}});
      ok(m&&m.h>=44&&m.droite<=W&&m.large<=W&&!errs.length,W+' px : bouton de '+(m&&m.h)+' px, aucun débordement');await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (actions hors application) : OK');process.exit(fails?1:0);
})();
