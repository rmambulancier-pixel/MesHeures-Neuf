#!/usr/bin/env node
/*
 * V37.6.0-H — Section « Extensions » retirée (Node, sans navigateur).
 * Raisons (16/10/2026) : Statistiques et Bulletin+ affichaient des chiffres faux (TTE « 39h12 » pour 561 journées,
 * « 0h00 » d'HS), Mes Droits et Dossier Prud'hommes doublaient l'Accueil et le Dossier, et « Installer .mhplugin »
 * faisait tourner du code extérieur qui recevait journées, paie et constats.
 * Le fichier app-plugins.js est conservé (non chargé) ; les modules déjà enregistrés restent dans le stockage.
 */
const fs=require('fs'),path=require('path'),assert=require('assert');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+e.message)}};
const html=fs.readFileSync(path.join(WEB,'index.html'),'utf8'),sw=fs.readFileSync(path.join(WEB,'sw.js'),'utf8');
const scripts=[...html.matchAll(/<script[^>]+src="\.?\/?(scripts\/[^"?]+)/g)].map(m=>m[1]);
t('index.html : le module d’extensions n’est plus chargé',()=>assert.ok(!scripts.includes('scripts/app-plugins.js')));
t('index.html : plus de section Extensions ni de bouton d’installation',()=>{
  assert.ok(!/plugin-manager|mhPluginList|Installer \.mhplugin|mhImportPlugin|mhPluginExport|mhPluginInfo/.test(html))});
t('sw.js : le module d’extensions n’est plus mis en cache',()=>assert.ok(!/app-plugins\.js/.test(sw)));
t('chaque script chargé par index.html existe et est dans le cache hors ligne',()=>{
  for(const s of scripts){assert.ok(fs.existsSync(path.join(WEB,s)),s);assert.ok(sw.includes("'./"+s+'?v=')||sw.includes("'./"+s+"'"),'cache : '+s)}});
t('aucun autre script n’appelle les fonctions du module d’extensions sans garde',()=>{
  const n=['mhImportPlugin','mhPluginExport','mhPluginInfo','mhRenderPlugins','mhTogglePlugin','mhRemovePlugin','mhLoadPlugins'];
  for(const f of fs.readdirSync(path.join(WEB,'scripts')).filter(f=>f.endsWith('.js')&&f!=='app-plugins.js')){
    const s=fs.readFileSync(path.join(WEB,'scripts',f),'utf8');
    for(const x of n){const i=s.indexOf(x);if(i<0)continue;assert.ok(new RegExp("typeof "+x+"\\s*===\\s*'function'").test(s),f+' : '+x+' appelé sans garde')}}});
t('app-plugins.js conservé (non supprimé, audit possible)',()=>assert.ok(fs.existsSync(path.join(WEB,'scripts/app-plugins.js'))));
console.log(fails?`\n${fails} échec(s)`:'\nTests V37.6.0-H (extensions retirées) : OK');process.exit(fails?1:0);
