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
  const V='1.0.0',CLE='mh38_accueil_detail';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const hm=m=>{m=Math.round(Number(m)||0);return Math.floor(m/60)+'h'+pad(m%60)};
  const dC=k=>String(k||'').slice(8,10)+'/'+String(k||'').slice(5,7);
  const eur=c=>(Math.round(c/100)).toLocaleString('fr-FR').replace(/ | /g,' ')+' €';
  const NB=' ';

  function quatorzaine(){
    const q=safe(()=>root.MH31.quatorzaine(),null);if(!q||!q.start)return '';
    const pct=q.objective>0?Math.min(100,Math.max(0,q.actual/q.objective*100)):0;
    const hs=(q.h25||0)+(q.h50||0);
    return '<div class="mh31-card mh38h" data-k="ma-quatorzaine"><div class="mh31-card-head"><div><span class="mh31-eyebrow">MA QUATORZAINE</span><b>'+dC(q.start)+' → '+dC(q.end)+'</b></div>'+
      '<span class="mh38h-big">'+hm(q.actual)+' <small>/ '+hm(q.objective)+'</small></span></div>'+
      '<div class="mh31-bar"><i style="width:'+pct.toFixed(1)+'%"></i></div>'+
      '<div class="mh31-bar-cap"><span>'+(hs>0?'HS 25'+NB+'% '+hm(q.h25)+' · HS 50'+NB+'% '+hm(q.h50):'Restant '+hm(q.gap)+' avant HS')+'</span>'+
      '</div></div>'; /* V39.5.2 : brut retiré (doublon de la carte Ma paie) */
  }

  function paie(){
    const w=safe(()=>root.MHWidget.donnees(),null),r=w&&w.releve;
    const prec=r?safe(()=>addD(r.debut,-28),null):null,c=prec?safe(()=>root.MHControle.analyser(prec),null):null;
    const al=safe(()=>root.MHPlanningAvenir.alertes(),[])||[];
    if(!r&&!c&&!al.length)return '';
    let h='<div class="mh31-card mh38h" data-k="ma-paie"><div class="mh31-card-head"><div><span class="mh31-eyebrow">MA PAIE</span><b>'+
      (r?dC(r.debut)+' → '+dC(r.fin):'Relevé en cours')+'</b></div>';
    /* V39.5.2 : deux chiffres bien distincts, mêmes que l'écran Paie (MHPaieBulletin.estimations) */
    const E=r?safe(()=>root.MHPaieBulletin.estimations(r.debut),null):null;
    if(r&&r.bulletinNetCents!=null)h+='<span class="mh38h-big" data-k="net">'+eur(r.bulletinNetCents)+'<small> net payé</small></span>';
    else if(E&&E.fin.net!=null)h+='<span class="mh38h-big" data-k="net">'+eur(Math.round(E.fin.net*100))+'<small> '+(E.termine?'net estimé':'fin prévue')+'</small></span>';
    else if(r&&r.totalCents!=null)h+='<span class="mh38h-big" data-k="net">'+eur(r.totalCents)+'<small> net estimé</small></span>';
    h+='</div>';
    if(E&&!E.termine&&r.bulletinNetCents==null&&E.aCeJour.net!=null)h+='<div class="mh31-bar-cap" data-k="a-ce-jour"><span>À ce jour : <b>'+eur(Math.round(E.aCeJour.net*100))+'</b> net pour '+hm(E.aCeJour.tte)+' faites</span><span>fin prévue le '+dC(r.fin)+'</span></div>';
    if(r&&r.totalCents==null&&r.bulletinNetCents==null)h+='<div class="mh31-note">Net : règle le coefficient du net dans Réglages.</div>';
    const ligne=(ton,txt,go,k)=>'<button type="button" class="mh38h-l" data-ton="'+ton+'" data-k="'+k+'" onclick="'+go+'"><span>'+txt+'</span><em>›</em></button>';
    if(c){
      const t=c.niveau==='ok'?'✅ Dernier relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin)+' : tout concorde'
        :c.niveau==='nc'?'ℹ️ Dernier relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin)+' : importe le bulletin ou le ROMI1 pour le contrôler'
        :'🟠 Dernier relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin)+' : '+(c.ecarts?c.ecarts+' écart'+(c.ecarts>1?'s':''):'points à vérifier')+(c.totalEuros?' ('+(c.totalEuros>0?'+':'−')+eur(Math.abs(c.totalEuros)*100).replace(/^-/,'')+' brut)':'');
      h+=ligne(c.niveau==='ecart'?'warn':c.niveau==='ok'?'ok':'info',esc(t),"MHAccueil38.controle('"+c.periode.debut+"')",'controle');
    }
    const rouges=al.filter(a=>a.niveau==='b').length;
    if(al.length)h+=ligne(rouges?'bad':al.length?'warn':'ok',al.length?(rouges?'🔴 ':'🟠 ')+al.length+' alerte'+(al.length>1?'s':'')+' sur les 14 prochains jours : '+esc(al[0].texte):'✅ 14 prochains jours : repos, amplitude et 48 h respectés',
      'MHAccueil38.planning()','alertes');
    /* V39 : une ligne vers la liste unique des Vérifications (onglet Analyse) */
    const v=safe(()=>root.MHVerifications.resume(),null);
    if(v)h+=ligne(v.b?'bad':v.w?'warn':'ok',(v.b?'🔴 ':v.w?'🟠 ':'✅ ')+'Vérifications : '+esc(v.total?v.texte:'rien à vérifier'),"tab('analyse')",'verifications');
    return h+'</div>';
  }

  /* ouvert : choix retenu, ou ouvert le temps de la session par un lien qui mène à un bloc du détail */
  let ouvertSession=false;
  function ouvert(){return ouvertSession||safe(()=>localStorage.getItem(CLE)==='1',false)}
  /* un lien vers un bloc du détail (Compteur heures depuis l'Assistant paie, Smart Control…) l'ouvre avant de défiler */
  if(root.Element&&root.Element.prototype&&!root.Element.prototype.scrollIntoView.__mh38h){
    const o=root.Element.prototype.scrollIntoView;
    const w=function(){try{const d=this.closest&&this.closest('details[data-k="tout-le-detail"]');if(d&&!d.open){ouvertSession=true;d.open=true}}catch(e){}return o.apply(this,arguments)};
    w.__mh38h=true;root.Element.prototype.scrollIntoView=w;
  }
  function detail(contenu){
    return '<details class="mh38h-det" data-k="tout-le-detail"'+(ouvert()?' open':'')+' ontoggle="MHAccueil38.retenir(this.open)">'+
      '<summary>Tout le détail <small>Smart Control, pilotage, intelligence, compteur d’heures</small></summary>'+contenu+'</details>';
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
