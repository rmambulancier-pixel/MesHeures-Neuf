/*
 * MesHeures V39.1.0 : suivi des heures supplémentaires converties en repos compensateur (RC), relevé par relevé.
 *
 * Source : les relevés ROMI1 enregistrés (MH_ROMI.list), seule pièce qui distingue HS éligibles, payées et converties.
 * Lecture seule : aucun relevé, aucune journée ni aucun réglage n'est modifié.
 *
 * Pour chaque relevé :
 *  - HS 125 % et 150 % : éligibles, payées, converties en RC (lues ; « converties » déduites d'éligibles − payées
 *    seulement quand le relevé ne les donne pas, et signalées comme déduites) ;
 *  - RC crédité attendu : majorations comprises (1 h à 25 % = 1h15 de repos, 1 h à 50 % = 1h30), comparé au « RC acquis »
 *    du relevé (écart > 0,05 h signalé) ;
 *  - solde RC : solde précédent + acquis − pris = solde du relevé (contrôle d'enchaînement) ;
 *  - valeur estimée des heures converties : ce qu'elles auraient rapporté payées (taux horaire du bulletin du mois de fin
 *    du relevé, sinon des Réglages), estimation brute.
 * Cadre (CADRE_TXT) : l'accord-cadre du 4 mai 2000 (art. 3.2) exigeait une demande écrite du salarié ; l'accord du
 * 16/06/2016 (art. 8-B), qui l'a remplacé, renvoie à un accord d'entreprise ou à défaut à l'employeur si le CSE ne s'y
 * oppose pas (C. trav. L3121-33, L3121-37). L'application ne peut pas vérifier ces conditions : elle les rappelle, sans
 * conclure à une irrégularité. (Avant V39.1.0, l'Assistant ROMI1 affirmait que seule la demande écrite rendait la
 * conversion régulière.)
 *
 * Dossier : « Ajouter au Dossier » (après confirmation) enregistre un constat par relevé converti (id RC-début_fin,
 * mis à jour si le relevé change), niveau « à vérifier », ou « critique » si le RC crédité ne correspond pas aux heures
 * converties. Les constats non C18 ne sont jamais retirés par les contrôles quotidiens (app-core, app-evidence).
 */
(function(root){
  'use strict';
  const V='1.0.0',TOL=0.05;
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(Number(v));
  const N=v=>num(v)?Number(v):null;
  const r2=v=>Math.round(v*100)/100;
  const hm=h=>{if(h==null)return '—';const m=Math.round(Math.abs(h)*60);return (h<0?'−':'')+Math.floor(m/60)+'h'+String(m%60).padStart(2,'0')};
  const eur=v=>v==null?'—':(Math.round(v*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const dFr=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''))?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'—';
  const mFr=m=>safe(()=>root.MHPeriode.mFr(m),m);
  const CADRE='Code du travail, art. L3121-33 et L3121-37 ; accord du 16/06/2016 (transport sanitaire), art. 8-B ; accord-cadre du 4/05/2000, art. 3.2';
  const CADRE_TXT='Cadre à vérifier : l’accord-cadre du 4 mai 2000 (art. 3.2) soumettait ce remplacement à une demande écrite du salarié ; l’accord du 16 juin 2016 (art. 8-B), qui l’a remplacé, renvoie à un accord d’entreprise ou, à défaut, à la décision de l’employeur si le CSE ne s’y oppose pas (Code du travail, art. L3121-33 et L3121-37). MesHeures ne connaît ni l’accord de ton entreprise ni une éventuelle demande de ta part.';

  function taux(fin){
    /* bulletin du mois de fin du relevé, sinon le plus récent avant lui, sinon les Réglages */
    const m=String(fin||'').slice(0,7),l=(safe(()=>DB.bulletins,[])||[]).filter(x=>x&&/^\d{4}-\d{2}$/.test(String(x.mois||''))&&x.mois<=m&&num(x.taux)&&Number(x.taux)>0)
      .sort((a,b)=>String(a.mois).localeCompare(String(b.mois))),b=l.pop();
    if(b)return {valeur:Number(b.taux),source:'bulletin de '+mFr(b.mois)};
    const t=safe(()=>Number(DB.s.taux),0);return t>0?{valeur:t,source:'Réglages (taux actuel)'}:null;
  }
  function convertie(elig,payee,lue){
    if(lue!=null)return {h:lue,deduite:false};
    if(elig!=null&&payee!=null)return {h:Math.max(0,r2(elig-payee)),deduite:true};
    if(elig!=null&&payee==null&&elig>0)return {h:null,deduite:false};
    return {h:0,deduite:false};
  }
  function releves(){
    const l=safe(()=>(root.MH_ROMI.list()||[]).filter(r=>r&&/^\d{4}-\d{2}-\d{2}$/.test(String(r.periodStart||''))&&/^\d{4}-\d{2}-\d{2}$/.test(String(r.periodEnd||''))),[]);
    return l.sort((a,b)=>String(a.periodStart).localeCompare(String(b.periodStart))).map(r=>{
      const e125=N(r.hs125EligibleH),p125=N(r.hs125PaidH),e150=N(r.hs150EligibleH),p150=N(r.hs150PaidH);
      const c125=convertie(e125,p125,N(r.hs125ToRcH)),c150=convertie(e150,p150,N(r.hs150ToRcH));
      const attendu=c125.h!=null&&c150.h!=null?r2(c125.h*1.25+c150.h*1.5):null,acquis=N(r.rcAcquiredH);
      const ecartRc=attendu!=null&&acquis!=null?r2(acquis-attendu):null;
      const prec=N(r.rcPreviousH),pris=N(r.rcTakenH),solde=N(r.rcBalanceH);
      const soldeAttendu=prec!=null&&acquis!=null?r2(prec+acquis-(pris||0)):null;
      const ecartSolde=soldeAttendu!=null&&solde!=null?r2(solde-soldeAttendu):null;
      const t=taux(r.periodEnd);
      const valeur=t&&c125.h!=null&&c150.h!=null?r2((c125.h*1.25+c150.h*1.5)*t.valeur):null;
      const converties=(c125.h||0)+(c150.h||0);
      return {debut:r.periodStart,fin:r.periodEnd,fichier:r.fileName||'',
        h125:{eligibles:e125,payees:p125,converties:c125.h,deduite:c125.deduite},h150:{eligibles:e150,payees:p150,converties:c150.h,deduite:c150.deduite},
        converties:r2(converties),rc:{precedent:prec,acquis,attendu,ecart:ecartRc,pris,solde,soldeAttendu,ecartSolde},
        taux:t,valeur,
        statut:converties<=0?'aucune':ecartRc!=null&&Math.abs(ecartRc)>TOL?'ecart':'conversion'};
    });
  }
  function bilan(){
    const l=releves(),c=l.filter(x=>x.converties>0);
    const sum=f=>r2(l.reduce((s,x)=>s+(f(x)||0),0));
    const dernier=l.filter(x=>x.rc.solde!=null).slice(-1)[0]||null,t=safe(()=>Number(DB.s.taux),0);
    return {releves:l,avecConversion:c.length,h125:sum(x=>x.h125.converties),h150:sum(x=>x.h150.converties),payees125:sum(x=>x.h125.payees),payees150:sum(x=>x.h150.payees),
      eligibles:sum(x=>(x.h125.eligibles||0)+(x.h150.eligibles||0)),valeur:sum(x=>x.valeur),ecarts:l.filter(x=>x.statut==='ecart').length,
      solde:dernier?{h:dernier.rc.solde,au:dernier.fin,valeur:t>0?r2(dernier.rc.solde*t):null}:null};
  }

  /* ---------- Dossier : constats RC-début_fin, sur demande ---------- */
  function constatDe(x){
    const parts=[];
    if(x.h125.converties>0)parts.push(hm(x.h125.converties)+' à 125 %'+(x.h125.deduite?' (déduit)':''));
    if(x.h150.converties>0)parts.push(hm(x.h150.converties)+' à 150 %'+(x.h150.deduite?' (déduit)':''));
    const ecart=x.statut==='ecart';
    return {id:'RC-'+x.debut+'_'+x.fin,jour_concerne:x.fin,
      regle_violie:'HS converties en repos compensateur au lieu d’être payées : '+parts.join(', ')+' (relevé ROMI1 du '+dFr(x.debut)+' au '+dFr(x.fin)+')'+
        (ecart?'. RC crédité '+hm(x.rc.acquis)+' pour '+hm(x.rc.attendu)+' attendu (majorations comprises).':'. Cadre à vérifier : accord d’entreprise, demande écrite éventuelle.'),
      article_source:CADRE,source_url:'',
      calcul_brut:Math.round(x.converties*60),
      calcul_montant_du:ecart&&x.taux?Math.max(0,r2((x.rc.attendu-x.rc.acquis)*x.taux.valeur)):0,
      calcul_base:'Valeur des heures converties si payées : '+eur(x.valeur)+(x.taux?' (taux '+eur(x.taux.valeur)+'/h, '+x.taux.source+')':'')+'. RC crédité '+hm(x.rc.acquis)+', attendu '+hm(x.rc.attendu)+'.',
      niveau:ecart?'critique':'a_verifier',message:'HS converties en repos compensateur (ROMI1 '+dFr(x.debut)+' → '+dFr(x.fin)+')'};
  }
  function aEnregistrer(){
    const C=safe(()=>DB.constats,[])||[];
    return releves().filter(x=>x.converties>0).map(constatDe).filter(n=>{const a=C.find(c=>c&&c.id===n.id);
      return !a||['regle_violie','calcul_brut','calcul_montant_du','calcul_base','niveau'].some(k=>String(a[k])!==String(n[k]))});
  }
  async function ajouterAuDossier(){
    const l=aEnregistrer();if(!l.length)return 0;
    const msg=l.length+' relevé'+(l.length>1?'s':'')+' ROMI1 avec des HS converties en repos compensateur :\n'+l.map(c=>'• '+c.message).join('\n')+
      '\n\nIls seront ajoutés aux constats du Dossier (ou mis à jour). Aucune journée n’est modifiée.';
    const D=root.MHDialogue,ok=D?await D.confirmer({titre:'Ajouter au Dossier',message:msg,action:'Ajouter',annuler:'Annuler'}):root.confirm(msg);
    if(!ok)return 0;
    DB.constats=Array.isArray(DB.constats)?DB.constats:[];
    const now=new Date().toISOString();
    l.forEach(n=>{const i=DB.constats.findIndex(c=>c&&c.id===n.id);if(i>=0)DB.constats[i]=Object.assign({},DB.constats[i],n,{date_maj:now});else DB.constats.push(Object.assign({date_constat:now},n))});
    try{save()}finally{try{mhRefresh('rc-dossier')}catch(e){}rendre()}
    return l.length;
  }

  /* ---------- carte « Repos compensateur » (Paie, groupe Bulletin et ROMI1) ---------- */
  function html(){
    const b=bilan(),l=b.releves;
    let h='<div class="card mh39rc" id="mhRcSuivi" data-k="rc-suivi"><h2>⏳ HS converties en repos compensateur</h2>';
    if(!l.length)return h+'<p class="mut" data-k="etat" data-etat="vide">Aucun relevé ROMI1 enregistré. Importe tes ROMI1 (onglet ROMI1) : seul ce relevé dit quelles HS ont été payées et lesquelles sont passées en repos compensateur.</p></div>';
    h+='<p data-k="etat" data-etat="'+(b.ecarts?'ecart':b.avecConversion?'conversion':'aucune')+'">'+(b.avecConversion?
      '<b>'+hm(b.h125+b.h150)+'</b> d’HS converties sur '+b.avecConversion+' relevé'+(b.avecConversion>1?'s':'')+' ('+hm(b.h125)+' à 125 %, '+hm(b.h150)+' à 150 %), soit environ <b>'+eur(b.valeur)+' brut</b> s’ils avaient été payés.':
      '✅ Aucune HS convertie sur les '+l.length+' relevé'+(l.length>1?'s':'')+' enregistrés.')+
      (b.solde?' Solde RC au '+dFr(b.solde.au)+' : <b>'+hm(b.solde.h)+'</b>'+(b.solde.valeur?' (environ '+eur(b.solde.valeur)+' au taux actuel)':'')+'.':'')+'</p>';
    if(b.ecarts)h+='<p class="mh39rc-alerte" data-k="alerte">🔴 '+b.ecarts+' relevé'+(b.ecarts>1?'s':'')+' où le RC crédité ne correspond pas aux heures converties (majorations comprises).</p>';
    h+='<div class="mh39rc-t"><table><tr><th>Relevé</th><th>125 %<small>élig. / payées / RC</small></th><th>150 %<small>élig. / payées / RC</small></th><th>RC crédité</th><th>Solde</th></tr>'+
      l.map(x=>'<tr data-releve="'+x.debut+'" data-s="'+x.statut+'"><td>'+dFr(x.debut).slice(0,5)+' → '+dFr(x.fin).slice(0,5)+'<small>'+x.fin.slice(0,4)+'</small></td>'+
        '<td>'+hm(x.h125.eligibles)+' / '+hm(x.h125.payees)+' / <b>'+hm(x.h125.converties)+'</b>'+(x.h125.deduite&&x.h125.converties>0?'*':'')+'</td>'+
        '<td>'+hm(x.h150.eligibles)+' / '+hm(x.h150.payees)+' / <b>'+hm(x.h150.converties)+'</b>'+(x.h150.deduite&&x.h150.converties>0?'*':'')+'</td>'+
        '<td>'+hm(x.rc.acquis)+(x.statut==='ecart'?'<small class="bad">attendu '+hm(x.rc.attendu)+'</small>':x.rc.attendu!=null&&x.converties>0?'<small>✓ majorations</small>':'')+'</td>'+
        '<td>'+hm(x.rc.solde)+(x.rc.ecartSolde!=null&&Math.abs(x.rc.ecartSolde)>TOL?'<small class="bad">attendu '+hm(x.rc.soldeAttendu)+'</small>':'')+'</td></tr>').join('')+'</table></div>';
    if(l.some(x=>(x.h125.deduite&&x.h125.converties>0)||(x.h150.deduite&&x.h150.converties>0)))h+='<p class="mut">* déduit : éligibles − payées, le relevé ne donnant pas la ligne « convertie ».</p>';
    h+='<p class="mut" data-k="cadre">'+esc(CADRE_TXT)+' Demande à ton employeur l’accord applicable.</p>';
    const n=aEnregistrer().length;
    if(b.avecConversion)h+=n?'<button type="button" class="p" data-k="dossier" onclick="MHConversionsRC.ajouterAuDossier()">Ajouter au Dossier ('+n+' relevé'+(n>1?'s':'')+')</button>':
      '<p class="mut" data-k="dossier-ok">✅ Relevés convertis présents dans les constats du Dossier.</p>';
    return h+'</div>';
  }
  function css(){if(document.getElementById('mh39rcCss'))return;const s=document.createElement('style');s.id='mh39rcCss';s.textContent=
    '.mh39rc .mh39rc-t{overflow-x:auto;margin:8px 0}.mh39rc table{width:100%;border-collapse:collapse;font-size:13px}.mh39rc th,.mh39rc td{padding:6px 4px;border-top:1px solid var(--line);text-align:right;vertical-align:top}'+
    '.mh39rc th:first-child,.mh39rc td:first-child{text-align:left}.mh39rc th small,.mh39rc td small{display:block;color:var(--dim);font-size:11px;font-weight:500}.mh39rc small.bad{color:var(--bad,#c62828)}'+
    '.mh39rc .mh39rc-alerte{color:var(--bad,#c62828);font-weight:700}.mh39rc button{width:100%;min-height:48px;margin-top:6px}';document.head.appendChild(s)}
  function rendre(){
    try{const sec=document.getElementById('s-paie');if(!sec)return;css();
      const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild,ancien=document.getElementById('mhRcSuivi');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.innerHTML=neuf.innerHTML}else sec.appendChild(neuf);
    }catch(e){console.warn('MesHeures repos compensateur',e)}
  }
  if(root.document&&root.document.addEventListener){
    let prevu=0;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=0;rendre()},80)};
    const boot=()=>{rendre();const sec=document.getElementById('s-paie');
      if(sec&&typeof MutationObserver==='function')new MutationObserver(()=>{if(!document.getElementById('mhRcSuivi'))planifier()}).observe(sec,{childList:true})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
    document.addEventListener('mh30:data-invalidated',planifier);document.addEventListener('mh:romi1-saved',planifier);
  }
  root.MHConversionsRC={version:V,CADRE_TXT,releves,bilan,constatDe,aEnregistrer,ajouterAuDossier,html,rendre};
})(typeof window!=='undefined'?window:globalThis);
