/*
 * MesHeures V39.9.7 · refonte visuelle (V40) et E5 (conformité préventive).
 *
 * 1. MHEcarts : écran « Écarts » (ancien onglet Analyse).
 *    - total ventilé par nature (« natures différentes, brut estimé ») : jamais un cumul présenté comme une créance ;
 *    - filtre par statut (constaté, réclamé, régularisé, abandonné), une ligne par écart chiffré, montant et statut en
 *      orange, détail jour par jour, quatre actions nommées (jamais « C'est bon ») ;
 *    - « Pour information » replié : constats non chiffrés ou à qualifier, droits en repos.
 *    Lecture seule de MHAnomaliesEmployeur et MHCreances : aucun calcul nouveau, aucun montant modifié.
 * 2. MHConformiteJour (E5) : pendant le service et après, limites à venir de la journée en cours (amplitude 12 h et
 *    14 h, TTE 10 h, 48 h dans la semaine, repos de 11 h, travail de nuit) et alertes du planning des 14 prochains jours
 *    (MHPlanningAvenir). Neutre avant la limite, rouge seulement quand elle est franchie. Lecture seule de cd(k).
 *    V40.1 : notifications Android avant ces limites (lignesAndroid → MesHeuresAndroid.limitesSync → LimitesPlan, Java),
 *    30 min avant 12 h et 14 h d'amplitude, 15 min avant 10 h de travail effectif, 30 min avant 48 h dans la semaine.
 * L'apparence par défaut (thème clair, palette neutre à accent bleu) est dans app-theme.js et app-v395-couleurs.js.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const num=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(Number(v));
  const p2=n=>String(n).padStart(2,'0');
  const r2=x=>Math.round(x*100)/100;
  const isoDay=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''));
  const dC=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7):'—';
  const dFr=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'—';
  const hm=m=>{m=Math.round(Number(m)||0);const s=m<0?'−':'';m=Math.abs(m);return s+Math.floor(m/60)+'h'+p2(m%60)};
  const clock=m=>{m=((Math.round(m)%1440)+1440)%1440;return p2(Math.floor(m/60))+':'+p2(m%60)};
  const eur=n=>{if(!num(n))return '—';const v=Number(n),s=Math.abs(v).toFixed(2).split('.');return (v<0?'−':'')+s[0].replace(/\B(?=(\d{3})+(?!\d))/g,' ')+','+s[1]+' €'};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const moisDe=ym=>/^\d{4}-\d{2}$/.test(String(ym||''))?MOIS[Number(ym.slice(5))-1]:null;
  const regle=(n,d)=>safe(()=>Number(root.MH_LEGAL.rules[n].value),d)||d;

  /* ================= 1. Écarts ================= */
  const NATURES={jours_absents:'Journées retirées du relevé',pauses_deduites:'Pauses déduites au relevé',horaires:'Horaires différents du relevé',
    ferie:'Majoration de férié',conversion_rc:'HS converties en repos irrégulièrement',minimum_journalier:'Minimum journalier',conges_payes:'Congés payés',ecarts:'HS non expliquées par le relevé'};
  const STATUTS={constate:'Constaté',reclame:'Réclamé',regularise:'Régularisé',abandonne:'Abandonné'};
  let filtre='constate';

  function donnees(){
    const B=safe(()=>root.MHCreances.bilan(),null),A=safe(()=>root.MHAnomaliesEmployeur.analyser(),null);
    if(!B||!A)return null;
    const ouverts=B.creances.filter(c=>c.statut==='constate'||c.statut==='reclame');
    const par={};ouverts.forEach(c=>{const n=c.type in NATURES?c.type:'ecarts';(par[n]=par[n]||{nature:n,libelle:NATURES[n],euros:0,n:0}).euros+=c.euros;par[n].n++});
    const ventilation=Object.values(par).map(v=>({...v,euros:r2(v.euros)})).sort((a,b)=>b.euros-a.euros);
    const info=A.constats.filter(c=>!(c.niveau==='ecart'&&num(c.euros)&&c.euros>0));
    return {B,A,ventilation,info,releves:A.releves};
  }

  /* bloc de l'Accueil : seulement s'il y a des écarts ouverts chiffrés ; une ligne par nature */
  function accueil(){
    const D=donnees();if(!D||!D.ventilation.length)return '';
    return '<div class="mh31-card mh40r-c" data-k="ecarts-accueil"><div class="mh40r-tete"><span><b>Écarts constatés</b><small>natures différentes, brut estimé</small></span>'+
      '<button type="button" class="mh40r-sec" onclick="MHEcarts.ouvrir()">Voir</button></div>'+
      D.ventilation.map(v=>'<div class="mh40r-ligne" data-nature="'+v.nature+'"><span>'+esc(v.libelle)+'</span><b class="mh40r-or">'+eur(v.euros)+'</b></div>').join('')+'</div>';
  }

  function ligneEcart(c,R){
    const st=c.statut,hist=c.historique.length?c.historique[c.historique.length-1]:null;
    return '<details class="mh40r-e" data-id="'+esc(c.id)+'" data-statut="'+st+'" data-type="'+esc(c.type)+'"><summary>'+
      '<span><b>'+esc(c.titre)+'</b><small>'+(c.jours&&c.jours.length?c.jours.length+' jour'+(c.jours.length>1?'s':'')+' · ':'')+'<em class="mh40r-or">'+STATUTS[st].toLowerCase()+'</em></small></span>'+
      '<b class="mh40r-or">'+eur(c.euros)+'</b></summary>'+
      '<div class="mh40r-doc"><p>'+esc(c.detail)+'</p>'+
      (c.jours&&c.jours.length?'<p class="mh40r-jours">Jours : '+c.jours.map(dFr).join(', ')+'</p>':'')+
      '<dl><dt>Certitude</dt><dd>'+esc(c.certitude||'—')+'</dd><dt>Sources</dt><dd>'+esc((c.sources||[]).join(', ')||'—')+'</dd>'+
      '<dt>Exigible</dt><dd>'+dFr(c.exigibilite)+'</dd><dt>Prescription</dt><dd>'+dFr(c.prescription)+' ('+Math.max(0,c.joursRestants)+' jours)</dd>'+
      (c.net!=null?'<dt>Net estimé</dt><dd>≈ '+eur(c.net)+'</dd>':'')+
      (hist?'<dt>Statut</dt><dd>'+STATUTS[st]+' le '+dFr(hist.le.slice(0,10))+(hist.note?' · '+esc(hist.note):'')+'</dd>':'')+'</dl>'+
      '<div class="mh40r-statuts" role="group" aria-label="Statut de l’écart">'+Object.keys(STATUTS).map(s=>'<button type="button" class="mh40r-sec" data-statut="'+s+'" aria-pressed="'+(s===st)+'" onclick="MHEcarts.statuer(\''+esc(c.id)+'\',\''+s+'\')">'+STATUTS[s]+'</button>').join('')+'</div>'+
      '</div></details>';
  }

  function panneau(){
    const D=donnees();if(!D||!D.releves.length)return '';
    const T=D.B.totaux,L=D.B.creances.filter(c=>c.statut===filtre);
    const parReleve=D.releves.slice().reverse().map(R=>({R,l:L.filter(c=>c.periode.debut===R.debut&&c.periode.fin===R.fin)})).filter(x=>x.l.length);
    const dr=D.B.droitsRepos;
    const infos=D.info.map(c=>'<li data-type="'+esc(c.type)+'"><b>'+esc(c.titre)+'</b> · relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin)+(num(c.euros)&&c.euros?' · '+eur(c.euros)+' (à qualifier)':num(c.valeurIndicative)?' · valeur indicative '+eur(c.valeurIndicative):'')+'<span>'+esc(c.detail)+'</span></li>');
    if(dr)infos.push('<li data-k="repos"><b>Droits en repos</b> · RC au '+dFr(dr.au)+' : '+String(r2(dr.heures)).replace('.',',')+' h'+(dr.valeur!=null?' · valeur indicative '+eur(dr.valeur):'')+'</li>');
    return '<div class="mh40r-ecarts" data-k="ecarts-employeur">'+
      '<h2 class="mh40r-titre">Écarts avec l’employeur</h2>'+
      (D.ventilation.length?'<div class="mh40r-c mh40r-vent" data-k="ventilation"><span class="mh40r-ctx">Écarts constatés · natures différentes, brut estimé</span>'+
        D.ventilation.map(v=>'<div class="mh40r-ligne" data-nature="'+v.nature+'"><span>'+esc(v.libelle)+'</span><b class="mh40r-or">'+eur(v.euros)+'</b></div>').join('')+'</div>'
        :'<p class="mh40r-ok">Aucun écart chiffré ouvert.</p>')+
      '<div class="mh40r-filtre" role="group" aria-label="Filtrer par statut">'+Object.keys(STATUTS).map(s=>'<button type="button" data-filtre="'+s+'" aria-pressed="'+(s===filtre)+'" onclick="MHEcarts.filtrer(\''+s+'\')"><span>'+STATUTS[s]+'</span><small>'+T[s].n+'</small></button>').join('')+'</div>'+
      (parReleve.length?parReleve.map(({R,l})=>'<div class="mh40r-c mh40r-rel" data-releve="'+R.debut+'"><span class="mh40r-ctx">Relevé du '+dC(R.debut)+' au '+dC(R.fin)+(moisDe(R.moisPaie)?' · paie '+(/^[aeiouéèâ]/.test(moisDe(R.moisPaie))?'d’':'de ')+moisDe(R.moisPaie):'')+'</span>'+l.map(c=>ligneEcart(c,R)).join('')+'</div>').join('')
        :'<p class="mh40r-vide">Aucun écart au statut « '+STATUTS[filtre].toLowerCase()+' ».</p>')+
      (infos.length?'<details class="mh40r-c mh40r-info" data-k="pour-information"><summary>Pour information · '+infos.length+'</summary><ul>'+infos.join('')+'</ul></details>':'')+
      '<p class="mh40r-note">Estimations brutes au taux horaire, hors ancienneté et cotisations, à confronter aux pièces : ce ne sont pas des créances établies. Prescription : 3 ans à compter de l’exigibilité du salaire (C. trav. L3245-1).</p>'+
      '</div>';
  }
  function rendre(){
    const sec=document.getElementById('s-analyse');if(!sec)return;
    const el=sec.querySelector('[data-k="ecarts-employeur"]'),h=panneau();
    if(!h){if(el)el.remove();return}
    const ouverts=el?[...el.querySelectorAll('details[open]')].map(d=>d.dataset.id||d.dataset.k):[];
    if(el){if(el.outerHTML.replace(/ open=""/g,'')===h)return;el.outerHTML=h}else{sec.insertAdjacentHTML('afterbegin',h);safe(()=>root.MHVerifications.rendre())}
    const n=sec.querySelector('[data-k="ecarts-employeur"]');ouverts.forEach(id=>{const d=n.querySelector('details[data-id="'+id+'"],details[data-k="'+id+'"]');if(d)d.open=true});
  }
  function filtrer(s){if(!STATUTS[s])return false;filtre=s;rendre();return true}
  function statuer(id,s){
    if(!root.MHCreances||!STATUTS[s])return false;
    if(root.MHCreances.statut(id)===s)return true;
    const ok=root.MHCreances.statuer(id,s);rendre();safe(()=>root.MH31&&root.MH31.renderHome());return ok;
  }
  function ouvrir(){safe(()=>tab('analyse'));setTimeout(()=>safe(()=>{rendre();const e=document.querySelector('#s-analyse [data-k="ecarts-employeur"]');e&&e.scrollIntoView({block:'start'})}),150)}

  /* ================= 2. E5 : limites de la journée ================= */
  const TRAV=['T','NUIT'];
  const HM=/^\d{1,2}:\d{2}$/;
  const enMin=h=>{const [a,b]=String(h).split(':').map(Number);return a*60+b};
  function maintenant(){const d=new Date();return d.getHours()*60+d.getMinutes()}
  function lundi(k){return safe(()=>mono(k),k)}
  /* dernier service terminé avant k (fin en minutes depuis minuit de k, peut être négatif) */
  function precedent(k){
    const D=safe(()=>DB.days,{})||{};
    for(let i=1;i<=7;i++){const j=safe(()=>addD(k,-i),null),d=j&&D[j];
      if(d&&TRAV.includes(d.t)&&HM.test(String(d.deb||''))&&HM.test(String(d.fin||''))){let f=enMin(d.fin);if(f<=enMin(d.deb))f+=1440;return {k:j,fin:f-i*1440}}}
    return null;
  }
  /* lignes {code, critique, texte} pour la journée k ; now en minutes (tests) */
  function limites(k,now){
    k=k||safe(()=>today(),null);if(!k)return [];
    const d=safe(()=>DB.days[k],null);if(!d||!TRAV.includes(d.t)||!HM.test(String(d.deb||'')))return [];
    const r=safe(()=>cd(k),null);if(!r)return [];
    const enCours=!!d.running&&!HM.test(String(d.fin||''));
    const deb=enMin(d.deb),a12=regle('ampNormal',12)*60,a14=regle('ampMax',14)*60,t10=regle('tteDaily',10)*60,sem=regle('weeklyMax',48)*60,rep=regle('dailyRest',11)*60;
    now=now==null?maintenant():now;
    const amp=Number(r.amp)||0,tte=Number(r.tte)||0,out=[];
    /* amplitude */
    if(amp>a14)out.push({code:'AMPLITUDE',critique:true,texte:'Amplitude '+hm(amp)+' : au-delà de '+hm(a14)+' (limite depuis '+clock(deb+a14)+').'});
    else if(amp>a12)out.push({code:'AMPLITUDE',critique:false,texte:'Amplitude '+hm(amp)+' : au-delà de '+hm(a12)+', extension à justifier. Limite absolue à '+clock(deb+a14)+'.'});
    else if(enCours)out.push({code:'AMPLITUDE',critique:false,texte:'Amplitude '+hm(amp)+' : 12 h atteintes à '+clock(deb+a12)+', limite à '+clock(deb+a14)+'.'});
    /* TTE du jour : plus de 10 h, une fois par semaine (D3312-6) */
    const l=lundi(k),autres=[];for(let i=0;i<7;i++){const j=safe(()=>addD(l,i),null);if(j&&j!==k&&j<k&&(safe(()=>cd(j).tte,0)||0)>t10)autres.push(j)}
    if(tte>t10)out.push({code:'TTE',critique:autres.length>0,texte:'Travail effectif '+hm(tte)+' : plus de '+hm(t10)+(autres.length?', déjà le '+autres.map(dC).join(', ')+' cette semaine.':' (permis une fois dans la semaine).')});
    else if(enCours)out.push({code:'TTE',critique:false,texte:'Travail effectif '+hm(tte)+' : '+hm(t10)+' atteintes vers '+clock(now+(t10-tte))+(autres.length?' ; déjà dépassé le '+autres.map(dC).join(', ')+' cette semaine.':'.')});
    /* semaine */
    let total=0;for(let i=0;i<7;i++){const j=safe(()=>addD(l,i),null);if(j&&j<=k)total+=safe(()=>Number(cd(j).tte)||0,0)}
    if(total>sem)out.push({code:'SEMAINE',critique:true,texte:'Semaine du '+dC(l)+' : '+hm(total)+', au-delà de '+hm(sem)+'.'});
    else if(enCours||total>sem-480)out.push({code:'SEMAINE',critique:false,texte:'Semaine du '+dC(l)+' : '+hm(total)+' sur '+hm(sem)+', reste '+hm(sem-total)+'.'});
    /* repos avant le service */
    const p=precedent(k);if(p){const gap=deb-p.fin;if(gap>=0&&gap<rep)out.push({code:'REPOS',critique:true,texte:'Repos de '+hm(gap)+' seulement depuis la fin du '+dC(p.k)+' (11 h requises).'})}
    /* repos après : prochaine prise possible */
    const fin=enCours?now:HM.test(String(d.fin||''))?(enMin(d.fin)<=deb?enMin(d.fin)+1440:enMin(d.fin)):null;
    if(fin!=null)out.push({code:'REPRISE',critique:false,texte:(enCours?'Si tu termines maintenant, reprise possible ':'Reprise possible ')+((fin+rep)>=1440?'demain ':'')+'à partir de '+clock(fin+rep)+'.'});
    /* nuit (22 h → 7 h) */
    if(enCours&&(now>=21*60||now<7*60))out.push({code:'NUIT',critique:false,texte:now>=22*60||now<7*60?'Travail de nuit en cours (22:00 → 07:00) : casse-croûte si 4 h ou plus dans cette plage.':'Travail de nuit à partir de 22:00.'});
    return out;
  }
  /* V40.1 : alertes Android (LimitesPlan) pour le service en cours : « id|quand ms|titre|texte », une ligne par limite à venir */
  const nettoyer=t=>String(t).replace(/[|\n\r]/g,' ');
  function lignesAndroid(nowMs){
    const k=safe(()=>today(),null),d=k&&safe(()=>DB.days[k],null);
    if(!d||!TRAV.includes(d.t)||!d.running||HM.test(String(d.fin||''))||!HM.test(String(d.deb||'')))return '';
    const r=safe(()=>cd(k),null);if(!r)return '';
    nowMs=nowMs==null?Date.now():nowMs;
    const base=new Date(k+'T00:00:00').getTime(),debMs=base+enMin(d.deb)*60000,M=60000;
    const a12=regle('ampNormal',12)*60,a14=regle('ampMax',14)*60,t10=regle('tteDaily',10)*60,sem=regle('weeklyMax',48)*60;
    const hh=ms=>{const x=new Date(ms);return p2(x.getHours())+':'+p2(x.getMinutes())};
    const out=[],add=(code,quand,titre,texte)=>{if(quand>0)out.push(k+':'+code+'|'+Math.round(quand/M)*M+'|'+nettoyer(titre)+'|'+nettoyer(texte))};
    add('AMP12',debMs+(a12-30)*M,'Amplitude : 12 h à '+hh(debMs+a12*M),'Service commencé à '+d.deb+'. Au-delà de 12 h, extension à justifier.');
    add('AMP14',debMs+(a14-30)*M,'Limite d’amplitude à '+hh(debMs+a14*M),'Dans 30 min : 14 h depuis le début du service ('+d.deb+').');
    const tte=Number(r.tte)||0;
    if(tte<t10){const q=nowMs+(t10-tte)*M;add('TTE10',q-15*M,'Travail effectif : 10 h vers '+hh(q),'Au-delà de 10 h : permis une fois dans la semaine.')}
    const l=lundi(k);let total=0;for(let i=0;i<7;i++){const j=safe(()=>addD(l,i),null);if(j&&j<=k)total+=safe(()=>Number(cd(j).tte)||0,0)}
    if(total<sem&&sem-total<=14*60){const q=nowMs+(sem-total)*M;add('SEM48',q-30*M,'48 h dans la semaine vers '+hh(q),'Semaine du '+dC(l)+' : '+hm(total)+' faites.')}
    return out.join('\n');
  }
  let envoye=null;
  function synchroniserAndroid(){
    const b=safe(()=>root.MesHeuresAndroid,null);if(!b||typeof b.limitesSync!=='function')return false;
    const l=safe(()=>lignesAndroid(),'');if(l===envoye)return true;
    try{b.limitesSync(l);envoye=l;return true}catch(e){return false}
  }
  function jourHtml(){
    const k=safe(()=>today(),null),L=limites(k),al=safe(()=>root.MHPlanningAvenir.alertes(),[])||[];
    if(!L.length&&!al.length)return '';
    const rouges=al.filter(a=>a.niveau==='b').length;
    return '<div class="mh40r-lim" data-k="limites">'+L.map(x=>'<p data-code="'+x.code+'"'+(x.critique?' data-critique="1"':'')+'>'+(x.critique?'<b>Limite franchie</b> · ':'')+esc(x.texte)+'</p>').join('')+
      (al.length?'<button type="button" class="mh40r-lien" data-k="alertes"'+(rouges?' data-critique="1"':'')+' onclick="MHAccueil38.planning()"><span>Planning, 14 jours : '+al.length+' alerte'+(al.length>1?'s':'')+' · '+esc(al[0].texte)+'</span><em>›</em></button>':'')+'</div>';
  }

  /* ================= 3. sans émoji (V39.9.8, refonte) =================
     Apparence seule : les pictogrammes émoji des textes affichés sont retirés à l'écran, sans toucher aux modules qui les
     écrivent (moteur et lectures figés compris) ni aux données. Un symbole seul dans une case devient un mot, pour que
     l'information ne se perde pas : ✓ → OK, ✕ → Écart, ⚠ → À vérifier, 🔴 → À corriger. Les flèches typographiques (→ ←)
     restent. Champs de saisie, scripts et feuilles de style ne sont jamais touchés.
     V40.3.0 : une croix seule dans un bouton est une suppression (pause, bulletin, relevé, décompte) : elle devient
     « Supprimer », et non « Écart » (constaté sur l'écran ROMI1 : un bouton « Écart » supprimait le relevé). */
  const CROIX=/^\s*[\u2715\u2716\u2717\u274C]\uFE0F?\s*$/;
  const PICTO=/(?:[\u{1F300}-\u{1FAFF}\u{1F000}-\u{1F2FF}\u2600-\u27BF\u2B00-\u2BFF\u2139\u3030\u303D\u3297\u3299\uFF0B\u21A9\u21AA\u21BA\u21BB\u23E9-\u23FA\u231A\u231B\u2328\u23CF\u25B6\u25C0\u25A6\u2611\u2705]\uFE0F?)/u;
  const PICTOS=new RegExp(PICTO.source+'[\\u200d\\uFE0F]*\\s?','gu');
  const MOT={'ℹ':'Information','✓':'OK','✔':'OK','✅':'OK','🟢':'OK','✕':'Écart','✗':'Écart','❌':'Écart','✖':'Écart','⚠':'À vérifier','🟠':'À vérifier','🔴':'À corriger','🚨':'À corriger'};
  const EXCLUS={SCRIPT:1,STYLE:1,TEXTAREA:1,INPUT:1,NOSCRIPT:1,CODE:1,PRE:1};
  function sansPicto(t){
    if(!PICTO.test(t))return t;
    const seul=t.trim().replace(/\uFE0F/g,'');
    if(MOT[seul])return t.replace(t.trim(),MOT[seul]);
    return t.replace(PICTOS,'').replace(/^\s+(?=\S)/,m=>m.includes('\n')?m:' ').replace(/\s+$/,m=>m);
  }
  function nettoyerTexte(n){
    if(!n)return;
    if(n.nodeType===3){const p=n.parentNode;if(!p||EXCLUS[p.nodeName]||(p.closest&&p.closest('[contenteditable],svg')))return;const v=n.nodeValue,w=CROIX.test(v)&&p.closest&&p.closest('button')?v.replace(v.trim(),'Supprimer'):sansPicto(v);if(w!==v)n.nodeValue=w;return}
    if(n.nodeType!==1||EXCLUS[n.nodeName])return;
    if(n.nodeName==='svg')return;
    const it=document.createTreeWalker(n,4);let x;const l=[];while((x=it.nextNode()))l.push(x);l.forEach(nettoyerTexte);
    ['title','aria-label','placeholder'].forEach(a=>{const v=n.getAttribute&&n.getAttribute(a);if(v&&PICTO.test(v))n.setAttribute(a,sansPicto(v).trim())});
  }
  function sansEmoji(){
    if(!root.document||!document.body)return;
    nettoyerTexte(document.body);
    if(!root.MutationObserver)return;
    new MutationObserver(ms=>{for(const m of ms){if(m.type==='characterData')nettoyerTexte(m.target);else m.addedNodes.forEach(nettoyerTexte)}})
      .observe(document.body,{childList:true,subtree:true,characterData:true});
  }

  function demarrer(){
    rendre();
    /* l'onglet Écarts (s-analyse) peut être construit plus tard : branché à sa première apparition */
    let suivi=null;
    const brancher=()=>{const sec=document.getElementById('s-analyse');if(!sec||sec===suivi)return;suivi=sec;safe(rendre);
      if(root.MutationObserver)new MutationObserver(()=>{if(!sec.querySelector('[data-k="ecarts-employeur"]'))safe(rendre)}).observe(sec,{childList:true})};
    brancher();
    if(typeof root.tab==='function'&&!root.tab.__mh40r){const t=root.tab;root.tab=function(n){const r=t.apply(this,arguments);if(n==='analyse')safe(()=>{brancher();rendre()});return r};root.tab.__mh40r=true}
    ['mh:romi1-saved','mh:romi1-jours-saved'].forEach(e=>document.addEventListener(e,()=>setTimeout(()=>safe(rendre),200)));
    /* V40.1 : alertes Android, à chaque changement des données et chaque minute */
    safe(synchroniserAndroid);
    document.addEventListener('mh30:data-invalidated',()=>setTimeout(()=>safe(synchroniserAndroid),100));
    setInterval(()=>safe(synchroniserAndroid),60000);
    /* E5 : les limites suivent l'horloge pendant le service */
    setInterval(()=>safe(()=>{const el=document.querySelector('#s-home [data-k="limites"]');const d=DB.days[today()];
      if(d&&d.running&&el){const h=jourHtml();if(h&&el.outerHTML!==h)el.outerHTML=h}}),60000);
  }
  root.MHEcarts={version:V,NATURES,donnees,accueil,panneau,rendre,filtrer,statuer,ouvrir};
  root.MHConformiteJour={version:V,limites,jourHtml,lignesAndroid,synchroniserAndroid};
  root.MHSansEmoji={sansPicto,nettoyerTexte};
  if(root.document&&root.document.addEventListener){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>safe(sansEmoji),{once:true});else safe(sansEmoji);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(demarrer,1300),{once:true});else setTimeout(demarrer,1300);
  }
})(typeof window!=='undefined'?window:globalThis);
