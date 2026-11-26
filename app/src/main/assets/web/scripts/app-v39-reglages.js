/*
 * MesHeures V39.0.0 : Réglages pré-remplis depuis le dernier bulletin importé.
 *
 * Le bulletin donne le taux horaire, le taux de l'habillage et l'ancienneté. Avant, il fallait les recopier à la main
 * dans Réglages (et une faute de frappe faussait toutes les estimations). Ici, une carte en tête de Réglages compare
 * le dernier bulletin (mois le plus récent) aux Réglages et propose de reprendre les valeurs différentes.
 *  - rien n'est modifié sans confirmation ; les anciennes valeurs sont gardées dans DB.s.reglagesAvant ;
 *  - l'ancienneté n'est pas modifiable par ce biais (elle découle de la date d'embauche) : affichée pour contrôle ;
 *  - aucun bulletin : la carte explique quoi importer.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>v!==null&&v!==''&&Number.isFinite(Number(v));
  const eur=v=>Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:4})+' €';
  const mFr=m=>safe(()=>root.MHPeriode.mFr(m),m);
  /* champs repris : clé Réglages, libellé, champ du bulletin, tolérance */
  const CHAMPS=[
    {cle:'taux',libelle:'Taux horaire',bul:'taux',unite:'€/h',tol:0.005},
    {cle:'habT',libelle:'Taux habillage',bul:'habillageRate',unite:'€/h',tol:0.005}];

  function dernier(){
    const l=safe(()=>DB.bulletins,[])||[];
    return l.filter(b=>b&&/^\d{4}-\d{2}$/.test(String(b.mois||''))).sort((a,b)=>String(a.mois).localeCompare(String(b.mois))).pop()||null;
  }
  function comparer(){
    const b=dernier();if(!b)return null;const s=safe(()=>DB.s,{})||{};
    const lignes=CHAMPS.map(c=>{const bv=num(b[c.bul])&&Number(b[c.bul])>0?Number(b[c.bul]):null,rv=num(s[c.cle])?Number(s[c.cle]):null;
      return Object.assign({},c,{bulletin:bv,reglages:rv,statut:bv==null?'nc':rv!=null&&Math.abs(bv-rv)<c.tol?'ok':'ecart'})});
    /* ancienneté : années du bulletin, années calculées depuis la date d'embauche à la fin du mois du bulletin */
    let anc=null;
    if(num(b.anciennete)){const fin=b.mois+'-28',a=safe(()=>calcAnc(s.emb,fin),null);
      anc={bulletin:Number(b.anciennete),calcul:a?a.y:null,emb:s.emb||null,statut:a&&a.y===Number(b.anciennete)?'ok':'ecart'}}
    return {mois:b.mois,libelle:mFr(b.mois),lignes,anc,ecarts:lignes.filter(l=>l.statut==='ecart')};
  }

  const dlg=()=>root.MHDialogue;
  const confirmer=(o,natif)=>dlg()?dlg().confirmer(o):Promise.resolve(root.confirm(natif));
  async function reprendre(){
    const c=comparer();if(!c||!c.ecarts.length)return false;
    const msg='Bulletin de '+c.libelle+' :\n'+c.ecarts.map(l=>'• '+l.libelle+' : '+eur(l.bulletin)+(l.reglages!=null?' (Réglages : '+eur(l.reglages)+')':' (non réglé)')).join('\n')+
      '\n\nToutes les estimations (passées et futures) seront recalculées avec ces valeurs. Les anciennes sont gardées.';
    if(!await confirmer({titre:'Reprendre le bulletin',message:msg,action:'Utiliser le bulletin',annuler:'Garder mes réglages'},msg))return false;
    const avant={le:new Date().toISOString(),source:'bulletin '+c.mois};
    c.ecarts.forEach(l=>{avant[l.cle]=l.reglages;DB.s[l.cle]=l.bulletin});
    DB.s.reglagesAvant=avant;
    try{save()}finally{try{mhRefresh('reglages')}catch(e){}rendre()}
    return true;
  }
  async function annuler(){
    const a=safe(()=>DB.s.reglagesAvant,null);if(!a)return false;
    const cles=CHAMPS.map(c=>c.cle).filter(k=>k in a);
    const msg='Revenir aux valeurs d’avant la reprise du '+a.source+' ?\n'+cles.map(k=>'• '+CHAMPS.find(c=>c.cle===k).libelle+' : '+(a[k]==null?'non réglé':eur(a[k]))).join('\n');
    if(!await confirmer({titre:'Annuler la reprise',message:msg,action:'Revenir',annuler:'Garder'},msg))return false;
    cles.forEach(k=>{if(a[k]==null)delete DB.s[k];else DB.s[k]=a[k]});delete DB.s.reglagesAvant;
    try{save()}finally{try{mhRefresh('reglages')}catch(e){}rendre()}
    return true;
  }

  function html(){
    const c=comparer();
    let h='<div class="card mh39r" data-k="reglages-bulletin"><h2>📄 Depuis ton bulletin</h2>';
    if(!c)return h+'<p class="mut" data-k="etat" data-etat="absent">Importe ton dernier bulletin (onglet Bulletins) : MesHeures proposera d’y reprendre ton taux horaire et le taux de l’habillage, sans recopie.</p></div>';
    const ok=!c.ecarts.length;
    h+='<p data-k="etat" data-etat="'+(ok?'ok':'ecart')+'">'+(ok?'✅ Réglages conformes au bulletin de '+esc(c.libelle)+'.':'🟠 '+c.ecarts.length+' valeur'+(c.ecarts.length>1?'s':'')+' différente'+(c.ecarts.length>1?'s':'')+' du bulletin de '+esc(c.libelle)+'.')+'</p><ul class="mh39r-l">';
    c.lignes.forEach(l=>{h+='<li data-cle="'+l.cle+'" data-statut="'+l.statut+'"><span>'+esc(l.libelle)+'</span><b>'+(l.bulletin!=null?esc(eur(l.bulletin)):'non lu')+'</b><small>'+
      (l.statut==='ok'?'identique':l.statut==='nc'?'absent du bulletin':'Réglages : '+(l.reglages!=null?esc(eur(l.reglages)):'non réglé'))+'</small></li>'});
    if(c.anc)h+='<li data-cle="anciennete" data-statut="'+c.anc.statut+'"><span>Ancienneté</span><b>'+c.anc.bulletin+' ans</b><small>'+
      (c.anc.statut==='ok'?'identique':c.anc.calcul==null?'date d’embauche non réglée':'MesHeures : '+c.anc.calcul+' ans, vérifie la date d’embauche')+'</small></li>';
    h+='</ul>';
    if(!ok)h+='<button type="button" class="p" data-k="reprendre" onclick="MHReglagesBulletin.reprendre()">Utiliser les valeurs du bulletin</button>';
    if(safe(()=>DB.s.reglagesAvant,null))h+='<button type="button" class="g" data-k="annuler" onclick="MHReglagesBulletin.annuler()">Revenir aux valeurs d’avant</button>';
    return h+'</div>';
  }
  function css(){if(document.getElementById('mh39rCss'))return;const s=document.createElement('style');s.id='mh39rCss';s.textContent=
    '.mh39r .mh39r-l{list-style:none;margin:6px 0 10px;padding:0}.mh39r .mh39r-l li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;padding:8px 0;border-top:1px solid var(--line)}'+
    '.mh39r .mh39r-l li:first-child{border-top:none}.mh39r .mh39r-l small{grid-column:1/-1;color:var(--dim);font-size:12px}.mh39r .mh39r-l li[data-statut="ecart"] small{color:var(--warn,#b26a00)}'+
    '.mh39r button{width:100%;min-height:48px;margin-top:6px}';document.head.appendChild(s)}
  function rendre(){
    try{const sec=document.getElementById('s-reg');if(!sec)return;css();
      const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild,ancien=sec.querySelector('[data-k="reglages-bulletin"]');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.innerHTML=neuf.innerHTML}else sec.insertBefore(neuf,sec.firstChild);
    }catch(e){console.warn('MesHeures réglages bulletin',e)}
  }
  if(root.document&&root.document.addEventListener){
    let prevu=0;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=0;rendre()},60)};
    const boot=()=>{rendre();const sec=document.getElementById('s-reg');
      if(sec&&typeof MutationObserver==='function')new MutationObserver(()=>{if(!sec.querySelector('[data-k="reglages-bulletin"]'))planifier()}).observe(sec,{childList:true})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
    document.addEventListener('mh30:data-invalidated',planifier);
  }
  root.MHReglagesBulletin={version:V,CHAMPS,comparer,reprendre,annuler,html,rendre};
})(typeof window!=='undefined'?window:globalThis);
