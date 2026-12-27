// Orchestration principale — MesHeures

function gd(k){
  if(!DB.days[k])DB.days[k]={t:'REPOS',p:[]};
  if(!DB.days[k].p)DB.days[k].p=[];
  return DB.days[k];
}
function gb(s){
  if(!DB.bul[s])DB.bul[s]={p25:null,p50:null,rcOld:null,rcAcq:null};
  return DB.bul[s];
}
// v : null si le champ est laissé vide (« pas encore renseigné »), distinct de 0 (« renseigné à zéro »).
function setBul(f,v){gb(DB.per.start)[f]=(v===''||v==null||isNaN(v))?null:+v;save();mhRefresh('pay-field')}












const RG={
  rg1:[['taux','Taux horaire (€)'],['net','Coef brut→net'],['dimPrime','Prime dimanche (€)']],
  rg2:[['base','Base hebdo (h)'],['pl','Plafond HS 25%'],['anchor','Ancrage quatorzaine'],['rc','Durée RC (min)'],['cp','Durée CP (min)'],['maxAmp','Alerte amplitude (h)'],['rcAlerte','Seuil alerte RC (h)'],['pauseMax','Plafond pauses lun.–sam. (min, 90 ou jusqu’à 120 par accord d’entreprise)']],
  rg3:[['hab','Habillage (min/j)'],['habT','Taux habillage (€/h)'],['idaj','Seuil IDAJ (h)'],['ir','IR extérieur (€)'],['iru','IRU intérieur (€)'],['irT','Part exonérée IR extérieur (€)'],['panDeb','Repas midi début'],['panFin','Repas midi fin'],['panSoirDeb','Repas soir début'],['panSoirFin','Repas soir fin'],['nuitDeb','Nuit début'],['nuitFin','Nuit fin'],['nuitMaj','Majoration nuit (%)']]
};

/* ═══════════════════════════════════════════════
   PARSEUR BULLETIN EMPLOYEUR — v2 corrigé
═══════════════════════════════════════════════ */
const PDF_WORKER='vendor/pdfjs/pdf.worker.min.js';
let _wset=false;





/* ═══════════════════════════════════════════════
   ROMI1 — Récap Mensuel Salarié (relevé officiel)
   Document reçu en scan (aucun texte dans le PDF) : saisie manuelle assistée,
   avec contrôles croisés (RC, ancienneté, conversion HS→RC sans consentement).
═══════════════════════════════════════════════ */
const RM_FIELDS=[
  ['tteH','TTE période (h)'],['joursPresence','Jours de présence'],['hsPeriodeH','H. supp. période (h)'],
  ['tteAnneeH','TTE cumul année (h)'],['hsAnneeH','H. supp. cumul année (h)'],['joursAnnee','Jours présence année'],
  ['cpN1Solde','CP N-1 solde (j)'],['cpNAcquis','CP N acquis (j)'],['cpNPris','CP N pris (j)'],['cpNSolde','CP N solde (j)'],
  ['rcAvant','RC solde antérieur (h)'],['rcAcquis','RC acquis ce mois (h)'],['rcSolde','RC solde cumulé (h)'],
  ['salaireBaseH','Salaire de base (h)'],['depAmplH','Dépassement amplitude 100% (h)'],
  ['hs125EligH','HS 125% éligibles (h)'],['hs125PayeesH','HS 125% payées (h)'],
  ['hs150EligH','HS 150% éligibles (h)'],['hs150PayeesH','HS 150% payées (h)'],
  ['primeAncPct','Prime ancienneté (%)'],['habillageMontant','Habillage/déshabillage (€)'],
  ['indemniteRepasN','Indemnité de repas (nb)'],['indemniteRepasUniqueN','Indemnité de repas unique (nb)']
];
let romiTmp={};

async function parseRomiFile(file){
  const out=$('romiOcrOut');
  if(!file)return;
  out.innerHTML='<div class="al i">⏳ Lecture spécialisée du ROMI1…</div>';
  try{
    await mhLoadLib('pdf');
    const lib=window.pdfjsLib||window['pdfjs-dist/build/pdf'];
    if(!lib)throw new Error('PDF.js non chargé');
    if(!window.MHSpecializedReader)throw new Error('Lecteur spécialisé indisponible');
    const sp=await window.MHSpecializedReader.readRomi1(file,lib);
    const f=sp.fields||{};
    const found={
      start:f.periodStart?.value,end:f.periodEnd?.value,
      tteH:f.ttePeriodH?.value,joursPresence:f.presenceDays?.value,hsPeriodeH:f.hsPeriodH?.value,
      tteAnneeH:f.tteYearH?.value,hsAnneeH:f.hsYearH?.value,joursAnnee:f.presenceYearDays?.value,
      cpN1Solde:f.cpN1Balance?.value,cpNAcquis:f.cpNAcquired?.value,cpNPris:f.cpN1Taken?.value,
      cpNSolde:f.cpNBalance?.value,rcAvant:f.rcPreviousH?.value,rcAcquis:f.rcAcquiredH?.value,rcSolde:f.rcBalanceH?.value,
      salaireBaseH:f.salaryBaseH?.value,depAmplH:f.amplitudeOverH?.value,
      hs125EligH:f.hs125EligibleH?.value,hs125PayeesH:f.hs125PaidH?.value,
      hs150EligH:f.hs150EligibleH?.value,hs150PayeesH:f.hs150PaidH?.value,
      primeAncPct:f.seniorityPct?.value,habillageMontant:f.habillageEur?.value,
      indemniteRepasN:f.mealCount?.value,indemniteRepasUniqueN:f.uniqueMealCount?.value
    };
    Object.keys(found).forEach(k=>{if(found[k]==null)delete found[k]});
    romiTmp={...romiTmp,...found,_loaded:true};
    renderRomiTab();
    const n=Object.keys(found).length;
    out.innerHTML='<div class="al k">✅ ROMI1 lu par zones spécialisées — '+n+' valeur(s) récupérée(s). Vérifie avant enregistrement.</div>';
  }catch(err){
    out.innerHTML='<div class="al b">❌ Lecture spécialisée impossible ('+esc(err.message)+').</div>';
  }
  $('fromi').value='';
}

// Bornes de vraisemblance : au-delà, on rejette plutôt que d'enregistrer une valeur aberrante (OCR qui a fusionné plusieurs nombres).








/* ═══════════════════════════════════════════════
   IMPORT PDF AMBUTRACK
═══════════════════════════════════════════════ */
const RX_PER=/P[ée]riode du (\d{1,2})\/(\d{1,2})\/(\d{4}) au (\d{1,2})\/(\d{1,2})\/(\d{4})/gi;
const RX_DAY=/(\d{1,2}) (Lun|Mar|Mer|Jeu|Ven|Sam|Dim) ((?:(?!\d{1,2} (?:Lun|Mar|Mer|Jeu|Ven|Sam|Dim) |Semaine \d|Total quatorzaine|DATE TYPE|Avertissement|P[ée]riode du).)*)/g;
const RX_HOR=/(\d{1,2}:\d{2}) ?- ?(\d{1,2}:\d{2})/;
const RX_PZ=/(\d{1,2}:\d{2})-(\d{1,2}:\d{2}) ?\([^)]*\b(ENT|EXT)\b[^)]*\)/g;




load();
curDate=today();curMonth=curDate.slice(0,7);
/* V40.7.0 : plus aucune journée embarquée dans le code. Une installation neuve démarre vide (restaurer une sauvegarde). */
if(typeof mhRefresh==='function') mhRefresh('settings-update');
else window.__mh30PendingRefresh='settings-update';

let _tx=null;
/* V39.4.0 : le glissement change de jour (Saisie) ou de mois (Planning) depuis la barre de date ; ailleurs il change d'onglet (app-v394-gestes.js) */
document.addEventListener('touchstart',e=>{_tx=e.target&&e.target.closest&&e.target.closest('#s-jour .nav,#s-mois .nav')?e.touches[0].clientX:null},{passive:true});
document.addEventListener('touchend',e=>{
  if(_tx===null)return;
  const dx=e.changedTouches[0].clientX-_tx;
  _tx=null;
  if(Math.abs(dx)<80)return;
  /* V39.4.0 : l'onglet affiché est window.curTab (navigation V30) ; curTab (app-core) restait à « home » : ce glissement ne marchait plus */
  const ong=window.curTab||curTab;
  if(ong==='jour'){dx<0?goDay(1):goDay(-1)}
  else if(ong==='mois'){dx<0?goMonth(1):goMonth(-1)}
});
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js?v=40.7.0-A',{scope:'./'}).then(reg=>{
    try{
      window.mhServiceWorkerReady=!!reg;
      if(typeof reg.update==='function') reg.update().catch(()=>{});
    }catch(e){}
  }).catch(e=>{try{console.warn('MesHeures SW indisponible',e)}catch(_){} });
}

/* ═══════════════════════════════════════════════
   V15 — INTELLIGENCE / SÉCURITÉ / MODE PRO
   Couche additive : ne modifie pas les règles de calcul historiques.
═══════════════════════════════════════════════ */
const MH_V='40.7.0';

function mhMonthStatsRaw(ym){
  const [y,m]=ym.split('-').map(Number), last=isoOf(new Date(y,m+1,0));
  const out={amp:0,tte:0,trav:0,ir:0,iru:0,idaj:0,nuit:0,fer:0,dim:0,alerts:[],hard:0,warn:0,days:0};
  for(let k=ym+'-01';k<=last;k=addD(k,1)){
    const r=cd(k),d=DB.days[k];
    if(d)out.days++;
    out.amp+=r.amp;out.tte+=r.tte;out.trav+=r.trav;out.ir+=r.ir;out.iru+=r.iru;out.idaj+=r.idaj;out.nuit+=r.nuit;out.fer+=r.fer;out.dim+=r.dim;
    r.al.forEach(a=>{out.alerts.push({k,...a});a.lvl==='b'?out.hard++:out.warn++});
  }
  return out;
}
function mhMonthStats(ym){return window.MH30DataEngine?MH30DataEngine.month(ym):mhMonthStatsRaw(ym)}
function mhYearStats(y){
  const o={tte:0,trav:0,hs25:0,hs50:0,brut:0,alerts:0};
  for(let m=1;m<=12;m++){
    const s=mhMonthStats(y+'-'+pad(m));
    o.tte+=s.tte;o.trav+=s.trav;o.alerts+=s.alerts.length;
  }
  return o;
}
function mhOpenDay(k){curDate=k;curMonth=k.slice(0,7);tab('jour')}
function mhClass(v,good='ok',bad='bad'){return v>0?bad:good}

/* L'Accueil est rendu par window.MH31 (app-v31-home.js), seul propriétaire de #s-home. */
function renderHome(){
  return window.MH31?.renderHome?.();
}

let monthMode='calendar';
function setMonthMode(mode){
  monthMode=mode==='planning'?'planning':'calendar';
  const a=$('mModeCal'),b=$('mModePlan');
  if(a)a.classList.toggle('on',monthMode==='calendar');
  if(b)b.classList.toggle('on',monthMode==='planning');
  if(typeof mhRefresh==='function')mhRefresh('month-mode-change');else renderMonth();
}
function goTodayMonth(){curMonth=today().slice(0,7);curDate=today();if(typeof mhRefresh==='function')mhRefresh('month-today');else renderMonth();window.scrollTo(0,0)}
function monthDayState(d0,r){
  if(!d0)return 'empty';
  if(d0.t==='T')return r.al.some(a=>a.lvl==='b')?'work critical':'work';
  if(d0.t==='NUIT')return 'night';
  if(d0.t==='CP')return 'leave';
  if(d0.t==='RC')return 'rest';
  if(d0.t==='MAL')return 'sick';
  return 'empty';
}
function monthBadge(d0,r){
  if(d0.t==='CP')return '<span class="day-badge leave">CP</span>';
  if(d0.t==='RC')return '<span class="day-badge rest">RC</span>';
  if(d0.t==='MAL')return '<span class="day-badge sick">MAL</span>';
  if(d0.t==='NUIT')return '<span class="day-badge night">NUIT</span>';
  if(d0.t==='T')return '<span class="day-badge work">TRAVAIL</span>';
  return '<span class="day-badge empty">REPOS</span>';
}
function renderMonth(){
  const d=dOf(curMonth+'-01'),y=d.getFullYear(),m=d.getMonth(),first=new Date(y,m,1),days=new Date(y,m+1,0).getDate(),offset=(first.getDay()+6)%7;
  $('mLbl').textContent=MON[m]+' '+y;
  const s=mhMonthStats(curMonth), N=DB.s.base*120;
  const monthLabel=(s.trav+' jour'+(s.trav>1?'s':'')+' travaillé'+(s.trav>1?'s':'')+' · '+F(s.tte)+' TTE');
  const sum=$('mSummaryLine');if(sum)sum.textContent=monthLabel;
  if(monthMode==='planning'){
    let rows='';
    for(let n=1;n<=days;n++){
      const k=curMonth+'-'+pad(n),d0=gd(k),r=cd(k),state=monthDayState(d0,r),date=dOf(k),wd=['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'][date.getDay()],alerts=r.al.length;
      const main=r.t==='T'||r.t==='NUIT'?F(r.tte):(d0.t==='CP'?'Congé payé':d0.t==='RC'?'Repos compensateur':d0.t==='MAL'?'Maladie':'Repos');
      const sub=r.t==='T'||r.t==='NUIT'?F(r.amp)+' amplitude · '+(r.pz?F(r.pz)+' pause':'pause OK'):shortY(k);
      rows+=`<button class="plan-row ${state} ${k===today()?'now':''}" onclick="mhOpenDay('${k}')"><span class="plan-date"><b>${pad(n)}</b><small>${wd}</small></span><span class="plan-main"><strong>${main}</strong><small>${sub}</small></span><span class="plan-meta">${monthBadge(d0,r)}${alerts?`<em>${alerts} ⚠</em>`:''}</span><span class="plan-arrow">›</span></button>`;
    }
    $('mCal').innerHTML=`<div class="planning-list">${rows}</div>`;
  }else{
    let h=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(x=>`<div class="h">${x}</div>`).join('');
    const weeks=[];
    for(let n=1;n<=days;n++){
      const k=curMonth+'-'+pad(n),r=cd(k),idx=Math.floor((offset+n-1)/7);
      if(!weeks[idx])weeks[idx]=[];
      weeks[idx].push(n);
    }
    weeks.forEach((nums,wi)=>{
      const firstWeek=wi===0;
      if(firstWeek)for(let i=0;i<offset;i++)h+='<div class="cel off"></div>';
      while(nums.length<7)nums.push(null);
      let wa={amp:0,tte:0,trav:0};
      nums.forEach(n=>{
        if(!n){h+='<div class="cel off"></div>';return;}
        const k=curMonth+'-'+pad(n),d0=gd(k),r=cd(k),state=monthDayState(d0,r),a=r.al.length;
        wa.amp+=r.amp;wa.tte+=r.tte;wa.trav+=r.trav;
        const val=r.t==='T'||r.t==='NUIT'?F(r.tte):d0.t==='CP'?'CP':d0.t==='RC'?'RC':d0.t==='MAL'?'MAL':'—';
        const secondary=r.t==='T'||r.t==='NUIT'?F(r.amp):'';
        const icon=a?`<span class="day-alert-dot">${a}</span>`:(r.t==='NUIT'?'🌙':'');
        h+=`<button class="cel ${state} ${a?'has-alert':''} ${k===today()?'now':''}" onclick="mhOpenDay('${k}')"><span class="d">${n}</span><span class="v">${val}</span>${secondary?`<span class="day-secondary">${secondary}</span>`:''}<span class="ic">${icon}</span></button>`;
      });
      h+=`<div class="week-total"><span>S${wi+1}</span><b>${F(wa.tte)}</b><small>${wa.trav} j · ${F(wa.amp)} amp.</small></div>`;
    });
    $('mCal').innerHTML=h;
  }
  const sel=gd(curDate),sr=cd(curDate),selHost=$('mSelected');
  if(selHost){
    const title=sel&&sel.t==='T'?'Journée travaillée':sel&&sel.t==='NUIT'?'Nuit':sel&&sel.t==='CP'?'Congé payé':sel&&sel.t==='RC'?'Repos compensateur':sel&&sel.t==='MAL'?'Maladie':'Repos';
    const detail=sr.tte?`${F(sr.tte)} TTE · ${F(sr.amp)} amplitude`:title;
    selHost.innerHTML=`<div class="selected-day-head"><div><span>JOURNÉE SÉLECTIONNÉE</span><strong>${shortY(curDate)}</strong></div><button class="g" onclick="mhOpenDay('${curDate}')">Modifier ›</button></div><div class="selected-day-body"><div class="selected-icon ${monthDayState(sel,sr)}">${sel&&sel.t==='CP'?'CP':sel&&sel.t==='RC'?'RC':sel&&sel.t==='NUIT'?'🌙':sel&&sel.t==='T'?'✓':'—'}</div><div><b>${title}</b><small>${detail}</small></div>${sr.al.length?`<em>${sr.al.length} alerte${sr.al.length>1?'s':''}</em>`:'<em class="ok">✓ OK</em>'}</div>`;
  }
  $('mKpi').innerHTML=[['Amplitude',F(s.amp)],['TTE',F(s.tte)],['Jours',s.trav],['HS potentiel',F(Math.max(0,s.tte-N)),'warn'],['Paniers',s.ir+s.iru],['Nuit',C2(s.nuit)+' h'],['Alertes',s.alerts.length,s.hard?'bad':'']].map(x=>`<div class="kpi ${x[2]||''}"><b>${x[1]}</b><span>${x[0]}</span></div>`).join('');
  const max=480;let chart='';for(let n=1;n<=days;n++){const k=curMonth+'-'+pad(n),r=cd(k),hh=Math.min(100,r.tte/max*100),hs=Math.max(0,r.tte-N);chart+=`<div class="bar-w" title="${shortY(k)} · ${F(r.tte)}"><div class="bv ${hs>0?'hs':''}" style="height:${hh.toFixed(1)}%"></div><div class="bl">${n}</div></div>`}$('mChart').innerHTML=chart;
  const alerts=s.alerts.slice().sort((a,b)=>(a.lvl==='b'?0:1)-(b.lvl==='b'?0:1));
  $('mDim').innerHTML=(s.dim?`<div class="al w">🔵 ${s.dim} dimanche(s) travaillé(s)</div>`:'')+(s.fer?`<div class="al w">☀️ ${F(s.fer)} de TTE sur jours fériés</div>`:'')+(alerts.length?alerts.slice(0,12).map(a=>`<div class="al ${a.lvl}" onclick="mhOpenDay('${a.k}')" style="cursor:pointer"><b>${shortY(a.k)}</b> — ${esc(a.m)}</div>`).join(''):'<div class="al k">✅ Aucun point particulier ce mois-ci.</div>');
}

function renderPay(){
  renderPayBase();
  const st=DB.per.start,nb=DB.per.nb,{G}=calcPer(st,nb),br=brutOf(G),tot=br.tot;
  const host=$('pKpi'); if(!host)return;
  const anc=calcAnc(DB.s.emb||DEF.emb), ancPct=DB.s.anc||anc.pct;
  const netEst=br.netEst,netSal=br.netSal;
  const sim=$('pSim'); if(sim){sim.innerHTML=`<div class="pay-sim-total"><strong>${EUR(tot)}</strong><span>BRUT ESTIMÉ</span></div><div class="pay-sim-grid"><div><span>Heures normales</span><b>${F(G.nor)}</b></div><div><span>HS 25 %</span><b>${F(G.h25)}</b></div><div><span>HS 50 %</span><b>${F(G.h50)}</b></div><div><span>Heures de nuit</span><b>${F(G.nuit)}</b></div><div><span>Dimanches</span><b>${G.dim}</b></div><div><span>Ancienneté</span><b>${ancPct}%</b></div></div><div class="pay-sim-net"><span>Net estimé (salaire)</span><strong>${EUR(netSal)}</strong></div><div class="pay-sim-net"><span>Total versé estimé (+ repas non soumis)</span><strong>${EUR(netEst)}</strong></div>`;}
  const old=host.parentElement;
  if(old&&!document.getElementById('pProSummary')){
    const c=document.createElement('div');c.className='card pro-summary';c.id='pProSummary';c.innerHTML=`<h2>💼 Synthèse professionnelle</h2><div class="pro-grid"><div><span>Brut estimé</span><b id="proBrut">${EUR(tot)}</b></div><div><span>Net salaire estimé</span><b id="proNet">${EUR(netSal)}</b></div><div><span>Heures sup. calculées</span><b id="proHours">${F(G.h25+G.h50)}</b></div><div><span>Bulletin de référence</span><b id="proGap">Bulletin non renseigné</b></div></div><div class="pro-period" id="proPeriod"></div>`;old.parentNode.insertBefore(c,old);}
  const proBrut=document.getElementById('proBrut'),proNet=document.getElementById('proNet'),proHours=document.getElementById('proHours'),gap=document.getElementById('proGap');
  if(proBrut)proBrut.textContent=EUR(tot);
  if(proNet)proNet.textContent=EUR(netSal);
  if(proHours)proHours.textContent=F(G.h25+G.h50);

  /* V37.0-H : « Bulletin de référence » (ex « Écart bulletin »). Un bulletin d'un autre mois n'est jamais présenté
     comme celui de la période affichée : il est qualifié « référence précédente ». La comparaison historique reste visible. */
  const perEl=document.getElementById('proPeriod');
  if(perEl&&window.MHPeriode){const pe=addD(st,nb*14-1),mp=window.MHPeriode.moisPaie(st);
    perEl.textContent=window.MHPeriode.libelle(st,pe)+' · calculé par MesHeures · mois de paie '+mp.libelle+' ('+mp.statut+')';}
  if(gap){
    const ref=window.MHPeriode?window.MHPeriode.bulletinReference(st):{statut:'absent'};
    if(ref.statut==='absent'){gap.textContent='Bulletin non renseigné';gap.title='Aucun bulletin employeur importé pour ce relevé ni avant.'}
    else{
      const b=ref.bulletin,bits=[ref.libelle];
      if(Number.isFinite(Number(b.brut)))bits.push('brut '+EUR(b.brut));
      if(Number.isFinite(Number(b.net)))bits.push('net '+EUR(b.net));
      gap.innerHTML=esc(bits.join(' · '))+'<small class="pro-ref-note">'+(ref.statut==='precedent'?'Référence précédente — pas le bulletin de la période courante.':'Bulletin rattaché à ce relevé — rattachement à confirmer.')+'</small>';
      gap.title=ref.texte+' Source : bulletin employeur importé.';
    }
    gap.dataset.ref=ref.statut;
    gap.style.fontSize='0.82em';
  }
}

function renderAudit(){
  renderAuditBase();
  const host=$('aKpi');if(!host)return;
  const AUDIT=mhPeriodesAudit(),periods=AUDIT.liste, seen=new Set(), all=[];periods.forEach(p=>{const pk=p.start+'|'+p.nb;if(seen.has(pk))return;seen.add(pk);all.push(...calcPer(p.start,p.nb).AL)});
  const unique=[];const ua=new Set();all.forEach(a=>{const k=a.k+'|'+a.lvl+'|'+a.m;if(!ua.has(k)){ua.add(k);unique.push(a)}});
  /* V37.7-L : anomalies « vues, rien à traiter » (MHVu) retirées des compteurs et de l'état, comme dans la liste et le
     Smart Control ; le score (journées conformes) reste inchangé (choix V37.6.0-F). */
  const _vu=a=>!!(window.MHVu&&window.MHVu.vuAlerte(a)),actives=unique.filter(a=>!_vu(a)),vusN=unique.length-actives.length;
  const hard=actives.filter(a=>a.lvl==='b').length,warn=actives.filter(a=>a.lvl==='w').length;
  /* V37.0.0 : « État des périodes » = journées conformes / journées évaluées (journées de travail des périodes enregistrées,
     conformes = aucune alerte du moteur sur la journée). Ancienne formule (100 − 5 × pénalités) retirée : elle affichait 100/100
     sans aucune donnée. Le statut reste celui des alertes réglementaires réelles. Périmètre distinct du Smart Control. */
  const evalDays=new Set();let conf=0;
  periods.forEach(p=>{for(let i=0;i<p.nb*14;i++){const k=addD(p.start,i),d=DB.days[k];if(!d||!['T','NUIT'].includes(d.t)||evalDays.has(k))continue;evalDays.add(k);if(!(cd(k).al||[]).length)conf++}});
  const evals=evalDays.size,score=evals?Math.round(conf/evals*100):null;
  const etat=!evals?'⚪ Données insuffisantes':hard?'🔴 Contrôle nécessaire':warn?'🟠 Points à vérifier':vusN?'🟢 Points vus, rien à traiter':'🟢 Planning cohérent';
  host.innerHTML=`<div class="audit-health" data-score="${score==null?'':score}"><div><span>ÉTAT DES PÉRIODES</span><b>${score==null?'—':score+' %'}</b></div><strong>${etat}</strong><small>${evals?'Journées conformes : '+conf+' / '+evals+' évaluées · '+(unique.length?unique.length+' point(s) détecté(s)'+(vusN?' dont '+vusN+' vu(s), rien à traiter':''):'aucune anomalie détectée'):'Aucune journée de travail dans les périodes évaluées : aucun score.'}${AUDIT.auto?'<br>'+AUDIT.auto+' période(s) terminée(s) calculée(s) depuis tes journées, rien n’est enregistré.':''}</small></div><div class="audit-strip"><span>🔎 ${seen.size} période(s)</span><span class="${hard?'bad-text':'ok-text'}">🔴 ${hard} critique(s)</span><span class="${warn?'warn-text':'ok-text'}">🟠 ${warn} attention(s)</span><span>🔵 contrôle effectué</span></div>`+host.innerHTML;
}

/* Export V15 : enveloppe versionnée, import compatible avec les anciens JSON. */
function expo(){
  if(typeof mhV30Export==='function') return mhV30Export();
  const now=new Date().toISOString();
  DB.exp=new Date().toLocaleDateString('fr-FR');save();
  const payload={format:'MesHeures Backup',version:MH_V,exportedAt:now,data:DB};
  if(typeof mhDownloadFile==='function') mhDownloadFile('mesheures-v18-'+today()+'.json',JSON.stringify(payload,null,2),'application/json');
  else { const b=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}); const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='mesheures-v18-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000); }
  renderReg();
}
function impo(i){
  if(typeof mhV30Import==='function') return mhV30Import(i);
  const f=i.files[0];if(!f)return;
  const r=new FileReader();r.onload=e=>{try{
    const raw=JSON.parse(e.target.result),j=raw.data&&raw.format==='MesHeures Backup'?raw.data:raw;
    if(!j.days)throw new Error('Pas de données journalières');
    if(!confirm('Importer cette sauvegarde et remplacer les données actuelles ?'))return;
    DB={...DB,...j};DB.s={...DEF,...(j.s||{})};DB.periods=j.periods||[];DB.bul=j.bul||{};DB.bulletins=j.bulletins||[];DB.romi=j.romi||{};if(typeof mhNormalizeMealSettings==='function')mhNormalizeMealSettings();if(typeof mhMigrateLegacyMealChoices==='function')mhMigrateLegacyMealChoices();
    save();mhRefresh();alert('✅ Import réussi.');
  }catch(x){alert('Fichier illisible : '+x.message)}finally{i.value=''}};r.readAsText(f);
}
function mhRestorePreImport(){
  if(typeof mhV30ListBackups!=='function') return alert('Module de sauvegarde indisponible.');
  const list=mhV30ListBackups();
  if(!list.length)return alert('Aucune sauvegarde locale disponible.');
  mhV30Restore(list[0].key);
}
function mhBackupLocal(){
  if(typeof mhV30Backup==='function') { mhV30Backup('manual'); mhRefresh('manual-backup'); alert('✅ Point de restauration créé.'); return; }
  localStorage.setItem(LS+'_manual',JSON.stringify(DB));localStorage.setItem(LS+'_manualAt',new Date().toISOString());save();mhRefresh('manual-backup');alert('✅ Point de restauration local créé.');
}
function mhRestoreLocal(){
  if(typeof mhV30BackupPanel==='function') return mhV30BackupPanel();
  alert('Centre de sauvegarde indisponible.');
}
function mhTogglePro(){DB.s.proMode=!DB.s.proMode;save();document.body.classList.toggle('pro-mode',!!DB.s.proMode);mhRefresh('settings');}

function mhAutoBackup(){
  /* V30: normal save() is the persistence layer; snapshot backups are explicit from Outils > Données. */
}
function mhRestoreAuto(){
  if(typeof mhV30BackupPanel==='function') return mhV30BackupPanel();
  alert('Centre de sauvegarde indisponible.');
}

/* Compléments de réglages sans modifier le HTML historique. */
function renderReg(){
  renderRegBase();
  const bk=$('rBk');if(!bk)return;
  if(!document.getElementById('mhSecurity')){
    const c=document.createElement('div');c.id='mhSecurity';c.className='security-box';c.innerHTML=`<div class="security-title">🛡️ Mode professionnel</div><label class="pro-switch"><input type="checkbox" id="mhProMode" onchange="mhTogglePro()"> Afficher les contrôles professionnels</label>`;bk.parentNode.insertBefore(c,bk.nextSibling);
  }
  $('mhProMode').checked=!!DB.s.proMode;
  document.body.classList.toggle('pro-mode',!!DB.s.proMode);
  if(typeof mhRenderPlugins==='function')mhRenderPlugins();
}

/* Version et cache */
function mhDecoratePages(){
  const pages={
    jour:['🕐','Saisie du jour','Horaires, pauses et primes de la journée'],
    mois:['📅','Vue mensuelle','Calendrier, cumul des heures et alertes'],
    paie:['💶','Paie & rémunération','Calcul du brut, heures supplémentaires et RC'],
    audit:['🛡️','Audit réglementaire','Contrôles, écarts et anomalies à vérifier'],
    bul:['📄','Bulletins de salaire','Import, lecture et contrôle des bulletins'],
    romi:['📋','ROMI1','Relevés, OCR et rapprochement avec MesHeures'],
    reg:['⚙️','Réglages','Contrat, tarifs, ancienneté et sauvegardes']
  };
  Object.entries(pages).forEach(([key,v])=>{
    const sec=$('s-'+key);
    if(!sec||sec.querySelector('.mh-page-hero'))return;
    const el=document.createElement('div');
    el.className='mh-page-hero';
    /* V37.7.0 : icône Material à la place de l'émoji (repli sur l'émoji si le module d'icônes manque) */
    const _ic={jour:'edit',mois:'calendar_month',paie:'euro',audit:'verified_user',bul:'payments',romi:'event',reg:'settings'}[key];
    el.innerHTML=`<div class="mh-page-icon">${window.MHIcone&&_ic?MHIcone(_ic,{taille:26}):v[0]}</div><div><div class="mh-page-kicker">MESHEURES · ${key.toUpperCase()}</div><div class="mh-page-title">${v[1]}</div><div class="mh-page-sub">${v[2]}</div></div>`;
    sec.insertBefore(el,sec.firstChild);
  });
}

if($('mhVersion'))$('mhVersion').textContent='V40.7.0';
mhDecoratePages();
mhAutoBackup();
setTimeout(()=>{try{if(typeof mhRefresh==='function')mhRefresh('boot-legacy');else window.__mh30PendingRefresh='boot-legacy'}catch(e){console.error('V15 render',e)}},0);
