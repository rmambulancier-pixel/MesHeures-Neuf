#!/usr/bin/env node
/*
 * V37.7 (cache 37.6.0-K) — Interface Material 3 Expressive : fichiers, licences, hors ligne (Node, sans navigateur).
 * Lancer : node tests/v377-interface.test.js
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+e.message)}};
const html=fs.readFileSync(path.join(WEB,'index.html'),'utf8'),sw=fs.readFileSync(path.join(WEB,'sw.js'),'utf8'),css=fs.readFileSync(path.join(WEB,'style/v377-m3.css'),'utf8');
t('police embarquée (Google Sans Flex, woff) et ses licences (OFL, marques) présentes',()=>{
  const f=fs.readFileSync(path.join(WEB,'fonts/GoogleSansFlex-mh.woff'));assert.equal(f.slice(0,4).toString('latin1'),'wOFF');assert.ok(f.length<600000,'taille '+f.length);
  assert.ok(/SIL OPEN FONT LICENSE/i.test(fs.readFileSync(path.join(WEB,'fonts/OFL-GoogleSansFlex.txt'),'utf8')));
  assert.ok(fs.existsSync(path.join(WEB,'fonts/TRADEMARKS-GoogleSansFlex.md')));
  assert.ok(/Apache License/.test(fs.readFileSync(path.join(WEB,'fonts/LICENSE-material-symbols.txt'),'utf8')))});
t('hors ligne : aucune police ni icône chargée depuis Internet',()=>{assert.ok(!/fonts\.googleapis|fonts\.gstatic|https?:\/\//.test(css.replace(/\/\*[\s\S]*?\*\//g,'')))});
t('feuille V37.7 chargée en dernier, après v30 / v31 / v32',()=>{const i=html.indexOf('style/v377-m3.css');assert.ok(i>html.indexOf('style/v32-fixes.css')&&i>html.indexOf('style/v31-home.css')&&i>html.indexOf('style/v30.css'))});
t('cache hors ligne : feuille, police et icônes listées',()=>{for(const f of ["'./style/v377-m3.css?v=","'./fonts/GoogleSansFlex-mh.woff'","'./scripts/app-v377-icones.js?v="])assert.ok(sw.includes(f),f)});
t('thème clair redéfini (jetons) ; mouvement réduit respecté',()=>{assert.ok(/:root\[data-theme="light"\]\{[^}]*--m-bg:#F6FBF3/.test(css));assert.ok(/prefers-reduced-motion:reduce/.test(css))});
t('icônes : module valide, toutes les icônes utilisées existent',()=>{const ctx={window:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(WEB,'scripts/app-v377-icones.js'),'utf8'),ctx);
  const I=ctx.window.MHIcone;assert.ok(/^<svg class="mhi" aria-hidden="true"/.test(I('home')));assert.ok(/role="img" aria-label="Réglages"/.test(I('settings',{titre:'Réglages'})));assert.equal(I('inconnue'),'');
  const home=fs.readFileSync(path.join(WEB,'scripts/app-v31-home.js'),'utf8'),m=home.match(/const ICONES = \{([^}]*)\}/);assert.ok(m,'table des pictogrammes');
  for(const n of [...m[1].matchAll(/: '([a-z_]+)'/g)].map(x=>x[1]))assert.ok(I(n),'pictogramme Accueil : '+n);
  for(const n of ['home','edit','calendar_month','euro','monitoring','event','expand_more','close','verified_user','payments','settings'])assert.ok(I(n),'icône '+n)});
t('navigation : 5 onglets ; Prévu dans Planning (bascule), onglet Planning allumé sur Prévu',()=>{const v30=fs.readFileSync(path.join(WEB,'scripts/app-v30.js'),'utf8');
  assert.equal((v30.match(/b\('(home|jour|mois|paie|analyse)'/g)||[]).length,5);assert.ok(v30.includes("t==='prevu'?'mois':t"));assert.ok(v30.includes('data-k="seg-prevu"'))});
t('Saisie : tous les types de journée restent proposés (Travail, Repos, Nuit + 8 sous « Autre »)',()=>{const ui=fs.readFileSync(path.join(WEB,'scripts/app-ui.js'),'utf8');
  for(const x of ['T:','REPOS:','NUIT:','RC:','CP:','MAL:','FORMATION:','MISE_A_NIVEAU:','VISITE_MEDICALE:','REUNION:','AUTRE_ACTIVITE:'])assert.ok(ui.includes('  '+x),x);
  assert.ok(ui.includes("const _TP=['T','REPOS','NUIT']"))});
t('repas : sélecteur unique de la journée inchangé (Auto, Extérieur IR, Intérieur IRU, Aucun), aucun sélecteur par pause',()=>{const ui=fs.readFileSync(path.join(WEB,'scripts/app-ui.js'),'utf8');
  for(const x of [">Auto</button>",">Extérieur (IR)</button>",">Intérieur (IRU)</button>",">Aucun</button>"])assert.ok(ui.includes(x),x);assert.ok(!/setP\(\$\{i\},'(lieu|panier|repas)'/.test(ui))});
console.log(fails?`\n${fails} échec(s)`:'\nTests V37.7 (interface, fichiers) : OK');process.exit(fails?1:0);
