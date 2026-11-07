#!/usr/bin/env node
/*
 * V37.9.1-C : lecture des heures HS 25 % / 50 % du bulletin.
 * Constat (03/11/2026) : bulletin d'octobre « Heures supplémentaires 50% 12.92 », historique MesHeures « — » (août,
 * septembre, octobre). Cause : sur la maquette réelle, Tesseract rend le libellé et la colonne Base en blocs séparés ;
 * le lecteur ne cherchait les heures que sur la ligne du libellé.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const S=path.join(__dirname,'..','app/src/main/assets/web/scripts');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const ctx={console,_mhLibSrc:null};ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(S,'specialized-reader.js'),'utf8'),ctx);
const H=ctx.MHSpecializedReader._test.bulletinHsHeures;
const L=(text,x0,y0,x1=x0+40,y1=y0+3)=>({page:1,text,x0,x1,y0,y1});
/* maquette réelle : libellés (x 12-90), colonne Base (x 170-195), Taux (x 205-225), rangées tous les 4,3 pt */
const colonnes=[L('Salaire de base',12,120,60),L('Heures supplémentaires 25%',12,129,90),L('Heures supplémentaires 50%',12,133.3,90),
  L("Indemnité d'habillage et de déshabillage",12,137.6,110),L('151.67',175,120,195),L('31.17',178,129,195),L('12.92',178,133.3,195),L('3.83',182,137.6,195),
  L('17.52',205,129,225),L('21.03',205,133.3,225)];
t('libellé et colonne Base en blocs séparés : HS 25 % 31.17, HS 50 % 12.92 (bulletin d’octobre)',()=>{assert.equal(H(colonnes,'25'),31.17);assert.equal(H(colonnes,'50'),12.92)});
t('Base illisible : ni la rangée voisine ni le taux (21.03) pris pour des heures',()=>{const sans=colonnes.filter(l=>l.text!=='12.92');assert.equal(H(sans,'50'),null)});
t('nombres sur la ligne du libellé (bulletin synthétique) : lus sur la ligne, le « 50 » du libellé ignoré',()=>{
  const l=[L('Heures supplementaires 50% 26,58 20,7000 550,21',12,133,200)];assert.equal(H(l,'50'),26.58)});
t('lectures OCR « S0% », « 5O %», « 2S% » reconnues',()=>{
  assert.equal(H([L('Heures supplémentaires S0% 12.92 21.03',12,1,200)],'50'),12.92);
  assert.equal(H([L('Heures supplémentaires 5O % 12.92',12,1,200)],'50'),12.92);
  assert.equal(H([L('Heures supplémentaires 2S% 31.17',12,1,200)],'25'),31.17)});
t('nombre court aligné à droite (« 9.75 » commence plus à droite que « 151.67 ») : lu',()=>{
  const l=colonnes.map(x=>x.text==='12.92'?L('9.75',186,133.3,195):x);assert.equal(H(l,'50'),9.75)});
t('pas de ligne HS 50 % : null (aucune valeur inventée)',()=>{assert.equal(H(colonnes.filter(l=>!/50%/.test(l.text)),'50'),null)});
t('libellé seul sans nombre sur la rangée : null',()=>{assert.equal(H([L('Heures supplémentaires 50%',12,133,90)],'50'),null)});
console.log(fails?`\n${fails} échec(s)`:'\nTests V37.9.1-C (HS du bulletin) : OK');process.exit(fails?1:0);
