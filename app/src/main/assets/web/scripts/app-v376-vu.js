/*
 * MesHeures V37.6.0-F : anomalies « Vu, rien à traiter ».
 *
 * Registre unique, partagé par tous les écrans qui affichent des anomalies : Smart Control (Accueil, Intelligence,
 * Prochaine action), Paie (anomalies de la période), Audit, pastille d'en-tête, Assistant Paie, Dossier.
 * Une anomalie vue une fois est retirée des compteurs partout. Elle n'est jamais effacée :
 *  - elle reste consultable (partie « Vues, rien à traiter ») et peut être rétablie ;
 *  - le Dossier et ses exports la gardent, avec la mention « vue le …, sans action » ;
 *  - le score du Smart Control ne change pas (ignorer ne rend pas la journée conforme).
 * Si les données dont elle dépend changent (heures, pauses, type de la journée…), l'empreinte ne correspond plus :
 * l'anomalie revient d'elle-même. L'entrée est conservée (rien n'est écrit pendant un affichage).
 *
 * Identifiant = famille + date : le même fait signalé par deux moteurs (Smart Control et alertes de période) a le même
 * identifiant (exemple : « PAUSE|2026-10-13 », « SEMAINE|2026-10-05 »). Familles = codes du Smart Control.
 *
 * Données : DB.vus = { id : { code, key, empreinte, le, motif } }. Enregistré avec les données (save) et inclus
 * dans les sauvegardes (copie complète de DB). Aucune migration : DB.vus absent = aucune anomalie vue.
 * Aucun calcul de TTE, d'amplitude ni de paie n'est modifié.
 */
(function(root){
  'use strict';
  const V='37.6.0-F';
  const ISO=/^\d{4}-\d{2}-\d{2}$/;

  /* Message (alertes de période app-core, mhLegalAudit, moteur de journée) → famille du Smart Control */
  const FAMILLES=[
    [/^Horaires incomplets/,'HORAIRES'],
    [/sans pause|^Pause minimale de 20 min/,'PAUSE'],
    [/^Amplitude/,'AMPLITUDE'],
    [/^TTE > /,'TTE'],
    [/^Pause .*(invalide|hors du service)|^Pauses qui se chevauchent/,'SAISIE'],
    [/^Repas déclaré/,'REPAS'],
    [/^Jour férié travaillé/,'FERIE'],
    [/^Repos quotidien/,'REPOS'],
    [/^Semaine/,'SEMAINE'],
    [/^Moyenne > 46/,'MOYENNE']
  ];
  const TITRES={HORAIRES:'Horaires incomplets',AMPLITUDE:'Amplitude',TTE:'Temps de travail effectif',PAUSE:'Pause insuffisante',
    SAISIE:'Saisie des pauses',REPAS:'Repas hors plage',FERIE:'Jour férié',MOTEUR:'Contrôle du moteur',REPOS:'Repos entre deux services',
    SEMAINE:'Durée hebdomadaire',MOYENNE:'Moyenne sur 12 semaines',NUIT_PAUSE:'Pause de nuit',ROMI_TTE:'TTE ROMI1 / MesHeures'};
  function famille(m){m=String(m||'');for(const [rx,f] of FAMILLES)if(rx.test(m))return f;return 'MOTEUR'}

  const db=()=>{try{return typeof DB!=='undefined'&&DB&&typeof DB==='object'?DB:null}catch(e){return null}};
  const addJ=(k,n)=>{const d=new Date(k+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  const lundi=k=>{const d=new Date(k+'T12:00:00'),j=(d.getDay()+6)%7;return addJ(k,-j)};

  /* Journées dont dépend une anomalie */
  function etendue(code,key){
    if(!ISO.test(String(key||'')))return [];
    const serie=(a,n)=>Array.from({length:n},(_,i)=>addJ(a,i));
    if(code==='REPOS')return [addJ(key,-1),key];
    if(code==='SEMAINE')return serie(lundi(key),7);
    if(code==='MOYENNE')return serie(addJ(lundi(key),-77),161);   /* 12 semaines avant et après la semaine citée */
    if(code==='ROMI_TTE')return [];
    return [key];
  }
  /* Contenu d'une journée qui compte pour les contrôles (la note, la programmation et l'état du compteur n'y sont pas) */
  const HORS=new Set(['note','prog','running','startEpoch']);
  function stable(v){
    if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
    if(v&&typeof v==='object')return '{'+Object.keys(v).filter(k=>!HORS.has(k)&&k.charAt(0)!=='_').sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
    return JSON.stringify(v===undefined?null:v);
  }
  function fnv(s){let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return h.toString(16).padStart(8,'0')}
  function empreinte(code,key,contexte){
    const D=db(),days=D&&D.days||{};
    return fnv(etendue(code,key).map(k=>k+'='+stable(days[k]||null)).join(';')+'#'+String(contexte==null?'':contexte));
  }

  function idDe(code,key){return String(code)+'|'+String(key)}
  /* Anomalie d'une liste de période ({k, lvl, m}) → identifiant commun */
  function idAlerte(a){return idDe(famille(a&&a.m),a&&a.k)}
  const decoupe=id=>{const i=String(id).indexOf('|');return [String(id).slice(0,i),String(id).slice(i+1)]};

  function registre(){const D=db();return D&&D.vus&&typeof D.vus==='object'?D.vus:{}}
  /* Entrée valide (vue et données inchangées), sinon null */
  function vu(id,contexte){
    const e=registre()[id];if(!e)return null;
    const [code,key]=decoupe(id);
    return e.empreinte===empreinte(code,key,contexte)?e:null;
  }
  const vuAlerte=a=>vu(idAlerte(a));
  function partager(liste,idf){const actives=[],vues=[];(liste||[]).forEach(a=>{(vu(idf?idf(a):idAlerte(a))?vues:actives).push(a)});return {actives,vues}}

  function enregistrer(raison){try{if(typeof save==='function')save()}catch(e){console.warn('MesHeures anomalies vues',e)}
    try{if(typeof mhRefresh==='function')mhRefresh(raison)}catch(e){}}
  function ignorer(id,motif,contexte){
    const D=db();if(!D||!id||String(id).indexOf('|')<1)return false;
    const [code,key]=decoupe(id);
    if(!D.vus||typeof D.vus!=='object')D.vus={};
    D.vus[id]={code,key,empreinte:empreinte(code,key,contexte),le:new Date().toISOString(),motif:String(motif||'').trim().slice(0,200)};
    enregistrer('anomalie-vue');return true;
  }
  /* Plusieurs anomalies d'un coup (« Tout vu ») : un seul enregistrement, un seul rafraîchissement. items = [{id, contexte}] */
  function ignorerTout(items,motif){
    const D=db();if(!D)return 0;const le=new Date().toISOString(),m=String(motif||'').trim().slice(0,200);let n=0;
    (items||[]).forEach(x=>{const id=x&&x.id;if(!id||String(id).indexOf('|')<1)return;const [code,key]=decoupe(id);
      if(!D.vus||typeof D.vus!=='object')D.vus={};D.vus[id]={code,key,empreinte:empreinte(code,key,x.contexte),le,motif:m};n++});
    if(n)enregistrer('anomalies-vues');return n;
  }
  function retablir(id){const D=db();if(!D||!D.vus||!D.vus[id])return false;delete D.vus[id];enregistrer('anomalie-retablie');return true}

  const jjmm=iso=>{const s=String(iso||'');return s.length>=10?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):''};
  const dateCle=k=>ISO.test(String(k))?String(k).slice(8)+'/'+String(k).slice(5,7):String(k||'');
  /* Mention reprise dans le Dossier et les exports */
  function mention(e){return e?'vue le '+jjmm(e.le)+', sans action'+(e.motif?' : '+e.motif:''):''}

  /* Interface : confirmation avec motif facultatif (fenêtre intégrée, repli natif) */
  /* Contexte (ROMI1 : résultat chiffré) mémorisé à l'affichage du bouton, repris au moment de la confirmation */
  const CTX=new Map();
  async function demander(id,contexte){
    if(contexte===undefined)contexte=CTX.get(id);
    const [code,key]=decoupe(id);
    const message='L’anomalie « '+(TITRES[code]||code)+' » du '+dateCle(key)+' ne sera plus comptée dans les alertes. Elle reste dans le Dossier, avec cette mention. Elle reviendra si la journée est modifiée. Le score du Smart Control ne change pas.';
    let motif='';
    try{
      if(root.MHDialogue&&typeof root.MHDialogue.saisir==='function'){
        motif=await root.MHDialogue.saisir({titre:'Vu, rien à traiter',message,libelle:'Motif (facultatif)',placeholder:'Exemple : repas pris sur la route',facultatif:true,focusChamp:false,action:'Ne plus signaler',annuler:'Annuler'});
        if(motif===null)return false;
      }else if(typeof root.prompt==='function'){motif=root.prompt(message+'\n\nMotif (facultatif) :','');if(motif===null)return false}
    }catch(e){return false}
    return ignorer(id,motif,contexte);
  }

  /* « Tout vu » : lot mémorisé à l'affichage du bouton (nom → anomalies affichées), confirmé avec un motif facultatif commun */
  const LOTS=new Map();
  async function demanderTout(nom){
    const lot=LOTS.get(nom)||{items:[]},items=lot.items||[];if(!items.length)return false;
    const n=items.length,pl=n>1?'s':'';
    /* V37.7-J : l'Audit (liste « Anomalies critiques ») peut tout marquer d'un coup, critiques comprises ; ailleurs, seulement les points à vérifier */
    const quoi=lot.critiques?n+' anomalie'+pl+' de l’Audit, critiques comprises, ne seront plus comptées dans les alertes. ':
      n+' anomalie'+pl+' « à vérifier » ne seront plus comptées dans les alertes. Les critiques ne sont pas concernées. ';
    const message=quoi+'Elles restent dans le Dossier, avec cette mention, et chacune reviendra si sa journée est modifiée. Le score du Smart Control ne change pas.';
    let motif='';
    try{
      if(root.MHDialogue&&typeof root.MHDialogue.saisir==='function'){
        motif=await root.MHDialogue.saisir({titre:'Tout marquer vu',message,libelle:'Motif commun (facultatif)',placeholder:'Exemple : semaine chargée, vu avec le chef',facultatif:true,focusChamp:false,action:'Ne plus signaler ('+items.length+')',annuler:'Annuler'});
        if(motif===null)return false;
      }else if(typeof root.confirm==='function'){if(!root.confirm(message))return false}
    }catch(e){return false}
    return ignorerTout(items,motif)>0;
  }
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const appel=(f,id)=>'MHVu.'+f+'(\''+esc(String(id).replace(/[\\']/g,''))+'\')';
  /* court : listes compactes (Paie, Audit), bouton « ✓ Vu » sur la même ligne que l'anomalie */
  function bouton(id,contexte,court){if(contexte!==undefined)CTX.set(id,contexte);styler();
    return '<button class="mh31-mini mh376-vu'+(court?' mh376-court':'')+'" data-vu="'+esc(id)+'" aria-label="Vu, rien à traiter" title="Vu, rien à traiter" onclick="'+appel('demander',id)+'">'+(court?'✓ Vu':'✓ Vu, rien à traiter')+'</button>'}
  /* Ligne compacte : texte de l'anomalie à gauche, bouton à droite */
  function ligne(classe,html,id){return '<div class="al '+classe+' mh376-ligne"><span>'+html+'</span>'+bouton(id,undefined,true)+'</div>'}
  function styler(){
    try{const d=root.document;if(!d||!d.head||d.getElementById('mh376VuCss'))return;const s=d.createElement('style');s.id='mh376VuCss';
      s.textContent='.mh376-ligne{display:flex;align-items:center;gap:8px}.mh376-ligne>span{flex:1;min-width:0}'+
        'button.mh376-vu.mh376-court{flex:none;width:auto;margin:0;padding:4px 10px;font-size:11px;white-space:nowrap}'+
        'button.mh376-tout{width:auto;margin:4px 0 6px;padding:6px 12px;font-size:12px}'+
        '.mh376-vus{margin-top:6px}.mh376-vus summary{cursor:pointer;font-size:12px;opacity:.85;padding:8px 0}.mh376-vue button{margin-top:4px;width:auto}';
      d.head.appendChild(s)}catch(e){}
  }
  /* options : {critiques:true} quand le lot peut contenir des critiques (Audit) */
  function boutonTout(nom,items,libelle,options){
    items=(items||[]).filter(x=>x&&x.id);if(items.length<2)return '';LOTS.set(nom,{items,critiques:!!(options&&options.critiques)});styler();
    return '<button class="mh31-mini mh376-tout" data-tout="'+esc(nom)+'" onclick="'+appel('demanderTout',nom)+'">'+esc(libelle||('✓ Tout vu ('+items.length+')'))+'</button>'}
  function boutonRetablir(id){return '<button class="mh31-mini mh376-retablir" data-retablir="'+esc(id)+'" onclick="'+appel('retablir',id)+'">↺ Rétablir</button>'}
  /* Partie repliée des anomalies vues : lignes = [{id, libelle, texte}].
     V37.7-K : max = nombre de lignes affichées ; le titre donne toujours le total réel. */
  function section(lignes,max){
    if(!lignes||!lignes.length)return '';styler();
    const total=lignes.length,reste=(max>0&&total>max)?total-max:0;if(reste)lignes=lignes.slice(0,max);
    return '<details class="mh376-vus" data-k="vues"><summary>Vues, rien à traiter ('+total+')</summary>'+
      lignes.map(l=>{const e=registre()[l.id];return '<div class="al i mh376-vue" data-id="'+esc(l.id)+'"><b>'+esc(l.libelle)+'</b> · '+esc(l.texte)+
        '<small style="display:block;opacity:.8">'+esc(mention(e))+'</small>'+boutonRetablir(l.id)+'</div>'}).join('')+
      (reste?'<div class="mut mh376-reste">… et '+reste+' autre'+(reste>1?'s':'')+' anomalie'+(reste>1?'s':'')+' vue'+(reste>1?'s':'')+'</div>':'')+'</details>';
  }

  root.MHVu={version:V,famille,idDe,idAlerte,empreinte,vu,vuAlerte,partager,ignorer,ignorerTout,retablir,demander,demanderTout,boutonTout,mention,bouton,boutonRetablir,ligne,section,TITRES};
})(typeof window!=='undefined'?window:globalThis);
