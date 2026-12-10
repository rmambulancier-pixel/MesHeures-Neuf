/*
 * MesHeures V39.0.0 : une seule liste « Vérifications ». Avant : les points à traiter étaient répartis entre Smart Control,
 * Intelligence, Assistant paie, Contrôle du mois, alertes du planning et contrôles du diagnostic, avec des mots différents.
 *
 * Ici, lecture seule des modules existants (aucun calcul ajouté), une ligne par point : ce qui ne va pas, quand, combien
 * quand c'est chiffré, et un bouton qui mène là où on le corrige. Classement : à corriger (rouge), à vérifier (orange),
 * pour information. Carte en tête de l'onglet Analyse ; résumé d'une ligne sur l'Accueil (« Ma paie »).
 *  - Services non arrêtés (V39.0.1, MH30Live.oublies) ;
 *  - Journées (Smart Control, MHControl.analyze : points actifs, les « vus » exclus comme dans le Smart Control) ;
 *  - Dernier relevé terminé (Contrôle du mois, MHControle.analyser) : écarts avec le bulletin ou le ROMI1, taux horaire ;
 *  - 14 prochains jours (MHPlanningAvenir.alertes) : repos, amplitude, 48 h ;
 *  - Cohérence des données (MHDiagnostic.controles) et sauvegarde automatique inactive.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dFr=k=>k&&/^\d{4}-\d{2}-\d{2}$/.test(k)?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'';
  const eur=v=>(Math.round(v*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const NIV={b:0,w:1,i:2};

  function collecter(){
    const out=[];
    const add=o=>out.push(Object.assign({niveau:'w',quand:'',detail:'',euros:null,action:null},o));
    /* 1. journées : Smart Control (période glissante habituelle) */
    const sc=safe(()=>root.MHControl.analyze({end:today()}),null);
    const ISO=/^\d{4}-\d{2}-\d{2}$/;
    (sc&&sc.alerts||[]).forEach(a=>{const act=(a.actions||[]).find(x=>x.kind==='day'&&ISO.test(x.target)),k=act?act.target:ISO.test(a.key)?a.key:null;
      add({source:'journees',cle:'SC|'+a.id,niveau:a.level==='bad'?'b':'w',titre:a.title,quand:a.dateLabel||'',detail:a.result==null?'':String(a.result),
        action:k?{libelle:act?'Ouvrir la journée':'Ouvrir la semaine',js:"mhOpenDay('"+k+"')"}:null})});
    /* V39.0.1 : service resté ouvert (arrêt oublié) : à corriger avant tout le reste */
    safe(()=>root.MH30Live.oublies(),[]).forEach(o=>add({source:'journees',cle:'OUBLI|'+o.k,niveau:'b',titre:'Service non arrêté',quand:dFr(o.k),
      detail:'Démarré à '+(o.d.deb||'?')+', jamais arrêté : indique l’heure de fin réelle.',action:{libelle:'Indiquer la fin',js:"MH30Live.terminerOublie('"+o.k+"')"}}));
    /* 2. dernier relevé terminé : Contrôle du mois */
    const r=safe(()=>root.MHWidget.donnees().releve,null),prec=r?safe(()=>addD(r.debut,-28),null):null;
    const c=prec?safe(()=>root.MHControle.analyser(prec),null):null;
    if(c&&c.niveau==='ecart'){
      const per='relevé '+dFr(c.periode.debut).slice(0,5)+' → '+dFr(c.periode.fin).slice(0,5),go={libelle:'Voir le contrôle',js:"MHAccueil38.controle('"+c.periode.debut+"')"};
      c.lignes.filter(l=>l.statut==='ecart').forEach(l=>add({source:'releve',cle:'CM|'+l.cle,niveau:'w',titre:'Écart '+l.libelle+' avec le '+(l.source||'document'),quand:per,
        detail:'MesHeures et '+(l.source||'la référence')+' ne donnent pas la même valeur.',euros:l.euros,action:go}));
      if(c.taux&&c.taux.ecart)add({source:'releve',cle:'CM|taux',niveau:'w',titre:'Taux horaire différent du bulletin',quand:per,
        detail:'Bulletin '+eur(c.taux.bulletin)+'/h, Réglages '+eur(c.taux.reglages)+'/h.',action:go});
      (c.jours||[]).filter(j=>!j.repris).forEach(j=>add({source:'releve',cle:'CM|j|'+j.date,niveau:'w',titre:'Journée différente du ROMI1',quand:dFr(j.date),
        detail:'Écart de TTE avec le décompte ROMI1.',action:{libelle:'Ouvrir la journée',js:"mhOpenDay('"+j.date+"')"}}));
    }
    /* V39.1.0 : RC crédité différent des HS converties (majorations comprises), relevés ROMI1 */
    safe(()=>root.MHConversionsRC.releves(),[]).filter(x=>x.statut==='ecart').forEach(x=>add({source:'releve',cle:'RC|'+x.debut,niveau:'w',titre:'Repos compensateur crédité incomplet',
      quand:'ROMI1 '+dFr(x.debut).slice(0,5)+' → '+dFr(x.fin).slice(0,5),detail:'HS converties : '+x.converties+' h ; RC crédité '+x.rc.acquis+' h pour '+x.rc.attendu+' h attendues (majorations comprises).',
      action:{libelle:'Voir dans Paie',js:"tab('paie');setTimeout(()=>{const e=document.getElementById('mhRcSuivi');if(e)e.scrollIntoView({block:'start'})},300)"}}));
    /* V39.2.0 : règles du transport sanitaire non couvertes par le Smart Control (MHConformite, lecture seule) */
    safe(()=>root.MHConformite.controles(),[]).forEach(c=>add({source:'regles',cle:'CF|'+c.cle,niveau:c.niveau,titre:c.titre,quand:c.quand,
      detail:c.detail+(c.source?' ('+c.source+')':''),euros:c.euros==null?null:c.euros,
      action:c.action||(c.jour?{libelle:'Ouvrir la journée',js:"mhOpenDay('"+c.jour+"')"}:c.data&&c.data.debut?{libelle:'Ouvrir la quatorzaine',js:"mhOpenDay('"+c.data.debut+"')"}:null)}));
    /* 3. 14 prochains jours */
    safe(()=>root.MHPlanningAvenir.alertes(),[]).forEach((a,i)=>add({source:'planning',cle:'PL|'+i,niveau:a.niveau==='b'?'b':'w',
      titre:a.code==='REPOS'?'Repos de 11 h non respecté':a.code==='AMPLITUDE'?'Amplitude prévue trop longue':'Semaine de plus de 48 h',quand:dFr(a.k),detail:a.texte,
      action:{libelle:'Voir le planning',js:'MHAccueil38.planning()'}}));
    /* 4. cohérence des données, sauvegarde */
    safe(()=>root.MHDiagnostic.controles(),[]).forEach((x,i)=>add({source:'donnees',cle:'DG|'+i,niveau:'w',titre:x.code==='REGLAGE'?'Réglage manquant':'Saisie incohérente',
      quand:dFr(x.date),detail:x.texte,action:x.date?{libelle:'Ouvrir la journée',js:"mhOpenDay('"+x.date+"')"}:{libelle:'Ouvrir les réglages',js:"tab('reg')"}}));
    const sv=root.__mh39sauvegarde;
    if(sv&&sv.android&&!sv.active)add({source:'donnees',cle:'SV',niveau:'i',titre:'Sauvegarde automatique inactive',detail:'Tes données ne sont que sur ce téléphone.',action:{libelle:'Ouvrir les réglages',js:"tab('reg')"}});
    return out.sort((a,b)=>NIV[a.niveau]-NIV[b.niveau]);
  }
  /* état de la sauvegarde (asynchrone) : lu à part, pris au rendu suivant */
  function lireSauvegarde(){safe(()=>root.MHSauvegardeAuto.etat().then(e=>{const avant=JSON.stringify(root.__mh39sauvegarde||null);root.__mh39sauvegarde=e;if(avant!==JSON.stringify(e))rendre()}),null)}

  function resume(l){l=l||collecter();const b=l.filter(x=>x.niveau==='b').length,w=l.filter(x=>x.niveau==='w').length;
    return {total:l.length,b,w,i:l.length-b-w,texte:!l.length?'Rien à vérifier':(b?b+' à corriger':'')+(b&&w?', ':'')+(w?w+' à vérifier':'')+(!b&&!w?l.length+' pour information':'')}}

  const SOURCES={journees:'Journées',releve:'Dernier relevé',planning:'14 prochains jours',donnees:'Données',regles:'Règles du transport sanitaire'};
  function html(){
    const l=collecter(),r=resume(l);
    let h='<div class="card mh39v" data-k="verifications"><h2>🔎 Vérifications</h2><p class="mh39v-r" data-k="resume" data-n="'+(r.b?'b':r.w?'w':'ok')+'">'+(r.total?esc(r.texte):'✅ Rien à vérifier : journées, dernier relevé, planning et données en ordre.')+'</p>';
    if(l.length){
      const tranches=[['b','À corriger'],['w','À vérifier'],['i','Pour information']];
      tranches.forEach(([n,t])=>{const x=l.filter(y=>y.niveau===n);if(!x.length)return;
        h+='<h3 class="mh39v-t" data-niveau="'+n+'">'+t+' <small>('+x.length+')</small></h3><ul class="mh39v-l">'+x.slice(0,30).map(v=>'<li data-source="'+v.source+'" data-niveau="'+v.niveau+'">'+
          '<div><b>'+esc(v.titre)+'</b><small>'+esc([SOURCES[v.source],v.quand].filter(Boolean).join(' · '))+'</small>'+(v.detail?'<span>'+esc(v.detail)+'</span>':'')+
          (v.euros!=null&&v.euros!==0?'<em>'+(v.euros>0?'+':'−')+esc(eur(Math.abs(v.euros)))+' brut</em>':'')+'</div>'+
          (v.action?'<button type="button" class="g" onclick="'+esc(v.action.js)+'">'+esc(v.action.libelle)+'</button>':'')+'</li>').join('')+'</ul>'+
          (x.length>30?'<p class="mut">… et '+(x.length-30)+' autre(s).</p>':'');
      });
    }
    return h+'<p class="mut">Rassemble le Smart Control, les règles du transport sanitaire, le Contrôle du mois, les alertes du planning et la cohérence des données. Le détail de chacun reste disponible plus bas et dans Paie.</p></div>';
  }
  function css(){if(document.getElementById('mh39vCss'))return;const s=document.createElement('style');s.id='mh39vCss';s.textContent=
    '.mh39v .mh39v-r{font-weight:700;font-size:15px;margin:4px 0 8px}.mh39v .mh39v-r[data-n="b"]{color:var(--bad,#c62828)}.mh39v .mh39v-r[data-n="w"]{color:var(--warn,#b26a00)}'+
    '.mh39v .mh39v-t{font-size:14px;margin:12px 0 4px}.mh39v .mh39v-t small{color:var(--dim);font-weight:500}'+
    '.mh39v .mh39v-l{list-style:none;margin:0;padding:0}.mh39v .mh39v-l li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}'+
    '.mh39v .mh39v-l li:first-child{border-top:none}.mh39v .mh39v-l li>div{min-width:0;display:flex;flex-direction:column;gap:2px;overflow-wrap:break-word}'+
    '.mh39v .mh39v-l small{color:var(--dim);font-size:12px}.mh39v .mh39v-l span{font-size:13px}.mh39v .mh39v-l em{font-style:normal;font-weight:700;font-size:13px}'+
    '.mh39v .mh39v-l button{min-height:44px;padding:6px 12px;margin:0;font-size:13px;max-width:130px;white-space:normal;line-height:1.2}'+
    '.mh39v .mh39v-l li[data-niveau="b"] b{color:var(--bad,#c62828)}';
    document.head.appendChild(s)}
  function rendre(){
    try{
      const sec=document.getElementById('s-analyse');if(!sec)return;css();
      const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild,ancien=sec.querySelector('[data-k="verifications"]');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.replaceWith(neuf)}else sec.insertBefore(neuf,sec.firstChild);
    }catch(e){console.warn('MesHeures vérifications',e)}
  }
  if(root.document&&root.document.addEventListener){
    let prevu=0;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=0;rendre()},80)};
    const boot=()=>{lireSauvegarde();rendre();const sec=document.getElementById('s-analyse');
      if(sec&&typeof MutationObserver==='function')new MutationObserver(m=>{if(!sec.querySelector('[data-k="verifications"]'))planifier()}).observe(sec,{childList:true})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,700),{once:true});else setTimeout(boot,700);
    document.addEventListener('mh30:data-invalidated',planifier);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lireSauvegarde();planifier()}});
  }
  root.MHVerifications={version:V,collecter,resume,html,rendre};
})(typeof window!=='undefined'?window:globalThis);
