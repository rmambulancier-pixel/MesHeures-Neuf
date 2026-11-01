#!/usr/bin/env node
/*
 * V37.8.1 : OCR réel (tesseract.js embarqué) dans l'application réelle (Chromium), hors ligne.
 * Usage : node tests/v381-ocr.browser.js                 · compare à la référence tests/fixtures/ocr-reference.json
 *         MH_ENREGISTRER=1 node tests/v381-ocr.browser.js · enregistre la référence (fait avec tesseract.js 5.1.1)
 * 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 *
 * Avant V37.8.1, l'OCR des plannings n'était testé qu'avec un moteur simulé. Ce test lit avec le vrai moteur des textes
 * de planning dans les quatre modes de MHPlanningOCR (titre, entête, nom, cellule, y compris texte blanc sur cellule
 * colorée), puis vérifie :
 *  - chaque texte lu juste par la version de référence est encore lu juste (aucune régression de lecture) ;
 *  - tous les fichiers demandés par le moteur existent (hors ligne : aucun fichier manquant, aucune requête extérieure).
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web'),REF=path.join(__dirname,'fixtures/ocr-reference.json');
const ENREG=process.env.MH_ENREGISTRER==='1';
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const manquants=[];
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){manquants.push(p);r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
/* textes de planning (synthétiques) : [mode, texte, fond, couleur du texte] */
const ECHANTILLONS=[
  ['titre','Planning du 02/11/2026 au 29/11/2026','#fff','#111'],
  ['entete','L 05/10','#fff','#111'],['entete','M 06/10','#fff','#111'],['entete','J 08/10','#fff','#111'],['entete','V 09/10','#fff','#111'],['entete','S 10/10','#fff','#111'],['entete','D 11/10','#fff','#111'],
  ['nom','ROTH Mickael','#fff','#111'],['nom','DUPONT Jean','#fff','#111'],['nom','MARTIN Lea','#fff','#111'],
  ['cellule','SAMU','#fff','#111'],['cellule','Jour 7h','#fff','#111'],['cellule','Repos','#fff','#111'],['cellule','Condo m','#fff','#111'],
  ['cellule','Congés 35','#fff','#111'],['cellule','CP','#fff','#111'],['cellule','8h00 20h00','#fff','#111'],
  ['cellule','SAMU','#c62828','#fff'],['cellule','Repos','#1565c0','#fff'],['cellule','Jour 7h','#2e7d32','#fff'],
  /* cas difficiles (photo du planning) : petit, gris pâle, flou */
  ['cellule','Jour 7h','#fff','#777',{taille:14}],['cellule','SAMU','#fff','#999',{taille:15,flou:1}],['nom','DUPONT Jean','#fff','#555',{taille:13,flou:0.8}],
  ['entete','V 09/10','#fff','#888',{taille:14,flou:0.7}],['cellule','Congés 35','#e8f5e9','#666',{taille:13,flou:1.1}],['cellule','8h00 20h00','#fff','#777',{taille:12,flou:0.9}]
];
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9/]/g,'');

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable ('+String(e.message).split('\n')[0]+')');srv.close();process.exit(2)}
  try{
    const ctx=await b.newContext({serviceWorkers:'block'}),pg=await ctx.newPage(),errs=[],ext=[];
    pg.on('pageerror',e=>errs.push(e.message));
    pg.on('request',q=>{const u=q.url();if(!u.startsWith('http://127.0.0.1:')&&!u.startsWith('blob:')&&!u.startsWith('data:'))ext.push(u)});   /* blob: = moteur lancé en interne */
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(1500);
    const t0=Date.now();
    const res=await pg.evaluate(async E=>{
      /* V37.9.0 : police de l'application (fonts/), et non « sans-serif » : celle-ci change d'une machine à l'autre (GitHub :
         « Congés 35 » lu autrement), la référence ne serait pas comparable */
      const fo=new FontFace('MHOcr','url(./fonts/GoogleSansFlex-mh.woff)');await fo.load();document.fonts.add(fo);
      const ocr=await MHPlanningOCR.creer(),out=[];
      for(const [mode,texte,fond,encre,o] of E){
        const c=document.createElement('canvas');c.width=420;c.height=mode==='titre'?60:54;const x=c.getContext('2d');
        x.fillStyle=fond;x.fillRect(0,0,c.width,c.height);x.fillStyle=encre;x.font=(o&&o.taille?o.taille:(mode==='titre'?24:26))+'px MHOcr';if(o&&o.flou)x.filter='blur('+o.flou+'px)';x.textBaseline='middle';x.textAlign='center';x.fillText(texte,c.width/2,c.height/2);   /* centré, comme dans une cellule de planning (la marge intérieure de MHPlanningOCR écarte les liserés) */
        const d=x.getImageData(0,0,c.width,c.height),img={width:d.width,height:d.height,data:d.data};
        const r=await ocr.lire(img,{x:0,y:0,w:c.width,h:c.height},mode);out.push({mode,texte,fond,lu:r.text,conf:r.conf});
      }
      await ocr.terminer();
      return {lectures:out};
    },ECHANTILLONS);
    const duree=Date.now()-t0;
    const prov=path.join(WEB,'vendor/tesseract/PROVENANCE.txt');res.version=(fs.existsSync(prov)&&(/\b(\d+\.\d+\.\d+)\b/.exec(fs.readFileSync(prov,'utf8'))||[])[1])||(fs.readFileSync(path.join(WEB,'vendor/tesseract/tesseract.min.js'),'utf8').match(/"(\d+\.\d+\.\d+)"/)||[])[1];
    const justes=res.lectures.map(l=>norm(l.lu)===norm(l.texte));
    console.log('Moteur : tesseract.js '+(res.version||'?')+' · '+justes.filter(Boolean).length+' / '+justes.length+' textes lus exactement · '+Math.round(duree/100)/10+' s');
    res.lectures.forEach((l,i)=>console.log('   '+(justes[i]?'=':'≠')+' ['+l.mode+(l.fond!=='#fff'?' sur '+l.fond:'')+(i>=20?' difficile':'')+'] « '+l.texte+' » → « '+l.lu.replace(/\n/g,' ')+' » ('+l.conf+' %)'));
    if(ENREG){
      fs.writeFileSync(REF,JSON.stringify({moteur:'tesseract.js '+res.version,date:new Date().toISOString().slice(0,10),lectures:res.lectures.map((l,i)=>({mode:l.mode,texte:l.texte,fond:l.fond,lu:l.lu,juste:justes[i]}))},null,1)+'\n');
      console.log('  enregistré  '+path.relative(process.cwd(),REF));
    }else{
      const ref=JSON.parse(fs.readFileSync(REF,'utf8'));
      const regress=ref.lectures.map((r,i)=>r.juste&&!justes[i]?r.texte+' ['+r.mode+']':null).filter(Boolean);
      ok(regress.length===0,'aucune régression : chaque texte lu juste par la référence ('+ref.moteur+', '+ref.lectures.filter(r=>r.juste).length+' / '+ref.lectures.length+') est encore lu juste'+(regress.length?' ; perdus : '+regress.join(', '):''));
      ok(justes.filter(Boolean).length>=ref.lectures.filter(r=>r.juste).length,'au moins autant de textes lus exactement que la référence ('+justes.filter(Boolean).length+' / '+ref.lectures.filter(r=>r.juste).length+')');
    }
    ok(manquants.length===0,'hors ligne : chaque fichier demandé par le moteur est embarqué'+(manquants.length?' ; manquants : '+[...new Set(manquants)].join(', '):''));
    ok(ext.length===0,'aucune requête extérieure'+(ext.length?' : '+ext.slice(0,3).join(', '):''));
    ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
    await ctx.close();
  }finally{await b.close();srv.close()}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.8.1 (OCR réel) : OK');process.exit(fails?1:0);
})();
