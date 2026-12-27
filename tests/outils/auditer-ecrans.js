#!/usr/bin/env node
/*
 * Audit mesuré des 9 écrans (Chromium, hors ligne, données FICTIVES). Aucune donnée réelle.
 * Pour chaque écran, en clair et en sombre, à 360, 412 et 840 px de large :
 *  hauteur (en écrans), nœuds, temps d'affichage, cibles tactiles sous 48 px, textes au contraste insuffisant (WCAG AA),
 *  textes sous 12 px, débordement horizontal, erreurs JavaScript.
 * Usage : node tests/outils/auditer-ecrans.js [dossier-de-sortie]  (captures + audit.json). Playwright requis.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){({chromium}=require('playwright-core'))}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'../..','app/src/main/assets/web'),OUT=process.argv[2]||path.join(require('os').tmpdir(),'mh-audit');
const R1=JSON.parse(fs.readFileSync(path.join(__dirname,'..','fixtures','ref-2026-08-24.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const ECRANS=['home','jour','mois','paie','audit','bul','romi','prevu','reg'];

/* Jours fictifs : la référence d'août-septembre, puis des semaines régulières jusqu'au 24/12/2026. */
function jours(){const d=Object.assign({},R1.days),p=n=>String(n).padStart(2,'0');
  for(let t=new Date(2026,8,21);t<=new Date(2026,11,24);t.setDate(t.getDate()+1)){const k=t.getFullYear()+'-'+p(t.getMonth()+1)+'-'+p(t.getDate()),j=t.getDay();
    if(j===0||j===6)d[k]={t:'R'};else d[k]={t:'T',deb:'07:30',fin:'18:00',p:[{d:'12:00',f:'13:00'}],panier:'AUTO'}}
  return d}

function mesurer(){
  const s=document.querySelector('.scr.on,.screen.on,[id^="s-"].on')||document.body;
  const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.visibility!=='hidden'&&c.display!=='none'};
  /* color-mix() est rendu en « color(srgb r g b / a) », composantes de 0 à 1 */
  const rgb=v=>{const m=(v||'').match(/[\d.]+/g);if(!m)return null;const k=/^color\(srgb/.test(v)?255:1;return {r:m[0]*k,g:m[1]*k,b:m[2]*k,a:m[3]===undefined?1:+m[3]}};
  const mix=(f,b)=>({r:f.r*f.a+b.r*(1-f.a),g:f.g*f.a+b.g*(1-f.a),b:f.b*f.a+b.b*(1-f.a),a:1});
  const fond=e=>{const pile=[];for(let n=e;n&&n.nodeType===1;n=n.parentElement){const c=getComputedStyle(n);if(c.backgroundImage!=='none')return null;const x=rgb(c.backgroundColor);if(x&&x.a>0){pile.push(x);if(x.a>=1)break}}
    let base=pile.length&&pile[pile.length-1].a>=1?pile.pop():(rgb(getComputedStyle(document.body).backgroundColor)||{r:255,g:255,b:255,a:1});if(base.a===0)base={r:255,g:255,b:255,a:1};
    while(pile.length)base=mix(pile.pop(),base);return base};
  const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b)};
  const cibles=[...s.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[onclick],summary')].filter(vis).filter(e=>!(e.matches('input[type=checkbox],input[type=radio]')&&e.closest('label')));
  const petites=cibles.filter(e=>{const r=e.getBoundingClientRect();return r.height<48||r.width<48}).map(e=>({h:Math.round(e.getBoundingClientRect().height),w:Math.round(e.getBoundingClientRect().width),t:(e.innerText||e.getAttribute('aria-label')||e.id||e.tagName).trim().slice(0,30),c:String(e.className).slice(0,30)}));
  let contraste=[],petitTexte=0,textes=0;
  const w=document.createTreeWalker(s,NodeFilter.SHOW_TEXT);let n;
  while((n=w.nextNode())){const t=n.textContent.trim();if(!t)continue;const e=n.parentElement;if(!e||!vis(e)||e.closest('[disabled],option'))continue;textes++;
    const c=getComputedStyle(e),px=parseFloat(c.fontSize);if(px<12)petitTexte++;const b=fond(e),f=rgb(c.color);if(!b||!f)continue;
    const F=mix(f,b),a=lum(F),d=lum(b),r=(Math.max(a,d)+.05)/(Math.min(a,d)+.05),grand=px>=24||(px>=18.66&&+c.fontWeight>=700);
    if(r<(grand?3:4.5))contraste.push({t:t.slice(0,30),r:+r.toFixed(2),px,coul:c.color+' / '+Math.round(b.r)+','+Math.round(b.g)+','+Math.round(b.b),c:String(e.className).slice(0,30)})}
  return {hauteur:+(document.documentElement.scrollHeight/innerHeight).toFixed(1),noeuds:s.querySelectorAll('*').length,total:document.querySelectorAll('*').length,
    cibles:cibles.length,petites:petites.length,petitesEx:petites.slice(0,12),textes,contraste:contraste.length,contrasteEx:contraste.slice(0,12),petitTexte,
    deborde:document.documentElement.scrollWidth>innerWidth+1};
}

(async()=>{
  fs.mkdirSync(OUT,{recursive:true});await new Promise(r=>srv.listen(0,r));
  const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  const url=`http://127.0.0.1:${srv.address().port}/index.html`,res={ecrans:{},demarrage:{},erreurs:[]};
  for(const theme of ['light','dark'])for(const largeur of [360,412,840]){
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:largeur,height:largeur>600?900:800},colorScheme:theme}),pg=await ctx.newPage();
    pg.on('pageerror',e=>res.erreurs.push(theme+' '+largeur+' '+e.message));
    await pg.clock.setFixedTime(new Date('2026-12-26T10:00:00'));
    await pg.addInitScript(([d,t])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(d));localStorage.setItem('mesheures_theme',t);sessionStorage.setItem('s','1')}}catch(e){}},
      [{s:R1.s,days:jours(),periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},theme]);
    const t0=Date.now();await pg.goto(url,{waitUntil:'load'});await pg.waitForFunction(()=>window.MH31&&typeof window.tab==='function',null,{timeout:30000});
    if(theme==='light'&&largeur===412){
      const cdp=await ctx.newCDPSession(pg);await cdp.send('Performance.enable');const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
      res.demarrage={ms:Date.now()-t0,scripts:await pg.evaluate(()=>document.scripts.length),feuilles:await pg.evaluate(()=>document.styleSheets.length),
        scriptMs:Math.round(m.ScriptDuration*1000),layoutMs:Math.round(m.LayoutDuration*1000),styleMs:Math.round(m.RecalcStyleDuration*1000),tasMo:+(m.JSHeapUsedSize/1048576).toFixed(1)};
    }
    await pg.waitForTimeout(700);
    for(const e of ECRANS){
      const ms=await pg.evaluate(e=>{const t=performance.now();tab(e);document.body.offsetHeight;return Math.round(performance.now()-t)},e);
      await pg.waitForTimeout(350);
      const m=await pg.evaluate(mesurer);m.ms=ms;
      (res.ecrans[e]=res.ecrans[e]||{})[theme+'-'+largeur]=m;
      if(largeur===412||(theme==='light'))await pg.screenshot({path:path.join(OUT,`${e}-${theme}-${largeur}.png`),fullPage:false});
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT,'audit.json'),JSON.stringify(res,null,1));
  console.log('démarrage',JSON.stringify(res.demarrage));
  console.log('écran  | ms | hauteur | nœuds | cibles<48 | contraste clair/sombre | texte<12 | déborde');
  for(const e of ECRANS){const x=res.ecrans[e],a=x['light-412'],n=x['dark-412'];
    console.log([e,a.ms,a.hauteur,a.noeuds,a.petites+'/'+a.cibles,a.contraste+'/'+n.contraste,a.petitTexte,Object.entries(x).filter(([,v])=>v.deborde).map(([k])=>k).join(' ')||'non'].join(' | '))}
  console.log('erreurs',res.erreurs.length,res.erreurs.slice(0,5));
  await b.close();srv.close();
})().catch(e=>{console.error(e);process.exit(1)});
