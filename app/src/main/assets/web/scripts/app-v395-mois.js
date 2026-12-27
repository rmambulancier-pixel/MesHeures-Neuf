/*
 * MesHeures V39.5.2 : Planning › Vue mensuelle, rendu professionnel (retour terrain du 13/12/2026).
 *  - Calendrier : cases de même taille, une seule valeur (TTE), teinte selon les heures, point discret pour une alerte,
 *    total de la semaine dans une 8e colonne ; semaines à venir sans saisie : un tiret, sans « 0h00 · 0 j ».
 *  - Graphique « Heures par jour » : axe 0 / 6 h / 10 h / 12 h, repère des 7 h (35 h / 5), barres au-delà de 10 h en
 *    couleur d'alerte, week-ends marqués, numéros tous les 5 jours.
 *  - Total du mois : TTE, amplitude, jours, paniers, nuit (même format d'heures partout) ; « HS potentiel » retiré
 *    (les HS se comptent par quatorzaine, voir Paie).
 *  - « Dimanches et fériés » : seulement eux ; les alertes sont dans Vérifications (une ligne y renvoie).
 * Lecture seule : cd(k) et DB.days[k], jamais gd() (qui crée des journées). Le mode « Journées » (liste) est inchangé.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const hm=m=>{m=Math.max(0,Math.round(Number(m)||0));return Math.floor(m/60)+'h'+pad(m%60)};
  const TRAVAIL=t=>t==='T'||t==='NUIT';
  const LIB={CP:'CP',RC:'RC',MAL:'Mal.',FORMATION:'Form.'};

  function jours(ym){const y=+ym.slice(0,4),m=+ym.slice(5,7),n=new Date(y,m,0).getDate(),off=(new Date(y,m-1,1).getDay()+6)%7;return {n,off}}

  /* ---------- calendrier ---------- */
  function calendrier(ym){
    const {n,off}=jours(ym),auj=today();
    let h='<div class="mh395m-cal" role="grid" aria-label="Calendrier du mois">'+['Lun','Mar','Mer','Jeu','Ven','Sam','Dim','Sem.'].map(x=>'<div class="mh395m-h">'+x+'</div>').join('');
    const nbSem=Math.ceil((off+n)/7);
    for(let w=0;w<nbSem;w++){
      let tte=0,trav=0;
      for(let c=0;c<7;c++){
        const j=w*7+c-off+1;
        if(j<1||j>n){h+='<div class="mh395m-c" data-vide="1"></div>';continue}
        const k=ym+'-'+pad(j),d=safe(()=>DB.days[k],null),r=safe(()=>cd(k),null)||{tte:0,al:[]};
        const trv=d&&TRAVAIL(d.t)&&r.tte>0;if(trv){tte+=r.tte;trav++}
        const niv=r.al&&r.al.some(a=>a.lvl==='b')?'b':r.al&&r.al.length?'w':'';
        const intens=trv?Math.min(1,r.tte/600):0;
        const val=trv?hm(r.tte):d&&LIB[d.t]?LIB[d.t]:'';
        h+='<button type="button" class="mh395m-c'+(k===auj?' auj':'')+(k>auj?' futur':'')+(c>4?' we':'')+'" data-k="'+k+'" data-t="'+esc(d?d.t:'')+'"'+
          (trv?' style="--i:'+intens.toFixed(2)+'"':'')+' onclick="mhOpenDay(\''+k+'\')" aria-label="'+j+' : '+(val||'rien')+(niv?' · alerte':'')+'">'+
          '<span class="n">'+j+'</span>'+(val?'<b>'+val+'</b>':'')+(niv?'<i class="pt" data-n="'+niv+'"></i>':'')+'</button>';
      }
      h+='<div class="mh395m-s" data-k="semaine"'+(trav?'':' data-vide="1"')+'>'+(trav?'<b>'+hm(tte)+'</b><small>'+trav+' j</small>':'<small>—</small>')+'</div>';
    }
    return h+'</div>';
  }

  /* ---------- graphique ---------- */
  function graphique(ym){
    const {n}=jours(ym),W=340,H=170,g=28,b=20,x0=g,larg=(W-g-4)/n;
    /* V40.7.0 : l'échelle suit la plus longue journée du mois (12 h au minimum), aucune barre n'est plus rognée */
    let haut=12*60;for(let j=1;j<=n;j++){const r=safe(()=>cd(ym+'-'+pad(j)),null);if(r&&r.tte>haut)haut=Math.ceil(r.tte/60)*60}
    const y=m=>(H-b)-(Math.min(m,haut)/haut)*(H-b-8);
    let s='<svg class="mh395m-g" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Heures travaillées par jour">';
    for(let j=1;j<=n;j++){const dw=new Date(+ym.slice(0,4),+ym.slice(5,7)-1,j).getDay();if(dw===0||dw===6)s+='<rect x="'+(x0+(j-1)*larg).toFixed(1)+'" y="8" width="'+larg.toFixed(1)+'" height="'+(H-b-8)+'" class="we"></rect>'}
    [[0,'0'],[360,'6 h'],[600,'10 h'],[720,'12 h']].forEach(([m,l])=>{s+='<line x1="'+x0+'" x2="'+(W-4)+'" y1="'+y(m).toFixed(1)+'" y2="'+y(m).toFixed(1)+'" class="grille"></line><text x="'+(g-4)+'" y="'+(y(m)+3.5).toFixed(1)+'" text-anchor="end" class="ax">'+l+'</text>'});
    s+='<line x1="'+x0+'" x2="'+(W-4)+'" y1="'+y(420).toFixed(1)+'" y2="'+y(420).toFixed(1)+'" class="repere"></line>';
    for(let j=1;j<=n;j++){
      const k=ym+'-'+pad(j),d=safe(()=>DB.days[k],null),r=safe(()=>cd(k),null);
      const t=d&&TRAVAIL(d.t)&&r?r.tte:0,xx=x0+(j-1)*larg+larg*0.15,w=larg*0.7;
      if(t>0)s+='<rect x="'+xx.toFixed(1)+'" y="'+y(t).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+((H-b)-y(t)).toFixed(1)+'" rx="'+Math.min(3,w/2).toFixed(1)+'" class="'+(t>600?'barre haut':'barre')+'"><title>'+j+' : '+hm(t)+'</title></rect>';
      if(j===1||j%5===0)s+='<text x="'+(x0+(j-0.5)*larg).toFixed(1)+'" y="'+(H-6)+'" text-anchor="middle" class="ax">'+j+'</text>';
    }
    return s+'</svg><p class="mh395m-leg"><i class="barre"></i>heures du jour <i class="haut"></i>plus de 10 h <i class="rep"></i>7 h (35 h sur 5 jours)</p>';
  }

  /* ---------- totaux, dimanches et fériés ---------- */
  function totaux(s){
    return [['TTE',hm(s.tte)],['Amplitude',hm(s.amp)],['Jours travaillés',s.trav],['Paniers',(s.ir||0)+(s.iru||0)],['Heures de nuit',hm(s.nuit)]]
      .map(x=>'<div class="kpi"><b>'+x[1]+'</b><span>'+x[0]+'</span></div>').join('');
  }
  function dimFer(s,ym){
    let h='';
    if(s.dim)h+='<div class="mh395m-l"><b>'+s.dim+'</b> dimanche'+(s.dim>1?'s':'')+' travaillé'+(s.dim>1?'s':'')+'</div>';
    if(s.fer)h+='<div class="mh395m-l"><b>'+hm(s.fer)+'</b> sur des jours fériés</div>';
    if(!h)h='<div class="mh395m-l mut">Aucun dimanche ni jour férié travaillé.</div>';
    const a=(s.alerts||[]).length;
    if(a)h+='<button type="button" class="g mh395m-v" onclick="tab(\'analyse\')">'+a+' alerte'+(a>1?'s':'')+' ce mois · voir les vérifications ›</button>';
    return h;
  }

  function rendre(){
    if(typeof curMonth==='undefined')return;
    const ym=curMonth,s=safe(()=>mhMonthStats(ym),null);
    const cal=document.getElementById('mCal');
    if(cal){const c=typeof monthMode==='undefined'||monthMode!=='planning';cal.classList.toggle('mh395m-host',c);if(c)cal.innerHTML=calendrier(ym)}
    const g=document.getElementById('mChart');if(g){g.innerHTML=graphique(ym);g.classList.add('mh395m-gw');const t=g.parentNode.querySelector('h2');if(t)t.textContent='Heures par jour'}
    if(s){const k=document.getElementById('mKpi');if(k)k.innerHTML=totaux(s);
      const dm=document.getElementById('mDim');if(dm){dm.innerHTML=dimFer(s,ym);const t=dm.parentNode.querySelector('h2');if(t)t.textContent='Dimanches et fériés'}}
    const lg=document.querySelector('.month-calendar-card .month-legend');if(lg)lg.style.display='none';
    const aide=document.querySelector('.month-calendar-card .month-help');if(aide)aide.textContent='Touche une journée pour l’ouvrir · total de la semaine à droite';
  }
  function envelopper(){
    if(typeof root.renderMonth!=='function'||root.renderMonth.__mh395)return;
    const o=root.renderMonth;root.renderMonth=function(){const r=o.apply(this,arguments);safe(rendre);return r};root.renderMonth.__mh395=true;
  }
  function css(){if(document.getElementById('mh395mCss'))return;const s=document.createElement('style');s.id='mh395mCss';s.textContent=
    ':root:not(#_) body #mCal.mh395m-host{display:block!important;grid-template-columns:none!important;gap:0!important;padding:0!important;background:none!important}'+
    '.mh395m-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr)) minmax(0,1.15fr);gap:4px}'+
    '.mh395m-h{font-size:11px;font-weight:700;color:var(--m-onv);text-align:center;padding:2px 0 4px}.mh395m-h:last-child{color:var(--m-p)}'+
    '.mh395m-c{position:relative;height:56px;margin:0;padding:4px 3px;border:0;border-radius:12px;background:var(--m-s1);color:var(--m-on);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:0;font:inherit;box-shadow:none}'+
    '.mh395m-c[data-vide]{background:none}.mh395m-c.we{background:var(--m-s0)}'+
    '.mh395m-c[style*="--i"]{background:color-mix(in srgb,var(--m-p) calc(var(--i) * 22% + 8%),var(--m-s1));color:var(--m-on)}'+
    '.mh395m-c .n{position:absolute;top:4px;left:6px;font-size:11px;font-weight:600;color:var(--m-onv)}.mh395m-c[style*="--i"] .n{color:var(--m-on)}'+
    '.mh395m-c b{font-size:12.5px;font-weight:800;margin-top:10px;letter-spacing:-.2px}'+
    '.mh395m-c[data-t="CP"] b,.mh395m-c[data-t="RC"] b,.mh395m-c[data-t="MAL"] b{font-size:11px;font-weight:700;color:var(--m-t)}'+
    '.mh395m-c.auj{outline:2px solid var(--m-p);outline-offset:-2px}.mh395m-c.futur .n{opacity:.6}'+
    '.mh395m-c .pt{position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--m-w,#e0a72e)}.mh395m-c .pt[data-n="b"]{background:var(--m-e)}'+
    '.mh395m-s{display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:12px;background:var(--m-sec);color:var(--m-onsec);height:56px}'+
    '.mh395m-s[data-vide]{background:var(--m-s1);color:var(--m-onv)}.mh395m-s b{font-size:12.5px;font-weight:800}.mh395m-s small{font-size:10.5px;opacity:.85}'+
    '.mh395m-gw{height:auto!important;display:block!important;padding:0!important;background:none!important}.mh395m-g{display:block;width:100%;height:auto}'+
    '.mh395m-g .we{fill:var(--m-s1)}.mh395m-g .grille{stroke:var(--m-outv);stroke-width:1}.mh395m-g .repere{stroke:var(--m-t);stroke-width:1.5;stroke-dasharray:4 3}'+
    '.mh395m-g .ax{fill:var(--m-onv);font-size:9.5px}.mh395m-g .ax.rep{fill:var(--m-t);font-weight:700}.mh395m-g .barre{fill:var(--m-p)}.mh395m-g .barre.haut{fill:var(--m-e)}'+
    '.mh395m-leg{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;margin:8px 0 0;font-size:12px;color:var(--m-onv)}'+
    '.mh395m-leg i{display:inline-block;width:12px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}.mh395m-leg i.barre{background:var(--m-p)}.mh395m-leg i.haut{background:var(--m-e)}.mh395m-leg i.rep{height:0;border-top:2px dashed var(--m-t);border-radius:0}'+
    '.mh395m-l{padding:8px 0;font-size:15px}.mh395m-l b{font-size:17px;margin-right:4px}.mh395m-v{width:100%;margin:8px 0 0;min-height:48px;border-radius:24px}';
    document.head.appendChild(s)}
  root.MHMois395={version:V,calendrier,graphique,rendre};
  function brancher(){css();envelopper();if((root.curTab||'')==='mois')safe(()=>renderMonth())}
  envelopper();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',brancher,{once:true});else brancher();
})(window);
