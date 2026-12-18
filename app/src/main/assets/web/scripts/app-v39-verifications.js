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
  const V='1.1.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dFr=k=>k&&/^\d{4}-\d{2}-\d{2}$/.test(k)?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'';
  const eur=v=>(Math.round(v*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const NIV={b:0,w:1,i:2};
  const hm=m=>{m=Math.round(Number(m)||0);return Math.floor(m/60)+'h'+String(m%60).padStart(2,'0')};

  function collecter(){
    const out=[];
    const add=o=>out.push(Object.assign({niveau:'w',quand:'',detail:'',euros:null,action:null},o));
    /* 1. journées : Smart Control (période glissante habituelle) */
    const sc=safe(()=>root.MHControl.analyze({end:today()}),null);
    /* V39.5.2 : contrôle du dernier relevé, calculé d'abord (doublon ROMI_TTE et ancienneté des règles) */
    const r0=safe(()=>root.MHWidget.donnees().releve,null),c0=r0?safe(()=>root.MHControle.analyser(addD(r0.debut,-28)),null):null;
    const ecartReleve=!!(c0&&c0.niveau==='ecart'&&c0.lignes.some(l=>l.cle==='tte'&&l.statut==='ecart'));
    /* rien de plus vieux que le dernier relevé : les périodes déjà payées ne remontent plus */
    const limite=c0?c0.periode.debut:addD(today(),-56);
    const ISO=/^\d{4}-\d{2}-\d{2}$/;
    (sc&&sc.alerts||[]).forEach(a=>{const act=(a.actions||[]).find(x=>x.kind==='day'&&ISO.test(x.target)),k=act?act.target:ISO.test(a.key)?a.key:null;
      if(a.code==='ROMI_TTE'&&ecartReleve)return; /* V39.5.2 : déjà dans la carte « écarts » du relevé */
      add({source:'journees',cle:'SC|'+a.id,id:a.id,ctx:a.code==='ROMI_TTE'?a.result:undefined,code:a.code,jour:k,niveau:a.code==='PAUSE'&&a.level!=='bad'?'i':a.level==='bad'?'b':'w',/* V39.9.7 : pause courte = information, jamais orange */titre:SIMPLE[a.code]||a.title,quand:a.dateLabel||'',detail:a.result==null?'':String(a.result),
        action:k?{libelle:act?'Ouvrir la journée':'Ouvrir la semaine',js:"mhOpenDay('"+k+"')"}:null})});
    /* V39.0.1 : service resté ouvert (arrêt oublié) : à corriger avant tout le reste */
    safe(()=>root.MH30Live.oublies(),[]).forEach(o=>add({source:'journees',cle:'OUBLI|'+o.k,niveau:'b',titre:'Service non arrêté',quand:dFr(o.k),
      detail:'Démarré à '+(o.d.deb||'?')+', jamais arrêté : indique l’heure de fin réelle.',action:{libelle:'Indiquer la fin',js:"MH30Live.terminerOublie('"+o.k+"')"}}));
    /* 2. dernier relevé terminé : Contrôle du mois */
    const r=safe(()=>root.MHWidget.donnees().releve,null),prec=r?safe(()=>addD(r.debut,-28),null):null;
    const c=prec?safe(()=>root.MHControle.analyser(prec),null):null;
    if(c&&c.niveau==='ecart'){
      const per='relevé '+dFr(c.periode.debut).slice(0,5)+' → '+dFr(c.periode.fin).slice(0,5),go={libelle:'Voir le contrôle',js:"MHAccueil38.controle('"+c.periode.debut+"')"};
      /* V39.5.2 : les écarts d'un relevé = une seule carte (une même cause donnait 3 ou 4 lignes) */
      const E=c.lignes.filter(l=>l.statut==='ecart');
      if(E.length){const v=l=>l.unite==='min'?(l.ecart>0?'+':'−')+hm(Math.abs(l.ecart)):l.unite==='eur'?(l.ecart>0?'+':'−')+eur(Math.abs(l.ecart)):(l.ecart>0?'+':'')+l.ecart;
        const src=[...new Set(E.map(l=>l.source).filter(Boolean))].join(' et ')||'la référence';
        add({source:'releve',cle:'CM|ecarts',id:'RELEVE|'+c.periode.debut,ctx:JSON.stringify(E.map(l=>[l.cle,l.mh,l.ref])),niveau:'w',
          titre:E.length+' écart'+(E.length>1?'s':'')+' avec '+(src==='la référence'?src:'le '+src),quand:per,
          detail:E.map(l=>l.libelle+' '+v(l)).join(' · '),euros:E.reduce((t,l)=>t+(Number.isFinite(Number(l.euros))&&l.cle!=='brut'&&l.cle!=='net'?Number(l.euros):0),0)||null,action:go});}
      if(c.taux&&c.taux.ecart)add({source:'releve',cle:'CM|taux',id:'RELEVE_TAUX|'+c.periode.debut,ctx:c.taux.bulletin+'/'+c.taux.reglages,niveau:'w',titre:'Taux horaire différent du bulletin',quand:per,
        detail:'Bulletin '+eur(c.taux.bulletin)+'/h, Réglages '+eur(c.taux.reglages)+'/h.',action:go});
      (c.jours||[]).filter(j=>!j.repris).forEach(j=>add({source:'releve',cle:'CM|j|'+j.date,id:'ROMI_JOUR|'+j.date,niveau:'w',titre:'Journée différente du ROMI1',quand:dFr(j.date),
        detail:'Écart de TTE avec le décompte ROMI1.',action:{libelle:'Ouvrir la journée',js:"mhOpenDay('"+j.date+"')"}}));
    }
    /* V39.1.0 : RC crédité différent des HS converties (majorations comprises), relevés ROMI1 */
    safe(()=>root.MHConversionsRC.releves(),[]).filter(x=>x.statut==='ecart').forEach(x=>add({source:'releve',cle:'RC|'+x.debut,id:'RC_CREDIT|'+x.debut,ctx:x.converties+'/'+(x.rc&&x.rc.acquis),niveau:'w',titre:'Repos compensateur crédité incomplet',
      quand:'ROMI1 '+dFr(x.debut).slice(0,5)+' → '+dFr(x.fin).slice(0,5),detail:'HS converties : '+x.converties+' h ; RC crédité '+x.rc.acquis+' h pour '+x.rc.attendu+' h attendues (majorations comprises).',
      action:{libelle:'Voir dans Paie',js:"tab('paie');setTimeout(()=>{const e=document.getElementById('mhRcSuivi');if(e)e.scrollIntoView({block:'start'})},300)"}}));
    /* V39.9.0 (V40 E3) : anomalies employeur, tous relevés (les écarts du dernier relevé restent dans la carte ci-dessus) */
    safe(()=>root.MHAnomaliesEmployeur.verifications(),[]).filter(v=>!/\|ECARTS\|/.test(v.id)).forEach(add);
    /* V39.9.5 (V40 E4) : prescription proche d'une créance ouverte */
    safe(()=>root.MHCreances.verifications(),[]).forEach(add);
    /* V39.2.0 : règles du transport sanitaire non couvertes par le Smart Control (MHConformite, lecture seule) */
    safe(()=>root.MHConformite.controles(),[]).filter(c=>!(c.data&&(c.data.fin||c.data.debut)&&String(c.data.fin||addD(c.data.debut,13))<limite)&&!(c.jour&&c.jour<limite)).forEach(c=>add({source:'regles',cle:'CF|'+c.cle,id:'REGLE|'+c.cle,ctx:c.detail,niveau:c.niveau,titre:c.titre,quand:c.quand,
      detail:c.detail+(c.source?' ('+c.source+')':''),euros:c.euros==null?null:c.euros,
      action:c.action||(c.jour?{libelle:'Ouvrir la journée',js:"mhOpenDay('"+c.jour+"')"}:c.data&&c.data.debut?{libelle:'Ouvrir la quatorzaine',js:"mhOpenDay('"+c.data.debut+"')"}:null)}));
    /* 3. 14 prochains jours */
    safe(()=>root.MHPlanningAvenir.alertes(),[]).forEach((a,i)=>add({source:'planning',cle:'PL|'+i,id:'PLANNING_'+a.code+'|'+a.k,ctx:a.texte,niveau:a.niveau==='b'?'b':'w',
      titre:a.code==='REPOS'?'Repos de 11 h non respecté':a.code==='AMPLITUDE'?'Amplitude prévue trop longue':'Semaine de plus de 48 h',quand:dFr(a.k),detail:a.texte,
      action:{libelle:'Voir le planning',js:'MHAccueil38.planning()'}}));
    /* 4. cohérence des données, sauvegarde */
    safe(()=>root.MHDiagnostic.controles(),[]).forEach((x,i)=>add({source:'donnees',cle:'DG|'+i,id:'DONNEES_'+x.code+'|'+(x.date||'-'),ctx:x.texte,niveau:'w',titre:x.code==='REGLAGE'?'Réglage manquant':'Saisie incohérente',
      quand:dFr(x.date),detail:x.texte,action:x.date?{libelle:'Ouvrir la journée',js:"mhOpenDay('"+x.date+"')"}:{libelle:'Ouvrir les réglages',js:"tab('reg')"}}));
    const sv=root.__mh39sauvegarde;
    if(sv&&sv.android&&!sv.active)add({source:'donnees',cle:'SV',id:'SAUVEGARDE|inactive',niveau:'i',titre:'Sauvegarde automatique inactive',detail:'Tes données ne sont que sur ce téléphone.',action:{libelle:'Ouvrir les réglages',js:"tab('reg')"}});
    /* V39.4.0 : « C'est bon » (registre MHVu, DB.vus) ; le Smart Control écarte déjà les siens (sc.ignored) */
    valides=(sc&&sc.ignored||[]).map(a=>({id:a.id,ctx:a.code==='ROMI_TTE'?a.result:undefined,titre:SIMPLE[a.code]||a.title,quand:a.dateLabel||''}));
    const actifs=[];
    out.forEach(x=>{if(x.id&&x.source!=='journees'&&safe(()=>root.MHVu.vu(x.id,x.ctx),null))valides.push(x);else actifs.push(x)});
    INDEX=new Map();actifs.concat(valides).forEach(x=>{if(x.id)INDEX.set(x.id,x)});
    return actifs.sort((a,b)=>NIV[a.niveau]-NIV[b.niveau]);
  }
  let valides=[],INDEX=new Map();
  /* phrases simples, par famille du Smart Control */
  const SIMPLE={HORAIRES:'Début ou fin manquant',AMPLITUDE:'Journée trop longue (amplitude)',TTE:'Trop d’heures de travail dans la journée',
    PAUSE:'Pause trop courte',SAISIE:'Pause mal saisie',REPAS:'Panier hors des heures de repas',FERIE:'Jour férié travaillé',
    REPOS:'Repos trop court entre deux services',SEMAINE:'Semaine de plus de 48 h',MOYENNE:'Plus de 46 h par semaine en moyenne',
    NUIT_PAUSE:'Pause de nuit manquante',ROMI_TTE:'Heures différentes du ROMI1'};

  /* « C'est bon » : un appui, sans fenêtre ; avis avec « Annuler » */
  function valider(ids){
    ids=[].concat(ids).filter(id=>INDEX.has(id));
    /* V39.9.5 (V40 E4) : un écart employeur chiffré ne se classe pas d'un « C'est bon » : régularisé, réclamé ou abandonné */
    const chiffres=ids.filter(id=>/^(EMPLOYEUR|PRESCRIPTION)\|/.test(id)&&INDEX.get(id).euros!=null);
    if(chiffres.length&&root.MHCreances){root.MHCreances.demander(chiffres.map(id=>id.replace(/^(EMPLOYEUR|PRESCRIPTION)\|/,'')),()=>rendre());ids=ids.filter(id=>!chiffres.includes(id))}
    if(!ids.length||!root.MHVu)return 0;
    const n=ids.length>1?root.MHVu.ignorerTout(ids.map(id=>({id,contexte:INDEX.get(id).ctx})),'C’est bon'):(root.MHVu.ignorer(ids[0],'C’est bon',INDEX.get(ids[0]).ctx)?1:0);
    if(n){rendre();avis(n>1?n+' points validés':'Validé',()=>{ids.forEach(id=>safe(()=>root.MHVu.retablir(id)));rendre()})}
    return n;
  }
  function retablir(id){const r=safe(()=>root.MHVu.retablir(id),false);rendre();return r}
  function avis(texte,annuler){
    let a=document.getElementById('mh394Avis');
    if(!a){a=document.createElement('div');a.id='mh394Avis';a.setAttribute('role','status');a.setAttribute('aria-live','polite');document.body.appendChild(a)}
    a.innerHTML='<span>'+esc(texte)+'</span>'+(annuler?'<button type="button" data-k="annuler">Annuler</button>':'');
    const b=a.querySelector('button');if(b)b.onclick=()=>{a.classList.remove('on');annuler()};
    a.classList.add('on');clearTimeout(a._t);a._t=setTimeout(()=>a.classList.remove('on'),4000);
  }
  /* état de la sauvegarde (asynchrone) : lu à part, pris au rendu suivant */
  function lireSauvegarde(){safe(()=>root.MHSauvegardeAuto.etat().then(e=>{const avant=JSON.stringify(root.__mh39sauvegarde||null);root.__mh39sauvegarde=e;if(avant!==JSON.stringify(e))rendre()}),null)}

  /* V39.5.2 : le résumé compte les lignes affichées (une famille regroupée sur N jours = 1 ligne), comme la liste */
  function lignesAffichees(l){const vus=new Set();return l.filter(v=>{if(v.source==='journees'&&v.code&&v.id){const g=v.niveau+'|'+v.code;if(vus.has(g))return false;vus.add(g)}return true})}
  /* V39.9.7 (refonte) : un écart employeur chiffré se traite dans l'écran Écarts (statuts nommés), pas ici en double */
  const affichable=v=>!(root.MHEcarts&&v.source==='employeur'&&v.euros!=null&&v.euros>0);
  function resume(l){l=lignesAffichees((l||collecter()).filter(affichable));const b=l.filter(x=>x.niveau==='b').length,w=l.filter(x=>x.niveau==='w').length;
    return {total:l.length,b,w,i:l.length-b-w,texte:!l.length?'Rien à vérifier':(b?b+' à corriger':'')+(b&&w?', ':'')+(w?w+' à vérifier':'')+(!b&&!w?l.length+' pour information':'')}}

  const SOURCES={journees:'Journées',releve:'Dernier relevé',planning:'14 prochains jours',donnees:'Données',regles:'Règles du transport sanitaire'};
  const ok=(ids,lib)=>'<button type="button" class="mh39v-ok" data-k="cest-bon" onclick="MHVerifications.valider('+esc(JSON.stringify([].concat(ids)))+')">'+esc(lib||'C’est bon')+'</button>';
  const bAction=v=>v.action?'<button type="button" class="g" onclick="'+esc(v.action.js)+'">'+esc(v.action.libelle)+'</button>':'';
  const eurosHtml=v=>v.euros!=null&&v.euros!==0?'<em>'+(v.euros>0?'+':'−')+esc(eur(Math.abs(v.euros)))+' brut</em>':'';
  function ligne(v){
    return '<li data-source="'+v.source+'" data-niveau="'+v.niveau+'"'+(v.id?' data-id="'+esc(v.id)+'"':'')+'>'+
      '<div><small>'+esc([v.quand,SOURCES[v.source]].filter(Boolean).join(' · '))+'</small><b>'+esc(v.titre)+'</b>'+(v.detail?'<span>'+esc(v.detail)+'</span>':'')+eurosHtml(v)+'</div>'+
      '<p class="mh39v-b">'+bAction(v)+(v.id&&v.source!=='journees'||v.id&&v.code?ok(v.id):'')+'</p></li>';
  }
  /* même famille sur plusieurs jours : une seule ligne, détail replié, « Tout est bon » */
  function groupe(x){
    const n=x.length,v=x[0];
    return '<li data-source="journees" data-niveau="'+v.niveau+'" data-groupe="'+esc(v.code)+'" data-n="'+n+'">'+
      '<div><small>'+n+' jours · Journées</small><b>'+esc(v.titre)+'</b>'+
      '<details class="mh39v-jours"><summary>Voir les '+n+' jours</summary><ul>'+x.map(y=>'<li data-id="'+esc(y.id)+'"><span><b>'+esc(y.quand)+'</b>'+(y.detail?' · '+esc(y.detail):'')+'</span>'+
        (y.jour?'<button type="button" class="g" onclick="mhOpenDay(\''+y.jour+'\')">Ouvrir</button>':'')+ok(y.id)+'</li>').join('')+'</ul></details></div>'+
      '<p class="mh39v-b">'+ok(x.map(y=>y.id),'Tout est bon')+'</p></li>';
  }
  function blocs(x){
    const par={},res=[];
    x.forEach(v=>{if(v.source==='journees'&&v.code&&v.id){const g=v.niveau+'|'+v.code;if(!par[g]){par[g]=[];res.push(par[g])}par[g].push(v)}else res.push(v)});
    return res.map(b=>Array.isArray(b)?(b.length>1?groupe(b):ligne(b[0])):ligne(b));
  }
  function html(){
    const l=collecter().filter(affichable),r=resume(l);
    let h='<div class="card mh39v" data-k="verifications"><h2>À regarder</h2><p class="mh39v-r" data-k="resume" data-n="'+(r.b?'b':r.w?'w':'ok')+'">'+
      (r.total?esc(r.texte)+'. Corrige ou dis que c’est bon.':'Rien à regarder : journées, dernier relevé, planning et données en ordre.')+'</p>';
    if(l.length){
      [['b','À corriger'],['w','À vérifier'],['i','Pour information']].forEach(([n,t])=>{const x=l.filter(y=>y.niveau===n);if(!x.length)return;
        const b=blocs(x);
        h+='<h3 class="mh39v-t" data-niveau="'+n+'">'+t+' <small>('+x.length+')</small></h3><ul class="mh39v-l">'+b.slice(0,30).join('')+'</ul>'+
          (b.length>30?'<p class="mut">… et '+(b.length-30)+' autre(s).</p>':'');
      });
    }
    if(valides.length)h+='<details class="mh39v-valides" data-k="valides"><summary>Déjà validés ('+valides.length+')</summary><ul>'+
      valides.map(v=>'<li data-id="'+esc(v.id)+'"><span>'+esc([v.quand,v.titre].filter(Boolean).join(' · '))+'</span><button type="button" class="g" onclick="MHVerifications.retablir('+esc(JSON.stringify(v.id))+')">Annuler</button></li>').join('')+'</ul></details>';
    return h+'</div>';
  }
  function css(){if(document.getElementById('mh39vCss'))return;const s=document.createElement('style');s.id='mh39vCss';s.textContent=
    '.mh39v .mh39v-r{font-weight:700;font-size:15px;margin:4px 0 8px}.mh39v .mh39v-r[data-n="b"]{color:var(--bad,#c62828)}.mh39v .mh39v-r[data-n="w"]{color:var(--warn,#b26a00)}'+
    '.mh39v .mh39v-t{font-size:14px;margin:12px 0 4px}.mh39v .mh39v-t small{color:var(--dim);font-weight:500}'+
    '.mh39v .mh39v-l{list-style:none;margin:0;padding:0}.mh39v .mh39v-l li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}'+
    '.mh39v .mh39v-l li:first-child{border-top:none}.mh39v .mh39v-l li>div{min-width:0;display:flex;flex-direction:column;gap:2px;overflow-wrap:break-word}'+
    '.mh39v .mh39v-l small{color:var(--dim);font-size:12px}.mh39v .mh39v-l span{font-size:13px}.mh39v .mh39v-l em{font-style:normal;font-weight:700;font-size:13px}'+
    '.mh39v .mh39v-l button{min-height:44px;padding:6px 12px;margin:0;font-size:13px;max-width:130px;white-space:normal;line-height:1.2}'+
    '.mh39v .mh39v-l li[data-niveau="b"]>div>b{color:var(--bad,#c62828)}'+
    /* V39.4.0 : deux boutons sous le texte (action, C'est bon), groupes repliés, validés */
    '.mh39v .mh39v-l>li{grid-template-columns:minmax(0,1fr)}.mh39v .mh39v-b{display:flex;gap:8px;margin:4px 0 0;flex-wrap:wrap}'+
    '.mh39v .mh39v-b button{flex:1 1 140px;max-width:none;min-height:48px;border-radius:24px}'+
    '.mh39v button.mh39v-ok,.mh394-al button.mh39v-ok{background:var(--m-p,#2e7d4f);color:var(--m-onp,#fff);border:0;font-weight:700}'+
    /* V39.4.1 : alertes de Saisie (app-ui.js renderDay) */
    '.mh394-al .mh394-alb{display:flex;gap:8px;margin:10px 0 0;flex-wrap:wrap}.mh394-al .mh394-alb button{flex:1 1 140px;min-height:48px;border-radius:24px;margin:0;width:auto;font-size:15px}'+
    '.mh394-alv{display:flex;align-items:center;gap:8px;margin:6px 0}.mh394-alv button{width:auto;min-height:44px;margin:0;padding:6px 14px;border-radius:22px}'+
    '.mh39v .mh39v-jours summary{cursor:pointer;padding:8px 0;font-size:14px;font-weight:600}.mh39v .mh39v-jours ul,.mh39v-valides ul{list-style:none;margin:0;padding:0}'+
    '.mh39v .mh39v-jours li,.mh39v-valides li{display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--line)}'+
    '.mh39v .mh39v-jours li>span,.mh39v-valides li>span{flex:1;min-width:0;font-size:13px}.mh39v .mh39v-jours li button,.mh39v-valides li button{min-height:44px;padding:6px 12px;margin:0;font-size:13px;border-radius:22px;width:auto}'+
    '.mh39v-valides{margin-top:12px}.mh39v-valides summary{cursor:pointer;padding:10px 0;font-weight:600;color:var(--dim)}'+
    '#mh394Avis{display:flex;align-items:center;gap:12px}#mh394Avis>span{flex:1}#mh394Avis button{background:none;border:0;color:var(--m-pc,#d0bcff);font-weight:700;font-size:15px;min-height:44px;padding:0 8px;margin:0;width:auto;pointer-events:auto}#mh394Avis.on{pointer-events:auto}';
    document.head.appendChild(s)}
  function rendre(){
    try{
      const sec=document.getElementById('s-analyse');if(!sec)return;css();
      const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild,ancien=sec.querySelector('[data-k="verifications"]');
      const ec=sec.querySelector('[data-k="ecarts-employeur"]');   /* V39.9.7 : sous le panneau Écarts s'il existe */
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.replaceWith(neuf)}else if(ec)ec.after(neuf);else sec.insertBefore(neuf,sec.firstChild);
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
  root.MHVerifications={version:V,collecter,resume,html,rendre,valider,retablir,valides:()=>valides.slice()};
})(typeof window!=='undefined'?window:globalThis);
