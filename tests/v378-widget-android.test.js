#!/usr/bin/env node
/*
 * V37.8.0 : widget Android.
 *  1. Une seule source : les anciennes écritures (app-pwa.js, V33, V34.1.2) passent par MHWidget.
 *  2. Contrat JavaScript → Java : chaque champ lu par WidgetModele est écrit par app-v378-widget.js.
 *  3. Mises en page : chaque identifiant posé par MhWidgetProvider existe dans la mise en page utilisée.
 *  4. Mises à jour : services programmés, minuit, 30 minutes.
 *  5. Java : WidgetModele compilé et exécuté dans la JVM (tests/android/WidgetAndroidTest.java).
 * Sans javac/java : la partie 5 est ignorée. Ne remplace PAS la validation sur le Pixel.
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web'),S=path.join(WEB,'scripts'),MAIN=path.join(REPO,'app/src/main'),J=path.join(MAIN,'java/com/mesheures/app');
const read=p=>fs.readFileSync(p,'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const js=read(path.join(S,'app-v378-widget.js')),jsCode=js.replace(/\/\*[\s\S]*?\*\//g,''),pwa=read(path.join(S,'app-pwa.js')),v33=read(path.join(S,'app-v33-assistant.js'));
const modele=read(path.join(J,'widget/WidgetModele.java')),prov=read(path.join(J,'widget/MhWidgetProvider.java'));

console.log('1. Une seule source');
t('app-pwa.js : pushWidgetData délègue à MHWidget.envoyer (plus de construction propre)',()=>{
  const f=pwa.slice(pwa.indexOf('function pushWidgetData'),pwa.indexOf('function scheduleWidgetSync'));
  assert.ok(/MHWidget\.envoyer\(\)/.test(f));assert.ok(!/updateWidgetData|calcPer|mhCurrentPaySummary|DB\.per/.test(f))});
t('app-v33-assistant.js : widget() V33 et build() V34.1.2 délèguent à MHWidget',()=>{
  assert.ok(/function widget\(\)\{try\{window\.MHWidget&&window\.MHWidget\.envoyer\(\)\}catch\(e\)\{\}\}/.test(v33));
  assert.ok(!/version:"34\.1\.2"|schema:"mesheures\.widget\.v33"|source:"MH30DataEngine"/.test(v33),'ancienne charge utile V34.1.2 retirée');
  assert.ok(!/updateWidgetData/.test(v33),'aucune écriture directe au pont Android')});
t('seul app-v378-widget.js appelle MesHeuresAndroid.updateWidgetData',()=>{
  const qui=fs.readdirSync(S).filter(f=>f.endsWith('.js')&&/updateWidgetData\(/.test(read(path.join(S,f))));
  assert.deepEqual(qui,['app-v378-widget.js'])});
t('MHWidget ne lit jamais la période de l’écran Paie (DB.per, mhCurrentPaySummary) ni l’ancien moteur d’alertes',()=>{
  assert.ok(!/DB\.per\b|mhCurrentPaySummary|MH33\.scan/.test(jsCode));assert.ok(/MHPeriode\.courante/.test(js))});
t('MHWidget ne crée ni ne modifie aucune journée (aucun gd(), dayData(), save(), affectation de DB.days)',()=>{
  assert.ok(!/\bgd\(|dayData\(|\bsave\(|DB\.days\[[^\]]+\]\s*=|MH30Live\.(active|activeKey|activeRecord)\(/.test(jsCode))});
t('chargé par index.html et mis en cache par le service worker',()=>{
  assert.ok(/<script defer src="\.\/scripts\/app-v378-widget\.js\?v=/.test(read(path.join(WEB,'index.html'))));
  assert.ok(/'\.\/scripts\/app-v378-widget\.js\?v=/.test(read(path.join(WEB,'sw.js'))))});

console.log('2. Contrat JavaScript → Java');
t('chaque champ lu par WidgetModele est écrit par app-v378-widget.js',()=>{
  const lus=[...new Set([...modele.matchAll(/(?:texte|nombre|bool|objet)\([a-z]+, "([A-Za-z]+)"\)/g)].map(m=>m[1]).concat([...modele.matchAll(/\.get\("([A-Za-z]+)"\)/g)].map(m=>m[1])))];
  assert.ok(lus.length>=20,'champs lus : '+lus.length);
  const manquants=lus.filter(k=>!new RegExp('\\b'+k+'\\s*:').test(js));assert.deepEqual(manquants,[],'non écrits : '+manquants.join(', '))});
t('même format des deux côtés : mesheures.widget.v378',()=>{assert.ok(js.includes("SCHEMA='mesheures.widget.v378'"));assert.ok(modele.includes('SCHEMA = "mesheures.widget.v378"'))});

console.log('3. Mises en page');
const ids=f=>new Set([...read(path.join(MAIN,'res/layout',f)).matchAll(/@\+id\/(widget_[a-z_]+)/g)].map(m=>m[1]));
const grand=ids('widget_mesheures.xml'),petit=ids('widget_mesheures_petit.xml');
const commun=prov.slice(prov.indexOf('v.setTextViewText(R.id.widget_titre'),prov.indexOf('if (!compact)'));
const seulGrand=prov.slice(prov.indexOf('if (!compact)'),prov.indexOf('Intent open'));
const utilises=s=>[...new Set([...s.matchAll(/R\.id\.(widget_[a-z_]+)/g)].map(m=>m[1]))];
t('identifiants communs présents dans les deux tailles',()=>{const u=utilises(commun).concat(['widget_root']);
  assert.deepEqual(u.filter(x=>!grand.has(x)),[]);assert.deepEqual(u.filter(x=>!petit.has(x)),[])});
t('identifiants du grand format présents dans le grand format',()=>{assert.deepEqual(utilises(seulGrand).filter(x=>!grand.has(x)),[])});
t('aucun texte figé « EN SERVICE » visible par défaut (cause de l’affichage sans service)',()=>{
  for(const f of ['widget_mesheures.xml','widget_mesheures_petit.xml']){const x=read(path.join(MAIN,'res/layout',f));
    const pastille=x.slice(x.indexOf('@+id/widget_etat'),x.indexOf('/>',x.indexOf('@+id/widget_etat')));assert.ok(/android:visibility="gone"/.test(pastille),f)}});
t('Material 3 : couleurs dynamiques Android 12+ (clair et sombre), palette MesHeures avant',()=>{
  for(const d of ['values-v31','values-night-v31'])assert.ok(/@android:color\/system_accent1_/.test(read(path.join(MAIN,'res',d,'widget_colors.xml'))),d);
  for(const d of ['values','values-night'])assert.ok(/name="wg_surface"/.test(read(path.join(MAIN,'res',d,'widget_colors.xml'))),d);
  assert.ok(/system_app_widget_background_radius/.test(read(path.join(MAIN,'res/drawable-v31/widget_background.xml'))))});
t('aucun émoji dans le widget Android',()=>{const all=[modele,prov,read(path.join(MAIN,'res/layout/widget_mesheures.xml')),read(path.join(MAIN,'res/layout/widget_mesheures_petit.xml'))].join('');
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(all))});

/* V37.8.0 : sur le Pixel (22/10, 12h37), le bas du grand format était coupé (libellés brut / net) : 341 dp estimés
   pour environ 295 dp disponibles en 4 × 3 cases.
   V37.8.0 : deux widgets. « Service » (4 × 2, environ 190 dp) ; « Semaine et paie » (4 × 3, environ 295 dp). */
const hauteur=require('./lib/widget-hauteur.js'),MASQUES=['widget_pied','widget_barre_depasse'];
const lay=f=>read(path.join(MAIN,'res/layout',f));
t('Service sans bandeau Quatorzaine : hauteur estimée ≤ 175 dp (tient dans 4 × 2 cases)',()=>{const h=hauteur(lay('widget_mesheures.xml'),MASQUES.concat('widget_q'));assert.ok(h<=175,h+' dp')});
/* V37.8.1-B (capture du 28/10, 23h32) : bandeau Quatorzaine de l'Accueil ajouté au widget Service, dans la place libre
   (4 × 2 sur le Pixel : environ 224 dp). Affiché seulement si la hauteur le permet, sinon masqué : jamais de bas coupé. */
const QC=+(/Q_COMPLET = (\d+)/.exec(prov)||[])[1],QB=+(/Q_BARRE = (\d+)/.exec(prov)||[])[1];
t('Service, bandeau Quatorzaine complet (Restant, HS, brut) : tient sous Q_COMPLET avec 8 dp de marge',()=>{
  const h=hauteur(lay('widget_mesheures.xml'),MASQUES);assert.ok(QC>0&&h<=QC-8,h+' dp pour '+QC+' dp');assert.ok(QC<=224,'4 × 2 du Pixel (224 dp) : bandeau complet affiché')});
t('Service, bandeau titre et barre seuls : tient sous Q_BARRE avec 8 dp de marge ; avec le pied « Données du… », sous Q_COMPLET',()=>{
  const x=lay('widget_mesheures.xml'),h=hauteur(x,MASQUES.concat('widget_q_ligne')),hp=hauteur(x,['widget_barre_depasse','widget_q_ligne']);
  assert.ok(QB>0&&QB<QC&&h<=QB-8,h+' dp pour '+QB+' dp');assert.ok(hp<=QC-6,hp+' dp avec le pied pour '+QC+' dp')});
t('Service : choix du bandeau selon la hauteur (MAX), ligne détaillée masquée avec le pied, bandeau masqué hors quatorzaine',()=>{
  assert.ok(/qBandeau = m\.quatorzainePourcent >= 0 && \(inconnu \|\| h >= \(pied \? Q_COMPLET : Q_BARRE\)\)/.test(prov));
  assert.ok(/qLigne = qBandeau && !pied && \(inconnu \|\| h >= Q_COMPLET\)/.test(prov));
  assert.ok(/setViewVisibility\(R\.id\.widget_q, qBandeau \? View\.VISIBLE : View\.GONE\)/.test(prov));
  assert.ok(/android:id="@\+id\/widget_q"[^>]*android:visibility="gone"/.test(lay('widget_mesheures.xml')),'masqué par défaut');
  const x=lay('widget_mesheures.xml');assert.ok(x.indexOf('@+id/widget_espace')<x.indexOf('@+id/widget_semaine"')&&x.indexOf('@+id/widget_barre"')<x.indexOf('@+id/widget_q"'),'espace libre au-dessus, bandeau sous la semaine')});
t('Service serré : ligne de détail masquée sous MOYEN_HAUTEUR (bandeau Quatorzaine aussi, MOYEN_HAUTEUR < Q_BARRE), le reste tient',()=>{
  const h=hauteur(lay('widget_mesheures.xml'),MASQUES.concat(['widget_detail','widget_q']));const moyen=+(/MOYEN_HAUTEUR = (\d+)/.exec(prov)||[])[1];
  assert.ok(moyen>0&&h<=moyen-20,h+' dp pour '+moyen+' dp');assert.ok(/serre \? "" : m\.detail/.test(prov));assert.ok(moyen<+(/Q_BARRE = (\d+)/.exec(prov)||[])[1],'serré : bandeau masqué')});
t('Service petit : hauteur estimée ≤ 150 dp',()=>{const h=hauteur(lay('widget_mesheures_petit.xml'),MASQUES);assert.ok(h<=150,h+' dp')});
t('Semaine et paie : hauteur estimée ≤ 290 dp (tient dans 4 × 3 cases), sept lignes de jour',()=>{
  const x=lay('widget_mesheures_semaine.xml'),h=hauteur(x,MASQUES.concat([0,1,2,3,4,5,6].map(i=>'widget_j'+i+'_barre_depasse')));
  assert.ok(h<=290,h+' dp');assert.equal((x.match(/@\+id\/widget_j\d_val/g)||[]).length,7)});
const sem=read(path.join(J,'widget/MhWidgetSemaineProvider.java'));
t('Semaine et paie : chaque identifiant posé existe dans sa mise en page',()=>{const ids2=ids('widget_mesheures_semaine.xml');
  assert.deepEqual(utilises(sem).filter(x=>!ids2.has(x)),[])});
t('Semaine et paie : brut et net gardent leur libellé sur la même ligne que le montant',()=>{const x=lay('widget_mesheures_semaine.xml');
  assert.ok(/android:text="brut"/.test(x)&&/android:text="net salaire"/.test(x))});
t('Service : ni relevé de 4 semaines ni net (ils sont dans « Semaine et paie ») ; seul le brut de la quatorzaine, comme sur l’Accueil',()=>{const x=lay('widget_mesheures.xml');assert.ok(!/widget_carte|widget_brut|widget_net|widget_releve/.test(x));assert.ok(/widget_q_brut/.test(x))});
t('deux widgets déclarés : « MesHeures · Service » et « MesHeures · Semaine et paie »',()=>{const m=read(path.join(MAIN,'AndroidManifest.xml'));
  assert.ok(/\.widget\.MhWidgetProvider"[^>]*label="MesHeures · Service"/.test(m));assert.ok(/\.widget\.MhWidgetSemaineProvider"[^>]*label="MesHeures · Semaine et paie"/.test(m));
  assert.ok(/@xml\/mh_widget_semaine_info/.test(m))});
t('les deux widgets suivent les mêmes mises à jour (refreshAll du widget Service rafraîchit aussi Semaine et paie)',()=>{
  assert.ok(/MhWidgetSemaineProvider\.refreshAll\(context\)/.test(prov));assert.ok(/MhWidgetProvider\.modele\(/.test(sem))});
/* V37.8.0 (captures 16h23-16h24) : vide sous le relevé quand le widget est haut ; « HS 50 % 0… » coupé en largeur réduite ;
   aperçu de la liste des widgets avec « Lun 19 » sept fois et des « — ». */
t('Semaine et paie : les sept lignes se partagent la hauteur libre (poids égal), plus de vide sous le relevé',()=>{
  const x=lay('widget_mesheures_semaine.xml');assert.equal((x.match(/android:layout_height="0dp" android:layout_weight="1" android:minHeight="22dp"/g)||[]).length,7);
  assert.ok(/android:layout_height="0dp" android:layout_weight="1" android:layout_marginTop="4dp" android:orientation="vertical"/.test(x),'bloc des jours extensible')});
t('Semaine et paie : la ligne TTE · HS du relevé peut passer sur deux lignes (largeur réduite)',()=>{
  const x=lay('widget_mesheures_semaine.xml'),i=x.indexOf('@+id/widget_releve"');assert.ok(i>0&&/android:maxLines="2"/.test(x.slice(i,x.indexOf('/>',i))))});
t('aperçus de la liste des widgets : mises en page dédiées, exemple lisible (7 jours distincts, service en cours)',()=>{
  assert.ok(/previewLayout="@layout\/widget_apercu_service"/.test(read(path.join(MAIN,'res/xml/mh_widget_info.xml'))));
  assert.ok(/previewLayout="@layout\/widget_apercu_semaine"/.test(read(path.join(MAIN,'res/xml/mh_widget_semaine_info.xml'))));
  const s=lay('widget_apercu_semaine.xml'),jours=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(j=>new RegExp('android:text="'+j+' \\d+"').test(s));
  assert.ok(jours.every(Boolean),'jours : '+jours);assert.ok(/24h03 \/ 48h00/.test(s)&&/481 €/.test(s));
  const v=lay('widget_apercu_service.xml');assert.ok(/En service depuis 8h15/.test(v)&&/Prochain : /.test(v)&&!/visibility="gone"/.test(v)&&!/android:id="@\+id/.test(v));
  assert.ok(/Quatorzaine 19\/10 → 01\/11/.test(v)&&/18h55 \/ 70h00/.test(v)&&/Restant 51h05 · HS 25 % 0h00 · HS 50 % 0h00/.test(v)&&/378 € brut/.test(v),'aperçu : bandeau Quatorzaine (exemple)')});

/* V37.8.0 (capture 16h45) : widget Service en 4 × 2, environ 60 dp vides sous la barre de la semaine. */
t('Service : espace libre entre le service et la semaine (barre en bas du widget)',()=>{
  const x=lay('widget_mesheures.xml'),e=x.indexOf('@+id/widget_espace'),s=x.indexOf('@+id/widget_semaine"');
  assert.ok(e>0&&s>e,'espace avant la semaine');assert.ok(/widget_espace" android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1"/.test(x))});

t('taille en portrait : hauteur MAX (et non MIN, plus petite, qui choisissait le grand format pour une zone trop basse)',()=>{
  assert.ok(/OPTION_APPWIDGET_MAX_HEIGHT/.test(prov))});

console.log('4. Mises à jour');
t('services programmés : chaque échéance (alarme, redémarrage) rafraîchit le widget',()=>{assert.ok(/MhWidgetProvider\.refreshAll\(c\)/.test(read(path.join(J,'programmation/ProgrammationNative.java'))))});
t('minuit : une mise à jour programmée après minuit ; 30 minutes : updatePeriodMillis',()=>{
  assert.ok(/programmerMinuit/.test(prov)&&/plusDays\(1\)\.atStartOfDay/.test(prov));assert.ok(/updatePeriodMillis="1800000"/.test(read(path.join(MAIN,'res/xml/mh_widget_info.xml'))))});
t('changement de taille : mise en page recalculée (onAppWidgetOptionsChanged)',()=>{assert.ok(/onAppWidgetOptionsChanged/.test(prov)&&/widget_mesheures_petit/.test(prov))});

console.log('5. Java (JVM)');
const javac=cp.spawnSync('javac',['-version']);
if(javac.status!==0){console.log('  --  javac indisponible : partie 5 ignorée')}
else{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'mhw-'));
  const c=cp.spawnSync('javac',['-encoding','UTF-8','-d',out,path.join(J,'programmation/ProgrammationPlan.java'),path.join(J,'widget/WidgetModele.java'),path.join(__dirname,'android/WidgetAndroidTest.java')],{encoding:'utf8'});
  t('compilation de WidgetModele et du test',()=>assert.equal(c.status,0,c.stderr));
  if(c.status===0){const r=cp.spawnSync('java',['-Dfile.encoding=UTF-8','-Dstdout.encoding=UTF-8','-cp',out,'WidgetAndroidTest'].concat(process.env.MH_WIDGET_JSON?[process.env.MH_WIDGET_JSON]:[]),{encoding:'utf8'});
    (r.stdout||'').split('\n').filter(l=>/^(  ok|FAIL)/.test(l)).forEach(l=>console.log('   '+l));
    t('WidgetAndroidTest : tous les cas passent',()=>assert.equal(r.status,0,(r.stdout||'').split('\n').filter(l=>/FAIL/.test(l)).join(' | ')||r.stderr))}
}
console.log(fails?`\n${fails} échec(s)`:'\nTests V37.8.0 (widget Android) : OK');process.exit(fails?1:0);
