#!/usr/bin/env node
/*
 * V38.0.0 (chantier 5) : lecteur de bulletins par colonnes, pour toutes les rangées (et plus seulement les HS).
 * Application réelle, OCR réel (tesseract.js embarqué). Bulletin fictif (Jean DUPONT) à la maquette du bulletin réel :
 * libellés à gauche, colonnes Base / Taux / Montant séparées ; Tesseract rend libellés et nombres en blocs séparés.
 * Avant la V38.0.0 sur ce bulletin : mois, heures de base, paniers IR et IRU, brut, net non lus ; habillage en euros
 * pris sur la rangée voisine (58,30 € du repas au lieu de 37,80 €).
 * Bulletin synthétique (nombres sur la ligne du libellé) : valeurs inchangées.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.woff':'font/woff','.gz':'application/gzip','.svg':'image/svg+xml','.png':'image/png'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const CHAMPS=['mois','hNorm','taux','hs25H','hs50H','habH','habillageRate','habillageEur','irN','iruN','brut','net'];
srv.listen(0,async()=>{
  const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{
    const pg=await b.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.goto('http://127.0.0.1:'+srv.address().port+'/');await pg.waitForFunction(()=>window.MHSpecializedReader&&window.mhLoadLib);
    const lire=async f=>pg.evaluate(async([b64,champs])=>{await mhLoadLib('pdf');const fi=new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'bulletin.pdf',{type:'application/pdf'});
      const r=await MHSpecializedReader.readBulletin(fi,window.pdfjsLib),o={};champs.forEach(k=>{const v=r.fields[k];o[k]=v&&typeof v==='object'&&'value' in v?v.value:v});return o},
      [fs.readFileSync(path.join(__dirname,'fixtures/pdf',f)).toString('base64'),CHAMPS]);
    console.log('1. Maquette réelle (colonnes séparées)');
    const c=await lire('bulletin-colonnes-fictif.pdf');
    const att={mois:'2026-10',hNorm:151.67,taux:13.8,hs25H:24.5,hs50H:9.75,habH:3,habillageRate:12.6,habillageEur:37.8,irN:11,iruN:2,brut:2813.61,net:2214.37};
    for(const k of CHAMPS)ok(c[k]===att[k],k+' : '+JSON.stringify(c[k])+' (attendu '+JSON.stringify(att[k])+')');
    console.log('2. Bulletin synthétique (nombres sur la ligne) : inchangé');
    const s=await lire('bulletin-synthetique.pdf');
    ok(s.mois==='2026-09'&&s.hNorm===151.67&&s.hs25H===16&&s.hs50H===26.58&&s.irN===11&&s.iruN===3,'mois, heures de base, HS, paniers : '+JSON.stringify(s));
    ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
  }catch(e){fails++;console.log('FAIL  '+(e&&e.stack||e))}
  await b.close();srv.close();console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V38.0.0 (bulletin par colonnes) : OK');process.exit(fails?1:0);
});
