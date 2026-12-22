#!/usr/bin/env node
/*
 * V40.1 · copies de sécurité internes (mesheures_v3_v30_backup_<ms>), après le diagnostic du 18/12/2026 : deux copies,
 * environ 500 Ko sur 867 Ko occupés. Données inventées (copie anonymisée e3-anonymise.json), aucune donnée réelle.
 *  1. sans sauvegarde chiffrée vérifiée : aucune purge nouvelle (règle d'avant) ;
 *  2. sauvegarde vérifiée : seule la plus récente reste ; au-delà de 30 jours, elle disparaît aussi ; données actuelles intactes ;
 *  3. export ou point de l'Assistant : pas de nouvelle copie si une copie de moins de 30 jours existe ;
 *     import ou restauration : copie toujours refaite (retour arrière), elle remplace la précédente ;
 *  4. diagnostic : nombre et taille des copies restantes ;
 *  5. « Restaurer le dernier point » marche toujours sur la copie restante.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const FX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/e3-anonymise.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.mjs':'text/javascript','.wasm':'application/wasm'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const J=86400000,P='mesheures_v3_v30_backup_';
async function ouvrir(b,extra){
  const now=Date.now(),db={s:FX.s,days:FX.days,periods:[],per:{start:'2026-11-30',nb:2},bul:{},romi:{},cmp:{},bulletins:FX.bulletins};
  const copie=(age)=>[P+(now-age*J),JSON.stringify({format:'MesHeures Backup',formatVersion:3,createdAt:new Date(now-age*J).toISOString(),reason:'before-import',data:db})];
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}}),pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.addInitScript(([db,copies,extra])=>{if(sessionStorage.getItem('s'))return;sessionStorage.setItem('s','1');
    localStorage.setItem('mesheures_v3',JSON.stringify(db));copies.forEach(([k,v])=>localStorage.setItem(k,v));
    Object.entries(extra||{}).forEach(([k,v])=>localStorage.setItem(k,v))},[db,[copie(50),copie(7)],extra]);
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(()=>window.mhV30BackupPolitique&&window.MHDiagnostic,null,{timeout:20000});await pg.waitForTimeout(800);
  return {ctx,pg,errs,now};
}
const copies=pg=>pg.evaluate(P=>Object.keys(localStorage).filter(k=>k.indexOf(P)===0).sort(),P);
const age=(k,now)=>Math.round((now-Number(k.slice(P.length)))/J);
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    console.log('1. Sans sauvegarde chiffrée vérifiée');
    {const {ctx,pg,errs,now}=await ouvrir(b);
      const k=await copies(pg);
      ok(k.length===2&&age(k[0],now)===50&&age(k[1],now)===7,'aucune purge nouvelle : les deux copies restent (50 et 7 jours)');
      const dataAvant=await pg.evaluate(()=>localStorage.getItem('mesheures_v3').length);
      ok(dataAvant>1000,'données actuelles présentes');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('2. Sauvegarde chiffrée écrite et relue à l’identique');
    {const {ctx,pg,errs,now}=await ouvrir(b,{mh38s_verifiee:String(Date.now()),mh38s_ok:String(Date.now())});
      const d=await pg.evaluate(()=>localStorage.getItem('mesheures_v3'));
      const k=await copies(pg);
      ok(k.length===1&&age(k[0],now)===7,'au démarrage : seule la plus récente reste (7 jours)');
      ok(await pg.evaluate(()=>localStorage.getItem('mesheures_v3'))===d&&await pg.evaluate(()=>Object.keys(DB.days).length>50),'données actuelles intactes');
      const diag=await pg.evaluate(()=>MHDiagnostic.rapport().copiesInternes);
      ok(diag&&diag.nombre===1&&diag.taille>1000&&diag.tailleKo===Math.round(diag.taille/1024)&&diag.sauvegardeVerifiee,'diagnostic : '+diag.nombre+' copie, '+diag.tailleKo+' Ko, sauvegarde vérifiée le '+(diag.sauvegardeVerifiee||'').slice(0,10));
      /* export : la copie de 7 jours suffit */
      const e=await pg.evaluate(()=>mhV30Backup('export'));
      ok(e.ok&&e.reutilisee&&(await copies(pg)).length===1,'export : pas de nouvelle copie (une copie de moins de 30 jours existe)');
      const a=await pg.evaluate(()=>mhV30Backup('v33-assistant'));
      ok(a.ok&&a.reutilisee&&(await copies(pg)).length===1,'point de l’Assistant : pas de nouvelle copie');
      /* import : copie refaite (retour arrière), la précédente part */
      const i=await pg.evaluate(()=>mhV30Backup('before-import'));
      const k2=await copies(pg);
      ok(i.ok&&!i.reutilisee&&k2.length===1&&k2[0]===i.key&&age(k2[0],now)===0,'avant import : nouvelle copie de l’instant, qui remplace la précédente');
      ok(await pg.evaluate(k=>JSON.parse(localStorage.getItem(k)).data.days&&Object.keys(JSON.parse(localStorage.getItem(k)).data.days).length===Object.keys(DB.days).length,i.key),'la copie contient les journées actuelles');
      const r=await pg.evaluate(()=>{const l=mhV30ListBackups();return l.length===1&&!!l[0].key});
      ok(r,'« Restaurer le dernier point » : la copie restante est listée');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('3. Copie de plus de 30 jours');
    {const {ctx,pg,errs,now}=await ouvrir(b,{mh38s_verifiee:String(Date.now())});
      await pg.evaluate(([P,now])=>{Object.keys(localStorage).filter(k=>k.indexOf(P)===0).forEach(k=>localStorage.removeItem(k));
        localStorage.setItem(P+(now-31*86400000),'{"format":"MesHeures Backup","data":{"days":{}}}');mhV30BackupPrune()},[P,now]);
      ok((await copies(pg)).length===0,'sauvegarde vérifiée : une copie de 31 jours est supprimée');
      ok(await pg.evaluate(()=>localStorage.getItem('mesheures_v3').length>1000),'données actuelles intactes');
      const e=await pg.evaluate(()=>mhV30Backup('export'));
      ok(e.ok&&!e.reutilisee&&(await copies(pg)).length===1,'export sans copie récente : une copie est créée');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));await ctx.close()}

    console.log('4. Règle pure (aRetirer)');
    {const {ctx,pg}=await ouvrir(b);
      const r=await pg.evaluate(P=>{const now=Date.UTC(2026,11,18),k=a=>P+(now-a*86400000),A=mhV30BackupPolitique.aRetirer;
        const sept=[1,2,3,4,5,6,7].map(k);
        return {sans:A(sept,now,false,5).length,deux:A(sept,now,false,2).length,verif:A(sept,now,true,5).length,garde:sept.filter(x=>!A(sept,now,true,5).includes(x))[0]===k(1),
          vieux:A([k(40)],now,true,5).length,vide:A([],now,true,5).length}},P);
      ok(r.sans===2&&r.deux===5,'sans vérification : 5 gardées (2 si sauvegarde réussie depuis moins de 7 jours), comme avant');
      ok(r.verif===6&&r.garde&&r.vieux===1&&r.vide===0,'vérifiée : la plus récente seule, retirée au-delà de 30 jours');
      await ctx.close()}
  }catch(e){fails++;console.log('FAIL  exception : '+(e&&e.stack||e))}
  finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V40.1 (copies de sécurité) : OK');process.exit(fails?1:0);
});
