/* MesHeures V36.2 — lecteur spécialisé des 2 maquettes fixes.
 * Entrée: PDF. Rendu interne: 4x. Lecture: petites zones connues uniquement.
 * Aucun OCR pleine page. Les champs non lisibles restent absents/vides.
 */
(function(root){
'use strict';

const PDF_W=595.32, PDF_H=841.92, SCALE=4;
const TESS=(_mhLibSrc&&_mhLibSrc.tesseractWorker)||'vendor/tesseract/worker.min.js';
const CORE=(_mhLibSrc&&_mhLibSrc.tesseractCore)||'vendor/tesseract/core';
const LANG=(_mhLibSrc&&_mhLibSrc.tesseractLang)||'vendor/tesseract/lang';

function num(v){
  const s=String(v==null?'':v).replace(/\s+/g,'').replace(/,/g,'.');
  const m=s.match(/-?\d+(?:\.\d+)?/);
  return m?Number(m[0]):null;
}
function nums(v){
  return (String(v==null?'':v).replace(/\s+/g,' ').match(/-?\d+(?:[.,]\d+)?/g)||[])
    .map(num).filter(Number.isFinite);
}
function unique(a){return [...new Set(a.map(x=>Math.round(x*100)/100))]}

async function makeWorker(){
  if(typeof root.mhLoadLib!=='function')throw new Error('Bibliothèque OCR indisponible');
  await root.mhLoadLib('tesseract');
  if(!root.Tesseract)throw new Error('Tesseract indisponible');
  return root.Tesseract.createWorker('fra',1,{workerPath:TESS,corePath:CORE,langPath:LANG});
}

async function renderPdf(file,lib){
  const buf=new Uint8Array(await file.arrayBuffer());
  const pdf=await lib.getDocument({data:buf}).promise;
  const pages=[];
  for(let p=1;p<=pdf.numPages;p++){
    const page=await pdf.getPage(p);
    const vp=page.getViewport({scale:SCALE});
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
    await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;
    pages.push(canvas);
  }
  return pages;
}

function crop(canvas,z){
  const c=document.createElement('canvas');
  c.width=Math.max(8,Math.round((z.x1-z.x0)*SCALE));
  c.height=Math.max(8,Math.round((z.y1-z.y0)*SCALE));
  c.getContext('2d').drawImage(canvas,
    Math.round(z.x0*SCALE),Math.round(z.y0*SCALE),c.width,c.height,
    0,0,c.width,c.height);
  effacerTraits(c);
  return c;
}
/* V39.3.4-B : efface les traits du tableau pris dans la zone (colonne sombre sur plus de 80 % de la hauteur, ligne
   sombre sur plus de 80 % de la largeur). Constaté le 12/12/2026 sur le téléphone : le bord droit de la case vide
   « CP N-1 acquis » (x ≈ 481,8 pt, dans la zone 441–483) était lu « 1 », d'où « CP N-1 incohérent » et l'enregistrement
   bloqué. Un chiffre n'occupe jamais 80 % de la hauteur ni de la largeur d'une zone. */
function effacerTraits(c){
  try{
    const g=c.getContext('2d'),W=c.width,H=c.height,d=g.getImageData(0,0,W,H),p=d.data,sombre=i=>p[i]+p[i+1]+p[i+2]<384;
    const col=new Array(W).fill(0),lig=new Array(H).fill(0);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(sombre((y*W+x)*4)){col[x]++;lig[y]++}
    let touche=false;
    /* le trait et ses 2 voisins de chaque côté (bord adouci du rendu), sinon il reste un filet lu « 1 » */
    const X=new Set(),Y=new Set();
    for(let x=0;x<W;x++)if(col[x]>=0.8*H)for(let k=-2;k<=2;k++)if(x+k>=0&&x+k<W)X.add(x+k);
    for(let y=0;y<H;y++)if(lig[y]>=0.8*W)for(let k=-2;k<=2;k++)if(y+k>=0&&y+k<H)Y.add(y+k);
    for(const x of X){touche=true;for(let y=0;y<H;y++){const i=(y*W+x)*4;p[i]=p[i+1]=p[i+2]=255}}
    for(const y of Y){touche=true;for(let x=0;x<W;x++){const i=(y*W+x)*4;p[i]=p[i+1]=p[i+2]=255}}
    if(touche)g.putImageData(d,0,0);
  }catch(e){}
  return c;
}

async function ocr(worker,canvas,{numeric=true,psm=6}={}){
  await worker.setParameters({
    tessedit_pageseg_mode:String(psm),
    tessedit_char_whitelist:numeric?'0123456789,.-':''
  });
  const r=await worker.recognize(canvas);
  return String(r.data&&r.data.text||'').trim();
}

async function readNum(worker,canvas,z,opts){
  const text=await ocr(worker,crop(canvas,z),opts);
  const a=nums(text);
  if(a.length!==1)return {value:null,raw:text};
  return {value:a[0],raw:text};
}

async function readMany(worker,canvas,z,opts){
  const text=await ocr(worker,crop(canvas,z),opts);
  return {values:nums(text),raw:text};
}

async function readText(worker,canvas,z){
  return ocr(worker,crop(canvas,z),{numeric:false,psm:7});
}

function field(key,label,kind,min,max,allowEmpty,value,raw,zone){
  const out={key,label,status:'missing',value:null,sources:raw? [{page:zone.p,x:zone.x0,y:zone.y0,text:raw,zone:[zone.x0,zone.y0,zone.x1,zone.y1]}]:[]};
  if(value==null){
    if(allowEmpty){out.status='empty';out.reason='cellule vide dans le document'}
    return out;
  }
  if(!Number.isFinite(value)){out.status='implausible';out.reason='valeur non numérique';return out}
  if(value<min||value>max){out.status='implausible';out.value=value;out.reason='hors bornes ['+min+' ; '+max+']';return out}
  if(kind==='int'&&!Number.isInteger(value)){out.status='implausible';out.value=value;out.reason='entier attendu';return out}
  out.status='ok';out.value=Math.round(value*100)/100;return out;
}

function dateField(key,label,value,raw,z){
  const out={key,label,status:'missing',value:null,sources:raw?[{page:z.p,x:z.x0,y:z.y0,text:raw,zone:[z.x0,z.y0,z.x1,z.y1]}]:[]};
  if(!value){out.status='missing';return out}
  out.status='ok';out.value=value;return out;
}
function parsePeriod(t){
  const m=String(t||'').match(/du\s+(\d{2})\/(\d{2})\/(\d{4})\s+au\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if(!m)return null;
  return {start:`${m[3]}-${m[2]}-${m[1]}`,end:`${m[6]}-${m[5]}-${m[4]}`};
}

const Z={
 period:{p:1,x0:350,y0:15,x1:480,y1:30},
 tteP:{p:1,x0:480,y0:57,x1:522,y1:70}, tteY:{p:1,x0:525,y0:57,x1:570,y1:70},
 presP:{p:1,x0:480,y0:72,x1:522,y1:84}, presY:{p:1,x0:525,y0:72,x1:570,y1:84},
 hsP:{p:1,x0:480,y0:84,x1:522,y1:98}, hsY:{p:1,x0:525,y0:84,x1:570,y1:98},
 cpN1Open:{p:1,x0:397,y0:112,x1:439,y1:124},cpN1Acq:{p:1,x0:441,y0:112,x1:483,y1:124},cpN1Taken:{p:1,x0:487,y0:112,x1:510,y1:124},cpN1Bal:{p:1,x0:530,y0:112,x1:570,y1:124},
 cpNOpen:{p:1,x0:397,y0:124,x1:439,y1:136},cpNAcq:{p:1,x0:441,y0:124,x1:483,y1:136},cpNTaken:{p:1,x0:487,y0:124,x1:510,y1:136},cpNBal:{p:1,x0:530,y0:124,x1:570,y1:136},
 rcPrev:{p:1,x0:397,y0:136,x1:439,y1:149},rcAcq:{p:1,x0:441,y0:136,x1:483,y1:149},rcTaken:{p:1,x0:487,y0:136,x1:510,y1:149},rcBal:{p:1,x0:530,y0:136,x1:570,y1:149},
 salary:{p:1,x0:380,y0:217,x1:430,y1:226},ampl:{p:1,x0:345,y0:227,x1:385,y1:238},
 hs125E:{p:1,x0:345,y0:250,x1:385,y1:260},hs125P:{p:1,x0:390,y0:250,x1:430,y1:260},
 hs150E:{p:1,x0:345,y0:261,x1:385,y1:271},hs150RC:{p:1,x0:525,y0:261,x1:570,y1:271},
 prime:{p:1,x0:430,y0:273,x1:470,y1:283},habil:{p:1,x0:390,y0:284,x1:430,y1:294},
 mealRow:{p:1,x0:330,y0:295,x1:435,y1:317}
};

/* V39.3.4 — tableau des éléments de paie du relevé de clôture : lignes repérées par leur LIBELLÉ, plus par une hauteur
   fixe. Le ROMI1 « Novembre 2026 » (19/10 → 29/11) ajoute « Heures normales » et « Indemnité(s) Dimanche & Jour(s)
   Fériés », n'a pas de ligne HS 150 %, et tout le tableau est descendu d'environ 8 pt : les zones fixes lisaient
   « 3 » pour le salaire de base, 0,42 pour les HS 125 %, 1 pour l'habillage, 20 et 16 repas (réel : 151,67 ; 14,67 ;
   26 ; 16 et 7). Le libellé est lu par OCR (souvent abîmé : « Saaredsse », « dergas »), d'où des motifs tolérants. */
const LIGNES_PAIE=[
  ['hs125',/125/],['hs150',/150/],
  ['ampl',/d[ée]p|ampl|mplit/i],
  ['normales',/norm|ormal|nomai|nomal/i],
  ['prime',/prime|anci|ncien|cienn|^\W*p\s*me/i],
  ['dimanche',/dimanch|f[ée]ri|jour/i],
  ['habil',/habil|d[ée]sha/i],
  ['acompte',/acompt|compte/i],
  ['repasU',/uni[qg]?u?e|unq|unig/i],
  ['repas',/repas|rgas|epas|rep/i],
  ['salaire',/sal|saa|salai|de\s*bas|de\s*be\b/i]
];
/* lignes OCR [{y0,y1,label,texte}] → {cle:{y0,y1}}. En-tête : « Base » et « Taux » ou « Montant » sur la ligne entière.
   Une ligne = une clé, la première qui correspond ; une ligne non reconnue juste après « repas » = repas unique. */
function classerLignesPaie(lignes){
  const out={};let prec=null;
  for(const l of lignes||[]){
    const t=String(l.label||'').replace(/\s+/g,''),tout=String(l.texte||l.label||'');
    if(!out.entete&&/base/i.test(tout)&&/taux|montant/i.test(tout)){out.entete={y0:l.y0,y1:l.y1};prec='entete';continue}
    let k=null;for(const [kk,re] of LIGNES_PAIE){if(!out[kk]&&re.test(t)){k=kk;break}}
    if(!k&&prec==='repas'&&!out.repasU&&t.length>2)k='repasU';
    if(k)out[k]={y0:l.y0,y1:l.y1};
    prec=k;
  }
  return out;
}
const COLS={baseH:[343,388],base:[388,432],taux:[432,472],rc:[523,570]};
/* cellule d'une ligne : plusieurs modes de découpage Tesseract (un « 7,00 » seul est parfois rendu vide en mode ligne) */
async function lireCellule(w,canvas,z,seul){
  let r={value:null,raw:''};
  for(const psm of seul?[7]:[7,6,8]){r=await readNum(w,canvas,z,{numeric:true,psm});if(r.value!=null)return r}
  return r;
}
async function lignesTableauPaie(w,canvas){
  const z={p:1,x0:40,y0:195,x1:570,y1:345},c=crop(canvas,z);
  await w.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});
  const r=await w.recognize(c,{},{blocks:true}),out=[];
  for(const b of (r.data&&r.data.blocks)||[])for(const p of b.paragraphs||[])for(const l of p.lines||[]){
    const mots=(l.words||[]).filter(x=>x.bbox&&x.bbox.x0/SCALE+z.x0<340);
    out.push({y0:l.bbox.y0/SCALE+z.y0,y1:l.bbox.y1/SCALE+z.y0,label:mots.map(x=>x.text).join(' '),texte:String(l.text||'').trim()});
  }
  return out;
}

async function readRomi1(file,lib){
  const pages=await renderPdf(file,lib),w=await makeWorker();
  try{
    const c=pages[0];
    const periodRaw=await readText(w,c,Z.period),per=parsePeriod(periodRaw);
    const fields={};
    /* V37.9.1 : ancre de la maquette (« du jj/mm/aaaa au jj/mm/aaaa » à sa place). Sans elle, ce n'est pas le relevé de
       clôture : les autres zones tomberaient sur d'autres cases (décompte journalier : « HS 125 % éligibles 2,06 » était
       le forfait habillage). Aucune zone n'est lue, aucune valeur n'est reprise. */
    if(!per){
      for(const k of ['periodStart','periodEnd','ttePeriodH','presenceDays','hsPeriodH','tteYearH','hsYearH','presenceYearDays','cpN1PreviousBalance','cpN1Acquired','cpN1Taken','cpN1Balance','cpNPreviousBalance','cpNAcquired','cpNTaken','cpNBalance','rcPreviousH','rcAcquiredH','rcTakenH','rcBalanceH','salaryBaseH','amplitudeOverH','hs125EligibleH','hs125PaidH','hs125ToRcH','hs150EligibleH','hs150PaidH','hs150ToRcH','seniorityPct','habillageEur','mealCount','uniqueMealCount'])
        fields[k]={key:k,status:'missing',value:null,sources:[]};
      fields.periodStart.sources=[{page:1,text:periodRaw,zone:[Z.period.x0,Z.period.y0,Z.period.x1,Z.period.y1]}];
      const why='Document non reconnu : ce n’est pas le relevé de clôture ROMI1 (période « du … au … » introuvable). Aucune valeur n’est reprise.';
      return {fields,check:{ok:false,blocking:[{key:'document',why}],warnings:[]},canonical:{},cells:[],ok:false,nonReconnu:true,source:'zones',note:why,pdfInfo:{pages:pages.length,width:PDF_W,height:PDF_H}};
    }
    fields.periodStart=dateField('periodStart','Début de période',per&&per.start,periodRaw,Z.period);
    fields.periodEnd=dateField('periodEnd','Fin de période',per&&per.end,periodRaw,Z.period);
    const spec=[
      ['ttePeriodH','TTE période (h)','num',0,400,false,'tteP'],['presenceDays','Jours de présence','int',0,31,false,'presP'],['hsPeriodH','HS période (h)','num',0,200,false,'hsP'],
      ['tteYearH','TTE cumul année (h)','num',0,3000,false,'tteY'],['hsYearH','HS cumul année (h)','num',0,1000,false,'hsY'],['presenceYearDays','Jours présence année','int',0,366,false,'presY'],
      ['cpN1PreviousBalance','CP N-1 solde d’ouverture (j)','num',0,60,false,'cpN1Open'],['cpN1Acquired','CP N-1 acquis (j)','num',0,60,true,'cpN1Acq'],['cpN1Taken','CP N-1 pris (j)','num',0,60,true,'cpN1Taken'],['cpN1Balance','CP N-1 solde (j)','num',0,60,false,'cpN1Bal'],
      ['cpNPreviousBalance','CP N solde d’ouverture (j)','num',0,60,false,'cpNOpen'],['cpNAcquired','CP N acquis (j)','num',0,60,true,'cpNAcq'],['cpNTaken','CP N pris (j)','num',0,60,true,'cpNTaken'],['cpNBalance','CP N solde (j)','num',0,60,false,'cpNBal'],
      ['rcPreviousH','RC solde antérieur (h)','num',-1000,1000,false,'rcPrev'],['rcAcquiredH','RC acquis (h)','num',0,500,true,'rcAcq'],['rcTakenH','RC pris (h)','num',0,1000,true,'rcTaken'],['rcBalanceH','RC cumulé (h)','num',-1000,1000,false,'rcBal'],
      ['salaryBaseH','Salaire de base (h)','num',0,400,false,'salary'],['amplitudeOverH','Dépassement amplitude 100% (h, col. Base H.)','num',0,50,true,'ampl'],
      ['hs125EligibleH','HS 125 % éligibles (h, col. Base H.)','num',0,200,false,'hs125E'],['hs125PaidH','HS 125 % payées (h, col. Base)','num',0,200,true,'hs125P'],['hs125ToRcH','HS 125 % versées en RC (h, col. R.C.)','num',0,200,true,null],
      ['hs150EligibleH','HS 150 % éligibles (h, col. Base H.)','num',0,200,false,'hs150E'],['hs150PaidH','HS 150 % payées (h, col. Base)','num',0,200,true,null],['hs150ToRcH','HS 150 % versées en RC (h, col. R.C.)','num',0,200,true,'hs150RC'],
      ['seniorityPct','Prime ancienneté (%, col. Taux)','num',0,30,false,'prime'],['habillageEur','Habillage / déshabillage (€)','num',0,1000,false,'habil']
    ];
    /* V39.3.4 : lignes du tableau de paie repérées par leur libellé (repli : zones fixes de l'ancienne maquette) */
    const lignesPaie=await lignesTableauPaie(w,c),L=classerLignesPaie(lignesPaie);
    /* lecture par lignes dès que la structure est reconnue (au moins 3 lignes clés, dont le salaire de base) */
    const parLignes=!!L.salaire&&['hs125','prime','habil','repas','ampl'].filter(k=>L[k]).length>=3;
    const LZ={salary:['salaire','base'],ampl:['ampl','baseH'],hs125E:['hs125','baseH'],hs125P:['hs125','base'],hs150E:['hs150','baseH'],hs150RC:['hs150','rc'],prime:['prime','taux'],habil:['habil','base']};
    const zoneLigne=(ligne,col)=>({p:1,x0:COLS[col][0],y0:ligne.y0-0.8,x1:COLS[col][1],y1:ligne.y1+0.8});
    const absente=k=>({salary:0,ampl:1,hs125E:1,hs125P:1,hs150E:1,hs150RC:1,prime:0,habil:0}[k]);
    for(const [k,l,kind,min,max,empty,zk] of spec){
      if(!zk){fields[k]=field(k,l,kind,min,max,empty,null,'',{p:1,x0:0,y0:0,x1:0,y1:0});continue}
      if(parLignes&&LZ[zk]){
        const [lg,col]=LZ[zk],ligne=L[lg];
        if(!ligne){fields[k]=absente(zk)?{key:k,label:l,status:'empty',value:null,reason:'ligne absente du document',sources:[]}:field(k,l,kind,min,max,false,null,'',{p:1,x0:0,y0:0,x1:0,y1:0});continue}
        const z=zoneLigne(ligne,col),r=await lireCellule(w,c,z,col==='rc');   /* colonne R.C. souvent vide : pas de relecture (bruit) */
        fields[k]=field(k,l,kind,min,max,empty||!!absente(zk),r.value,r.raw,z);continue;
      }
      const z=Z[zk],r=await readNum(w,c,z,{numeric:true,psm:6});
      fields[k]=field(k,l,kind,min,max,empty,r.value,r.raw,z);
    }
    if(parLignes){
      for(const [k,lg,lab] of [['mealCount','repas','Indemnités de repas (nb)'],['uniqueMealCount','repasU','Repas unique (nb)']]){
        const ligne=L[lg];
        if(!ligne){fields[k]={key:k,label:lab,status:'empty',value:null,reason:'ligne absente du document',sources:[]};continue}
        const z=zoneLigne(ligne,'base'),r=await lireCellule(w,c,z);
        fields[k]=field(k,lab,'num',0,62,true,r.value,r.raw,z);
      }
    }else{
      const mr=await readMany(w,c,Z.mealRow,{numeric:true,psm:11});
      const meals=mr.values;
      fields.mealCount=field('mealCount','Indemnités de repas (nb)','num',0,62,false,meals[0],mr.raw,Z.mealRow);
      fields.uniqueMealCount=field('uniqueMealCount','Repas unique (nb)','num',0,62,false,meals[1],mr.raw,Z.mealRow);
    }
    // Champs explicitement vides dans cette maquette: aucune cellule ne contient une valeur.
    fields.cpN1Acquired=fields.cpN1Acquired.status==='missing'?{...fields.cpN1Acquired,status:'empty',reason:'cellule vide dans le document'}:fields.cpN1Acquired;
    fields.cpNTaken=fields.cpNTaken.status==='missing'?{...fields.cpNTaken,status:'empty',reason:'cellule vide dans le document'}:fields.cpNTaken;
    fields.rcTakenH=fields.rcTakenH.status==='missing'?{...fields.rcTakenH,status:'empty',reason:'cellule vide dans le document'}:fields.rcTakenH;
    if(parLignes&&L.hs125){const z=zoneLigne(L.hs125,'rc'),r=await lireCellule(w,c,z,true);fields.hs125ToRcH=field('hs125ToRcH','HS 125 % versées en RC (h, col. R.C.)','num',0,200,true,r.value,r.raw,z)}
    else fields.hs125ToRcH={key:'hs125ToRcH',label:'HS 125 % versées en RC (h, col. R.C.)',status:'empty',value:null,reason:'cellule vide dans le document',sources:[]};
    fields.hs150PaidH={key:'hs150PaidH',label:'HS 150 % payées (h, col. Base)',status:'empty',value:null,reason:'cellule vide dans le document',sources:[]};
    const required=['periodStart','periodEnd','ttePeriodH','presenceDays','hsPeriodH','tteYearH','hsYearH','presenceYearDays','cpN1PreviousBalance','cpN1Acquired','cpN1Taken','cpN1Balance','cpNPreviousBalance','cpNAcquired','cpNTaken','cpNBalance','rcPreviousH','rcAcquiredH','rcTakenH','rcBalanceH','salaryBaseH','amplitudeOverH','hs125EligibleH','hs125PaidH','hs125ToRcH','hs150EligibleH','hs150PaidH','hs150ToRcH','seniorityPct','habillageEur','mealCount','uniqueMealCount'];
    const blocking=[];const warnings=[];
    const okOrEmpty=k=>fields[k]&&(['ok','empty'].includes(fields[k].status));
    required.forEach(k=>{if(!okOrEmpty(k))blocking.push({key:k,why:fields[k]?fields[k].status+(fields[k].reason?' : '+fields[k].reason:''):'missing'})});
    const v=k=>fields[k]&&fields[k].status==='ok'?fields[k].value:null,z=k=>fields[k]&&fields[k].status==='empty'?0:v(k);
    if(v('periodStart')&&v('periodEnd')){const d=(Date.parse(v('periodEnd'))-Date.parse(v('periodStart')))/864e5;if(d<0||d>62)blocking.push({key:'periodEnd',why:'période invalide'});else if(d!==27)warnings.push({key:'periodEnd',why:'période de '+(d+1)+' jours (28 attendus)'});}
    const pair=(a,b,msg)=>{if(v(a)!=null&&v(b)!=null&&v(a)>v(b))blocking.push({key:a,why:'incohérent : '+msg})};
    pair('presenceDays','presenceYearDays','présence période > année');pair('ttePeriodH','tteYearH','TTE période > année');pair('hsPeriodH','hsYearH','HS période > année');pair('hsPeriodH','ttePeriodH','HS période > TTE période');
    const roll=(a,b,c,d,label,tol)=>{if(v(a)!=null&&v(d)!=null) {const lhs=v(a)+z(b)-Math.abs(z(c));if(Math.abs(lhs-v(d))>tol)blocking.push({key:d,why:'incohérent : '+label})}};
    roll('cpN1PreviousBalance','cpN1Acquired','cpN1Taken','cpN1Balance','CP N-1',0.01);roll('cpNPreviousBalance','cpNAcquired','cpNTaken','cpNBalance','CP N',0.01);roll('rcPreviousH','rcAcquiredH','rcTakenH','rcBalanceH','RC',0.05);
    const split=(a,b,c,label)=>{if(v(a)!=null){const lhs=v(a),rhs=z(b)+z(c);if(Math.abs(lhs-rhs)>0.01)blocking.push({key:a,why:'incohérent : '+label+' éligibles ≠ payées + RC'})}};
    split('hs125EligibleH','hs125PaidH','hs125ToRcH','HS 125 %');split('hs150EligibleH','hs150PaidH','hs150ToRcH','HS 150 %');
    if(v('hsPeriodH')!=null&&v('hs125EligibleH')!=null&&v('hs150EligibleH')!=null&&v('hsPeriodH')+0.05<v('hs125EligibleH')+v('hs150EligibleH'))blocking.push({key:'hsPeriodH',why:'incohérent : HS période < HS 125 + HS 150'});
    const canonical={};required.forEach(k=>canonical[k]=fields[k]&&fields[k].status==='ok'?fields[k].value:null);
    return {fields,check:{ok:blocking.length===0,blocking,warnings},canonical,cells:[],ok:blocking.length===0,source:'zones',lignesPaie:{lues:lignesPaie.map(x=>Math.round(x.y0)+' '+x.label),reperees:L,parLignes},note:'Lecture spécialisée des zones ROMI1 — aucun OCR pleine page.',pdfInfo:{pages:pages.length,width:PDF_W,height:PDF_H,scale:SCALE},fileName:file.name,textStats:{cells:0,numeric:0,chars:0}};
  }finally{try{await w.terminate()}catch(e){}}
}


/*
 * BULLETIN — lecture géométrique
 *
 * Même moteur de cellules/colonnes que ROMI1 :
 *   PDF -> Tesseract -> items bbox -> MH_ROMI.analyzeItems()
 *
 * Aucun calibrage de petites zones.
 */


/*
 * BULLETIN — OCR géométrique ROMI1
 *
 * PDF image
 *   -> Tesseract mots + bbox
 *   -> reconstruction lignes/cellules
 *   -> MH_ROMI.analyzeItems()
 *
 * Important :
 * Tesseract fournit des MOTS.
 * ROMI1 travaille sur des CELLULES.
 * On reconstruit donc les cellules avant d'appeler le moteur ROMI1.
 */

function buildOcrCells(words){
  const clean=[];

  for(const w of (words||[])){
    const text=String(w&&w.text||'').trim();
    const b=w&&w.bbox;
    if(!text||!b)continue;

    clean.push({
      text,
      x0:b.x0/SCALE,
      x1:b.x1/SCALE,
      y0:b.y0/SCALE,
      y1:b.y1/SCALE,
      yc:((b.y0+b.y1)/2)/SCALE,
      h:Math.max(1,(b.y1-b.y0)/SCALE)
    });
  }

  /*
   * 1 — reconstruction des lignes.
   *
   * Tesseract travaille en pixels, puis on repasse en points PDF.
   * Deux mots appartiennent à la même ligne si leurs centres verticaux
   * sont suffisamment proches.
   */
  const rows=[];

  for(const w of clean.sort((a,b)=>a.yc-b.yc||a.x0-b.x0)){
    let row=null;

    for(const r of rows){
      const tol=Math.max(2,0.65*Math.min(r.h,w.h));
      if(Math.abs(r.yc-w.yc)<=tol){
        row=r;
        break;
      }
    }

    if(row){
      row.words.push(w);
      row.yc=(row.yc*(row.words.length-1)+w.yc)/row.words.length;
      row.h=Math.max(row.h,w.h);
    }else{
      rows.push({
        yc:w.yc,
        h:w.h,
        words:[w]
      });
    }
  }

  /*
   * 2 — reconstruction des cellules.
   *
   * Petit espace = même cellule.
   * Gros espace = nouvelle cellule / nouvelle colonne.
   *
   * Le seuil est volontairement plus large que celui du buildCells()
   * de ROMI1, car Tesseract fragmente beaucoup plus les mots.
   */
  const cells=[];

  for(const row of rows.sort((a,b)=>a.yc-b.yc)){
    row.words.sort((a,b)=>a.x0-b.x0);

    let cur=null;

    for(const w of row.words){
      if(!cur){
        cur={
          words:[w],
          x0:w.x0,
          x1:w.x1,
          yc:row.yc,
          h:w.h
        };
        continue;
      }

      const gap=w.x0-cur.x1;
      const h=Math.max(cur.h,w.h);

      /*
       * Règle de séparation :
       *
       * - <= 1.25 hauteur : même cellule
       * - > 1.25 hauteur : nouvelle cellule
       *
       * Cela permet de reconstruire :
       *   "Heures" + "T.T.E." -> "Heures T.T.E."
       *   "Base" + "H."        -> "Base H."
       * tout en séparant les colonnes numériques.
       */
      if(gap<=1.25*h){
        cur.words.push(w);
        cur.x1=Math.max(cur.x1,w.x1);
        cur.h=Math.max(cur.h,w.h);
      }else{
        cells.push(cur);
        cur={
          words:[w],
          x0:w.x0,
          x1:w.x1,
          yc:row.yc,
          h:w.h
        };
      }
    }

    if(cur)cells.push(cur);
  }

  /*
   * 3 — conversion en items compatibles avec ROMI1.
   */
  return cells.map(c=>({
    p:c.p||1,
    str:c.words.map(w=>w.text).join(' ').replace(/\s+/g,' ').trim(),
    x0:c.x0,
    x1:c.x1,
    yc:c.yc,
    h:c.h,
    src:'ocr-cell'
  }));
}



/*
 * BULLETIN V2
 *
 * PDF image
 * -> Tesseract OCR
 * -> lignes OCR + bbox
 * -> schéma spécifique BULLETIN
 *
 * IMPORTANT :
 * Ce parseur ne force plus le bulletin de salaire
 * dans le schéma ROMI1.
 */

function bulletinNum(v){
  if(v==null)return null;

  let t=String(v)
    .replace(/\u00a0/g,' ')
    .replace(/\s/g,'')
    .replace(',','.');

  if(!/^-?\d+(?:\.\d+)?$/.test(t))return null;

  const n=Number(t);
  return Number.isFinite(n)?n:null;
}

function bulletinNumbers(text){
  const s=String(text||'')
    .replace(/\u00a0/g,' ');

  /*
   * Accepte :
   * 151.67
   * 151,67
   * 3 253.01
   * 3 253,01
   * 29.00
   */
  const re=/-?\d{1,3}(?:[ .]\d{3})*(?:[,.]\d+)?|-?\d+(?:[,.]\d+)?/g;

  return (s.match(re)||[])
    .map(x=>bulletinNum(x.replace(/ /g,'')))
    .filter(v=>v!==null);
}

/* V39.9.0 (V40 E3), bulletins réels d'août et d'octobre 2026 : apostrophe typographique (« d’amplitude ») et bruit OCR en
   marge avant le libellé (« fe Heures supplémentaires 50% … », « ( Indemnité d'habillage … ») faisaient manquer HS 50 %,
   habillage et dépassement d'amplitude. Texte normalisé ; le libellé sans ce bruit n'est essayé que si le texte complet ne
   correspond pas (un ou deux caractères isolés en tête, jamais un mot). */
function bulletinNorm(t){
  return String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();
}
const bulletinSansBruit=n=>n.replace(/^(?:[^a-z0-9 ]{1,3} |[a-z]{1,2} )(?=[a-z]{3})/,'');
/* texte de la ligne tel qu'il correspond au motif : complet, sinon sans le bruit de tête */
function bulletinTexteMotif(t,re){const n=bulletinNorm(t);if(re.test(n))return n;const b=bulletinSansBruit(n);return re.test(b)?b:n}
function bulletinLineMatch(lines,patterns){
  for(const line of lines){
    const n=bulletinNorm(line.text);
    for(const p of patterns){
      if(p.test(n))return line;
    }
  }
  /* second passage : bruit OCR en tête retiré */
  for(const line of lines){
    const n=bulletinSansBruit(bulletinNorm(line.text));
    for(const p of patterns){
      if(p.test(n))return line;
    }
  }

  return null;
}

function bulletinRowNumbers(lines,patterns){
  const anchor=bulletinLineMatch(lines,patterns);
  if(!anchor)return [];

  const ac=(Number(anchor.y0||0)+Number(anchor.y1||0))/2;
  const ah=Math.max(Number(anchor.y1||0)-Number(anchor.y0||0),1);
  const tol=Math.max(4,ah*0.9);

  const row=lines
    .filter(l=>{
      if(Number(l.page||1)!==Number(anchor.page||1))return false;
      const c=(Number(l.y0||0)+Number(l.y1||0))/2;
      return Math.abs(c-ac)<=tol;
    })
    .sort((a,b)=>Number(a.x0||0)-Number(b.x0||0));

  return bulletinNumbers(row.map(l=>String(l.text||'')).join(' '));
}

function bulletinHsLibelle(pct){
  /* OCR : « 50% », « 50 % », « S0% », « 5O% » ; « 25% », « 2S% » */
  const c=pct==='25'?'2[5s]':'[5s][0o]';
  return new RegExp('^heures supplementaires (?:a )?'+c+' ?%');
}

function bulletinHsHeures(lines,pct){
  const re=bulletinHsLibelle(pct);
  const anchor=bulletinLineMatch(lines,[re]);
  if(!anchor)return null;

  /* 1. nombres sur la ligne du libellé, après le pourcentage */
  const n=bulletinTexteMotif(anchor.text,re);
  const m=n.match(re);
  const reste=m?n.slice(m.index+m[0].length):'';
  const surLigne=bulletinNumbers(reste);
  if(surLigne.length)return surLigne[0];

  /* 2. même rangée du tableau : premier nombre à droite du libellé (colonne Base) */
  const ac=(Number(anchor.y0||0)+Number(anchor.y1||0))/2;
  const ah=Math.max(Number(anchor.y1||0)-Number(anchor.y0||0),1);
  const tol=Math.max(2,ah*0.6);
  const droite=lines.filter(l=>l!==anchor&&Number(l.page||1)===Number(anchor.page||1)&&Number(l.x0||0)>=Number(anchor.x1||0));
  /* colonne Base : la plus à gauche des colonnes de nombres voisines (jamais le taux ni le montant) */
  const voisins=droite.filter(l=>Math.abs((Number(l.y0||0)+Number(l.y1||0))/2-ac)<=ah*12&&/^[\d .,]+$/.test(String(l.text||'').trim()));
  /* nombres alignés à droite (x1) ou à gauche (x0) dans leur colonne */
  const x0Base=voisins.length?Math.min(...voisins.map(l=>Number(l.x0||0))):null;
  const x1Base=voisins.length?Math.min(...voisins.map(l=>Number(l.x1||0))):null;
  const rangee=droite
    .filter(l=>x0Base==null||Number(l.x0||0)<=x0Base+15||Number(l.x1||0)<=x1Base+15)
    .map(l=>({l,d:Math.abs((Number(l.y0||0)+Number(l.y1||0))/2-ac)}))
    .filter(o=>o.d<=tol)
    .sort((a,b)=>Number(a.l.x0||0)-Number(b.l.x0||0));
  for(const o of rangee){
    const v=bulletinNumbers(String(o.l.text||''));
    if(v.length)return v[0];
  }
  return null;
}

/* V38.0.0 : nombres d'une rangée du tableau de paie (Base, Taux, Montant…), dans l'ordre des colonnes.
   Nombres de la ligne du libellé (après le libellé) s'il y en a ; sinon lignes de nombres de la même rangée, à droite. */
function bulletinRangee(lines,re){
  const anchor=bulletinLineMatch(lines,[re]);
  if(!anchor)return [];
  const n=bulletinTexteMotif(anchor.text,re);
  const m=n.match(re);
  const surLigne=bulletinNumbers(m?n.slice(m.index+m[0].length):'');
  if(surLigne.length)return surLigne;
  const ac=(Number(anchor.y0||0)+Number(anchor.y1||0))/2;
  const ah=Math.max(Number(anchor.y1||0)-Number(anchor.y0||0),1);
  const tol=Math.max(2,ah*0.6);
  return lines
    .filter(l=>l!==anchor&&Number(l.page||1)===Number(anchor.page||1)&&Number(l.x0||0)>=Number(anchor.x1||0)
      &&Math.abs((Number(l.y0||0)+Number(l.y1||0))/2-ac)<=tol&&/^[\d .,]+$/.test(String(l.text||'').trim()))
    .sort((a,b)=>Number(a.x0||0)-Number(b.x0||0))
    .reduce((a,l)=>a.concat(bulletinNumbers(String(l.text||''))),[]);
}

/* V38.0.0 : taux horaire du bulletin (rangée « Salaire de base » : Base, Taux, Montant). Retenu seulement s'il est
   confirmé par le montant (base × taux) ou par le taux des HS 25 % (taux × 1,25) ; sinon null : aucune valeur supposée. */
function bulletinTaux(lines){
  const r=bulletinRangee(lines,/^salaire de base\b/);
  if(r.length<2)return null;
  const base=r[0],taux=r[1];
  if(!(base>0&&base<=400&&taux>=5&&taux<=100))return null;
  const parMontant=r.length>=3&&Math.abs(base*taux-r[2])<=0.06;
  const h=bulletinRangee(lines,bulletinHsLibelle('25'));
  const parHs=h.length>=2&&Math.abs(h[1]-taux*1.25)<=0.015;
  return parMontant||parHs?taux:null;
}

function bulletinFirstNumber(lines,patterns){
  const line=bulletinLineMatch(lines,patterns);
  if(!line)return null;

  const nums=bulletinNumbers(line.text);

  return nums.length?nums[0]:null;
}

/* V38.0.0 : valeur d'une rangée du tableau de paie, lue par colonnes (bulletinRangee : nombres de la ligne du libellé,
   sinon de la même rangée à droite). Plusieurs libellés possibles, dans l'ordre. index : colonne (0 = Base), 'dernier' =
   colonne Montant. Rien trouvé : null (aucune valeur supposée). */
function bulletinColonne(lines,patterns,index){
  for(const re of patterns){
    /* libellé présent : sa rangée seule fait foi, même illisible (jamais la valeur d'un autre libellé : « Net payé »
       illisible ne devient pas « Net à payer avant impôt ») ; libellé suivant seulement si celui-ci est absent */
    if(!bulletinLineMatch(lines,[re]))continue;
    const r=bulletinRangee(lines,re);
    const v=index==='dernier'?r[r.length-1]:r[index];
    return v==null?null:v;
  }
  return null;
}

function bulletinCP(lines){
  const out={
    n1:{acquis:null,pris:null,solde:null},
    n:{acquis:null,pris:null,solde:null}
  };

  const findLine=label=>{
    const re=new RegExp('^'+label+'\\b','i');

    for(const line of lines){
      const n=String(line.text||'')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g,'')
        .toLowerCase()
        .replace(/\s+/g,' ')
        .trim();

      if(re.test(n))return line;
    }

    return null;
  };

  const acquis=findLine('acquis');
  const pris=findLine('pris');
  const solde=findLine('solde');

  if(acquis){
    const v=bulletinNumbers(acquis.text);
    if(v.length>0)out.n1.acquis=v[0];
    if(v.length>1)out.n.acquis=v[1];
  }

  if(pris){
    /*
     * Une ligne OCR peut concaténer "Net payé ..."
     * à la ligne "Pris 16.00".
     * On ne doit jamais prendre le montant du net
     * comme un nombre de jours de CP.
     */
    const beforeNet=String(pris.text||'')
      .split(/net\s+pay[eé]/i)[0];

    const v=bulletinNumbers(beforeNet);

    if(v.length>0)out.n1.pris=v[0];
    if(v.length>1)out.n.pris=v[1];
  }

  if(solde){
    const v=bulletinNumbers(solde.text);
    if(v.length>0)out.n1.solde=v[0];
    if(v.length>1)out.n.solde=v[1];
  }

  return out;
}


async function readBulletin(file,lib){
  const pages=await renderPdf(file,lib);
  const w=await makeWorker();

  try{
    const lines=[];
    let fullText='';

    for(let p=0;p<pages.length;p++){
      const canvas=pages[p];

      await w.setParameters({
        tessedit_pageseg_mode:'3',
        tessedit_char_whitelist:''
      });

      /*
       * Tesseract :
       * blocs -> paragraphes -> lignes
       *
       * On conserve la ligne complète car le bulletin
       * est organisé en lignes de paie.
       */
      const r=await w.recognize(
        canvas,
        {},
        {blocks:true}
      );

      const data=r&&r.data?r.data:{};

      if(data.text){
        fullText+=String(data.text)+'\n';
      }

      if(Array.isArray(data.blocks)){
        for(const block of data.blocks){

          for(const paragraph of (block.paragraphs||[])){

            for(const line of (paragraph.lines||[])){

              const text=String(line.text||'').trim();

              if(!text)continue;

              const b=line.bbox||{};

              lines.push({
                page:p+1,
                text,
                x0:Number(b.x0||0)/SCALE,
                x1:Number(b.x1||0)/SCALE,
                y0:Number(b.y0||0)/SCALE,
                y1:Number(b.y1||0)/SCALE
              });
            }
          }
        }
      }
    }

    /*
     * Sécurité si Tesseract ne fournit pas la hiérarchie
     * des lignes.
     */
    if(!lines.length && fullText){

      for(const text of fullText.split(/\r?\n/)){

        const t=text.trim();

        if(!t)continue;

        lines.push({
          page:1,
          text:t,
          x0:0,
          x1:PDF_W,
          y0:0,
          y1:0
        });
      }
    }

    if(!lines.length){
      throw new Error('OCR : aucune ligne exploitable détectée');
    }

    /*
     * ============================
     * SCHÉMA BULLETIN DE SALAIRE
     * ============================
     */

    /* V38.0.0 : toutes les rangées du tableau lues par colonnes (bulletinColonne), comme les HS depuis la V37.9.1-C */
    const salaryBase=bulletinColonne(lines,[/^salaire de base\b/],0);

    /*
     * V37.9.1-C : heures HS 25 % et 50 %. Sur un bulletin réel (libellés à gauche, colonne « Base » à droite),
     * Tesseract rend souvent le libellé et les nombres en blocs séparés : la ligne du libellé ne contient alors
     * aucun nombre. On lit d'abord la ligne elle-même, puis la même rangée du tableau (colonne Base).
     */
    const hs25H=bulletinHsHeures(lines,'25');
    const hs50H=bulletinHsHeures(lines,'50');

    const habillageAnchor=bulletinLineMatch(
      lines,
      [/^indemnite d'habillage et de deshabillage\b/]
    );

    const habillageNums=bulletinRowNumbers(
      lines,
      [/^indemnite d'habillage et de deshabillage\b/]
    );

    const habillage=habillageNums[0] ?? null;
    const habillageRate=habillageNums[1] ?? null;

    /*
     * Le montant "A payer" peut être séparé du libellé par Tesseract.
     * On recherche donc les nombres proches verticalement, dans la
     * partie droite du tableau, puis on prend le candidat le plus
     * proche de la colonne A payer.
     */
    let habillageEur=null;
    if(habillageAnchor){
      const ac=(Number(habillageAnchor.y0||0)+Number(habillageAnchor.y1||0))/2;
      const pageLines=lines.filter(l=>Number(l.page||1)===Number(habillageAnchor.page||1));

      const candidates=[];
      for(const l of pageLines){
        const cy=(Number(l.y0||0)+Number(l.y1||0))/2;
        const dx=Number(l.x0||0)-Number(habillageAnchor.x1||0);

        if(Math.abs(cy-ac)>28)continue;
        if(dx<70)continue;

        const nums=bulletinNumbers(String(l.text||''));
        for(const n of nums){
          if(n==null)continue;
          candidates.push({
            n,
            x:Number(l.x0||0),
            y:cy,
            dx
          });
        }
      }

      if(candidates.length){
        candidates.sort((a,b)=>b.x-a.x);
        habillageEur=candidates[0].n;
      }
      /* V38.0.0 : la rangée lue par colonnes prime (Base, Taux, Montant) : le candidat le plus à droite pouvait être le
         montant de la rangée voisine (« Indemnité de Repas ») quand les rangées sont serrées */
      const rh=bulletinRangee(lines,/^indemnite d'habillage et de deshabillage\b/);
      if(rh.length>=3&&Math.abs(rh[0]*rh[1]-rh[rh.length-1])<=0.06)habillageEur=rh[rh.length-1];
    }

    const amplitude=bulletinColonne(lines,[/^indemnite de depassement d'amplitude journaliere 100 ?%/,/^depassement d'amplitude/],0);

    const repas=bulletinColonne(lines,[/^indemnite de repas\b(?! unique)/],0);
    /* V39.9.0 (V40 E3) : heures de jour férié majorées payées (« Majoration heures de jour férié 14.00 14.0200 196.28 ») */
    const ferieH=bulletinColonne(lines,[/^majoration (?:des )?heures (?:de )?jours? ferie/],0);

    const repasUnique=bulletinColonne(lines,[/^indemnite de repas unique\b/],0);

    /* brut et net : premier nombre, comme avant (une ligne OCR « Net payé » peut se prolonger par « Pris 16.00 ») ;
       sur une rangée sans nombre, la colonne Montant de la même rangée */
    const brut=bulletinColonne(lines,[/^salaire brut\b/],0);

    /* « Net à payer avant impôt » n'est pas le net payé (le prélèvement à la source vient ensuite) : jamais retenu */
    const net=bulletinColonne(lines,[/^net paye\b/,/^net a payer\b(?!.*avant)/],0);

    /*
     * Prime d'ancienneté :
     * on ne confond surtout pas avec "Prime exceptionnelle".
     */
    const primeAnciennete=bulletinFirstNumber(
      lines,
      [/^prime d'anciennete\b/]
    );

    /*
     * Ancienneté du salarié :
     * exemple OCR : "Ancienneté : 7 ans"
     * À ne surtout pas confondre avec la prime d'ancienneté.
     */
    let anciennete=null;
    const ancLine=lines.find(x =>
      /anciennet[eé]\s*:/i.test(String(x.text||''))
    );

    if(ancLine){
      const m=String(ancLine.text||'').match(
        /anciennet[eé]\s*:\s*(\d+(?:[.,]\d+)?)\s*ans?/i
      );
      if(m){
        anciennete=parseFloat(m[1].replace(',','.'));
      }
    }

    /*
     * Congés.
     */
    const cp=bulletinCP(lines);

    /*
     * Mois.
     */
    const monthNames={
      janvier:'01',
      fevrier:'02',
      février:'02',
      mars:'03',
      avril:'04',
      mai:'05',
      juin:'06',
      juillet:'07',
      aout:'08',
      août:'08',
      septembre:'09',
      octobre:'10',
      novembre:'11',
      decembre:'12',
      décembre:'12'
    };

    let mois=null;

    const mm=String(fullText).match(
      /P[ée]riode\s*:?\s*([A-Za-zÀ-ÿ]+)\s+(20\d{2})/i
    );

    if(mm){
      const m=monthNames[
        mm[1]
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g,'')
          .toLowerCase()
      ];

      if(m)mois=mm[2]+'-'+m;
    }

    /* V38.0.0 : « Période du 01/10/2026 au 31/10/2026 » : mois de la date de fin */
    if(!mois){
      const pd=String(fullText).match(/P[ée]riode\s*:?\s*du\s+\d{2}\/\d{2}\/\d{4}\s+au\s+\d{2}\/(\d{2})\/(20\d{2})/i);
      if(pd)mois=pd[2]+'-'+pd[1];
    }
    if(!mois){

      const fm=String(file.name||'').match(
        /(janvier|février|fevrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|décembre|decembre)[ _-]?(20\d{2})/i
      );

      if(fm){

        const m=monthNames[
          fm[1]
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g,'')
            .toLowerCase()
        ];

        if(m)mois=fm[2]+'-'+m;
      }
    }

    /*
     * Objet bulletin attendu par app-parser.js.
     */
    const bul={

      mois,

      /*
       * Valeurs paie.
       */
      brut,
      net,

      hNorm:salaryBase,
      taux:bulletinTaux(lines),

      hs25H:hs25H,
      hs50H:hs50H,

      idajH:amplitude,
      ferieH:ferieH,

      prime:primeAnciennete,
      anciennete:anciennete,
      ancienneteTxt:anciennete!=null ? anciennete+' ans' : null,

      habH:habillage,
      habillageRate:habillageRate,
      habillageEur:habillageEur,

      irN:repas,
      iruN:repasUnique,

      /*
       * Congés.
       */
      cpN1:{
        acquis:cp.n1.acquis,
        pris:cp.n1.pris,
        solde:cp.n1.solde
      },

      cpN:{
        acquis:cp.n.acquis,
        pris:cp.n.pris,
        solde:cp.n.solde
      },

      /*
       * Ce bulletin ne contient pas le tableau RC ROMI1.
       * On ne fabrique donc aucune valeur.
       */
      rcAvant:null,
      rcApres:null,

      periodStart:null,
      periodEnd:null,

      /*
       * Métadonnées.
       */
      _specialized:true,
      _source:'bulletin-ocr-lines-v2',

      _ocrLines:lines.length,
      _ocrChars:fullText.length,

      _ocrDebug:lines.map(l=>({
        page:l.page,
        text:l.text
      }))
    };

    /*
     * Petit état de lecture pour le module d'affichage.
     */
    const status={
      brut:brut!=null?'ok':'missing',
      net:net!=null?'ok':'missing',
      hNorm:salaryBase!=null?'ok':'missing',
      hs25H:hs25H!=null?'ok':'missing',
      hs50H:hs50H!=null?'ok':'missing',
      idajH:amplitude!=null?'ok':'missing',
      ferieH:ferieH!=null?'ok':'missing',
      prime:primeAnciennete!=null?'ok':'missing',
      habH:habillage!=null?'ok':'missing',
      irN:repas!=null?'ok':'missing',
      iruN:repasUnique!=null?'ok':'missing'
    };

    return {
      fields:bul,

      text:fullText.trim(),

      fileName:file.name,

      pdfInfo:{
        pages:pages.length,
        width:PDF_W,
        height:PDF_H,
        scale:SCALE
      },

      analysis:{
        type:'bulletin',
        source:'ocr',
        status,
        lines:lines.length
      }
    };

  }finally{

    try{
      await w.terminate();
    }catch(e){}

  }
}

root.MHSpecializedReader={version:'1.1.0',readRomi1,readBulletin,_test:{bulletinColonne,bulletinHsHeures,bulletinRowNumbers,bulletinRangee,bulletinTaux,classerLignesPaie,effacerTraits}};
})(typeof window!=='undefined'?window:globalThis);
