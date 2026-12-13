#!/usr/bin/env node
/*
 * V39.5.0 : couleurs Material You (Chromium, données fictives).
 * Le téléphone fournit ses couleurs (MesHeuresAndroid.couleursSysteme simulé) : elles remplissent les jetons --m-* en
 * clair et en sombre ; choix Violet / Bleu / Orange / MesHeures dans Réglages › Apparence, gardé après rechargement ;
 * sans couleurs du téléphone, « Fond d'écran » garde la palette MesHeures.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const SYS={l:{bg:'fef7ff',s0:'ffffff',s1:'f7f2fa',s2:'f3edf7',s3:'ece6f0',s4:'e6e0e9',on:'1d1b20',onv:'49454f',out:'79747e',outv:'cac4d0',p:'00696b',onp:'ffffff',pc:'9cf1f3',onpc:'002020',sec:'cce8e8',onsec:'051f20',t:'4b607c',tc:'d3e4ff',ontc:'041c35',e:'ba1a1a',ec:'ffdad6',onec:'410002'},
  d:{bg:'0e1415',s0:'090f10',s1:'161d1d',s2:'1a2121',s3:'252b2b',s4:'303636',on:'dde4e3',onv:'bec8c8',out:'889392',outv:'3f4948',p:'80d4d6',onp:'003738',pc:'004f51',onpc:'9cf1f3',sec:'324b4c',onsec:'cce8e8',t:'b3c8e8',tc:'334863',ontc:'d3e4ff',e:'ffb4ab',ec:'93000a',onec:'ffdad6'}};
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    for(const avecSys of [true,false]){
      const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900},colorScheme:'dark'});
      const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
      await pg.addInitScript(([db,sys])=>{try{if(!sessionStorage.getItem('s')){localStorage.clear();localStorage.setItem('mesheures_v3',JSON.stringify(db));localStorage.setItem('mesheures_theme','dark');sessionStorage.setItem('s','1')}}catch(e){}
        if(sys)window.MesHeuresAndroid=Object.assign(window.MesHeuresAndroid||{},{couleursSysteme:()=>JSON.stringify(sys)})},[{s:R2.s,days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},avecSys?SYS:null]);
      await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2000);
      const v=n=>pg.evaluate(n=>getComputedStyle(document.documentElement).getPropertyValue('--m-'+n).trim().toLowerCase(),n);
      const fond=()=>pg.evaluate(()=>getComputedStyle(document.body).backgroundColor);
      if(avecSys){
        ok(await pg.evaluate(()=>MHCouleurs.choix())==='systeme'&&await pg.evaluate(()=>document.documentElement.dataset.mhCouleurs)==='systeme','par défaut : couleurs du téléphone (fond d’écran)');
        ok(await v('p')==='#80d4d6'&&await v('s2')==='#1a2121'&&await v('onpc')==='#9cf1f3','sombre : primaire, surfaces et conteneurs du téléphone');
        ok(await fond()==='rgb(14, 20, 21)','fond de page = surface du téléphone');
        await pg.evaluate(()=>MHTheme.set('light'));await pg.waitForTimeout(200);
        ok(await v('p')==='#00696b'&&await v('bg')==='#fef7ff','clair : palette claire du téléphone');
        await pg.evaluate(()=>MHTheme.set('dark'));
        await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(800);
        await pg.evaluate(()=>{const d=document.getElementById('mhThemeSettings').closest('details');if(d)d.open=true});
        const btn=await pg.evaluate(()=>[...document.querySelectorAll('#mhThemeSettings [data-mh-couleurs]')].map(x=>x.dataset.mhCouleurs+(x.classList.contains('on')?'*':'')));
        ok(btn.join(',')==='systeme*,mesheures,violet,bleu,orange','Réglages › Apparence : 5 choix, « Fond d’écran » coché ('+btn.join(',')+')');
        await pg.locator('#mhThemeSettings [data-mh-couleurs="violet"]').click();await pg.waitForTimeout(200);
        const pv=await pg.evaluate(()=>'#'+MHCouleurs.PALETTES.violet.d.p);
        ok(await v('p')===pv&&await pg.evaluate(()=>document.querySelector('[data-mh-couleurs="violet"]').classList.contains('on')),'choix Violet : appliqué tout de suite ('+pv+')');
        await pg.reload();await pg.waitForTimeout(1800);
        ok(await v('p')===pv,'Violet gardé après rechargement');
        await pg.evaluate(()=>MHCouleurs.regler('mesheures'));
        ok(await v('p')==='#7ddb97','MesHeures : vert d’origine');
        ok(await pg.evaluate(()=>MHCouleurs.regler('rose'))===false,'choix inconnu refusé');
        ok(await pg.evaluate(()=>{MHCouleurs.regler('systeme');return MHCouleurs._test.bloc({p:'zz;}body{display:none',on:'000000'})})==='--m-on:#000000','valeur invalide écartée (pas d’injection CSS)');
      }else{
        ok(await pg.evaluate(()=>MHCouleurs.palette().id)==='mesheures'&&await v('p')==='#7ddb97','téléphone sans couleurs : « Fond d’écran » garde la palette MesHeures');
        await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(800);
        ok(/ne fournit pas ses couleurs/.test(await pg.evaluate(()=>document.querySelector('[data-k="couleurs"]').textContent)),'Réglages : l’explique en clair');
      }
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
      await ctx.close();
    }
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.5.0 (couleurs Material You) : OK');process.exit(fails?1:0);
});
