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
t('V39.9.0 : bruit OCR en marge (« fe Heures supplémentaires 50% 12.92 … ce », « ( Heures … ») : lu, bulletin réel d’octobre',()=>{
  assert.equal(H([L('fe Heures supplémentaires 50% 12.92 21.0300 271.71 ce',8,133,200)],'50'),12.92);
  assert.equal(H([L('( Heures supplémentaires 25% 31.17 17.5250 546.25',8,129,200)],'25'),31.17);
  assert.equal(H([L('Exonération sociale sur heures supplémentaires 50% 817.96',8,140,200)],'50'),null,'autre libellé contenant « heures supplémentaires » : refusé')});
t('V39.9.0 : apostrophe typographique « d’amplitude » (bulletin réel d’août) : dépassement d’amplitude 1.17 lu',()=>{
  const C=ctx.MHSpecializedReader._test.bulletinColonne;
  assert.equal(C([L('Indemnité de dépassement d’amplitude journalière 100 % 1.17 14.0200 16.40',12,150,200)],[/^indemnite de depassement d'amplitude journaliere 100 ?%/,/^depassement d'amplitude/],0),1.17)});
t('V39.9.0 : bruit OCR avant « Indemnité d’habillage » (« ( Indemnité … 3.50 12.9688 45.39 ce ») : base 3.50',()=>{
  const R=ctx.MHSpecializedReader._test.bulletinRowNumbers;
  assert.equal(Array.from(R([L("( Indemnité d'habillage et de déshabillage 3.50 12.9688 45.39 ce",8,137,200)],[/^indemnite d'habillage et de deshabillage\b/]))[0],3.5)});
t('V39.9.0 : « Majoration heures de jour férié 14.00 14.0200 196.28 » : 14 heures',()=>{
  const C=ctx.MHSpecializedReader._test.bulletinColonne;
  assert.equal(C([L('Majoration heures de jour férié 14.00 14.0200 196.28',12,150,200)],[/^majoration (?:des )?heures (?:de )?jours? ferie/],0),14);
  assert.equal(C([L('Salaire de base 151.67 14.02 2 126.41',12,120,200)],[/^majoration (?:des )?heures (?:de )?jours? ferie/],0),null)});
t('pas de ligne HS 50 % : null (aucune valeur inventée)',()=>{assert.equal(H(colonnes.filter(l=>!/50%/.test(l.text)),'50'),null)});
t('libellé seul sans nombre sur la rangée : null',()=>{assert.equal(H([L('Heures supplémentaires 50%',12,133,90)],'50'),null)});
/* V38.0.0 : taux horaire du bulletin (rangée « Salaire de base ») */
const X=ctx.MHSpecializedReader._test;
const avecTaux=colonnes.concat([L('14.02',205,120,225),L('2 126.41',240,120,270)]);
t('V38 : taux horaire lu sur la rangée « Salaire de base » (151.67 × 14.02 = 2 126.41) : 14.02',()=>{assert.deepEqual(Array.from(X.bulletinRangee(avecTaux,/^salaire de base\b/)),[151.67,14.02,2126.41]);assert.equal(X.bulletinTaux(avecTaux),14.02)});
t('V38 : sans le montant, taux confirmé par le taux des HS 25 % (17.52 ≈ 14.02 × 1,25)',()=>{assert.equal(X.bulletinTaux(avecTaux.filter(l=>l.text!=='2 126.41')),14.02)});
t('V38 : taux non confirmé (ni montant ni HS 25 % cohérents) : null, aucune valeur supposée',()=>{
  const faux=avecTaux.map(l=>l.text==='14.02'?L('41.02',205,120,225):l);assert.equal(X.bulletinTaux(faux),null);assert.equal(X.bulletinTaux(colonnes),null)});
t('V38 : nombres sur la ligne du libellé (« Salaire de base 151,67 13,8000 2 093,05 ») : 13.8',()=>{assert.equal(X.bulletinTaux([L('Salaire de base 151,67 13,8000 2 093,05',12,120,200)]),13.8)});
t('V38.0.0 : colonnes de toutes les rangées ; libellé présent mais illisible : jamais la valeur d’un autre libellé',()=>{
  const C=ctx.MHSpecializedReader._test.bulletinColonne;
  const r=[L('Salaire de base',12,120,60),L('Indemnité de Repas',12,140,80),L('151.67',175,120,195),L('13.80',205,120,225),L('2 093.05',240,120,270),L('11.00',178,140,195),L('5.30',205,140,225),L('58.30',240,140,270)];
  assert.equal(C(r,[/^salaire de base\b/],0),151.67);assert.equal(C(r,[/^salaire de base\b/],1),13.8);assert.equal(C(r,[/^salaire de base\b/],'dernier'),2093.05);
  assert.equal(C(r,[/^indemnite de repas\b(?! unique)/],0),11);
  const n=[L('Net payé',12,300,50),L('Net à payer avant impôt sur le revenu 2 700.00',12,280,200)];
  assert.equal(C(n,[/^net paye\b/,/^net a payer\b/],0),null,'« Net payé » illisible : null');
  const NET=[/^net paye\b/,/^net a payer\b(?!.*avant)/];
  assert.equal(C(n.slice(1),NET,0),null,'« Net à payer avant impôt » : jamais pris pour le net payé');
  assert.equal(C([L('Net à payer 2 214.37',12,300,200)],NET,0),2214.37,'« Net payé » absent, « Net à payer » : lu');
  assert.equal(C(r,[/^salaire brut\b/],0),null,'libellé absent : null')});

console.log(fails?`\n${fails} échec(s)`:'\nTests V37.9.1-C (HS du bulletin) : OK');process.exit(fails?1:0);
