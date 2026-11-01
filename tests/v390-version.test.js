#!/usr/bin/env node
/*
 * V37.9.0 : numéro de version, source unique (version.properties, outils/version.js).
 *  1. chaque emplacement porte la version et la révision du cache de version.properties ;
 *  2. aucune mention de la version dans le code (hors commentaires) n'échappe au script : un oubli est impossible ;
 *  3. le script, essayé sur une copie, met à jour tous les emplacements (candidate puis version publiée) et refuse un
 *     versionCode inférieur (Android refuserait d'installer par-dessus l'application).
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),V=require('../outils/version.js');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const p=V.proprietes();

t('version.properties : VERSION '+p.VERSION+', VERSION_CODE '+p.VERSION_CODE+', REVISION '+p.REVISION,()=>{
  assert.ok(/^\d+\.\d\.\d$/.test(p.VERSION));assert.equal(Number(p.VERSION_CODE),V.code(p.VERSION));
  assert.ok(p.REVISION===p.VERSION||new RegExp('^'+p.VERSION.replace(/\./g,'\\.')+'-[A-Z]$').test(p.REVISION))});
t('chaque emplacement ('+V.CIBLES.length+') porte cette version et cette révision',()=>{assert.deepEqual(V.appliquer(p.VERSION,p.REVISION,false),[])});
t('aucune mention de la version hors du tableau du script (commentaires exclus)',()=>{
  assert.deepEqual(V.nonCouvertes(p.VERSION),[]);if(p.REVISION!==p.VERSION)assert.deepEqual(V.nonCouvertes(p.REVISION),[])});
t('Gradle lit VERSION et VERSION_CODE de version.properties',()=>{
  const g=fs.readFileSync(path.join(REPO,'app/build.gradle'),'utf8');assert.ok(/versionProps\['VERSION'\]/.test(g)&&/versionProps\['VERSION_CODE'\]/.test(g))});

/* essai sur une copie */
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mhv-'));
const copier=f=>{fs.mkdirSync(path.dirname(path.join(tmp,f)),{recursive:true});fs.copyFileSync(path.join(REPO,f),path.join(tmp,f))};
['version.properties','outils/version.js',...new Set(V.CIBLES.map(c=>c[0]))].forEach(copier);
const lancer=(...a)=>cp.spawnSync('node',[path.join(tmp,'outils/version.js'),...a],{encoding:'utf8'});
const [a,b]=p.VERSION.split('.').map(Number),suivante=a+'.'+(b<9?b+1:b)+'.'+(b<9?0:9);
t('candidate : node outils/version.js '+suivante+' A → chaque emplacement mis à jour, contrôle conforme',()=>{
  const r=lancer(suivante,'A');assert.equal(r.status,0,r.stdout+r.stderr);
  const q=lancer('--verifier');assert.equal(q.status,0,q.stdout);
  const pr=fs.readFileSync(path.join(tmp,'version.properties'),'utf8');assert.ok(pr.includes('VERSION='+suivante)&&pr.includes('REVISION='+suivante+'-A')&&pr.includes('VERSION_CODE='+V.code(suivante)));
  const sw=fs.readFileSync(path.join(tmp,'app/src/main/assets/web/sw.js'),'utf8');assert.ok(sw.includes("mesheures-shell-v"+suivante+"-A'"));
  const idx=fs.readFileSync(path.join(tmp,'app/src/main/assets/web/index.html'),'utf8');assert.ok(idx.includes('<title>MesHeures V'+suivante+'</title>')&&!idx.includes('?v='+p.REVISION+'"'))});
t('version publiée : node outils/version.js '+suivante+' → cache sans lettre',()=>{
  const r=lancer(suivante);assert.equal(r.status,0,r.stdout+r.stderr);
  assert.ok(fs.readFileSync(path.join(tmp,'app/src/main/assets/web/sw.js'),'utf8').includes("mesheures-shell-v"+suivante+"'"));assert.equal(lancer('--verifier').status,0)});
t('versionCode inférieur refusé (Android refuserait la mise à jour), fichiers inchangés',()=>{
  const avant=fs.readFileSync(path.join(tmp,'version.properties'),'utf8'),r=lancer('37.0.0');
  assert.notEqual(r.status,0);assert.equal(fs.readFileSync(path.join(tmp,'version.properties'),'utf8'),avant)});
t('contrôle en échec si un emplacement a été oublié',()=>{
  const f=path.join(tmp,'app/src/main/assets/web/manifest.json');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/"version": "[^"]+"/,'"version": "1.0.0"'));
  const q=lancer('--verifier');assert.equal(q.status,1);assert.ok(/manifest\.json/.test(q.stdout),q.stdout)});
fs.rmSync(tmp,{recursive:true,force:true});

console.log(fails?`\n${fails} échec(s)`:'\nTests V37.9.0 (version, source unique) : OK');process.exit(fails?1:0);
