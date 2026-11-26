/*
 * MesHeures V38.0.0 : le planning qui travaille pour toi.
 *  1. « Programmer les services prévus » : tous les services prévus avec horaires (Samu, Condom…) des 14 prochains jours,
 *     programmés d'un coup après confirmation, par MHProgrammation.programmer (mêmes règles qu'une programmation à la main :
 *     journée libre, début à venir). « Jour 7h » n'a pas d'horaires : jamais programmé.
 *  2. Alertes avant que ça arrive, sur les 14 prochains jours : repos de 11 h entre deux services, amplitude au-delà de
 *     12 h / 14 h, semaine au-delà de 48 h. Sources, dans l'ordre : journée réelle, service programmé, planning prévu validé.
 *     Une durée inconnue (garde Samu ou Condom : amplitude 12 h, temps de travail effectif non indiqué) n'est jamais comptée
 *     comme certaine : la semaine est dite « peut dépasser ».
 * Lecture seule sauf la programmation confirmée. Aucun calcul de paie. Carte ajoutée sous le calendrier de l'onglet Planning,
 * sans modifier les modules du Planning (gelés depuis la V37.3).
 */
(function(root){
  'use strict';
  const V='1.0.0',JOURS=14,REPOS_MIN=11*60,SEMAINE_MAX=48*60,AMP_12=12*60,AMP_14=14*60;
  const HM=/^([01]?\d|2[0-3]):[0-5]\d$/;
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const epoch=(k,h)=>new Date(k+'T'+String(h).padStart(5,'0')+':00').getTime();
  const hmTxt=m=>Math.floor(m/60)+'h'+pad(Math.round(m)%60);
  const dCourt=k=>k.slice(8)+'/'+k.slice(5,7);
  const JS=['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'];
  const jour=k=>JS[new Date(k+'T12:00:00').getDay()]+' '+dCourt(k);
  const add=(k,n)=>typeof addD==='function'?addD(k,n):new Date(Date.parse(k+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
  const lundi=k=>typeof mono==='function'?mono(k):k;
  const auj=()=>safe(()=>today(),new Date().toISOString().slice(0,10));
  const now=()=>Date.now();

  /* ---------- un service par jour, d'après la meilleure source ---------- */
  function prevuDe(k){
    const e=safe(()=>root.MHPrevuCalendrier.index().get(k),null);
    if(!e||e.etat==='conflit'||!Array.isArray(e.valeurs)||!e.valeurs.length)return null;
    const v=e.valeurs[0];if(safe(()=>root.MHComparaison.naturePrevu(v).nature,null)!=='travail')return null;
    return v;
  }
  function service(k){
    const D=safe(()=>DB.days,{})||{},d=D[k];
    if(d&&(d.t==='T'||d.t==='NUIT')&&HM.test(String(d.deb||''))){
      const deb=epoch(k,d.deb);let fin=HM.test(String(d.fin||''))?epoch(k,d.fin):d.running?Math.max(now(),deb):null;
      if(fin!=null&&fin<=deb&&HM.test(String(d.fin||'')))fin+=864e5;
      const r=safe(()=>cd(k),null);
      return {k,source:'reel',libelle:d.t==='NUIT'?'Nuit':'Travail',deb,fin,dureeMin:r&&Number.isFinite(Number(r.tte))?Number(r.tte):null,certain:true};
    }
    if(d&&d.t&&d.t!=='T'&&d.t!=='NUIT'&&d.t!=='REPOS')return null;   /* CP, RC, maladie… saisis : pas de service */
    const p=d&&d.prog;
    if(p&&(p.etat==='programme'||p.etat==='demarre')&&HM.test(String(p.deb||''))){
      const deb=epoch(k,p.deb);let fin=HM.test(String(p.fin||''))?epoch(k,p.fin):null;if(fin!=null&&fin<=deb)fin+=864e5;
      const lib=safe(()=>root.MHProgrammation.libelleSource(p),'')||(p.type==='NUIT'?'Nuit programmée':'Travail programmé');
      return {k,source:'programme',libelle:lib,deb,fin,dureeMin:null,certain:false};
    }
    if(d&&d.t==='REPOS'&&(d.deb||d.fin||d.note))return null;
    const v=prevuDe(k);if(!v)return null;
    const h=v.horaires,ok=h&&HM.test(String(h.debut||''))&&HM.test(String(h.fin||''));
    let deb=null,fin=null;if(ok){deb=epoch(k,h.debut);fin=epoch(k,h.fin);if(fin<=deb)fin+=864e5}
    return {k,source:'prevu',libelle:v.libelle||'Prévu',deb,fin,dureeMin:Number.isFinite(Number(v.dureeMin))&&v.dureeMin!==null?Number(v.dureeMin):null,certain:v.dureeMin!=null};
  }
  function services(debut,nb){const out=[];for(let i=0;i<nb;i++){const k=add(debut,i),s=service(k);if(s)out.push(s)}return out}

  /* ---------- alertes ---------- */
  const regle=(n,def)=>safe(()=>Number(root.MH_LEGAL.rules[n].value),def)||def;
  function alertes(debut,nb){
    debut=debut||auj();nb=nb||JOURS;const fin=add(debut,nb-1),out=[];
    const repos=regle('dailyRest',11)*60,a12=regle('ampNormal',12)*60,a14=regle('ampMax',14)*60,max=regle('weeklyMax',48)*60;
    /* la veille compte pour le repos du premier jour */
    const liste=services(add(debut,-1),nb+1);
    liste.forEach(s=>{
      if(s.k<debut||s.source==='reel'||s.deb==null||s.fin==null)return;
      const amp=Math.round((s.fin-s.deb)/60000);
      if(amp>a14)out.push({k:s.k,niveau:'b',code:'AMPLITUDE',texte:jour(s.k)+' · '+s.libelle+' : amplitude '+hmTxt(amp)+' prévue, au-delà de '+hmTxt(a14)+'.'});
      else if(amp>a12)out.push({k:s.k,niveau:'w',code:'AMPLITUDE',texte:jour(s.k)+' · '+s.libelle+' : amplitude '+hmTxt(amp)+' prévue, au-delà de '+hmTxt(a12)+' (extension à justifier).'});
    });
    const avecHeures=liste.filter(s=>s.deb!=null&&s.fin!=null).sort((a,b)=>a.deb-b.deb);
    for(let i=1;i<avecHeures.length;i++){
      const a=avecHeures[i-1],b=avecHeures[i];if(b.k<debut||(a.source==='reel'&&b.source==='reel'))continue;
      const gap=Math.round((b.deb-a.fin)/60000);
      if(gap>=0&&gap<repos)out.push({k:b.k,niveau:(a.fin-a.deb)/60000>a12?'b':'w',code:'REPOS',
        texte:jour(b.k)+' · '+b.libelle+' : '+hmTxt(gap)+' de repos seulement après '+a.libelle+' ('+jour(a.k)+'), moins de '+hmTxt(repos)+'.'});
    }
    /* semaines du lundi touchées par la période */
    const semaines=[...new Set(Array.from({length:nb},(_,i)=>lundi(add(debut,i))))];
    semaines.forEach(l=>{
      let certain=0,possible=0;const inconnus=[];
      for(let i=0;i<7;i++){const k=add(l,i),s=service(k);if(!s)continue;
        if(s.dureeMin!=null){certain+=s.dureeMin;possible+=s.dureeMin}
        else if(s.deb!=null&&s.fin!=null){possible+=Math.round((s.fin-s.deb)/60000);inconnus.push(s.libelle)}}
      const k=l<debut?debut:l;
      if(certain>max)out.push({k,niveau:'b',code:'SEMAINE',texte:'Semaine du '+dCourt(l)+' : '+hmTxt(certain)+' prévues, au-delà de '+hmTxt(max)+'.'});
      else if(possible>max)out.push({k,niveau:'w',code:'SEMAINE',texte:'Semaine du '+dCourt(l)+' : jusqu’à '+hmTxt(possible)+' si les services sans durée connue ('+[...new Set(inconnus)].join(', ')+') sont travaillés en entier, au-delà de '+hmTxt(max)+'.'});
    });
    return out.filter(a=>a.k>=debut&&a.k<=fin).sort((a,b)=>a.k.localeCompare(b.k)||(a.niveau==='b'?-1:1));
  }

  /* ---------- programmation en une fois ---------- */
  function programmables(debut,nb){
    debut=debut||auj();nb=nb||JOURS;const P=root.MHProgrammation;if(!P)return [];
    const out=[];
    for(let i=0;i<nb;i++){const k=add(debut,i),o=safe(()=>P.depuisPrevu(k),null);if(!o)continue;
      const d=safe(()=>DB.days[k],null);if(d&&d.prog)continue;if(!safe(()=>P.libre(d),false))continue;
      if(epoch(k,o.deb)<=now())continue;
      out.push({k,o,libelle:safe(()=>P.libelleSource(o),o.source.libelle)||o.source.libelle})}
    return out;
  }
  const dlg=()=>root.MHDialogue;
  const confirmer=(o,natif)=>dlg()?dlg().confirmer(o):Promise.resolve(root.confirm(natif));
  async function programmerTout(){
    const l=programmables();if(!l.length)return {ok:0,echecs:[]};
    const liste=l.map(x=>jour(x.k)+' · '+x.libelle+' '+x.o.deb+' → '+x.o.fin).join('\n');
    const msg=l.length+' service'+(l.length>1?'s':'')+' prévu'+(l.length>1?'s':'')+' seront programmés (démarrage et clôture automatiques à ces heures) :\n'+liste+'\nTu pourras modifier ou annuler chacun dans sa journée.';
    if(!await confirmer({titre:'Programmer les services prévus',message:msg,action:'Programmer '+l.length,annuler:'Annuler'},msg))return {ok:0,echecs:[],annule:true};
    const res={ok:0,echecs:[]};
    l.forEach(x=>{const r=safe(()=>root.MHProgrammation.programmer(x.k,x.o),{ok:false,erreur:'erreur'});if(r&&r.ok)res.ok++;else res.echecs.push(jour(x.k)+' : '+(r&&r.erreur||'refusé'))});
    dernier=res;rendre();return res;
  }

  /* ---------- carte sous le calendrier ---------- */
  let dernier=null;
  function css(){if(document.getElementById('mh38pCss'))return;const s=document.createElement('style');s.id='mh38pCss';s.textContent=
    '.mh38p h3{margin:0 0 6px;font-size:16px}.mh38p ul{margin:6px 0;padding-left:18px}.mh38p li{margin:4px 0;font-size:13.5px;overflow-wrap:break-word}'+
    '.mh38p li[data-niveau="b"]{color:var(--bad,#c62828)}.mh38p li[data-niveau="w"]{color:var(--warn,#b26a00)}'+
    '.mh38p button{min-height:44px;margin-top:8px}.mh38p .mut{font-size:12.5px}';
    document.head.appendChild(s)}
  function html(){
    const a=alertes(),l=programmables();
    let h='<div class="card mh38p" data-k="planning-avenir"><h3>🗓 Les '+JOURS+' prochains jours</h3>';
    h+=a.length?'<ul data-k="alertes">'+a.map(x=>'<li data-niveau="'+x.niveau+'" data-code="'+x.code+'">'+(x.niveau==='b'?'🔴 ':'🟠 ')+esc(x.texte)+'</li>').join('')+'</ul>'
      :'<p data-k="alertes" class="mut">✅ Aucune alerte : repos de 11 h, amplitude et 48 h par semaine respectés d’après le planning et les services programmés.</p>';
    if(l.length)h+='<button type="button" data-k="programmer-tout" onclick="MHPlanningAvenir.programmerTout()">⏱ Programmer les '+l.length+' service'+(l.length>1?'s':'')+' prévus</button>'+
      '<p class="mut">'+l.map(x=>esc(jour(x.k)+' '+x.libelle+' '+x.o.deb+'–'+x.o.fin)).join(' · ')+'</p>';
    else h+='<p class="mut" data-k="rien-a-programmer">Aucun service prévu avec horaires à programmer (« Jour 7h » n’a pas d’horaires).</p>';
    if(dernier&&(dernier.ok||dernier.echecs.length))h+='<p class="mut" data-k="resultat">'+(dernier.ok?dernier.ok+' service'+(dernier.ok>1?'s':'')+' programmé'+(dernier.ok>1?'s':'')+'. ':'')+(dernier.echecs.length?'Non programmés : '+esc(dernier.echecs.join(' ; ')):'')+'</p>';
    return h+'<p class="mut">Alertes calculées avant les services, d’après le planning validé et les programmations : à confirmer par les heures réelles.</p></div>';
  }
  function rendre(){
    try{
      const sec=document.getElementById('s-prevu');if(!sec)return;const cal=sec.querySelector('[data-k="calendrier"]');
      const ancien=sec.querySelector('[data-k="planning-avenir"]');
      if(!cal){if(ancien)ancien.remove();return}
      css();const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild;
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.replaceWith(neuf)}else cal.parentNode.insertBefore(neuf,cal.nextSibling);
    }catch(e){console.warn('MesHeures planning',e)}
  }
  if(root.document&&root.document.addEventListener){
    let obs=null,prevu=0;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=0;rendre()},30)};
    const boot=()=>{const sec=document.getElementById('s-prevu');if(sec&&typeof MutationObserver==='function'&&!obs){obs=new MutationObserver(m=>{if(m.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&!(n.matches&&n.matches('[data-k="planning-avenir"]')))))planifier()});obs.observe(sec,{childList:true})}rendre()};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
    document.addEventListener('mh30:data-invalidated',planifier);
  }
  root.MHPlanningAvenir={version:V,service,services,alertes,programmables,programmerTout,html,rendre};
})(typeof window!=='undefined'?window:globalThis);
