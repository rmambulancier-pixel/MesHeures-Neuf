#!/usr/bin/env node
/*
 * V39.2.0 : règles du transport sanitaire dans l'application réelle (Chromium, données fictives, 10/12/2026).
 * Carte « Règles appliquées » (Analyse), points dans Vérifications (décompte par semaine chiffré, prime dimanche),
 * « Appliquer 23,90 € » avec confirmation, réglage du plafond des pauses, pause de 15 min signalée, largeurs.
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
const T=(deb,fin,p)=>({t:'T',deb,fin,p:p||[]});
function jours(){
  const d={};['02','03','04','05','06'].forEach(j=>d['2026-11-'+j]=T('07:00','17:00'));   // 50 h la 1re semaine
  ['09','10','11'].forEach(j=>d['2026-11-'+j]=T('08:00','17:00'));                       // 27 h la 2e
  ['07','12','13','14','15'].forEach(j=>d['2026-11-'+j]={t:'REPOS'});
  d['2026-11-08']=T('08:00','16:00',[{d:'12:00',f:'12:15'}]);                             // dimanche, pause de 15 min : semaine 1 = 58 h
  return d;
}
async function ouvrir(b,W){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:W||412,height:915},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.install({time:new Date('2026-12-10T10:00:00')});
  const s=Object.assign(JSON.parse(JSON.stringify(R2.s)),{nom:'Jean DUPONT',taux:14,dimPrime:20,min:false});
  await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mh39_groupes',JSON.stringify({'reg.avances':true}));sessionStorage.setItem('s','1')}}catch(e){}},
    {s,days:jours(),periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(2500);
  return {ctx,pg,errs};
}
const repondre=async(pg,oui)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.clock.runFor(500);return t};

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    {const {ctx,pg,errs}=await ouvrir(b);
      await pg.evaluate(()=>tab('analyse'));await pg.clock.runFor(1200);
      const c=await pg.evaluate(()=>{const v=document.querySelector('#s-analyse [data-k="verifications"]'),c=document.querySelector('#s-analyse [data-k="conformite"]');
        return {apres:!!v&&v.nextElementSibling===c,resume:c&&c.querySelector('[data-k="ecarts"]')?c.querySelector('[data-k="ecarts"]').innerText:'',regles:c?c.querySelectorAll('.mh39c-l li').length:0,txt:c?c.innerText:''}});
      ok(c.apres,'Analyse : carte « Règles appliquées » juste après Vérifications');
      ok(/quatorzaine\(s\) à recalculer par semaine · environ 192,50/.test(c.resume)&&/prime dimanche sous le minimum · environ 3,90/.test(c.resume),'résumé : quatorzaine à recalculer (192,50 € : semaine 1 de 58 h) et prime dimanche (3,90 €) : '+c.resume.replace(/\s+/g,' '));
      ok(c.regles===16&&/Textes vérifiés le 10\/12\/2026/.test(c.txt),'16 règles avec leurs textes, date de vérification');
      const v=await pg.evaluate(()=>[...document.querySelectorAll('#s-analyse [data-k="verifications"] li[data-source="regles"]')].map(l=>l.innerText.replace(/\s+/g,' ')));
      ok(v.some(x=>/HS à recalculer par semaine/.test(x)&&/192,50/.test(x)&&/D3312-7/.test(x)),'Vérifications : « HS à recalculer par semaine », 192,50 €, article cité');
      ok(v.some(x=>/Prime dimanche inférieure/.test(x)&&/Appliquer 23,90/.test(x)),'Vérifications : prime dimanche avec bouton « Appliquer 23,90 € »');
      /* Appliquer : annuler puis confirmer */
      const bouton=()=>pg.locator('#s-analyse [data-k="verifications"] li[data-source="regles"] button',{hasText:'Appliquer'});
      await bouton().click();let t=await repondre(pg,false);
      ok(/20,00\s€ → 23,90\s€/.test(t)&&await pg.evaluate(()=>DB.s.dimPrime)===20,'« Garder » : prime inchangée (20 €)');
      await bouton().click();await repondre(pg,true);await pg.clock.runFor(800);
      const apres=await pg.evaluate(()=>({p:DB.s.dimPrime,stocke:JSON.parse(localStorage.getItem('mesheures_v3')).s.dimPrime,reste:MHConformite.controles().some(x=>x.code==='DIMANCHE')}));
      ok(apres.p===23.9&&apres.stocke===23.9&&!apres.reste,'« Appliquer » : 23,90 € enregistré, le point disparaît');
      /* pause de 15 min le dimanche */
      const p=await pg.evaluate(()=>{const r=cd('2026-11-08');return {pz:r.pz,tte:r.tte,al:r.al.map(a=>a.m).join(' | '),sc:MHControl.analyze({end:'2026-11-30'}).alerts.some(a=>/moins de 20 min/.test(a.result||a.title||''))}});
      ok(p.pz===0&&p.tte===480&&/moins de 20 min en continu/.test(p.al),'pause de 15 min : non déduite (TTE 8h00), alerte de la journée');
      /* réglage */
      await pg.evaluate(()=>tab('reg'));await pg.clock.runFor(600);
      const reg=await pg.evaluate(()=>{const i=[...document.querySelectorAll('#s-reg input')].find(x=>/pauseMax/.test(x.id||x.name||x.getAttribute('onchange')||x.dataset.k||''));
        const l=[...document.querySelectorAll('#s-reg label, #s-reg .lbl, #s-reg span')].find(x=>/Plafond pauses/.test(x.textContent));return {input:!!i,val:i?i.value:null,label:!!l}});
      ok(reg.label&&reg.input&&reg.val==='90','Réglages avancés : « Plafond pauses lun.–sam. » à 90');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
      await ctx.close()}
    for(const W of [360,448]){const {ctx,pg}=await ouvrir(b,W);await pg.evaluate(()=>tab('analyse'));await pg.clock.runFor(1200);
      await pg.evaluate(()=>{const d=document.querySelector('[data-k="conformite"] details');if(d)d.open=true});await pg.clock.runFor(200);
      const x=await pg.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      ok(x<=0,W+' px : aucun débordement horizontal (Analyse, règles dépliées)');await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  await b.close();srv.close();
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V39.2.0 (conformité) : OK');process.exit(fails?1:0);
});
