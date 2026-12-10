/*
 * MesHeures V39.2.0 : conformité aux textes du transport sanitaire (vérifiés le 10/12/2026).
 *
 * Deux choses :
 *  1. la liste des règles appliquées et contrôlées par l'application, avec leur texte et leur date (carte « Règles
 *     appliquées », onglet Analyse) ;
 *  2. des contrôles en LECTURE SEULE qui complètent le Smart Control (MHControl) et alimentent les Vérifications :
 *     - QUATORZAINE : le décompte des heures supplémentaires sur deux semaines n'est permis que si la quatorzaine compte
 *       au moins 3 jours de repos et si aucune des deux semaines ne dépasse 48 h (Code des transports, art. D3312-7) ;
 *       sinon, décompte semaine par semaine (8 premières heures à 25 %, au-delà 50 %) : écart chiffré, sans modifier
 *       le calcul de l'application ni les journées ;
 *     - TTE_FREQ : TTE de plus de 10 h au plus une fois par semaine, une seconde fois seulement si la semaine compte au
 *       moins 5 jours travaillés et dans la limite de 6 fois sur 12 semaines (art. D3312-6) ;
 *     - REPOS_HEBDO : 35 h consécutives chaque semaine, 6 jours travaillés au plus (C. trav. L3132-1, L3132-2 ; accord
 *       du 16/06/2016, art. 7 B), et au moins 2 week-ends de 48 h par mois sauf autre règle du contrat (art. 7 B) ;
 *     - CONTINGENT : 480 h d'HS par an (art. 8) ; les HS converties en repos compensateur ne s'y imputent pas ;
 *     - CASSE_CROUTE : au moins 4 h de travail effectif entre 22 h et 7 h sans autre indemnité de repas (protocole du
 *       30/04/1974, art. 12 ; 7,76 € depuis le 01/03/2026) ;
 *     - DIMANCHE : prime dimanche des Réglages inférieure à l'indemnité conventionnelle (23,90 €) ;
 *     - SMIC : taux horaire des Réglages inférieur au SMIC en vigueur.
 * Aucune journée ni aucun calcul n'est modifié ; seule « Appliquer 23,90 € » change un réglage, après confirmation.
 */
(function(root){
  'use strict';
  const V='1.0.0';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const hm=m=>{m=Math.round(m||0);return (m<0?'−':'')+Math.floor(Math.abs(m)/60)+'h'+String(Math.abs(m)%60).padStart(2,'0')};
  const eur=v=>(Math.round(v*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const dFr=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''))?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'';
  const R=n=>safe(()=>root.MH_LEGAL.rules[n],{})||{};
  const S=()=>safe(()=>DB.s,{})||{};
  const TRAV=['T','NUIT'];
  const travaille=k=>{const d=safe(()=>DB.days[k],null);return !!d&&TRAV.includes(d.t)};
  const jourSemaine=k=>new Date(k+'T12:00:00').getDay();

  /* ---------- 1. quatorzaine : conditions du décompte sur deux semaines ---------- */
  function quatorzaine(q){
    const base=(Number(S().base)||35)*60,pl=(Number(S().pl)||16)*60,bandeSem=pl/2,taux=Number(S().taux)||0;
    const jours=[...Array(14)].map((_,i)=>addD(q,i));
    const semaines=[jours.slice(0,7),jours.slice(7)].map(js=>{const rs=js.map(k=>cd(k));
      return {debut:js[0],tte:rs.reduce((t,r)=>t+(r.tte||0),0),seuil:rs.reduce((t,r)=>t+(r.seuil||0),0)}});
    const repos=jours.filter(k=>!travaille(k)).length,max48=(Number(R('weeklyMax').value)||48)*60;
    const plus48=semaines.filter(w=>w.tte>max48);
    const ok=repos>=3&&!plus48.length;
    const per=safe(()=>calcPer(q,1).Q[0],null);
    const q25=per?per.h25:0,q50=per?per.h50:0;
    const s=semaines.map(w=>{const hs=Math.max(0,w.seuil-base);return {h25:Math.min(hs,bandeSem),h50:Math.max(0,hs-bandeSem)}});
    const s25=s[0].h25+s[1].h25,s50=s[0].h50+s[1].h50;
    const valeur=(h25,h50)=>(h25*1.25+h50*1.5)*taux/60;
    const ecartEur=Math.round((valeur(s25,s50)-valeur(q25,q50))*100)/100;
    return {debut:q,fin:jours[13],repos,semaines,plus48:plus48.map(w=>w.debut),ok,quatorzaine:{h25:q25,h50:q50},semaine:{h25:s25,h50:s50},ecartEur};
  }
  function quatorzaines(depuis,jusqua){
    const l=safe(()=>mhQuatorzaine.between(depuis,jusqua),[])||[];
    return l.filter(q=>addD(q,13)<=jusqua&&[...Array(14)].some((_,i)=>travaille(addD(q,i)))).map(quatorzaine);
  }

  /* ---------- 2. TTE de plus de 10 h : fréquence (D3312-6) ---------- */
  function semainesLongues(depuis,jusqua){
    const out=[];let lundi=depuis;while(jourSemaine(lundi)!==1)lundi=addD(lundi,-1);
    const secondes=[];
    for(;lundi<=jusqua;lundi=addD(lundi,7)){
      const js=[...Array(7)].map((_,i)=>addD(lundi,i)),longs=js.filter(k=>(cd(k).tte||0)>600),trav=js.filter(travaille).length;
      if(longs.length>=2)secondes.push(lundi);
      const fen=secondes.filter(l=>nDays(l,lundi)<84);
      if(longs.length>2)out.push({semaine:lundi,jours:longs,motif:'trois'});
      else if(longs.length===2&&trav<5)out.push({semaine:lundi,jours:longs,motif:'moins5'});
      else if(longs.length===2&&fen.length>6)out.push({semaine:lundi,jours:longs,motif:'plus6'});
    }
    return out;
  }

  /* ---------- 3. repos hebdomadaire et week-ends ---------- */
  function services(depuis,jusqua){
    const out=[];for(let k=addD(depuis,-2);k<=addD(jusqua,1);k=addD(k,1)){const r=cd(k);
      if(travaille(k)&&r.deb!=null&&r.fin!=null){const m=new Date(k+'T00:00:00').getTime();out.push({k,d:m+r.deb*60000,f:m+r.fin*60000})}}
    return out.sort((a,b)=>a.d-b.d);
  }
  function reposHebdo(depuis,jusqua){
    const sv=services(depuis,jusqua),out=[];let lundi=depuis;while(jourSemaine(lundi)!==1)lundi=addD(lundi,-1);
    for(;addD(lundi,6)<=jusqua;lundi=addD(lundi,7)){
      const t0=new Date(lundi+'T00:00:00').getTime(),t1=t0+7*864e5;
      const dans=sv.filter(s=>s.f>t0&&s.d<t1);if(!dans.length)continue;
      /* trous entre services ; un repos à cheval sur deux semaines compte pour chacune (contrôle prudent, sans faux
         positif) ; sans service connu avant ou après, la semaine voisine est supposée libre */
      const prec=sv.filter(s=>s.f<=t0).slice(-1)[0],suiv=sv.find(s=>s.d>=t1);
      const gaps=[];let fin=prec?prec.f:t0-36*36e5;
      dans.forEach(s=>{gaps.push(s.d-Math.max(fin,t0-36*36e5));fin=Math.max(fin,s.f)});
      gaps.push((suiv?suiv.d:t1+36*36e5)-fin);
      const maxGapH=Math.max(...gaps)/36e5,jours=[...Array(7)].map((_,i)=>addD(lundi,i)).filter(travaille).length;
      if(maxGapH<35||jours>6)out.push({semaine:lundi,reposMaxH:Math.round(maxGapH*10)/10,jours});
    }
    return out;
  }
  function weekEnds(depuis,jusqua){
    const sv=services(depuis,jusqua),mois={};
    for(let k=depuis;k<=jusqua;k=addD(k,1)){if(jourSemaine(k)!==6)continue;
      const t0=new Date(k+'T00:00:00').getTime(),t1=t0+2*864e5,m=k.slice(0,7);
      mois[m]=mois[m]||{samedis:0,libres:0};mois[m].samedis++;
      if(!sv.some(s=>s.f>t0&&s.d<t1))mois[m].libres++}
    return Object.entries(mois).filter(([m,v])=>m+'-28'<=jusqua&&v.libres<2).map(([m,v])=>({mois:m,libres:v.libres}));
  }

  /* ---------- 4. contingent annuel (art. 8) ---------- */
  function contingent(annee){
    const l=(safe(()=>mhQuatorzaine.between(annee+'-01-01',annee+'-12-31'),[])||[]).filter(q=>q.slice(0,4)===annee);
    const hs=l.reduce((t,q)=>{const p=safe(()=>calcPer(q,1).Q[0],null);return t+(p?p.h25+p.h50:0)},0);
    const conv=safe(()=>root.MHConversionsRC.releves().filter(x=>x.fin.slice(0,4)===annee).reduce((t,x)=>t+(x.converties||0)*60,0),0)||0;
    const limite=(Number(R('contingent').value)||480)*60;
    return {annee,hs,converties:conv,imputees:Math.max(0,hs-conv),limite,depasse:Math.max(0,hs-conv-limite)};
  }

  /* ---------- 5. casse-croûte (art. 12 du protocole) ---------- */
  function casseCroute(depuis,jusqua){
    const out=[];for(let k=depuis;k<=jusqua;k=addD(k,1)){if(!travaille(k))continue;const r=cd(k);if(r.deb==null||r.fin==null||r.ir||r.iru)continue;
      const nuitAmp=safe(()=>minutesNuit(r.deb,r.fin,{nuitDeb:'22:00',nuitFin:'07:00'}),0)||0;if(nuitAmp<240)continue;
      const iv=safe(()=>mhEffectivePauses(DB.days[k],r.deb,r.fin,k).iv,[])||[];
      const pauseNuit=iv.reduce((t,[a,b])=>t+safe(()=>minutesNuit(a,b,{nuitDeb:'22:00',nuitFin:'07:00'}),0),0);
      if(nuitAmp-pauseNuit>=240)out.push({k,travailNuit:nuitAmp-pauseNuit})}
    return out;
  }

  /* ---------- tous les contrôles ---------- */
  /* résultat gardé jusqu'à la prochaine modification des données (mh30:data-invalidated) */
  let memo=null;
  function controles(o){
    const cle=JSON.stringify(o||{})+'|'+today();
    if(memo&&memo.cle===cle)return memo.out.slice();
    const out=calculer(o);memo={cle,out};return out.slice();
  }
  function calculer(o){
    o=o||{};const fin=o.fin||addD(today(),-1),debut=o.debut||addD(fin,-364);
    const out=[];const add=x=>out.push(Object.assign({niveau:'w',detail:'',action:null},x));
    quatorzaines(debut,fin).filter(q=>!q.ok&&q.ecartEur>0.01).forEach(q=>add({code:'QUATORZAINE',cle:'Q|'+q.debut,quand:dFr(q.debut)+' → '+dFr(q.fin),
      titre:'HS à recalculer par semaine',euros:q.ecartEur,
      detail:(q.repos<3?q.repos+' jour'+(q.repos>1?'s':'')+' de repos (3 exigés)':'')+(q.repos<3&&q.plus48.length?' ; ':'')+(q.plus48.length?'semaine'+(q.plus48.length>1?'s':'')+' de plus de 48 h':'')+
        ' : le décompte sur deux semaines n’est pas permis. Par semaine : HS 25 % '+hm(q.semaine.h25)+', HS 50 % '+hm(q.semaine.h50)+' (sur la quatorzaine : '+hm(q.quatorzaine.h25)+' / '+hm(q.quatorzaine.h50)+').',
      source:'Code des transports, art. D3312-7',data:q}));
    semainesLongues(debut,fin).forEach(w=>add({code:'TTE_FREQ',cle:'T|'+w.semaine,quand:'semaine du '+dFr(w.semaine),titre:'Trop de journées de plus de 10 h',
      detail:w.jours.length+' journées de plus de 10 h de TTE ('+(w.motif==='trois'?'2 au plus par semaine':w.motif==='moins5'?'une 2e seulement si la semaine compte au moins 5 jours travaillés':'2e journée au-delà de 6 fois sur 12 semaines')+').',
      source:'Code des transports, art. D3312-6 ; accord du 16/06/2016, art. 4 D',jour:w.jours[0]}));
    reposHebdo(debut,fin).forEach(w=>add({code:'REPOS_HEBDO',cle:'R|'+w.semaine,quand:'semaine du '+dFr(w.semaine),niveau:'b',titre:'Repos hebdomadaire insuffisant',
      detail:(w.jours>6?w.jours+' jours travaillés (6 au plus). ':'')+'Plus long repos de la semaine : '+String(w.reposMaxH).replace('.',',')+' h (35 h consécutives dues).',
      source:'Code du travail, art. L3132-1 et L3132-2 ; accord du 16/06/2016, art. 7 B'}));
    weekEnds(debut,fin).forEach(m=>add({code:'WEEKENDS',cle:'W|'+m.mois,quand:safe(()=>root.MHPeriode.mFr(m.mois),m.mois),titre:'Moins de 2 week-ends de repos dans le mois',
      detail:m.libres+' week-end'+(m.libres>1?'s':'')+' de 48 h (samedi et dimanche) sans service. Le contrat peut prévoir une autre règle.',source:'Accord du 16/06/2016, art. 7 B'}));
    [String(fin).slice(0,4)].forEach(a=>{const c=contingent(a);if(c.depasse>0)add({code:'CONTINGENT',cle:'C|'+a,quand:'année '+a,titre:'Contingent annuel d’HS dépassé',
      detail:hm(c.imputees)+' d’HS imputables (HS MesHeures '+hm(c.hs)+' − converties en repos '+hm(c.converties)+') pour 480 h : les heures au-delà ouvrent une contrepartie obligatoire en repos.',
      source:'Accord du 16/06/2016, art. 8 ; Code du travail, art. L3121-30'})});
    casseCroute(debut,fin).forEach(c=>add({code:'CASSE_CROUTE',cle:'K|'+c.k,quand:dFr(c.k),niveau:'i',titre:'Indemnité de casse-croûte possible',
      detail:hm(c.travailNuit)+' de travail effectif entre 22 h et 7 h, sans indemnité de repas : casse-croûte '+eur(Number(safe(()=>R('repas').casseCroute,7.76))||7.76)+'.',
      source:'Protocole du 30/04/1974, art. 12 ; avenant n° 82',jour:c.k}));
    const dimConv=Number(R('sundayHoliday').value)||23.90,dim=Number(S().dimPrime)||0;
    const dimanches=Object.keys(safe(()=>DB.days,{})||{}).filter(k=>k>=debut&&k<=fin&&travaille(k)&&jourSemaine(k)===0).length;
    if(dimanches&&dim<dimConv)add({code:'DIMANCHE',cle:'D|prime',quand:dimanches+' dimanche'+(dimanches>1?'s':'')+' travaillé'+(dimanches>1?'s':''),
      titre:'Prime dimanche inférieure à l’indemnité conventionnelle',euros:Math.round((dimConv-dim)*dimanches*100)/100,
      detail:'Réglages : '+eur(dim)+' par dimanche ; indemnité forfaitaire des ambulanciers : '+eur(dimConv)+' depuis le 01/06/2025, quelle que soit la durée.',
      source:'CCN annexe I, art. 7 quater ; avenant n° 8 du 6 mai 2025',action:{libelle:'Appliquer '+eur(dimConv),js:'MHConformite.appliquerDimanche()'}});
    const smic=Number(R('smic').value)||0,taux=Number(S().taux)||0;
    if(smic&&taux&&taux<smic)add({code:'SMIC',cle:'S|taux',niveau:'b',quand:'Réglages',titre:'Taux horaire inférieur au SMIC',detail:'Taux '+eur(taux)+' ; SMIC '+eur(smic)+' depuis le '+dFr(R('smic').depuis)+'.',source:R('smic').source||'SMIC'});
    return out;
  }

  async function appliquerDimanche(){
    const v=Number(R('sundayHoliday').value)||23.90,a=Number(S().dimPrime)||0;if(a>=v)return false;
    const msg='Prime dimanche des Réglages : '+eur(a)+' → '+eur(v)+' (indemnité forfaitaire des ambulanciers, CCN annexe I art. 7 quater, avenant n° 8 du 6 mai 2025).\n\nLes estimations de paie seront recalculées. Ton bulletin peut indiquer un autre montant : compare avant de réclamer.';
    const D=root.MHDialogue,ok=D?await D.confirmer({titre:'Prime dimanche',message:msg,action:'Appliquer',annuler:'Garder'}):root.confirm(msg);
    if(!ok)return false;
    DB.s.dimPrime=v;try{save()}finally{try{mhRefresh('reglages')}catch(e){}rendre()}
    return true;
  }

  /* ---------- carte « Règles appliquées » (Analyse) ---------- */
  function regles(){
    const L=safe(()=>root.MH_LEGAL,{})||{},r=L.rules||{};
    return [
      ['Temps de travail effectif','Amplitude moins les pauses d’au moins 20 min en continu, plafonnées à 1h30 (2h00 dimanche, nuit, férié)','Accord du 16/06/2016, art. 4 B et 5','appliqué'],
      ['Minimum de TTE','4h30 par journée travaillée (réglage « minimum 4h30 »)','Accord du 16/06/2016, art. 4 D','appliqué'],
      ['IDAJ','Amplitude au-delà de 12 h × taux horaire (100 %), ou repos équivalent','Accord du 16/06/2016, art. 3 C','appliqué'],
      ['Amplitude','12 h ; 14 h au plus dans les cas prévus ; 11 h de repos après','Accord du 16/06/2016, art. 3 et 7 A','contrôlé'],
      ['Heures supplémentaires','16 h à 25 % puis 50 % par quatorzaine, si 3 jours de repos et pas de semaine > 48 h ; sinon par semaine','Accord du 16/06/2016, art. 8 ; C. transports D3312-7','appliqué et contrôlé'],
      ['Contingent','480 h d’HS par an, hors HS converties en repos','Accord du 16/06/2016, art. 8','contrôlé'],
      ['Durées maximales','10 h de TTE par jour (12 h encadré), 48 h par semaine, 46 h en moyenne sur 12 semaines','Accord du 16/06/2016, art. 4 D ; C. transports D3312-6','contrôlé'],
      ['Repos','11 h par jour, 35 h par semaine, 2 week-ends de 48 h par mois','C. trav. L3131-1, L3132-2 ; accord, art. 7','contrôlé'],
      ['Travail de nuit','22 h → 5 h ; repos de 10 % (15 % si affectation exclusive de nuit)','Accord du 16/06/2016, art. 9','appliqué'],
      ['Habillage','10 min par jour, au taux conventionnel moyen','Accord du 16/06/2016, art. 6','appliqué'],
      ['Dimanche et férié','Indemnité forfaitaire '+eur(Number(safe(()=>r.sundayHoliday.value,23.9)))+' le dimanche (0 h → 24 h, sauf 0 h → 1 h 30 de la veille), non cumulable avec le férié sauf 1er mai ; férié travaillé payé double','CCN annexe I, art. 7 ter et 7 quater ; avenant n° 8 du 6 mai 2025','appliqué'],
      ['Repas','IR '+eur(Number(safe(()=>r.repas.ir,15.7)))+', IRU '+eur(Number(safe(()=>r.repas.iru,9.69)))+', casse-croûte '+eur(Number(safe(()=>r.repas.casseCroute,7.76)))+' depuis le 01/03/2026','Protocole du 30/04/1974, avenant n° 82 du 11/02/2026','appliqué et contrôlé'],
      ['Repos compensateur','HS converties : RC crédité majorations comprises, suivi par relevé ROMI1','C. trav. L3121-33 et L3121-37 ; accord, art. 8','contrôlé'],
      ['Ancienneté','2 % après 2 ans, 4 % après 5, 6 % après 10, 8 % après 15','CCN annexe I','appliqué'],
      ['Minima et SMIC','Niveaux 1 à 3 : '+[safe(()=>r.ccnMin.n1),safe(()=>r.ccnMin.n2),safe(()=>r.ccnMin.n3)].map(v=>eur(Number(v))).join(', ')+' ; SMIC '+eur(Number(safe(()=>r.smic.value,0)))+' depuis le '+dFr(safe(()=>r.smic.depuis,''))+'','Avenant n° 8 du 6 mai 2025 ; décret n° 2026-1082','contrôlé'],
      ['Classifications','Ambulanciers : accord du 28 mars 2022 (3 niveaux). Accord de méthode du 4 novembre 2025 (étendu le 12/02/2026) : refonte des autres emplois en cours de négociation, aucune nouvelle grille à appliquer','CCN IDCC 16 ; arrêté du 12 février 2026','information']];
  }
  function html(){
    const c=safe(()=>controles(),[]),L=safe(()=>root.MH_LEGAL,{})||{};
    let h='<div class="card mh39c" data-k="conformite"><h2>⚖️ Règles appliquées</h2><p class="mut">Textes vérifiés le '+esc(dFr(L.verifie||''))+'. Transport sanitaire : CCN IDCC 16, accord-cadre du 4 mai 2000 modifié par l’accord du 16 juin 2016.</p>';
    const LIB={QUATORZAINE:'quatorzaine(s) à recalculer par semaine',TTE_FREQ:'semaine(s) avec trop de journées de plus de 10 h',REPOS_HEBDO:'semaine(s) sans 35 h de repos',
      WEEKENDS:'mois avec moins de 2 week-ends libres',CONTINGENT:'contingent annuel dépassé',CASSE_CROUTE:'casse-croûte possible(s)',DIMANCHE:'prime dimanche sous le minimum',SMIC:'taux sous le SMIC'};
    const par={};c.forEach(x=>{par[x.code]=par[x.code]||{n:0,e:0};par[x.code].n++;par[x.code].e+=x.euros||0});
    h+='<p data-k="resume">'+(c.length?'🟠 Sur les 12 derniers mois :':'✅ Aucun écart aux règles contrôlées sur les 12 derniers mois.')+'</p>';
    if(c.length)h+='<ul class="mh39c-r" data-k="ecarts">'+Object.entries(par).map(([k,v])=>'<li data-code="'+k+'"><b>'+v.n+'</b> '+esc(LIB[k]||k)+(v.e>0.005?' · environ <b>'+eur(v.e)+'</b> brut':'')+'</li>').join('')+'</ul><p class="mut">Détail et boutons dans Vérifications, au-dessus.</p>';
    h+='<details class="mh39c-d"><summary>Voir les '+regles().length+' règles et leurs textes</summary><ul class="mh39c-l">'+regles().map(([t,d,s,e])=>'<li data-etat="'+esc(e)+'"><b>'+esc(t)+'</b><span>'+esc(d)+'</span><small>'+esc(s)+' · '+esc(e)+'</small></li>').join('')+'</ul></details>';
    return h+'</div>';
  }
  function css(){if(document.getElementById('mh39cCss'))return;const s=document.createElement('style');s.id='mh39cCss';s.textContent=
    '.mh39c .mh39c-r{margin:4px 0 8px;padding-left:18px}.mh39c .mh39c-r li{margin:3px 0}.mh39c .mh39c-d>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}.mh39c .mh39c-l{list-style:none;margin:6px 0 0;padding:0}'+
    '.mh39c .mh39c-l li{display:flex;flex-direction:column;gap:2px;padding:8px 0;border-top:1px solid var(--line)}.mh39c .mh39c-l span{font-size:13px}.mh39c .mh39c-l small{color:var(--dim);font-size:12px}';
    document.head.appendChild(s)}
  function rendre(){
    try{const sec=document.getElementById('s-analyse');if(!sec)return;css();
      const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild,ancien=sec.querySelector('[data-k="conformite"]');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.innerHTML=neuf.innerHTML}
      else{const v=sec.querySelector('[data-k="verifications"]');if(v)v.after(neuf);else sec.insertBefore(neuf,sec.firstChild)}
    }catch(e){console.warn('MesHeures conformité',e)}
  }
  if(root.document&&root.document.addEventListener){
    let prevu=0;const planifier=()=>{if(prevu)return;prevu=setTimeout(()=>{prevu=0;rendre()},120)};
    const boot=()=>{rendre();const sec=document.getElementById('s-analyse');
      if(sec&&typeof MutationObserver==='function')new MutationObserver(()=>{if(!sec.querySelector('[data-k="conformite"]'))planifier()}).observe(sec,{childList:true})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,900),{once:true});else setTimeout(boot,900);
    document.addEventListener('mh30:data-invalidated',()=>{memo=null;planifier()});
  }
  root.MHConformite={version:V,quatorzaine,quatorzaines,semainesLongues,reposHebdo,weekEnds,contingent,casseCroute,controles,appliquerDimanche,regles,html,rendre};
})(typeof window!=='undefined'?window:globalThis);
