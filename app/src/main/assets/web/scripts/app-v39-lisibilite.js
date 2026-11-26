/*
 * MesHeures V39.0.0 : lisibilité.
 *  - Lexique : bouton « ? » dans l'en-tête, explique en une phrase chaque abréviation affichée (TTE, HS, IDAJ, IR, IRU,
 *    RC, ROMI1…). Fenêtre MHDialogue (Retour Android et Échap ferment). Montants des repas lus dans les Réglages.
 *  - Texte plus grand (Réglages) : normal, plus grand, très grand (100, 115, 130 %). Appliqué par Android au WebView
 *    (WebSettings.setTextZoom), en plus de la taille de police du système, et retenu au prochain démarrage.
 *    Hors de l'application Android (navigateur), la carte n'apparaît pas : le zoom du navigateur fait la même chose.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const eur=v=>Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';

  function termes(){
    const s=safe(()=>DB.s,{})||{},ir=Number(s.ir)>0?' ('+eur(s.ir)+')':'',iru=Number(s.iru)>0?' ('+eur(s.iru)+')':'';
    return [
      ['Amplitude','de la prise de service à la fin de service, pauses comprises.'],
      ['TTE','temps de travail effectif : l’amplitude moins les pauses déduites. C’est lui qui compte pour les heures supplémentaires.'],
      ['Quatorzaine','période de deux semaines sur laquelle les heures supplémentaires sont calculées.'],
      ['Relevé','période de paie : deux quatorzaines, contrôlées avec le bulletin du mois.'],
      ['HS 25 % / HS 50 %','heures supplémentaires majorées de 25 % puis de 50 % au-delà du plafond.'],
      ['IDAJ','indemnité de dépassement d’amplitude journalière.'],
      ['IR','indemnité de repas, repas pris hors du bureau'+ir+'. Une partie est exonérée, le reste est imposable.'],
      ['IRU','indemnité de repas unique, repas pris au bureau'+iru+'.'],
      ['Habillage','temps d’habillage et de déshabillage payé chaque jour travaillé.'],
      ['RC','repos compensateur : heures de repos acquises, à prendre.'],
      ['CP','congés payés.'],
      ['ROMI1','relevé des heures établi par l’employeur, comparé à tes saisies.'],
      ['Brut / Net','le brut avant cotisations ; le net estimé applique le coefficient brut → net des Réglages.']];
  }
  function lexique(){
    const msg=termes().map(([t,d])=>t+' : '+d).join('\n\n');
    const D=root.MHDialogue;return D?D.info({titre:'Lexique',message:msg,bouton:'Fermer'}):Promise.resolve(root.alert('Lexique\n\n'+msg));
  }
  function bouton(){
    const h=document.querySelector('header h1');if(!h||document.getElementById('mh39Lexique'))return;
    const b=document.createElement('button');b.type='button';b.id='mh39Lexique';b.className='mh39-aide';b.textContent='?';
    b.setAttribute('aria-label','Lexique : abréviations expliquées');b.title='Lexique';b.onclick=()=>lexique();
    h.appendChild(b);
  }

  /* ---------- texte plus grand ---------- */
  const A=()=>root.MesHeuresAndroid;
  const dispo=()=>safe(()=>typeof A().texteTailleRegler==='function'&&typeof A().texteTaille==='function',false);
  const CHOIX=[[100,'Normal'],[115,'Plus grand'],[130,'Très grand']];
  function taille(){return dispo()?(safe(()=>Number(A().texteTaille()),100)||100):100}
  function regler(c){if(!dispo())return false;c=CHOIX.some(x=>x[0]===c)?c:100;safe(()=>A().texteTailleRegler(c));rendreTexte();return true}
  function htmlTexte(){
    const t=taille();
    return '<div class="card mh39t" data-k="texte-taille"><h2>🔠 Taille du texte</h2><p class="mut">S’ajoute à la taille de police d’Android.</p><div class="mh39t-b" role="group" aria-label="Taille du texte">'+
      CHOIX.map(([v,l])=>'<button type="button" class="'+(v===t?'p':'g')+'" data-v="'+v+'" aria-pressed="'+(v===t)+'" onclick="MHLisibilite.regler('+v+')" style="font-size:'+Math.round(14*v/100)+'px">'+l+'</button>').join('')+'</div></div>';
  }
  function rendreTexte(){
    const sec=document.getElementById('s-reg');if(!sec||!dispo())return;
    const ancien=sec.querySelector('[data-k="texte-taille"]'),t=document.createElement('div');t.innerHTML=htmlTexte();
    if(ancien){if(ancien.innerHTML!==t.firstChild.innerHTML)ancien.innerHTML=t.firstChild.innerHTML}else sec.insertBefore(t.firstChild,sec.firstChild);
  }
  function css(){if(document.getElementById('mh39lCss'))return;const s=document.createElement('style');s.id='mh39lCss';s.textContent=
    'header h1 .mh39-aide{margin-left:auto;min-width:44px;min-height:44px;width:44px;height:44px;padding:0;border-radius:22px;font-size:20px;font-weight:700;'+
    'background:transparent;border:1.5px solid var(--line);color:inherit;display:inline-flex;align-items:center;justify-content:center;flex:none}'+
    '.mh39t .mh39t-b{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.mh39t .mh39t-b button{min-height:48px;margin:0;white-space:normal;line-height:1.15;padding:6px}';
    document.head.appendChild(s)}

  if(root.document&&root.document.addEventListener){
    const boot=()=>{css();bouton();rendreTexte();const sec=document.getElementById('s-reg');
      if(sec&&typeof MutationObserver==='function')new MutationObserver(()=>{if(dispo()&&!sec.querySelector('[data-k="texte-taille"]'))rendreTexte()}).observe(sec,{childList:true})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
  }
  root.MHLisibilite={version:V,termes,lexique,taille,regler,dispo};
})(typeof window!=='undefined'?window:globalThis);
