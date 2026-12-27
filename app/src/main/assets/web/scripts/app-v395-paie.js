/*
 * MesHeures V39.5.0 : Paie simple, calculée comme le bulletin (maquette validée le 12/12/2026).
 *
 * 1. « Comme le bulletin » : le bulletin paie un salaire de base mensuel (base hebdomadaire × 52 / 12, soit 151h67 pour
 *    35 h), quelle que soit la durée du relevé (2 ou 3 quatorzaines), plus les heures sup. de chaque quatorzaine et les
 *    variables. MHPaieBulletin.brut(G) = brutOf() du moteur avec les heures normales remplacées par cette base : aucune
 *    formule nouvelle, le moteur (app-core) n'est pas modifié. Le Contrôle du mois compare ce brut au bulletin.
 * 2. Navigation ‹ › : d'un relevé réel au suivant (ROMI1, déclarés, règle), avec son nombre de quatorzaines.
 * 3. Carte « Paie de <mois> » en tête de l'écran : net du bulletin, tableau Bulletin / MesHeures, ce qui ne colle pas
 *    (TTE MesHeures / ROMI1 en barres, « C'est bon »), documents enregistrés.
 * Lecture seule sur les journées et les bulletins. Seul DB.per (relevé affiché) suit la navigation, comme avant.
 */
(function(root){
  'use strict';
  const V='1.2.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const num=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(Number(v));
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const hm=m=>{if(!num(m))return '—';const a=Math.abs(Math.round(m));return (m<0?'−':'')+Math.floor(a/60)+'h'+pad(a%60)};
  const eur=v=>num(v)?Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).replace(/ | /g,' ')+' €':'—';
  const dC=k=>String(k||'').slice(8,10)+'/'+String(k||'').slice(5,7);
  const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const NB='\u00a0';
  const de=m=>/^[aeiouéèh]/i.test(m)?'d’'+m:'de '+m;   /* « Paie d’octobre », « Paie de novembre » */
  const h100=min=>(Math.round(min/60*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+NB+'h';

  /* ---------- 1. calcul comme le bulletin ---------- */
  function baseMensuelleMin(){const b=Number(safe(()=>DB.s.base,35))||35;return Math.round(b*52/12*60)}
  function brut(G){
    if(!G)return null;
    return brutOf(Object.assign({},G,{nor:baseMensuelleMin()}));
  }

  /* ---------- 1 bis. deux estimations, bien séparées (V39.5.2) ----------
     À ce jour : ce que valent les heures déjà faites (moteur brutOf, heures normales = heures faites).
     Fin de relevé prévue : comme le bulletin (salaire de base mensuel) avec les heures sup. projetées : par quatorzaine,
     heures déjà comptées + services prévus restants (calendrier Prévu : durée connue), même règle que le moteur
     (base × 2 semaines, HS 25 % jusqu'à S.pl heures, HS 50 % au-delà). Lecture seule. */
  const vide=d=>!!d&&d.t==='REPOS'&&!d.deb&&!d.fin&&!d.note&&!(Array.isArray(d.p)&&d.p.length);
  const HM=/^\d{1,2}:\d{2}$/,enMin=h=>{const x=String(h).split(':');return Number(x[0])*60+Number(x[1])};
  /* V40.1.3 (audit du 19/12/2026) : durée d'un service programmé = début → fin programmés (auparavant 0, « sans durée ») */
  function dureeProg(s){if(!s||!HM.test(String(s.deb||''))||!HM.test(String(s.fin||'')))return 0;let m=enMin(s.fin)-enMin(s.deb);if(m<=0)m+=1440;return m}
  function prevu(k){
    const s=safe(()=>root.MHProgrammation&&root.MHProgrammation.service(k),null);   /* journée libre seulement (non saisie) */
    if(s)return {tte:dureeProg(s),src:'programme',deb:s.deb||null,fin:s.fin||null};
    const d=DB.days[k];if(d&&!vide(d))return null;   /* journée saisie (travail, congé, repos…) : déjà dans calcPer, jamais ajoutée */
    const idx=safe(()=>root.MHPrevuCalendrier.index(),null),e=idx&&idx.get(k);
    if(!e||e.etat==='conflit'||!Array.isArray(e.valeurs)||!e.valeurs.length)return null;
    const v=e.valeurs[0];if(safe(()=>root.MHComparaison.naturePrevu(v).nature,null)!=='travail')return null;
    const t=Number(v.dureeMin);return {tte:t>0?t:0,src:'prevu'};
  }
  /* V40.1.3 : reste du service en cours, jusqu'à la fin programmée ; sans fin connue, rien d'ajouté (dit à l'écran) */
  function resteEnCours(k,maintenant){
    const d=DB.days[k];if(!d||!d.running||HM.test(String(d.fin||'')))return null;
    const p=d.prog,fin=p&&p.etat==='demarre'&&HM.test(String(p.fin||''))?p.fin:null;
    if(!fin)return {min:0,fin:null};
    const n=maintenant||new Date(),now=n.getHours()*60+n.getMinutes(),deb=HM.test(String(d.deb||''))?enMin(d.deb):null;
    let f=enMin(fin);if(deb!=null&&f<=deb)f+=1440;let nowA=now;if(deb!=null&&nowA<deb)nowA+=1440;
    return {min:Math.max(0,f-nowA),fin};
  }
  /* « À ce jour » : heures faites, valorisées par le moteur (heures normales = heures faites).
     « Fin du relevé prévue » : comme le bulletin, salaire de base mensuel (base × 52 / 12) au lieu des heures normales
     faites, plus les heures sup. projetées par quatorzaine (même règle que le moteur) avec : le reste du service en cours
     jusqu'à sa fin programmée, les services programmés ou prévus des jours libres à venir (jamais une journée saisie :
     congé, repos, ou travail saisi d'avance, déjà compté). Aucune journée type, aucune moyenne. Le détail de l'écart entre
     les deux montants est rendu (detail) et affiché. Lecture seule. */
  function estimations(start,nb,maintenant){
    const p=start?{start,nb:nb||2,end:addD(start,(nb||2)*14-1)}:pp(DB.per.start);
    const R=safe(()=>calcPer(p.start,p.nb||2),null);if(!R)return null;
    const G=R.G,S=DB.s,auj=today(),termine=p.end<auj,coef=Number(S.net)>0;
    const ajd=brutOf(G);
    let jours=0,inconnus=0,minutes=0;const prevus=[];
    const enCours=termine?null:resteEnCours(auj,maintenant);
    const Q=R.Q.map((o,i)=>{let plus=0;const a=addD(p.start,i*14);
      for(let j=0;j<14;j++){const k=addD(a,j);if(k<auj)continue;
        if(k===auj){if(enCours){plus+=enCours.min;minutes+=enCours.min;continue}
          const dj=DB.days[k];if(dj&&!vide(dj))continue;}   /* aujourd'hui saisi (fait ou commencé) : déjà dans calcPer */
        const f=prevu(k);if(!f)continue;jours++;prevus.push({date:k,min:f.tte,src:f.src});if(f.tte>0){plus+=f.tte;minutes+=f.tte}else inconnus++}
      const N=S.base*120,seuil=o.seuil+plus;
      return {h25:Math.min(Math.max(seuil-N,0),S.pl*60),h50:Math.max(seuil-N-S.pl*60,0)}});
    const Gp=Object.assign({},G,{h25:Q.reduce((t,q)=>t+q.h25,0),h50:Q.reduce((t,q)=>t+q.h50,0),trav:G.trav+jours});
    Gp.hab=Gp.trav*S.hab;
    const fin=brut(Gp),base=brut(G);   /* base : mêmes heures qu'à ce jour, salaire de base mensuel */
    const nv=b=>coef?b.netEst:null,dn=(x,y)=>x!=null&&y!=null?(Math.round(x*100)-Math.round(y*100))/100:null;   /* écart des montants affichés, au centime */
    return {periode:p,termine,coef,
      aCeJour:{brut:ajd.tot,net:nv(ajd),tte:G.tte,trav:G.trav},
      fin:{brut:fin.tot,net:nv(fin),jours,inconnus,minutes,h25:Gp.h25,h50:Gp.h50},
      detail:{baseMensuelleMin:baseMensuelleMin(),normalesMin:G.nor,
        base:{min:baseMensuelleMin()-G.nor,brut:Math.round((base.tot-ajd.tot)*100)/100,net:dn(nv(base),nv(ajd))},
        projection:{brut:Math.round((fin.tot-base.tot)*100)/100,net:dn(nv(fin),nv(base)),h25:Gp.h25-G.h25,h50:Gp.h50-G.h50,minutes,jours,prevus,
          enCours:enCours?{min:enCours.min,fin:enCours.fin}:null}}};
  }
  /* Texte court de l'écart « à ce jour » → « fin prévue », pour l'Accueil et l'écran Paie */
  function explication(E){
    if(!E||!E.detail)return [];
    const D=E.detail,L=[];
    if(Math.abs(D.base.min)>=1&&D.base.net!=null&&Math.abs(D.base.net)>=0.01)
      L.push((D.base.net>=0?'+':'−')+eur(Math.abs(D.base.net))+' de salaire de base mensuel : '+hm(D.baseMensuelleMin)+' payées au bulletin pour '+hm(D.normalesMin)+' normales faites');
    const P=D.projection;
    if(P.enCours)L.push(P.enCours.fin?'service en cours compté jusqu’à '+P.enCours.fin+' (+'+hm(P.enCours.min)+', sans pause)':'service en cours compté jusqu’à maintenant : fin non programmée');
    L.push(P.jours?P.jours+' service'+(P.jours>1?'s':'')+' prévu'+(P.jours>1?'s':'')+' d’ici le '+dC(E.periode.end)+(E.fin.inconnus?' (dont '+E.fin.inconnus+' sans durée)':''):'aucun service prévu d’ici le '+dC(E.periode.end));
    if(P.net!=null&&Math.abs(P.net)>=0.01)L.push((P.net>=0?'+':'−')+eur(Math.abs(P.net))+' d’heures à venir'+(P.h25||P.h50?' (HS 25 % +'+hm(P.h25)+(P.h50?', HS 50 % +'+hm(P.h50):'')+')':''));
    return L;
  }

  /* ---------- 2. relevés réels ---------- */
  const pp=k=>mhQuatorzaine.payPeriod(k);
  function aligner(){
    const st=safe(()=>DB.per.start,null);if(!st)return false;
    const p=safe(()=>pp(st),null);
    if(p&&p.start===st&&p.nb&&DB.per.nb!==p.nb){DB.per.nb=p.nb;return true}
    return false;
  }
  function allerA(n){
    let p=pp(DB.per.start);
    for(let i=0;i<Math.abs(n);i++)p=pp(n>0?addD(p.end,1):addD(p.start,-1));
    DB.per.start=p.start;DB.per.nb=p.nb||2;
    save();mhRefresh('pay-field');
  }
  function envelopper(){
    if(root.__mh395paie)return;root.__mh395paie=true;
    if(typeof root.goPer==='function')root.goPer=function(n){allerA(Number(n)||0)};
    if(typeof root.renderPayBase==='function'){const o=root.renderPayBase;root.renderPayBase=function(){aligner();const r=o.apply(this,arguments);safe(()=>poser());return r}}
  }

  /* ---------- 3. carte « Paie de <mois> » ---------- */
  function donnees(){
    const p=pp(DB.per.start);
    const G=safe(()=>calcPer(p.start,p.nb||2).G,null),B=G?brut(G):null;
    const c=safe(()=>root.MHControle.analyser(p.start),null);
    const L=k=>c?c.lignes.find(l=>l.cle===k)||null:null;
    return {p,G,B,c,brut:L('brut'),net:L('net'),hs25:L('hs25'),hs50:L('hs50'),tte:L('tte'),mois:MOIS[Number(p.end.slice(5,7))-1]};
  }
  function fiche(){
    return '<svg class="mh395p-fiche" viewBox="0 0 120 110" aria-hidden="true">'+
      '<g transform="rotate(-6 52 49)"><rect x="20" y="6" width="64" height="86" rx="10" style="fill:var(--m-s0)"></rect>'+
      '<path d="M32 26h40M32 40h40M32 54h26" style="stroke:var(--m-outv);stroke-width:4;stroke-linecap:round"></path>'+
      '<path d="M32 72h18" style="stroke:var(--m-p);stroke-width:4;stroke-linecap:round"></path></g>'+
      '<circle cx="88" cy="82" r="20" style="fill:var(--m-t)"></circle><circle cx="88" cy="82" r="13" style="fill:none;stroke:var(--m-tc);stroke-width:3"></circle>'+
      '<circle cx="102" cy="64" r="14" style="fill:var(--m-tc);stroke:var(--m-t);stroke-width:3"></circle></svg>';
  }
  function ligne(lib,b,m,pos){
    return '<div class="mh395p-l" data-pos="'+pos+'"><span>'+lib+'</span><span>'+b+'</span><span>'+m+'</span></div>';
  }
  function html(){
    const d=donnees(),p=d.p,net=d.net,b=d.brut;
    const bulNet=net&&num(net.ref)?net.ref:null,mhNet=d.B&&Number(safe(()=>DB.s.net,0))>0?d.B.netEst:null;
    const segs=[];for(let i=0;i<(p.nb||2);i++){const a=addD(p.start,14*i),z=addD(a,13);segs.push('<span>'+dC(a)+' → '+dC(z)+'</span>')}
    const E=safe(()=>estimations(p.start,p.nb),null);
    let h='<div class="card mh395p" data-k="paie-simple">'+
      '<div class="mh395p-seg" data-n="'+(p.nb||2)+'">'+segs.join('')+'</div>';
    if(bulNet!=null){
      h+='<div class="mh395p-hero" data-k="bulletin"><div><small>Net payé, selon le bulletin</small><b data-k="net">'+eur(bulNet)+'</b>'+
        '<small>MesHeures : '+eur(E&&E.fin.net)+'</small></div>'+fiche()+'</div>';
    }else if(E&&E.termine){
      h+='<div class="mh395p-hero" data-k="termine"><div><small>Relevé terminé · net estimé</small><b data-k="net">'+eur(E.fin.net)+'</b>'+
        '<small>Calculé comme le bulletin, en attente du bulletin</small></div>'+fiche()+'</div>';
    }else if(E){
      const auj=today();
      h+='<div class="mh395p-hero" data-k="fin-prevue"><div><small>Fin de relevé prévue · '+dC(p.end)+'</small><b data-k="net">'+eur(E.fin.net)+'</b>'+
        '<small>net, si le planning est tenu : salaire de base + heures sup. prévues</small></div>'+fiche()+'</div>'+
        '<div class="mh395p-ajd" data-k="a-ce-jour"><div><small>À ce jour · '+dC(auj)+'</small><b>'+eur(E.aCeJour.net)+'</b></div>'+
        '<p>net pour les '+hm(E.aCeJour.tte)+' déjà faites ('+E.aCeJour.trav+' jour'+(E.aCeJour.trav>1?'s':'')+')</p>'+
        '<ul class="mh395p-expl" data-k="ecart-fin">'+explication(E).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>';
      if(!E.coef)h+='<p class="mh395p-n">Net : règle le coefficient du net dans Réglages.</p>';
    }
    const m=(x,f)=>x&&num(x.mh)?f(x.mh):'—',r=(x,f)=>x&&num(x.ref)?f(x.ref):'—';
    if(bulNet!=null||(b&&num(b.ref)))h+='<div class="mh395p-t"><div class="mh395p-l mh395p-th"><span></span><span>Bulletin</span><span>MesHeures</span></div>'+
      ligne('Brut',r(b,eur),d.B?eur(Math.round(d.B.tot*100)/100):'—','h')+
      ligne('Salaire de base','—'!==r(b,eur)?h100(baseMensuelleMin()):'—',h100(baseMensuelleMin()),'m')+
      ligne('Heures sup. 25'+NB+'%',r(d.hs25,hm),m(d.hs25,hm),'m')+
      ligne('Heures sup. 50'+NB+'%',r(d.hs50,hm),m(d.hs50,hm),'b')+'</div>';
    /* ce qui ne colle pas : TTE MesHeures / ROMI1 */
    const t=d.tte,id='PAIE_TTE|'+p.start,ctx=t?t.mh+'/'+t.ref:'';
    if(t&&num(t.mh)&&num(t.ref)&&t.statut==='ecart'&&!safe(()=>root.MHVu.vu(id,ctx),false)){
      const mx=Math.max(t.mh,t.ref)||1,diff=t.mh-t.ref;
      h+='<div class="mh395p-ecart" data-k="ecart-tte"><b>'+hm(Math.abs(diff))+' de '+(diff>0?'plus':'moins')+' que le ROMI1</b>'+
        '<div class="mh395p-bar"><span>MesHeures</span><em>'+hm(t.mh)+'</em><i><u style="width:'+(t.mh/mx*100).toFixed(1)+'%"></u></i></div>'+
        '<div class="mh395p-bar" data-r="1"><span>ROMI1</span><em>'+hm(t.ref)+'</em><i><u style="width:'+(t.ref/mx*100).toFixed(1)+'%"></u></i></div>'+
        '<p class="mh395p-b"><button type="button" class="g" onclick="MHPaieBulletin.voirJours()">Voir les jours</button>'+
        '<button type="button" class="mh39v-ok" data-k="cest-bon" onclick="MHPaieBulletin.cestBon(\''+esc(id)+'\',\''+esc(ctx)+'\')">C’est bon</button></p></div>';
    }
    /* documents */
    const romi=d.c&&d.c.sources&&d.c.sources.romi&&d.c.sources.romi.statut!=='absent',bul=d.c&&d.c.sources&&d.c.sources.bulletin;
    if(E&&!E.termine&&!romi&&!bul)return h+'</div>'; /* relevé en cours : ROMI1 et bulletin viendront à la fin */
    h+='<div class="mh395p-docs">'+
      '<div data-ok="'+(romi?1:0)+'"><span>ROMI1 du '+dC(p.start)+' au '+dC(p.end)+'</span><em>'+(romi?'enregistré':'à ajouter')+'</em></div>'+
      '<div data-ok="'+(bul?1:0)+'"><span>Bulletin de '+esc(d.mois)+'</span><em>'+(bul?'enregistré':'à ajouter')+'</em></div></div>';
    return h+'</div>';
  }
  function poser(){
    const sec=document.getElementById('s-paie'),nav=sec&&sec.querySelector('.nav');if(!nav)return;
    const p=pp(DB.per.start),lbl=document.getElementById('pLbl');
    if(lbl&&p.start===DB.per.start)lbl.innerHTML='<b>Paie '+de(MOIS[Number(p.end.slice(5,7))-1])+'</b><small>Heures du '+dC(p.start)+' au '+dC(p.end)+'</small>';
    let el=sec.querySelector('[data-k="paie-simple"]');const h=safe(html,'');
    if(!el){nav.insertAdjacentHTML('afterend',h);return}
    el.outerHTML=h;
  }
  function cestBon(id,ctx){if(root.MHVu&&root.MHVu.ignorer(id,'C’est bon',ctx))poser()}
  function voirJours(){const e=document.querySelector('#s-paie [data-k="controle"]');if(e){const det=e.closest('details');if(det)det.open=true;e.scrollIntoView({block:'start',behavior:'smooth'})}}

  function css(){if(document.getElementById('mh395pCss'))return;const s=document.createElement('style');s.id='mh395pCss';s.textContent=
    '#pLbl b{display:block;font-size:20px;font-weight:800}#pLbl small{display:block;font-size:12px;color:var(--m-onv);font-weight:500}'+
    '.mh395p{display:flex;flex-direction:column;gap:12px}'+
    '.mh395p-seg{display:grid;grid-template-columns:repeat(var(--n,2),minmax(0,1fr));gap:4px}.mh395p-seg[data-n="3"]{--n:3}.mh395p-seg[data-n="1"]{--n:1}'+
    '.mh395p-seg span{background:var(--m-sec);color:var(--m-onsec);border-radius:6px;padding:8px 0;text-align:center;font-size:12.5px;font-weight:600}'+
    '.mh395p-seg span:first-child{border-radius:14px 6px 6px 14px}.mh395p-seg span:last-child{border-radius:6px 14px 14px 6px}.mh395p-seg span:only-child{border-radius:14px}'+
    '.mh395p-hero{display:flex;align-items:center;gap:8px;background:var(--m-pc);color:var(--m-onpc);border-radius:28px;padding:16px 16px 16px 20px}'+
    '.mh395p-hero>div{flex:1;min-width:0}.mh395p-hero small{display:block;font-size:13px;font-weight:600}.mh395p-hero b{display:block;font-size:clamp(22px,7.6vw,32px);font-weight:800;letter-spacing:-1px;line-height:1.1;margin:2px 0 4px}'+
    '.mh395p-fiche{width:clamp(56px,18vw,84px);height:auto;flex:none}.mh395p-hero b{white-space:nowrap}'+
    '.mh395p-ajd{background:var(--m-s2);border-radius:24px;padding:14px 18px}.mh395p-ajd small{display:block;font-size:13px;font-weight:700;color:var(--m-onv)}'+
    '.mh395p-ajd b{display:block;font-size:clamp(20px,6.4vw,26px);white-space:nowrap;font-weight:800;margin:2px 0}.mh395p-ajd p{margin:0;font-size:13px;color:var(--m-onv);line-height:1.4}'+
    '.mh395p-t{display:flex;flex-direction:column;gap:3px}.mh395p-l{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1fr);gap:6px;align-items:baseline;background:var(--m-s1);padding:12px 14px;border-radius:6px;font-size:14px}'+
    '.mh395p-l>span:not(:first-child){text-align:right}.mh395p-l>span:first-child{font-weight:600}.mh395p-l[data-pos="h"]{border-radius:22px 22px 6px 6px}.mh395p-l[data-pos="b"]{border-radius:6px 6px 22px 22px}'+
    '.mh395p-th{background:none;padding:0 14px;font-size:11px;font-weight:700;color:var(--m-onv);text-transform:uppercase}'+
    '.mh395p-n{margin:0 4px;font-size:12.5px;line-height:1.45;color:var(--m-onv)}'+
    '.mh395p-ecart{background:var(--m-tc);color:var(--m-ontc);border-radius:24px;padding:16px;display:flex;flex-direction:column;gap:10px}.mh395p-ecart>b{font-size:17px}'+
    '.mh395p-bar{display:grid;grid-template-columns:auto 1fr;gap:4px 8px;font-size:13px}.mh395p-bar em{font-style:normal;font-weight:700;text-align:right}'+
    '.mh395p-bar i{grid-column:1/-1;height:12px;border-radius:6px;background:var(--m-s0);overflow:hidden}.mh395p-bar u{display:block;height:12px;border-radius:6px;background:var(--m-t)}.mh395p-bar[data-r] u{background:var(--m-ontc)}'+
    '.mh395p-b{display:flex;gap:8px;margin:0}.mh395p-b button{flex:1;min-height:48px;border-radius:24px;margin:0}.mh395p .mh39v-ok{background:var(--m-p);color:var(--m-onp);border:0;font-weight:700}'+
    '.mh395p-docs{display:flex;flex-direction:column;gap:3px}.mh395p-docs>div{display:flex;justify-content:space-between;gap:8px;background:var(--m-s1);padding:12px 14px;border-radius:6px;font-size:14px}'+
    '.mh395p-docs>div:first-child{border-radius:20px 20px 6px 6px}.mh395p-docs>div:last-child{border-radius:6px 6px 20px 20px}.mh395p-docs em{font-style:normal;font-weight:700;color:var(--m-onv)}.mh395p-docs [data-ok="1"] em{color:var(--m-p)}';
    document.head.appendChild(s)}

  root.MHPaieBulletin={version:V,brut,estimations,explication,baseMensuelleMin,aligner,allerA,html,poser,cestBon,voirJours};
  function brancher(){css();envelopper();if((root.curTab||'')==='paie')safe(()=>renderPay())}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',brancher,{once:true});else brancher();
})(window);
