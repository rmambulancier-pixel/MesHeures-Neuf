/*
 * MesHeures V39.3.3 : périodes de relevé réelles de l'employeur.
 *
 * Constaté le 12/12/2026 : le ROMI1 « Novembre 2026 » couvre du 19/10 au 29/11, soit 3 quatorzaines (6 semaines), au
 * lieu des 2 habituelles. Les quatorzaines restent l'unité de calcul ; seul leur regroupement en relevés change.
 *
 * window.mhPeriodesConnues() fournit au moteur (mhQuatorzaine.payPeriod, app-core.js) les périodes qui font foi :
 *  1. les ROMI1 importés (dates « du … au … » du document) ;
 *  2. les périodes déclarées dans Paie (« ce relevé compte 3 quatorzaines »), seulement là où aucun ROMI1 n'existe.
 * Retenues si elles commencent un début de quatorzaine et durent un nombre entier de quatorzaines (1 à 6).
 * Après la dernière : relevés de 2 quatorzaines à la suite (choix du 12/12/2026, à défaut d'information de l'employeur).
 * Les déclarations sont gardées dans DB.s.periodesPaie (incluses dans les sauvegardes).
 */
(function(root){
  'use strict';
  const V='1.0.0',KEY='mh_romi_master_v35';
  const ISO=/^\d{4}-\d{2}-\d{2}$/;
  const safe=(f,d)=>{try{const r=f();return r===undefined?d:r}catch(e){return d}};
  const dFr=k=>ISO.test(String(k||''))?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'—';
  const dCourt=k=>ISO.test(String(k||''))?k.slice(8)+'/'+k.slice(5,7):'—';
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function alignee(a,b){
    if(!ISO.test(String(a||''))||!ISO.test(String(b||''))||b<a)return false;
    const n=nDays(a,b)+1;return mhQuatorzaine.isStart(a)&&n%14===0&&n>=14&&n<=84;
  }
  function romi(){
    return Object.values(safe(()=>JSON.parse(localStorage.getItem(KEY)||'{}'),{})||{})
      .map(r=>r&&r.data).filter(d=>d&&alignee(d.periodStart,d.periodEnd))
      .map(d=>({start:d.periodStart,end:d.periodEnd,source:'ROMI1'}));
  }
  function declarees(){
    const l=safe(()=>DB.s.periodesPaie,[]);
    return (Array.isArray(l)?l:[]).filter(p=>p&&alignee(p.debut,p.fin)).map(p=>({start:p.debut,end:p.fin,source:'déclarée'}));
  }
  /* liste triée, sans chevauchement : un ROMI1 l'emporte sur une déclaration */
  let cle=null,cache=[];
  function liste(){
    const raw=safe(()=>localStorage.getItem(KEY),'')||'',dec=JSON.stringify(safe(()=>DB.s.periodesPaie,[])||[]),k=raw+'|'+dec;
    if(k===cle)return cache;
    const out=[],chev=(a,b)=>a.start<=b.end&&b.start<=a.end;
    romi().sort((a,b)=>a.start.localeCompare(b.start)).concat(declarees()).forEach(p=>{if(!out.some(q=>chev(p,q)))out.push(p)});
    out.sort((a,b)=>a.start.localeCompare(b.start));
    cle=k;cache=Object.freeze(out.map(p=>Object.freeze(p)));
    return cache;
  }
  root.mhPeriodesConnues=liste;

  /* déclare le relevé qui commence à debut (début de quatorzaine) avec nb quatorzaines */
  function declarer(debut,nb){
    debut=mhQuatorzaine.start(debut);nb=Math.round(Number(nb));
    if(!(nb>=1&&nb<=6))return {ok:false,erreur:'1 à 6 quatorzaines.'};
    const fin=addD(debut,nb*14-1),p={debut,fin,le:new Date().toISOString()};
    if(romi().some(r=>r.start<=fin&&debut<=r.end))return {ok:false,erreur:'Un ROMI1 importé couvre déjà cette période : il fait foi.'};
    const l=(Array.isArray(DB.s.periodesPaie)?DB.s.periodesPaie:[]).filter(q=>!(q.debut<=fin&&debut<=q.fin));
    l.push(p);l.sort((a,b)=>a.debut.localeCompare(b.debut));DB.s.periodesPaie=l;
    if(typeof save==='function')save();
    return {ok:true,periode:p};
  }
  function retirer(debut){
    const l=Array.isArray(DB.s.periodesPaie)?DB.s.periodesPaie:[],n=l.filter(q=>q.debut!==debut);
    if(n.length===l.length)return false;DB.s.periodesPaie=n;if(typeof save==='function')save();return true;
  }

  /* ---------- carte Paie ---------- */
  function html(){
    const t=today(),p=mhQuatorzaine.payPeriod(t),l=liste(),der=l.filter(x=>x.end<t).slice(-1)[0];
    const origine=p.source==='suite'&&der?'à la suite du '+(der.source==='ROMI1'?'ROMI1':'relevé déclaré')+' du '+dCourt(der.start)+' au '+dFr(der.end)+', 2 quatorzaines par défaut'
      :p.source==='ROMI1'?'dates du ROMI1 importé':p.source==='déclarée'?'période déclarée':'découpage habituel de 4 semaines';
    const autre=p.nb===3?2:3;
    return '<h2>🗓️ Découpage des relevés</h2>'+
      '<div class="al i" data-k="periode-courante"><b>Relevé en cours : '+dCourt(p.start)+' → '+dFr(p.end)+'</b> ('+p.nb+' quatorzaines) · '+esc(origine)+'.</div>'+
      '<div class="mut" style="margin:6px 0">Les dates d’un ROMI1 importé font foi (ex. 3 quatorzaines du 19/10 au 29/11/2026). Si l’employeur change le découpage du relevé en cours avant le ROMI1, indique-le ici.</div>'+
      (p.source==='ROMI1'?'':'<button class="g" data-k="periode-declarer" style="width:100%" onclick="MHPeriodesPaie.basculer()">Le relevé en cours compte '+autre+' quatorzaines</button>')+
      (l.length?'<div style="margin-top:8px">'+l.slice(-4).reverse().map(x=>'<div class="mut" data-k="periode-connue">'+esc(x.source)+' · '+dCourt(x.start)+' → '+dFr(x.end)+' ('+Math.round((nDays(x.start,x.end)+1)/14)+' quatorzaines)'+
        (x.source==='déclarée'?' · <a href="#" onclick="MHPeriodesPaie.retirer(\''+x.start+'\');MHPeriodesPaie.rendre();mhRefresh&&mhRefresh(\'periodes\');return false">retirer</a>':'')+'</div>').join('')+'</div>':'');
  }
  function basculer(){
    const p=mhQuatorzaine.payPeriod(today()),nb=p.nb===3?2:3;
    const r=declarer(p.start,nb);
    if(!r.ok&&root.MHDialogue)MHDialogue.info({titre:'Découpage des relevés',message:r.erreur});
    rendre();safe(()=>mhRefresh('periodes'));
  }
  function rendre(){
    safe(()=>{const sec=document.getElementById('s-paie');if(!sec)return;
      let c=document.getElementById('mhPeriodesCard');
      if(!c){c=document.createElement('div');c.id='mhPeriodesCard';c.className='card';c.dataset.k='periodes';
        const a=document.getElementById('pAlign');const carte=a&&a.closest('.card');carte?carte.after(c):sec.appendChild(c)}
      const h=html();if(c.innerHTML!==h)c.innerHTML=h});
  }
  if(root.document&&root.document.addEventListener){
    const boot=()=>setTimeout(rendre,900);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
    document.addEventListener('mh30:data-invalidated',()=>setTimeout(rendre,50));
  }
  root.MHPeriodesPaie={version:V,liste,declarer,retirer,basculer,rendre,alignee};
})(typeof window!=='undefined'?window:globalThis);
