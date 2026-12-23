/*
 * MesHeures V38.0.0 (chantier 4) : Accueil en trois blocs.
 *   1. Ma journée : le bloc « Aujourd'hui » existant (inchangé) ;
 *   2. Ma quatorzaine : TTE retenu / objectif, restant ou HS, brut estimé (MH31.quatorzaine, même calcul que le bandeau) ;
 *   3. Ma paie : net à payer estimé du relevé de 4 semaines en cours (même valeur que le widget : MHWidget.donnees().releve),
 *      verdict du Contrôle du mois sur le dernier relevé terminé (MHControle), alertes des 14 prochains jours
 *      (MHPlanningAvenir).
 * Le reste de l'Accueil (Smart Control, Pilotage, Intelligence, Compteur heures) passe dans « Tout le détail », replié
 * par défaut (état retenu sur l'appareil). Aucune donnée calculée ici : lecture des modules existants.
 */
(function(root){
  'use strict';
  const V='2.0.0',CLE='mh38_accueil_detail';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const hm=m=>{m=Math.round(Number(m)||0);return Math.floor(m/60)+'h'+pad(m%60)};
  const dC=k=>String(k||'').slice(8,10)+'/'+String(k||'').slice(5,7);
  const eur=c=>{const v=Math.round(c)/100,t=Math.abs(v).toFixed(2).split('.');return (v<0?'−':'')+t[0].replace(/\B(?=(\d{3})+(?!\d))/g,'\u202f')+','+t[1]+'\u00a0€'};   /* V39.9.7 : au centime, comme l’écran Paie */
  const NB=' ';

  /* V39.9.7 (refonte) : un chiffre principal par carte, le contexte dessous, sans pictogramme ni couleur de statut */
  function quatorzaine(){
    const q=safe(()=>root.MH31.quatorzaine(),null);if(!q||!q.start)return '';
    const pct=q.objective>0?Math.min(100,Math.max(0,q.actual/q.objective*100)):0;
    const hs=(q.h25||0)+(q.h50||0);
    /* V40.3.0 : « de travail effectif » montrait la base des HS (congés payés compris, saisis d'avance compris : 35h00 de plus
       pour une semaine de congés). Travail seul en grand ; congés comptés pour les HS sur une ligne à part (Cass. soc.
       10/09/2025, n° 23-14.455 ; décompte sur deux semaines : 07/01/2026, n° 24-19.410) ; la barre reste la base des HS. */
    const trav=q.travail!=null?q.travail:q.actual,cong=Math.max(0,(q.actual||0)-trav);
    return '<div class="mh31-card mh38h mh40r-c" data-k="ma-quatorzaine"><span class="mh40r-ctx">Quatorzaine · '+dC(q.start)+' → '+dC(q.end)+'</span>'+
      '<div class="mh40r-fait"><b class="mh38h-big">'+hm(trav)+'</b><span>de travail effectif</span></div>'+
      (cong>0?'<span class="mh40r-ctx" data-k="conges-hs">+ '+hm(cong)+' de congés payés comptés pour les heures sup, soit '+hm(q.actual)+' retenues</span>':'')+
      '<div class="mh31-bar mh40r-bar" aria-hidden="true"><i style="width:'+pct.toFixed(1)+'%"></i></div>'+
      '<div class="mh40r-det"><span>HS à partir de '+hm(q.objective)+'</span><span>'+(hs>0?'HS 25'+NB+'% '+hm(q.h25)+' · 50'+NB+'% '+hm(q.h50):'reste '+hm(q.gap)+' · HS 0h00')+'</span></div></div>';
  }

  function paie(){
    const w=safe(()=>root.MHWidget.donnees(),null),r=w&&w.releve;
    if(!r)return '';
    const E=safe(()=>root.MHPaieBulletin.estimations(r.debut),null);
    let h='<div class="mh31-card mh38h mh40r-c" data-k="ma-paie"><span class="mh40r-ctx">Paie du relevé · '+dC(r.debut)+' → '+dC(r.fin)+'</span>';
    /* deux chiffres distincts, mêmes que l'écran Paie (MHPaieBulletin.estimations) : à ce jour en grand, fin prévue dessous */
    if(r.bulletinNetCents!=null)h+='<div class="mh40r-fait"><b class="mh38h-big" data-k="net">'+eur(r.bulletinNetCents)+'</b><span>net payé</span></div>';
    else if(E&&!E.termine&&E.aCeJour.net!=null){
      h+='<div class="mh40r-fait" data-k="a-ce-jour"><b class="mh38h-big">'+eur(Math.round(E.aCeJour.net*100))+'</b><span>net à ce jour, pour '+hm(E.aCeJour.tte)+' faites</span></div>';
      if(E.fin.net!=null){h+='<div class="mh40r-ligne" data-k="net"><span>Fin du relevé prévue le '+dC(r.fin)+'</span><b>'+eur(Math.round(E.fin.net*100))+' net</b></div>';
        /* V40.1.3 : d'où vient l'écart entre les deux montants (hypothèses affichées) */
        const X=safe(()=>root.MHPaieBulletin.explication(E),[]);
        if(X.length)h+='<ul class="mh40r-expl" data-k="ecart-fin">'+X.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';}
    }
    else if(E&&E.fin.net!=null)h+='<div class="mh40r-fait"><b class="mh38h-big" data-k="net">'+eur(Math.round(E.fin.net*100))+'</b><span>'+(E.termine?'net estimé':'net, fin prévue')+'</span></div>';
    else if(r.totalCents!=null)h+='<div class="mh40r-fait"><b class="mh38h-big" data-k="net">'+eur(r.totalCents)+'</b><span>net estimé</span></div>';
    if(r.totalCents==null&&r.bulletinNetCents==null)h+='<div class="mh31-note">Net : règle le coefficient du net dans Réglages.</div>';
    return h+'</div>';
  }

  /* ouvert : choix retenu, ou ouvert le temps de la session par un lien qui mène à un bloc du détail */
  let ouvertSession=false;
  function ouvert(){return ouvertSession||safe(()=>localStorage.getItem(CLE)==='1',false)}
  /* un lien vers un bloc du détail (Compteur heures depuis l'Assistant paie, Smart Control…) l'ouvre avant de défiler */
  if(root.Element&&root.Element.prototype&&!root.Element.prototype.scrollIntoView.__mh38h){
    const o=root.Element.prototype.scrollIntoView;
    const w=function(){try{const d=this.closest&&this.closest('details[data-k="tout-le-detail"]');if(d&&!d.open){ouvertSession=true;d.open=true}
      /* V39.9.8 : le détail est dans l'écran Paie : y aller d'abord */
      const sp=d&&d.closest('#s-paie');if(sp&&!sp.classList.contains('on')&&typeof root.tab==='function')root.tab('paie');
      const g=d&&d.closest('details[data-groupe]');if(g&&!g.open){g.__auto=true;g.open=true}}catch(e){}return o.apply(this,arguments)};
    w.__mh38h=true;root.Element.prototype.scrollIntoView=w;
  }
  function detail(contenu){
    return '<details class="mh38h-det" data-k="tout-le-detail"'+(ouvert()?' open':'')+' ontoggle="MHAccueil38.retenir(this.open)">'+
      '<summary>Contrôle et pilotage <small>Smart Control, pilotage, intelligence, compteur d’heures</small></summary>'+contenu+'</details>';
  }
  function retenir(o){if(!o)ouvertSession=false;if(o&&ouvertSession)return;safe(()=>localStorage.setItem(CLE,o?'1':'0'))}

  /* navigation : écran Paie sur le relevé contrôlé ; Planning, vue Prévu */
  function controle(debut){
    safe(()=>{if(typeof DB!=='undefined'&&DB.per){DB.per.start=debut;DB.per.nb=mhQuatorzaine.payPeriod(debut).nb||2}});
    safe(()=>tab('paie'));safe(()=>{if(typeof renderPay==='function')renderPay()});
    setTimeout(()=>safe(()=>{const e=document.querySelector('[data-k="controle"]');e&&e.scrollIntoView({block:'start'})}),80);
  }
  function planning(){
    safe(()=>tab('mois'));
    setTimeout(()=>safe(()=>{const b=document.querySelector('#s-mois [data-k="seg-prevu"]');b&&b.click();
      setTimeout(()=>safe(()=>{root.MHPrevu&&root.MHPrevu.onglet&&root.MHPrevu.onglet('planning');
        setTimeout(()=>safe(()=>{const e=document.querySelector('[data-k="planning-avenir"]');e&&e.scrollIntoView({block:'start'})}),120)}),120)}),60);
  }

  function css(){if(!root.document||document.getElementById('mh38hCss'))return;const s=document.createElement('style');s.id='mh38hCss';s.textContent=
    '.mh38h .mh38h-big{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}.mh38h .mh38h-big small{font-size:12px;font-weight:600;color:var(--dim)}'+
    '.mh38h-l{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:44px;margin:10px 0 0;padding:10px 12px;border-radius:13px;'+
      'border:1px solid var(--line);background:transparent;color:var(--txt);text-align:left;font-size:13px;font-weight:600;line-height:1.3}'+
    '.mh38h-l span{min-width:0;overflow-wrap:break-word}.mh38h-l em{font-style:normal;color:var(--dim)}'+
    '.mh38h-l[data-ton="warn"]{border-color:#b26a00}.mh38h-l[data-ton="bad"]{border-color:var(--bad,#c62828)}'+
    '.mh38h-det{margin:12px 0 0}.mh38h-det>summary{cursor:pointer;list-style:none;min-height:44px;display:flex;flex-direction:column;justify-content:center;'+
      'padding:10px 14px;border:1px solid var(--line);border-radius:16px;font-weight:700;font-size:14px}'+
    '.mh38h-det>summary::-webkit-details-marker{display:none}.mh38h-det>summary small{font-weight:500;color:var(--dim);font-size:12px}'+
    '.mh38h-det>summary::after{content:"▾";position:absolute;right:28px}.mh38h-det[open]>summary::after{content:"▴"}.mh38h-det{position:relative}';
    document.head.appendChild(s)}
  css();
  root.MHAccueil38={version:V,quatorzaine,paie,detail,retenir,controle,planning};
})(typeof window!=='undefined'?window:globalThis);
