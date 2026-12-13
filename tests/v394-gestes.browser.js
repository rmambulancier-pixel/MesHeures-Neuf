#!/usr/bin/env node
/*
 * V39.4.0 : glisser entre les onglets et geste Retour (Chromium, données fictives Jean DUPONT, 12/12/2026).
 * Glissement horizontal = onglet voisin dans l'ordre de la barre du bas ; pas depuis un champ, la barre de date, un bord,
 * une fenêtre ouverte, ni pour un geste vertical. Barre de date de Saisie : le glissement change de jour.
 * MHGestes.retour() (appelé par Android) : écran précédent hors Accueil ; MHGestes.avisQuitter() : avis visible.
 * La fermeture elle-même (deuxième geste) est testée dans la JVM (tests/android/DialogueAndroidTest.java).
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
function jours(){
  const d={};for(let x=new Date('2026-11-16T12:00:00');x<=new Date('2026-12-11T12:00:00');x.setDate(x.getDate()+1)){const k=x.toISOString().slice(0,10),w=x.getDay();
    d[k]=w===0||w===6?{t:'REPOS',p:[]}:{t:'T',deb:'07:00',fin:'16:00',p:[{d:'12:00',f:'12:30'}],panier:'EXT',mealV:3}}
  return d;
}
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.install({time:new Date('2026-12-12T15:00:00')});
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
      {s:R2.s,days:jours(),periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(3000);
    await pg.evaluate(()=>{window.__gl=(sel,x0,y0,x1,y1)=>{const el=typeof sel==='string'?document.querySelector(sel):sel;
      const t0=new Touch({identifier:1,target:el,clientX:x0,clientY:y0}),t1=new Touch({identifier:1,target:el,clientX:x1,clientY:y1});
      el.dispatchEvent(new TouchEvent('touchstart',{touches:[t0],targetTouches:[t0],changedTouches:[t0],bubbles:true}));
      el.dispatchEvent(new TouchEvent('touchend',{touches:[],targetTouches:[],changedTouches:[t1],bubbles:true}));
      return window.curTab}});
    const gl=(sel,x0,y0,x1,y1)=>pg.evaluate(([s,a,b2,c,d])=>window.__gl(s,a,b2,c,d),[sel,x0,y0,x1,y1]);
    const onglet=()=>pg.evaluate(()=>window.curTab);
    const section=()=>pg.evaluate(()=>'#s-'+window.curTab);

    ok(await pg.evaluate(()=>!!window.MHGestes&&MHGestes.version==='1.0.0'),'module MHGestes chargé');
    ok(await onglet()==='home','démarrage sur l’Accueil');
    const suite=[];
    for(let i=0;i<5;i++){await gl(await section(),300,400,140,410);suite.push(await onglet())}
    ok(suite.join(',')==='jour,mois,paie,analyse,analyse','glisser vers la gauche : Saisie, Planning, Paie, Analyse, puis rien au-delà ('+suite.join(',')+')');
    const r=[];for(let i=0;i<5;i++){await gl(await section(),120,400,300,405);r.push(await onglet())}
    ok(r.join(',')==='paie,mois,jour,home,home','glisser vers la droite : Paie, Planning, Saisie, Accueil, puis rien avant ('+r.join(',')+')');
    ok(await pg.evaluate(()=>document.getElementById('mhV30Nav').querySelector('[aria-current="page"]').getAttribute('data-nav-tab'))==='home','barre du bas à jour après glissement');

    await gl('#s-home',300,300,280,520);
    ok(await onglet()==='home','geste vertical (défilement) : pas de changement d’onglet');
    await gl('#s-home',300,400,250,400);
    ok(await onglet()==='home','glissement trop court (50 px) : rien');
    await gl('#s-home',395,400,200,400);
    ok(await onglet()==='home','départ au bord droit (geste système) : rien');
    await gl('#s-home',20,400,200,400);
    ok(await onglet()==='home','départ au bord gauche (geste Retour du système) : rien');

    /* Saisie : barre de date = jour suivant / précédent ; champ = rien */
    await pg.evaluate(()=>tab('jour'));
    const d0=await pg.evaluate(()=>curDate);
    await gl('#s-jour .nav .lbl',120,60,300,62);
    const d1=await pg.evaluate(()=>curDate);
    ok(await onglet()==='jour'&&d1!==d0,'Saisie, barre de date : le glissement vers la droite passe au jour précédent ('+d0+' → '+d1+'), pas d’onglet');
    const inp=await pg.evaluate(()=>{const i=document.querySelector('#s-jour input');return i?'#s-jour input':null});
    if(inp){await gl(inp,300,400,120,400);ok(await onglet()==='jour'&&await pg.evaluate(()=>curDate)===d1,'glisser depuis un champ : ni jour ni onglet changés')}
    await gl('#s-jour',300,700,120,700);
    ok(await onglet()==='mois'&&await pg.evaluate(()=>curDate)===d1,'Saisie, hors barre de date : onglet suivant (Planning), jour inchangé');

    await pg.evaluate(()=>tab('mois'));const m0=await pg.evaluate(()=>curMonth);
    await gl('#s-mois .nav .lbl',120,60,300,62);
    ok(await onglet()==='mois'&&await pg.evaluate(()=>curMonth)!==m0,'Planning, barre du mois : le glissement change de mois, pas d’onglet');
    /* Prévu fait partie de Planning */
    await pg.evaluate(()=>tab('prevu'));await gl('#s-prevu',300,700,120,700);
    ok(await onglet()==='paie','depuis Prévu (Planning) : onglet suivant = Paie');

    /* fenêtre ouverte : pas de glissement */
    await pg.evaluate(()=>{window.__o=MHDialogue.ouvert;try{MHDialogue.ouvert=()=>true}catch(e){}});
    const forcé=await pg.evaluate(()=>MHDialogue.ouvert());
    if(forcé){await gl('#s-paie',300,700,120,700);ok(await onglet()==='paie','fenêtre ouverte : pas de changement d’onglet')}
    await pg.evaluate(()=>{try{MHDialogue.ouvert=window.__o}catch(e){}});

    /* geste Retour Android */
    ok(await pg.evaluate(()=>MHGestes.retour())===true&&await onglet()!=='paie','Retour hors Accueil : écran précédent ('+await onglet()+')');
    await pg.evaluate(()=>tab('home'));
    ok(await pg.evaluate(()=>MHGestes.retour())===false&&await onglet()==='home','Retour sur l’Accueil : rien côté web (Android propose la fermeture)');
    ok(await pg.evaluate(()=>MHGestes.avisQuitter())===true,'avis de fermeture affiché');
    const av=await pg.evaluate(()=>{const a=document.getElementById('mh394Avis');return {t:a.textContent,on:a.classList.contains('on'),role:a.getAttribute('role')}});
    ok(av.t==='Glisse encore pour quitter MesHeures'&&av.on&&av.role==='status','avis « Glisse encore pour quitter MesHeures », annoncé (role=status)');
    await pg.clock.runFor(2700);
    ok(await pg.evaluate(()=>!document.getElementById('mh394Avis').classList.contains('on')),'avis retiré après 2,5 s');

    const tests=await pg.evaluate(()=>{const d=MHGestes._test.decider;return [d(200,400,100,400,100,412),d(200,400,280,400,100,412),d(200,400,100,400,900,412),d(200,400,100,470,100,412)]});
    ok(tests.join(',')==='1,-1,0,0','décision : gauche = suivant, droite = précédent, trop lent ou trop en biais = rien');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.4.0 (gestes) : OK');process.exit(fails?1:0);
});
