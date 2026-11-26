/*
 * MesHeures V38.0.0 : saisie sans ouvrir l'application. Pause, fin de pause et fin de service depuis la notification
 * et le widget ; mêmes boutons « Pause » / « Reprendre » dans l'application.
 *
 * Android n'écrit jamais dans les journées : il tient un journal « clé du service|type|instant ms » (P = début de pause,
 * R = reprise, F = fin de service ; ActionsPlan.java). Ce module l'applique à l'ouverture de l'application :
 *  - pause terminée : ajoutée aux pauses de la journée (heure début, heure fin), comme une pause saisie ;
 *  - fin de service : heure de fin de la journée ;
 *  - pause encore ouverte : laissée dans le journal (une pause sans fin n'existe pas dans une journée), affichée
 *    « En pause depuis … », écrite à la reprise.
 * Chaque ligne appliquée est acquittée (retirée du journal) : jamais appliquée deux fois. Aucun calcul de paie ici.
 * Sans Android (navigateur) : même journal, dans localStorage (mh_actions_v1).
 */
(function(root){
  'use strict';
  const V='1.0.0',CLE='mh_actions_v1',ISO=/^\d{4}-\d{2}-\d{2}$/,HM=/^([01]?\d|2[0-3]):[0-5]\d$/,MAX=36*3600000;
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const pad=n=>String(n).padStart(2,'0');
  const hhmm=ms=>{const d=new Date(ms);return pad(d.getHours())+':'+pad(d.getMinutes())};
  const epoch=(k,h)=>new Date(k+'T'+String(h).padStart(5,'0')+':00').getTime();
  const minute=ms=>Math.floor(ms/60000);
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* ---------- journal (même logique qu'ActionsPlan.java) ---------- */
  function parse(txt){
    const out=[];String(txt||'').split('\n').forEach(l=>{const v=l.split('|');if(v.length!==3)return;
      const k=v[0].trim(),t=v[1].trim(),ms=Number(v[2].trim());
      if(!ISO.test(k)||!/^[PRF]$/.test(t)||!Number.isFinite(ms)||ms<=0||isNaN(Date.parse(k+'T12:00:00Z')))return;
      out.push({k,type:t,ms,ligne:k+'|'+t+'|'+ms})});
    return out.sort((a,b)=>a.ms-b.ms);
  }
  function etat(journal,k){
    const e={enPause:false,pauseDepuis:0,fin:0,pauses:[],ouverte:null};
    const fermer=x=>{if(minute(x.ms)>minute(e.pauseDepuis))e.pauses.push({deb:e.pauseDepuis,fin:x.ms,lignes:[e.ouverte.ligne,x.ligne]});
      else e.erreurs=(e.erreurs||[]).concat([e.ouverte.ligne,x.type==='R'?x.ligne:null].filter(Boolean));
      e.enPause=false;e.pauseDepuis=0;e.ouverte=null};
    (journal||[]).forEach(x=>{if(x.k!==k||e.fin>0)return;
      if(x.type==='P'&&!e.enPause){e.enPause=true;e.pauseDepuis=x.ms;e.ouverte=x}
      else if(x.type==='R'&&e.enPause)fermer(x);
      else if(x.type==='F'){if(e.enPause)fermer(x);e.fin=x.ms;e.finLigne=x.ligne}});
    return e;
  }
  const admise=(e,t)=>e.fin>0?false:t==='P'?!e.enPause:t==='R'?e.enPause:t==='F';

  const pont=()=>safe(()=>{const b=root.MesHeuresAndroid;return b&&typeof b.actionsLire==='function'&&typeof b.actionsAcquitter==='function'?b:null},null);
  function lire(){
    const b=pont();
    if(b)return parse(safe(()=>String(b.actionsLire()||''),''));
    const t=Date.now();return parse(safe(()=>localStorage.getItem(CLE),'')).filter(x=>t-x.ms<MAX);
  }
  function acquitter(lignes){
    if(!lignes.length)return;const b=pont();
    if(b){safe(()=>b.actionsAcquitter(lignes.join('\n')));return}
    const s=new Set(lignes);safe(()=>localStorage.setItem(CLE,lire().filter(x=>!s.has(x.ligne)).map(x=>x.ligne).join('\n')));
  }
  function ajouter(k,type){
    if(!ISO.test(String(k||''))||!/^[PR]$/.test(type))return false;
    const j=lire();if(!admise(etat(j,k),type))return false;
    const b=pont();
    if(b&&typeof b.actionsAjouter==='function'){safe(()=>b.actionsAjouter(k,type));return true}
    const ms=Math.max(Date.now(),j.length?j[j.length-1].ms:0);
    safe(()=>localStorage.setItem(CLE,j.map(x=>x.ligne).concat([k+'|'+type+'|'+ms]).join('\n')));return true;
  }

  /* ---------- application du journal aux journées ---------- */
  let enCours=false,dernierResume='';
  function appliquer(){
    if(enCours||typeof DB==='undefined'||!DB||!DB.days)return {pauses:0,fins:0};
    enCours=true;const res={pauses:0,fins:0,details:[]};
    try{
      const journal=lire();if(!journal.length)return res;
      /* un service démarré par l'alarme est d'abord écrit par le module des services programmés */
      safe(()=>root.MHProgrammation&&root.MHProgrammation.rapprocher());
      const faits=[];let change=false,annulable=false;
      const marquer=()=>{if(!annulable&&typeof pushUndo==='function'){safe(()=>pushUndo('Actions de la notification appliquées'));annulable=true}change=true};
      [...new Set(journal.map(x=>x.k))].forEach(k=>{
        const d=DB.days[k],e=etat(journal,k);
        (e.erreurs||[]).forEach(l=>faits.push(l));
        const service=d&&(d.t==='T'||d.t==='NUIT')&&HM.test(String(d.deb||''));
        if(!service){journal.filter(x=>x.k===k).forEach(x=>faits.push(x.ligne));return}   /* service inconnu de l'application : rien à écrire */
        const debE=epoch(k,d.deb);
        const finJour=()=>{if(!HM.test(String(d.fin||'')))return Infinity;let f=epoch(k,d.fin);if(f<=debE)f+=86400000;return f};
        /* fin de service */
        if(e.fin>0){
          const p=d.prog,h=hhmm(e.fin);
          if(d.running&&!d.fin&&e.fin>debE){marquer();d.fin=h;d.running=false;d.startEpoch=0;res.fins++;res.details.push('fin de service à '+h)}
          else if(p&&p.etat==='cloture'&&p.cloture==='automatique'&&d.fin===p.fin&&e.fin>debE&&e.fin<finJour()){
            /* le service programmé a été clos à son heure prévue avant l'ouverture de l'application : la fin demandée, plus tôt, prime */
            marquer();d.fin=h;p.cloture='manuelle';res.fins++;res.details.push('fin de service à '+h)}
          faits.push(e.finLigne);
        }
        /* pauses terminées ; une pause restée ouverte alors que le service est fini se ferme à la fin du service */
        const pauses=e.pauses.slice();
        if(e.enPause&&!d.running&&finJour()<Infinity)pauses.push({deb:e.pauseDepuis,fin:finJour(),lignes:[e.ouverte.ligne]});
        pauses.forEach(q=>{
          const a=Math.max(q.deb,debE),b=Math.min(q.fin,finJour()),ha=hhmm(a),hb=hhmm(b);
          if(b>a&&ha!==hb){
            d.p=Array.isArray(d.p)?d.p:[];
            if(!d.p.some(x=>x&&x.d===ha&&x.f===hb)){marquer();d.p.push({d:ha,f:hb});res.pauses++;res.details.push('pause '+ha+'–'+hb)}
          }
          q.lignes.forEach(l=>faits.push(l));
        });
      });
      if(change){safe(()=>save());dernierResume=res.details.join(', ')}
      acquitter(faits);
      if(change)safe(()=>mhRefresh('actions'));
      return res;
    }finally{enCours=false}
  }

  /* ---------- boutons dans l'application ---------- */
  function actif(){return safe(()=>root.MH30Live&&root.MH30Live.activeRecord?root.MH30Live.activeRecord():null,null)}
  function etatCourant(){
    const a=actif();if(!a)return {actif:false,enPause:false,depuis:null,k:null};
    const e=etat(lire(),a.k);return {actif:true,k:a.k,enPause:e.enPause,depuis:e.enPause?hhmm(e.pauseDepuis):null};
  }
  function pause(){const a=actif();if(!a)return false;const ok=ajouter(a.k,'P');rendre();envoyerWidget();return ok}
  function reprendre(){const a=actif();if(!a)return false;const ok=ajouter(a.k,'R');appliquer();rendre();envoyerWidget();return ok}
  const envoyerWidget=()=>safe(()=>root.MHWidget&&root.MHWidget.forcer&&root.MHWidget.forcer());

  function css(){if(document.getElementById('mh38aCss'))return;const s=document.createElement('style');s.id='mh38aCss';s.textContent=
    '.mh38a{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0 2px;font-size:13.5px}'+
    '.mh38a[hidden]{display:none}.mh38a button{min-height:44px;padding:8px 16px;margin:0;font-size:14px;width:auto;flex:0 0 auto}'+
    '.mh38a span{flex:1 1 140px;min-width:0;color:var(--dim)}.mh38a b{color:var(--txt)}'+
    '.mh38a-info{font-size:12.5px;color:var(--dim);margin:4px 0 0}';
    document.head.appendChild(s)}
  function barre(st){
    if(!st.actif)return '';
    return st.enPause
      ?'<button type="button" data-k="reprendre" onclick="MHActions.reprendre()">▶ Reprendre</button><span><b>En pause depuis '+esc(st.depuis)+'</b><br>Elle sera déduite du temps de travail à la reprise.</span>'
      :'<button type="button" class="g" data-k="pause" onclick="MHActions.pause()">⏸ Pause</button>'+(dernierResume?'<span data-k="resume">Repris : '+esc(dernierResume)+'.</span>':'');
  }
  function rendre(){
    try{
      if(!root.document)return;css();
      const st=etatCourant(),h=barre(st);
      document.querySelectorAll('[data-live-action]').forEach(b=>{
        const haut=b.parentElement;if(!haut||!haut.parentElement)return;
        let el=haut.nextElementSibling;
        if(!el||!el.classList||!el.classList.contains('mh38a')){el=document.createElement('div');el.className='mh38a';el.setAttribute('data-k','actions');haut.parentElement.insertBefore(el,haut.nextSibling)}
        if(el.__h!==h){el.innerHTML=h;el.__h=h}
        el.hidden=!h;el.setAttribute('data-pause',st.enPause?'1':'0');
      });
    }catch(e){console.warn('MesHeures actions',e)}
  }

  /* ---------- déclencheurs : ouverture, retour au premier plan, changement des données ---------- */
  let prevu=null;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=null;appliquer();rendre()},60)};
  if(root.document&&root.document.addEventListener){
    const boot=()=>{appliquer();rendre();
      const L=root.MH30Live;
      if(L&&typeof L.render==='function'&&!L.render.__mh38a){const o=L.render,w=function(){const r=o.apply(this,arguments);rendre();return r};w.__mh38a=true;L.render=w}};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')planifier()});
    document.addEventListener('mh30:data-invalidated',planifier);
    safe(()=>{root.addEventListener('focus',planifier);root.addEventListener('pageshow',planifier)});
  }
  root.MHActions={version:V,parse,etat,lire,ajouter,appliquer,etatCourant,pause,reprendre,rendre,html:barre};
})(typeof window!=='undefined'?window:globalThis);
