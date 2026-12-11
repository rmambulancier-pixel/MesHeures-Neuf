#!/usr/bin/env node
/*
 * V39.3.0 : Muse dans l'application réelle (Chromium, données fictives Jean DUPONT, 10/12/2026 16:40).
 *  - export : contenu complet, valeurs égales au moteur (cd, calcPer/brutOf, widget), aucun secret, identifiant stable ;
 *  - import : aperçu une par une, confirmation, sauvegarde AVANT, journal, annulation depuis la journée ;
 *  - refus : référence périmée (autre export, ou journées changées depuis), forme fausse, suppression impossible,
 *    sauvegarde impossible = rien d'appliqué ; journée couverte par un bulletin = accord explicite pour elle ;
 *  - événements : fin de service, pause, panier, nouvelle vérification ; un export par rafale ;
 *  - pont Android simulé : export manuel avec avertissement, synchronisation, proposition de l'accès direct.
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
const T=(deb,fin,p,extra)=>Object.assign({t:'T',deb,fin,p:p||[],mealV:3,panier:null},extra||{});
function jours(){
  const d={},ajout=(a,b,f)=>{for(let x=new Date(a+'T12:00:00');x<=new Date(b+'T12:00:00');x.setDate(x.getDate()+1)){const k=x.toISOString().slice(0,10),w=x.getDay();d[k]=f(k,w)}};
  ajout('2026-10-19','2026-12-09',(k,w)=>w===0||w===6?{t:'REPOS',p:[]}:T('06:30','16:30',[{d:'12:00',f:'12:45'}],{panier:'EXT'}));
  d['2026-12-05']=T('08:00','15:50');                      // samedi travaillé sans pause
  d['2026-12-10']=T('06:30','',[{d:'12:30',f:'13:00'}],{panier:'EXT',running:true,startEpoch:new Date('2026-12-10T06:30:00').getTime()});   // service en cours
  return d;
}
const BUL=[{mois:'2026-11',net:2010.55,brut:2540.12,taux:14.2,h25:16,h50:4,ir:13,iru:2}];
async function ouvrir(b,o){
  o=o||{};
  const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:915},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
  await pg.clock.install({time:new Date('2026-12-10T16:40:00')});
  const s=Object.assign(JSON.parse(JSON.stringify(R2.s)),{nom:'Jean DUPONT',taux:14.2,min:false});
  if(o.pont)await pg.addInitScript(()=>{
    const F={appels:[],fichiers:{},envois:[],synchro:false,serveur:false,props:[],retirees:[],enCours:null,tampon:''};window.__F=F;
    window.MesHeuresMuse={
      museEtat:()=>JSON.stringify({drive:{autorise:true,dossier:'MesHeures Exports',dernierEnvoi:0,dernierExportEnvoye:0},synchro:{active:F.synchro,le:0,ok:false,texte:'',enAttente:false},
        serveur:{actif:F.serveur,adresse:F.serveur?'100.120.214.90':null,port:8767,le:0,ok:true,texte:'',jetonLisible:true},client:{le:0,ok:false,texte:''},propositions:F.props.length}),
      museFichierDebut:n=>{F.enCours=n;F.tampon='';return true},museFichierMorceau:t=>{F.tampon+=t},museFichierFin:()=>{F.fichiers[F.enCours]=F.tampon;F.appels.push('fichier:'+F.enCours);return true},
      museEnvoyer:m=>{F.envois.push({manuel:m,export:JSON.parse(F.fichiers.export).export})},
      museSynchroActiver:a=>{F.synchro=a;F.appels.push('synchro:'+a)},museServeurActiver:a=>{F.serveur=a;F.appels.push('serveur:'+a)},
      museLireMisesAJour:()=>F.appels.push('lire'),museChoisirFichier:()=>F.appels.push('choisir'),
      musePropositions:()=>JSON.stringify(F.props),musePropositionRetirer:id=>{F.retirees.push(id);F.props=F.props.filter(p=>p.id!==id);return true},
      museJeton:()=>'jeton-fictif',museJetonNouveau:()=>'jeton-fictif-2',museJournalAcces:()=>'[]'};
  });
  await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
    {s,days:jours(),periods:[],per:{start:'2026-11-16',nb:2},bul:{},bulletins:BUL,romi:{},cmp:{}});
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.clock.runFor(3000);
  return {ctx,pg,errs};
}
/* répond aux fenêtres MHDialogue dans l'ordre : true = bouton d'action, false = annuler ; renvoie les textes vus */
async function repondre(pg,reponses){
  const vus=[];
  for(const oui of reponses){
    await pg.waitForSelector('[data-k="mh-dialogue"]',{timeout:5000});
    vus.push(await pg.locator('[data-k="mh-dialogue"]').innerText());
    const b=pg.locator('[data-k="mh-dialogue-ok"]');
    if(oui||!(await pg.locator('[data-k="mh-dialogue-annuler"]').count()))await b.click();else await pg.locator('[data-k="mh-dialogue-annuler"]').click();
    await pg.clock.runFor(300);
  }
  return vus;
}
const maj=(exp,mods)=>JSON.stringify({format:'mesheures-mises-a-jour',version:1,export:exp,modifications:mods});

srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    /* ---------- 1. export ---------- */
    {const {ctx,pg,errs}=await ouvrir(b);
      const x=await pg.evaluate(()=>{const e=MHMuse.construire(),k='2026-12-05',r=cd(k),j=e.journees.find(x=>x.date===k);
        const rel=e.releves.find(r=>r.statut==='en cours'),w=MHWidget.donnees().releve,q=e.quatorzaines.find(q=>q.enCours),Q=MH31.quatorzaine();
        const cles=[];(function f(o){if(o&&typeof o==='object')for(const c in o){cles.push(c);f(o[c])}})(e);
        return {e:{format:e.format,version:e.version,export:typeof e.export,nJ:e.journees.length,nQ:e.quatorzaines.length,nR:e.releves.length,nV:e.verifications.length,nRap:e.rapprochements.length},
          j,cd:{tte:r.tte,amp:r.amp,pz:r.pz},rel,w,q,Q,cles,texte:JSON.stringify(e),v:e.verifications.find(v=>v.journees.includes('2026-12-05')),
          j10:e.journees.find(x=>x.date==='2026-12-10'),rap:e.rapprochements.find(r=>r.debut==='2026-10-19'),fig:e.journees.find(x=>x.date==='2026-11-05').figeeParBulletin}});
      ok(x.e.format==='mesheures-export'&&x.e.version===1&&x.e.export==='number','export : format, version, identifiant');
      ok(x.e.nJ===53&&x.e.nQ>=4&&x.e.nR>=2&&x.e.nV>0,'export : journées ('+x.e.nJ+'), quatorzaines ('+x.e.nQ+'), relevés ('+x.e.nR+'), vérifications ('+x.e.nV+')');
      ok(x.j&&x.j.debut==='08:00'&&x.j.fin==='15:50'&&x.j.pauses.length===0&&x.j.tteMin===x.cd.tte&&x.j.amplitudeMin===x.cd.amp&&x.j.panier==='AUTO'&&typeof x.j.nuitMin==='number','journée : horaires, pauses, panier, TTE et amplitude du moteur (cd)');
      ok(x.j10.pauses[0].debut==='12:30'&&x.j10.panier==='EXT'&&x.j10.panierLibelle==='Extérieur (IR)'&&x.j10.paniersComptes.ir===1,'journée du 10/12 : pause 12:30–13:00, panier Extérieur (IR) compté');
      ok(x.rel&&x.rel.debut==='2026-11-16'&&Math.round(x.rel.brut*100)===x.w.brutCents&&Math.round(x.rel.net*100)===x.w.netCents&&Math.round(x.rel.totalVerse*100)===x.w.totalCents&&x.rel.hs25Min===x.w.hs25Min,
        'relevé en cours : brut, net, total versé, HS 25 % identiques au widget ('+x.rel.brut+' €)');
      ok(x.rel.anciennete&&/%/.test(x.rel.anciennete.taux)&&typeof x.rel.habillageMin==='number'&&typeof x.rel.paniersIR==='number'&&typeof x.rel.paniersIRU==='number','relevé : ancienneté, habillage, paniers IR et IRU');
      ok(x.q&&x.q.debut===x.Q.start&&x.q.seuilHsMin===4200&&x.q.projection&&x.q.projection.tteMin===x.Q.planned,'quatorzaine en cours : seuil 70 h, projection = Accueil');
      ok(x.v&&/Pause/i.test(x.v.texte)&&x.v.texte.startsWith(x.v.type),'vérification : texte exact et journée concernée (05/12)');
      ok(x.rap&&x.rap.lignes.length>0&&x.rap.lignes.every(l=>'mesheures' in l&&'reference' in l&&'ecart' in l),'rapprochement 19/10 → 15/11 : valeurs MesHeures, référence et écart ligne par ligne');
      ok(x.fig==='2026-11','journée du 05/11 : couverte par le bulletin de novembre');
      ok(!x.cles.some(c=>/jeton|token|password|passe|secret|^cle$|cl[ée]s?$/i.test(c))&&!/Jean DUPONT|jeton-|Bearer/.test(x.texte),'aucun secret ni identité dans l’export');
      /* identifiant stable sans changement, nouveau après une modification de journée */
      const id=await pg.evaluate(()=>{const a=MHMuse.publier(false).export.export;const b=MHMuse.construire().export;DB.days['2026-12-05'].note='x';save();const c=MHMuse.construire().export;return {a,b,c}});
      ok(id.a===id.b&&id.c!==id.a,'identifiant : stable tant que les journées ne changent pas, nouveau ensuite');
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
      await ctx.close();
    }

    /* ---------- 2. import : aperçu, une par une, sauvegarde avant, journal, annulation ---------- */
    {const {ctx,pg,errs}=await ouvrir(b);
      const exp=await pg.evaluate(()=>MHMuse.publier(false).export.export);
      const avant=await pg.evaluate(()=>({p:DB.days['2026-12-05'].p.length,sauv:Object.keys(localStorage).filter(k=>/_v30_backup_/.test(k)).length,tte:cd('2026-12-05').tte}));
      const f=maj(exp,[{jour:'2026-12-05',champ:'pause-ajouter',pause:{debut:'12:00',fin:'12:30'}},{jour:'2026-12-08',champ:'panier',valeur:'ENT',avant:'EXT'},
        {jour:'2026-12-03',champ:'note-ajouter',valeur:'Pause non prise : appel urgent'},{jour:'2026-12-04',champ:'fin',valeur:'17:00'},{jour:'2026-12-25',champ:'fin',valeur:'18:00'}]);
      const p=pg.evaluate(t=>MHMuse.examiner(t,'drive'),f);
      const vus=await repondre(pg,[true,true,true,true,false,true,true]);
      const r=await p;
      ok(/5 modification\(s\)/.test(vus[0])&&/4 à examiner une par une/.test(vus[0])&&/25\/12\/2026.*journée absente/.test(vus[0]),'aperçu : 5 proposées, 4 à examiner, journée absente écartée');
      ok(/Modification 1 sur 4/.test(vus[1])&&/Pause ajoutée/.test(vus[1])&&/aucune pause/.test(vus[1])&&/12:00 → 12:30/.test(vus[1])&&/TTE de la journée : 7h50 → 7h20/.test(vus[1]),'une par une : avant, après, TTE 7h50 → 7h20');
      ok(/Intérieur \(IRU\)/.test(vus[2])&&/Extérieur \(IR\)/.test(vus[2]),'panier : Extérieur (IR) → Intérieur (IRU)');
      ok(/Appliquer 3 modification/.test(vus[5])&&/sauvegarde de sécurité/i.test(vus[5]),'confirmation finale : 3 acceptées, sauvegarde annoncée');
      const apres=await pg.evaluate(()=>{const k=Object.keys(localStorage).filter(k=>/_v30_backup_/.test(k)).sort().pop(),sv=JSON.parse(localStorage.getItem(k));
        const s=JSON.stringify(sv);return {p:DB.days['2026-12-05'].p,pan:DB.days['2026-12-08'].panier,note:DB.days['2026-12-03'].note,fin:DB.days['2026-12-04'].fin,
          stocke:JSON.parse(localStorage.getItem('mesheures_v3')).days['2026-12-05'].p.length,nSauv:Object.keys(localStorage).filter(k=>/_v30_backup_/.test(k)).length,
          sauvAvant:/"2026-12-05":\{"t":"T","deb":"08:00","fin":"15:50","p":\[\]/.test(s)&&sv.reason==='muse-drive',journal:MHMuse.journal().map(e=>e.champ+'|'+e.jour+'|'+e.source)}});
      ok(r.statut==='applique'&&apres.p.length===1&&apres.p[0].d==='12:00'&&apres.stocke===1&&apres.pan==='ENT'&&/appel urgent/.test(apres.note)&&apres.fin==='16:30',
        'appliqué : pause, panier, note ; la fin ignorée reste 16:30 ; enregistré');
      ok(apres.nSauv===avant.sauv+1&&apres.sauvAvant,'sauvegarde de sécurité créée AVANT (elle contient la journée sans la pause)');
      ok(apres.journal.join()==='pause-ajouter|2026-12-05|drive,panier|2026-12-08|drive,note-ajouter|2026-12-03|drive','journal : 3 modifications, journée et source');
      /* historique de la journée et annulation */
      await pg.evaluate(()=>{tab('jour');curDate='2026-12-05';mhRefresh('test')});await pg.clock.runFor(800);
      const h=await pg.evaluate(()=>{const e=document.querySelector('#s-jour [data-k="muse-historique"]');return e?e.innerText:''});
      ok(/Modifications de Muse/.test(h)&&/Pause ajoutée/.test(h)&&/Annuler/.test(h),'journée : bloc « Modifications de Muse » avec « Annuler »');
      await pg.locator('#s-jour [data-k="muse-annuler"]').first().click();await repondre(pg,[true]);await pg.clock.runFor(500);
      const an=await pg.evaluate(()=>({p:DB.days['2026-12-05'].p.length,stocke:JSON.parse(localStorage.getItem('mesheures_v3')).days['2026-12-05'].p.length,j:MHMuse.journal()[0].annuleLe,tte:cd('2026-12-05').tte}));
      ok(an.p===0&&an.stocke===0&&!!an.j&&an.tte===avant.tte,'annulation : pause retirée, TTE revenu à '+avant.tte+' min, notée annulée');
      /* annulation refusée si retouchée depuis */
      const re=await pg.evaluate(()=>{DB.days['2026-12-08'].panier='NON';save();const e=MHMuse.journal().find(x=>x.champ==='panier');return MHMuse.annulerEntree(e.id)});
      ok(!re.ok&&/modifiée depuis/.test(re.erreur),'annulation refusée si la journée a été retouchée depuis');
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
      await ctx.close();
    }

    /* ---------- 3. refus ---------- */
    {const {ctx,pg,errs}=await ouvrir(b);
      const exp=await pg.evaluate(()=>MHMuse.publier(false).export.export);
      const nb=()=>pg.evaluate(()=>({s:Object.keys(localStorage).filter(k=>/_v30_backup_/.test(k)).length,d:JSON.stringify(DB.days)}));
      const t0=await nb();
      let p=pg.evaluate(t=>MHMuse.examiner(t,'drive'),maj(exp-60000,[{jour:'2026-12-05',champ:'panier',valeur:'ENT'}]));let v=await repondre(pg,[true]);
      ok((await p).statut==='refuse'&&/Référence périmée/.test(v[0])&&/Rien n’a été appliqué/.test(v[0]),'référence d’un autre export : refusé en entier');
      ok(JSON.stringify(await nb())===JSON.stringify(t0),'rien de modifié, aucune sauvegarde');
      await pg.evaluate(()=>{DB.days['2026-12-07'].note='saisie après export';save()});
      p=pg.evaluate(t=>MHMuse.examiner(t,'drive'),maj(exp,[{jour:'2026-12-05',champ:'panier',valeur:'ENT'}]));v=await repondre(pg,[true]);
      ok((await p).statut==='refuse'&&/journées ont changé/.test(v[0]),'journées changées depuis l’export : refusé (rien n’est écrasé)');
      const exp2=await pg.evaluate(()=>MHMuse.publier(false).export.export);
      const a=await pg.evaluate(e=>[MHMuse.analyser(JSON.stringify({format:'mesheures-mises-a-jour',version:1,export:e,modifications:[{jour:'2026-12-05',champ:'supprimer'}]})),
        MHMuse.analyser('{oups'),MHMuse.analyser(JSON.stringify({format:'mesheures-mises-a-jour',version:1,export:e,modifications:[{jour:'2026-12-05',champ:'fin',valeur:'25:00'}]}))],exp2);
      ok(!a[0].ok&&/interdit/.test(a[0].erreurs[0])&&!a[1].ok&&!a[2].ok,'forme fausse ou suppression demandée : fichier refusé en entier');
      /* sauvegarde impossible : rien n'est appliqué */
      const sv=await pg.evaluate(e=>{const o=window.mhV30Backup;window.mhV30Backup=()=>({ok:false});const a=MHMuse.analyser(JSON.stringify({format:'mesheures-mises-a-jour',version:1,export:e,
        modifications:[{jour:'2026-12-05',champ:'panier',valeur:'ENT'}]}));const r=MHMuse.appliquer(a.applicables,'drive');window.mhV30Backup=o;return {r,pan:DB.days['2026-12-05'].panier,j:MHMuse.journal().length}},exp2);
      ok(!sv.r.ok&&/Sauvegarde de sécurité impossible/.test(sv.r.erreur)&&sv.pan===null&&sv.j===0,'sauvegarde impossible : rien n’est appliqué');
      /* journée couverte par un bulletin : accord explicite pour elle */
      p=pg.evaluate(t=>MHMuse.examiner(t,'fichier'),maj(exp2,[{jour:'2026-11-05',champ:'fin',valeur:'17:10'}]));v=await repondre(pg,[true,false,true]);
      ok(/bulletin de novembre 2026/.test(v[1])&&/Modifier cette journée payée/.test(v[1])&&(await p).statut==='aucune'&&await pg.evaluate(()=>DB.days['2026-11-05'].fin)==='16:30',
        'journée payée (bulletin de novembre) : avertissement, « Ignorer » = inchangée');
      p=pg.evaluate(t=>MHMuse.examiner(t,'fichier'),maj(exp2,[{jour:'2026-11-05',champ:'fin',valeur:'17:10'}]));v=await repondre(pg,[true,true,true,true]);
      const fg=await pg.evaluate(()=>({fin:DB.days['2026-11-05'].fin,e:MHMuse.journal().pop()}));
      ok((await p).statut==='applique'&&fg.fin==='17:10'&&fg.e.figeeAcceptee==='2026-11','accord donné pour cette journée : appliquée et notée');
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
      await ctx.close();
    }

    /* ---------- 4. pont Android simulé : export, synchronisation par événements, accès direct ---------- */
    {const {ctx,pg,errs}=await ouvrir(b,{pont:true});
      await pg.evaluate(()=>tab('reg'));await pg.clock.runFor(800);
      const c=await pg.evaluate(()=>{const e=document.querySelector('#s-reg [data-k="muse"]');return e?{t:e.innerText,w:e.scrollWidth<=e.clientWidth+1}:null});
      ok(c&&/Mon Drive › MesHeures Exports/.test(c.t)&&/Exporter vers Drive/.test(c.t)&&/Importer les mises à jour de Muse/.test(c.t)&&/port 8767/.test(c.t)&&c.w,'Réglages : carte Muse (destination, boutons, port 8767), sans débordement');
      await pg.locator('#s-reg [data-k="muse-exporter"]').click();let v=await repondre(pg,[false]);
      ok(/quittent le téléphone/.test(v[0])&&await pg.evaluate(()=>__F.envois.length)===0,'export manuel : avertissement, « Annuler » = rien n’est envoyé');
      await pg.locator('#s-reg [data-k="muse-exporter"]').click();await repondre(pg,[true]);
      const e1=await pg.evaluate(()=>({env:__F.envois,x:JSON.parse(__F.fichiers.export),ev:JSON.parse(__F.fichiers.evenements)}));
      ok(e1.env.length===1&&e1.env[0].manuel===true&&e1.x.format==='mesheures-export'&&e1.ev.format==='mesheures-evenements'&&e1.env[0].export===e1.x.export,'export manuel : instantané et evenements.json écrits, envoi demandé');
      /* la carte suit l'envoi en arrière-plan sans changer d'onglet (défaut des révisions A et B) */
      await pg.evaluate(()=>{const e=window.MesHeuresMuse.museEtat;window.MesHeuresMuse.museEtat=()=>{const o=JSON.parse(e());o.drive.dernierEnvoi=Date.now();o.drive.dernierExportEnvoye=Date.now();o.synchro.le=Date.now();o.synchro.ok=true;o.synchro.texte='Envoyé dans « MesHeures Exports ».';return JSON.stringify(o)}});
      await pg.clock.runFor(5500);
      const maj5=await pg.locator('#s-reg [data-k="muse-dernier"]').innerText(),sy5=await pg.locator('#s-reg [data-k="muse-synchro-etat"]').innerText();
      ok(!/pas encore envoyée/.test(maj5)&&/\(export /.test(maj5)&&/✓ Envoyé/.test(sy5),'carte Réglages relue toute seule après l’envoi ('+maj5+')');
      /* synchronisation automatique */
      await pg.locator('#s-reg [data-k="muse-synchro"]').click();await repondre(pg,[true]);
      const n0=await pg.evaluate(()=>__F.envois.length);
      ok(await pg.evaluate(()=>__F.synchro)===true&&n0===2,'synchronisation activée après avertissement, export envoyé');
      await pg.evaluate(()=>{const d=DB.days['2026-12-10'];d.fin='16:55';d.running=false;d.startEpoch=0;d.p.push({d:'15:00',f:'15:20'});d.panier='ENT';save();});
      await pg.clock.runFor(1000);await pg.evaluate(()=>{DB.days['2026-12-09'].note='bouchon';save()});await pg.clock.runFor(4000);
      const s=await pg.evaluate(()=>({n:__F.envois.length,ev:JSON.parse(__F.fichiers.evenements).evenements.map(e=>e.type+'|'+e.jour),x:JSON.parse(__F.fichiers.export)}));
      ok(s.n===n0+1,'rafale de changements : un seul export renvoyé ('+(s.n-n0)+')');
      ok(['fin-de-service|2026-12-10','pause-ajoutee|2026-12-10','panier-modifie|2026-12-10','note-modifiee|2026-12-09'].every(t=>s.ev.includes(t)),'evenements.json : fin de service, pause, panier, note ('+s.ev.slice(0,5).join(', ')+')');
      ok(s.x.journees.find(j=>j.date==='2026-12-10').fin==='16:55','export renvoyé à jour');
      const evMontant=await pg.evaluate(()=>JSON.parse(__F.fichiers.evenements).evenements.find(e=>e.type==='fin-de-service').montants);
      ok(evMontant&&typeof evMontant.tteMin==='number','événement daté avec montants (TTE)');
      /* nouvelle vérification */
      await pg.evaluate(()=>{DB.days['2026-12-07']=Object.assign({},DB.days['2026-12-07'],{p:[]});DB.days['2026-12-07'].deb='06:00';DB.days['2026-12-07'].fin='15:00';save()});await pg.clock.runFor(4000);
      const nv=await pg.evaluate(()=>JSON.parse(__F.fichiers.evenements).evenements.filter(e=>e.type==='verification-nouvelle').length);
      ok(nv>0,'nouvelle vérification : événement « verification-nouvelle »');
      /* accès direct : proposition reçue, examinée au retour dans l'application, retirée ensuite */
      await pg.locator('#s-reg [data-k="muse-direct"]').click();await repondre(pg,[true]);await pg.clock.runFor(1000);
      ok(await pg.evaluate(()=>__F.serveur)===true&&/100\.120\.214\.90:8767/.test(await pg.locator('#s-reg [data-k="muse-adresse"]').innerText()),'accès direct activé : adresse Tailscale et port affichés');
      const exp=await pg.evaluate(()=>JSON.parse(__F.fichiers.export).export);
      await pg.evaluate(c=>{__F.props=[{id:'1765400000000-abcdef12',recueLe:Date.now(),source:'Muse (100.66.105.9)',corps:c}]},
        maj(exp,[{jour:'2026-12-05',champ:'panier',valeur:'ENT'}]));
      const p=pg.evaluate(()=>MHMuse.reprise());const vus=await repondre(pg,[true,true,true,true]);await p;await pg.clock.runFor(500);
      const d=await pg.evaluate(()=>({pan:DB.days['2026-12-05'].panier,ret:__F.retirees,src:MHMuse.journal().pop().source}));
      ok(/l’accès direct/.test(vus[0])&&d.pan==='ENT'&&d.ret.length===1&&d.src==='acces-direct','proposition de l’accès direct : aperçu, confirmation, appliquée, retirée de la file');
      ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
      await ctx.close();
    }
  }catch(e){console.log('FAIL  exception : '+(e&&e.stack||e));fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'v393-muse : tout est conforme');process.exit(fails?1:0);
});
