/*
 * MesHeures V37.9.1 : lecture du décompte journalier ROMI1 (« ETAT_ClotureDecompteMultiple »).
 *
 * Document : un tableau par page, une ligne par activité et par jour (AC journée, HA habillage, H3 repos…), une ligne
 * par semaine (« Semaine 39 Prévu: 35h00 Ampl.: 41h40 TTE : 38h50 Diff.: 03h50 H.Supp.: 15h10 »), le total de la
 * période en tête (« Amplitude : 195h25 T.T.E. : 184h05 ») et une légende des codes en couleur.
 * Souvent imprimé avec « Microsoft Print to PDF » : le texte devient du dessin, aucune couche texte. Lecture : rendu
 * pdf.js, grille du tableau détectée dans l'image, OCR (tesseract.js embarqué) ligne par ligne, chaque mot rangé dans sa
 * colonne ; code d'activité reconnu à la couleur de sa case (légende du document).
 *
 * Rien n'est deviné : chaque journée est contrôlée (amplitude = fin − début ; TTE = amplitude − pause), puis chaque
 * semaine (somme des journées = total de la semaine), puis la période (somme des semaines = total du document).
 * Un seul écart et le décompte est bloqué, avec la ligne en cause. Aucune journée de MesHeures n'est modifiée.
 *
 * V40.3.0 (moteur 2.0.0), constaté sur les relevés de clôture réels de septembre et de novembre 2026 (tableau lu à
 * 43 et 68 lignes, mais « lecture partielle », donc invisible dans les décomptes) :
 *  - page suivante sans ligne d'en-tête : sa première ligne (« Semaine 45 ») était sautée comme un en-tête, et les
 *    journées de la semaine 45 comptées dans la semaine 44 ;
 *  - dernière ligne d'une page coupée par le saut de page (pas de trait du bas) : ignorée ;
 *  - libellés des totaux de semaine abîmés par l'OCR (« Amol. », « Amopl. », « 35hN00 ») : total illisible ;
 *  - codes de même couleur (FN férié et HA habillage, tous deux rouges) et codes chiffrés (26, 30 : gardes) : la case
 *    est désormais lue (OCR de son texte) quand sa couleur ne suffit pas ;
 *  - journée travaillée = TTE renseigné (colonne T.T.E. du document), et plus seulement le code AC : une garde (26, 30)
 *    ou un férié travaillé comptent dans la comparaison, un congé ou un férié chômé n'y comptent pas.
 * Les contrôles (ligne, semaine, période) sont inchangés : une lecture tolérante qui se tromperait est bloquée par eux.
 */
(function(root){
'use strict';
const VERSION='2.0.0',STORE='mh_romi_jours_v1',SCALE=4;   /* version du moteur de lecture (1.0.0 en V37.9.1, 2.0.0 en V40.3.0) ; clé de stockage inchangée */
const SRC=()=>(typeof _mhLibSrc!=='undefined'&&_mhLibSrc)||{};   /* app-core.js : chemins des bibliothèques embarquées */
const TESS=()=>SRC().tesseractWorker||'vendor/tesseract/worker.min.js';
const CORE=()=>SRC().tesseractCore||'vendor/tesseract/core';
const LANG=()=>SRC().tesseractLang||'vendor/tesseract/lang';
/* colonnes du décompte (en-tête « Salariés/Jour/ Act T. Heu. Rep. Rep. Heu. Amplit. Coef T.T.E. NonC. Prim DA75 DA100 Pauses CPRTT ») */
/* « ROMI1 » : l'OCR confond parfois 1, l, I et | */
const ROMI1=/ROM[I1l|]\s*[1lI|LA]/i;   /* V39.9.0 : « ROMIA » (bandeau des relevés de clôture, blanc sur gris, lu par Tesseract) */
const COLS=['jour','act','t','deb','repDeb','repFin','fin','amp','coef','tte','nonc','prim','da75','da100','pauses','cprtt'];
/* couleurs connues si la légende n'est pas lisible */
const COULEURS={AC:[128,255,255],HA:[255,0,0],H3:[192,192,192]};

const hm=s=>{const m=String(s||'').replace(/[^0-9]/g,'');if(m.length<3||m.length>4)return null;const h=+m.slice(0,m.length-2),mi=+m.slice(-2);return mi<60&&h<48?h*60+mi:null};
const hhmm=m=>m==null?'':String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const duree=s=>{const m=String(s||'').match(/(\d{1,3})\s*h\s*(\d{2})/i);return m?(+m[1])*60+(+m[2]):null};
const euro=s=>{const m=String(s||'').replace(/\s/g,'').match(/^(\d{1,4})[,.](\d{1,2})$/);return m?Math.round(Number(m[1]+'.'+m[2])*100):null};
const dateIso=s=>{const m=String(s||'').match(/(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})/);return m?m[3]+'-'+m[2]+'-'+m[1]:null};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

/* V40.3.0 : ligne de semaine (« Semaine 36 Prévu:35hN00 Amol.:52h50 TTE :50h00 NonC. : 29h10 Diff. : -15h00 H.Supp. : 26h25 »).
   Chaque durée est rattachée au libellé qui la précède, lu avec tolérance (l'OCR abîme « Ampl. » en « Amol. », « Amopl. » ;
   une lettre parasite peut s'insérer entre « h » et les minutes). Les trois premières durées sans libellé reconnu sont,
   dans l'ordre du document, prévu, amplitude et TTE. Les totaux restent contrôlés par la somme des journées. */
const SEMAINE=/S\s*[eé]\s*m\s*a\s*[il1|]\s*n\s*e\s*(\d{1,2})\b/i;
function semaineDe(texte){
  const s=String(texte||''),num=s.match(SEMAINE);if(!num)return null;
  const apres=s.slice(num.index+num[0].length),re=/(-?)\s*(\d{1,3})\s*[hH]\s*[A-Za-z]?\s*(\d{2})\b/g,out={numero:+num[1],prevu:null,amp:null,tte:null,nonc:null,diff:null,hs:null,hnorm:null};
  let m,fin=0,ordre=0;
  while((m=re.exec(apres))){
    const lib=apres.slice(fin,m.index).toLowerCase().replace(/[^a-zé]/g,''),v=(+m[2])*60+(+m[3]);fin=re.lastIndex;
    if(+m[3]>59)continue;
    const k=/^pr|vu$/.test(lib)?'prevu':/supp/.test(lib)?'hs':/norm/.test(lib)?'hnorm':/non|^nc/.test(lib)?'nonc':/dif/.test(lib)?'diff':/^am|mp|pl/.test(lib)?'amp':/tt|te$/.test(lib)?'tte':null;
    const cle=k||(['prevu','amp','tte'][ordre]||null);ordre++;
    if(cle&&out[cle]==null)out[cle]=v;   /* « Diff. » gardée en valeur absolue (contrôle : |TTE − prévu|) */
  }
  return out;
}
/* journée travaillée : ligne AC (comme avant), ou toute autre ligne dont le TTE est renseigné dans le document (férié
   travaillé J1, gardes 26 ou 30…) ; habillage, repos, congé et férié chômé n'ont pas de TTE */
const travail=j=>!!j&&(j.act==='AC'||(j.act!=='HA'&&j.act!=='H3'&&(j.tte||0)>0));

/* ---------- rendu et grille ---------- */
async function rendre(buf,lib){
  const pdf=await lib.getDocument({data:buf}).promise,pages=[];
  for(let p=1;p<=pdf.numPages;p++){
    const page=await pdf.getPage(p),vp=page.getViewport({scale:SCALE});
    const c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
    const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
    await page.render({canvasContext:x,viewport:vp,background:'#fff'}).promise;pages.push(c);
  }
  return pages;
}
function grouper(l){const g=[];for(const v of l){if(g.length&&v-g[g.length-1][g[g.length-1].length-1]<=3)g[g.length-1].push(v);else g.push([v])}return g.map(a=>Math.round((a[0]+a[a.length-1])/2))}
/* traits horizontaux (au moins 55 % de la largeur sombre) et verticaux (au moins 45 % de la hauteur du tableau) */
function grille(c){
  const W=c.width,H=c.height,d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;
  const sombre=(x,y)=>{const i=(y*W+x)*4;return d[i]<110&&d[i+1]<110&&d[i+2]<110};   /* trait noir : les trois couleurs sombres (une case rouge « HA » n'en est pas un) */
  const hy=[];for(let y=0;y<H;y++){let n=0;for(let x=0;x<W;x+=3)if(sombre(x,y))n++;if(n>0.55*W/3)hy.push(y)}
  const h=grouper(hy);if(h.length<4)return null;
  const y0=h[1],y1=h[h.length-1],vx=[];
  for(let x=0;x<W;x++){let n=0;for(let y=y0;y<y1;y+=3)if(sombre(x,y))n++;if(n>0.45*(y1-y0)/3)vx.push(x)}
  return {h,v:grouper(vx),W,H,data:d};
}
function couleur(g,x0,x1,y0,y1){
  /* couleur dominante (hors blanc et hors traits) au centre d'une case */
  const W=g.W,d=g.data,cpt=new Map();
  for(let y=Math.round(y0+(y1-y0)*0.25);y<y1-(y1-y0)*0.25;y+=2)for(let x=Math.round(x0+(x1-x0)*0.2);x<x1-(x1-x0)*0.2;x+=2){
    const i=(y*W+x)*4,k=[d[i]>>4,d[i+1]>>4,d[i+2]>>4].join(',');cpt.set(k,(cpt.get(k)||0)+1)}
  let best=null,n=0;for(const [k,v] of cpt)if(v>n){n=v;best=k}
  return best?best.split(',').map(v=>(+v<<4)+8):[255,255,255];
}
/* légende : rangée d'au moins deux cases colorées (ni blanches, ni noires) de couleurs différentes, côte à côte */
function casesLegende(c){
  const W=c.width,H=c.height,d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,cle=(i)=>(d[i]>>4)+','+(d[i+1]>>4)+','+(d[i+2]>>4);
  for(let y=0;y<H;y+=4){
    const runs=[];let k=null,x0=0;
    for(let x=0;x<=W;x++){const i=(y*W+x)*4,kk=x<W?cle(i):null,blanc=kk==='15,15,15',noir=x<W&&d[i]<110&&d[i+1]<110&&d[i+2]<110;
      const v=(x<W&&!blanc&&!noir)?kk:null;if(v!==k){if(k&&x-x0>=150)runs.push({x0,x1:x,k});k=v;x0=x}}
    const larges=runs.filter(r=>r.x1-r.x0<W*0.5);
    if(larges.length>=2&&new Set(larges.map(r=>r.k)).size>=2){
      return larges.map(r=>{let y0=y,y1=y;
        /* V40.3.0 : hauteur de la case mesurée sur trois colonnes (bord gauche, milieu, bord droit) : une lettre collée au
           bord gauche arrêtait la mesure (case réduite à quelques pixels, texte de la légende illisible) ; un trait de
           cadre traverse les trois colonnes et arrête la mesure comme avant */
        const xs=[r.x0+6,Math.round((r.x0+r.x1)/2),r.x1-6],dans=yy=>xs.some(xb=>cle((yy*W+xb)*4)===r.k);
        /* une ligne de texte peut couvrir toute la largeur de la case : jusqu'à 40 rangées (10 pt) sans la couleur de la
           case sont admises si la couleur reprend ensuite (texte) ; un trait de cadre suivi d'autre chose arrête la mesure */
        for(let yy=y0-1,der=y0;yy>=0&&der-yy<=40;yy--)if(dans(yy)){y0=yy;der=yy}
        for(let yy=y1+1,der=y1;yy<H&&yy-der<=40;yy++)if(dans(yy)){y1=yy;der=yy}
        return {x0:r.x0,x1:r.x1,y0,y1,couleur:r.k.split(',').map(v=>(+v<<4)+8)}});
    }
  }
  return [];
}
function binariser(c,z){
  const W=Math.max(8,z.x1-z.x0),h=Math.max(8,z.y1-z.y0),o=document.createElement('canvas');o.width=W;o.height=h;
  const x=o.getContext('2d',{willReadFrequently:true});x.drawImage(c,z.x0,z.y0,W,h,0,0,W,h);
  const im=x.getImageData(0,0,W,h),p=im.data,lum=[];for(let i=0;i<p.length;i+=20)lum.push(p[i]*0.3+p[i+1]*0.59+p[i+2]*0.11);
  lum.sort((a,b)=>a-b);const fond=lum[Math.floor(lum.length/2)];
  for(let i=0;i<p.length;i+=4){const l=p[i]*0.3+p[i+1]*0.59+p[i+2]*0.11;p[i]=p[i+1]=p[i+2]=Math.abs(l-fond)>28?0:255;   /* texte blanc sur cyan clair : écart faible */p[i+3]=255}
  x.putImageData(im,0,0);return o;
}
/* V40.3.0 : texte d'une case de code (blanc sur rouge, vert, magenta…), binarisé par rapport à son propre fond, avec une
   marge blanche (Tesseract lit mal un texte collé au bord) */
function caseTexte(c,z){
  const b=binariser(c,z),m=16,o=document.createElement('canvas');o.width=b.width+2*m;o.height=b.height+2*m;
  const x=o.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.drawImage(b,m,m);return o;
}
/* V40.3.0 : dernière ligne d'une page coupée par le saut de page : sous le dernier trait horizontal, le cadre du tableau
   continue (traits verticaux) et la colonne de la date porte du texte. Hauteur retenue : la hauteur courante d'une ligne. */
function ligneCoupee(g){
  const dif=[];for(let i=2;i<g.h.length;i++){const d=g.h[i]-g.h[i-1];if(d>=20)dif.push(d)}
  if(!dif.length)return null;
  dif.sort((a,b)=>a-b);const pas=dif[Math.floor(dif.length/2)],y0=g.h[g.h.length-1],y1=Math.min(g.H-1,y0+pas);
  if(y1-y0<0.5*pas)return null;
  const W=g.W,d=g.data,sombre=(x,y)=>{const i=(y*W+x)*4;return d[i]<110&&d[i+1]<110&&d[i+2]<110};
  let cadre=0,essais=0;for(let y=y0+4;y<y0+Math.min(y1-y0,pas)*0.6;y+=2){essais++;if(sombre(g.v[1],y)||sombre(g.v[1]-1,y)||sombre(g.v[1]+1,y))cadre++}
  if(!essais||cadre<0.7*essais)return null;   /* le tableau s'arrête au dernier trait */
  let encre=0;for(let y=y0+4;y<y1-2;y+=2)for(let x=g.v[0]+6;x<g.v[1]-6;x+=2)if(sombre(x,y))encre++;
  return encre>=40?[y0,y1]:null;
}
/* bande d'image d'une ligne, traits verticaux et colonnes masquées effacés, fond sombre inversé, binarisée */
function bande(c,g,y0,y1,effacer,sansTraits){
  /* limitée au tableau (marges blanches exclues : sinon un fond sombre, comme le titre, n'est pas détecté) */
  const xa=Math.max(0,g.v[0]-2),xb=Math.min(c.width,g.v[g.v.length-1]+3),W=xb-xa,h=Math.max(8,y1-y0-6),o=document.createElement('canvas');o.width=W;o.height=h;o._dx=xa;
  const x=o.getContext('2d',{willReadFrequently:true});x.drawImage(c,xa,y0+3,W,h,0,0,W,h);
  const im=x.getImageData(0,0,W,h),p=im.data,lum=[];
  for(let i=0;i<p.length;i+=4*5)lum.push(p[i]*0.3+p[i+1]*0.59+p[i+2]*0.11);
  lum.sort((a,b)=>a-b);const fond=lum[Math.floor(lum.length/2)],inverse=fond<150;   /* médiane : couleur du fond */
  /* texte : nettement plus sombre que le fond (fond clair) ou plus clair (fond sombre, texte blanc) */
  for(let i=0;i<p.length;i+=4){const l=(p[i]*0.3+p[i+1]*0.59+p[i+2]*0.11),t=inverse?l>fond+60:l<Math.min(150,fond-60);p[i]=p[i+1]=p[i+2]=t?0:255;p[i+3]=255}
  x.putImageData(im,0,0);x.fillStyle='#fff';
  if(!sansTraits)for(const v of g.v)x.fillRect(v-xa-5,0,11,h);   /* pas pour les lignes de texte continu (titre, semaine) : le trait couperait les lettres */
  for(const [a,b] of effacer||[])x.fillRect(a-xa,0,b-a,h);
  return o;
}

/* ---------- OCR ---------- */
async function moteur(){
  if(typeof root.mhLoadLib==='function')await root.mhLoadLib('tesseract');
  if(!root.Tesseract)throw new Error('Tesseract indisponible');
  return root.Tesseract.createWorker('fra',1,{workerPath:TESS(),corePath:CORE(),langPath:LANG()});
}
async function lireMots(w,canvas,psm,liste){
  await w.setParameters({tessedit_pageseg_mode:String(psm||7),tessedit_char_whitelist:liste||''});
  const r=await w.recognize(canvas,{},{blocks:true}),mots=[];
  for(const b of (r.data&&r.data.blocks)||[])for(const pa of b.paragraphs||[])for(const li of pa.lines||[])for(const wd of li.words||[])mots.push({t:String(wd.text||'').trim(),x0:wd.bbox.x0+(canvas._dx||0),x1:wd.bbox.x1+(canvas._dx||0)});
  return {texte:String(r.data&&r.data.text||'').replace(/\s+/g,' ').trim(),mots:mots.filter(m=>m.t)};
}
function enColonnes(mots,v){
  const out={};
  for(const m of mots){const xc=(m.x0+m.x1)/2;let i=-1;for(let k=0;k<v.length-1;k++)if(xc>=v[k]&&xc<v[k+1])i=k;
    if(i<0)continue;const k=COLS[i];out[k]=(out[k]?out[k]+' ':'')+m.t}
  return out;
}

/* ---------- lecture ---------- */
async function lire(buf,lib,suivi){
  lib=lib||root.pdfjsLib;if(!lib)throw new Error('PDF.js indisponible');
  const pages=await rendre(buf,lib),w=await moteur(),res={version:VERSION,type:null,jours:[],semaines:[],total:null,legende:{},blocages:[],avertissements:[],nom:''};
  const bloque=(m)=>res.blocages.push(m);
  try{
    const grilles=pages.map(grille);
    /* 1. type de document : en-tête « Salariés/Jour/ … Amplit. … T.T.E. … » et titre « ROMI1 … Amplitude : … T.T.E. : … » */
    const g1=grilles[0];
    if(!g1||g1.v.length<COLS.length){res.type='inconnu';return res}
    const titre=await lireMots(w,bande(pages[0],g1,Math.max(0,g1.h[0]-60),g1.h[0]+2,null,true),7,'');
    const entete=await lireMots(w,bande(pages[0],g1,g1.h[0],g1.h[1]),7,'');
    const t=titre.texte+' '+entete.texte;
    if(!ROMI1.test(t)||!/Salari/i.test(entete.texte)||!/Ampl/i.test(t)){res.type='inconnu';res.indice=t.slice(0,160);return res}
    res.type='journalier';
    const tm=t.match(new RegExp(ROMI1.source+'\\s+(.+?)\\s+Amplitude','i'));res.nom=tm?tm[1].trim():'';
    res.total={amp:duree((titre.texte.match(/Amplitude\s*:?\s*([\d\s]+h\s*\d{2})/i)||[])[1]),tte:duree((titre.texte.match(/T\.?\s*T\.?\s*E\.?\s*:?\s*([\d\s]+h\s*\d{2})/i)||[])[1])};
    /* 2. légende (dernière page) : cases de couleur côte à côte, « AC : JOURS NORMALE », « H3 : REPOS »,
          « HA : HABILLAGE / DESHABILLAGE » ; chaque case lue avec son propre fond */
    for(let p=pages.length-1;p>=0&&!Object.keys(res.legende).length;p--){
      for(const z of casesLegende(pages[p])){
        const l=await lireMots(w,binariser(pages[p],z),6,'');
        const m=l.texte.match(/^\W*([A-Z0-9]{2,3})\s*[:;*]\s*(.+)$/);   /* V40.3.0 : codes chiffrés (« 26 : GARDE DÉPARTEMENTALE SAMU », « 30 : GARDE COMMERCIALE… ») ; « : » lu « * » */
        if(m)res.legende[m[1]]={libelle:m[2].trim(),couleur:z.couleur};
      }
    }
    const codes={...COULEURS,...Object.fromEntries(Object.entries(res.legende).map(([k,v])=>[k,v.couleur]))};   /* légende du document, sinon couleurs connues */
    /* V40.3.0 : code d'une ligne. La couleur de la case suffit quand elle n'appartient qu'à un code ; sinon (FN et HA rouges)
       ou si elle n'est pas dans la légende, le texte de la case est lu et rapproché des codes de la légende. */
    const variantes=t=>[t,t.replace(/O/g,'0'),t.replace(/0/g,'O'),t.replace(/I/g,'1'),t.replace(/1/g,'I'),t.replace(/S/g,'5'),t.replace(/5/g,'S'),t.replace(/B/g,'8')];
    const code=async(p,g,y0,y1)=>{
      const rgb=couleur(g,g.v[1],g.v[2],y0,y1),blanc=[255,255,255];
      if(dist(rgb,blanc)<40&&!Object.values(codes).some(c=>dist(c,blanc)<40))return null;   /* case blanche : ligne sans code (avant : prise pour H3, gris clair proche) */
      const proches=Object.entries(codes).map(([k,c])=>[k,dist(rgb,c)]).sort((a,b)=>a[1]-b[1]);
      const meme=proches.length&&proches[0][1]<90?proches.filter(([k,d])=>d<90&&dist(codes[k],codes[proches[0][0]])<40).map(x=>x[0]):[];
      if(meme.length===1)return meme[0];
      const lu=(await lireMots(w,caseTexte(pages[p],{x0:g.v[1]+5,x1:g.v[2]-4,y0:y0+5,y1:y1-4}),7,'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')).texte.replace(/[^A-Z0-9]/g,'');
      const connus=meme.length?meme:Object.keys(res.legende);
      for(const v of variantes(lu))if(connus.includes(v))return v;
      if(!meme.length&&/^[A-Z0-9]{2,3}$/.test(lu))return lu;   /* code imprimé, absent de la légende lue */
      if(meme.length)res.avertissements.push('Code illisible (« '+lu+' ») : '+meme.join(' ou ')+', même couleur');
      return null;
    };
    /* 3. lignes ; V40.3.0 : une page suivante peut commencer sans ligne d'en-tête (première ligne = « Semaine … » ou une
          journée), et la dernière ligne d'une page peut être coupée par le saut de page (pas de trait du bas) */
    let semaine=null,n=0,total=pages.reduce((a,_,p)=>a+(grilles[p]?grilles[p].h.length:0),0);
    for(let p=0;p<pages.length;p++){
      const g=grilles[p];if(!g||g.v.length<COLS.length)continue;
      const lignes=[];for(let i=p===0?2:1;i<g.h.length;i++)lignes.push([g.h[i-1],g.h[i]]);
      const coupee=ligneCoupee(g);if(coupee)lignes.push(coupee);
      for(const L of lignes){
        const [y0,y1]=L;n++;if(typeof suivi==='function')suivi(Math.min(1,n/total));
        if(y1-y0<20)continue;
        const fondLigne=couleur(g,g.v[g.v.length-3],g.v[g.v.length-2],y0,y1),semaineLigne=fondLigne[0]<240&&Math.abs(fondLigne[0]-fondLigne[2])<20&&fondLigne[0]>150;
        const act=[g.v[1],g.v[2]],l=semaineLigne?await lireMots(w,bande(pages[p],g,y0,y1,null,true),7,''):await lireMots(w,bande(pages[p],g,y0,y1,[act]),7,'');
        if(SEMAINE.test(l.texte)){   /* le trait gauche du tableau peut être lu « | » devant */
          semaine={...semaineDe(l.texte),lignes:[],texte:l.texte};
          res.semaines.push(semaine);continue;
        }
        const c=enColonnes(l.mots,g.v),date=dateIso(c.jour);
        if(!date)continue;
        const j={date,act:await code(p,g,y0,y1),t:c.t||'',deb:hm(c.deb),repDeb:hm(c.repDeb),repFin:hm(c.repFin),fin:hm(c.fin),amp:hm(c.amp),coef:c.coef?+String(c.coef).replace(/\D/g,''):null,tte:hm(c.tte),prim:euro(c.prim),brut:c,page:p+1};
        if(L===coupee)j.coupee=true;   /* ligne coupée par le saut de page : lue, puis contrôlée comme les autres */
        /* contrôle de la ligne ; en cas d'écart, relecture case par case (une case, une valeur) */
        if(!coherente(j)){
          for(const k of ['deb','repDeb','repFin','fin','amp','tte','prim']){
            const ci=COLS.indexOf(k),r=await lireMots(w,decoupe(bande(pages[p],g,y0,y1),g.v[ci],g.v[ci+1]),7,'0123456789:,');
            const v=k==='prim'?euro(r.texte):hm(r.texte);if(r.texte||v!=null)j[k]=v;
          }
          j.relu=true;
        }
        if(!coherente(j)){j.incoherente=true;bloque('Journée du '+fr(date)+' ('+(j.act||'?')+') : '+raisonIncoherence(j))}
        j.semaine=semaine?semaine.numero:null;
        if(semaine)semaine.lignes.push(j);
        res.jours.push(j);
      }
    }
    verifier(res,bloque);
  }finally{try{await w.terminate()}catch(e){}}
  return res;
}
function decoupe(c,x0,x1){const dx=c._dx||0,o=document.createElement('canvas');o.width=Math.max(8,x1-x0);o.height=c.height;o._dx=x0;o.getContext('2d').drawImage(c,x0-dx,0,o.width,c.height,0,0,o.width,c.height);return o}
const fr=d=>d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'?';
const ecart=(a,b)=>((b-a)%1440+1440)%1440;
function coherente(j){return !raisonIncoherence(j)}
function raisonIncoherence(j){
  if(j.act==='H3'||(!j.amp&&!j.tte))return '';
  if(j.deb==null||j.fin==null)return 'heures de début ou de fin illisibles';
  if(j.amp==null||ecart(j.deb,j.fin)!==j.amp)return 'amplitude '+hhmm(j.amp)+' ≠ '+hhmm(j.deb)+' → '+hhmm(j.fin);
  const pause=(j.repDeb!=null&&j.repFin!=null)?ecart(j.repDeb,j.repFin):0;
  if(j.tte!=null&&j.tte!==j.amp-pause)return 'TTE '+hhmm(j.tte)+' ≠ amplitude '+hhmm(j.amp)+' − pause '+hhmm(pause);
  return '';
}
/* V40.3.0 : deux niveaux de contrôle.
   - complet (res.ok) : chaque ligne, chaque semaine et la période retombent sur le document, amplitude et TTE ;
   - TTE contrôlé (res.tteOk) : toutes les lignes avec du TTE sont cohérentes, et le TTE de chaque semaine et de la période
     retombe exactement sur le document ; seule l'amplitude est incomplète (ligne sans TTE illisible, par exemple une
     ligne d'habillage coupée par le saut de page). Les journées de travail sont alors toutes lues : la comparaison et la
     recherche des journées absentes restent sûres. L'écart d'amplitude est affiché, jamais comblé. */
function verifier(res,bloque){
  if(!res.jours.length){bloque('aucune journée lue');res.controle='partiel';return}
  const somme=(l,k)=>l.reduce((a,j)=>a+(j[k]||0),0);
  let tteOk=res.semaines.length>0&&!res.jours.some(j=>j.incoherente&&travail(j));
  for(const s of res.semaines){
    if(s.amp==null||s.tte==null)bloque('Semaine '+s.numero+' : totaux illisibles (« '+s.texte.slice(0,60)+' »)');
    if(s.amp!=null){const a=somme(s.lignes,'amp');if(a!==s.amp){bloque('Semaine '+s.numero+' : amplitude des journées '+hhmm(a)+' ≠ total '+hhmm(s.amp));(res.semainesAmp=res.semainesAmp||[]).push(s.numero)}}
    if(s.tte!=null){const t=somme(s.lignes,'tte');if(t!==s.tte){bloque('Semaine '+s.numero+' : TTE des journées '+hhmm(t)+' ≠ total '+hhmm(s.tte));tteOk=false}}
    else tteOk=false;
    /* « Diff. » : TTE + heures non contingentées (férié chômé, congé) − prévu */
    if(s.tte!=null&&s.prevu!=null&&s.diff!=null&&Math.abs(s.tte+(s.nonc||0)-s.prevu)!==s.diff)res.avertissements.push('Semaine '+s.numero+' : différence '+hhmm(s.diff)+' ≠ TTE − prévu');
  }
  if(!res.total||res.total.amp==null||res.total.tte==null){bloque('total de la période illisible (en-tête « Amplitude : … T.T.E. : … »)');if(!res.total||res.total.tte==null)tteOk=false}
  if(res.total&&res.total.amp!=null){const a=somme(res.jours,'amp');res.ampManquante=res.total.amp-a;if(a!==res.total.amp)bloque('amplitude des journées '+hhmm(a)+' ≠ total du document '+hhmm(res.total.amp))}
  if(res.total&&res.total.tte!=null){const t=somme(res.jours,'tte');if(t!==res.total.tte){bloque('TTE des journées '+hhmm(t)+' ≠ total du document '+hhmm(res.total.tte));tteOk=false}}
  const dates=res.jours.map(j=>j.date).sort();
  res.debut=dates[0];res.fin=dates[dates.length-1];
  res.resume=resumer(res);
  res.ok=!res.blocages.length;
  res.tteOk=res.ok||tteOk;
  res.controle=res.ok?'complet':res.tteOk?'tte':'partiel';
}
/* Paniers et habillage (colonne Prim) : montants par code ; HS par quatorzaine (« H.Supp. » sur la 2e semaine) */
function resumer(res){
  const prim={},jours=new Set();
  for(const j of res.jours){if(travail(j))jours.add(j.date);if(j.prim)prim[j.act+'|'+j.prim]=(prim[j.act+'|'+j.prim]||0)+1}
  const lignes=Object.entries(prim).map(([k,n])=>{const [act,c]=k.split('|');return {act,montantCents:+c,nombre:n}}).sort((a,b)=>b.montantCents-a.montantCents);
  return {joursTravailles:jours.size,amp:res.total&&res.total.amp,tte:res.total&&res.total.tte,primes:lignes,
    primesCents:lignes.reduce((a,l)=>a+l.montantCents*l.nombre,0),hs:res.semaines.filter(s=>s.hs!=null).map(s=>({semaine:s.numero,hs:s.hs}))};
}

/* ---------- comparaison avec MesHeures (lecture seule) ---------- */
const jours=()=>{try{return (typeof DB!=='undefined'&&DB&&DB.days)||{}}catch(e){return {}}};   /* DB : déclaré par let dans app-core.js, hors de window */
function comparer(res){
  if(!res||!res.jours)return [];
  const par={};for(const j of res.jours){if(!travail(j))continue;(par[j.date]=par[j.date]||[]).push(j)}   /* V40.3.0 : gardes et fériés travaillés compris */
  const dates=[...new Set(res.jours.map(j=>j.date))].sort(),out=[];
  for(const k of dates){
    const r=(par[k]||[]),d=jours()[k]||null,c=typeof cd==='function'?cd(k):null;
    const romi={tte:r.reduce((a,j)=>a+(j.tte||0),0),amp:r.reduce((a,j)=>a+(j.amp||0),0),deb:r.length?r[0].deb:null,fin:r.length?r[r.length-1].fin:null};
    const mh={tte:c?Math.round(c.tte||0):0,amp:c?Math.round(c.amp||0):0,deb:c&&c.deb!=null?c.deb%1440:null,fin:c&&c.fin!=null?c.fin%1440:null,type:d?d.t:''};
    out.push({date:k,romi,mh,ecartTte:mh.tte-romi.tte,habillage:res.jours.some(j=>j.date===k&&j.act==='HA')});
  }
  return out;
}

/* ---------- stockage ---------- */
const stock={
  tous(){try{return JSON.parse(localStorage.getItem(STORE)||'{}')}catch(e){return {}}},
  enregistrer(res){if(!res||!(res.ok||res.tteOk))return false;const a=stock.tous();   /* V40.3.0 : complet, ou TTE contrôlé (amplitude incomplète, signalée) */
    a[res.debut+'_'+res.fin]={version:VERSION,debut:res.debut,fin:res.fin,nom:res.nom,total:res.total,controle:res.ok?'complet':'tte',blocages:res.ok?[]:(res.blocages||[]).slice(0,10),legende:res.legende||{},semaines:res.semaines.map(({lignes,...s})=>s),jours:res.jours.map(({brut,...j})=>j),resume:res.resume,luLe:new Date().toISOString()};
    try{localStorage.setItem(STORE,JSON.stringify(a));return true}catch(e){return false}},
  supprimer(cle){const a=stock.tous();delete a[cle];try{localStorage.setItem(STORE,JSON.stringify(a))}catch(e){}}
};

/* ---------- relevés pour le rapprochement (MHRomiRecon, bloc V35.7) ----------
   Un décompte enregistré devient un relevé ROMI1 avec son détail journalier, au format attendu par MHRomiRecon :
   jours [{date, presence, debut, fin, pauseMin, tteMin}] (journées AC ; repos H3 : absence ; habillage HA : hors TTE). */
function releves(){
  return Object.values(stock.tous()).filter(d=>d&&d.debut&&d.fin&&Array.isArray(d.jours)).map(d=>{
    const par={};
    for(const j of d.jours){
      const x=par[j.date]=par[j.date]||{date:j.date,presence:false,debut:null,fin:null,pauseMin:0,tteMin:0,ac:0};
      if(travail(j)){x.presence=true;x.ac++;if(x.debut==null)x.debut=hhmm(j.deb);x.fin=hhmm(j.fin);
        x.pauseMin+=(j.repDeb!=null&&j.repFin!=null)?ecart(j.repDeb,j.repFin):0;x.tteMin+=j.tte||0}
    }
    const jours=Object.values(par).map(({ac,...x})=>x).sort((a,b)=>a.date.localeCompare(b.date));
    const hs=(d.semaines||[]).reduce((a,s)=>a+(s.hs||0),0);
    return {source:'decompte-journalier',periodStart:d.debut,periodEnd:d.fin,ttePeriodH:d.total.tte/60,hsPeriodH:hs/60,
      presenceDays:jours.filter(x=>x.presence).length,jours,decompte:true};
  });
}

/* ---------- affichage ---------- */
const esc=t=>String(t==null?'':t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const h=m=>m==null?'—':(m<0?'−':'')+Math.floor(Math.abs(m)/60)+'h'+String(Math.abs(m)%60).padStart(2,'0');
const eur=c=>(c/100).toFixed(2).replace('.',',')+' €';
const signe=m=>m===0?'=':(m>0?'+':'−')+h(Math.abs(m));
/* quatorzaines de la période : calcul de MesHeures (calcPer) face au décompte */
function quatorzaines(res){
  const out=[];if(!res.debut||typeof calcPer!=='function'||typeof addD!=='function')return out;
  for(let k=res.debut;k<=res.fin;k=addD(k,14)){
    const fin=addD(k,13),j=res.jours.filter(x=>x.date>=k&&x.date<=fin),P=calcPer(k,1),q=(P.Q||[])[0]||{},G=P.G||{};
    const s=res.semaines.find(x=>x.hs!=null&&j.some(y=>y.semaine===x.numero));
    out.push({debut:k,fin,romi:{tte:j.reduce((a,x)=>a+(x.tte||0),0),hs:s?s.hs:null,ir:j.filter(x=>travail(x)&&x.prim===1554).length,iru:j.filter(x=>travail(x)&&x.prim===959).length,ha:j.filter(x=>x.act==='HA').length},
      mh:{tte:Math.round(q.tte||0),seuil:Math.round(q.seuil||0),hs:Math.round((q.h25||0)+(q.h50||0)),ir:G.ir||0,iru:G.iru||0,trav:q.trav||0}});
  }
  return out;
}
function html(res){
  if(!res)return '';
  const bloque=!(res.ok||res.tteOk),ent='<div class="card"><h2>Décompte journalier ROMI1</h2>';
  if(res.type!=='journalier')return ent+'<div class="al w">Document non reconnu.</div></div>';
  const R=res.resume||{},per='<b>'+fr(res.debut)+' → '+fr(res.fin)+'</b>'+(res.nom?' · '+esc(res.nom):'');
  let o=ent+'<div class="al i">'+per+'</div>'
    +(bloque?'<div class="al w" data-k="romij-etat" data-controle="partiel">Décompte non enregistrable : la lecture ne retombe pas sur les totaux du document.<br>'+res.blocages.map(esc).join('<br>')+'</div>'
      :res.ok?'<div class="al ok" data-k="romij-etat" data-controle="complet">Décompte lu et contrôlé : chaque journée, chaque semaine et le total de la période retombent sur les chiffres du document.</div>'
      :'<div class="al ok" data-k="romij-etat" data-controle="tte">TTE contrôlé : chaque journée travaillée, chaque semaine et le total de la période retombent sur le TTE du document.</div>'
        +'<div class="al i">Amplitude incomplète, signalée et non comblée : '+(res.blocages||[]).map(esc).join(' ; ')+'.</div>')
    +((res.avertissements||[]).length?'<div class="al i">'+res.avertissements.map(esc).join('<br>')+'</div>':'')
    +'<div class="grid"><div><label>Amplitude (habillage compris)</label><input readonly value="'+h(R.amp)+'"></div><div><label>TTE</label><input readonly value="'+h(R.tte)+'"></div>'
    +'<div><label>Jours travaillés</label><input readonly value="'+(R.joursTravailles||0)+'"></div><div><label>Primes (colonne Prim)</label><input readonly value="'+eur(R.primesCents||0)+'"></div></div>'
    +'<div class="al i">'+(R.primes||[]).map(p=>p.nombre+' × '+eur(p.montantCents)+' ('+esc(p.act==='HA'?'habillage':p.act==='AC'?'journée':res.legende&&res.legende[p.act]?String(res.legende[p.act].libelle).toLowerCase():p.act||'?')+')').join(' · ')+'</div>';
  /* comparaison par quatorzaine */
  const Q=quatorzaines(res);
  if(Q.length){
    o+='<h3 style="margin:12px 0 4px">ROMI1 face à MesHeures, par quatorzaine</h3><div style="overflow-x:auto"><table class="mh-romij" style="width:100%;font-size:12px;border-collapse:collapse">'
      +'<tr><th style="text-align:left">Quatorzaine</th><th></th><th>TTE</th><th>HS</th><th>Paniers 15,54 / 9,59</th><th>Habillage</th></tr>';
    for(const q of Q){
      const e=q.mh.tte-q.romi.tte;
      o+='<tr><td rowspan="2">'+fr(q.debut).slice(0,5)+' → '+fr(q.fin).slice(0,5)+'</td><td>ROMI1</td><td>'+h(q.romi.tte)+'</td><td>'+h(q.romi.hs)+'</td><td>'+q.romi.ir+' / '+q.romi.iru+'</td><td>'+q.romi.ha+' j</td></tr>'
        +'<tr><td>MesHeures</td><td'+(e?' style="color:var(--danger,#ff6b6b)"':'')+'>'+h(q.mh.tte)+(e?' ('+signe(e)+')':'')+'</td><td>'+h(q.mh.hs)+(q.mh.seuil!==q.mh.tte?'<br><span class="sub">base '+h(q.mh.seuil)+'</span>':'')+'</td><td>'+q.mh.ir+' / '+q.mh.iru+' <span class="sub">IR / IRU</span></td><td>'+q.mh.trav+' j</td></tr>';
    }
    o+='</table></div><div class="al i" style="font-size:12px">HS MesHeures : base avec CP et RC (calcul de la paie). Paniers : montants du ROMI1 (15,54 € et 9,59 €), tarifs MesHeures IR 15,70 € et IRU 9,69 € : le bulletin fait foi.</div>';
  }
  /* jour par jour */
  const C=comparer(res),diff=C.filter(c=>c.ecartTte!==0);
  o+='<h3 style="margin:12px 0 4px">Jour par jour</h3><div class="al '+(diff.length?'w':'ok')+'">'+(diff.length?diff.length+' journée(s) où le TTE diffère':'Même TTE chaque jour')+'</div>'
    +'<div style="overflow-x:auto"><table class="mh-romij" style="width:100%;font-size:12px;border-collapse:collapse"><tr><th style="text-align:left">Jour</th><th>ROMI1</th><th>TTE ROMI1</th><th>TTE MesHeures</th><th>Écart</th></tr>';
  for(const c of C){
    const hor=c.romi.deb!=null?hhmm(c.romi.deb)+'–'+hhmm(c.romi.fin):'repos';
    o+='<tr'+(c.ecartTte?' style="color:var(--danger,#ff6b6b)"':'')+'><td>'+fr(c.date).slice(0,5)+'</td><td style="white-space:nowrap">'+hor+'</td><td>'+(c.romi.tte?h(c.romi.tte):'—')+'</td><td>'+(c.mh.tte?h(c.mh.tte):'—')+'</td><td>'+signe(c.ecartTte)+'</td></tr>';
  }
  o+='</table></div>'
    +(res.luLe?'<button id="mhRomiJRetour" style="margin-top:9px;width:100%">← Retour à l’écran ROMI1</button><div class="al i" style="font-size:12px">'+(bloque?'Lu le ':'Enregistré le ')+esc(new Date(res.luLe).toLocaleDateString('fr-FR'))+'. Comparaison recalculée avec les journées actuelles de MesHeures.</div>'
      :'<button id="mhRomiJSave" class="ok" style="margin-top:9px;width:100%"'+(bloque?' disabled':'')+'>Enregistrer le décompte</button>')
    +'<div class="al i" style="font-size:12px">Comparaison seulement : aucune journée de MesHeures n’est modifiée.</div></div>';
  return o+(res.luLe?'':historique());
}
/* V40.3.0 : chaque décompte dit son niveau de contrôle ; une lecture partielle d'un relevé de clôture (gardée à part par
   MHClotureJours, utilisée par les écarts pour ses seules lignes lues) est montrée aussi, au lieu de rester invisible */
function partiels(){
  const det=(()=>{try{return (root.MHClotureJours&&root.MHClotureJours.details())||{}}catch(e){return {}}})(),st=stock.tous();
  return Object.entries(det).filter(([k,d])=>d&&!st[k]&&!d.ok&&Array.isArray(d.jours)&&d.jours.length).sort((x,y)=>y[0].localeCompare(x[0]));
}
function historique(){
  const a=Object.entries(stock.tous()).sort((x,y)=>y[0].localeCompare(x[0])),p=partiels();
  if(!a.length&&!p.length)return '';
  return '<div class="card"><h2>Décomptes journaliers enregistrés</h2>'+a.map(([k,d])=>'<div class="al i" data-controle="'+esc(d.controle||'complet')+'"><b>'+fr(d.debut)+' → '+fr(d.fin)+'</b> · amplitude '+h(d.total&&d.total.amp)+' · TTE '+h(d.total&&d.total.tte)
    +' · '+((d.resume&&d.resume.joursTravailles)||0)+' j <button data-romij-del="'+esc(k)+'" style="float:right">Supprimer</button>'
    +'<br><span class="sub">'+(d.controle==='tte'?'TTE contrôlé, amplitude incomplète':'lu et contrôlé')+'</span>'
    +'<br><button data-romij-voir="'+esc(k)+'" style="margin-top:6px">Voir la comparaison jour par jour</button></div>').join('')
    +p.map(([k,d])=>'<div class="al w" data-k="romij-partiel" data-controle="partiel"><b>'+fr(d.debut)+' → '+fr(d.fin)+'</b> · lecture partielle du relevé de clôture ('+d.jours.length+' lignes) <button data-romij-oubli="'+esc(k)+'" style="float:right">Oublier</button>'
      +'<br><span class="sub">'+esc((d.blocages||[]).join(' ; '))+'</span><br>Les écarts n’utilisent que les lignes lues. Enregistre à nouveau le relevé de clôture pour relancer la lecture.'
      +'<br><button data-romij-voirp="'+esc(k)+'" style="margin-top:6px">Voir les lignes lues</button></div>').join('')+'</div>';
}
function brancher(el,res,rafraichir){
  const b=el.querySelector('#mhRomiJSave');
  if(b&&res)b.onclick=()=>{if(stock.enregistrer(res)){try{document.dispatchEvent(new CustomEvent('mh:romi1-jours-saved'))}catch(e){}b.textContent='Décompte enregistré';b.disabled=true;rafraichir&&setTimeout(rafraichir,600)}};
  /* décompte enregistré : comparaison rouverte, recalculée avec les journées actuelles de MesHeures */
  el.querySelectorAll('[data-romij-voir]').forEach(x=>x.onclick=()=>{const d=stock.tous()[x.getAttribute('data-romij-voir')];if(!d)return;
    const r={type:'journalier',ok:d.controle!=='tte',tteOk:true,avertissements:[],...d,blocages:d.blocages||[]};
    el.innerHTML='<div class="card"><h2>Relevé ROMI1</h2><div class="al i">Décompte enregistré</div></div>'+html(r);
    const ret=el.querySelector('#mhRomiJRetour');if(ret)ret.onclick=()=>rafraichir&&rafraichir();
    try{el.scrollIntoView({block:'start'})}catch(e){}});
  el.querySelectorAll('[data-romij-voirp]').forEach(x=>x.onclick=()=>{const d=(partiels().find(([k])=>k===x.getAttribute('data-romij-voirp'))||[])[1];if(!d)return;
    const r={type:'journalier',ok:false,tteOk:false,avertissements:[],semaines:[],total:null,nom:'',...d,blocages:d.blocages||[]};r.resume=resumer(r);
    el.innerHTML='<div class="card"><h2>Relevé ROMI1</h2><div class="al i">Lecture partielle du relevé de clôture</div></div>'+html(r);
    const ret=el.querySelector('#mhRomiJRetour');if(ret)ret.onclick=()=>rafraichir&&rafraichir();
    try{el.scrollIntoView({block:'start'})}catch(e){}});
  el.querySelectorAll('[data-romij-oubli]').forEach(x=>x.onclick=()=>{const id=x.getAttribute('data-romij-oubli'),D=root.MHDialogue,oubli=()=>{try{root.MHClotureJours.oublier(id)}catch(e){}rafraichir&&rafraichir()};
    if(!D){if(confirm('Oublier cette lecture partielle ?'))oubli();return}
    D.confirmer({titre:'Oublier cette lecture partielle ?',message:'Les lignes lues dans le relevé de clôture ne serviront plus aux écarts. Le relevé ROMI1 enregistré et tes journées ne changent pas.',action:'Oublier',danger:true}).then(ok=>{if(ok)oubli()})});
  el.querySelectorAll('[data-romij-del]').forEach(x=>x.onclick=()=>{const id=x.getAttribute('data-romij-del'),D=root.MHDialogue,suppr=()=>{stock.supprimer(id);rafraichir&&rafraichir()};
    if(!D){if(confirm('Supprimer ce décompte ?'))suppr();return}
    D.confirmer({titre:'Supprimer ce décompte journalier ?',message:'Le décompte enregistré dans MesHeures sera supprimé. Tes journées ne changent pas.',action:'Supprimer',danger:true}).then(ok=>{if(ok)suppr()})});
}

root.MHRomiJournalier={version:VERSION,lire,comparer,stock,hhmm,html,historique,brancher,quatorzaines,releves,_test:{hm,duree,euro,dateIso,raisonIncoherence,verifier,resumer,rendre,grille,bande,casesLegende,binariser,semaineDe,travail,ligneCoupee,caseTexte}};
})(typeof window!=='undefined'?window:globalThis);
