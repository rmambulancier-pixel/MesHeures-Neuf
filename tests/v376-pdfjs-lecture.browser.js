#!/usr/bin/env node
/*
 * V37.6.0-D — Non-régression de la lecture des PDF après le passage de pdf.js 3.11.174 (vulnérable, CVE-2024-4367) à 6.5.438.
 *
 * Application réelle servie localement, Chromium. Pour chaque PDF de test (tests/fixtures/planning et tests/fixtures/pdf, tous
 * synthétiques) et pour CHAQUE point d'entrée de MesHeures qui lit un PDF, le résultat est comparé à celui que produisait
 * pdf.js 3.11.174 (référence enregistrée : tests/fixtures/pdf/reference-pdfjs-3.11.174.json) :
 *   1. bibliothèque : pages, dimensions, texte et position de chaque élément ;
 *   2. « Importer un PDF » (app-parser.js parsePdfFile) : texte reconstruit ligne par ligne ;
 *   3. ROMI1 (romi-master.js MH_ROMI.extractItemsFromPdf et readFile) : éléments géométriques et valeurs lues ;
 *   4. Planning (app-v372-planning-loader.js charger) : image embarquée d'un scan JPEG ou JPEG 2000, ou rendu de la page ;
 *   5. lecteur spécialisé (specialized-reader.js readBulletin) : rendu de la page puis OCR, valeurs lues (MH_OCR=1).
 * Contrôles propres à la V37.6.0-D : version chargée, façade non remplaçable, worker de la même version, scripts PDF désactivés,
 * doc.destroy() conservé, ancien pdf.js absent.
 *
 * Usage : NODE_PATH=… node tests/v376-pdfjs-lecture.browser.js            (comparaison)
 *         MH_RACINE=<dossier V37.6.0-C> MH_ENREGISTRER=1 node …            (réenregistre la référence avec l'ancienne version)
 *         MH_OCR=1 …                                                         (ajoute l'OCR du bulletin, plus lent)
 * 0 = OK, 1 = échec, 2 = Playwright ou Chromium indisponible.
 */
let chromium;try{({chromium}=require('playwright'))}catch(e){try{({chromium}=require('playwright-core'))}catch(e2){console.log('SKIP : Playwright indisponible');process.exit(2)}}
const LAUNCH=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{};
const http=require('http'),fs=require('fs'),path=require('path');
const RACINE=path.resolve(process.env.MH_RACINE||path.join(__dirname,'..')),WEB=path.join(RACINE,'app/src/main/assets/web');
const REF=path.join(__dirname,'fixtures/pdf/reference-pdfjs-3.11.174.json');
const ENREG=process.env.MH_ENREGISTRER==='1',OCR=process.env.MH_OCR==='1';
const PDFS=[['planning/planning-texte.pdf','texte'],['planning/planning-scan-image.pdf','scan'],['pdf/releve-heures-synthetique.pdf','texte'],
  ['pdf/romi1-texte-synthetique.pdf','romi'],['pdf/bulletin-synthetique.pdf','bulletin'],['pdf/scan-jpeg-synthetique.pdf','scan'],['pdf/scan-jpx-synthetique.pdf','scan']];
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const proche=(a,b,tol)=>Math.abs(a-b)<=tol;

/* Mesures faites dans la page, uniquement avec le code de MesHeures et l'API publique de pdf.js */
async function mesurer(pg,fichier,genre){
  const b64=fs.readFileSync(path.join(__dirname,'fixtures',fichier)).toString('base64');
  return pg.evaluate(async([b64,nom,genre,ocr])=>{
    const octets=()=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const fichier=()=>new File([octets()],nom,{type:'application/pdf'});
    const r2=x=>Math.round(x*100)/100,attendre=ms=>new Promise(res=>setTimeout(res,ms));
    await mhLoadLib('pdf');const lib=window.pdfjsLib;const m={};
    /* 1. bibliothèque */
    const doc=await lib.getDocument({data:octets()}).promise;m.pages=[];
    for(let p=1;p<=doc.numPages;p++){const page=await doc.getPage(p),vp=page.getViewport({scale:1}),tc=await page.getTextContent();
      m.pages.push({l:r2(vp.width),h:r2(vp.height),items:tc.items.filter(i=>'str' in i&&i.str.trim()).map(i=>({s:i.str,x:r2(i.transform[4]),y:r2(i.transform[5])}))})}
    try{doc.destroy()}catch(e){m.destroyErreur=String(e)}
    /* 2. Importer un PDF (app-parser.js) */
    if(genre==='texte'||genre==='romi'||genre==='bulletin'){
      const t=document.getElementById('impTxt');t.value='';parsePdfFile(fichier());
      for(let i=0;i<100&&!t.value;i++)await attendre(50);m.importTexte=t.value}
    /* 3. ROMI1 (romi-master.js) */
    if(genre==='romi'){const ex=await MH_ROMI.extractItemsFromPdf(lib,octets());
      m.romiItems=ex.items.map(i=>({s:i.str,x0:r2(i.x0),x1:r2(i.x1),yc:r2(i.yc),h:r2(i.h)}));
      const rf=await MH_ROMI.readFile(fichier());m.romiLecture={source:rf.source,ok:rf.ok,canonical:rf.canonical,statuts:Object.fromEntries(Object.entries(rf.fields||{}).map(([k,v])=>[k,v&&v.status]))}}
    /* 4. Planning (chargeur) */
    if(genre==='scan'||genre==='texte'){
      const o=octets(),sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',o))].map(x=>x.toString(16).padStart(2,'0')).join('');
      const c=await MHPlanningLoader.charger({source:{sha256:sha,format:'pdf',localRef:'test'}},
        {imp:{sources:{url:async()=>'test:'+nom}},fetch:async()=>({ok:true,arrayBuffer:async()=>o.slice().buffer})});
      if(!c.ok)m.planning={erreur:c.code||c.message||'échec'};
      else{const d=c.image.data;let s=0,sombres=0;for(let i=0;i<d.length;i+=4){const v=(d[i]+d[i+1]+d[i+2])/3;s+=v;if(v<128)sombres++}const n=d.length/4;
        m.planning={l:c.image.width,h:c.image.height,largeur:c.largeurOrientee,hauteur:c.hauteurOrientee,pages:c.pages,luminance:r2(s/n),sombres:r2(100*sombres/n)}}}
    /* 5. lecteur spécialisé : rendu puis OCR */
    if(genre==='bulletin'&&ocr){const res=await MHSpecializedReader.readBulletin(fichier(),lib);
      m.bulletin=Object.fromEntries(Object.entries(res.fields||{}).map(([k,v])=>[k,v&&typeof v==='object'&&'value' in v?v.value:v]))}
    return m},[b64,path.basename(fichier),genre,OCR]);
}

(async()=>{
  await new Promise(r=>srv.listen(0,r));let b;
  try{b=await chromium.launch(LAUNCH)}catch(e){console.log('SKIP : Chromium introuvable');srv.close();process.exit(2)}
  const ref=ENREG?{pdfjs:null,mesures:{}}:JSON.parse(fs.readFileSync(REF,'utf8'));
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915}}),pg=await ctx.newPage(),errs=[],requetes=[];
    pg.on('pageerror',e=>errs.push(e.message));pg.on('request',q=>requetes.push(q.url()));
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(800);
    const version=await pg.evaluate(async()=>{await mhLoadLib('pdf');const l=window.pdfjsLib;if(l.pret)await l.pret;return l.version});
    console.log('Application : '+RACINE+' · pdf.js '+version);
    if(ENREG)ref.pdfjs=version;
    else{
      console.log('V37.6.0-D : version et intégration');
      ok(version==='6.5.438','pdf.js 6.5.438 chargé (au lieu de 3.11.174) : '+version);
      const v=await pg.evaluate(async()=>{const l=window.pdfjsLib,av=l;try{window.pdfjsLib={getDocument(){}}}catch(e){}
        let ecritureRefusee=window.pdfjsLib===av;
        await mhLoadLib('pdf');const meme=window.pdfjsLib===av;
        return {facade:!!l.__mhChargeur,ecritureRefusee,meme,alias:window['pdfjs-dist/build/pdf']===av,worker:l.GlobalWorkerOptions.workerSrc,
          workerForce:(l.GlobalWorkerOptions.workerSrc='vendor/pdfjs/pdf.worker.min.js',l.GlobalWorkerOptions.workerSrc),util:l.Util.transform([1,0,0,1,0,0],[2,0,0,2,3,4]).join(',')}}).catch(e=>({erreur:String(e)}));
      ok(v.facade&&v.ecritureRefusee&&v.meme&&v.alias,'façade unique : non remplaçable, conservée après rechargement par mhLoadLib, alias UMD identique');
      ok(/pdf-6\.5\.438\.worker\.module\.js$/.test(v.worker||'')&&v.workerForce===v.worker,'worker imposé : pdf-6.5.438.worker.module.js, même si un module demande l’ancien worker');
      ok(v.util==='2,0,0,2,3,4','Util.transform disponible (lecture ROMI1)');
    }
    for(const [f,genre] of PDFS){
      const m=await mesurer(pg,f,genre);
      if(ENREG){ref.mesures[f]=m;console.log('  enregistré  '+f);continue}
      const r=ref.mesures[f];console.log(f);
      ok(m.pages.length===r.pages.length&&m.pages.every((p,i)=>p.l===r.pages[i].l&&p.h===r.pages[i].h),'pages et dimensions identiques ('+m.pages.length+' page(s))');
      const txt=x=>x.pages.map(p=>p.items.map(i=>i.s).join('|')).join('§');
      ok(txt(m)===txt(r),'texte identique, élément par élément ('+m.pages.reduce((s,p)=>s+p.items.length,0)+' éléments)');
      ok(m.pages.every((p,i)=>p.items.every((it,j)=>proche(it.x,r.pages[i].items[j].x,0.5)&&proche(it.y,r.pages[i].items[j].y,0.5))),'positions identiques (écart ≤ 0,5 pt)');
      ok(!m.destroyErreur,'doc.destroy() disponible, comme avec pdf.js 3');
      if('importTexte' in r)ok(m.importTexte===r.importTexte&&m.importTexte.trim().length>0,'« Importer un PDF » : texte reconstruit identique ('+m.importTexte.split('\n').filter(Boolean).length+' lignes)');
      if(r.romiItems){ok(JSON.stringify(m.romiItems.map(i=>i.s))===JSON.stringify(r.romiItems.map(i=>i.s))&&m.romiItems.every((it,j)=>['x0','x1','yc','h'].every(k=>proche(it[k],r.romiItems[j][k],0.5))),'ROMI1 : éléments géométriques identiques ('+m.romiItems.length+')');
        ok(JSON.stringify(m.romiLecture)===JSON.stringify(r.romiLecture),'ROMI1 : lecture identique (source '+m.romiLecture.source+', '+Object.values(m.romiLecture.canonical||{}).filter(x=>x!=null).length+' valeurs canoniques)')}
      if(r.planning){const a=m.planning,c=r.planning;
        ok(!a.erreur&&a.l===c.l&&a.h===c.h&&a.largeur===c.largeur&&a.hauteur===c.hauteur&&a.pages===c.pages,'Planning : image analysée de même taille ('+a.l+'×'+a.h+', original '+a.largeur+'×'+a.hauteur+')');
        ok(proche(a.luminance,c.luminance,2)&&proche(a.sombres,c.sombres,1),'Planning : même contenu d’image (luminance '+a.luminance+' / '+c.luminance+', sombres '+a.sombres+' % / '+c.sombres+' %)')}
      /* V38.0.0 : évolutions voulues du lecteur depuis l'enregistrement de la référence (lecteur de la V37.6.0-C) : champ « taux »
         ajouté (chantier 1) ; « Net a payer 2 512,77 » maintenant lu (chantier 5, l'ancien lecteur ne connaissait que « Net payé »).
         Tous les autres champs doivent rester identiques. */
      if(OCR&&r.bulletin){const v=JSON.parse(JSON.stringify(m.bulletin||{})),evol=[];
        if('taux' in v&&!('taux' in r.bulletin)){evol.push('taux '+v.taux);delete v.taux}
        if(r.bulletin.net===null&&v.net===2512.77){evol.push('net 2512.77');v.net=null}
        ok(JSON.stringify(v)===JSON.stringify(r.bulletin)&&evol.length===2,'bulletin (rendu + OCR) : mêmes valeurs lues ('+Object.keys(m.bulletin||{}).length+' champs), évolutions V38 : '+evol.join(', '))}
    }
    if(!ENREG){
      ok(!requetes.some(u=>/vendor\/pdfjs\/pdf\.worker\.min\.js/.test(u)),'l’ancien worker n’est jamais demandé');
      ok(!requetes.some(u=>/quickjs/.test(u)),'aucun moteur de scripts PDF chargé (quickjs absent)');
      ok(!errs.length,'aucune erreur JavaScript '+errs.join(' | '));
    }
    await ctx.close();
  }finally{await b.close();srv.close()}
  if(ENREG){fs.writeFileSync(REF,JSON.stringify(ref,null,1)+'\n');console.log('Référence écrite : '+REF+' (pdf.js '+ref.pdfjs+')');process.exit(0)}
  console.log(fails?`\n${fails} échec(s)`:'\nTest navigateur V37.6.0-D (lecture des PDF, pdf.js 6.5.438) : OK');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
