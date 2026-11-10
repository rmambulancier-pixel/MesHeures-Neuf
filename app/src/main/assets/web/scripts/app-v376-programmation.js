/*
 * MesHeures V37.6.0 (lot 1) — Services programmés : démarrage et arrêt automatiques.
 *
 * Stockage : DB.days[date].prog = {deb, fin|null, type:'T'|'NUIT', etat, source, creeLe, majLe, ...}, dans la journée de la date
 * de DÉBUT (un service de nuit 20:00 → 04:00 reste rattaché à son premier jour). Tant qu'elle n'est pas appliquée, une
 * programmation ne compte nulle part : cdRaw / calcPer ne lisent jamais `prog` (la journée reste un « Repos » vide).
 *
 * Rapprochement (rapprocher) : déterministe, à partir des heures PROGRAMMÉES et de l'heure actuelle ; il ne dépend d'aucune
 * exécution en arrière-plan. Ouverture tardive = même résultat qu'une exécution à l'heure.
 *   programme → (début atteint) demarre : t, deb = heure programmée, running, startEpoch
 *             → (fin aussi atteinte) cloture : fin = heure programmée
 *             → (journée réellement saisie) conflit : rien n'est écrit
 *   demarre   → (fin programmée atteinte) cloture automatique ; (arrêt manuel constaté) cloture manuelle, jamais réécrite
 *   annule    : « ne plus clôturer automatiquement » ; le service et ses heures sont conservés
 * Idempotent : un état appliqué n'est jamais rejoué. Sans fin programmée, le service reste ouvert jusqu'à l'arrêt manuel.
 * Jamais modifiés : pauses (p), panier, note, fer. Prévu (mh_planning_v372) : lecture seule.
 *
 * Déclencheurs (application ouverte) : chargement, retour au premier plan, minuterie réglée sur la prochaine échéance.
 * Application fermée ou téléphone éteint : lot 2 (alarmes Android) ; les données restent justes au prochain lancement.
 */
(function(){
  'use strict';
  const V='37.6.0';
  const ISO=/^\d{4}-\d{2}-\d{2}$/,HM=/^(\d{1,2}):(\d{2})$/;
  const TYPES={T:'Travail',NUIT:'Nuit'};
  const days=()=>(typeof DB!=='undefined'&&DB&&DB.days)?DB.days:null;
  const nowMs=()=>Date.now();
  const isoNow=()=>new Date().toISOString();
  const auj=()=>typeof today==='function'?today():new Date().toISOString().slice(0,10);
  const addJ=(k,n)=>{const d=new Date(k+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  function hm(v){const m=HM.exec(String(v==null?'':v).trim());if(!m)return null;const h=+m[1],mi=+m[2];if(h>23||mi>59)return null;return String(h).padStart(2,'0')+':'+m[2]}
  const epoch=(k,h)=>new Date(k+'T'+h+':00').getTime();
  const debMs=(k,p)=>epoch(k,p.deb);
  /* fin ≤ début : le service se termine le lendemain (rattaché à la date de début) */
  const finMs=(k,p)=>p.fin?(p.fin<=p.deb?epoch(addJ(k,1),p.fin):epoch(k,p.fin)):null;
  /* Journée « vide » (sans saisie) : absente, ou « Repos » sans horaires, pauses, note ni service en cours. Le champ prog
     n'en fait pas une saisie. Même règle que MHReelLecture / Comparaison / pilotage. */
  function vide(d){return !d||((d.t==null||d.t==='REPOS')&&!d.deb&&!d.fin&&!d.note&&!d.running&&!(Array.isArray(d.p)&&d.p.length))}
  /* V37.6.0-E : journée encore PROGRAMMABLE : Repos vide (règle vide() de la V37.6.0-D), ou Travail / Nuit sans heure réelle (ni début, ni fin, ni service en cours).
     Le parcours habituel « Travail » puis « Début » laisse le type à Travail : sans cette règle la programmation était refusée et
     l'heure tapée devenait une heure réelle, jamais démarrée. Pauses prévues et note conservées. Repos noté et absences (CP, maladie…) exclus. */
  function libre(d){return vide(d)||(!!d&&(d.t==='T'||d.t==='NUIT')&&!d.deb&&!d.fin&&!d.running)}
  function enregistrer(raison){try{if(typeof save==='function')save()}catch(e){console.warn('MesHeures programmation',e)}
    try{if(typeof mhRefresh==='function')mhRefresh(raison||'programmation')}catch(e){}}

  function programmer(k,o){
    const D=days();if(!D)return {ok:false,erreur:'Données indisponibles.'};
    if(!ISO.test(String(k||'')))return {ok:false,erreur:'Date invalide.'};
    o=o||{};const deb=hm(o.deb),fin=o.fin==null||String(o.fin).trim()===''?null:hm(o.fin),type=TYPES[o.type]?o.type:'T';
    if(!deb)return {ok:false,erreur:'Heure de début attendue au format HH:MM.'};
    if(o.fin!=null&&String(o.fin).trim()!==''&&!fin)return {ok:false,erreur:'Heure de fin attendue au format HH:MM (ou vide).'};
    if(fin&&fin===deb)return {ok:false,erreur:'La fin doit différer du début.'};
    const d=D[k],p=d&&d.prog;
    if(p&&p.etat==='demarre'){
      if(deb!==p.deb||type!==p.type)return {ok:false,erreur:'Service déjà démarré à '+p.deb+' : seul l’heure de fin programmée peut encore changer.'};
      p.fin=fin;p.majLe=isoNow();enregistrer('programmation');planifier();return {ok:true};
    }
    if(!libre(d))return {ok:false,erreur:'Journée déjà saisie : programmation impossible (corrige la journée elle-même si besoin).'};
    if(epoch(k,deb)<=nowMs())return {ok:false,erreur:'Le début programmé est déjà passé.'};
    const src=o.source&&o.source.type==='prevu'
      ?{type:'prevu',planningId:String(o.source.planningId||''),libelle:String(o.source.libelle||''),prevuType:String(o.source.prevuType||'')}
      :{type:'manuel'};
    const prog={deb,fin,type,etat:'programme',source:src,creeLe:p&&p.creeLe||isoNow(),majLe:isoNow(),jourCree:p?!!p.jourCree:!d};
    if(d)d.prog=prog;else D[k]={t:'REPOS',p:[],prog};
    enregistrer('programmation');planifier();return {ok:true};
  }

  function annuler(k){
    const D=days(),d=D&&D[k],p=d&&d.prog;if(!p)return {ok:false,erreur:'Aucune programmation sur cette journée.'};
    if(p.etat==='demarre')return {ok:false,erreur:'Service déjà démarré à '+p.deb+' : il est conservé avec ses heures. Corrige la journée explicitement si besoin, ou désactive seulement la clôture automatique.'};
    delete d.prog;
    if(p.jourCree&&vide(d))delete D[k];           /* une programmation annulée ne laisse aucune journée */
    enregistrer('programmation');planifier();return {ok:true};
  }

  function detacher(k){
    const D=days(),p=D&&D[k]&&D[k].prog;
    if(!p||p.etat!=='demarre')return {ok:false,erreur:'Aucun service démarré automatiquement sur cette journée.'};
    p.etat='annule';p.annuleLe=isoNow();enregistrer('programmation');planifier();return {ok:true};
  }

  function rapprocher(){
    const D=days(),res={demarres:[],clotures:[],conflits:[]};if(!D)return res;
    const t=nowMs();let change=false;
    Object.keys(D).filter(k=>D[k]&&D[k].prog).sort().forEach(k=>{
      const d=D[k],p=d.prog;
      if(p.etat==='programme'){
        if(!hm(p.deb)||t<debMs(k,p))return;
        if(!libre(d)){p.etat='conflit';p.conflitLe=isoNow();res.conflits.push(k);change=true;return}
        d.t=p.type;d.deb=p.deb;d.p=Array.isArray(d.p)?d.p:[];p.demarreLe=isoNow();res.demarres.push(k);change=true;
        const f=finMs(k,p);
        if(f!=null&&t>=f){d.fin=p.fin;d.running=false;d.startEpoch=0;p.etat='cloture';p.cloture='automatique';p.clotureLe=isoNow();res.clotures.push(k)}
        else{delete d.fin;d.running=true;d.startEpoch=debMs(k,p);p.etat='demarre'}
        return;
      }
      if(p.etat==='demarre'){
        if(!d.running||d.fin){p.etat='cloture';p.cloture='manuelle';p.clotureLe=isoNow();if(d.fin&&d.running){d.running=false;d.startEpoch=0}change=true;return}
        const f=finMs(k,p);
        if(f!=null&&t>=f){d.fin=p.fin;d.running=false;d.startEpoch=0;p.etat='cloture';p.cloture='automatique';p.clotureLe=isoNow();res.clotures.push(k);change=true}
      }
    });
    if(change)enregistrer('programmation');
    return res;
  }

  function etat(k){const D=days(),d=D&&D[k],p=d&&d.prog;
    return {statut:p?p.etat:'aucune',prog:p||null,conflit:!!(p&&p.etat==='programme'&&!libre(d))}}

  /* V37.6.0-E : saisie HABITUELLE de la journée (champs Début / Fin, app-ui.js setD). Renvoie true si la valeur a été prise en charge
     comme programmation (la journée réelle n'est alors pas modifiée), false pour laisser la saisie normale s'appliquer.
       - Début à venir sur une journée programmable : programme le démarrage (ou le déplace) ; Début effacé : annule.
       - Début déjà passé : saisie réelle normale (une programmation non démarrée est retirée).
       - Fin sur un service programmé, ou sur un service démarré automatiquement quand cette fin est à venir : clôture programmée.
       - Fin passée sur un service en cours : arrêt manuel normal. Service démarré : le début n'est jamais réécrit. */
  function saisie(k,champ,valeur){
    const D=days();if(!D||!ISO.test(String(k||'')))return false;
    const d=D[k],p=d&&d.prog,v=String(valeur==null?'':valeur).trim(),h=v?hm(v):null;
    if(champ==='deb'){
      if(p&&p.etat==='demarre')return false;
      if(p&&p.etat==='programme'){
        if(!v){annuler(k);return true}
        if(!h)return false;
        if(epoch(k,h)>nowMs())return programmer(k,{deb:h,fin:p.fin,type:p.type,source:p.source}).ok;
        annuler(k);return false;
      }
      if(!v||!h||!libre(d)||epoch(k,h)<=nowMs())return false;
      return programmer(k,{deb:h,fin:null,type:d&&d.t==='NUIT'?'NUIT':'T',source:{type:'manuel'}}).ok;
    }
    if(champ==='fin'&&p){
      if(v&&!h)return false;
      if(p.etat==='programme')return programmer(k,{deb:p.deb,fin:h,type:p.type,source:p.source}).ok;
      if(p.etat==='demarre'&&d.running&&!d.fin){
        if(!h)return programmer(k,{deb:p.deb,fin:null,type:p.type}).ok;
        if(finMs(k,{deb:p.deb,fin:h})>nowMs())return programmer(k,{deb:p.deb,fin:h,type:p.type}).ok;
      }
      return false;
    }
    if(champ==='t'&&p&&p.etat==='programme'&&(v==='T'||v==='NUIT')){p.type=v;p.majLe=isoNow();return false}
    return false;
  }

  /* Pour le pilotage : service programmé non encore appliqué (durée effective inconnue : l'amplitude n'est pas du TTE). */
  function service(k){const D=days(),d=D&&D[k],p=d&&d.prog;
    if(!p||p.etat!=='programme'||!libre(d))return null;
    return {src:'programme',k,tte:0,deb:p.deb,fin:p.fin||null,type:p.type,libelle:libelleSource(p)||TYPES[p.type]}}

  function prochaineEcheance(){
    const D=days();if(!D)return null;let best=null;
    Object.keys(D).forEach(k=>{const p=D[k]&&D[k].prog;if(!p)return;
      let e=null;if(p.etat==='programme'&&hm(p.deb))e=debMs(k,p);else if(p.etat==='demarre')e=finMs(k,p);
      if(e!=null&&(best==null||e<best))best=e});
    return best;
  }

  /* V37.9.1-E : libellé d'un service repris du Prévu = libellé actuel de sa règle de planning (même type), et non celui
     recopié le jour de la programmation : une programmation faite avant 37.9.1-D garde « Condo m » dans source.libelle
     (notification « Condo m démarré à 08:00 », capture du 07/11) ; elle s'affiche « Condom ». Donnée enregistrée inchangée. */
  function libelleSource(p){
    const s=p&&p.source;if(!s)return '';
    if(s.type==='prevu'&&s.prevuType){try{const P=window.MHPlanning,r=P&&P.DICT_V1&&(P.DICT_V1.regles||[]).filter(x=>x.type===s.prevuType);
      if(r&&r.length===1&&!r[0].dureeDuLibelle)return r[0].libelle}catch(e){}}
    return String(s.libelle||'');
  }

  /* Lot 2 : synchronisation vers la couche Android (alarmes exactes, notification chronomètre, redémarrage du téléphone).
   * Android ne calcule rien de métier : il reçoit seulement des échéances (une ligne par service : clé|début ms|fin ms ou 0|état|libellé)
   * et affiche une notification. La journée réelle est toujours écrite par rapprocher(), au premier contact de l'application avec l'horloge. */
  const pont=()=>{try{const b=window.MesHeuresAndroid;return b&&typeof b.programmationSync==='function'?b:null}catch(e){return null}};
  function lignesAndroid(){
    const D=days();if(!D)return '';const out=[];
    Object.keys(D).sort().forEach(k=>{const d=D[k],p=d&&d.prog;if(!p||!hm(p.deb))return;
      const lib=String(libelleSource(p)||TYPES[p.type]||'Service').replace(/[|\r\n]/g,' ').slice(0,60);
      if(p.etat==='programme'&&libre(d))out.push([k,debMs(k,p),p.fin?finMs(k,p):0,'programme',lib].join('|'));
      else if(p.etat==='demarre'&&d&&d.running&&!d.fin)out.push([k,debMs(k,p),p.fin?finMs(k,p):0,'demarre',lib].join('|'))});
    /* V38.0.0 : service démarré à la main dans l'application (sans programmation) : transmis aussi, pour que la notification
       « Service en cours » et ses boutons (Pause, Fin de service) existent pour tout service en cours. Pas de fin programmée. */
    const actif=(()=>{try{const a=window.MH30Live&&window.MH30Live.activeRecord&&window.MH30Live.activeRecord();return a&&a.k}catch(e){return null}})();
    Object.keys(D).sort().forEach(k=>{const d=D[k];if(k!==actif||!d||d.prog||!d.running||d.fin||!(d.t==='T'||d.t==='NUIT')||!hm(d.deb))return;
      const e=Number(d.startEpoch)>0?Number(d.startEpoch):debMs(k,{deb:d.deb});if(!Number.isFinite(e)||e<=0)return;
      out.push([k,e,0,'demarre',TYPES[d.t]||'Service'].join('|'))});
    return out.join('\n');
  }
  let dernierEnvoi=null;
  function synchroniserAndroid(force){const b=pont();if(!b)return false;const l=lignesAndroid();if(!force&&l===dernierEnvoi)return true;
    try{b.programmationSync(l);dernierEnvoi=l;return true}catch(e){console.warn('MesHeures programmation Android',e);return false}}
  function androidStatut(){const b=pont();if(!b||typeof b.programmationStatut!=='function')return null;
    try{const v=String(b.programmationStatut()).split('|');return {sdk:+v[0],notifications:v[1]==='1',alarmeExacte:v[2]==='1',derniereAlarme:+v[3]||0,dernierDemarrage:+v[4]||0,prochaine:+v[5]||0}}catch(e){return null}}
  function blocAndroid(){const a=androidStatut();if(!a)return '';let h='';
    if(!a.notifications)h+='<div class="mh30-alert warn">🟠 Notifications non autorisées : le déclenchement fonctionnera, sans notification. <button type="button" data-k="prog-notif" onclick="MHProgrammation.ui.notifications()">Autoriser</button></div>';
    if(!a.alarmeExacte)h+='<div class="mh30-alert warn">🟠 Alarme exacte indisponible : le déclenchement en arrière-plan peut être retardé de plusieurs minutes.</div>';
    return h}

  /* Minuterie de l'application ouverte : réglée sur la prochaine échéance (au plus 1 h, puis recalculée). */
  let minuterie=0;
  function planifier(){
    try{if(minuterie)clearTimeout(minuterie)}catch(e){}minuterie=0;
    try{synchroniserAndroid()}catch(e){}
    const e=prochaineEcheance();if(e==null)return;
    const attente=Math.max(0,Math.min(e-nowMs()+250,3600000));
    minuterie=setTimeout(()=>{minuterie=0;try{rapprocher()}catch(x){console.warn('MesHeures programmation',x)}planifier()},attente);
  }

  /* Prévu (lecture seule) : service de nature « travail » avec horaires (Samu, Condo). « Jour 7h » n'a pas d'horaires. */
  function depuisPrevu(k){
    try{
      const e=window.MHPrevuCalendrier?.index?.()?.get(k);if(!e||e.etat==='conflit'||!Array.isArray(e.valeurs)||!e.valeurs.length)return null;
      const v=e.valeurs[0];if(window.MHComparaison?.naturePrevu?.(v)?.nature!=='travail')return null;
      const h=v.horaires,deb=h&&hm(h.debut),fin=h&&hm(h.fin);if(!deb||!fin)return null;
      return {deb,fin,type:'T',source:{type:'prevu',planningId:v.provenance&&v.provenance.planningId||'',libelle:v.libelle||'',prevuType:v.type||''}};
    }catch(e){return null}
  }

  /* ---------- Écran de la journée ---------- */
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const enAttente={};   /* provenance Prévu choisie, en attente de validation (mémoire seulement) */
  function carte(k){
    const D=days();if(!D||!ISO.test(String(k||'')))return '';
    const d=D[k],p=d&&d.prog;
    if(!p&&(k<auj()||!libre(d)))return '';   /* V37.6.0-E : aussi le jour même (le début doit rester à venir) */
    const fin=p&&p.fin?p.fin:'',titre='⏱️ Service programmé';
    const champs=(deb,fin,type,dis)=>'<div class="mh30-row2"><label>Début programmé<input type="text" inputmode="numeric" data-k="prog-deb" value="'+esc(deb)+'" placeholder="07:00"'+(dis?' disabled':'')+'></label>'+
      '<label>Fin programmée<input type="text" inputmode="numeric" data-k="prog-fin" value="'+esc(fin)+'" placeholder="facultative"></label></div>'+
      '<div class="mh30-typebar" data-k="prog-type">'+Object.entries(TYPES).map(([v,l])=>'<button type="button" data-v="'+v+'" class="'+(type===v?'on':'')+'"'+(dis?' disabled':'')+' onclick="MHProgrammation.ui.type(this)">'+l+'</button>').join('')+'</div>';
    let corps='';
    if(!p){
      const pv=depuisPrevu(k);
      corps='<small>Démarrage et arrêt automatiques, sans appui. Une journée déjà saisie n’est jamais modifiée. Sans fin, le service reste ouvert jusqu’à l’arrêt manuel.</small>'+champs('','','T',false)+
        (pv?'<button type="button" class="g" data-k="prog-prevu" onclick="MHProgrammation.ui.prevu(\''+k+'\')">📅 Reprendre Prévu : '+esc(pv.source.libelle)+' '+pv.deb+' → '+pv.fin+'</button>':'')+
        '<button type="button" data-k="prog-valider" onclick="MHProgrammation.ui.valider(\''+k+'\')">Programmer</button>';
    }else if(p.etat==='programme'){
      const c=!libre(d);
      corps='<b>Programmé : '+p.deb+' → '+(p.fin||'fin non programmée')+' · '+TYPES[p.type]+(p.source&&p.source.type==='prevu'?' (depuis Prévu : '+esc(libelleSource(p))+')':'')+'</b>'+
        (c?'<div class="mh30-alert warn">🟠 Journée déjà saisie : la programmation ne sera pas appliquée.</div>':'')+champs(p.deb,fin,p.type,false)+
        '<button type="button" data-k="prog-valider" onclick="MHProgrammation.ui.valider(\''+k+'\')">Modifier</button>'+
        '<button type="button" class="danger" data-k="prog-annuler" onclick="MHProgrammation.ui.annuler(\''+k+'\')">Annuler la programmation</button>';
    }else if(p.etat==='demarre'){
      corps='<b>Démarré automatiquement à '+p.deb+(p.fin?' · clôture automatique à '+p.fin:' · aucune fin programmée (arrêt manuel)')+'</b>'+champs(p.deb,fin,p.type,true)+
        '<button type="button" data-k="prog-valider" onclick="MHProgrammation.ui.valider(\''+k+'\')">Modifier la fin</button>'+
        '<button type="button" class="danger" data-k="prog-detacher" onclick="MHProgrammation.ui.detacher(\''+k+'\')">Ne plus clôturer automatiquement</button>';
    }else if(p.etat==='cloture'){
      corps='<b>'+(p.cloture==='manuelle'?'Service arrêté manuellement':'Clôturé automatiquement à '+esc(p.fin))+'</b><small>Programmation '+p.deb+' → '+esc(p.fin||'—')+'. Les heures enregistrées se corrigent dans la journée.</small>';
    }else if(p.etat==='conflit'){
      corps='<div class="mh30-alert warn">🟠 Programmation '+p.deb+' → '+esc(p.fin||'—')+' non appliquée : la journée était déjà saisie (rien n’a été modifié).</div>'+
        '<button type="button" data-k="prog-annuler" onclick="MHProgrammation.ui.annuler(\''+k+'\')">Retirer la programmation</button>';
    }else if(p.etat==='annule'){
      corps='<b>Clôture automatique désactivée</b><small>Le service démarré à '+p.deb+' est conservé ; arrête-le manuellement.</small>';
    }
    if(p&&(p.etat==='programme'||p.etat==='demarre'))corps+=blocAndroid();
    return '<div class="mh30-card mh376-prog" data-k="prog-carte"><div class="mh30-cardtitle"><span>'+titre+'</span></div>'+corps+'</div>';
  }
  function informer(titre,message){const D=window.MHDialogue;if(D&&D.info)return D.info({titre,message});alert(message)}
  function lire(){const q=s=>document.querySelector('[data-k="'+s+'"]');const tb=q('prog-type'),on=tb&&tb.querySelector('button.on');
    return {deb:q('prog-deb')?q('prog-deb').value:'',fin:q('prog-fin')?q('prog-fin').value:'',type:on?on.getAttribute('data-v'):'T'}}
  const ui={
    type(btn){const bar=btn&&btn.parentNode;if(!bar)return;[...bar.querySelectorAll('button')].forEach(b=>b.classList.toggle('on',b===btn))},
    prevu(k){const pv=depuisPrevu(k);if(!pv)return;enAttente[k]=pv.source;const q=s=>document.querySelector('[data-k="'+s+'"]');
      if(q('prog-deb'))q('prog-deb').value=pv.deb;if(q('prog-fin'))q('prog-fin').value=pv.fin},
    valider(k){const v=lire(),p=etat(k).prog;let src=enAttente[k]||(p&&p.source)||null;
      const pv=enAttente[k];if(pv&&!(v.deb===depuisPrevu(k)?.deb&&v.fin===depuisPrevu(k)?.fin))src={type:'manuel'};   /* horaires modifiés à la main */
      const r=programmer(k,{deb:p&&p.etat==='demarre'?p.deb:v.deb,fin:v.fin,type:p&&p.etat==='demarre'?p.type:v.type,source:src});
      if(!r.ok)return informer('Programmation',r.erreur);delete enAttente[k];},
    annuler(k){const D=window.MHDialogue,faire=()=>{const r=annuler(k);if(!r.ok)informer('Programmation',r.erreur)};
      if(D&&D.confirmer)return D.confirmer({titre:'Annuler la programmation ?',message:'Aucune journée ne sera créée pour cette programmation.',action:'Annuler la programmation',danger:true}).then(ok=>{if(ok)faire()});
      if(confirm('Annuler la programmation ?'))faire()},
    detacher(k){const r=detacher(k);if(!r.ok)informer('Programmation',r.erreur)},
    notifications(){const b=pont();try{if(b&&b.programmationDemanderNotifications)b.programmationDemanderNotifications()}catch(e){}}
  };

  window.MHProgrammation={version:V,programmer,annuler,detacher,rapprocher,etat,service,prochaineEcheance,planifier,depuisPrevu,carte,ui,vide,libre,saisie,lignesAndroid,synchroniserAndroid,libelleSource,androidStatut};

  /* Démarrage : DB est chargée (app.js) ; rapprochement immédiat, puis minuterie. */
  try{rapprocher()}catch(e){console.warn('MesHeures programmation',e)}
  planifier();
  try{document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){try{rapprocher()}catch(e){}planifier()}})}catch(e){}
  try{document.addEventListener('mh30:data-invalidated',()=>planifier())}catch(e){}
  /* V37.6.0-E : retour au premier plan sans « visibilitychange » (WebView Android) : rapprochement sur focus et pageshow aussi. */
  try{['focus','pageshow'].forEach(ev=>window.addEventListener(ev,()=>{try{rapprocher()}catch(e){}planifier()}))}catch(e){}
})();
