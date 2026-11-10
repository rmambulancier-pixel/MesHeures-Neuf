#!/usr/bin/env node
/*
 * V37.9.1-C : application réelle, OCR réel. Bulletin fictif à la maquette du bulletin réel (libellés et colonne Base en
 * blocs séparés) : HS 25 % et HS 50 % lues ; bulletin synthétique (nombres sur la ligne) : valeurs inchangées.
 * 0 = OK, 1 = échec, 2 = Playwright indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.woff':'font/woff','.gz':'application/gzip','.svg':'image/svg+xml','.png':'image/png'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
srv.listen(0,async()=>{
  const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{
    const pg=await b.newPage();await pg.goto('http://127.0.0.1:'+srv.address().port+'/');await pg.waitForFunction(()=>window.MHSpecializedReader&&window.mhLoadLib);
    const lire=async f=>pg.evaluate(async b64=>{await mhLoadLib('pdf');const fi=new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'b.pdf',{type:'application/pdf'});
      const r=await MHSpecializedReader.readBulletin(fi,window.pdfjsLib);return {hs25H:r.fields.hs25H,hs50H:r.fields.hs50H,habH:r.fields.habH,taux:r.fields.taux}},fs.readFileSync(path.join(__dirname,'fixtures/pdf',f)).toString('base64'));
    const c=await lire('bulletin-colonnes-fictif.pdf');
    ok(c.hs25H===24.5,'maquette réelle (colonnes séparées) : HS 25 % 24.50 h (lu : '+c.hs25H+')');
    ok(c.hs50H===9.75,'maquette réelle (colonnes séparées) : HS 50 % 9.75 h (lu : '+c.hs50H+')');
    ok(c.habH===3,'habillage inchangé : 3.00 h (lu : '+c.habH+')');
    ok(c.taux===13.8,'V38 : taux horaire 13.80 lu (colonnes séparées) (lu : '+c.taux+')');
    const s=await lire('bulletin-synthetique.pdf');
    ok(s.hs25H===16&&s.hs50H===26.58,'bulletin synthétique (nombres sur la ligne) : 16.00 et 26.58 inchangés (lu : '+s.hs25H+' / '+s.hs50H+')');
    ok(s.taux===13.8,'V38 : taux horaire 13.80 lu (bulletin synthétique) (lu : '+s.taux+')');
  }catch(e){fails++;console.log('FAIL  '+e.message)}
  await b.close();srv.close();console.log(fails?`\n${fails} échec(s)`:'\nTests V37.9.1-C navigateur (HS du bulletin) : OK');process.exit(fails?1:0);
});
