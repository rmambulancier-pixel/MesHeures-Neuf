/*
 * MesHeures V40 · E4 : compteur de créance.
 *
 * Ce que l'entreprise doit, d'après les écarts chiffrés des anomalies employeur (MHAnomaliesEmployeur) :
 *  - brut estimé et net estimé (coefficient brut → net des Réglages), par statut : constaté, réclamé, régularisé, abandonné ;
 *  - droits en repos : solde de repos compensateur du dernier relevé ROMI1, valeur indicative au taux horaire ;
 *  - prescription : trois ans (C. trav. L3245-1) à compter de l'exigibilité de chaque salaire, retenue au dernier jour du
 *    mois de paie ; alerte six mois avant.
 * Chaque écart chiffré naît « constaté ». Il ne quitte cette liste que par un choix explicite : régularisé, réclamé ou
 * abandonné, daté et gardé dans l'historique (DB.creances, inclus dans les sauvegardes). « C'est bon » ne suffit pas.
 * Montants : estimations à confronter aux pièces, pas des créances établies.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const num=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(Number(v));
  const p2=n=>String(n).padStart(2,'0');
  const r2=x=>Math.round(x*100)/100;
  const isoDay=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''));
  const dFr=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'—';
  const dC=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7):'—';
  const eur=n=>{if(!num(n))return '—';const v=Number(n),s=Math.abs(v).toFixed(2).split('.');return (v<0?'−':'')+s[0].replace(/\B(?=(\d{3})+(?!\d))/g,' ')+','+s[1]+' €'};
  const hD=h=>num(h)?String(Math.round(h*100)/100).replace('.',',')+' h':'—';
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const STATUTS={constate:'Constaté',reclame:'Réclamé',regularise:'Régularisé',abandonne:'Abandonné'};
  const ALERTE_JOURS=183;   /* six mois */
  const aujourdhui=()=>safe(()=>today(),new Date().toISOString().slice(0,10));

  /* ---------- registre (DB.creances) ---------- */
  function registre(){const D=safe(()=>DB,null);if(!D)return {};if(!D.creances||typeof D.creances!=='object')D.creances={};return D.creances}
  function statut(id){const r=registre()[id];return r&&STATUTS[r.statut]?r.statut:'constate'}
  function statuer(id,s,note){
    if(!STATUTS[s])return false;
    const R=registre(),c=safe(()=>liste().find(x=>x.id===id),null),r=R[id]=R[id]||{historique:[]};
    if(c&&r.montantInitial==null){r.montantInitial=c.euros;r.titre=c.titre;r.periode=c.periode}
    r.statut=s;r.historique.push({le:new Date().toISOString(),statut:s,note:note?String(note).slice(0,300):null,montant:c?c.euros:null});
    safe(()=>save());safe(rendre);safe(()=>root.MHVerifications&&root.MHVerifications.rendre());
    return true;
  }

  /* ---------- exigibilité et prescription ---------- */
  function finMois(ym){const [y,m]=ym.split('-').map(Number);const d=new Date(Date.UTC(y,m,0));return d.toISOString().slice(0,10)}
  function plus3ans(k){return (Number(k.slice(0,4))+3)+k.slice(4)}
  function joursEntre(a,b){return Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/864e5)}

  /* ---------- créances ---------- */
  function liste(auj){
    const A=safe(()=>root.MHAnomaliesEmployeur.analyser(),null);if(!A)return [];
    const coef=A.total.coefNet;auj=auj||aujourdhui();
    return A.releves.flatMap(r=>r.constats.filter(c=>c.niveau==='ecart'&&num(c.euros)&&c.euros>0).map(c=>{
      const exig=r.moisPaie?finMois(r.moisPaie):c.periode.fin,presc=plus3ans(exig),reste=joursEntre(auj,presc);
      return {id:c.id,type:c.type,titre:c.titre,detail:c.detail,certitude:c.certitude,sources:c.sources,periode:c.periode,moisPaie:r.moisPaie,
        euros:c.euros,net:coef?r2(c.euros*coef):null,statut:statut(c.id),exigibilite:exig,prescription:presc,joursRestants:reste,
        alerte:reste<=ALERTE_JOURS,historique:(registre()[c.id]||{}).historique||[]}}));
  }
  /* écarts suivis qui ne sont plus détectés (données corrigées, bulletin rectifié…) : gardés, à vérifier */
  function disparues(){const ids=new Set(liste().map(c=>c.id));return Object.entries(registre()).filter(([id,r])=>!ids.has(id)&&r.montantInitial!=null).map(([id,r])=>({id,...r}))}
  function droitsRepos(){
    const b=safe(()=>root.MHConversionsRC.bilan(),null);if(!b||!b.solde||!num(b.solde.h))return null;
    return {heures:b.solde.h,au:b.solde.au,valeur:b.solde.valeur,converties:{h125:b.h125,h150:b.h150}};
  }
  function bilan(auj){
    const L=liste(auj),tot={};Object.keys(STATUTS).forEach(s=>{const l=L.filter(c=>c.statut===s);tot[s]={n:l.length,brut:r2(l.reduce((x,c)=>x+c.euros,0)),net:l.every(c=>c.net!=null)?r2(l.reduce((x,c)=>x+c.net,0)):null}});
    const ouverts=L.filter(c=>c.statut==='constate'||c.statut==='reclame');
    const proche=ouverts.slice().sort((a,b)=>a.prescription.localeCompare(b.prescription))[0]||null;
    return {creances:L,totaux:tot,ouvert:{brut:r2(ouverts.reduce((x,c)=>x+c.euros,0)),net:ouverts.every(c=>c.net!=null)?r2(ouverts.reduce((x,c)=>x+c.net,0)):null},
      droitsRepos:droitsRepos(),prochainePrescription:proche?{id:proche.id,date:proche.prescription,jours:proche.joursRestants}:null,
      alertes:ouverts.filter(c=>c.alerte),disparues:disparues()};
  }

  /* ---------- choix explicite (jamais « C'est bon ») ---------- */
  function demander(ids,apres){
    ids=[].concat(ids);if(!ids.length)return null;
    let f=document.getElementById('mh40cChoix');if(f)f.remove();
    f=document.createElement('div');f.id='mh40cChoix';f.setAttribute('role','dialog');f.setAttribute('aria-modal','false');f.setAttribute('aria-label','Statut de l’écart');
    const L=liste().filter(c=>ids.includes(c.id));
    f.innerHTML='<b>'+(L.length>1?L.length+' écarts chiffrés':esc(L[0]?L[0].titre:'Écart chiffré'))+(L.length?' · '+eur(L.reduce((x,c)=>x+c.euros,0)):'')+'</b>'+
      '<p>Un écart chiffré ne se classe pas d’un « C’est bon » : choisis ce qu’il devient.</p>'+
      '<div class="mh40c-b">'+['regularise','reclame','abandonne'].map(s=>'<button type="button" data-statut="'+s+'">'+STATUTS[s]+'</button>').join('')+'</div>'+
      '<button type="button" data-k="annuler">Annuler</button>';
    document.body.appendChild(f);
    f.querySelectorAll('[data-statut]').forEach(b=>b.onclick=()=>{ids.forEach(id=>statuer(id,b.dataset.statut));f.remove();if(apres)apres(b.dataset.statut)});
    f.querySelector('[data-k="annuler"]').onclick=()=>{f.remove();if(apres)apres(null)};
    return f;
  }

  /* ---------- Vérifications : prescription proche ---------- */
  function verifications(){
    return safe(()=>bilan().alertes,[]).map(c=>({source:'employeur',cle:'E4|'+c.id,id:'PRESCRIPTION|'+c.id,ctx:c.prescription,niveau:'b',
      titre:'Prescription proche : '+c.titre,quand:'relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin),
      detail:'Salaire exigible le '+dFr(c.exigibilite)+', prescrit le '+dFr(c.prescription)+' ('+Math.max(0,c.joursRestants)+' jours) : '+eur(c.euros)+' brut estimé, statut '+STATUTS[c.statut].toLowerCase()+'.',
      euros:c.euros,action:{libelle:'Voir la créance',js:"tab('audit');setTimeout(()=>{const e=document.querySelector('[data-k=\"creances\"]');if(e)e.scrollIntoView({block:'start'})},300)"}}));
  }

  /* ---------- carte Analyse ---------- */
  function carte(){
    const B=bilan(),T=B.totaux,dr=B.droitsRepos;
    if(!B.creances.length&&!dr&&!B.disparues.length)return '';
    const ligne=(s,lib)=>T[s].n?'<div class="mh40c-l" data-statut="'+s+'"><span>'+lib+' ('+T[s].n+')</span><b>'+eur(T[s].brut)+'</b>'+(T[s].net!=null?'<small>≈ '+eur(T[s].net)+' net</small>':'')+'</div>':'';
    const pr=B.prochainePrescription;
    return '<div class="card mh40c" data-k="creances"><h2>Ce que l’entreprise me doit</h2>'+
      '<p class="mh40c-t"><b>'+eur(B.ouvert.brut)+'</b> brut estimé'+(B.ouvert.net!=null?' · ≈ '+eur(B.ouvert.net)+' net':'')+' <small>(constaté et réclamé)</small></p>'+
      ligne('constate','Constaté')+ligne('reclame','Réclamé')+ligne('regularise','Régularisé')+ligne('abandonne','Abandonné')+
      (dr?'<div class="mh40c-l" data-k="repos"><span>Droits en repos (RC au '+dFr(dr.au)+')</span><b>'+hD(dr.heures)+'</b>'+(dr.valeur!=null?'<small>valeur indicative '+eur(dr.valeur)+'</small>':'')+'</div>':'')+
      (pr?'<p class="'+(pr.jours<=ALERTE_JOURS?'mh40c-alerte':'mut')+'">Prochaine prescription : '+dFr(pr.date)+' ('+pr.jours+' jours).</p>':'')+
      (B.creances.length?'<details class="mh40c-d"><summary>Détail des écarts ('+B.creances.length+')</summary>'+B.creances.map(c=>'<div class="mh40c-c" data-id="'+esc(c.id)+'" data-statut="'+c.statut+'">'+
        '<div><b>'+esc(c.titre)+'</b><span>'+eur(c.euros)+'</span></div><p class="mut">Relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin)+' · '+STATUTS[c.statut]+
        (c.historique.length?' le '+dFr(c.historique[c.historique.length-1].le.slice(0,10)):'')+' · prescription '+dFr(c.prescription)+'</p>'+
        '<div class="mh40c-b">'+['regularise','reclame','abandonne','constate'].filter(s=>s!==c.statut).map(s=>'<button type="button" data-statut="'+s+'" onclick="MHCreances.statuer(\''+esc(c.id)+'\',\''+s+'\')">'+(s==='constate'?'Rétablir':STATUTS[s])+'</button>').join('')+'</div></div>').join('')+'</details>':'')+
      (B.disparues.length?'<p class="mut">'+B.disparues.length+' écart'+(B.disparues.length>1?'s':'')+' suivi'+(B.disparues.length>1?'s':'')+' plus détecté'+(B.disparues.length>1?'s':'')+' (données corrigées ?) : '+B.disparues.map(d=>esc(d.titre||d.id)+' ('+STATUTS[d.statut]+')').join(', ')+'.</p>':'')+
      '<p class="mut">Estimations brutes au taux horaire, hors ancienneté ; net au coefficient des Réglages. Prescription : 3 ans à compter de l’exigibilité du salaire (C. trav. L3245-1), retenue au dernier jour du mois de paie. À confronter aux pièces : pas des créances établies.</p></div>';
  }
  function rendre(){
    const sec=document.getElementById('s-audit');if(!sec)return;
    const el=sec.querySelector('[data-k="creances"]'),h=carte();
    if(!h){if(el)el.remove();return}
    const d=el&&el.querySelector('details'),ouvert=!!(d&&d.open);
    if(el){if(el.outerHTML.replace(' open=""','')!==h){el.outerHTML=h;if(ouvert){const n=sec.querySelector('[data-k="creances"] details');if(n)n.open=true}}}
    else{const a=sec.querySelector('[data-k="anomalies-employeur"]')||sec.querySelector('[data-k="verifications"]');if(a)a.insertAdjacentHTML(a.dataset.k==='verifications'?'afterend':'beforebegin',h);else sec.insertAdjacentHTML('afterbegin',h)}
  }
  function css(){if(document.getElementById('mh40cCss'))return;const s=document.createElement('style');s.id='mh40cCss';s.textContent=
    '.mh40c-t{margin:4px 0 10px;font-size:17px}.mh40c-l{display:grid;grid-template-columns:1fr auto;gap:0 10px;padding:8px 0;border-top:1px solid var(--m-ov,rgba(127,127,127,.25))}'+
    '.mh40c-l small{grid-column:1/3;opacity:.8}.mh40c-alerte{color:var(--m-e,#b3261e);font-weight:700}.mh40c-c{padding:10px 0;border-top:1px solid var(--m-ov,rgba(127,127,127,.25))}'+
    '.mh40c-c>div:first-child{display:flex;justify-content:space-between;gap:8px}.mh40c-c p{margin:4px 0}.mh40c-b{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}'+
    '.mh40c-b button{min-height:40px;border-radius:20px;margin:0;padding:0 14px}.mh40c-d summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:600}'+
    '#mh40cChoix{position:fixed;left:12px;right:12px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:61;padding:14px 16px;border-radius:20px;'+
    'background:var(--m-sc,#fff);color:var(--m-os,#1b1b1f);box-shadow:0 6px 24px rgba(0,0,0,.3)}#mh40cChoix p{margin:6px 0 8px}#mh40cChoix [data-k="annuler"]{margin-top:8px;min-height:40px;border-radius:20px}';
    document.head.appendChild(s)}
  function demarrer(){
    css();rendre();
    const sec=document.getElementById('s-audit');
    if(sec&&root.MutationObserver)new MutationObserver(()=>{if(!sec.querySelector('[data-k="creances"]'))safe(rendre)}).observe(sec,{childList:true});
    ['mh:romi1-saved','mh:romi1-jours-saved'].forEach(e=>document.addEventListener(e,()=>setTimeout(()=>safe(rendre),120)));
  }
  root.MHCreances={version:V,STATUTS,liste,bilan,statut,statuer,demander,verifications,rendre,_test:{finMois,plus3ans,joursEntre}};
  if(root.document&&root.document.addEventListener){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(demarrer,1200),{once:true});else setTimeout(demarrer,1200);
  }
})(typeof window!=='undefined'?window:globalThis);
