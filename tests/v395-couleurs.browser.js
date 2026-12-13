#!/usr/bin/env node
/*
 * V39.5.1 : couleurs au choix (Chromium, données fictives). Par défaut MesHeures ; palettes, Fond d'écran, Ta couleur.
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
      const carte=()=>pg.evaluate(()=>{const c=document.querySelector('#s-reg [data-k="apparence"]');if(!c)return null;const r=c.getBoundingClientRect();
        return {visible:!!c.offsetParent&&r.height>0,hors:!c.closest('details'),tete:[...c.parentNode.children].filter(e=>e.classList.contains('card')||e.tagName==='DETAILS')[0]===c,choix:[...c.querySelectorAll('[data-mh-couleurs]')].map(x=>x.dataset.mhCouleurs+(x.classList.contains('on')?'*':'')+(x.disabled?'!':'')),
          perso:!c.querySelector('[data-k="couleur-perso"]').hidden,modes:c.querySelectorAll('[data-mh-theme]').length}});
      /* V39.9.7 (refonte) : par défaut, palette neutre à accent bleu ; le vert d'origine reste au choix */
      ok(await pg.evaluate(()=>MHCouleurs.choix())==='instrument'&&await v('p')==='#9db8ff','par défaut : MesHeures neutre, accent bleu (sombre : #9db8ff), même si le téléphone fournit les siennes');
      await pg.evaluate(()=>tab('reg'));await pg.waitForTimeout(800);
      const c1=await carte();
      ok(c1&&c1.visible&&c1.hors&&c1.tete&&c1.modes===3,'Réglages : carte « Apparence » en tête, visible tout de suite (hors groupe replié), Auto / Clair / Sombre');
      ok(c1&&c1.choix.join(',')===(avecSys?'instrument*,mesheures,sobre,ardoise,nuit,violet,bleu,orange,systeme,perso':'instrument*,mesheures,sobre,ardoise,nuit,violet,bleu,orange,systeme!,perso'),'10 choix de couleurs ('+(c1&&c1.choix.join(','))+')');
      ok(await pg.evaluate(()=>getComputedStyle(document.getElementById('mhThemeSettings')||document.body).display)!=='block'||!await pg.evaluate(()=>!!document.getElementById('mhThemeSettings')),'ancienne carte Apparence masquée (pas de doublon)');
      await pg.locator('#s-reg [data-mh-couleurs="sobre"]').click();await pg.waitForTimeout(200);
      const ps=await pg.evaluate(()=>'#'+MHCouleurs.PALETTES.sobre.d.p);
      ok(await v('p')===ps&&(await carte()).choix.includes('sobre*'),'Sobre : appliqué tout de suite ('+ps+')');
      await pg.evaluate(()=>MHTheme.set('light'));await pg.waitForTimeout(200);
      ok(await v('p')==='#'+await pg.evaluate(()=>MHCouleurs.PALETTES.sobre.l.p),'Sobre en clair : palette claire');
      await pg.evaluate(()=>MHTheme.set('dark'));
      await pg.locator('#s-reg [data-mh-couleurs="perso"]').click();await pg.waitForTimeout(200);
      ok((await carte()).perso,'« Ta couleur » : choix de la teinte et de l’intensité affichés');
      await pg.evaluate(()=>MHCouleurs.reglerPerso('#b3261e'));await pg.locator('#s-reg [data-mh-style="vif"]').click();await pg.waitForTimeout(200);
      const pv=await pg.evaluate(()=>MHPalette('#b3261e','vif').d);
      ok(await v('p')==='#'+pv.p&&await v('s2')==='#'+pv.s2,'teinte #b3261e en Vif : palette complète construite (primaire '+pv.p+')');
      ok(await pg.evaluate(()=>MHCouleurs.reglerPerso('rouge'))===false&&await pg.evaluate(()=>MHCouleurs.reglerPerso(null,'fluo'))===false,'teinte ou intensité invalide refusée');
      await pg.reload();await pg.waitForTimeout(1800);
      ok(await v('p')==='#'+pv.p&&await pg.evaluate(()=>JSON.stringify(MHCouleurs.perso()))==='{"hex":"#b3261e","style":"vif"}','« Ta couleur » gardée après rechargement');
      if(avecSys){
        await pg.evaluate(()=>MHCouleurs.regler('systeme'));
        ok(await v('p')==='#80d4d6'&&await v('s2')==='#1a2121','Fond d’écran : couleurs du téléphone');
        ok(await fond()==='rgb(14, 20, 21)','fond de page = surface du téléphone');
      }else{
        await pg.evaluate(()=>MHCouleurs.regler('systeme'));
        ok(await v('p')==='#7ddb97','téléphone sans couleurs : « Fond d’écran » garde le vert MesHeures (repli inchangé)');
      }
      await pg.evaluate(()=>MHCouleurs.regler('mesheures'));
      ok(await v('p')==='#7ddb97','retour à MesHeures');
      ok(await pg.evaluate(()=>MHCouleurs.regler('rose'))===false,'choix inconnu refusé');
      ok(await pg.evaluate(()=>MHCouleurs._test.bloc({p:'zz;}body{display:none',on:'000000'}))==='--m-on:#000000','valeur invalide écartée (pas d’injection CSS)');
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
      await ctx.close();
    }
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.5.0 (couleurs Material You) : OK');process.exit(fails?1:0);
});
