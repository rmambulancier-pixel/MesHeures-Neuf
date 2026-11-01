#!/usr/bin/env node
/*
 * MesHeures V37.9.0 : numéro de version, source unique.
 *
 * version.properties contient VERSION (versionName), VERSION_CODE (versionCode) et REVISION (révision du cache web :
 * VERSION pour une version publiée, VERSION-<lettre> pour une candidate). Gradle lit VERSION et VERSION_CODE ; ce script
 * reporte VERSION et REVISION dans chaque fichier qui les affiche ou les utilise (titre, métadonnées, scripts, cache du
 * service worker, adresse d'entrée Android).
 *
 *   node outils/version.js 37.9.0 A     candidate A de la 37.9.0 (cache 37.9.0-A)
 *   node outils/version.js 37.9.0       version publiée (cache 37.9.0)
 *   node outils/version.js --verifier   contrôle : chaque fichier porte la version de version.properties (code 1 sinon)
 *
 * Avant : une quinzaine de fichiers modifiés à la main à chaque candidate ; un oubli laissait le téléphone sur les
 * anciens scripts (révision du cache) ou affichait une mauvaise version. tests/v390-version.test.js vérifie que chaque
 * mention de la version dans le code est couverte par ce tableau.
 */
'use strict';
const fs=require('fs'),path=require('path');
const REPO=path.join(__dirname,'..'),W='app/src/main/assets/web/',S=W+'scripts/';
const PROPS='version.properties';

/* [fichier, motif (un groupe : la valeur), 'v' = VERSION ou 'r' = REVISION, nombre minimal d'occurrences] */
const CIBLES=[
  ['app/src/main/java/com/mesheures/app/core/HybridCore.java',/VERSION = "([^"]+)"/g,'v',1],
  ['app/src/main/java/com/mesheures/app/core/HybridCore.java',/index\.html\?v=([^"]+)"/g,'r',1],
  [W+'sw.js',/const CACHE='mesheures-shell-v([^']+)'/g,'r',1],
  [W+'sw.js',/\?v=([0-9][0-9A-Za-z.-]*)/g,'r',1],
  [W+'index.html',/<title>MesHeures V([^<]+)<\/title>/g,'v',1],
  [W+'index.html',/name="application-version" content="([^"]+)"/g,'v',1],
  [W+'index.html',/id="mhVersion"[^>]*>V([^<]+)</g,'v',1],
  [W+'index.html',/moteur ROMI1 V([0-9][0-9.]*[0-9])/g,'v',1],
  [W+'index.html',/\?v=([0-9][0-9A-Za-z.-]*)/g,'r',30],
  [W+'manifest.json',/"version": "([^"]+)"/g,'v',1],
  [S+'app.js',/const MH_V='([^']+)'/g,'v',1],
  [S+'app.js',/\$\('mhVersion'\)\.textContent='V([^']+)'/g,'v',1],
  [S+'app.js',/sw\.js\?v=([^']+)'/g,'r',1],
  [S+'app-v30.js',/const V='([^']+)'/g,'v',1],
  [S+'app-v30.js',/\$\('mhVersion'\)\.textContent='V([^']+)'/g,'v',1],
  [S+'app-v30.js',/document\.title='MesHeures V([^']+)'/g,'v',1],
  [S+'app-v30.js',/const PDF_V='([^']+)'/g,'v',1],
  [S+'app-v30-smart.js',/const V = '([^']+)'/g,'v',1],
  [S+'app-v31-4-smart.js',/const V = '([^']+)'/g,'v',1],
  [S+'app-v31-home.js',/const V = '([^']+)'/g,'v',1],
  [S+'app-v37-dossier.js',/const V='([^']+)'/g,'v',1],
  [S+'app-v378-widget.js',/const V='([^']+)'/g,'v',1],
  [S+'app-pay.js',/meta\.setAttribute\('content','([^']+)'\)/g,'v',1],
];

const lire=f=>fs.readFileSync(path.join(REPO,f),'utf8');
function proprietes(){return Object.fromEntries(lire(PROPS).trim().split(/\r?\n/).filter(l=>l.includes('=')).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1).trim()]))}
function code(v){const [a,b,c]=v.split('.').map(Number);return a*100+b*10+c}

/* Applique (ou contrôle) les valeurs ; renvoie la liste des écarts. */
function appliquer(version,revision,ecrire){
  const ecarts=[],textes={};
  for(const [f,motif,quoi,min] of CIBLES){
    const attendu=quoi==='v'?version:revision;let n=0;
    textes[f]=(textes[f]!==undefined?textes[f]:lire(f)).replace(motif,(tout,val)=>{n++;
      if(val!==attendu)ecarts.push(f+' : '+tout.slice(0,60)+' (attendu '+attendu+')');
      return tout.replace(val,attendu)});
    if(n<min)ecarts.push(f+' : '+n+' occurrence(s) de '+motif+' (au moins '+min+')');
  }
  if(ecrire)for(const f in textes)fs.writeFileSync(path.join(REPO,f),textes[f]);
  return ecarts;
}

/* Mentions d'une valeur dans le code (commentaires exclus) qui ne sont couvertes par aucune cible : à ajouter au tableau. */
function nonCouvertes(valeur){
  const echap=valeur.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),out=[];
  for(const f of [...new Set(CIBLES.map(c=>c[0]))].concat(fichiersCode())){
    const brut=lire(f),couvert=new Array(brut.length).fill(false);
    for(const [g,motif] of CIBLES)if(g===f)for(const m of brut.matchAll(new RegExp(motif.source,'g')))for(let i=m.index;i<m.index+m[0].length;i++)couvert[i]=true;
    // commentaires exclus : blocs, fins de ligne (hors adresses), commentaires HTML
    const sansCom=brut.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g,x=>' '.repeat(x.length)).replace(/(^|[^:'"\\])\/\/[^\n]*/g,(x,p)=>p+' '.repeat(x.length-p.length));
    for(const m of sansCom.matchAll(new RegExp('(?<![0-9.])'+echap+'(?![0-9])','g')))if(!couvert[m.index])out.push(f+' : …'+brut.slice(Math.max(0,m.index-40),m.index+valeur.length+10).replace(/\s+/g,' ')+'…');
  }
  return [...new Set(out)];
}
function fichiersCode(){
  const out=[],walk=d=>{for(const e of fs.readdirSync(path.join(REPO,d),{withFileTypes:true})){const p=d+'/'+e.name;
    if(e.isDirectory()){if(e.name!=='vendor')walk(p)}else if(/\.(js|html|json|css|java|kt|xml)$/.test(e.name))out.push(p)}};
  walk('app/src/main');return out;
}

module.exports={CIBLES,proprietes,appliquer,nonCouvertes,code};

if(require.main===module){
  const a=process.argv.slice(2);
  if(a[0]==='--verifier'){
    const p=proprietes(),e=appliquer(p.VERSION,p.REVISION,false);
    if(String(code(p.VERSION))!==p.VERSION_CODE)e.push(PROPS+' : VERSION_CODE '+p.VERSION_CODE+' (attendu '+code(p.VERSION)+')');
    if(!(p.REVISION===p.VERSION||new RegExp('^'+p.VERSION.replace(/\./g,'\\.')+'-[A-Z]$').test(p.REVISION)))e.push(PROPS+' : REVISION '+p.REVISION);
    console.log(e.length?e.join('\n'):'Version '+p.VERSION+' ('+p.VERSION_CODE+'), cache '+p.REVISION+' : '+CIBLES.length+' emplacements conformes');
    process.exit(e.length?1:0);
  }
  if(!/^\d+\.\d\.\d$/.test(a[0]||'')||(a[1]&&!/^[A-Z]$/.test(a[1]))){console.log('Usage : node outils/version.js 37.9.0 [A] | --verifier');process.exit(2)}
  const version=a[0],revision=a[1]?version+'-'+a[1]:version,vc=code(version);
  const avant=proprietes();
  if(vc<Number(avant.VERSION_CODE))throw new Error('versionCode '+vc+' inférieur à '+avant.VERSION_CODE+' : Android refuserait la mise à jour');
  fs.writeFileSync(path.join(REPO,PROPS),'VERSION='+version+'\nVERSION_CODE='+vc+'\nREVISION='+revision+'\n');
  appliquer(version,revision,true);
  const reste=appliquer(version,revision,false);
  console.log((reste.length?reste.join('\n')+'\n':'')+'Version '+version+' ('+vc+'), cache '+revision+' : '+CIBLES.length+' emplacements mis à jour');
  process.exit(reste.length?1:0);
}
