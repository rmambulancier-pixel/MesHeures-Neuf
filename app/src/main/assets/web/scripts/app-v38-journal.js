/*
 * MesHeures V38.0.0 : journal des incidents (fichier de diagnostic). Chargé en premier, dans <head>, pour tout voir :
 *  - erreurs JavaScript (window « error ») et promesses rejetées sans traitement ;
 *  - console.error et console.warn de l'application (blocs « momentanément indisponibles », lectures de PDF, widget…) ;
 *  - signalements écrits par l'utilisateur (« Signaler un problème »), datés ;
 *  - écran affiché au moment de l'incident.
 * 200 entrées au plus (les plus anciennes partent), dans l'appareil seulement (localStorage mh38_journal). Un même
 * incident répété est compté au lieu d'être réécrit. Rien n'est envoyé : le journal sort seulement dans le rapport que
 * l'utilisateur exporte lui-même (app-v38-diagnostic.js).
 */
(function(root){
  'use strict';
  const CLE='mh38_journal',MAX=200,TXT=600;
  let ecriture=false;
  const ecran=()=>{try{const s=document.querySelector('section.on');return s&&s.id||''}catch(e){return ''}};
  const texte=v=>{try{
    if(v instanceof Error)return (v.name||'Error')+': '+v.message+(v.stack?'\n'+String(v.stack).split('\n').slice(1,4).join('\n'):'');
    if(typeof v==='string')return v;return JSON.stringify(v)}catch(e){return String(v)}};
  function lire(){try{const a=JSON.parse(localStorage.getItem(CLE)||'[]');return Array.isArray(a)?a:[]}catch(e){return []}}
  function ajouter(niveau,source,message,detail){
    if(ecriture)return;ecriture=true;   /* une erreur pendant l'écriture ne doit pas boucler */
    try{
      const m=String(message||'').slice(0,TXT),d=detail?String(detail).slice(0,TXT):'',j=lire(),dernier=j[j.length-1];
      if(dernier&&dernier.niveau===niveau&&dernier.source===source&&dernier.message===m){dernier.n=(dernier.n||1)+1;dernier.dernier=Date.now()}
      else j.push({t:Date.now(),niveau,source,message:m,detail:d,ecran:ecran(),n:1});
      while(j.length>MAX)j.shift();
      localStorage.setItem(CLE,JSON.stringify(j));
    }catch(e){/* stockage plein ou indisponible : le journal est perdu, l'application continue */}
    finally{ecriture=false}
  }
  function vider(){try{localStorage.removeItem(CLE)}catch(e){}}
  function signaler(t){const s=String(t||'').trim();if(!s)return false;ajouter('signalement','utilisateur',s,'');return true}

  root.addEventListener&&root.addEventListener('error',e=>{
    if(e&&e.target&&e.target!==root&&e.target.tagName){ajouter('erreur','ressource','Ressource non chargée : '+(e.target.src||e.target.href||e.target.tagName));return}
    ajouter('erreur','javascript',e&&e.message||'erreur',[e&&e.filename?String(e.filename).replace(/^.*\/(scripts|web)\//,''):'',e&&e.lineno?'ligne '+e.lineno+':'+(e.colno||0):'',e&&e.error?texte(e.error):''].filter(Boolean).join(' · '));
  },true);
  root.addEventListener&&root.addEventListener('unhandledrejection',e=>ajouter('erreur','promesse',texte(e&&e.reason),''));
  if(root.console){
    ['error','warn'].forEach(n=>{const o=root.console[n];if(typeof o!=='function'||o.__mh38j)return;
      const w=function(){try{const a=[...arguments];ajouter(n==='error'?'erreur':'alerte','console',a.map(texte).join(' '),'')}catch(e){}return o.apply(this,arguments)};
      w.__mh38j=true;root.console[n]=w});
  }
  root.MHJournal={version:'1.0.0',MAX,lire,ajouter,vider,signaler};
})(typeof window!=='undefined'?window:globalThis);
