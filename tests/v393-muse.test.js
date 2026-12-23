#!/usr/bin/env node
/*
 * V39.3.0 : Muse. Contrôles statiques (le comportement est testé dans v393-muse.browser.js et par les tests JVM de
 * app/src/test, lancés par Gradle dans la CI) :
 *  - le calcul n'est pas touché : moteur, ROMI1, rapprochement, contrôle du mois, règles du transport sanitaire et textes
 *    légaux identiques octet pour octet à la V39.2.0 ;
 *  - le module est chargé (index.html, cache hors ligne) ; port 8767, distinct d'Étal (8765) et de Coffre (8766) ;
 *  - portée Drive unique drive.file ; aucune bibliothèque cliente Drive ; aucun secret dans le code ajouté ;
 *  - le jeton n'est écrit que dans le stockage chiffré (Keystore), jamais en clair dans un fichier ou un journal.
 */
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert');
const R=path.join(__dirname,'..'),WEB=path.join(R,'app/src/main/assets/web'),KT=path.join(R,'app/src/main/java/com/mesheures/app/muse');
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;console.log('  ok  '+m)};
const lire=p=>fs.readFileSync(p,'utf8');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

/* calcul inchangé depuis la V39.2.0 (3b1cb0f), sauf la règle des deux repas de la V39.3.1 */
const FIGES={
  'app-core.js':'661c03bc1167f8e2d04f5e290cac4ff75c8264c02cb4b7851011e03246d4ebb8', // V39.3.1 deux repas, V39.3.3 périodes réelles (déclarées dans tests/lib/core-v376.js)
  'romi-master.js':'ba514bec07bc70ad919eb59a19e591c665a3c38e35c0c7c688f80219efa9dd18', // V39.3.5 : message après « Enregistrer » ; V39.9.0 (V40 E3) : tableau jour par jour du relevé de clôture lu après l'enregistrement (MHClotureJours), valeurs de la clôture inchangées ; V40.3.0 : écran (sans pictogramme, version de l'application, grille masquée sans PDF) et résultat du tableau jour par jour annoncé après « Enregistrer » ; lecture des valeurs inchangée
  'app-v37-romi-reconciliation.js':'dda71edec508c01155a59c04c1ff106bf0951d57a4aebaf23b244d213d415c83',
  'app-v35-7-romi-reconciliation.js':'eccd4956034be2b7333d8853591b1e058f0d91776bea59166d27d6a035a64c57',
  'app-v391-romi-journalier.js':'7b20b13b6d2a8c43342c44df478a072007a7de2dad0cbd91aed0d57d869727e9', // V39.9.0 (V40 E3) : titre « ROMIA » accepté (bandeau des relevés de clôture lu par l'OCR) ; lecture et contrôles inchangés ; V40.3.0 (moteur 2.0.0) : page suivante sans en-tête, libellés de semaine abîmés, codes lus dans leur case (FN/HA, 26, 30), niveau « TTE contrôlé » ; contrôles des lignes, semaines et période inchangés
  'app-v38-controle.js':'ea521ab68d5183193cf4ca0aac6898401990584fb985738496db5b0cea235eac', // V39.3.3 : relevé de 2 ou 3 quatorzaines ; V39.5.0 : brut comparé « comme le bulletin » (MHPaieBulletin) ; V39.5.2 : « rien à comparer » sans tableau (CSS)
  'app-v39-conformite.js':'d49c0ec5e9ad411db4013faea6a272c70f37a644257817d278ad8274977ab43d',
  'app-legal.js':'e1b362316ceaf9800f711656848dd1db8b37e86ae11ebfc6b339fd44d6e7015a'};
Object.entries(FIGES).forEach(([f,h])=>ok(sha(path.join(WEB,'scripts',f))===h,f+' identique à la V39.2.0 (calcul, ROMI1, rapprochement, règles HS)'));

const html=lire(path.join(WEB,'index.html')),sw=lire(path.join(WEB,'sw.js')),js=lire(path.join(WEB,'scripts/app-v393-muse.js'));
const v=lire(path.join(R,'version.properties')).match(/REVISION=(.+)/)[1].trim();
ok(html.includes('./scripts/app-v393-muse.js?v='+v)&&sw.includes("'./scripts/app-v393-muse.js?v="+v+"'"),'module chargé et mis en cache hors ligne ('+v+')');
ok(html.indexOf('app-v39-verifications.js')<html.indexOf('app-v393-muse.js'),'chargé après les Vérifications');

const kt=fs.readdirSync(KT).map(f=>lire(path.join(KT,f))).join('\n');
const code=kt.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
ok(/const val PORT = 8767/.test(kt)&&!/876[56]/.test(code),'port 8767 (Étal 8765, Coffre 8766)');
ok(/const val DOSSIER = "MesHeures Exports"/.test(kt),'dossier Drive « MesHeures Exports »');
const portees=kt.match(/https:\/\/www\.googleapis\.com\/auth\/[a-z.]+/g)||[];
ok(portees.length===1&&portees[0].endsWith('/drive.file'),'portée Drive unique : drive.file');
const gradle=lire(path.join(R,'app/build.gradle'));
ok(!/google-api-services-drive|google-api-client|okhttp/.test(gradle)&&/play-services-auth/.test(gradle)&&/work-runtime/.test(gradle),'aucune bibliothèque cliente Drive (HttpURLConnection et org.json)');
const tout=kt+js+lire(path.join(R,'app/src/main/java/com/mesheures/app/LegacyWebViewActivity.java'));
ok(!/(client_secret|AIza[0-9A-Za-z_-]{20,}|ya29\.|BEGIN (RSA )?PRIVATE KEY|tskey-|\.apps\.googleusercontent\.com)/.test(tout),'aucun secret, clé d’API, identifiant OAuth ni clé Tailscale dans le code');
ok(/putString\("jeton", sceller\(t\)\)/.test(kt)&&!/putString\("jeton", t\)/.test(kt)&&!/noter\([^)]*jeton\(\)/.test(kt),'jeton chiffré par le Keystore, jamais noté en clair');
ok(/AES\/GCM\/NoPadding/.test(kt)&&/AndroidKeyStore/.test(kt),'chiffrement AES-GCM par une clé du Keystore Android');
ok(/ServerSocket\(MuseRegles\.PORT, 8, adresse\)/.test(kt)&&/estTailnet\(client\.inetAddress\)/.test(kt),'serveur lié à l’adresse Tailscale seulement, clients hors Tailscale refusés');
/* écriture : jamais de suppression, aperçu et confirmation, sauvegarde avant */
ok(!/delete D\[|delete DB\.days|\.splice\(/.test(js),'le module Muse ne supprime ni journée ni pause');
ok(/mhV30Backup\('muse-'/.test(js)&&js.indexOf("mhV30Backup('muse-'")<js.indexOf('j.push(e);faits.push(e)'),'sauvegarde de sécurité avant toute application');
ok(/function annulerEntree/.test(js)&&/historiqueJour/.test(lire(path.join(WEB,'scripts/app-ui.js'))),'annulation depuis l’historique de la journée');
/* V39.3.0-B : script de reprise. En A, PROGRAMMATION_REPRISE + MUSE_REPRISE donnait « (f)()(g)() » : le résultat de la
   première fonction était appelé comme une fonction (TypeError, « Script error. » ×4 dans le diagnostic du 11/12/2026). */
{const act=lire(path.join(R,'app/src/main/java/com/mesheures/app/LegacyWebViewActivity.java'));
  const cst=nom=>{const m=act.match(new RegExp('static final String '+nom+' =\\s*"((?:[^"\\\\]|\\\\.)*)";'));return m?JSON.parse('"'+m[1]+'"'):null};
  const pr=cst('PROGRAMMATION_REPRISE'),mu=cst('MUSE_REPRISE');
  ok(pr&&mu&&/evaluateJavascript\(PROGRAMMATION_REPRISE \+ MUSE_REPRISE, null\)/.test(act),'reprise : un seul script, programmation puis Muse');
  const vm=require('vm'),appels=[],w={MHProgrammation:{rapprocher:()=>appels.push('rapprocher'),planifier:()=>appels.push('planifier')},MHMuse:{reprise:()=>appels.push('muse')}};
  let erreur=null;try{vm.runInNewContext(pr+mu,{window:w})}catch(e){erreur=e}
  ok(!erreur&&appels.join()==='rapprocher,planifier,muse','reprise : le script s’exécute sans erreur et appelle les trois ('+(erreur?erreur.message:appels.join())+')');}
console.log('v393-muse : '+n+' contrôles');
