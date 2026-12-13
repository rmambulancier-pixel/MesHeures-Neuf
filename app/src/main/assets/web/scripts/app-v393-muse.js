/*
 * MesHeures V39.3.0 : Muse, l'assistant personnel, lit MesHeures et propose des corrections.
 *
 * 1. Export (Réglages › Muse) : un instantané JSON de toutes les données en une fois, en clair, lu sur les modules
 *    existants (aucun calcul ajouté : cd, calcPer, brutOf, MH31.quatorzaine, MHVerifications, MHControle) :
 *    journées, quatorzaines, relevés de 4 semaines, vérifications (texte exact), rapprochements ROMI1 et bulletin.
 *    Android l'envoie dans « Mon Drive › MesHeures Exports » (portée drive.file), en réécrivant le même fichier.
 *    Aucun identifiant, mot de passe, jeton ni clé dans l'export. La sauvegarde locale reste la seule sauvegarde complète.
 * 2. Mises à jour de Muse (mises-a-jour.json sur Drive, fichier choisi, ou accès direct) : aperçu une par une,
 *    confirmation, sauvegarde de sécurité locale avant d'appliquer, journal par journée, annulation depuis la journée.
 *    Jamais de suppression (journée, pause, quatorzaine, relevé) ; une journée couverte par un bulletin importé n'est
 *    modifiée qu'avec l'accord explicite donné pour elle ; référence périmée = fichier refusé en entier.
 * 3. Synchronisation par événements (réglage, coupée par défaut) : fin de service, pause ajoutée ou corrigée, panier
 *    changé, nouvelle vérification → evenements.json et l'export complet (une fois par rafale d'événements), plus un
 *    export complet au moins une fois par jour. Ce n'est pas un flux continu.
 * 4. Accès direct par Tailscale (port 8767) : le natif sert le dernier instantané ; les propositions reçues attendent ici.
 *
 * Identifiant d'export (« export ») : il change quand une journée change (empreinte des journées), pas à chaque envoi :
 * une proposition de Muse fondée sur un export dont les journées ont changé depuis est refusée.
 * Le moteur (app-core.js) n'est pas modifié.
 */
(function(root){
  'use strict';
  const V='1.0.0',FX='mesheures-export',FM='mesheures-mises-a-jour',FE='mesheures-evenements';
  const LS={dernier:'mh393_dernier_export',journal:'mh393_modifs_muse',evts:'mh393_evenements',sig:'mh393_signatures',verifs:'mh393_verifications'};
  const JOUR=864e5,DELAI=3000,MAX_EVTS=200,MAX_MODIFS=200,MORCEAU=12000;
  const ISO=/^\d{4}-\d{2}-\d{2}$/,HM=/^([01]?\d|2[0-3]):[0-5]\d$/;
  const CHAMPS=['debut','fin','type','panier','note','note-ajouter','pause-ajouter','pause-corriger'];
  const TYPES={T:'Travail',REPOS:'Repos',NUIT:'Nuit',RC:'Repos compensateur',CP:'Congés payés',MAL:'Maladie',FORMATION:'Formation',
    MISE_A_NIVEAU:'Mise à niveau diplôme',VISITE_MEDICALE:'Visite médicale',REUNION:'Réunion',AUTRE_ACTIVITE:'Autre activité'};
  const PANIER_IN={AUTO:null,EXT:'EXT',EXTERIEUR:'EXT',IR:'EXT',ENT:'ENT',INTERIEUR:'ENT',IRU:'ENT',NON:'NON',AUCUN:'NON'};
  const PANIER_LIB={AUTO:'Auto',EXT:'Extérieur (IR)',ENT:'Intérieur (IRU)',NON:'Aucun'};
  /* champs de la journée touchés par chaque modification (avant / après gardés pour l'annulation) */
  const CLES={debut:['deb'],fin:['fin'],type:['t','running','startEpoch'],panier:['panier','mealV'],note:['note'],'note-ajouter':['note'],'pause-ajouter':['p'],'pause-corriger':['p']};
  const AVERT='Les données de paie (horaires, pauses, paniers, montants estimés, écarts avec le bulletin et le ROMI1) quittent le téléphone '+
    'vers ton Google Drive, en clair, dans le dossier « MesHeures Exports » (jamais partagé). Aucun mot de passe, jeton ni clé n’y figure.';

  const safe=(f,d)=>{try{const r=f();return r===undefined?d:r}catch(e){return d}};
  const lsGet=k=>safe(()=>localStorage.getItem(k),null),lsSet=(k,v)=>safe(()=>localStorage.setItem(k,v));
  const lsJSON=(k,d)=>{const v=lsGet(k);if(v==null)return d;try{return JSON.parse(v)}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const num=v=>{v=Number(v);return Number.isFinite(v)?v:0};
  const mn=v=>Math.max(0,Math.round(num(v)));
  const r2=v=>v==null||!Number.isFinite(Number(v))?null:Math.round(Number(v)*100)/100;
  const hm=m=>{m=Math.round(num(m));const s=m<0?'−':'';m=Math.abs(m);return s+Math.floor(m/60)+'h'+pad(m%60)};
  const dFr=k=>ISO.test(String(k||''))?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'';
  const heure=h=>{const m=String(h||'').match(/^(\d{1,2}):(\d{2})$/);return m?pad(+m[1])+':'+m[2]:null};
  const dateHeure=t=>{const d=new Date(t);return isNaN(d)?'':pad(d.getDate())+'/'+pad(d.getMonth()+1)+'/'+d.getFullYear()+' '+pad(d.getHours())+':'+pad(d.getMinutes())};
  const isoLocal=t=>{const d=new Date(t),o=-d.getTimezoneOffset();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds())+(o>=0?'+':'-')+pad(Math.floor(Math.abs(o)/60))+':'+pad(Math.abs(o)%60)};
  const estJour=k=>ISO.test(String(k||''))&&!isNaN(new Date(k+'T12:00:00'))&&new Date(k+'T12:00:00').toISOString().slice(0,10)===k;
  const jours=()=>safe(()=>DB&&DB.days&&typeof DB.days==='object'?DB.days:{},{});
  const calc=k=>safe(()=>cd(k),null)||{};
  const aujourd=()=>safe(()=>today(),new Date().toISOString().slice(0,10));
  const pont=()=>safe(()=>{const b=root.MesHeuresMuse;return b&&typeof b.museEtat==='function'?b:null},null);
  const appVersion=()=>safe(()=>document.querySelector('meta[name="application-version"]').getAttribute('content'),V)||V;
  const DLG=()=>root.MHDialogue;
  const info=(titre,message)=>DLG()?DLG().info({titre,message}):Promise.resolve(root.alert(message));
  const confirmer=o=>DLG()?DLG().confirmer(o):Promise.resolve(root.confirm(o.message));
  const choixPanier=d=>safe(()=>mhMealChoice(d),d&&d.panier)||'AUTO';

  /* ---------- empreinte des journées (ce que Muse peut modifier) ---------- */
  function fnv(s,seed){let h=seed>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return h.toString(16).padStart(8,'0')}
  function empreinte(){
    const D=jours(),s=Object.keys(D).filter(k=>ISO.test(k)).sort().map(k=>k+'='+JSON.stringify(D[k])).join('\n');
    return fnv(s,2166136261)+fnv(s,0x9747b28c);
  }

  /* ---------- journée couverte par un bulletin importé (mois de paie de son relevé) ---------- */
  function figee(k){
    return safe(()=>{const p=mhQuatorzaine.payPeriod(k),r=root.MHPeriode.bulletinReference(p.start);
      return r&&r.statut==='rattache'?{mois:r.mois,libelle:r.libelle}:null},null);
  }

  /* ---------- 1. export ---------- */
  function exportJournees(){
    const D=jours();
    return Object.keys(D).filter(k=>ISO.test(k)).sort().map(k=>{
      const d=D[k]||{},r=calc(k),f=figee(k),c=choixPanier(d);
      return {date:k,type:d.t||'REPOS',libelle:TYPES[d.t]||String(d.t||'Repos'),debut:heure(d.deb),fin:heure(d.fin),
        pauses:(Array.isArray(d.p)?d.p:[]).map(p=>({debut:heure(p&&p.d),fin:heure(p&&p.f)})),
        panier:c,panierLibelle:PANIER_LIB[c]||c,paniersComptes:{ir:mn(r.ir),iru:mn(r.iru)},
        note:String(d.note||''),ferie:!!d.fer,enService:!!d.running&&!d.fin,
        tteMin:mn(r.tte),amplitudeMin:mn(r.amp),nuitMin:mn(r.nuit),pauseDeduiteMin:mn(r.pz),idajMin:mn(r.idaj),
        alertes:(r.al||[]).map(a=>String(a.m)),figeeParBulletin:f?f.mois:null};
    });
  }
  function bornes(){
    const k=Object.keys(jours()).filter(x=>ISO.test(x)).sort();
    return {premier:k[0]||aujourd(),aujourdhui:aujourd()};
  }
  function exportQuatorzaines(){
    const b=bornes(),fin=safe(()=>mhQuatorzaine.start(b.aujourdhui),null),out=[];if(!fin)return out;
    const seuil=mn(safe(()=>DB.s.base*120,4200)),cur=safe(()=>root.MH31.quatorzaine(),null);
    for(let q=mhQuatorzaine.start(b.premier),n=0;q<=fin&&n<200;q=addD(q,14),n++){
      const Q=safe(()=>calcPer(q,1).Q[0],null);if(!Q)continue;const enCours=q===fin;
      out.push({debut:q,fin:addD(q,13),enCours,tteMin:mn(Q.tte),baseHsMin:mn(Q.seuil),seuilHsMin:seuil,normalesMin:mn(Q.nor),
        hs25Min:mn(Q.h25),hs50Min:mn(Q.h50),amplitudeMin:mn(Q.amp),joursTravailles:mn(Q.trav),
        semaines:(Q.w||[]).map(w=>({debut:w.start,tteMin:mn(w.tte),amplitudeMin:mn(w.amp),joursTravailles:mn(w.trav)})),
        projection:enCours&&cur&&cur.start===q?{tteMin:mn(cur.planned),restantAvantHsMin:mn(cur.gap),journeesPrevues:mn(cur.plannedDays)}:null});
    }
    return out;
  }
  function exportReleves(){
    const b=bornes(),fin=safe(()=>mhQuatorzaine.payPeriod(b.aujourdhui).start,null),out=[];if(!fin)return out;
    const coef=num(safe(()=>DB.s.net,0));
    for(let s=mhQuatorzaine.payPeriod(b.premier).start,n=0;s<=fin&&n<100;s=addD(mhQuatorzaine.payPeriod(s).end,1),n++){
      const pp=mhQuatorzaine.payPeriod(s),G=safe(()=>calcPer(s,pp.nb||2).G,null);if(!G)continue;const B=safe(()=>brutOf(G),null)||{};
      const anc=(B.L||[]).find(l=>/ancienneté/i.test(l[0]));
      const bul=safe(()=>root.MHPeriode.bulletinReference(s),null);
      out.push({debut:s,fin:pp.end,quatorzaines:pp.nb||2,decoupage:pp.source||'',statut:safe(()=>root.MHPeriode.statut(s,pp.end),''),moisPaie:safe(()=>mhQuatorzaine.payMonth(s),null),
        brut:r2(B.tot),net:coef>0?r2(B.netSal):null,totalVerse:coef>0?r2(B.netEst):null,
        tteMin:mn(G.tte),normalesMin:mn(G.nor),hs25Min:mn(G.h25),hs50Min:mn(G.h50),habillageMin:mn(G.hab),idajMin:mn(G.idaj),nuitMin:mn(G.nuit),
        paniersIR:mn(G.ir),paniersIRU:mn(G.iru),dimanches:mn(G.dim),
        anciennete:anc?{taux:String(anc[1]),montant:r2(anc[3])}:null,
        lignes:(B.L||[]).map(l=>({libelle:String(l[0]),quantite:String(l[1]),base:String(l[2]),montant:r2(l[3])})),
        bulletin:bul&&bul.statut==='rattache'?{mois:bul.mois,net:r2(bul.bulletin&&bul.bulletin.net),brut:r2(bul.bulletin&&bul.bulletin.brut)}:null});
    }
    return out;
  }
  function datesDe(v){
    const s=new Set(),t=JSON.stringify([v.cle,v.action&&v.action.js]);
    (t.match(/\d{4}-\d{2}-\d{2}/g)||[]).forEach(k=>s.add(k));
    const q=String(v.quand||'').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(q)s.add(q[3]+'-'+q[2]+'-'+q[1]);
    return [...s].filter(estJour).sort();
  }
  const NIVEAUX={b:'à corriger',w:'à vérifier',i:'pour information'};
  function exportVerifications(l){
    return (l||safe(()=>root.MHVerifications.collecter(),[])||[]).map(v=>({code:String(v.cle||''),type:String(v.titre||''),source:String(v.source||''),
      niveau:NIVEAUX[v.niveau]||String(v.niveau||''),quand:String(v.quand||''),journees:datesDe(v),euros:v.euros==null?null:r2(v.euros),
      detail:String(v.detail||''),texte:String(v.titre||'')+(v.quand?' · '+v.quand:'')+(v.detail?' : '+v.detail:'')}));
  }
  function exportRapprochements(releves){
    return releves.map(r=>{const c=safe(()=>root.MHControle.analyser(r.debut),null);if(!c||!Array.isArray(c.lignes))return null;
      const lignes=c.lignes.filter(l=>l.statut!=='nc');if(!lignes.length)return null;
      return {debut:c.periode.debut,fin:c.periode.fin,niveau:String(c.niveau||''),
        taux:c.taux?{bulletin:r2(c.taux.bulletin),reglages:r2(c.taux.reglages),ecart:!!c.taux.ecart}:null,
        lignes:lignes.map(l=>({code:l.cle,libelle:l.libelle,unite:l.unite,mesheures:l.mh,reference:l.ref,source:l.source,ecart:l.ecart,statut:l.statut,euros:l.euros==null?null:r2(l.euros)})),
        journeesDifferentesRomi:(c.jours||[]).filter(j=>!j.repris).map(j=>j.date)};
    }).filter(Boolean);
  }
  /* identifiant : inchangé tant que les journées n'ont pas changé depuis le dernier export */
  function identifiant(emp){const d=lsJSON(LS.dernier,null);return d&&d.empreinte===emp&&d.id?d.id:Date.now()}
  function construire(o){
    o=o||{};const t=Date.now(),emp=empreinte(),id=identifiant(emp);
    const releves=exportReleves(),verifs=o.verifications||null;
    return {format:FX,version:1,export:id,genere:isoLocal(t),empreinte:emp,application:{nom:'MesHeures',version:appVersion()},
      avertissement:'Données personnelles de paie. Estimations MesHeures : le bulletin et le ROMI1 restent les documents de l’employeur.',
      reference:{tauxHoraire:r2(safe(()=>DB.s.taux,null)),seuilQuatorzaineMin:mn(safe(()=>DB.s.base*120,4200)),
        repas:{ir:r2(safe(()=>DB.s.ir,null)),irExonere:r2(safe(()=>DB.s.irT,null)),irTaxable:r2(safe(()=>DB.s.ir-DB.s.irT,null)),iru:r2(safe(()=>DB.s.iru,null))}},
      journees:exportJournees(),quatorzaines:exportQuatorzaines(),releves,verifications:exportVerifications(verifs),
      rapprochements:exportRapprochements(releves),modificationsMuse:journal().slice(-100),
      miseAJour:{fichier:'mises-a-jour.json',format:FM,version:1,champs:CHAMPS,
        exemple:{format:FM,version:1,export:id,modifications:[{jour:'AAAA-MM-JJ',champ:'pause-ajouter',pause:{debut:'12:30',fin:'13:00'}},{jour:'AAAA-MM-JJ',champ:'panier',valeur:'ENT',avant:'EXT'}]}}};
  }
  function evenementsJson(id){return {format:FE,version:1,export:id,genere:isoLocal(Date.now()),evenements:lsJSON(LS.evts,[]).slice(-100).reverse()}}

  /* ---------- envoi au natif (instantané par morceaux) ---------- */
  function ecrireNatif(b,nom,texte){
    if(!b.museFichierDebut(nom))return false;
    for(let i=0;i<texte.length;i+=MORCEAU)b.museFichierMorceau(texte.slice(i,i+MORCEAU));
    return !!b.museFichierFin();
  }
  /* manuel : bouton « Exporter vers Drive » (confirmé) ; sinon synchronisation ou accès direct */
  function publier(manuel,o){
    const x=construire(o),b=pont(),retenir=()=>lsSet(LS.dernier,JSON.stringify({id:x.export,empreinte:x.empreinte,le:Date.now()}));
    /* sans Android (navigateur) : instantané construit et retenu comme dernier export, rien n'est envoyé */
    if(!b){retenir();return {ok:false,raison:'android',export:x}}
    /* le dernier export n'est retenu que si l'instantané est bien sur le téléphone (celui que Muse lira) */
    const ok=ecrireNatif(b,'export',JSON.stringify(x))&&ecrireNatif(b,'evenements',JSON.stringify(evenementsJson(x.export)));
    if(ok){retenir();b.museEnvoyer(!!manuel)}
    return {ok,export:x};
  }

  /* ---------- 3. événements ---------- */
  function sigJour(d){return [d.t||'',heure(d.deb)||'',heure(d.fin)||'',(Array.isArray(d.p)?d.p:[]).map(p=>[p&&p.d||'',p&&p.f||'']),choixPanier(d),String(d.note||''),!!d.fer]}
  function evenementsDepuis(avant,apres){
    const out=[],montants=k=>{const r=calc(k);return {tteMin:mn(r.tte),ir:mn(r.ir),iru:mn(r.iru)}};
    Object.keys(apres).sort().forEach(k=>{
      const a=avant[k],n=apres[k];if(a&&JSON.stringify(a)===JSON.stringify(n))return;
      const add=(type,detail)=>out.push({type,jour:k,detail,montants:montants(k)});
      if(!a){if(n[1]||n[2]||n[3].length)add('journee-saisie','Journée saisie ('+(TYPES[n[0]]||n[0])+').');return}
      if(!a[2]&&n[2])add('fin-de-service','Fin de service à '+n[2]+'.');
      else if(a[2]!==n[2]||a[1]!==n[1]||a[0]!==n[0]||a[6]!==n[6])add('journee-modifiee','Horaires ou type modifiés.');
      if(n[3].length>a[3].length)add('pause-ajoutee','Pause ajoutée ('+n[3].slice(a[3].length).map(p=>p[0]+'–'+p[1]).join(', ')+').');
      else if(JSON.stringify(n[3])!==JSON.stringify(a[3]))add('pause-corrigee','Pause modifiée.');
      if(a[4]!==n[4])add('panier-modifie','Panier : '+(PANIER_LIB[a[4]]||a[4])+' → '+(PANIER_LIB[n[4]]||n[4])+'.');
      if(a[5]!==n[5])add('note-modifiee','Note modifiée.');
    });
    Object.keys(avant).filter(k=>!apres[k]).forEach(k=>out.push({type:'journee-effacee',jour:k,detail:'Journée effacée dans l’application.',montants:null}));
    return out;
  }
  function detecter(verifs){
    const D=jours(),apres={};Object.keys(D).filter(k=>ISO.test(k)).forEach(k=>{apres[k]=sigJour(D[k]||{})});
    const avant=lsJSON(LS.sig,null);lsSet(LS.sig,JSON.stringify(apres));
    const out=avant?evenementsDepuis(avant,apres):[];
    const l=verifs||safe(()=>root.MHVerifications.collecter(),[])||[],cles=l.map(v=>String(v.cle));
    const vus=lsJSON(LS.verifs,null);lsSet(LS.verifs,JSON.stringify(cles));
    if(vus){const s=new Set(vus);l.filter(v=>!s.has(String(v.cle))).forEach(v=>{const j=datesDe(v);
      out.push({type:'verification-nouvelle',jour:j[0]||null,detail:String(v.titre||'')+(v.detail?' : '+v.detail:''),montants:v.euros==null?null:{euros:r2(v.euros)}})})}
    if(out.length){const t=isoLocal(Date.now()),e=lsJSON(LS.evts,[]);out.forEach(x=>e.push(Object.assign({le:t},x)));while(e.length>MAX_EVTS)e.shift();lsSet(LS.evts,JSON.stringify(e))}
    return out;
  }
  function etatNatif(){const b=pont();return b?safe(()=>JSON.parse(b.museEtat()),null):null}
  function actif(e){e=e||etatNatif();return !!(e&&((e.synchro&&e.synchro.active)||(e.serveur&&e.serveur.actif)))}
  let minuterie=0;
  function surChangement(){if(minuterie)clearTimeout(minuterie);minuterie=setTimeout(()=>{minuterie=0;traiterChangement()},DELAI)}
  /* synchronisation et accès direct coupés : rien n'est suivi ni écrit (simple ouverture = stockage inchangé) */
  function traiterChangement(){
    if(!actif()){rendre();return []}
    const l=safe(()=>root.MHVerifications.collecter(),[])||[],ev=detecter(l);
    if(ev.length)publier(false,{verifications:l});
    rendre();
    return ev;
  }
  /* au retour dans l'application : export complet au moins une fois par jour, puis propositions de l'accès direct */
  function reprise(){
    safe(()=>{const e=etatNatif(),d=lsJSON(LS.dernier,null);if(actif(e)&&(!d||Date.now()-d.le>JOUR))publier(false)});
    propositionsAttente();rendre();
  }

  /* ---------- 2. mises à jour de Muse ---------- */
  function journal(){return lsJSON(LS.journal,[])}
  function pick(d,cles){const o={};cles.forEach(c=>{o[c]=d&&d[c]!==undefined?JSON.parse(JSON.stringify(d[c])):null});return o}
  function libelleModif(m){
    switch(m.champ){
      case 'debut':return 'Début de service';case 'fin':return 'Fin de service';case 'type':return 'Type de journée';
      case 'panier':return 'Panier repas';case 'note':return 'Note';case 'note-ajouter':return 'Note (ajout)';
      case 'pause-ajouter':return 'Pause ajoutée';case 'pause-corriger':return 'Pause n° '+(num(m.index)+1)+' corrigée';default:return m.champ}
  }
  function texteValeur(champ,o){
    if(!o)return '—';
    switch(champ){
      case 'debut':return o.deb||'vide';case 'fin':return o.fin||'vide';case 'type':return TYPES[o.t]||o.t||'—';
      case 'panier':return PANIER_LIB[o.panier||'AUTO']||o.panier;
      case 'note':case 'note-ajouter':return o.note?'« '+o.note+' »':'aucune';
      default:{const p=Array.isArray(o.p)?o.p:[];return p.length?p.map(x=>(x.d||'?')+' → '+(x.f||'?')).join(', '):'aucune pause'}}
  }
  function formeModif(m){
    const pb=[];if(!m||typeof m!=='object')return ['objet attendu'];
    if(!estJour(m.jour))pb.push('jour au format AAAA-MM-JJ obligatoire');
    if(!CHAMPS.includes(m.champ)){pb.push('champ inconnu ou interdit (« '+m.champ+' »)');return pb}
    const v=m.valeur;
    if((m.champ==='debut'||m.champ==='fin')&&!(typeof v==='string'&&HM.test(v)))pb.push('valeur : heure HH:MM attendue');
    if(m.champ==='type'&&!(typeof v==='string'&&TYPES[v]))pb.push('valeur : type de journée inconnu');
    if(m.champ==='panier'&&!(typeof v==='string'&&Object.prototype.hasOwnProperty.call(PANIER_IN,v.toUpperCase())))pb.push('valeur : AUTO, EXT (IR), ENT (IRU) ou NON');
    if((m.champ==='note'||m.champ==='note-ajouter')&&!(typeof v==='string'&&v.length<=500))pb.push('valeur : texte de 500 caractères au plus');
    if(m.champ==='pause-ajouter'||m.champ==='pause-corriger'){const p=m.pause;
      if(!p||!HM.test(String(p.debut||''))||!HM.test(String(p.fin||''))||heure(p.debut)===heure(p.fin))pb.push('pause : {debut, fin} en HH:MM, début différent de la fin');
      if(m.champ==='pause-corriger'&&!(Number.isInteger(m.index)&&m.index>=0))pb.push('index de la pause à corriger obligatoire')}
    return pb;
  }
  /* applique une modification à une COPIE de journée (aucune écriture) */
  function appliquerA(d,m){
    const n=JSON.parse(JSON.stringify(d||{}));n.p=Array.isArray(n.p)?n.p:[];
    switch(m.champ){
      case 'debut':n.deb=heure(m.valeur);break;
      case 'fin':n.fin=heure(m.valeur);break;
      case 'type':n.t=m.valeur;if(m.valeur!=='T'&&m.valeur!=='NUIT'){n.running=false;n.startEpoch=0}break;
      case 'panier':n.panier=PANIER_IN[String(m.valeur).toUpperCase()];n.mealV=3;break;
      case 'note':n.note=m.valeur;break;
      case 'note-ajouter':n.note=(n.note?n.note+' · ':'')+m.valeur;break;
      case 'pause-ajouter':n.p.push({d:heure(m.pause.debut),f:heure(m.pause.fin)});break;
      case 'pause-corriger':n.p[m.index]=Object.assign({},n.p[m.index],{d:heure(m.pause.debut),f:heure(m.pause.fin)});break;
    }
    return n;
  }
  /* « avant » fourni par Muse (valeur lue dans l'export) : comparée à la valeur actuelle */
  function avantConcorde(m,d){
    if(!Object.prototype.hasOwnProperty.call(m,'avant'))return true;
    const a=m.avant;
    switch(m.champ){
      case 'debut':return (heure(a)||null)===(heure(d.deb)||null);case 'fin':return (heure(a)||null)===(heure(d.fin)||null);
      case 'type':return a===(d.t||'REPOS');case 'panier':return (PANIER_IN[String(a||'AUTO').toUpperCase()]||null)===(PANIER_IN[choixPanier(d)]||null);
      case 'note':case 'note-ajouter':return String(a||'')===String(d.note||'');
      case 'pause-corriger':{const p=(d.p||[])[m.index];return !!p&&!!a&&heure(a.debut)===heure(p.d)&&heure(a.fin)===heure(p.f)}
      default:return true}
  }
  function tteSi(k,d){
    if(typeof cdRaw!=='function')return null;
    const D=jours(),av=D[k];
    try{D[k]=d;return mn(cdRaw(k).tte)}catch(e){return null}finally{D[k]=av}
  }
  /* Analyse complète d'un fichier de Muse. Rien n'est écrit. */
  function analyser(texte){
    let o;try{o=typeof texte==='string'?JSON.parse(texte):texte}catch(e){return {ok:false,erreurs:['JSON illisible.']}}
    if(!o||o.format!==FM)return {ok:false,erreurs:['format attendu : « '+FM+' ».']};
    if(o.version!==1)return {ok:false,erreurs:['version attendue : 1.']};
    if(typeof o.export!=='number')return {ok:false,erreurs:['export : identifiant de l’export de référence obligatoire.']};
    const mods=Array.isArray(o.modifications)?o.modifications:null;
    if(!mods||!mods.length)return {ok:false,erreurs:['Aucune modification.'],vide:true};
    if(mods.length>MAX_MODIFS)return {ok:false,erreurs:[MAX_MODIFS+' modifications au plus par fichier.']};
    const forme=[];mods.forEach((m,i)=>formeModif(m).forEach(p=>forme.push('modification '+(i+1)+' : '+p)));
    if(forme.length)return {ok:false,erreurs:forme};
    const d=lsJSON(LS.dernier,null);
    if(!d)return {ok:false,perimee:true,erreurs:['Aucun export n’a été fait depuis ce téléphone : exporte d’abord, puis demande à Muse de repartir de cet export.']};
    if(o.export!==d.id)return {ok:false,perimee:true,erreurs:['Référence périmée : Muse s’est basé sur l’export du '+dateHeure(o.export)+', le dernier export est celui du '+dateHeure(d.id)+'. Rien n’est appliqué : Muse doit relire le dernier export.']};
    if(empreinte()!==d.empreinte)return {ok:false,perimee:true,erreurs:['Référence périmée : des journées ont changé dans l’application depuis le dernier export ('+dateHeure(d.le)+'). Rien n’est appliqué : exporte à nouveau, puis demande à Muse de refaire sa proposition.']};
    const D=jours(),items=mods.map((m,i)=>{
      const it={i,m,jour:m.jour,champ:m.champ,libelle:libelleModif(m),applicable:false,motif:null};
      const cur=D[m.jour];
      if(!cur){it.motif='journée absente (Muse ne crée ni ne supprime de journée)';return it}
      if(cur.running&&!cur.fin&&cur.startEpoch){it.motif='service en cours ce jour-là';return it}
      if(m.champ==='pause-corriger'&&!(Array.isArray(cur.p)&&cur.p[m.index])){it.motif='pause n° '+(m.index+1)+' introuvable';return it}
      if(!avantConcorde(m,cur)){it.motif='valeur « avant » différente de la valeur actuelle (modifiée depuis l’export)';return it}
      const n=appliquerA(cur,m),cles=CLES[m.champ];
      it.avant=pick(cur,cles);it.apres=pick(n,cles);
      if(JSON.stringify(it.avant)===JSON.stringify(it.apres)){it.motif='déjà à cette valeur';return it}
      it.avantTexte=texteValeur(m.champ,Object.assign({},cur,{panier:choixPanier(cur)}));it.apresTexte=texteValeur(m.champ,Object.assign({},n,{panier:n.panier||'AUTO'}));
      it.tteAvant=mn(calc(m.jour).tte);it.tteApres=tteSi(m.jour,n);it.figee=figee(m.jour);it.applicable=true;
      return it;
    });
    return {ok:true,reference:o.export,items,applicables:items.filter(x=>x.applicable),ecartees:items.filter(x=>!x.applicable)};
  }
  /* Applique les modifications acceptées. Sauvegarde de sécurité AVANT ; si elle échoue, rien n'est appliqué. */
  function appliquer(acceptees,source){
    const sv=safe(()=>root.mhV30Backup('muse-'+(source||'import')),null);
    if(!sv||!sv.ok)return {ok:false,erreur:'Sauvegarde de sécurité impossible : rien n’a été appliqué.'};
    const D=jours(),j=journal(),faits=[],refus=[],le=new Date().toISOString();
    acceptees.forEach(it=>{
      const cur=D[it.jour];
      if(!cur||JSON.stringify(pick(cur,CLES[it.champ]))!==JSON.stringify(it.avant)){refus.push(it);return}
      const n=appliquerA(cur,it.m);CLES[it.champ].forEach(c=>{if(n[c]===undefined)delete cur[c];else cur[c]=n[c]});
      const e={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),le,source:source||'import',jour:it.jour,champ:it.champ,
        libelle:it.libelle,avant:it.avant,apres:pick(cur,CLES[it.champ]),avantTexte:it.avantTexte,apresTexte:it.apresTexte,figeeAcceptee:it.figee?it.figee.mois:null,annuleLe:null};
      j.push(e);faits.push(e);
    });
    while(j.length>2000)j.shift();
    lsSet(LS.journal,JSON.stringify(j));
    if(faits.length&&typeof save==='function')save();
    return {ok:true,faits,refus,sauvegarde:sv};
  }
  /* Annulation depuis la journée : refusée si la valeur a été retouchée depuis. */
  function annulable(e){const d=jours()[e.jour];return !e.annuleLe&&!!d&&JSON.stringify(pick(d,Object.keys(e.apres||{})))===JSON.stringify(e.apres)}
  function annulerEntree(id){
    const j=journal(),e=j.find(x=>x.id===id);if(!e)return {ok:false,erreur:'Modification introuvable.'};
    if(e.annuleLe)return {ok:false,erreur:'Déjà annulée.'};
    if(!annulable(e))return {ok:false,erreur:'La journée a été modifiée depuis : annulation refusée pour ne rien écraser.'};
    const d=jours()[e.jour];Object.keys(e.avant).forEach(c=>{if(e.avant[c]===null&&c!=='panier')delete d[c];else d[c]=JSON.parse(JSON.stringify(e.avant[c]))});
    e.annuleLe=new Date().toISOString();lsSet(LS.journal,JSON.stringify(j));
    if(typeof save==='function')save();
    return {ok:true};
  }
  async function annuler(id){
    const e=journal().find(x=>x.id===id);if(!e)return;
    const ok=await confirmer({titre:'Annuler la modification de Muse',message:dFr(e.jour)+' · '+e.libelle+'\nRevenir à : '+(e.avantTexte||'la valeur d’avant')+'\nValeur actuelle : '+(e.apresTexte||''),action:'Annuler la modification',annuler:'Garder'});
    if(!ok)return;const r=annulerEntree(id);
    if(!r.ok)await info('Annulation impossible',r.erreur);
    safe(()=>mhRefresh('muse-annulation'));
  }

  /* Parcours complet : aperçu, une par une, confirmation, sauvegarde, application, compte rendu. */
  let examenEnCours=false;
  async function examiner(texte,source,propositionId){
    if(examenEnCours)return {statut:'occupe'};examenEnCours=true;
    try{
      const a=analyser(texte),origine=source==='direct'?'l’accès direct':source==='fichier'?'le fichier choisi':'Google Drive';
      if(!a.ok){
        if(a.vide)await info('Aucune mise à jour','Le fichier de Muse ne contient aucune modification.');
        else await info('Mises à jour de Muse refusées','Rien n’a été appliqué.\n\n'+a.erreurs.join('\n'));
        if(propositionId)retirerProposition(propositionId);
        return {statut:'refuse',analyse:a};
      }
      const ec=a.ecartees.map(x=>'• '+dFr(x.jour)+' · '+x.libelle+' : '+x.motif);
      if(!a.applicables.length){await info('Rien à appliquer','Muse propose '+a.items.length+' modification(s) ('+origine+'), toutes écartées :\n'+ec.join('\n'));
        if(propositionId)retirerProposition(propositionId);return {statut:'rien',analyse:a}}
      const go=await confirmer({titre:'Mises à jour de Muse',message:'Muse propose '+a.items.length+' modification(s) ('+origine+', export du '+dateHeure(a.reference)+').\n'+
        a.applicables.length+' à examiner une par une'+(ec.length?', '+ec.length+' écartée(s) :\n'+ec.join('\n'):'.')+'\nRien n’est appliqué sans ta confirmation.',action:'Examiner',annuler:'Plus tard'});
      if(!go)return {statut:'plus-tard',analyse:a};
      const acceptees=[];
      for(let n=0;n<a.applicables.length;n++){
        const it=a.applicables[n],f=it.figee;
        const msg=dFr(it.jour)+' · '+it.libelle+'\nAvant : '+it.avantTexte+'\nAprès : '+it.apresTexte+
          (it.tteApres!=null?'\nTTE de la journée : '+hm(it.tteAvant)+' → '+hm(it.tteApres):'')+
          (f?'\n\nCette journée est couverte par le bulletin de '+f.libelle+' déjà importé : la modifier change une journée déjà payée. Accord nécessaire pour cette journée.':'');
        const ok=await confirmer({titre:'Modification '+(n+1)+' sur '+a.applicables.length,message:msg,action:f?'Modifier cette journée payée':'Accepter',annuler:'Ignorer',danger:!!f});
        if(ok)acceptees.push(it);
      }
      if(!acceptees.length){await info('Aucune modification acceptée','Rien n’a été appliqué.');if(propositionId)retirerProposition(propositionId);return {statut:'aucune',analyse:a}}
      const fin=await confirmer({titre:'Appliquer '+acceptees.length+' modification(s) ?',message:'Une sauvegarde de sécurité est faite sur le téléphone juste avant. Chaque modification reste annulable depuis sa journée (« Modifications de Muse »).',action:'Appliquer',annuler:'Ne rien appliquer'});
      if(!fin)return {statut:'abandon',analyse:a};
      const r=appliquer(acceptees,source==='direct'?'acces-direct':source||'drive');
      if(!r.ok){await info('Rien n’a été appliqué',r.erreur);return {statut:'erreur',analyse:a,resultat:r}}
      if(propositionId)retirerProposition(propositionId);
      safe(()=>mhRefresh('muse-import'));
      await info('Modifications appliquées',r.faits.length+' modification(s) appliquée(s)'+(r.refus.length?', '+r.refus.length+' écartée(s) (journée modifiée pendant l’examen)':'')+'.\nSauvegarde de sécurité faite avant. Annulation possible depuis chaque journée.');
      return {statut:'applique',analyse:a,resultat:r};
    }finally{examenEnCours=false;rendre()}
  }

  /* ---------- propositions reçues par l'accès direct ---------- */
  function propositions(){const b=pont();return b?safe(()=>JSON.parse(b.musePropositions()),[])||[]:[]}
  function retirerProposition(id){const b=pont();if(b)safe(()=>b.musePropositionRetirer(String(id)))}
  let propOuverte=false;
  async function propositionsAttente(){
    if(propOuverte||examenEnCours)return;const p=propositions()[0];if(!p)return;
    propOuverte=true;try{await examiner(p.corps,'direct',p.id)}finally{propOuverte=false}
  }

  /* ---------- retours d'Android ---------- */
  function natif(evt,donnee){
    if(evt==='maj-recue'){const o=safe(()=>JSON.parse(donnee),null);if(o)examiner(o.texte,o.source)}
    else if(evt==='maj-erreur')info('Mises à jour de Muse',String(donnee||'Lecture impossible.'));
    else if(evt==='drive-erreur')info('Google Drive',String(donnee||'Accès refusé.'));
    setTimeout(rendre,600);
  }

  /* ---------- actions de l'écran ---------- */
  async function exporter(){
    const b=pont();
    const ok=await confirmer({titre:'Exporter vers Google Drive',message:AVERT+'\n\nLe fichier mesheures-export.json est réécrit à chaque export.',action:'Exporter',annuler:'Annuler'});
    if(!ok)return null;
    const r=publier(true);
    if(!b){await info('Export préparé','L’envoi vers Drive se fait dans l’application Android.');return r}
    if(!r.ok)await info('Export impossible','L’instantané n’a pas pu être écrit sur le téléphone.');
    rendre();return r;
  }
  async function synchro(actifVoulu){
    const b=pont();if(!b)return;
    if(actifVoulu){const ok=await confirmer({titre:'Synchronisation automatique',message:AVERT+'\n\nÀ chaque fin de service, pause, panier ou nouvelle vérification, l’export est renvoyé automatiquement, en arrière-plan.',action:'Activer',annuler:'Annuler'});
      if(!ok){rendre();return}}
    b.museSynchroActiver(!!actifVoulu);
    if(actifVoulu){detecter();publier(false)}
    rendre();
  }
  async function direct(actifVoulu){
    const b=pont();if(!b)return;
    if(actifVoulu){const ok=await confirmer({titre:'Accès direct de Muse',message:'MesHeures ouvre un accès en lecture et en propositions d’écriture, joignable uniquement depuis ton réseau Tailscale (port 8767), protégé par un jeton. Il ne fonctionne que pendant que l’application tourne.',action:'Activer',annuler:'Annuler'});
      if(!ok){rendre();return}}
    b.museServeurActiver(!!actifVoulu);
    if(actifVoulu){detecter();publier(false)}
    setTimeout(rendre,800);
  }
  async function voirJeton(){const b=pont();if(!b)return;const t=String(b.museJeton()||'');
    await info('Jeton de l’accès direct',t?t+'\n\nÀ mettre dans les secrets de Muse (Authorization: Bearer …). Il n’est écrit nulle part ailleurs.':'Jeton illisible sur ce téléphone : régénère-le.')}
  async function nouveauJeton(){const b=pont();if(!b)return;
    const ok=await confirmer({titre:'Régénérer le jeton',message:'L’ancien jeton cesse aussitôt de fonctionner : Muse devra recevoir le nouveau.',action:'Régénérer',annuler:'Annuler',danger:true});
    if(!ok)return;const t=String(b.museJetonNouveau()||'');await info('Nouveau jeton',t||'Échec.');rendre()}
  function importerDrive(){const b=pont();if(b)b.museLireMisesAJour();else info('Mises à jour de Muse','Disponible dans l’application Android.')}
  function choisirFichier(){const b=pont();if(b)b.museChoisirFichier();else info('Mises à jour de Muse','Disponible dans l’application Android.')}

  /* ---------- historique de la journée ---------- */
  function historiqueHtml(k){
    const l=journal().filter(e=>e.jour===k);if(!l.length)return '';
    return '<div class="card mh393-hist" data-k="muse-historique"><h2>Modifications de Muse</h2><ul>'+
      l.slice().reverse().map(e=>'<li><b>'+esc(e.libelle)+'</b><small>'+esc(dateHeure(Date.parse(e.le)))+(e.source?' · '+esc(e.source):'')+'</small>'+
        '<span>'+esc(e.avantTexte||'')+' → '+esc(e.apresTexte||'')+'</span>'+
        (e.annuleLe?'<em>Annulée le '+esc(dateHeure(Date.parse(e.annuleLe)))+'</em>':annulable(e)?'<button data-k="muse-annuler" onclick="MHMuse.annuler(\''+esc(e.id)+'\')">Annuler</button>':'<em>Retouchée depuis : non annulable</em>')+'</li>').join('')+'</ul></div>';
  }
  function historiqueJour(k){
    safe(()=>{const sec=document.getElementById('s-jour'),note=document.getElementById('dNote');if(!sec)return;
      const anc=sec.querySelector('[data-k="muse-historique"]');if(anc)anc.remove();
      const h=historiqueHtml(k);if(!h)return;css();const t=document.createElement('div');t.innerHTML=h;
      const carte=note&&note.closest('.card');carte?carte.after(t.firstChild):sec.appendChild(t.firstChild)});
  }

  /* ---------- carte Réglages › Muse ---------- */
  const ouiNon=(v,o,n)=>v?o:n;
  function html(e){
    const d=lsJSON(LS.dernier,null),n=propositions().length;
    const dr=e&&e.drive||{},sy=e&&e.synchro||{},sv=e&&e.serveur||{},cl=e&&e.client||{};
    const etatTxt=x=>x&&x.le?esc(dateHeure(x.le))+' · '+(x.ok?'✓ ':'⚠ ')+esc(x.texte||''):'—';
    return '<div class="card mh393" data-k="muse"><h3>Muse : Drive et accès direct</h3>'+
      '<p class="mh393-avert">'+esc(AVERT)+' La sauvegarde chiffrée reste la seule sauvegarde complète.</p>'+
      '<div class="mh393-l"><span>Destination</span><b data-k="muse-destination">Mon Drive › '+esc(dr.dossier||'MesHeures Exports')+'</b></div>'+
      '<div class="mh393-l"><span>Dernière exportation</span><b data-k="muse-dernier">'+(dr.dernierEnvoi?esc(dateHeure(dr.dernierEnvoi))+' (export '+esc(dateHeure(dr.dernierExportEnvoye))+')':d?'préparée le '+esc(dateHeure(d.le))+', pas encore envoyée':'jamais')+'</b></div>'+
      '<div class="mh393-b"><button data-k="muse-exporter" onclick="MHMuse.exporter()">Exporter vers Drive</button>'+
      '<button data-k="muse-importer" onclick="MHMuse.importerDrive()">Importer les mises à jour de Muse</button>'+
      '<button class="g" data-k="muse-fichier" onclick="MHMuse.choisirFichier()">Choisir un fichier de Muse</button></div>'+
      '<label class="mh393-c"><input type="checkbox" data-k="muse-synchro" '+ouiNon(sy.active,'checked','')+' onchange="MHMuse.synchro(this.checked)"> Synchronisation automatique (à chaque événement)</label>'+
      '<div class="mh393-l"><span>Dernière synchronisation</span><b data-k="muse-synchro-etat">'+(sy.enAttente?'envoi en attente (réseau) · ':'')+etatTxt(sy)+'</b></div>'+
      '<h4>Accès direct (Tailscale)</h4>'+
      '<label class="mh393-c"><input type="checkbox" data-k="muse-direct" '+ouiNon(sv.actif,'checked','')+' onchange="MHMuse.direct(this.checked)"> Accès direct de Muse, port '+esc(sv.port||8767)+'</label>'+
      '<div class="mh393-l"><span>Adresse</span><b data-k="muse-adresse">'+(sv.actif?(sv.adresse?'http://'+esc(sv.adresse)+':'+esc(sv.port||8767):'en attente de Tailscale'):'coupé')+'</b></div>'+
      '<div class="mh393-l"><span>Serveur</span><b>'+etatTxt(sv)+'</b></div>'+
      '<div class="mh393-l"><span>Dernière connexion de Muse</span><b data-k="muse-client">'+etatTxt(cl)+'</b></div>'+
      (sv.jetonLisible===false?'<p class="mh393-avert">Jeton illisible sur ce téléphone : toutes les requêtes sont refusées. Régénère-le.</p>':'')+
      '<div class="mh393-b"><button class="g" onclick="MHMuse.voirJeton()">Voir le jeton</button><button class="g" onclick="MHMuse.nouveauJeton()">Régénérer le jeton</button>'+
      (n?'<button data-k="muse-propositions" onclick="MHMuse.propositionsAttente()">Examiner '+n+' proposition(s)</button>':'')+'</div>'+
      (pont()?'':'<p class="mh393-avert">Drive et accès direct : dans l’application Android seulement.</p>')+
      '</div>';
  }
  function css(){if(document.getElementById('mh393Css'))return;const s=document.createElement('style');s.id='mh393Css';s.textContent=
    '.mh393 h4{margin:14px 0 4px}.mh393-avert{color:var(--dim);font-size:13px;margin:6px 0}'+
    '.mh393-l{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:14px}.mh393-l span{color:var(--dim)}.mh393-l b{text-align:right;font-weight:600;overflow-wrap:anywhere}'+
    '.mh393-b{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.mh393-b button{flex:1 1 150px;min-height:44px;margin:0}'+
    '.mh393-c{display:flex;align-items:center;gap:10px;min-height:44px;margin-top:8px}'+
    '.mh393-hist ul{list-style:none;margin:0;padding:0}.mh393-hist li{display:flex;flex-direction:column;gap:2px;padding:8px 0;border-top:1px solid var(--line)}'+
    '.mh393-hist small,.mh393-hist em{color:var(--dim);font-size:12px}.mh393-hist button{align-self:flex-start;min-height:40px;margin-top:4px}';
    document.head.appendChild(s)}
  function rendre(){
    safe(()=>{const sec=document.getElementById('s-reg');if(!sec)return;css();
      const t=document.createElement('div');t.innerHTML=html(etatNatif());const neuf=t.firstChild,ancien=sec.querySelector('[data-k="muse"]');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.replaceWith(neuf)}else sec.appendChild(neuf)});
  }

  if(root.document&&root.document.addEventListener){
    const boot=()=>{if(actif()&&!lsJSON(LS.sig,null))detecter();rendre();reprise()};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,1200),{once:true});else setTimeout(boot,1200);
    document.addEventListener('mh30:data-invalidated',surChangement);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&minuterie){clearTimeout(minuterie);minuterie=0;traiterChangement()}
      if(document.visibilityState==='visible')rendre()});
    /* V39.3.0-C : l'envoi vers Drive se termine en arrière-plan ; la carte se relit toutes les 5 s tant que Réglages est
       à l'écran (en A et B, elle restait sur « en attente » jusqu'au changement d'onglet). */
    setInterval(()=>{if(document.visibilityState!=='visible')return;const s=document.getElementById('s-reg');if(s&&s.classList.contains('on'))rendre()},5000);
  }
  root.MHMuse={version:V,AVERT,CHAMPS,construire,publier,empreinte,figee,analyser,appliquer,annulerEntree,annuler,examiner,journal,detecter,evenementsDepuis,
    traiterChangement,reprise,propositionsAttente,natif,exporter,synchro,direct,voirJeton,nouveauJeton,importerDrive,choisirFichier,historiqueJour,historiqueHtml,rendre,html};
})(typeof window!=='undefined'?window:globalThis);
