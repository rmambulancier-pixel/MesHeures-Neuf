#!/usr/bin/env node
/*
 * V38.0.0 (chantier 5) : sauvegarde automatique chiffrée. Application réelle (Chromium) ; le pont Android est simulé
 * (MesHeuresAndroid.sauvegarde*) : il garde le dernier texte « écrit ». Le code Android (SauvegardeAuto.java) est vérifié
 * par la JVM (refus du contenu non chiffré) et par la compilation Gradle de la CI ; l'écriture réelle dans Google Drive
 * reste à valider sur le Pixel.
 * Vérifie : sans Android, carte « disponible dans l'application » ; choix de l'emplacement puis mot de passe ; texte écrit
 * chiffré (aucune donnée en clair) ; restauration par l'écran existant « Restaurer une sauvegarde chiffrée » ; rien de
 * réécrit sans modification ; modification → sauvegarde 90 s après ; erreur d'écriture affichée ; arrêt.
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
const MDP='Ambulance-2026';
async function ouvrir(b,android){
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.install({time:new Date('2026-10-14T15:00:00')});
  await pg.addInitScript(([db,android])=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}
    /* V39.0.2 : cinq anciennes copies de sécurité internes, réduites à 2 après la première sauvegarde réussie */
    if(android&&!sessionStorage.getItem('c5')){for(let i=1;i<=5;i++)localStorage.setItem('mesheures_v3_v30_backup_'+(1790000000000+i),'{}');sessionStorage.setItem('c5','1')}
    if(android){const st=window.__S={choisi:false,nom:'',ok:0,erreur:'',ecrits:[],panne:''};
      window.MesHeuresAndroid={sauvegardeEtat:()=>(st.choisi?'1':'0')+'|'+st.nom+'|'+st.ok+'|'+st.erreur,
        sauvegardeChoisir:()=>{setTimeout(()=>{st.choisi=true;st.nom='MesHeures-sauvegarde-auto.json';window.MHSauvegardeAuto.choisi(true)},50)},
        sauvegardeEcrire:t=>{if(st.panne){st.erreur=st.panne;return st.panne}if(!/"format":"MesHeures Encrypted Backup"/.test(t)||/"data":\{/.test(t))return 'contenu non chiffré refusé';st.ecrits.push(t);st.ok=Date.now();st.erreur='';return ''},
        sauvegardeOublier:()=>{st.choisi=false;st.nom='';st.ok=0;st.erreur=''}}}},
    [{s:R2.s,days:R2.days,periods:[],per:{start:'2026-09-21',nb:2},bul:{},bulletins:[],romi:{},cmp:{}},android]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(2500);
  return {ctx,pg,errs};
}
const carte=pg=>pg.evaluate(()=>{const c=document.querySelector('#s-reg [data-k="sauvegarde-auto"]');return c?c.innerText.replace(/\s+/g,' '):null});
const dialogue=async(pg,champs,oui=true)=>{await pg.waitForSelector('[data-k="mh-dialogue"]');const t=await pg.locator('[data-k="mh-dialogue"]').innerText();
  for(const [n,v] of Object.entries(champs||{}))await pg.locator('[data-k="mh-dialogue"] [name="'+n+'"]').fill(v);
  await pg.locator(oui?'[data-k="mh-dialogue-ok"]':'[data-k="mh-dialogue-annuler"]').click();await pg.clock.runFor(400);return t};

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Sans Android (navigateur)');
    {const {ctx,pg,errs}=await ouvrir(b,false);await pg.evaluate(()=>tab('reg'));await pg.clock.runFor(600);
      const c=await carte(pg);ok(/Disponible dans l’application Android/.test(c||''),'carte : '+c);
      ok(await pg.evaluate(async()=>(await MHSauvegardeAuto.sauvegarder(true)).raison==='android'),'aucune écriture possible, aucune erreur');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Mise en route, contenu chiffré, restauration');
    {const {ctx,pg,errs}=await ouvrir(b,true);await pg.evaluate(()=>tab('reg'));await pg.clock.runFor(600);
      ok(/Inactive/.test(await carte(pg)||''),'au départ : inactive');
      await pg.locator('#s-reg [data-k="choisir"]').click();await pg.clock.runFor(300);
      const t=await dialogue(pg,{p:MDP,p2:MDP});
      ok(/n’est enregistré nulle part/.test(t)&&/illisible/.test(t),'fenêtre du mot de passe : jamais enregistré, perdu = illisible');
      await pg.waitForSelector('[data-k="mh-dialogue"]');const info=await pg.locator('[data-k="mh-dialogue"]').innerText();await pg.locator('[data-k="mh-dialogue-ok"]').click();await pg.clock.runFor(400);
      ok(/première sauvegarde faite/.test(info),'emplacement puis mot de passe : '+info.replace(/\s+/g,' ').slice(0,80));
      const s=await pg.evaluate(()=>({n:__S.ecrits.length,t:__S.ecrits[0],exp:DB.exp,ls:JSON.stringify(localStorage)}));
      ok(s.n===1&&!s.t.includes('"days"')&&!s.t.includes('2026-09-22')&&/"ciphertext":"/.test(s.t)&&/"kdf":"PBKDF2-SHA256"/.test(s.t),'un fichier écrit, chiffré : aucune journée en clair');
      ok(!s.ls.includes(MDP),'mot de passe absent du stockage de l’application');
      ok(s.exp==='14/10/2026','date de dernier export mise à jour (Smart Control « Sauvegarde externe ») : '+s.exp);
      ok(/Active/.test(await carte(pg))&&/MesHeures-sauvegarde-auto\.json/.test(await carte(pg))&&/14\/10\/2026 à 15:0/.test(await carte(pg)),'carte : active, fichier, dernière sauvegarde');
      const cp=await pg.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mesheures_v3_v30_backup_')).sort());
      /* V40.1 : sauvegarde écrite et relue à l'identique : une seule copie interne, la plus récente (moins de 30 jours) */
      ok(cp.length===1&&cp[0]==='mesheures_v3_v30_backup_1790000000005'&&await pg.evaluate(()=>!!localStorage.getItem('mh38s_verifiee')),'V40.1 : sauvegarde vérifiée, copies internes réduites à la plus récente ('+cp.length+')');
      /* déchiffrement indépendant (WebCrypto, mot de passe) : mêmes journées */
      const dec=await pg.evaluate(async([t,mdp])=>{const o=JSON.parse(t),b=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(mdp),'PBKDF2',false,['deriveKey']);
        const k=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b(o.salt),iterations:o.iterations,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
        const p=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b(o.iv)},k,b(o.ciphertext))));
        return {format:p.format,egal:JSON.stringify(p.data.days)===JSON.stringify(DB.days),n:Object.keys(p.data.days).length}},[s.t,MDP]);
      ok(dec.format==='MesHeures Encrypted Backup'&&dec.egal&&dec.n>10,'déchiffré avec le mot de passe : '+dec.n+' journées identiques');
      /* rien de nouveau : rien de réécrit ; modification : sauvegarde 90 s après */
      await pg.evaluate(()=>MHSauvegardeAuto.sauvegarder(false));
      ok(await pg.evaluate(()=>__S.ecrits.length)===1,'sans modification : rien de réécrit');
      await pg.evaluate(()=>{DB.days['2026-10-13']={t:'T',deb:'08:00',fin:'16:00',p:[{d:'12:00',f:'12:30'}]};save();mhRefresh('test')});
      await pg.clock.runFor(60000);ok(await pg.evaluate(()=>__S.ecrits.length)===1,'60 s après la modification : pas encore');
      await pg.clock.runFor(35000);ok(await pg.evaluate(()=>__S.ecrits.length)===2,'90 s après : sauvegarde réécrite');
      /* restauration par l'écran existant, sur un téléphone « vidé » */
      const texte=await pg.evaluate(()=>__S.ecrits[1]);
      await pg.evaluate(()=>{DB.days={};save()});
      const p=pg.evaluate(t=>window.mhV30EncryptedRestore({files:[new File([t],'MesHeures-sauvegarde-auto.json',{type:'application/json'})],value:''}),texte);
      await dialogue(pg,{[await pg.evaluate(()=>{const i=document.querySelector('[data-k="mh-dialogue"] input');return i&&i.name})]:MDP});
      await dialogue(pg,{});await pg.waitForSelector('[data-k="mh-dialogue"]');const fin=await pg.locator('[data-k="mh-dialogue"]').innerText();await pg.locator('[data-k="mh-dialogue-ok"]').click();await p;
      ok(/restaurée/.test(fin)&&await pg.evaluate(()=>DB.days['2026-10-13']&&DB.days['2026-10-13'].fin==='16:00'&&Object.keys(DB.days).length>10),'« Restaurer une sauvegarde chiffrée » : journées retrouvées, modification du 13/10 comprise');
      /* erreur d'écriture */
      await pg.evaluate(()=>{__S.panne='FileNotFoundException : accès refusé'});
      const r=await pg.evaluate(()=>MHSauvegardeAuto.sauvegarder(true));await pg.clock.runFor(300);
      ok(!r.ok&&/accès refusé/.test(await carte(pg)),'écriture refusée : erreur affichée « '+r.raison+' »');
      await pg.evaluate(()=>{__S.panne=''});
      /* arrêt */
      await pg.evaluate(()=>tab('reg'));await pg.clock.runFor(300);await pg.locator('#s-reg [data-k="arreter"]').click();await dialogue(pg,{});
      const arret=await pg.waitForFunction(async()=>{const c=document.querySelector('#s-reg [data-k="sauvegarde-auto"]');return !!c&&/Inactive/.test(c.innerText)&&!(await MHSauvegardeAuto.etat()).cle},null,{timeout:5000,polling:100}).then(()=>true,()=>false);
      ok(arret,'arrêt : emplacement et clé oubliés');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (sauvegarde automatique) : OK');process.exit(fails?1:0);
});
