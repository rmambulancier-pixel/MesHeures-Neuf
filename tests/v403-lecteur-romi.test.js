#!/usr/bin/env node
/*
 * V40.3.0 : lecteur ROMI1, moteur du tableau jour par jour 2.0.0 (Node, sans navigateur).
 * Constaté le 22/12/2026 sur deux relevés de clôture réels (gardés hors du dépôt) : tableau lu à 43 et 68 lignes mais
 * « lecture partielle », donc absent des décomptes ; page 2 sans en-tête (« Semaine 45 » sautée), totaux de semaine abîmés
 * par l'OCR (« Amol. », « 35hN00 »), FN pris pour HA (même rouge), codes chiffrés (26, 30) ignorés, ligne d'habillage
 * coupée par le saut de page. Ici : chaînes OCR et journées INVENTÉES.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const REPO=path.join(__dirname,'..'),S=path.join(REPO,'app/src/main/assets/web/scripts'),read=f=>fs.readFileSync(path.join(S,f),'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};
const LS={};const ctx={window:{},console,localStorage:{getItem:k=>k in LS?LS[k]:null,setItem:(k,v)=>{LS[k]=String(v)}},document:{}};ctx.globalThis=ctx.window;vm.createContext(ctx);
vm.runInContext(read('app-v391-romi-journalier.js'),ctx);
const J=ctx.window.MHRomiJournalier,T=J._test;

console.log('1. Lignes de semaine abîmées par l’OCR (libellés tolérés, durées contrôlées ensuite par les journées)');
t('« Amol. » et « 35hN00 » : prévu 35h00, amplitude 41h20, TTE 38h50, différence 03h50',()=>{
  const s=T.semaineDe('| Semaine 12 Prévu:35hN00 Amol.:41h20 TTE :38h50 Diff. : 03h50');
  assert.deepStrictEqual([s.numero,s.prevu,s.amp,s.tte,s.diff],[12,2100,2480,2330,230])});
t('« Amopl. », « =— NonC. », différence négative : amplitude 21h35, TTE 20h15, non contingentées 07h00, différence 07h45',()=>{
  const s=T.semaineDe('Semaine 7 Prévu:35hH00 Amopl.:21h35 TTE:20h15 =— NonC.: 07h00 Diff. : -07h45');
  assert.deepStrictEqual([s.numero,s.amp,s.tte,s.nonc,s.diff],[7,1295,1215,420,465])});
t('H.Supp. et H.Normales rangées à part',()=>{
  const a=T.semaineDe('Semaine 3 Prévu: 35h00 Ampl. :47h40 TTE : 44h20 Diff. : 09h20 H.Supp. : 12h10');assert.equal(a.hs,730);assert.equal(a.amp,2860);
  const b=T.semaineDe('Semaine 9 Prévu:35HN00 Ampl.:10h10 TTE : 09h30 NonC. : 29h10 Diff. : 03h40 H.Normales : 13h00');assert.deepStrictEqual([b.amp,b.tte,b.nonc,b.hnorm],[610,570,1750,780])});
t('« Semalne 45 » reconnue ; l’en-tête des colonnes n’est pas une semaine',()=>{
  assert.equal(T.semaineDe('Semalne 45 Prévu: 35h00 Ampl.: 53h10 TTE : 49h10').numero,45);assert.equal(T.semaineDe('Salariés/Jour/ Act T. Heu. Rep. Amplit. Coef T.T.E.'),null)});
t('libellés illisibles : les trois premières durées sont, dans l’ordre du document, prévu, amplitude, TTE',()=>{
  const s=T.semaineDe('Semaine 20 Pr#vu 35h00 A##.: 40h00 ###: 37h30');assert.deepStrictEqual([s.prevu,s.amp,s.tte],[2100,2400,2250])});

console.log('2. Journée travaillée : TTE renseigné (gardes et fériés travaillés compris)');
t('AC compte toujours ; garde 30 ou 26 avec TTE compte ; FN, HA, H3, CP et ligne vide ne comptent pas',()=>{
  assert.ok(T.travail({act:'AC',tte:570})&&T.travail({act:'AC',tte:null}));
  assert.ok(T.travail({act:'30',tte:670})&&T.travail({act:'26',tte:690})&&T.travail({act:null,tte:480}));
  assert.ok(!T.travail({act:'FN',tte:null})&&!T.travail({act:'HA',amp:10})&&!T.travail({act:'H3'})&&!T.travail({act:'CP'})&&!T.travail({act:null}))});
t('comparaison jour par jour : une garde du dimanche apparaît comme travaillée (avant : « repos »)',()=>{
  const c=J.comparer({jours:[{date:'2026-09-06',act:'30',deb:480,fin:1200,amp:720,tte:670},{date:'2026-09-06',act:'HA',deb:1200,fin:1210,amp:10},{date:'2026-09-09',act:'FN',deb:480,fin:900}]});
  const g=c.find(x=>x.date==='2026-09-06'),f=c.find(x=>x.date==='2026-09-09');
  assert.ok(g&&g.romi.tte===670&&g.romi.deb===480&&g.romi.fin===1200&&g.habillage);assert.ok(f&&f.romi.tte===0&&f.romi.deb==null)});

console.log('3. Deux niveaux de contrôle');
/* semaine 36 inventée : deux journées et leurs habillages */
const base=()=>{const l=[{date:'2026-08-31',act:'AC',deb:420,repDeb:720,repFin:750,fin:1080,amp:660,tte:630},{date:'2026-08-31',act:'HA',deb:1080,fin:1090,amp:10,tte:null},
  {date:'2026-09-06',act:'30',deb:480,repDeb:720,repFin:770,fin:1200,amp:720,tte:670},{date:'2026-09-06',act:'HA',deb:1200,fin:1210,amp:10,tte:null}];
  return {jours:l.slice(),semaines:[{numero:36,prevu:2100,amp:1400,tte:1300,diff:800,nonc:null,lignes:l.slice(),texte:'Semaine 36'}],total:{amp:1400,tte:1300},blocages:[],avertissements:[]}};
const verif=r=>{T.verifier(r,m=>r.blocages.push(m));return r};
t('tout retombe sur le document : contrôle complet',()=>{const r=verif(base());assert.ok(r.ok&&r.tteOk&&r.controle==='complet'&&r.ampManquante===0)});
t('habillage du 06/09 illisible (coupé par le saut de page) : TTE contrôlé, 10 min d’amplitude non lues en semaine 36, rien de comblé',()=>{
  const r=base();r.jours.pop();r.semaines[0].lignes.pop();verif(r);
  assert.ok(!r.ok&&r.tteOk&&r.controle==='tte'&&r.ampManquante===10&&String(r.semainesAmp)==='36');assert.ok(r.blocages.every(b=>/amplitude/.test(b)))});
t('journée de travail illisible : TTE faux, lecture partielle',()=>{
  const r=base();r.jours.splice(2,1);r.semaines[0].lignes.splice(2,1);verif(r);assert.ok(!r.ok&&!r.tteOk&&r.controle==='partiel')});
t('ligne de travail incohérente : jamais « TTE contrôlé », même si les sommes tombent juste',()=>{
  const r=base();r.jours[0].incoherente=true;r.blocages.push('Journée du 31/08/2026 (AC) : amplitude ≠ début → fin');verif(r);assert.ok(!r.tteOk&&r.controle==='partiel')});
t('total de semaine illisible : amplitude non contrôlable, TTE contrôlé seulement si le TTE de la semaine est lu',()=>{
  const a=base();a.semaines[0].amp=null;verif(a);assert.ok(!a.ok&&a.tteOk);
  const b=base();b.semaines[0].tte=null;verif(b);assert.ok(!b.tteOk)});
t('différence de la semaine : TTE + heures non contingentées − prévu (aucun avertissement à tort)',()=>{
  const r=base();r.semaines[0].nonc=420;r.semaines[0].diff=380;verif(r);assert.ok(!r.avertissements.length,r.avertissements.join(' | '))});
t('décomptes : complet et TTE contrôlé enregistrés (niveau gardé), lecture partielle refusée',()=>{
  const c=verif(base()),tt=base();tt.jours.pop();tt.semaines[0].lignes.pop();verif(tt);const p=base();p.jours.splice(2,1);p.semaines[0].lignes.splice(2,1);verif(p);
  c.debut=tt.debut='2026-08-31';c.fin=tt.fin='2026-09-06';
  assert.ok(J.stock.enregistrer(tt));const e=J.stock.tous()['2026-08-31_2026-09-06'];assert.ok(e.controle==='tte'&&e.blocages.length===2&&e.version==='2.0.0');
  assert.ok(J.stock.enregistrer(c)&&J.stock.tous()['2026-08-31_2026-09-06'].controle==='complet');assert.ok(!J.stock.enregistrer(p))});

console.log('4. Branchements');
const anom=read('app-v40-anomalies.js'),master=read('romi-master.js'),mod=read('app-v391-romi-journalier.js'),ref=read('app-v40-refonte.js'),par=read('app-parser.js');
t('après « Enregistrer » : résultat du tableau jour par jour affiché (complet, TTE contrôlé, partiel, autre période, illisible)',()=>{
  assert.ok(/return \{etat:R\.ok\?'complet':R\.tteOk\?'tte':'partiel'/.test(anom)&&/if\(R\.ok\|\|R\.tteOk\)safe\(\(\)=>root\.MHRomiJournalier\.stock\.enregistrer\(R\)\)/.test(anom));
  assert.ok(/data-k="romi-detail"/.test(master)&&['complet','tte','partiel','autre','illisible','attente'].every(e=>new RegExp(e+':|etat===\''+e+'\'').test(master)));
  assert.ok(/MHClotureJours\.detailApres\(S0lire,\{debut:c\.periodStart,fin:c\.periodEnd\}\)\)\.then/.test(master))});
t('lecture partielle visible dans les décomptes, avec « Voir les lignes lues » et « Oublier » confirmé',()=>{
  assert.ok(/data-k="romij-partiel"/.test(mod)&&/data-romij-voirp/.test(mod)&&/data-romij-oubli/.test(mod)&&/MHClotureJours\.oublier\(id\)/.test(mod)&&/function oublier\(cle\)/.test(anom))});
t('écran ROMI1 : version de l’application affichée (plus « MASTER 35.0.0 »), aucun pictogramme écrit',()=>{
  assert.ok(/meta\[name="application-version"\]/.test(master)&&/lecteur '\+esc\(versionApp\(\)\)/.test(master)&&!/MASTER '\+VERSION/.test(master));
  const emo=/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u,code=x=>x.replace(/\/\*[\s\S]*?\*\//g,'');
  assert.ok(!emo.test(code(master.slice(master.indexOf('function etatDetail'),master.indexOf('/* ============ API publique')))));
  assert.ok(!emo.test(code(mod.slice(mod.indexOf('function html(res)'),mod.indexOf('root.MHRomiJournalier=')))))});
t('boutons de suppression : « Supprimer », jamais « Écart » (filtre des pictogrammes : croix seule dans un bouton)',()=>{
  assert.ok(/const CROIX=/.test(ref)&&/CROIX\.test\(v\)&&p\.closest&&p\.closest\('button'\)\?v\.replace\(v\.trim\(\),'Supprimer'\)/.test(ref));
  assert.ok(/>Supprimer<\/button>/.test(master)&&/>Supprimer<\/button>/.test(mod)&&/>Oublier<\/button>/.test(mod))});
t('bulletin et relevé importés : suppression confirmée (avant : un appui, sans confirmation)',()=>{
  assert.ok(!/onclick="DB\.bulletins\.splice/.test(par)&&/onclick="mhSupprimerBulletin\(\$\{i\}\)">Supprimer</.test(par)&&/onclick="mhSupprimerRomi\('\$\{k\}'\)">Supprimer</.test(par));
  assert.ok(/D\.confirmer\(\{titre,message,action:'Supprimer',danger:true\}\)/.test(par))});
t('relevé fictif de test présent (Jean DUPONT) ; aucun relevé réel dans le dépôt',()=>{
  const f=fs.readdirSync(path.join(REPO,'tests/fixtures'));assert.ok(f.includes('romi1-cloture-tableau-fictif.pdf'));
  const gen=fs.readFileSync(path.join(REPO,'tests/outils/fabriquer-cloture-tableau.js'),'utf8');assert.ok(/FICTIF/.test(gen)&&/Jean DUPONT/.test(gen));
  assert.ok(f.filter(x=>/\.pdf$/i.test(x)).every(x=>/fictif/i.test(x)),'tout relevé PDF de test est fictif')});

console.log(fails?fails+' échec(s)':'Tests V40.3.0 (lecteur ROMI1, moteur 2.0.0) : OK');process.exit(fails?1:0);
