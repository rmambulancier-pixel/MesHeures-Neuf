/*
 * MesHeures V39.5.0 : dessins Material 3 Expressive (maquette validée le 12/12/2026).
 *  - Accueil : bandeau dessiné (ambulance au lever du soleil) avec « Bonjour » ; quatorzaine en anneau ondulé
 *    (part au-delà du seuil HS dans la couleur tertiaire).
 *  - Saisie : cadran de 24 h où le service et ses pauses sont tracés, TTE au centre ; la quatorzaine et la projection
 *    passent dans un bloc replié (elles sont sur l'Accueil).
 * Couleurs : jetons --m-* (Material You). Lecture seule : aucun calcul d'heures ici, valeurs des fonctions existantes
 * (MH31.quatorzaine, DB.days lu sans écrire, cd).
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const hm=m=>{m=Math.max(0,Math.round(Number(m)||0));return Math.floor(m/60)+'h'+pad(m%60)};
  const mn=t=>{const m=/^(\d{1,2}):(\d{2})$/.exec(String(t||''));return m?(+m[1])*60+(+m[2]):null};
  const f1=x=>x.toFixed(1);
  const S=v=>'style="'+v+'"';

  /* ---------- géométrie ---------- */
  /* anneau ondulé (indicateur de progression Material 3 Expressive) de la fraction f0 à f1 du tour, départ en haut */
  function onde(cx,cy,r,amp,n,a,b){
    if(b<=a)return '';let d='';const N=Math.max(12,Math.round(180*(b-a)));
    for(let i=0;i<=N;i++){const f=a+(b-a)*i/N,t=f*Math.PI*2-Math.PI/2,rr=r+amp*Math.sin(n*f*Math.PI*2);
      d+=(i?'L':'M')+f1(cx+rr*Math.cos(t))+' '+f1(cy+rr*Math.sin(t))}
    return d;
  }
  /* forme « cookie » à n lobes */
  function cookie(cx,cy,R,n,amp){let d='';for(let i=0;i<=96;i++){const a=i/96*Math.PI*2,r=R*(1+amp*Math.cos(n*a));d+=(i?'L':'M')+f1(cx+r*Math.cos(a))+' '+f1(cy+r*Math.sin(a))}return d+'Z'}

  /* ---------- Accueil : bandeau ---------- */
  function prenom(){
    const n=safe(()=>String(DB.s.nom||'').trim(),'');if(!n)return '';
    const mots=n.split(/\s+/).filter(Boolean),p=mots.find(m=>/[a-zà-ÿ]/.test(m)&&m!==m.toUpperCase());
    return p||'';
  }
  function bonjour(h){return h>=18||h<5?'Bonsoir':'Bonjour'}
  function ambulance(){
    return '<svg class="mh395-amb" viewBox="0 0 358 150" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Dessin : une ambulance sur la route au lever du soleil">'+
      '<rect width="358" height="150" '+S('fill:var(--m-tc)')+'></rect>'+
      '<circle cx="290" cy="46" r="28" '+S('fill:var(--m-t);opacity:.6')+'></circle>'+
      '<path d="M0 100 C60 68 120 80 180 92 C240 104 300 72 358 86 V150 H0Z" '+S('fill:var(--m-pc)')+'></path>'+
      '<path d="M0 116 C80 98 160 108 240 116 C290 121 330 112 358 108 V150 H0Z" '+S('fill:var(--m-sec)')+'></path>'+
      '<rect x="0" y="124" width="358" height="26" '+S('fill:var(--m-onv);opacity:.35')+'></rect>'+
      '<path d="M10 137h28M70 137h28M130 137h28M190 137h28M250 137h28M310 137h28" '+S('stroke:var(--m-s0);stroke-width:3;stroke-linecap:round')+'></path>'+
      '<g class="mh395-amb-v" transform="translate(98 58)">'+
        '<path d="M0 22a10 10 0 0 1 10-10h92v62H0z" '+S('fill:#FBFAF7')+'></path>'+
        '<path d="M102 30h30l22 20v24h-52z" '+S('fill:#FBFAF7')+'></path>'+
        '<path d="M108 36h21l15 14h-36z" '+S('fill:var(--m-tc)')+'></path>'+
        '<rect x="0" y="52" width="154" height="8" '+S('fill:var(--m-p)')+'></rect>'+
        '<rect x="40" y="0" width="26" height="12" rx="6" class="mh395-gyro" '+S('fill:var(--m-e)')+'></rect>'+
        '<path d="M45 26h12v10h10v12H57v10H45V48H35V36h10z" '+S('fill:var(--m-e)')+'></path>'+
        '<circle cx="30" cy="76" r="12" '+S('fill:#262626')+'></circle><circle cx="30" cy="76" r="5" '+S('fill:#BDBDBD')+'></circle>'+
        '<circle cx="124" cy="76" r="12" '+S('fill:#262626')+'></circle><circle cx="124" cy="76" r="5" '+S('fill:#BDBDBD')+'></circle>'+
      '</g>'+
    '</svg>';
  }
  function bandeau(){
    const p=prenom(),h=new Date().getHours();
    return '<div class="mh395-hero" data-k="bandeau" style="overflow:hidden"><div class="mh395-hero-t"><b>'+bonjour(h)+(p?' '+esc(p):'')+'</b></div>'+ambulance()+'</div>';
  }

  /* ---------- Accueil : quatorzaine en anneau ---------- */
  function anneau(actuel,objectif){
    const a=Math.max(0,Number(actuel)||0),o=Math.max(1,Number(objectif)||1),f=Math.min(1,a/o),sup=Math.min(1,Math.max(0,(a-o)/o));
    const W=112,c=56,r=44;
    return '<svg class="mh395-anneau" viewBox="0 0 '+W+' '+W+'" role="img" aria-label="Quatorzaine : '+hm(a)+' sur '+hm(o)+'">'+
      '<circle cx="'+c+'" cy="'+c+'" r="'+r+'" '+S('fill:none;stroke:var(--m-s4);stroke-width:9')+'></circle>'+
      (f>0?'<path d="'+onde(c,c,r,2.4,14,0,f>=1?0.999:f)+'" '+S('fill:none;stroke:var(--m-p);stroke-width:9;stroke-linecap:round')+'></path>':'')+
      (sup>0?'<path d="'+onde(c,c,r,2.4,14,0,sup)+'" '+S('fill:none;stroke:var(--m-t);stroke-width:9;stroke-linecap:round')+'></path>':'')+
      '<text x="'+c+'" y="'+(c+2)+'" text-anchor="middle" '+S('fill:var(--m-on);font-size:20px;font-weight:800')+'>'+hm(a)+'</text>'+
      '<text x="'+c+'" y="'+(c+19)+'" text-anchor="middle" '+S('fill:var(--m-onv);font-size:11px')+'>sur '+hm(o)+'</text></svg>';
  }
  function envelopperAccueil(){
    const A=root.MHAccueil38;if(!A||A.__mh395)return;
    const q0=A.quatorzaine;
    A.quatorzaine=function(){
      const h=q0.apply(this,arguments);if(!h)return h;
      const q=safe(()=>root.MH31.quatorzaine(),null);if(!q)return h;
      return h.replace('data-k="ma-quatorzaine">','data-k="ma-quatorzaine" data-mh395="anneau">'+anneau(q.actual,q.objective));
    };
    A.__mh395=true;
  }
  function poserBandeau(){
    const h=document.querySelector('#s-home .mh31-home');if(!h||h.querySelector('[data-k="bandeau"]'))return;
    h.insertAdjacentHTML('afterbegin',bandeau());
  }

  /* ---------- Saisie : cadran de 24 h ---------- */
  function arc(cx,cy,r,m0,m1){ /* minutes depuis minuit ; m1 peut dépasser 1440 (service de nuit) */
    if(m1<=m0)return '';const a=m0/1440,b=Math.min(m1,m0+1439)/1440;
    const p=t=>{const g=t*Math.PI*2-Math.PI/2;return f1(cx+r*Math.cos(g))+' '+f1(cy+r*Math.sin(g))};
    return 'M'+p(a)+' A'+r+' '+r+' 0 '+(b-a>0.5?1:0)+' 1 '+p(b);
  }
  function cadran(k){
    /* lecture seule : gd(k) créerait une journée vide dans DB.days */
    const d=safe(()=>DB.days[k],null);if(!d)return '';const r=safe(()=>cd(k),null);
    if(!d||d.t!=='T'||mn(d.deb)==null||mn(d.fin)==null)return '';
    const m0=mn(d.deb);let m1=mn(d.fin);if(m1<=m0)m1+=1440;
    const W=184,c=92,R=62;
    const pauses=(d.p||[]).map(p=>{const a=mn(p.d),b=mn(p.f);if(a==null||b==null)return '';let x=a,y=b;if(x<m0)x+=1440;if(y<=x)y+=1440;if(y<x)return '';
      return '<path d="'+arc(c,c,R,x,y)+'" '+S('fill:none;stroke:var(--m-s0);stroke-width:12;stroke-linecap:butt')+'></path>'}).join('');
    const ticks=[0,6,12,18].map(h=>{const g=h/24*Math.PI*2-Math.PI/2,x=c+(R+21)*Math.cos(g),y=c+(R+21)*Math.sin(g)+4;
      return '<text x="'+f1(x)+'" y="'+f1(y)+'" text-anchor="middle" '+S('fill:var(--m-onv);font-size:10px')+'>'+h+'h</text>'}).join('');
    return '<div class="mh395-cadran" data-k="cadran"><svg viewBox="0 0 '+W+' '+W+'" role="img" aria-label="Cadran 24 h : service de '+esc(d.deb)+' à '+esc(d.fin)+'">'+
      '<circle cx="'+c+'" cy="'+c+'" r="'+R+'" '+S('fill:none;stroke:var(--m-s4);stroke-width:20')+'></circle>'+
      '<path d="'+arc(c,c,R,m0,m1)+'" '+S('fill:none;stroke:var(--m-p);stroke-width:20;stroke-linecap:round')+'></path>'+pauses+
      '<circle cx="'+c+'" cy="'+c+'" r="46" '+S('fill:var(--m-pc)')+'></circle>'+
      '<text x="'+c+'" y="'+(c+4)+'" text-anchor="middle" '+S('fill:var(--m-onpc);font-size:24px;font-weight:800')+'>'+hm(r&&r.tte)+'</text>'+
      '<text x="'+c+'" y="'+(c+21)+'" text-anchor="middle" '+S('fill:var(--m-onpc);font-size:11px')+'>travaillées</text>'+ticks+
      '</svg></div>';
  }
  function poserCadran(){
    const kpi=document.getElementById('dKpi');if(!kpi)return;
    const k=safe(()=>curDate,null),h=k?cadran(k):'';
    let el=document.getElementById('mh395Cadran');
    if(!el){el=document.createElement('div');el.id='mh395Cadran';kpi.parentNode.insertBefore(el,kpi)}
    if(el.innerHTML!==h)el.innerHTML=h;
    /* V39.5.2 : un jour de repos (ou CP, RC…) sans heures : « Ma journée » (six cases à 0h00) masquée */
    const d=k?safe(()=>DB.days[k],null):null,carte=kpi.closest('.card');
    if(carte){const rien=!d||((d.t!=='T'&&d.t!=='NUIT')&&!d.deb&&!d.fin);carte.hidden=rien;carte.dataset.k='ma-journee'}
  }
  /* Saisie : quatorzaine et projection repliées (elles sont sur l'Accueil) */
  function replier(){
    const q=document.getElementById('dQuat'),p=document.getElementById('dProj');if(!q||!p)return;
    const cq=q.closest('.card'),cp=p.closest('.card');if(!cq||!cp||cq.parentNode.querySelector('[data-k="quatorzaine-saisie"]'))return;
    const det=document.createElement('details');det.className='card mh395-plus';det.dataset.k='quatorzaine-saisie';
    det.innerHTML='<summary>Quatorzaine et projection</summary>';
    cq.parentNode.insertBefore(det,cq);det.appendChild(cq);det.appendChild(cp);
    const t=document.querySelector('#s-jour #dKpi');const h2=t&&t.parentNode.querySelector('h2');if(h2&&h2.textContent==='Résumé du jour')h2.textContent='Ma journée';
  }

  function css(){if(document.getElementById('mh395dCss'))return;const s=document.createElement('style');s.id='mh395dCss';s.textContent=
    '.mh395-hero{position:relative;border-radius:var(--m-r-xl,32px);overflow:hidden;margin:0 0 12px;background:var(--m-tc)}'+
    '.mh395-amb{display:block;width:100%;height:150px}.mh395-hero-t{position:absolute;left:18px;top:14px;z-index:1;color:var(--m-ontc)}'+
    '.mh395-hero-t b{font-size:26px;font-weight:800;letter-spacing:-.4px}'+
    '@keyframes mh395roule{0%{transform:translate(-160px,58px)}100%{transform:translate(98px,58px)}}'+
    '@keyframes mh395gyro{0%,100%{opacity:1}50%{opacity:.35}}'+
    '.mh395-amb-v{animation:mh395roule 1.1s cubic-bezier(.2,.9,.3,1.15) both}.mh395-gyro{animation:mh395gyro 1s ease-in-out 3}'+
    '@media (prefers-reduced-motion:reduce){.mh395-amb-v,.mh395-gyro{animation:none}}'+
    '[data-mh395="anneau"]{display:grid!important;grid-template-columns:112px minmax(0,1fr);column-gap:14px;align-items:center}'+
    '[data-mh395="anneau"]>.mh395-anneau{grid-row:1/span 4;width:112px;height:112px}[data-mh395="anneau"]>:not(.mh395-anneau){grid-column:2}'+
    '[data-mh395="anneau"] .mh31-card-head .mh38h-big{display:none}[data-mh395="anneau"] .mh31-card-head b{font-size:20px}'+
    '[data-mh395="anneau"]>.mh31-bar{display:none}[data-mh395="anneau"] .mh31-bar-cap{flex-direction:column;align-items:flex-start;gap:2px}'+
    '.mh395-cadran{display:flex;justify-content:center;margin:4px 0 12px}.mh395-cadran svg{width:184px;height:184px}'+
    '.mh395-plus{padding:0!important;overflow:hidden}.mh395-plus>summary{cursor:pointer;list-style:none;min-height:56px;display:flex;align-items:center;padding:0 20px;font-weight:700;font-size:16px}'+
    '.mh395-plus>summary::-webkit-details-marker{display:none}.mh395-plus>summary::after{content:"";margin-left:auto;width:10px;height:10px;border-right:2px solid var(--m-onv);border-bottom:2px solid var(--m-onv);transform:rotate(45deg);transition:transform .3s cubic-bezier(.2,0,0,1)}'+
    '.mh395-plus[open]>summary::after{transform:rotate(225deg)}.mh395-plus>.card{margin:0!important;border-radius:0!important;box-shadow:none!important}'+
    '#dLbl .mh395-dl{display:block;font-size:12.5px;font-weight:600;color:var(--m-p);letter-spacing:.2px}'+
    '.mh395-prog{margin:0 0 10px}.mh395-prog>summary{cursor:pointer;list-style:none;min-height:48px;display:flex;align-items:center;gap:8px;padding:0 14px;border:1px dashed var(--m-outv);border-radius:24px;font-weight:600;color:var(--m-p)}'+
    '.mh395-prog>summary::-webkit-details-marker{display:none}.mh395-prog>summary::before{content:"+";font-size:20px;font-weight:700}.mh395-prog[open]>summary{margin-bottom:8px}'+
    ':root:not(#_):not(#__) body button.mh395-eff{background:transparent!important;color:var(--m-e)!important;border:1px solid var(--m-outv)!important;box-shadow:none!important}'+
    '[data-k="ma-journee"][hidden]{display:none!important}'+
    '.mh395-emo{display:none}'+
    ':root:not(#_) body .mh31-home .mh395-next{display:grid;grid-template-columns:1fr auto;gap:2px 10px;align-items:center;text-align:left;width:100%;padding:16px 20px;cursor:pointer}'+
    '.mh395-next .mh31-eyebrow{grid-column:1}.mh395-next b{grid-column:1;font-size:16px}.mh395-next em{grid-column:2;grid-row:1/span 2;font-style:normal;font-size:22px;color:var(--m-onv)}'+
        /* Expressive : les boutons se déforment à l'appui (ressort) */
    ':root:not(#_) body button.g,:root:not(#_) body .mh39v-ok{transition:border-radius .35s cubic-bezier(.34,1.56,.64,1),transform .2s cubic-bezier(.34,1.56,.64,1),background-color .2s}'+
    ':root:not(#_) body button.g:active,:root:not(#_) body .mh39v-ok:active{border-radius:12px!important}';
    document.head.appendChild(s)}

  /* V39.5.2 : émoji en tête d'un titre (« 💶 Fiche de paie… ») : masqué à l'affichage (Material 3, icônes ailleurs).
     Le texte n'est pas modifié (rangement des cartes, recherches, lecteurs d'écran : aria-hidden sur l'émoji seul). */
  const EMO=/^(\s*(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3])+\s*)/u;
  const VUS=new WeakSet();
  function emojis(racine){
    (racine||document).querySelectorAll('h2,h3').forEach(h=>{
      if(VUS.has(h))return;VUS.add(h); /* mémoire, pas d'attribut : la page compare parfois son HTML (carte Muse) */
      const t=h.firstChild;if(!t||t.nodeType!==3)return;const m=EMO.exec(t.nodeValue);if(!m||m[1].trim()===t.nodeValue.trim())return;
      const sp=document.createElement('span');sp.className='mh395-emo';sp.setAttribute('aria-hidden','true');sp.textContent=m[1];
      t.nodeValue=t.nodeValue.slice(m[1].length);h.insertBefore(sp,t);
    });
  }
  let attente=0;
  function surveillerEmojis(){
    emojis();if(!root.MutationObserver)return;
    new MutationObserver(()=>{if(attente)return;attente=requestAnimationFrame(()=>{attente=0;safe(()=>emojis())})}).observe(document.body,{childList:true,subtree:true});
  }

  function brancher(){
    css();envelopperAccueil();
    surveillerEmojis();
    const home=document.getElementById('s-home');
    if(home&&root.MutationObserver)new MutationObserver(()=>poserBandeau()).observe(home,{childList:true});
    const kpi=document.getElementById('dKpi');
    if(kpi&&root.MutationObserver)new MutationObserver(()=>poserCadran()).observe(kpi,{childList:true,characterData:true,subtree:true});
    replier();poserBandeau();poserCadran();
    safe(()=>root.MH31&&root.MH31.renderHome());
  }
  root.MHDessins={version:V,onde,cookie,anneau,cadran,bandeau,prenom,_test:{arc,mn}};
  envelopperAccueil();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',brancher,{once:true});else brancher();
})(window);
