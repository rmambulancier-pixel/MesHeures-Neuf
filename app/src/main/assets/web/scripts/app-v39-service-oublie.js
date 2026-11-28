/*
 * MesHeures V39.0.1 : service non arrêté. Constat du 28/11/2026 : service du 27/11 démarré à 12:15 (programmé, sans fin),
 * jamais arrêté ; le service du 28/11 a démarré et s'est terminé pendant qu'il tournait encore, puis l'Accueil et le widget
 * ont affiché « En service depuis 12h15 · 25h40 » et l'arrêt a écrit 13:56 comme fin du 27/11 (TTE 4h30 au lieu des heures
 * réelles).
 *
 * Règle (app-v30.js mhServiceTropLong et MH30Live.oublies) : un service ouvert au-delà de l'amplitude maximale
 * + 2 h, ou resté ouvert pendant qu'un autre a démarré, n'est plus « en cours ». Ici : un bandeau rouge en tête de l'Accueil
 * et de la Saisie, avec un bouton qui demande l'heure de fin réelle (MH30Live.terminerOublie). Rien n'est écrit sans elle.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const duree=ms=>{const m=Math.floor(ms/60000);return Math.floor(m/60)+'h'+String(m%60).padStart(2,'0')};
  const jour=k=>safe(()=>new Date(k+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'}),k);

  function liste(){return safe(()=>root.MH30Live.oublies(),[])||[]}
  function html(l){
    l=l||liste();if(!l.length)return '';
    return '<div class="mh39o" data-k="service-oublie" role="alert">'+l.map(o=>'<div class="mh39o-l" data-date="'+o.k+'"><div><b>🔴 Service du '+esc(jour(o.k))+' non arrêté</b>'+
      '<small>Démarré à '+esc(o.d.deb||'?')+', ouvert depuis '+duree(o.ms)+'. Il ne compte pas tant que l’heure de fin n’est pas indiquée.</small></div>'+
      '<button type="button" class="p" data-k="terminer" onclick="MH30Live.terminerOublie(\''+o.k+'\')">Indiquer l’heure de fin</button></div>').join('')+'</div>';
  }
  function css(){if(document.getElementById('mh39oCss'))return;const s=document.createElement('style');s.id='mh39oCss';s.textContent=
    '.mh39o{margin:0 0 12px;border:2px solid var(--bad,#c62828);border-radius:18px;padding:4px 14px;background:var(--card)}'+
    '.mh39o-l{display:flex;flex-direction:column;gap:8px;padding:10px 0}.mh39o-l+.mh39o-l{border-top:1px solid var(--line)}'+
    '.mh39o-l b{color:var(--bad,#c62828);font-size:15px}.mh39o-l small{display:block;color:var(--dim);font-size:13px;margin-top:2px}'+
    '.mh39o-l button{min-height:48px;margin:0;width:100%}';document.head.appendChild(s)}
  /* en tête de l'Accueil et de la Saisie (premier enfant de la section) */
  function rendre(){
    try{css();const l=liste(),h=html(l);
      ['s-home','s-jour'].forEach(id=>{const sec=document.getElementById(id);if(!sec)return;
        const ancien=sec.querySelector(':scope > [data-k="service-oublie"]');
        if(!h){if(ancien)ancien.remove();return}
        const t=document.createElement('div');t.innerHTML=h;const neuf=t.firstChild;
        if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.innerHTML=neuf.innerHTML;if(sec.firstElementChild!==ancien)sec.insertBefore(ancien,sec.firstChild)}
        else sec.insertBefore(neuf,sec.firstChild)});
    }catch(e){console.warn('MesHeures service oublié',e)}
  }
  if(root.document&&root.document.addEventListener){
    let prevu=0;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=0;rendre()},60)};
    const boot=()=>{rendre();['s-home','s-jour'].forEach(id=>{const sec=document.getElementById(id);
      if(sec&&typeof MutationObserver==='function')new MutationObserver(()=>{const a=sec.querySelector(':scope > [data-k="service-oublie"]');
        if((liste().length&&(!a||sec.firstElementChild!==a))||(!liste().length&&a))planifier()}).observe(sec,{childList:true})});
      setInterval(rendre,60000)};/* un service peut dépasser la limite pendant que l'application est ouverte */
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
    document.addEventListener('mh30:data-invalidated',planifier);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')planifier()});
  }
  root.MHServiceOublie={version:V,liste,html,rendre};
})(typeof window!=='undefined'?window:globalThis);
