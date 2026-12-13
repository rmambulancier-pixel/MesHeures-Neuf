/*
 * MesHeures V39.4.0 : gestes.
 *  - Glisser horizontalement passe à l'onglet voisin : Accueil, Saisie, Planning, Paie, Analyse (ordre de la barre du bas).
 *    Pas de glissement d'onglet depuis un champ, une zone qui défile horizontalement, un graphique, une fenêtre ouverte, ni
 *    depuis la barre de date (‹ ›) de Saisie et de Planning, où le glissement change toujours de jour ou de mois.
 *    Les bords de l'écran restent aux gestes du système (Retour).
 *  - Geste Retour d'Android (LegacyWebViewActivity + SortieConfirmee) : hors de l'Accueil, écran précédent ; sur l'Accueil,
 *    avis « Glisse encore pour quitter » ; deuxième geste dans les 2,5 s : fermeture.
 * Navigation seule : aucune donnée lue ni écrite.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const ORDRE=['home','jour','mois','paie','analyse'];
  const SEUIL=70,BORD=42,DUREE_MAX=800;
  const BLOQUANTS='input,textarea,select,[contenteditable="true"],canvas,.mh30-bars,.nav,.mhdlg-fond,[role="dialog"],[data-no-swipe]';

  function ongletCourant(){const t=root.curTab||'home';return t==='prevu'?'mois':t}
  function voisin(t,sens){const i=ORDRE.indexOf(t);if(i<0)return null;const j=i+sens;return j>=0&&j<ORDRE.length?ORDRE[j]:null}
  /* sens du glissement : 1 = onglet suivant (vers la gauche), -1 = précédent, 0 = rien */
  function decider(x0,y0,x1,y1,dt,largeur){
    if(x0<=BORD||x0>=largeur-BORD)return 0;
    const dx=x1-x0,dy=y1-y0;
    if(Math.abs(dx)<SEUIL||Math.abs(dx)<1.6*Math.abs(dy)||dt>DUREE_MAX)return 0;
    return dx<0?1:-1;
  }
  function bloque(el){
    for(let n=el;n&&n.nodeType===1&&n!==document.body;n=n.parentElement){
      if(n.matches&&n.matches(BLOQUANTS))return true;
      const cs=root.getComputedStyle?getComputedStyle(n):null;
      if(cs&&/(auto|scroll)/.test(cs.overflowX)&&n.scrollWidth>n.clientWidth+2)return true;
    }
    return false;
  }
  function fenetreOuverte(){try{return !!(root.MHDialogue&&root.MHDialogue.ouvert())}catch(e){return false}}

  function animer(sens){
    const sec=document.getElementById('s-'+(root.curTab||'home'));if(!sec)return;
    sec.classList.remove('mh394-g','mh394-d');void sec.offsetWidth;sec.classList.add(sens>0?'mh394-g':'mh394-d');
    setTimeout(()=>sec.classList.remove('mh394-g','mh394-d'),320);
  }
  function aller(sens){
    const t=voisin(ongletCourant(),sens);
    if(!t||typeof root.tab!=='function')return false;
    root.tab(t);animer(sens);return true;
  }

  /* appelé par Android au geste Retour, hors de l'Accueil */
  function retour(){
    if(fenetreOuverte())return false;
    if((root.curTab||'home')==='home')return false;
    try{if(root.MH30&&root.MH30.goBack&&root.MH30.goBack())return true}catch(e){}
    if(typeof root.tab==='function'){root.tab('home');return true}
    return false;
  }
  /* appelé par Android au premier geste Retour sur l'Accueil */
  function avisQuitter(){
    let a=document.getElementById('mh394Avis');
    if(!a){a=document.createElement('div');a.id='mh394Avis';a.setAttribute('role','status');a.setAttribute('aria-live','polite');document.body.appendChild(a)}
    a.textContent='Glisse encore pour quitter MesHeures';
    a.classList.add('on');clearTimeout(a._t);a._t=setTimeout(()=>a.classList.remove('on'),2500);
    return true;
  }

  function css(){if(document.getElementById('mh394Css'))return;const s=document.createElement('style');s.id='mh394Css';s.textContent=
    '@keyframes mh394g{from{transform:translateX(28px);opacity:.4}to{transform:none;opacity:1}}'+
    '@keyframes mh394d{from{transform:translateX(-28px);opacity:.4}to{transform:none;opacity:1}}'+
    '.mh394-g{animation:mh394g .26s cubic-bezier(.2,0,0,1)}.mh394-d{animation:mh394d .26s cubic-bezier(.2,0,0,1)}'+
    '@media (prefers-reduced-motion:reduce){.mh394-g,.mh394-d{animation:none}}'+
    '#mh394Avis{position:fixed;left:16px;right:16px;bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:9999;padding:14px 18px;border-radius:16px;'+
    'background:var(--inverse-surface,#313033);color:var(--inverse-on-surface,#f4eff4);font-size:15px;box-shadow:0 4px 12px rgba(0,0,0,.25);'+
    'opacity:0;transform:translateY(12px);pointer-events:none;transition:opacity .2s,transform .2s}#mh394Avis.on{opacity:1;transform:none}';
    document.head.appendChild(s)}

  function brancher(){
    css();
    let d=null;
    document.addEventListener('touchstart',e=>{
      const t=e.touches&&e.touches[0];
      d=(!t||e.touches.length>1||bloque(e.target)||fenetreOuverte())?null:{x:t.clientX,y:t.clientY,t:Date.now()};
    },{passive:true});
    document.addEventListener('touchmove',e=>{if(d&&e.touches&&e.touches.length>1)d=null},{passive:true});
    document.addEventListener('touchend',e=>{
      if(!d)return;const t=e.changedTouches&&e.changedTouches[0],o=d;d=null;if(!t)return;
      if(root.getSelection&&String(root.getSelection()).length)return;
      const sens=decider(o.x,o.y,t.clientX,t.clientY,Date.now()-o.t,root.innerWidth||400);
      if(sens)aller(sens);
    },{passive:true});
    document.addEventListener('touchcancel',()=>{d=null},{passive:true});
  }

  root.MHGestes={version:V,retour,avisQuitter,aller,_test:{decider,voisin,ORDRE,BLOQUANTS}};
  if(root.document&&root.document.addEventListener){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',brancher,{once:true});else brancher();
  }
})(typeof window!=='undefined'?window:globalThis);
