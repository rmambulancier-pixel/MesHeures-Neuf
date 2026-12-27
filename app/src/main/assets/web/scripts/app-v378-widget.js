/*
 * MesHeures V37.8.0-A : données du widget Android, source unique (jours de la semaine : V37.8.0 ; quatorzaine : V37.8.1-B ; estimation : V37.8.1-D).
 *
 * Avant : trois scripts (app-pwa.js, deux blocs d'app-v33-assistant.js) écrivaient chacun leur version des données,
 * le dernier écrit gagnait. HS, brut et net suivaient la période choisie dans l'écran Paie, les alertes venaient d'un
 * ancien moteur, le repos n'était jamais compté.
 *
 * Maintenant : un seul résumé, en lecture seule, construit avec les fonctions de calcul de l'application :
 *  - aujourd'hui : journée réelle (service en cours compris, y compris un service de nuit commencé la veille) ;
 *  - prochain service : même règle que l'Accueil (programmé, puis Prévu, puis journée saisie) ;
 *  - semaine civile en cours : TTE et plafond de 48 h (MH_LEGAL.rules.weeklyMax) ;
 *  - quatorzaine en cours : chiffres du bandeau de l'Accueil (MH31.quatorzaine) ;
 *  - relevé en cours (MHPeriode.courante, 2 quatorzaines) : TTE, HS 25 %, HS 50 %, brut, net salaire, total versé.
 *    Jamais la période de l'écran Paie.
 * Aucune règle métier n'est recalculée ici ; aucune journée n'est créée ni modifiée.
 */
(function(root){
  'use strict';
  const V='40.4.0';
  const SCHEMA='mesheures.widget.v378';
  const TYPES={T:'Travail',REPOS:'Repos',NUIT:'Nuit',RC:'Repos compensateur',CP:'Congés payés',MAL:'Maladie',FORMATION:'Formation',
    MISE_A_NIVEAU:'Mise à niveau diplôme',VISITE_MEDICALE:'Visite médicale',REUNION:'Réunion',AUTRE_ACTIVITE:'Autre activité'};
  const HM=/^\d{1,2}:\d{2}$/;
  const num=v=>{v=Number(v);return Number.isFinite(v)?v:0};
  const mn=v=>Math.max(0,Math.round(num(v)));
  const safe=(f,d)=>{try{const r=f();return r===undefined?d:r}catch(e){return d}};
  const jours=()=>safe(()=>DB&&DB.days&&typeof DB.days==='object'?DB.days:{},{});
  const calc=k=>safe(()=>typeof cd==='function'?cd(k):null,null)||{};
  const travail=d=>!!d&&(d.t==='T'||d.t==='NUIT');

  /* Service en cours : même règle que MH30Live.activeRecord (app-v30.js), lue sans créer de journée. */
  function serviceEnCours(k){
    /* V39.0.1 : un service ouvert au-delà de l'amplitude maximale + 2 h est un service oublié, pas « en service » */
    const D=jours(),ouvert=d=>travail(d)&&!!d.running&&num(d.startEpoch)>0&&!safe(()=>root.mhServiceTropLong(d),false);
    if(ouvert(D[k]))return k;
    const veille=safe(()=>addD(k,-1),null);
    if(veille&&ouvert(D[veille])&&!D[veille].fin)return veille;
    return null;
  }

  function aujourdhui(k){
    const enCours=serviceEnCours(k),jk=enCours||k,d=jours()[jk]||null,r=calc(jk);
    return {
      date:jk,type:d&&d.t?String(d.t):'',libelle:d&&d.t?(TYPES[d.t]||String(d.t)):'',
      deb:d&&HM.test(String(d.deb||''))?d.deb:null,fin:d&&HM.test(String(d.fin||''))?d.fin:null,
      enService:!!enCours,debutEpoch:enCours?num(d.startEpoch):0,
      tteMin:mn(r.tte),ampMin:mn(r.amp),pauseMin:mn(r.pz),
      /* V37.8.1-D : de quoi estimer le TTE au fil du chronomètre, application fermée (WidgetModele) :
         pauses saisies du service (passées et à venir, en epoch) et plancher de TTE (réglage « minimum 4h30 ») */
      pauses:enCours?pausesService(jk,d):[],ttePlancherMin:safe(()=>DB.s.min?270:0,0),
      /* V37.9.0 : de quoi estimer aussi panier, nuit, IDAJ et férié (règles de cdRaw, app-core.js) */
      debMin:enCours?safe(()=>P(d.deb),null):null,
      repas:enCours?safe(()=>({choix:mhMealChoice(d)||'AUTO',compte:mn(r.ir)}),null):null,
      ferie:enCours?!!(d&&d.fer):false
    };
  }

  /* V37.9.0 : règles communes de l'estimation (réglages) : plage de nuit, seuil d'IDAJ, fenêtres repas (en minutes du jour) */
  function regles(){
    return safe(()=>({nuit:[P(DB.s.nuitDeb),P(DB.s.nuitFin)],idajSeuilMin:mn(num(DB.s.idaj)*60),
      fenetresRepas:(typeof mhMealWindows==='function'?mhMealWindows(DB.s):[]).map(w=>[w.deb,w.fin])}),null);
  }

  /* Pauses du service en cours en epoch [début, fin], découpées par les règles de l'application (mhEffectivePauses)
     sur toute la durée possible du service (24 h), y compris celles qui ne sont pas encore commencées. */
  function pausesService(k,d){
    return safe(()=>{
      const a=P(d.deb);if(a==null||typeof mhEffectivePauses!=='function')return [];
      const minuit=new Date(k+'T00:00:00').getTime();
      return (mhEffectivePauses(d,a,a+1440,k).iv||[]).map(([x,y])=>[minuit+x*60000,minuit+y*60000]);
    },[]);
  }

  /* Prochain service : règle de l'Accueil (MH31.prochainService), normalisée. */
  function prochain(){
    const n=safe(()=>root.MH31&&typeof root.MH31.prochainService==='function'?root.MH31.prochainService():null,null);
    if(!n||!n.k)return null;
    if(n.programme)return {date:n.k,libelle:TYPES[jours()[n.k]&&jours()[n.k].t]||'Service',deb:n.programme.deb||null,fin:n.programme.fin||null,source:'programme'};
    if(n.prevu)return {date:n.k,libelle:n.prevu.libelle||'Service prévu',deb:n.prevu.horaires&&n.prevu.horaires.debut||null,fin:n.prevu.horaires&&n.prevu.horaires.fin||null,source:'prevu'};
    const d=n.d||jours()[n.k]||{};
    return {date:n.k,libelle:TYPES[d.t]||'Service',deb:HM.test(String(d.deb||''))?d.deb:null,fin:HM.test(String(d.fin||''))?d.fin:null,source:'saisie'};
  }

  /* V37.8.0 : abréviations des types sans heures, pour la ligne d'un jour (widget « Semaine et paie »). */
  const COURTS={REPOS:'Repos',RC:'RC',CP:'CP',MAL:'Maladie',FORMATION:'Formation',MISE_A_NIVEAU:'Formation',VISITE_MEDICALE:'Visite',REUNION:'Réunion',AUTRE_ACTIVITE:'Autre'};
  function semaine(k){
    const debut=safe(()=>mono(k),k),D=jours(),enCours=serviceEnCours(k);let tte=0;const liste=[];
    for(let i=0;i<7;i++){const x=safe(()=>addD(debut,i),null);if(!x)continue;
      const r=calc(x),m=mn(r.tte),d=D[x];tte+=num(r.tte);
      /* journée vide (REPOS sans rien) : non saisie, « — » ; journée de travail : son TTE ; autre type : son nom court */
      const vide=!d||(d.t==='REPOS'&&!d.deb&&!d.fin&&!d.note&&!(Array.isArray(d.p)&&d.p.length));
      liste.push({date:x,type:d&&d.t?String(d.t):'',tteMin:m,texte:travail(d)?'':vide?'':(COURTS[d.t]||TYPES[d.t]||''),enService:x===enCours})}
    const max=num(safe(()=>root.MH_LEGAL.rules.weeklyMax.value,48))||48;
    const jourMax=num(safe(()=>root.MH_LEGAL.rules.tteDaily.value,10))||10;
    return {debut,fin:safe(()=>addD(debut,6),debut),tteMin:mn(tte),maxMin:Math.round(max*60),jourMaxMin:Math.round(jourMax*60),jours:liste};
  }

  /* Relevé en cours (4 semaines contenant aujourd'hui), indépendant de DB.per (écran Paie). */
  function releve(k){return releveDe(safe(()=>root.MHPeriode.courante(k),null),k)}

  /* V40.2.0 : les 3 derniers relevés terminés, pour MoneyPilot (net attendu à comparer aux virements reçus) :
     mêmes calculs que le relevé en cours, période précédente par période précédente (MHPeriode.courante de la veille
     du début). Aucun écart n'est calculé ici : MoneyPilot compare, MesHeures garde le détail par mécanisme. */
  function paies(k){
    const out=[];let p=safe(()=>root.MHPeriode.courante(k),null);
    for(let i=0;i<3&&p&&p.debut;i++){
      const prev=safe(()=>root.MHPeriode.courante(addD(p.debut,-1)),null);
      if(!prev||!prev.debut||prev.debut>=p.debut)break;
      const r=releveDe(prev,k);
      /* relevé sans aucune heure saisie (avant le début du suivi) : pas de net attendu, on n'invente pas un salaire de base */
      if(r&&r.tteMin>0)out.push({debut:r.debut,fin:r.fin,totalCents:r.totalCents,bulletinNetCents:r.bulletinNetCents});
      p=prev;
    }
    return out;
  }

  function releveDe(p,k){
    if(!p||!p.debut||typeof calcPer!=='function')return null;
    const nb=p.nb||2,res=safe(()=>calcPer(p.debut,nb),null),G=res&&res.G;   /* V39.3.3 : 2 ou 3 quatorzaines */
    if(!G)return null;
    const B=safe(()=>typeof brutOf==='function'?brutOf(G):null,null);
    const coef=num(safe(()=>DB.s.net,0));
    const cents=v=>Number.isFinite(Number(v))?Math.round(Number(v)*100):null;
    return {
      debut:p.debut,fin:p.fin,tteMin:mn(G.tte),hs25Min:mn(G.h25),hs50Min:mn(G.h50),
      brutCents:B?cents(B.tot):null,
      netCents:B&&coef>0?cents(B.netSal):null,
      totalCents:B&&coef>0?cents(B.netEst):null,
      /* V37.9.1-D : net payé du bulletin de ce relevé (mois de sa date de fin), s'il est importé : il fait foi */
      bulletinNetCents:bulletinNet(p.fin),
      provisoire:k<=p.fin
    };
  }

  function bulletinNet(fin){
    const mois=String(fin||'').slice(0,7),b=safe(()=>(DB.bulletins||[]).find(x=>x&&x.mois===mois),null);
    const n=b?Number(b.net):NaN;
    return Number.isFinite(n)&&n>0?Math.round(n*100):null;
  }

  /* V37.8.1-B : quatorzaine en cours, chiffres du bandeau de l'Accueil (MH31.quatorzaine, collectPeriod) :
     TTE retenu pour les HS (CP et RC compris), objectif, restant, HS 25 %, HS 50 %, brut estimé. */
  /* V40.3.0 (Centre, 22/12/2026 : « ta quatorzaine ne colle pas avec tes semaines ») : la barre Quat. portait la base des
     heures supplémentaires (q.seuil de calcPer : travail + congés payés à la valeur des Réglages, saisis d'avance compris),
     la barre Sem. le seul travail ; l'écart était la semaine de congés à 7 h par jour. Règle de paie conservée : les congés
     payés comptent pour le seuil des heures supplémentaires (Cass. soc. 10/09/2025, n° 23-14.455 ; décompte sur deux
     semaines : Cass. soc. 07/01/2026, n° 24-19.410). Mais une barre montre du temps travaillé : tteMin = travail seul,
     comme la semaine ; baseHsMin = travail + congés (paliers et HS) ; congesMin et congesAVenirMin les distinguent. */
  function congesDe(debut,fin,apres){let tot=0,avenir=0;
    for(let x=debut;x&&x<=fin;x=safe(()=>addD(x,1),null)){const r=calc(x),c=Math.max(0,num(r.seuil)-num(r.tte));tot+=c;if(apres&&x>apres)avenir+=c}
    return {congesMin:mn(tot),congesAVenirMin:mn(avenir)}}
  function quatorzaine(){
    const k=safe(()=>today(),null);
    const q=safe(()=>root.MH31&&typeof root.MH31.quatorzaine==='function'?root.MH31.quatorzaine():null,null);
    if(!q||!q.start||!q.end)return k?quatorzaineDu(k,{}):null;   /* V40.3.0 : la barre Quat. ne dépend plus de l'Accueil */
    const travailMin=mn(q.travail!=null?q.travail:q.actual);
    return {debut:q.start,fin:q.end,tteMin:travailMin,baseHsMin:mn(q.actual),...congesDe(q.start,q.end,k),objectifMin:mn(q.objective),restantMin:mn(q.gap),
      hs25Min:mn(q.h25),hs50Min:mn(q.h50),brutCents:Number.isFinite(Number(q.brut))&&q.brut!==null?Math.round(Number(q.brut)*100):null,
      /* V37.8.1-D : paliers de la quatorzaine (calcPer : normales jusqu'à l'objectif, puis HS 25 % jusqu'à DB.s.pl, puis HS 50 %)
         et brut d'une heure de plus dans chaque catégorie, calculé par le moteur de paie (ancienneté comprise) */
      hs25MaxMin:mn(safe(()=>DB.s.pl*60,0)),tauxHeureCents:tauxHeure(q.start)};
  }

  /* Brut d'une heure de plus (normale, HS 25 %, HS 50 %) dans la quatorzaine : différence de brutOf, jamais de formule ici. */
  function tauxHeure(debut){
    return safe(()=>{
      if(typeof calcPer!=='function'||typeof brutOf!=='function')return null;
      /* V39.2.0 : centimes au centième (et non arrondis au centime) : arrondir chaque taux horaire faisait dériver
         l'estimation de quelques centimes sur une longue journée, assez pour changer l'euro affiché du net du relevé */
      const G=calcPer(debut,1).G,b=Number(brutOf(G).tot),plus=(c,n)=>Math.round((Number(brutOf({...G,[c]:num(G[c])+(n||60)}).tot)-b)*10000)/100;
      /* par heure : normales, HS, nuit, férié, IDAJ ; par unité (V37.9.0) : panier IR (part taxable), dimanche, journée d'habillage */
      return Number.isFinite(b)?{nor:plus('nor'),h25:plus('h25'),h50:plus('h50'),nuit:plus('nuit'),fer:plus('fer'),idaj:plus('idaj'),
        ir:plus('ir',1),dim:plus('dim',1),hab:plus('hab',num(DB.s.hab)),
        /* V37.9.1-D : ce qu'un panier IR de plus ajoute au total versé (netEst de brutOf : part taxable au net + part exonérée) */
        irVerse:Math.round((Number(brutOf({...G,ir:num(G.ir)+1}).netEst)-Number(brutOf(G).netEst))*10000)/100}:null;
    },null);
  }

  /* V40.1.2 : lignes des prochains jours, préparées d'avance à partir de ce qui est déjà saisi ou prévu (saisie, service
     programmé, planning Prévu), pour qu'au changement de jour Android affiche la journée du jour, ses barres et le
     prochain service sans attendre l'ouverture de l'application (constaté le 19/12 : « Ouvre MesHeures pour mettre à
     jour », puis ni barres ni statut après une prise de service à 6 h 20). Mêmes calculs que pour aujourd'hui (semaine,
     quatorzaine, relevé, prochain service de l'Accueil) appliqués à chaque jour ; rien d'inventé : un jour sans rien de
     saisi ni de prévu est publié comme tel, un service au-delà de l'horizon n'est pas annoncé. */
  const AVANCE_JOURS=14;   /* V40.3.0 : 7 → 14 jours (une quatorzaine) : barres présentes à chaque lecture de Centre, même sans ouvrir l'application pendant deux semaines */
  function planDuJour(x){
    const D=jours(),d=D[x]||null,r=calc(x);
    const veille=safe(()=>addD(x,-1),null),n=veille?safe(()=>root.MH31.prochainService(veille),null):null;
    let type=d&&d.t?String(d.t):'',libelle=type?(TYPES[type]||type):'',deb=d&&HM.test(String(d.deb||''))?d.deb:null,fin=d&&HM.test(String(d.fin||''))?d.fin:null;
    if(n&&n.k===x&&!(d&&d.t&&!travail(d))){
      if(n.programme){type=type||'T';libelle=TYPES[type]||'Service';deb=n.programme.deb||deb;fin=n.programme.fin||fin}
      else if(n.prevu){type='T';libelle=n.prevu.libelle||'Service prévu';deb=n.prevu.horaires&&n.prevu.horaires.debut||null;fin=n.prevu.horaires&&n.prevu.horaires.fin||null}
    }
    if(!type){type='INCONNU';libelle='Rien de prévu'}
    return {date:x,type,libelle,deb,fin,enService:false,debutEpoch:0,tteMin:mn(r.tte),ampMin:mn(r.amp),pauseMin:mn(r.pz),
      pauses:[],ttePlancherMin:safe(()=>DB.s.min?270:0,0),debMin:null,repas:null,ferie:false};
  }
  function quatorzaineDu(x,cache){
    const start=safe(()=>mhQuatorzaine.start(x),null);if(!start)return null;
    if(cache[start+'|'+x]!==undefined)return cache[start+'|'+x];
    const res=safe(()=>calcPer(start,1),null),q=res&&res.Q&&res.Q[0];
    if(!q)return cache[start+'|'+x]=null;
    let brut=null;try{const b=brutOf(res.G||{});if(Number.isFinite(Number(b&&b.tot))&&Number(b.tot)>0)brut=Number(b.tot)}catch(e){}
    const actual=num(q.seuil!=null?q.seuil:q.tte),obj=num(safe(()=>DB.s.base,35)||35)*120,fin=safe(()=>addD(start,13),start);
    /* V40.3.0 : travail seul pour la barre, base des HS à part (voir quatorzaine()) ; congés à venir comptés à partir du jour x */
    return cache[start+'|'+x]={debut:start,fin,tteMin:mn(q.tte),baseHsMin:mn(actual),...congesDe(start,fin,x),objectifMin:mn(obj),restantMin:mn(obj-actual),
      hs25Min:mn(q.h25),hs50Min:mn(q.h50),brutCents:brut!=null?Math.round(brut*100):null,hs25MaxMin:mn(safe(()=>DB.s.pl*60,0)),tauxHeureCents:tauxHeure(start)};
  }
  function avance(k,qAuj){
    const out=[],plans=[],cacheQ={},cacheR={};
    /* V40.3.0 : plus de recopie de la quatorzaine d'aujourd'hui : les congés « à venir » dépendent du jour de la ligne */
    for(let i=1;i<=AVANCE_JOURS+1;i++){const x=safe(()=>addD(k,i),null);if(x)plans.push(planDuJour(x))}
    for(let i=0;i<AVANCE_JOURS&&i<plans.length;i++){
      const pl=plans[i],x=pl.date,suiv=plans.slice(i+1).find(p=>p.type==='T'||p.type==='NUIT');
      const pr=suiv?{date:suiv.date,libelle:suiv.libelle,deb:suiv.deb,fin:suiv.fin,source:'avance'}:null;
      const pd=safe(()=>root.MHPeriode.courante(x).debut,null);
      if(pd&&cacheR[pd]===undefined)cacheR[pd]=releve(x);
      out.push({date:x,jour:pl,prochain:pr,semaine:semaine(x),quatorzaine:quatorzaineDu(x,cacheQ),releve:pd?cacheR[pd]:releve(x)});
    }
    return out;
  }

  function donnees(){
    const k=safe(()=>today(),null);
    if(!k)return null;
    const q=quatorzaine();
    return {schema:SCHEMA,version:V,date:k,genereLe:Date.now(),
      jour:aujourdhui(k),prochain:prochain(),semaine:semaine(k),quatorzaine:q,releve:releve(k),paies:paies(k),regles:regles(),
      /* V40.3.0 : dernière inscription du journal scellé (une journée saisie ou modifiée), pour le détail « Dernière saisie » de Centre */
      derniereSaisie:safe(()=>{const t=root.MHPreuves&&root.MHPreuves.etat().tete;return t&&t.le?String(t.le):null},null),
      avance:safe(()=>avance(k,q),[])};
  }

  /* Envoi au widget : uniquement si le contenu a changé (l'heure de génération n'est pas comparée). */
  let dernier='';
  function envoyer(){
    const b=root.MesHeuresAndroid;
    if(!b||typeof b.updateWidgetData!=='function')return false;
    const o=safe(donnees,null);if(!o)return false;
    const cle=JSON.stringify({...o,genereLe:0});
    /* V40.3.0 : même contenu, mais renvoyé au moins toutes les 30 min quand l'application tourne : genereLe date alors la
       dernière vérification des données (donneesDu de la ligne de Centre), et non le dernier changement */
    if(cle===dernier&&Date.now()-envoiLe<30*60000)return true;
    try{b.updateWidgetData(JSON.stringify(o));dernier=cle;envoiLe=Date.now();return true}catch(e){console.warn('MesHeures widget',e);return false}
  }
  let envoiLe=0;
  function forcer(){dernier='';return envoyer()}

  root.MHWidget={version:V,schema:SCHEMA,donnees,envoyer,forcer,TYPES,planDuJour,AVANCE_JOURS};
})(typeof window!=='undefined'?window:globalThis);
