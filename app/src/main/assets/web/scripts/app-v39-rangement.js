/*
 * MesHeures V39.0.0 : écrans Paie et Réglages rangés. Avant (26/11/2026, 412 px) : Paie 8 600 px en 16 blocs les uns sous
 * les autres, Réglages 3 700 px où le taux horaire côtoie les imports AmbuTrack.
 *
 * Rien n'est supprimé ni recalculé : les cartes existantes (mêmes identifiants, mêmes modules) sont déplacées dans des
 * groupes repliables. Toujours visible : ce qui sert à chaque visite. Le reste dans un groupe, fermé par défaut ;
 * l'état ouvert / fermé de chaque groupe est retenu sur l'appareil. Un lien qui mène à une carte rangée (scrollIntoView)
 * ouvre son groupe d'abord. Une carte inconnue (module futur) reste visible, à sa place.
 *
 * Paie    : période, Contrôle du mois, fiche de paie estimative ; puis « Points à traiter », « Détail du calcul »,
 *           « Bulletin et ROMI1 », « Documents et période ».
 * Réglages: valeurs du bulletin, essentiel (identité, contrat, taux), sauvegarde, diagnostic, apparence ; puis « Réglages avancés »,
 *           « Imports AmbuTrack », « Sauvegarde manuelle et archive ».
 */
(function(root){
  'use strict';
  const V='1.0.0',CLE='mh39_groupes';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const titre=e=>safe(()=>((e.querySelector('h2,h3,.mh31-eyebrow,.eyebrow')||{}).textContent||'').trim(),'');

  /* une règle : qui (identifiant, data-k ou titre) va dans quel groupe ; ordre des groupes = ordre d'affichage */
  const PLANS={
    'paie':{groupes:[
      {id:'points',titre:'Points à traiter',sous:'assistant paie, anomalies de la période'},
      {id:'calcul',titre:'Détail du calcul',sous:'Smart Control, pilotage, KPI, quatorzaines, brut ligne à ligne, repos compensateur'},
      {id:'bulletin',titre:'Bulletin et ROMI1',sous:'comparaison du TTE, rapprochement, référence ROMI1, repos compensateur'},
      {id:'documents',titre:'Documents et période',sous:'feuille de route, synthèse, choix de la période, audit'}],
      regles:[
        [e=>e.id==='mh33PayCard','points'],[e=>/^Anomalies/.test(titre(e)),'points'],
        [e=>e.id==='mh40Detail','calcul']/* V39.9.8 (refonte) : Smart Control, pilotage, intelligence, compteur, venus de l'Accueil */,[e=>/^KPIs$/.test(titre(e)),'calcul'],[e=>e.id==='pSimCard','calcul']/* V39.5.2 : Simulation (heures faites) dans le détail ; la carte Paie donne les deux nets */,[e=>/^Détail quatorzaines/.test(titre(e)),'calcul'],[e=>/^Brut estimé/.test(titre(e)),'calcul'],[e=>/^Repos compensateur/.test(titre(e)),'calcul'],
        [e=>/^Comparaison TTE bulletin/.test(titre(e)),'bulletin'],[e=>e.id==='mhRomiReconciliation','bulletin'],[e=>e.id==='mhV35PaieRomSource','bulletin'],[e=>e.id==='mhRcSuivi','bulletin'],
        [e=>e.dataset&&e.dataset.k==='dossier-opposable','documents']/* V39.8.0 : dossier opposable (V40 E2) */,[e=>e.id==='mhRoadmapCard','documents'],[e=>e.id==='pProSummary','documents'],[e=>!!e.querySelector('#pS'),'documents']]},
    'reg':{groupes:[
      {id:'avances',titre:'Réglages avancés',sous:'quatorzaines, durées, paniers, habillage, nuit, seuils'},
      {id:'imports',titre:'Imports AmbuTrack',sous:'PDF et Excel'},
      {id:'archives',titre:'Sauvegarde manuelle et archive',sous:'export et import JSON, coffre de preuves, archive PDF'}],
      regles:[
        [e=>/^Quatorzaines & durées/.test(titre(e)),'avances'],[e=>/^Paniers & habillage/.test(titre(e)),'avances'],
        [e=>/^Import AmbuTrack/.test(titre(e)),'imports'],
        [e=>/^Sauvegarde JSON/.test(titre(e)),'archives'],[e=>e.dataset&&e.dataset.k==='preuves','archives']/* V39.7.0 : coffre de preuves (V40 E1) */,[e=>/^Archive PDF/.test(titre(e)),'archives']],
      /* cartes à remonter sous l'en-tête (ajoutées en tête par leur module, avant le titre de l'écran) */
      apres:[e=>e.dataset&&e.dataset.k==='apparence'/* V39.5.1 : couleurs et thème, en premier */,e=>e.dataset&&e.dataset.k==='reglages-bulletin',e=>/^Identité & contrat/.test(titre(e)),e=>/^Tarifs$/.test(titre(e)),e=>e.dataset&&e.dataset.k==='texte-taille']}
  };

  function etats(){return safe(()=>JSON.parse(localStorage.getItem(CLE)||'{}'),{})||{}}
  function retenir(cle,o){const e=etats();e[cle]=!!o;safe(()=>localStorage.setItem(CLE,JSON.stringify(e)))}

  function groupe(sec,ecran,g){
    let d=sec.querySelector(':scope > details[data-groupe="'+g.id+'"]');
    if(d)return d;
    d=document.createElement('details');d.className='mh39-g';d.setAttribute('data-groupe',g.id);d.setAttribute('data-k','groupe-'+g.id);
    const ouvert=etats()[ecran+'.'+g.id];if(ouvert)d.open=true;
    d.innerHTML='<summary><b>'+g.titre+'</b><small>'+g.sous+'</small></summary><div class="mh39-gc"></div>';
    d.addEventListener('toggle',()=>{if(!d.__auto)retenir(ecran+'.'+g.id,d.open);d.__auto=false});
    sec.appendChild(d);return d;
  }
  let enCours=false;
  function ranger(ecran){
    const sec=document.getElementById('s-'+ecran),P=PLANS[ecran];if(!sec||!P||enCours)return;
    enCours=true;
    try{
      const G={};P.groupes.forEach(g=>{G[g.id]=groupe(sec,ecran,g)});
      [...sec.children].forEach(e=>{
        if(e.tagName==='DETAILS'&&e.dataset.groupe)return;
        const r=P.regles.find(([t])=>safe(()=>t(e),false));
        if(r){const c=G[r[1]].querySelector('.mh39-gc');if(e.parentNode!==c)c.appendChild(e)}
      });
      /* ordre des cartes dans chaque groupe : celui des règles (stable d'un rendu à l'autre) */
      P.groupes.forEach(g=>{const c=G[g.id].querySelector('.mh39-gc'),k=[...c.children];
        const voulu=k.slice().sort((a,b)=>P.regles.findIndex(([t])=>safe(()=>t(a),false))-P.regles.findIndex(([t])=>safe(()=>t(b),false)));
        if(voulu.some((x,i)=>x!==k[i]))voulu.forEach(x=>c.appendChild(x));
        G[g.id].hidden=!c.children.length});
      /* groupes toujours en fin d'écran, dans leur ordre */
      /* déplacer seulement si besoin : chaque déplacement réveille l'observateur, qui rappelle ranger() */
      const fin=[...sec.children].slice(-P.groupes.length);
      if(P.groupes.some((g,i)=>fin[i]!==G[g.id]))P.groupes.forEach(g=>sec.appendChild(G[g.id]));
      /* Réglages : l'en-tête de l'écran d'abord, puis l'essentiel, puis les cartes ajoutées par les modules (sauvegarde…) */
      if(P.apres){const hero=sec.querySelector(':scope > .mh-page-hero');
        if(hero&&sec.firstElementChild!==hero){sec.insertBefore(hero,sec.firstChild)}
        if(hero){let pos=hero;const rang=e=>P.apres.findIndex(t=>safe(()=>t(e),false));
          [...sec.children].filter(e=>rang(e)>=0).sort((a,b)=>rang(a)-rang(b)).forEach(e=>{if(pos.nextElementSibling!==e)pos.after(e);pos=e})}}
    }finally{enCours=false}
  }

  /* un lien qui mène à une carte rangée ouvre son groupe (sans changer le choix retenu) */
  if(root.Element&&root.Element.prototype&&!root.Element.prototype.scrollIntoView.__mh39g){
    const o=root.Element.prototype.scrollIntoView;
    const w=function(){try{const d=this.closest&&this.closest('details.mh39-g');if(d&&!d.open){d.__auto=true;d.open=true}}catch(e){}return o.apply(this,arguments)};
    w.__mh39g=true;w.__mh38h=o.__mh38h;root.Element.prototype.scrollIntoView=w;
  }

  function css(){if(document.getElementById('mh39gCss'))return;const s=document.createElement('style');s.id='mh39gCss';s.textContent=
    '.mh39-g{margin:12px 0 0;border:1px solid var(--line);border-radius:16px;background:var(--card)}'+
    '.mh39-g>summary{cursor:pointer;list-style:none;min-height:48px;display:flex;flex-direction:column;justify-content:center;padding:10px 40px 10px 14px;position:relative}'+
    '.mh39-g>summary::-webkit-details-marker{display:none}.mh39-g>summary b{font-size:15px}.mh39-g>summary small{color:var(--dim);font-size:12px;font-weight:500}'+
    '.mh39-g>summary::after{content:"▾";position:absolute;right:16px;top:50%;transform:translateY(-50%);color:var(--dim)}.mh39-g[open]>summary::after{content:"▴"}'+
    ':root:not(#_) body details.mh39-g{padding:0!important}.mh39-g .mh39-gc{padding:0 0 4px}'+
    /* une carte rangée garde toute la largeur du groupe (le thème M3 lui donne des marges latérales en !important) */
    ':root:not(#_) body .mh39-g .mh39-gc>.card,:root:not(#_) body .mh39-g .mh39-gc>section,:root:not(#_) body .mh39-g .mh39-gc>div{margin-left:0!important;margin-right:0!important;max-width:none!important}';
    document.head.appendChild(s)}

  if(root.document&&root.document.addEventListener){
    const prevus={};
    const planifier=ecran=>{if(prevus[ecran])return;prevus[ecran]=setTimeout(()=>{prevus[ecran]=0;ranger(ecran)},0)};
    const boot=()=>{css();Object.keys(PLANS).forEach(ecran=>{const sec=document.getElementById('s-'+ecran);if(!sec)return;ranger(ecran);
      if(typeof MutationObserver==='function')new MutationObserver(()=>{if(!enCours)planifier(ecran)}).observe(sec,{childList:true})})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
  }
  root.MHRangement={version:V,PLANS,ranger,etats};
})(typeof window!=='undefined'?window:globalThis);
