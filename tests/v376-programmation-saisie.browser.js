#!/usr/bin/env node
/*
 * V37.6.0-E — Démarrage automatique d'un service programmé PAR LA SAISIE HABITUELLE (application réelle, Chromium, horloge contrôlée).
 *
 * Défauts reproduits sur V37.6.0-D (16/10/2026) :
 *  1. Le parcours naturel « Travail » puis « Début 07:00 » sur un jour futur écrivait une journée RÉELLE (deb sans running) :
 *     la carte « Service programmé » disparaissait et le service ne démarrait jamais.
 *  2. Le jour même (06:30 → début 07:00), la carte n'apparaissait pas : impossible de programmer.
 *  3. Après une mise en veille (horloge murale qui avance, minuteries JavaScript suspendues), rien ne relançait le rapprochement :
 *     le service n'était pas démarré au réveil tant que la page ne repassait pas par « visibilitychange ».
 *
 * Usage : NODE_PATH=… node tests/v376-programmation-saisie.browser.js · 0 = OK, 1 = échec, 2 = Playwright/Chromium indisponible.
 * Ce test N'EST PAS une validation Android : arrière-plan réel, écran éteint, Doze et redémarrage sont à vérifier sur le Pixel.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const J='2026-10-17',VEILLE='2026-10-16';
let b,port;
async function ouvrir(heure,days){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.clock.install({time:new Date(heure)});
  await pg.addInitScript(d=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));sessionStorage.setItem('s','1')}}catch(e){}},
    {s:R1.s,days:days||{},periods:[],per:{start:'2026-10-12',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
  await pg.goto(`http://127.0.0.1:${port}/index.html`);await pg.clock.runFor(1500);
  pg.errs=errs;pg.ctx=ctx;return pg;
}
const jour=(pg,k)=>pg.evaluate(k=>{const d=DB.days[k]||null;return d&&JSON.parse(JSON.stringify(d))},k||J);
const tte=(pg,k)=>pg.evaluate(k=>cd(k).tte,k||J);
const kpi=async pg=>{const t=(await pg.locator('#dKpi').innerText()).replace(/\s+/g,' ');return (t.match(/(\S+) TTE/)||[])[1]};
/* V39.5.2 : le jour même, la programmation est repliée sous « Programmer un service » : on l'ouvre comme l'utilisateur */
async function ouvrirJour(pg,k){await pg.evaluate(k=>mhOpenDay(k),k||J);await pg.clock.runFor(300);await pg.evaluate(()=>{const d=document.querySelector('[data-k="programmer"]');if(d)d.open=true})}
async function choisirType(pg,lib){await pg.locator('#dType button',{hasText:new RegExp('^'+lib+'$')}).click();await pg.clock.runFor(300)}
async function saisir(pg,rang,valeur){const c=pg.locator('#dWork .g2 input[type=time]').nth(rang);await c.fill(valeur);await c.dispatchEvent('change');await pg.clock.runFor(300)}
/* aller : l'horloge avance AVEC les minuteries (application ouverte, écran allumé) ; sauter : l'horloge murale avance SANS les
   minuteries (veille du téléphone), puis 16 s d'activité au réveil (la boucle de 15 s passe au moins une fois). */
async function aller(pg,iso){const d=new Date(iso).getTime()-await pg.evaluate(()=>Date.now());if(d>0)await pg.clock.runFor(d)}
async function sauter(pg,iso){await pg.clock.setSystemTime(new Date(iso));await pg.clock.runFor(16000)}
const carte=pg=>pg.evaluate(()=>{const c=document.querySelector('[data-k="prog-carte"]');return c&&c.offsetParent!==null?c.innerText.replace(/\s+/g,' '):null});

(async()=>{
  await new Promise(r=>srv.listen(0,r));port=srv.address().port;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  try{
    console.log('1. La veille (20:00) : « Travail » puis « Début 07:00 » dans la saisie habituelle');
    {const pg=await ouvrir(VEILLE+'T20:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');
      let d=await jour(pg);
      ok(d&&d.prog&&d.prog.etat==='programme'&&d.prog.deb==='07:00'&&!d.deb&&!d.running,'la saisie d’un début futur PROGRAMME le service (aucune heure réelle écrite) : '+JSON.stringify(d&&{deb:d.deb,prog:d.prog&&d.prog.etat}));
      ok(/Programmé : 07:00/.test(await carte(pg)||''),'la carte affiche « Programmé : 07:00 »');
      ok(await pg.locator('#dWork .g2 input[type=time]').nth(0).inputValue()==='07:00','le champ Début affiche l’heure programmée');
      ok(await tte(pg)===0,'avant le début : aucune heure comptée');
      await aller(pg,J+'T06:59:30');
      d=await jour(pg);ok(!d.running,'06:59:30 : pas encore démarré');
      await aller(pg,J+'T07:00:20');d=await jour(pg);
      ok(d.running&&d.deb==='07:00'&&d.prog.etat==='demarre','07:00 : démarrage automatique (application ouverte), début 07:00');
      await aller(pg,J+'T07:01:20');await ouvrirJour(pg);
      ok(await tte(pg)===1&&await kpi(pg)==='0h01','07:01 : TTE 0h01 à l’écran ('+await kpi(pg)+')');
      ok(await pg.evaluate(()=>MH30Live.active()&&MH30Live.activeKey())===J,'compteur « En service » actif sur le 17/10');
      ok(!pg.errs.length,'aucune erreur JavaScript '+pg.errs.join(' | '));await pg.ctx.close()}

    console.log('2. Le jour même (06:30) : programmer un début à 07:00');
    {const pg=await ouvrir(J+'T06:30:00');await ouvrirJour(pg);
      ok(/Service programmé/.test(await carte(pg)||''),'la carte « Service programmé » est proposée pour aujourd’hui');
      await choisirType(pg,'Travail');await saisir(pg,0,'07:00');
      ok((await jour(pg)).prog?.etat==='programme','début 07:00 saisi à 06:30 : programmé, pas encore démarré');
      await aller(pg,J+'T07:01:20');
      ok((await jour(pg)).running&&await tte(pg)===1,'07:01 : démarré, TTE 1 min');await pg.ctx.close()}

    console.log('3. Mise en veille de nuit : horloge murale avancée, minuteries JavaScript suspendues');
    {const pg=await ouvrir(VEILLE+'T20:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');
      await sauter(pg,J+'T07:01:05');
      const d=await jour(pg);ok(d.running&&d.deb==='07:00'&&await tte(pg)===1,'au réveil (07:01) : démarré avec le début programmé, TTE 1 min ('+JSON.stringify({running:d.running,deb:d.deb})+')');
      await pg.ctx.close()}

    console.log('4. Début saisi dans le passé (07:05, début 07:00) : comportement inchangé');
    {const pg=await ouvrir(J+'T07:05:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');
      const d=await jour(pg);ok(d.deb==='07:00'&&!d.prog&&!d.running,'heure réelle enregistrée telle quelle, sans programmation ni démarrage implicite');await pg.ctx.close()}

    console.log('5. Modification puis annulation');
    {const pg=await ouvrir(VEILLE+'T20:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');await saisir(pg,0,'07:30');
      let d=await jour(pg);ok(d.prog.deb==='07:30'&&!d.deb,'début modifié 07:00 → 07:30 : une seule programmation, à 07:30');
      await sauter(pg,J+'T07:10:00');d=await jour(pg);ok(!d.running,'07:10 : pas démarré (l’ancien horaire ne déclenche rien)');
      await sauter(pg,J+'T07:31:00');d=await jour(pg);ok(d.running&&d.deb==='07:30'&&Object.keys(await pg.evaluate(()=>DB.days)).filter(k=>k===J).length===1,'07:31 : démarré à 07:30, une seule journée');
      await pg.ctx.close()}
    {const pg=await ouvrir(VEILLE+'T20:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');await saisir(pg,0,'');
      let d=await jour(pg);ok(!d.prog&&!d.deb,'début effacé : programmation annulée');
      await sauter(pg,J+'T07:02:00');d=await jour(pg);ok(!d.running&&await tte(pg)===0,'07:02 : rien n’a démarré, aucune heure');await pg.ctx.close()}

    console.log('6. Fin programmée et pause prévue');
    {const pg=await ouvrir(VEILLE+'T20:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');await saisir(pg,1,'15:00');
      await pg.locator('#dWork button',{hasText:'Ajouter une pause'}).click();await pg.clock.runFor(300);
      const pz=pg.locator('#dWork .pz input[type=time]');await pz.nth(0).fill('12:00');await pz.nth(0).dispatchEvent('change');await pg.clock.runFor(200);
      await pz.nth(1).fill('12:30');await pz.nth(1).dispatchEvent('change');await pg.clock.runFor(200);
      let d=await jour(pg);ok(d.prog.fin==='15:00'&&!d.fin&&d.p.length===1,'fin 15:00 programmée (aucune fin réelle écrite), pause prévue conservée');
      await sauter(pg,J+'T07:00:30');d=await jour(pg);ok(d.running,'07:00 : démarré');await sauter(pg,J+'T15:00:10');d=await jour(pg);
      ok(!d.running&&d.fin==='15:00'&&d.prog.etat==='cloture'&&await tte(pg)===450,'15:00 : clôture automatique, TTE 7h30 (pause déduite) : '+await tte(pg));await pg.ctx.close()}
    {const pg=await ouvrir(J+'T06:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');await sauter(pg,J+'T07:01:00');
      await ouvrirJour(pg);await saisir(pg,1,'09:00');let d=await jour(pg);ok(d.running&&d.prog.fin==='09:00','service démarré, fin future saisie (09:00) : clôture programmée, service toujours ouvert');
      await sauter(pg,J+'T09:00:10');d=await jour(pg);ok(!d.running&&d.fin==='09:00'&&await tte(pg)===120,'09:00 : clôture automatique, TTE 2h00');
      await pg.ctx.close()}
    {const pg=await ouvrir(J+'T06:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');await sauter(pg,J+'T08:00:00');
      await ouvrirJour(pg);await saisir(pg,1,'07:45');await pg.clock.runFor(16000);const d=await jour(pg);
      ok(!d.running&&d.fin==='07:45'&&d.prog.etat==='cloture'&&d.prog.cloture==='manuelle'&&await tte(pg)===45&&!(await pg.evaluate(()=>MH30Live.active())),
        'service démarré à 07:00, fin déjà passée (07:45) saisie à 08:00 : arrêt manuel, compteur arrêté, TTE 0h45');await pg.ctx.close()}
    console.log('7. Déclenchement manqué, application rouverte à 09:30');
    {const pg=await ouvrir(VEILLE+'T20:00:00');await ouvrirJour(pg);await choisirType(pg,'Travail');await saisir(pg,0,'07:00');
      await pg.clock.setSystemTime(new Date(J+'T09:30:00'));await pg.reload();await pg.clock.runFor(1500);
      const d=await jour(pg);ok(d.running&&d.deb==='07:00'&&await tte(pg)===150,'09:30 : service reconstitué depuis 07:00, TTE 2h30');
      await pg.reload();await pg.clock.runFor(1500);ok(JSON.stringify(await jour(pg))===JSON.stringify(d),'nouvelle ouverture : rien n’est rejoué (pas de doublon)');await pg.ctx.close()}

    console.log('8. Service de nuit 22:00 → 06:00 par la saisie habituelle');
    {const pg=await ouvrir(J+'T18:00:00');await ouvrirJour(pg);await choisirType(pg,'Nuit');await saisir(pg,0,'22:00');await saisir(pg,1,'06:00');
      let d=await jour(pg);ok(d.prog&&d.prog.type==='NUIT'&&d.prog.fin==='06:00','nuit programmée (type Nuit conservé)');
      await sauter(pg,J+'T22:00:10');await sauter(pg,'2026-10-18T00:30:00');d=await jour(pg);ok(d.running&&d.t==='NUIT'&&await tte(pg)===150,'00:30 : en cours, rattaché au 17/10, TTE 2h30');
      await sauter(pg,'2026-10-18T06:00:10');d=await jour(pg);ok(!d.running&&d.fin==='06:00'&&await tte(pg)===480,'06:00 : clôture, TTE 8h00');await pg.ctx.close()}

    console.log('9. Journées réelles et absences jamais touchées');
    {const pg=await ouvrir(J+'T06:00:00',{[J]:{t:'CP',p:[]},'2026-10-18':{t:'T',deb:'08:00',fin:'12:00',p:[]}});
      await ouvrirJour(pg,'2026-10-18');await saisir(pg,0,'09:00');const d=await jour(pg,'2026-10-18');
      ok(d.deb==='09:00'&&d.fin==='12:00'&&!d.prog,'journée réelle déjà saisie (08:00 → 12:00) : correction directe, aucune programmation');
      await ouvrirJour(pg,J);ok(!await pg.locator('#dWork .g2 input[type=time]').count()&&!(await carte(pg)),'congé payé : ni champ horaire ni programmation proposée');
      ok(JSON.stringify(await jour(pg,J))===JSON.stringify({t:'CP',p:[]}),'congé payé inchangé');await pg.ctx.close()}
  }finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.6.0-E (programmation par la saisie habituelle) : OK');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
