/*
 * MesHeures V38.0.0 : Contrôle du mois. Un seul écran pour le relevé de 4 semaines : MesHeures, bulletin, ROMI1.
 *
 * Lecture : aucune formule de paie ici. MesHeures = calcPer + brutOf ; bulletin = bulletin importé du mois de paie du
 * relevé (MHPeriode.bulletinReference, rattaché seulement) ; ROMI1 = MHRomiRecon.analyze (clôture et décompte journalier).
 * Une source absente rend la ligne « non comparable » : aucune valeur n'est supposée.
 * Écart en euros : heures × taux du bulletin (à défaut, taux des Réglages), paniers × tarif des Réglages ; indicatif,
 * hors prime d'ancienneté et cotisations. Le module ne dit jamais qui a raison.
 *
 * Deux actions, toujours confirmées par l'utilisateur (MHDialogue), jamais automatiques :
 *  - appliquerTaux() : remplace le taux horaire des Réglages par celui lu sur le bulletin ;
 *  - reprendreJour(date) : remplace l'horaire saisi d'une journée par celui du décompte ROMI1 (une seule ligne de
 *    journée dans le décompte) ; l'ancienne saisie est conservée (avantRomi) et peut être rétablie : retablirJour(date).
 */
(function(root){
  'use strict';
  const V='1.0.0',TOL=15;
  const num=v=>v!==null&&v!==''&&v!==undefined&&typeof v!=='boolean'&&Number.isFinite(Number(v));
  const iso=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''));
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const hm=m=>{if(!num(m))return '—';const a=Math.abs(Math.round(m));return (m<0?'−':'')+Math.floor(a/60)+'h'+String(a%60).padStart(2,'0')};
  const eur=v=>num(v)?Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €':'—';
  const sig=(v,f)=>!num(v)?'—':v===0?'=':(v>0?'+':'−')+f(Math.abs(v));
  const dC=k=>iso(k)?k.slice(8)+'/'+k.slice(5,7):'—';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const S=()=>DB.s||{};

  /* Relevé de 4 semaines affiché par l'écran Paie (celui qui contient le début de la période choisie). */
  function periode(debut){
    const k=iso(debut)?debut:safe(()=>DB.per.start,null)||today();
    const p=mhQuatorzaine.payPeriod(k);return {debut:p.start,fin:p.end,nb:p.nb||2};
  }
  function decompte(p){return safe(()=>root.MHRomiJournalier.stock.tous()[p.debut+'_'+p.fin],null)||null}

  function analyser(debut){
    /* V39.5.0 : brut comparé « comme le bulletin » (salaire de base mensuel + HS), MHPaieBulletin (app-v395-paie.js) */
    const p=periode(debut),G=calcPer(p.debut,p.nb||2).G,B=root.MHPaieBulletin?root.MHPaieBulletin.brut(G):brutOf(G),s=S();
    const ref=safe(()=>root.MHPeriode.bulletinReference(p.debut),null),bul=ref&&ref.statut==='rattache'?ref.bulletin:null;
    const R=safe(()=>root.MHRomiRecon.analyze({start:p.debut,end:p.fin}),null),romi=R&&(R.statut==='comparable')?R:null;
    const dec=decompte(p);
    const tauxBul=bul&&num(bul.taux)&&Number(bul.taux)>0?Number(bul.taux):null,taux=tauxBul||Number(s.taux)||0;
    const hB=v=>num(v)?Math.round(Number(v)*60):null;
    const lignes=[];
    /* une ligne : valeur MesHeures, valeur de référence (bulletin ou ROMI1), écart = MesHeures − référence */
    /* V39.0.2 : info = comparaison indicative. Paniers et habillage : le bulletin les compte sur une autre base que les
       journées du relevé (période de paie, jours retenus) ; règle du projet : notions indépendantes. Écart affiché, ni
       compté comme écart, ni chiffré en euros. */
    const ligne=(cle,libelle,unite,mh,refV,source,parUnite,tol,info)=>{
      const ecart=num(mh)&&num(refV)?mh-refV:null;
      const statut=ecart==null?'nc':Math.abs(ecart)<=tol?'ok':info?'info':'ecart';
      const euros=statut==='ecart'&&num(parUnite)?Math.round(ecart*parUnite*100)/100:null;
      lignes.push({cle,libelle,unite,mh:num(mh)?mh:null,ref:num(refV)?refV:null,source:num(refV)?source:null,ecart,statut,euros});
    };
    ligne('tte','TTE','min',G.tte,romi?romi.employeur.tte:null,'ROMI1',null,TOL);
    ligne('hs25','HS 25 %','min',G.h25,bul?hB(bul.hs25H):null,'bulletin',taux*1.25/60,TOL);
    ligne('hs50','HS 50 %','min',G.h50,bul?hB(bul.hs50H):null,'bulletin',taux*1.5/60,TOL);
    ligne('hab','Habillage','min',G.hab,bul?hB(bul.habH):null,'bulletin',(Number(s.habT)||0)/60,TOL,true);
    ligne('ir','Paniers IR','n',G.ir,bul&&num(bul.irN)?Number(bul.irN):null,'bulletin',num(s.ir)?Number(s.ir):null,0,true);
    ligne('iru','Paniers IRU','n',G.iru,bul&&num(bul.iruN)?Number(bul.iruN):null,'bulletin',num(s.iru)?Number(s.iru):null,0,true);
    ligne('brut','Brut','eur',Math.round(B.tot*100)/100,bul&&num(bul.brut)?Number(bul.brut):null,'bulletin',null,1);
    ligne('net','Net payé','eur',Number(s.net)>0?Math.round(B.netEst*100)/100:null,bul&&num(bul.net)?Number(bul.net):null,'bulletin',null,1);
    /* HS du décompte ROMI1 quand le bulletin manque : total des deux quatorzaines */
    if(!bul&&romi&&num(romi.employeur.hs))ligne('hs','HS (total)','min',G.h25+G.h50,romi.employeur.hs,'ROMI1',null,TOL);

    const ecarts=lignes.filter(l=>l.statut==='ecart'),compares=lignes.filter(l=>l.statut!=='nc');
    const chiffres=ecarts.filter(l=>num(l.euros)),totalEuros=chiffres.length?Math.round(chiffres.reduce((a,l)=>a+l.euros,0)*100)/100:null;
    const tauxEcart=tauxBul!=null&&num(s.taux)&&Math.abs(tauxBul-Number(s.taux))>=0.005;
    /* journées dont le TTE diffère du décompte ROMI1 */
    const jours=[];
    if(R&&R.journalier&&R.journalier.disponible)for(const l of R.journalier.lignes){
      const d=(DB.days||{})[l.date],repris=!!(d&&d.avantRomi);
      if(l.statut!=='a_verifier'&&!repris)continue;
      const ac=dec?dec.jours.filter(j=>j.date===l.date&&j.act==='AC'):[];
      jours.push({date:l.date,mh:l.mh,romi:l.romi,diff:l.diff,repris,
        reprenable:!repris&&ac.length===1&&num(ac[0].deb)&&num(ac[0].fin)&&!(d&&d.running),
        motif:repris?null:ac.length>1?'plusieurs lignes de journée dans le décompte':!ac.length?'décompte journalier absent':d&&d.running?'service en cours':null});
    }
    const sources={bulletin:bul?{mois:bul.mois,libelle:ref.libelle}:null,bulletinTexte:ref?ref.texte:'',
      romi:R?{statut:R.statut,journalier:!!(R.journalier&&R.journalier.disponible)}:{statut:'absent',journalier:false}};
    const niveau=!compares.length?'nc':ecarts.length||tauxEcart||jours.some(j=>!j.repris)?'ecart':'ok';
    return {version:V,periode:p,lignes,ecarts:ecarts.length,compares:compares.length,totalEuros,niveau,
      taux:{reglages:num(s.taux)?Number(s.taux):null,bulletin:tauxBul,ecart:tauxEcart},jours,sources};
  }

  /* ---------- actions (toujours confirmées) ---------- */
  const dlg=()=>root.MHDialogue;
  const confirmer=(o,natif)=>dlg()?dlg().confirmer(o):Promise.resolve(root.confirm(natif));
  const refresh=()=>{try{save()}finally{try{mhRefresh('controle')}catch(e){}rendre()}};

  async function appliquerTaux(){
    const a=analyser(),t=a.taux;if(!t.ecart)return false;
    const msg='Ton bulletin de '+a.sources.bulletin.libelle+' applique '+eur(t.bulletin)+' de l’heure. Les Réglages utilisent '+eur(t.reglages)+'.\n\n'+
      'MesHeures a un seul taux horaire : toutes les estimations (passées et futures) seront recalculées avec '+eur(t.bulletin)+'.';
    if(!await confirmer({titre:'Taux horaire',message:msg,action:'Utiliser '+eur(t.bulletin),annuler:'Garder '+eur(t.reglages)},msg))return false;
    DB.s.tauxAvant={taux:t.reglages,le:new Date().toISOString(),source:'bulletin '+a.sources.bulletin.mois};
    DB.s.taux=t.bulletin;refresh();return true;
  }

  function horaireRomi(date){
    const p=periode(date),dec=decompte(p);if(!dec)return null;
    const ac=dec.jours.filter(j=>j.date===date&&j.act==='AC');if(ac.length!==1)return null;
    const j=ac[0],H=root.MHRomiJournalier.hhmm;if(!num(j.deb)||!num(j.fin))return null;
    return {deb:H(j.deb),fin:H(j.fin),p:num(j.repDeb)&&num(j.repFin)?[{d:H(j.repDeb),f:H(j.repFin)}]:[],tte:j.tte};
  }
  async function reprendreJour(date){
    if(!iso(date))return false;const h=horaireRomi(date),d0=(DB.days||{})[date];
    if(!h||(d0&&(d0.running||d0.avantRomi)))return false;
    const r=cd(date),pz=x=>x&&x.length?x.map(q=>(q.d||'?')+'–'+(q.f||'?')).join(', '):'aucune';
    const msg='Journée du '+dC(date)+'\n\nTa saisie : '+(d0&&d0.deb?d0.deb+' → '+(d0.fin||'?'):'aucun horaire')+' · pause '+pz(d0&&d0.p)+' · TTE '+hm(r.tte)+
      '\nROMI1 : '+h.deb+' → '+h.fin+' · pause '+pz(h.p)+' · TTE '+hm(h.tte)+
      '\n\nTa saisie sera remplacée par l’horaire du ROMI1. Elle est conservée : tu pourras la rétablir depuis cet écran.';
    if(!await confirmer({titre:'Reprendre l’horaire du ROMI1',message:msg,action:'Reprendre le ROMI1',annuler:'Garder ma saisie'},msg))return false;
    if(typeof pushUndo==='function')pushUndo('Horaire ROMI1 repris le '+dC(date));
    const d=gd(date);
    d.avantRomi={t:d.t,deb:d.deb||null,fin:d.fin||null,p:JSON.parse(JSON.stringify(d.p||[])),le:new Date().toISOString()};
    if(d.t!=='NUIT')d.t='T';d.deb=h.deb;d.fin=h.fin;d.p=h.p;
    refresh();return true;
  }
  async function retablirJour(date){
    const d=(DB.days||{})[date];if(!d||!d.avantRomi)return false;const a=d.avantRomi;
    const msg='Journée du '+dC(date)+' : rétablir ta saisie d’origine ('+(a.deb?a.deb+' → '+(a.fin||'?'):'aucun horaire')+') à la place de l’horaire du ROMI1 ?';
    if(!await confirmer({titre:'Rétablir ma saisie',message:msg,action:'Rétablir',annuler:'Annuler'},msg))return false;
    if(typeof pushUndo==='function')pushUndo('Saisie rétablie le '+dC(date));
    d.t=a.t;d.deb=a.deb;d.fin=a.fin;d.p=a.p||[];if(d.deb==null)delete d.deb;if(d.fin==null)delete d.fin;delete d.avantRomi;
    refresh();return true;
  }

  /* ---------- affichage ---------- */
  function css(){if(document.getElementById('mh38cCss'))return;const s=document.createElement('style');s.id='mh38cCss';s.textContent=
    '.mh38c h2{margin:2px 0 6px}.mh38c .mh38c-eye{font-size:10.5px;letter-spacing:.08em;font-weight:700;color:var(--dim)}'+
    '.mh38c .mh38c-v{display:flex;align-items:center;gap:10px;border-radius:14px;padding:10px 12px;margin:8px 0;font-weight:700;font-size:15px;border:1px solid var(--line)}'+
    '.mh38c .mh38c-v[data-n="ok"]{border-color:var(--acc)}.mh38c .mh38c-v[data-n="ecart"]{border-color:#b26a00}'+
    '.mh38c .mh38c-v small{display:block;font-weight:400;font-size:12.5px;color:var(--dim)}'+
    '.mh38c table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}.mh38c th,.mh38c td{padding:6px 3px;border-bottom:1px solid var(--line);text-align:right;overflow-wrap:anywhere}'+
    '.mh38c th{font-size:10.5px;color:var(--dim);font-weight:600;text-transform:none;letter-spacing:0}.mh38c th:first-child,.mh38c td:first-child{text-align:left;width:27%}'+
    '.mh38c tr[data-s="ecart"] td:last-child{color:#d9822b;font-weight:700}.mh38c tr[data-s="ok"] td:last-child{color:var(--acc)}.mh38c tr[data-s="nc"] td{color:var(--dim)}.mh38c tr[data-s="info"] td:last-child{color:var(--dim)}'+
    '.mh38c td small{display:block;font-size:10.5px;color:var(--dim);font-weight:400}'+
    '.mh38c .mh38c-b{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:10px;font-size:13.5px}'+
    '.mh38c .mh38c-b button{margin-top:8px;width:100%;min-height:44px}'+
    '.mh38c .mh38c-j{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:13px}'+
    '.mh38c .mh38c-j:first-of-type{border-top:none}.mh38c .mh38c-j button{min-height:40px;padding:6px 10px;font-size:12.5px;margin:0}'+
    /* V39.5.2 : rien à comparer = une seule ligne (pas de tableau de tirets) */
    '.mh38c[data-niveau="nc"] table,.mh38c[data-niveau="nc"] .mh38c-src{display:none}.mh38c[data-niveau="nc"] h2{font-size:16px}'+
    '.mh38c .mh38c-j span{color:var(--dim);font-size:12px}.mh38c .mh38c-src{font-size:12px;color:var(--dim);margin:8px 0 0}';
    document.head.appendChild(s)}
  const val=(l,v)=>!num(v)?'—':l.unite==='min'?hm(v):l.unite==='eur'?eur(v):String(v);
  function html(a){
    a=a||analyser();const p=a.periode;
    const titre=a.niveau==='ok'?'✅ Tout concorde':a.niveau==='nc'?'ℹ️ Rien à comparer pour l’instant':'🟠 '+(a.ecarts?a.ecarts+' écart'+(a.ecarts>1?'s':''):'Points à vérifier');
    const sous=a.niveau==='nc'?'Importe le bulletin ou le ROMI1 de ce relevé pour lancer le contrôle.':
      a.compares+' contrôle'+(a.compares>1?'s':'')+' sur '+a.lignes.length+(num(a.totalEuros)&&a.totalEuros!==0?' · MesHeures compte '+eur(Math.abs(a.totalEuros))+' brut de '+(a.totalEuros>0?'plus':'moins')+' que le bulletin (indicatif, hors ancienneté)':'');
    let h='<div class="card mh38c" data-k="controle" data-niveau="'+a.niveau+'"><span class="mh38c-eye">CONTRÔLE DU MOIS</span><h2>Relevé '+dC(p.debut)+' → '+dC(p.fin)+'</h2>'+
      '<div class="mh38c-v" data-n="'+a.niveau+'" data-k="verdict"><div>'+titre+'<small>'+esc(sous)+'</small></div></div>'+
      '<table data-k="lignes"><tr><th></th><th>MesHeures</th><th>Référence</th><th>Écart</th></tr>'+
      a.lignes.map(l=>'<tr data-cle="'+l.cle+'" data-s="'+l.statut+'"><td>'+esc(l.libelle)+'</td><td>'+val(l,l.mh)+'</td><td>'+val(l,l.ref)+(l.source?'<small>'+l.source+'</small>':'')+'</td><td>'+
        (l.statut==='nc'?'—':l.statut==='ok'?'✓':sig(l.ecart,v=>val(l,v))+(l.statut==='info'?'<small>indicatif</small>':'')+(num(l.euros)?'<small>'+sig(l.euros,eur)+'</small>':''))+'</td></tr>').join('')+'</table>';
    if(a.lignes.some(l=>l.statut==='info'))h+='<p class="mut" data-k="info-bases">Paniers et habillage : le bulletin les compte sur sa propre base (période de paie, jours retenus), pas sur les journées de ce relevé. Écart indicatif, non compté.</p>';
    if(a.taux.ecart)h+='<div class="mh38c-b" data-k="taux">💶 <b>Taux horaire</b> : le bulletin applique <b>'+eur(a.taux.bulletin)+'</b>, les Réglages <b>'+eur(a.taux.reglages)+'</b>. '+
      'Les estimations de MesHeures sont calculées avec le taux des Réglages.<button type="button" data-k="taux-appliquer" onclick="MHControle.appliquerTaux()">Utiliser le taux du bulletin</button></div>';
    if(a.jours.length)h+='<div class="mh38c-b" data-k="jours"><b>Journées qui diffèrent du ROMI1</b>'+a.jours.map(j=>{
      const mh=j.mh&&j.mh.debut?j.mh.debut+'–'+(j.mh.fin||'?'):'—',ro=j.romi&&j.romi.debut?j.romi.debut+'–'+(j.romi.fin||'?'):'—';
      return '<div class="mh38c-j" data-date="'+j.date+'"><div><b>'+dC(j.date)+'</b> '+(j.repris?'· horaire du ROMI1 repris':'· écart '+sig(j.diff,hm))+
        '<br><span>Saisie '+esc(mh)+' ('+hm(j.mh&&j.mh.tte)+') · ROMI1 '+esc(ro)+' ('+hm(j.romi&&j.romi.tte)+')'+(j.motif?' · '+esc(j.motif):'')+'</span></div>'+
        (j.repris?'<button type="button" class="g" data-k="jour-retablir" onclick="MHControle.retablirJour(\''+j.date+'\')">Rétablir ma saisie</button>':
         j.reprenable?'<button type="button" class="g" data-k="jour-reprendre" onclick="MHControle.reprendreJour(\''+j.date+'\')">Reprendre le ROMI1</button>':'<span></span>')+'</div>'}).join('')+'</div>';
    h+='<p class="mh38c-src" data-k="sources">Bulletin : '+esc(a.sources.bulletin?a.sources.bulletin.libelle+' (rattachement à confirmer)':a.sources.bulletinTexte||'non renseigné')+
      ' · ROMI1 : '+(a.sources.romi.statut==='comparable'?'relevé de la période'+(a.sources.romi.journalier?', détail jour par jour':', totaux seulement'):'aucun relevé de cette période')+
      '. Écart = MesHeures − référence. MesHeures ne dit pas qui a raison.</p></div>';
    return h;
  }
  let dernier='';
  function rendre(){
    try{
      const host=document.getElementById('s-paie');if(!host||typeof calcPer!=='function'||typeof DB==='undefined')return;
      css();let el=document.getElementById('mh38Controle');
      if(!el){el=document.createElement('div');el.id='mh38Controle';const nav=host.querySelector('.nav');(nav&&nav.parentNode?nav.after(el):host.insertBefore(el,host.firstChild))/* V39.3.4-B : dans le parent réel de .nav */}
      const x=html();if(x!==dernier){el.innerHTML=x;dernier=x}
    }catch(e){console.warn('MesHeures Contrôle du mois',e)}
  }
  let prevu=null;const planifier=()=>{if(prevu)clearTimeout(prevu);prevu=setTimeout(()=>{prevu=null;rendre()},140)};
  if(root.document&&root.document.addEventListener){
    document.addEventListener('mh30:data-invalidated',planifier);
    const boot=()=>{planifier();
      if(typeof root.mhRefresh==='function'&&!root.mhRefresh.__mh38c){const o=root.mhRefresh,w=function(){const r=o.apply(this,arguments);planifier();return r};
        Object.keys(o).forEach(k=>{w[k]=o[k]});w.__mh38c=true;root.mhRefresh=w}};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
  }
  root.MHControle={version:V,TOLERANCE:TOL,periode,analyser,html,rendre,appliquerTaux,reprendreJour,retablirJour,horaireRomi};
})(typeof window!=='undefined'?window:globalThis);
