// Interface et navigation — MesHeures
function pushUndo(desc){
  _undo={days:JSON.stringify(DB.days),periods:JSON.stringify(DB.periods),desc};
}

function doUndo(){
  if(!_undo)return;
  DB.days=JSON.parse(_undo.days);
  DB.periods=JSON.parse(_undo.periods);
  _undo=null;save();mhRefresh();
  closeModal('undoModal');
}

function closeModal(id){$('undoModal').classList.remove('on')}

function tab(t){
  if(t==='jour' && !curDate){curDate=today();curMonth=curDate.slice(0,7)}
  if(t==='mois' && !curMonth){curMonth=today().slice(0,7);curDate=today()}
  curTab=t;
  ['home','jour','mois','paie','analyse','audit','bul','romi','reg','prevu'].forEach(x=>{
    const sec=$('s-'+x),btn=$('t-'+x);
    if(sec)sec.classList.toggle('on',x===t);
    if(btn)btn.classList.toggle('on',x===t);
  });
  window.scrollTo(0,0);
  mhRefresh();
}

// Impression robuste : Android utilise le moteur d'impression natif,
// le navigateur/PWA conserve window.print().
function mhPrint(){
  try{
    if(window.MesHeuresAndroid && typeof window.MesHeuresAndroid.printPage==='function'){
      window.MesHeuresAndroid.printPage();
      return;
    }
  }catch(e){console.warn('Impression Android',e)}
  try{window.print()}catch(e){alert('❌ Impression indisponible : '+e.message)}
}

function goDay(n){curDate=addD(curDate,n);mhRefresh('day-change') }

function goToday(){curDate=today();curMonth=curDate.slice(0,7);mhRefresh('today');window.scrollTo(0,0)}

let mhDayMenuKey=null,mhLongTimer=null,mhLongTriggered=false;
function openDayMenu(k){
  mhDayMenuKey=k; curDate=k; curMonth=k.slice(0,7);
  const d=gd(k),r=cd(k);
  $('dayMenuTitle').textContent=shortY(k)+' · '+(d.t==='T'?'Travail':d.t==='NUIT'?'Nuit':d.t==='CP'?'Congé':d.t==='RC'?'RC':d.t==='MAL'?'Maladie':'Repos');
  $('dayMenuSummary').innerHTML=r.tte?`<b>${F(r.tte)} TTE</b> · ${F(r.amp)} amplitude${r.al.length?` · ⚠️ ${r.al.length} alerte(s)`:''}`:'Aucune heure saisie';
  $('dayDupTarget').value=addD(k,1);
  $('dayMenuModal').classList.add('on');
}
/* V37.4.1 — confirmations et messages des journées : fenêtres intégrées (MHDialogue) ; sans le module, confirm() /
   alert() d'origine, synchrones. L'action confirmée est inchangée ; la date visée est figée au moment de la demande. */
function mhDemanderPuis(o,natif,suite){const d=window.MHDialogue;if(!d)return confirm(natif)?suite():undefined;return d.confirmer(o).then(ok=>ok?suite():undefined)}
function mhInformer(titre,message){const d=window.MHDialogue;if(d)return d.info({titre,message});alert(message)}
function dayMenuAction(action){
  const k=mhDayMenuKey; if(!k)return;
  if(action==='edit'){closeModal('dayMenuModal');mhOpenDay(k);return;}
  if(action==='detail'){closeModal('dayMenuModal');curDate=k;tab('jour');return;}
  if(action==='clear'){closeModal('dayMenuModal');curDate=k;clearDay();return;}
  if(action==='duplicate'){
    const target=$('dayDupTarget').value; if(!target)return mhInformer('Dupliquer la journée','Choisis une date de destination.');
    if(target===k)return mhInformer('Dupliquer la journée','La destination doit être différente.');
    const src=DB.days[k]; if(!src)return mhInformer('Dupliquer la journée','Cette journée est vide.');
    const faire=()=>{pushUndo('Duplication '+short(k)+' → '+short(target));
      DB.days[target]=JSON.parse(JSON.stringify(src)); save(); closeModal('dayMenuModal'); curDate=target;curMonth=target.slice(0,7);tab('jour')};
    if(DB.days[target] && DB.days[target].t!=='REPOS')return mhDemanderPuis({titre:'Écraser la journée du '+short(target)+' ?',
      message:'La journée de destination contient déjà des données. Elles seront remplacées par celles du '+short(k)+'.',action:'Écraser',danger:true},
      'La journée de destination contient déjà des données. Écraser ?',faire);
    faire();
  }
}
function bindMonthLongPress(){
  const host=$('mCal'); if(!host||host.dataset.longpressBound)return; host.dataset.longpressBound='1';
  host.addEventListener('pointerdown',e=>{const b=e.target.closest('button.cel');if(!b)return;const m=b.getAttribute('onclick')?.match(/mhOpenDay\('([^']+)'\)/);if(!m)return;mhLongTriggered=false;mhLongTimer=setTimeout(()=>{mhLongTriggered=true;openDayMenu(m[1])},520)});
  ['pointerup','pointercancel','pointerleave'].forEach(ev=>host.addEventListener(ev,()=>clearTimeout(mhLongTimer)));
  host.addEventListener('click',e=>{if(!mhLongTriggered)return;mhLongTriggered=false;e.preventDefault();e.stopPropagation()},{capture:true});
}


function setD(f,v){
  const d=gd(curDate);
  /* V37.6.0-E : un Début (ou une Fin) à venir saisi dans la journée PROGRAMME le service (démarrage automatique) au lieu d'écrire
     une heure réelle jamais démarrée. Règles : MHProgrammation.saisie (app-v376-programmation.js). */
  if(f==='deb'||f==='fin'||f==='t'){try{if(window.MHProgrammation&&typeof MHProgrammation.saisie==='function'&&MHProgrammation.saisie(curDate,f,v)){mhRefresh('day-field');return}}catch(e){console.warn('MesHeures programmation',e)}}
  if(f==='t'&&d.t!==v)pushUndo('Changement type '+d.t+'→'+v+' le '+short(curDate));
  d[f]=v; if(f==='panier')d.mealV=3;
  /* V37.6.0-E : une fin saisie arrête le service en cours (comme « Arrêter le service ») ; avant, le compteur restait « En service ». */
  if(f==='fin'&&v&&d.running){d.running=false;d.startEpoch=0}
  save(); mhRefresh('day-field');
}

function setP(i,f,v){const d=gd(curDate);if(!d.p[i])d.p[i]={};d.p[i][f]=v;save();mhRefresh('day-pause');}

function addP(){gd(curDate).p.push({d:'',f:''});save();mhRefresh('day-pause');}

function clearDay(){
  const d=DB.days[curDate];
  if(!d || (d.t==='REPOS'&&!d.deb&&!d.fin&&!d.note&&!d.p?.length)) return;
  const k=curDate;
  return mhDemanderPuis({titre:'Effacer la journée du '+short(k)+' ?',message:'Les horaires, pauses et note de cette journée seront effacés.',action:'Effacer',danger:true},
    'Effacer les données de cette journée ?',()=>{
      pushUndo('Effacement du '+short(k));
      DB.days[k]={t:'REPOS',p:[]};
      save();mhRefresh('day-pause');});
}

function delP(i){gd(curDate).p.splice(i,1);save();mhRefresh('day-pause');}

function dupliConfirm(){
  const k=curDate,prev=DB.days[addD(k,-1)];
  if(!prev)return mhInformer('Copier la veille','Rien la veille à copier.');
  const d=gd(k);
  const faire=()=>{pushUndo('Copie veille → '+short(k));
    const prog=DB.days[k]&&DB.days[k].prog;   /* V37.6.0 : la programmation de la veille n'est jamais recopiée */
    DB.days[k]=JSON.parse(JSON.stringify(prev));delete DB.days[k].prog;if(prog)DB.days[k].prog=prog;
    save(); mhRefresh('day-copy')};
  if(d.t!=='REPOS'||d.deb)return mhDemanderPuis({titre:'Écraser le '+short(k)+' avec la veille ?',message:'Le jour courant a déjà des données. Elles seront remplacées par celles de la veille.',action:'Écraser',danger:true},
    'Le jour courant a déjà des données. Écraser avec la veille ?',faire);
  faire();
}

function renderDay(){
  const k=curDate,d=gd(k),r=cd(k);
  const isF=isFerie(k),isD=dowN(k)===0;
  /* V39.5.2 : « Dimanche 13 décembre », année seulement si ce n'est pas l'année en cours ; férié et aujourd'hui en mots, sans émoji */
  {const _j=new Date(k+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long'}),_y=k.slice(0,4)!==today().slice(0,4)?' '+k.slice(0,4):'';
    $('dLbl').innerHTML=esc(_j.charAt(0).toUpperCase()+_j.slice(1)+' '+(+k.slice(8))+' '+MON[+k.slice(5,7)-1]+_y)+
      ((isF||k===today())?'<small class="mh395-dl">'+[k===today()?'aujourd’hui':'',isF?'férié':''].filter(Boolean).join(' · ')+'</small>':'');}
  const TYPES={
  T:'Travail',
  REPOS:'Repos',
  NUIT:'Nuit',
  RC:'Repos compensateur',
  CP:'Congés payés',
  MAL:'Maladie',
  FORMATION:'Formation',
  MISE_A_NIVEAU:'Mise à niveau diplôme',
  VISITE_MEDICALE:'Visite médicale',
  REUNION:'Réunion',
  AUTRE_ACTIVITE:'Autre activité'
};
  /* V37.7.0 : Travail / Repos / Nuit en accès direct, les autres types sous « Autre » (même setD, mêmes valeurs) */
  const _TP=['T','REPOS','NUIT'],_autres=Object.entries(TYPES).filter(([x])=>!_TP.includes(x)),_autreSel=_autres.find(([x])=>x===d.t);
  const _bt=([x,l])=>`<button class="${d.t===x?'on':''}" aria-pressed="${d.t===x}" onclick="setD('t','${x}')">${l}</button>`;
  $('dType').innerHTML=`<div class="mh377-types" role="group" aria-label="Type de journée">${_TP.map(x=>_bt([x,TYPES[x]])).join('')}`+
    `<button type="button" class="mh377-autre ${_autreSel?'on':''}" aria-pressed="${!!_autreSel}" aria-expanded="false" onclick="const t=document.getElementById('dType');const o=t.classList.toggle('ouvert');this.setAttribute('aria-expanded',String(o))">${_autreSel?_autreSel[1]:'Autre'}${window.MHIcone?MHIcone('expand_more',{taille:18}):' ▾'}</button></div>`+
    `<div class="mh377-autres" role="group" aria-label="Autres types">${_autres.map(_bt).join('')}</div>`;
  let h='';const _prog=d.prog||null;   /* V37.6.0-E : heures programmées affichées dans les champs habituels */
  if(d.t==='T'||d.t==='NUIT'){
    h=`<div class="g2">
<div><label>Début</label><input type="time" value="${d.deb||(_prog&&_prog.etat==='programme'?_prog.deb:'')}" onchange="setD('deb',this.value)"></div>
<div><label>Fin</label><input type="time" value="${d.fin||(_prog&&(_prog.etat==='programme'||_prog.etat==='demarre')&&_prog.fin||'')}" onchange="setD('fin',this.value)"></div>
</div>${_prog&&_prog.etat==='programme'?`<div class="mut">⏱️ Heures programmées : le service démarrera seul à ${_prog.deb}${_prog.fin?' et se clôturera à '+_prog.fin:''}.</div>`:''}
<div style="margin-top:11px"><label>Pauses</label>`;
    const _mealChoice = typeof mhMealChoice==='function' ? mhMealChoice(d) : (d.panier ?? null);
    const _mealExplicit = Object.prototype.hasOwnProperty.call(d,'panier');
    d.p.forEach((p,i)=>h+=`<div class="pz"><div class="row"><input type="time" value="${p.d||''}" onchange="setP(${i},'d',this.value)" style="flex:1"><input type="time" value="${p.f||''}" onchange="setP(${i},'f',this.value)" style="flex:1"><button class="r mh377-suppr" aria-label="Supprimer la pause" onclick="delP(${i})">${window.MHIcone?MHIcone('close',{taille:22}):'✕'}</button></div></div>`);
    h+=`<button class="g" onclick="addP()" style="width:100%">+ Ajouter une pause</button></div>
<div style="margin-top:11px"><label>Panier repas</label>
<div class="chips">
<button class="${!_mealChoice?'on':''}" onclick="setD('panier',null)">Auto</button>
<button class="${_mealChoice==='EXT'?'on':''}" onclick="setD('panier','EXT')">Extérieur (IR)</button>
<button class="${_mealChoice==='ENT'?'on':''}" onclick="setD('panier','ENT')">Intérieur (IRU)</button>
<button class="${_mealExplicit&&d.panier==='NON'?'on':''}" onclick="setD('panier','NON')">Aucun</button>
</div>
<div class="mut">Extérieur (IR) = repas pris hors du bureau · Intérieur (IRU) = repas pris au bureau. En Auto, l'IR extérieur est compté si le service couvre une plage 11h00–14h30 ou 18h30–22h00. Un repas par plage couverte : deux si le service couvre le midi et le soir.</div>
</div>
<div style="margin-top:11px">
<label style="text-transform:none;font-size:14px;color:var(--txt)">
<input type="checkbox" ${d.fer?'checked':''} onchange="setD('fer',this.checked)"> ☀️ Jour férié travaillé (majoration 100 %)
</label></div>`;
  }
  const stateLabel={T:'Journée travaillée',REPOS:'Repos',NUIT:'Nuit',RC:'Repos compensateur',CP:'Congé payé',MAL:'Maladie'}[d.t]||d.t;
  const stateClass=d.t==='T'?'ok':d.t==='REPOS'?'mut':d.t==='NUIT'?'pur':'warn';
  /* V37.6.0 : service programmé (journée future ou programmation existante), module app-v376-programmation.js */
  let progCarte='';try{progCarte=(window.MHProgrammation&&window.MHProgrammation.carte(k))||''}catch(e){console.warn('MesHeures programmation',e)}
  /* V39.5.2 : sans programmation en cours, un jour non travaillé replie la programmation ; ouverte d'office pour un jour à venir
     (c'est là qu'elle sert), repliée aujourd'hui (« Démarrer le service » sur l'Accueil) */
  if(progCarte&&!d.prog&&d.t!=='T'&&d.t!=='NUIT')progCarte='<details class="mh395-prog" data-k="programmer"'+(k>today()?' open':'')+'><summary>Programmer un service</summary>'+progCarte+'</details>';
  $('dWork').innerHTML=`${progCarte}${(d.t==='T'||d.t==='NUIT'||r.al.length)?`<div class="day-state ${stateClass}"><span>${stateLabel}</span>${r.al.length?`<b>⚠️ ${r.al.length} alerte${r.al.length>1?'s':''}</b>`:''}</div>`:''}${h}`;
  $('dNote').value=d.note||'';
  $('dKpi').innerHTML=[
    ['Amplitude',F(r.amp)],['TTE',F(r.tte)],['Pauses',F(r.pz)],
    ['IDAJ',r.idaj?F(r.idaj):'—'],['Paniers',(r.ir+r.iru)||'—'],
    ['H. nuit',r.nuit?F(r.nuit):'—']
  ].map(x=>`<div class="kpi"><b>${x[1]}</b><span>${x[0]}</span></div>`).join('');
  /* V39.4.1 : chaque alerte du jour a « C'est bon » (registre MHVu, comme Vérifications) ; une alerte validée est masquée ici */
  {const _VU=window.MHVu,_l=r.al.map(a=>Object.assign({k},a)),_p=_VU?_VU.partager(_l):{actives:_l,vues:[]};
    $('dAl').innerHTML=_p.actives.map(a=>{const id=_VU?_VU.idAlerte(a):'',fam=_VU?_VU.famille(a.m):'';
      return `<div class="al ${fam==='PAUSE'?'i':a.lvl} mh394-al" data-id="${esc(id)}"><span>${a.m}</span>`+(id?`<p class="mh394-alb"><button type="button" class="mh39v-ok" data-k="cest-bon" onclick="MHVu.ignorer('${esc(id)}','C’est bon')">C’est bon</button></p>`:'')+`</div>`}).join('')+
      (_p.vues.length?`<p class="mut mh394-alv">${_p.vues.length} alerte${_p.vues.length>1?'s':''} validée${_p.vues.length>1?'s':''} · <button type="button" class="g" data-k="annuler-valide" onclick="${_p.vues.map(a=>`MHVu.retablir('${esc(_VU.idAlerte(a))}');`).join('')}">Annuler</button></p>`:'');
    const _b=$('dWork').querySelector('.day-state b'),_n=_p.actives.length;
    if(_b){if(_n)_b.textContent='⚠️ '+_n+' alerte'+(_n>1?'s':'');else _b.remove()}}
  const qs=mhQuatorzaine.start(k);
  const o=calcPer(qs,1).Q[0],N=DB.s.base*120,pc=Math.min(100,o.seuil/N*100);
  const barCls=pc>=100?'bar bad':pc>=85?'bar warn':'bar';
  $('dQuat').innerHTML=`<div class="mut">${short(qs)} → ${short(addD(qs,13))}</div>
<div class="${barCls}"><i style="width:${pc.toFixed(1)}%"></i></div>
<div class="row" style="justify-content:space-between">
<span><b>${F(o.seuil)}</b> / ${F(N)}</span>
<span class="mut">${o.seuil<N?'reste '+F(N-o.seuil)+' avant HS':'🔥 HS : '+F(o.h25)+' à 25% · '+F(o.h50)+' à 50%'}</span>
</div>`;
  renderProj(k,qs);
  /* V39.3.0 : modifications de Muse sur cette journée (journal, annulables) */
  try{if(window.MHMuse&&typeof window.MHMuse.historiqueJour==='function')window.MHMuse.historiqueJour(k)}catch(e){console.warn('MesHeures Muse',e)}
  if(_undo){
    $('undoDesc').textContent=_undo.desc;
  }
}

function renderProj(k,qs){
  const qEnd=addD(qs,13);
  const today_=today();
  if(k>qEnd||k<qs){$('dProj').innerHTML='<span class="mut">Navigue dans la quatorzaine courante pour voir la projection.</span>';return}
  const restant=nDays(today_,qEnd);
  if(restant<=0){$('dProj').innerHTML='<span class="mut">Quatorzaine terminée.</span>';return}
  $('dProjLbl').textContent=short(qs)+' → '+short(qEnd);
  const o=calcPer(qs,1).Q[0];
  const N=DB.s.base*120;
  const trav=o.trav||1;
  const moyJ=o.seuil/trav;
  const joursTravRestants=Math.round(restant*trav/(nDays(qs,today_)+1||1));
  const proj=o.seuil+joursTravRestants*moyJ;
  const projH25=Math.min(Math.max(proj-N,0),DB.s.pl*60);
  const projH50=Math.max(proj-N-DB.s.pl*60,0);
  $('dProj').innerHTML=`
<div class="g2">
<div class="kpi"><b>${restant}</b><span>Jours restants</span></div>
<div class="kpi ${projH50>0?'bad':projH25>0?'warn':''}"><b>${F(Math.round(proj))}</b><span>TTE projetée</span></div>
</div>
<div class="mut" style="margin-top:6px">
Projection à rythme constant : <b>${F(Math.round(projH25))}</b> HS 25% · <b>${F(Math.round(projH50))}</b> HS 50%
<br>Marge avant HS : <b>${F(Math.max(N-o.seuil,0))}</b>
</div>`;
}

function goMonth(n){const d=dOf(curMonth+'-01');d.setMonth(d.getMonth()+n);curMonth=isoOf(d).slice(0,7);mhRefresh('month-change')}

function goPer(n){
  DB.per.start=addD(DB.per.start,n*14*DB.per.nb);
  save();mhRefresh('pay-field');
}

function regPer(){
  const s=DB.per.start,nb=DB.per.nb;
  const ex=DB.periods.find(p=>p.start===s);
  if(ex){
    ex.nb=nb;
  }else{
    const end=addD(s,nb*14-1);
    const overlap=DB.periods.some(p=>{
      if(!p||!p.start)return false;
      const pe=addD(p.start,p.nb*14-1);
      return s<=pe && p.start<=end;
    });
    if(overlap){
      alert('⚠️ Cette période chevauche déjà une période enregistrée. Elle n\'est pas ajoutée pour éviter un double comptage HS/RC.');
      return;
    }
    DB.periods.push({start:s,nb});
  }
  DB.periods.sort((a,b)=>a.start<b.start?-1:1);
  gb(s);save();
  alert('✅ Période enregistrée dans l\'audit');mhRefresh();
}

function renderPayBase(){
  const S=DB.s,st=DB.per.start,nb=DB.per.nb,B=DB.bul[st]||{};   /* V37.0-H : lecture sans gb(), qui créait une entrée vide à chaque affichage */
  $('pS').value=st;$('pN').value=nb;
  $('pP25').value=B.p25??'';$('pP50').value=B.p50??'';
  $('pRC').value=B.rcOld??'';$('pRCA').value=B.rcAcq??'';
  $('pLbl').textContent=short(st)+' → '+short(addD(st,nb*14-1));
  const off=mhQuatorzaine.offset(st);
  const reg=DB.periods.some(p=>p.start===st);
  $('pAlign').innerHTML=(off===0
    ?'<div class="al k">✅ Période alignée sur tes quatorzaines</div>'
    :'<div class="al w">⚠️ Décalage de '+off+' jour(s) — les HS peuvent être faussées. Ajuste la date de début.</div>')
    +(reg?'<div class="al i">📌 Période enregistrée dans l\'audit</div>':'')
    +(window.MHPeriode?(()=>{const pe=addD(st,nb*14-1),cur=window.MHPeriode.courante(),same=cur.debut===st&&cur.fin===pe;   /* V37.0-H : période toujours qualifiée */
      return '<div class="al '+(same?'k':'i')+'" data-periode="'+window.MHPeriode.statut(st,pe)+'">📅 '+window.MHPeriode.libelle(st,pe)+(same?'':' · relevé en cours : '+window.MHPeriode.dShort(cur.debut)+' → '+window.MHPeriode.dFr(cur.fin))+'</div>'})():'');
  const{Q,AL,G}=calcPer(st,nb);
  $('pKpi').innerHTML=[
    ['Amplitude',F(G.amp)],['TTE',F(G.tte)],
    ['HS 25 %',F(G.h25),G.h25>0?'warn':''],
    ['HS 50 %',F(G.h50),G.h50>0?'bad':''],
    ['Jours trav.',G.trav],['Paniers',G.ir+G.iru],
    ['Dimanches',G.dim],['IDAJ',C2(G.idaj)+' h']
  ].map(x=>`<div class="kpi ${x[2]||''}"><b>${x[1]}</b><span>${x[0]}</span></div>`).join('');
  let h='<tr><th>Détail</th><th class="n">Ampl.</th><th class="n">TTE</th><th class="n">Norm.</th><th class="n">HS 25%</th><th class="n">HS 50%</th></tr>';
  Q.forEach((o,i)=>{
    o.w.forEach((s,j)=>h+=`<tr><td>Sem. ${j+1} — ${short(s.start)}</td><td class="n">${F(s.amp)}</td><td class="n">${F(s.tte)}</td><td class="n mut" colspan="3">${s.trav} j</td></tr>`);
    h+=`<tr class="q"><td>Quatorzaine ${i+1}</td><td class="n">${F(o.amp)}</td><td class="n">${F(o.seuil)}</td><td class="n">${F(o.nor)}</td><td class="n">${F(o.h25)}</td><td class="n">${F(o.h50)}</td></tr>`;
  });
  h+=`<tr class="t"><td>TOTAL</td><td class="n">${F(G.amp)}</td><td class="n">${F(G.tte)}</td><td class="n">${F(G.nor)}</td><td class="n">${F(G.h25)}</td><td class="n">${F(G.h50)}</td></tr>`;
  $('pTab').innerHTML=h;
  /* V37.6.0-F : anomalies « vues, rien à traiter » (MHVu) retirées du compte, consultables et rétablissables */
  const _VU=window.MHVu,_al=_VU?_VU.partager(AL):{actives:AL,vues:[]};
  $('pAlCount').textContent=_al.actives.length?_al.actives.length+' alerte(s)':'';
  const _oranges=_al.actives.filter(a=>a.lvl==='w');
  $('pAl').innerHTML=(_VU&&_oranges.length>=2?_VU.boutonTout('paie-w',_oranges.map(a=>({id:_VU.idAlerte(a)})),'✓ Tout vu : '+_oranges.length+' alertes orange'):'')+(_al.actives.length
    ?_al.actives.map(a=>_VU?_VU.ligne(a.lvl,`<b>${short(a.k)}</b> — ${esc(a.m)}`,_VU.idAlerte(a)):`<div class="al ${a.lvl}"><b>${short(a.k)}</b> — ${esc(a.m)}</div>`).join('')
    :'<div class="al k">✅ '+(_al.vues.length?'Aucune anomalie à traiter sur cette période':'Aucune anomalie détectée sur cette période')+'</div>')
    +(_VU?_VU.section(_al.vues.map(a=>({id:_VU.idAlerte(a),libelle:short(a.k),texte:a.m}))):'');
  const{L,tot,netSal,netEst,panIR,panIRTax,panIRU,panIRExon,panIRUT}=brutOf(G);
  /*
   * V36 HABILLAGE FIX
   * La fiche de paie officielle enregistre l'habillage/déshabillage
   * comme une ligne distincte en heures + taux + montant.
   * On ne modifie PAS le TTE ni l'amplitude réelle.
   * On ajoute uniquement le rapprochement avec le bulletin disponible.
   */
  const habEnd=addD(DB.per.start,DB.per.nb*14-1);
  const habMois=habEnd.slice(0,7);
  const habBul=(DB.bulletins||[]).find(b=>b && b.mois===habMois);
  let habRef='';
  if(habBul && Number.isFinite(Number(habBul.habH))){
    const habBulMin=Math.round(Number(habBul.habH)*60);   // bulletin : heures décimales -> minutes
    const habT=Number(habBul.habT)||0;
    const habM=Number(habBul.habM)||0;
    const habCalcMin=Math.round(Number(G.hab)||0);        // G.hab est DÉJÀ en minutes (jours travaillés × min/jour)
    const habDiffMin=habCalcMin-habBulMin;
    const habOk=Math.abs(habDiffMin)<=1;
    const calcTxt=` · MesHeures : <b>${F(habCalcMin)}</b> (${G.trav} j × ${S.hab} min)`
      +(habOk?'':` · écart <b>${habDiffMin>0?'+':'-'}${F(Math.abs(habDiffMin))}</b>`);
    habRef=`<tr><td colspan="4" style="padding:10px 8px">
      <div class="al ${habOk?'k':'w'}">
        👕 <b>Habillage / déshabillage — bulletin ${habMois}</b><br>
        Bulletin : <b>${F(habBulMin)}</b>${habT>0?` · taux <b>${habT.toFixed(4)} €/h</b>`:''}${habM>0?` · montant <b>${EUR(habM)}</b>`:''}
        ${calcTxt}
        ${habOk?' · ✅ conforme au bulletin':' · ⚠️ écart à rapprocher'}
      </div>
    </td></tr>`;
  }
  $('pBrut').innerHTML='<tr><th>Élément</th><th class="n">Qté</th><th class="n">Taux</th><th class="n">Montant</th></tr>'
    +L.map(x=>`<tr><td>${esc(x[0])}</td><td class="n">${x[1]}</td><td class="n mut">${x[2]}</td><td class="n">${EUR(x[3])}</td></tr>`).join('')
    +habRef
    +`<tr class="t"><td>Brut soumis à cotisations</td><td colspan="2"></td><td class="n">${EUR(tot)}</td></tr>`
    +`<tr><td>Net estimé (brut × ${S.net})</td><td colspan="2" class="n mut"></td><td class="n">${EUR(netSal)}</td></tr>`
    +`<tr><td>+ IR extérieur — part exonérée (${G.ir} repas)</td><td colspan="2" class="n mut">${S.irT} €/repas</td><td class="n">+ ${EUR(panIRExon)}</td></tr>`
    +`<tr><td>+ IRU intérieur (${G.iru} repas)</td><td colspan="2" class="n mut">${S.iru} €/repas</td><td class="n">+ ${EUR(panIRU)}</td></tr>`
    +`<tr class="t"><td>Total versé estimé</td><td colspan="2"></td><td class="n">${EUR(netEst)}</td></tr>`;
  /*
   * V36 RC — distinction stricte entre donnée absente et zéro.
   * Une absence de référence employeur ne signifie pas « aucune heure payée ».
   * Sans p25/p50, le RC exact de la période reste inconnu.
   */
  const hasP25=B.p25!=null && Number.isFinite(Number(B.p25));
  const hasP50=B.p50!=null && Number.isFinite(Number(B.p50));
  const hasOld=B.rcOld!=null && Number.isFinite(Number(B.rcOld));
  const hasRcRef=B.rcAcq!=null && Number.isFinite(Number(B.rcAcq));
  // V36 FINAL RC — séparation stricte calcul local / référence employeur.
  // ROMI1 n'est utilisé ici que lorsqu'il correspond EXACTEMENT à la période Paie.
  const periodEnd=addD(st,nb*14-1);

  const romiExact=(window.MH_ROMI_SOURCE && typeof window.MH_ROMI_SOURCE.list==='function'
    ? window.MH_ROMI_SOURCE.list() : []).find(r=>{
    return r &&
      String(r.periodStart||'')===String(st) &&
      String(r.periodEnd||'')===String(periodEnd);
  })||null;

  const hs25Romi=romiExact && Number.isFinite(Number(romiExact.hs125PaidH))
    ? Number(romiExact.hs125PaidH) : null;
  const hs50Romi=romiExact && Number.isFinite(Number(romiExact.hs150PaidH))
    ? Number(romiExact.hs150PaidH) : null;

  const rcAcqRomi=romiExact && Number.isFinite(Number(romiExact.rcAcquiredH))
    ? Number(romiExact.rcAcquiredH) : null;
  const rcOldRomi=romiExact && Number.isFinite(Number(romiExact.rcPreviousH))
    ? Number(romiExact.rcPreviousH) : null;
  const rcSoldeRomi=romiExact && Number.isFinite(Number(romiExact.rcBalanceH))
    ? Number(romiExact.rcBalanceH) : null;

  const hs25Payees=B.p25!=null ? Number(B.p25) : hs25Romi;
  const hs50Payees=B.p50!=null ? Number(B.p50) : hs50Romi;

  const hs25Calculees=Number(G.h25)/60;
  const hs50Calculees=Number(G.h50)/60;

  const hs25NonPayees=hs25Payees==null
    ? null
    : Math.max(hs25Calculees-hs25Payees,0);

  const hs50NonPayees=hs50Payees==null
    ? null
    : Math.max(hs50Calculees-hs50Payees,0);

  // Équivalence purement théorique des HS non payées.
  let equivTheorique=null;
  if(hs25NonPayees!==null && hs50NonPayees!==null){
    equivTheorique=hs25NonPayees*1.25+hs50NonPayees*1.50;
  }

  // Référence réelle employeur.
  const rcBulletin= B.rcAcq!=null
    ? Number(B.rcAcq)
    : rcAcqRomi;

  const rcAnterieur= B.rcOld!=null
    ? Number(B.rcOld)
    : rcOldRomi;

  // Si ROMI1 donne directement le solde cumulé, c'est cette valeur
  // qui fait foi : aucun recalcul d'arrondi.
  const soldeRCReel=
    rcSoldeRomi!==null
      ? rcSoldeRomi
      : (rcAnterieur!==null && rcBulletin!==null
          ? rcAnterieur+rcBulletin
          : null);

  const ecartRC=
    equivTheorique!==null && rcBulletin!==null
      ? equivTheorique-rcBulletin
      : null;

  const sourceEmployeur=romiExact
    ? 'ROMI1'
    : (B.rcAcq!=null || B.rcOld!=null || B.p25!=null || B.p50!=null
        ? 'saisie bulletin'
        : null);

  // Affichage des références ROMI1 dans les champs si la période correspond.
  if(romiExact){
    if(B.p25==null && hs25Romi!=null) $('pP25').value=hs25Romi;
    if(B.p50==null && hs50Romi!=null) $('pP50').value=hs50Romi;
    if(B.rcOld==null && rcOldRomi!=null) $('pRC').value=rcOldRomi;
    if(B.rcAcq==null && rcAcqRomi!=null) $('pRCA').value=rcAcqRomi;
  }

  const hFr=v=>Number(v).toFixed(2).replace('.',',');   // V37.0-H : heures décimales à la française (affichage seul)
  $('pRcOut').innerHTML=`<table>
<tr><th>Type</th><th class="n">HS calculées MesHeures</th><th class="n">HS payées (employeur)</th><th class="n">Non payées</th><th class="n">RC théorique MesHeures</th></tr>
<tr><td>HS 25 %</td><td class="n">${hFr(hs25Calculees)}</td><td class="n">${hs25Payees!==null?hFr(hs25Payees):'non renseigné'}</td><td class="n">${hs25NonPayees!==null?hFr(hs25NonPayees):'—'}</td><td class="n">${hs25NonPayees!==null?hFr(hs25NonPayees*1.25):'—'}</td></tr>
<tr><td>HS 50 %</td><td class="n">${hFr(hs50Calculees)}</td><td class="n">${hs50Payees!==null?hFr(hs50Payees):'non renseigné'}</td><td class="n">${hs50NonPayees!==null?hFr(hs50NonPayees):'—'}</td><td class="n">${hs50NonPayees!==null?hFr(hs50NonPayees*1.50):'—'}</td></tr>
<tr class="t"><td>RC théorique MesHeures (calcul interne)</td><td colspan="3"></td><td class="n">${equivTheorique!==null?hFr(equivTheorique)+' h':'—'}</td></tr>
<tr class="t"><td>RC employeur (acquis)</td><td colspan="3"></td><td class="n">${rcBulletin!==null?hFr(rcBulletin)+' h':'non renseigné'}</td></tr>
<tr class="t"><td>Solde RC employeur</td><td colspan="3"></td><td class="n">${soldeRCReel!==null?hFr(soldeRCReel)+' h':'non renseigné'}</td></tr>
</table>
${ecartRC!==null?`<div class="al ${Math.abs(ecartRC)<0.01?'k':'i'}" style="margin-top:9px">
📊 Écart entre le RC théorique MesHeures et le RC employeur : <b>${hFr(ecartRC)} h</b>. Écart constaté, cause non déterminée.
</div>`:''}
<div class="al i" style="margin-top:9px">
📌 <b>Source employeur :</b> ${sourceEmployeur||'non renseignée'}.
La valeur théorique MesHeures ne constitue pas le solde officiel de repos compensateur.
</div>
${rcBulletin===null?`<div class="al w" style="margin-top:7px">
⚠️ RC employeur non renseigné — solde réel indéterminable.
</div>`:''}`;

  /* V37.0-H : comparaison TTE MesHeures (calcul interne) / TTE inscrit sur le bulletin (employeur), par semaine.
     Cellule vide = « non renseigné », jamais 0. Semaine sans aucune journée saisie = « non comparable ».
     Saisie libre HH:MM (une semaine dépasse souvent 24 h, ce que le champ « heure » n'acceptait pas). */
  const WEEK_ST={ok:['🟢','Concordant'],warn:['🟠','Écart à vérifier'],na:['⚪','Non renseigné'],nc:['⚫','Non comparable']};
  let c='<tr><th>Semaine</th><th class="n">TTE MesHeures</th><th class="n">TTE bulletin</th><th class="n">Écart</th><th>Statut</th></tr>';
  Q.forEach(o=>o.w.forEach(s=>{
    const v=String(DB.cmp[s.start]||''),pv=P(v.replace(/^(\d{1,2})\s*h\s*(\d{2})$/i,'$1:$2')),saisie=[0,1,2,3,4,5,6].some(i=>DB.days[addD(s.start,i)]);
    const e=pv==null?null:pv-s.tte,st=!saisie?'nc':pv==null?'na':e===0?'ok':'warn';
    c+=`<tr data-week="${s.start}" data-statut="${st}"><td>${short(s.start)}</td><td class="n">${saisie?F(s.tte):'—'}</td>
<td class="n"><input type="text" inputmode="numeric" placeholder="HH:MM" value="${esc(v).replace(/"/g,'&quot;')}" onchange="DB.cmp['${s.start}']=this.value.trim();save();mhRefresh('pay-field')" style="width:84px"></td>
<td class="n ${st==='ok'?'ok':st==='warn'?'bad':''}">${e===null?'—':e===0?'✓':(e>0?'+':'−')+F(Math.abs(e))}</td><td>${WEEK_ST[st][0]} ${WEEK_ST[st][1]}</td></tr>`;
  }));
  $('pCmp').innerHTML=c;
}

/* V40.7.0 : les journées travaillées hors des périodes enregistrées sont complétées à l'affichage par les périodes de paie
   terminées (ou la quatorzaine seule si le relevé chevauche une période enregistrée ou n'est pas fini). Rien n'est écrit. */
function mhPeriodesAudit(){
  const liste=(DB.periods||[]).slice(),auj=today(),couverts=new Set(),ajouts={};
  const jours=p=>Array.from({length:p.nb*14},(_,i)=>addD(p.start,i));
  liste.forEach(p=>{if(p&&p.start>='2025-01-01'&&mhQuatorzaine.isStart(p.start))jours(p).forEach(k=>couverts.add(k))});
  Object.keys(DB.days||{}).sort().forEach(k=>{const d=DB.days[k];
    if(k<'2025-01-01'||k>=auj||couverts.has(k)||!d||(d.t!=='T'&&d.t!=='NUIT'))return;
    const r=mhQuatorzaine.payPeriod(k);let p={start:r.start,nb:r.nb||2};
    if(r.end>=auj||jours(p).some(x=>couverts.has(x)))p={start:mhQuatorzaine.start(k),nb:1};
    if(addD(p.start,p.nb*14-1)>=auj)return;
    ajouts[p.start]=p;jours(p).forEach(x=>couverts.add(x))});
  const plus=Object.keys(ajouts).sort().map(s=>ajouts[s]);
  return {liste:liste.concat(plus),auto:plus.length};
}
function renderAuditBase(){
  const AUDIT=mhPeriodesAudit();
  if(!AUDIT.liste.length){
    $('aKpi').innerHTML='<div class="audit-empty">Aucune période enregistrée pour le moment.</div>';
    $('aAnn').innerHTML='<tr><td class="mut">Enregistre une période depuis l’écran Paie pour alimenter l’audit.</td></tr>';
    $('aTab').innerHTML='<tr><td class="mut">Aucune période enregistrée.</td></tr>';
    $('aRc').innerHTML='<div class="audit-empty">Le solde RC apparaîtra ici après l’enregistrement d’une période.</div>';
    $('aFer').innerHTML='<div class="al i">Aucun dimanche ou jour férié enregistré dans une période d’audit.</div>';
    $('aAl').innerHTML='<div class="al k">✅ Aucun contrôle d’audit à signaler.</div>';
    return;
  }
  const S=DB.s;
  // Une même période peut avoir été enregistrée plusieurs fois. On ne doit jamais
  // afficher deux fois les mêmes événements dans l'audit. Les périodes qui se
  // chevauchent restent visibles et sont signalées afin de ne supprimer aucune donnée.
  /*
   * V36 RC AUDIT — périmètre et dédoublonnage réel.
   * Le journal de preuves ne doit pas cumuler :
   *  - les périodes antérieures au dossier actuel (2019–2024) ;
   *  - plusieurs périodes qui couvrent les mêmes journées.
   *
   * Une période enregistrée est conservée comme unité de calcul uniquement
   * si elle ne recouvre pas une période déjà retenue. La période la plus
   * ancienne est prioritaire ; les suivantes qui la recouvrent sont ignorées
   * pour les totaux afin d'éviter le double comptage des HS/RC.
   */
  const AUDIT_START='2025-01-01';
  const seenPeriods=new Set(),rawPeriods=[];
  AUDIT.liste.forEach(p=>{
    if(!p||!p.start||p.start<AUDIT_START)return;
    const key=p.start+'|'+p.nb;
    if(!seenPeriods.has(key)){seenPeriods.add(key);rawPeriods.push(p)}
  });
  rawPeriods.sort((a,b)=>a.start.localeCompare(b.start));
  const auditPeriods=[],overlaps=[],misaligned=[];
  rawPeriods.forEach(p=>{
    // V37.0-C : une période qui ne démarre pas sur le calendrier de paie (mhQuatorzaine) a des HS
    // calculées sur un découpage faux : exclue des cumuls et signalée, comme un chevauchement.
    if(!mhQuatorzaine.isStart(p.start)){misaligned.push(p);return}
    const pEnd=addD(p.start,p.nb*14-1);
    const prev=auditPeriods[auditPeriods.length-1];
    if(prev){
      const prevEnd=addD(prev.start,prev.nb*14-1);
      if(p.start<=prevEnd){
        overlaps.push([prev,p]);
        return;
      }
    }
    auditPeriods.push(p);
  });
  let T={tte:0,h25:0,h50:0,acq:0,dec:0,ecart:0,fer:[],dim:[],trav:0,nor:0},AA=[];
  // V36 AUDIT FIX: le TTE reste dédupliqué par jour plus bas.
  // HS25/HS50/RC ne doivent pas être additionnés une seconde fois
  // lorsqu'une période enregistrée chevauche une période déjà traitée.
  let auditLastKeptEnd=null;
  // V36 AUDIT FIX: TTE must be counted once per calendar day.
  // DB.periods contains quatorzaine records; summing G.tte blindly can
  // double-count a day when periods overlap or are re-registered with
  // different spans. HS remain period-based below.
  const auditSeenDays=new Set();
  const auditUniqueTteByYear={};
  function auditAddUniqueDays(start,nb){
    for(let i=0;i<nb*14;i++){
      const k=addD(start,i);
      if(auditSeenDays.has(k))continue;
      auditSeenDays.add(k);
      const r=cd(k);
      const d=gd(k);
      if(!d || (d.t!=='T' && d.t!=='NUIT'))continue;
      const t=Number(r?.tte)||0;
      const y=k.slice(0,4);
      if(!auditUniqueTteByYear[y])auditUniqueTteByYear[y]=0;
      auditUniqueTteByYear[y]+=t;
    }
  }

  /*
   * V36 RC AUDIT V2 — référence employeur et inconnues.
   * Une cellule vide ne signifie PAS « 0 h payée ».
   * Si les heures payées HS25/HS50 ne sont pas connues, le RC exact
   * ne peut pas être déduit de MesHeures et la période est exclue
   * du cumul RC exact (pour éviter de recréer artificiellement 604,44 h).
   *
   * Priorité : saisie DB.bul, puis relevé ROMI1 enregistré sur la même
   * date de début.
   */
  function auditBulletin(start){
    const B=(DB.bul&&DB.bul[start])||{};   /* V37.0-H : lecture sans création */
    const R=DB.romi&&DB.romi[start]||null;
    return {
      ...B,
      p25:B.p25!=null?B.p25:(R&&R.hs125PayeesH!=null?R.hs125PayeesH:null),
      p50:B.p50!=null?B.p50:(R&&R.hs150PayeesH!=null?R.hs150PayeesH:null),
      rcAcq:B.rcAcq!=null?B.rcAcq:(R&&R.rcAcquis!=null?R.rcAcquis:null),
      source:R&&B.p25==null&&B.p50==null?'ROMI1':'bulletin'
    };
  }

  let h='<tr><th>Période</th><th class="n">TTE</th><th class="n">HS25</th><th class="n">HS50</th><th class="n">RC<br>exact</th><th class="n">RC<br>bull.</th><th class="n">Écart</th></tr>';
  const byYear={};
  /* V37.0-B — affichage mobile : les quatorzaines anciennes restent dans le tableau (et dans le TOTAL)
     mais sont repliées ; un bouton les affiche. Aucun calcul n'est modifié. */
  const AUDIT_VISIBLE=8,auditHidden=Math.max(0,auditPeriods.length-AUDIT_VISIBLE);
  if(auditHidden)h+=`<tr class="mh-old-toggle"><td colspan="7"><button type="button" class="g" onclick="this.closest('table').classList.toggle('mh-show-old');this.textContent=this.closest('table').classList.contains('mh-show-old')?'▾ Masquer les ${auditHidden} périodes antérieures':'▸ Afficher les ${auditHidden} périodes antérieures'">▸ Afficher les ${auditHidden} périodes antérieures</button></td></tr>`;
  auditPeriods.forEach((p,auditIdx)=>{
    auditAddUniqueDays(p.start,p.nb);
    const{G,AL}=calcPer(p.start,p.nb),B=auditBulletin(p.start);
    const hasPayRef=B.p25!=null&&B.p50!=null;
    const d25=hasPayRef?Math.max(G.h25/60-B.p25,0):null;
    const d50=hasPayRef?Math.max(G.h50/60-B.p50,0):null;
    const acq=hasPayRef?Math.floor((d25*1.25+d50*1.5)*100)/100:null;
    const ec=acq!=null&&B.rcAcq!=null?acq-B.rcAcq:null;
    const pEnd=addD(p.start,p.nb*14-1);
    const auditIsOverlap=auditLastKeptEnd!==null && p.start<=auditLastKeptEnd;

    // TTE is rebuilt from unique calendar days below; do not add G.tte here.
    // HS25/HS50/RC : une période chevauchante n'est pas additionnée une seconde fois.
    if(!auditIsOverlap){
      T.h25+=G.h25;T.h50+=G.h50;
      if(acq!=null)T.acq+=acq;
      if(B.rcAcq!=null)T.dec+=B.rcAcq;
      T.trav+=G.trav;T.nor+=G.nor;
      if(ec!==null)T.ecart+=ec;
    }else{
      // Le TTE, les jours et les alertes restent gérés par les mécanismes
      // existants de déduplication/contrôle ci-dessous.
      T.trav+=G.trav;T.nor+=G.nor;
    }
    G.ferJ.forEach(k=>T.fer.push(k));
    G.dimJ?.forEach(k=>T.dim.push(k));
    AL.forEach(a=>AA.push(a));
    const y=p.start.slice(0,4);
    if(!byYear[y])byYear[y]={tte:0,h25:0,h50:0,trav:0,nor:0};
    byYear[y].tte=auditUniqueTteByYear[y]||0;
    if(!auditIsOverlap){
      byYear[y].h25+=G.h25;byYear[y].h50+=G.h50;
    }
    byYear[y].trav+=G.trav;byYear[y].nor+=G.nor;
    auditLastKeptEnd=(auditLastKeptEnd===null||pEnd>auditLastKeptEnd)?pEnd:auditLastKeptEnd;
    h+=`<tr${auditIdx<auditHidden?' class="mh-old"':''}><td><a href="#" onclick="DB.per={start:'${p.start}',nb:${p.nb}};save();tab('paie');return false" style="color:var(--blue)">${short(p.start)}→${short(addD(p.start,p.nb*14-1))}</a></td>
<td class="n">${F(G.tte)}</td><td class="n">${C2(G.h25)}</td><td class="n">${C2(G.h50)}</td>
<td class="n">${acq!=null?acq.toFixed(2):'—'}</td><td class="n">${B.rcAcq!=null?B.rcAcq.toFixed(2):'—'}</td>
<td class="n ${ec===null?'':Math.abs(ec)<0.1?'ok':'bad'}">${ec===null?'—':Math.abs(ec)<0.1?'✓':ec.toFixed(2)}</td></tr>`;
  });
  T.tte=Object.values(auditUniqueTteByYear).reduce((a,b)=>a+b,0);
  h+=`<tr class="t"><td>TOTAL</td><td class="n">${F(T.tte)}</td><td class="n">${C2(T.h25)}</td><td class="n">${C2(T.h50)}</td><td class="n">${T.acq.toFixed(2)}</td><td class="n">${T.dec.toFixed(2)}</td><td class="n ${Math.abs(T.ecart)<0.1?'ok':'bad'}">${T.ecart.toFixed(2)}</td></tr>`;
  $('aTab').innerHTML=h;
  $('aKpi').innerHTML=[
    ['Périodes',auditPeriods.length],['Jours travaillés',T.trav],
    ['TTE total',F(T.tte)],['HS 25 %',C2(T.h25)],['HS 50 %',C2(T.h50)],
    ['Équiv. RC majoré',T.acq.toFixed(2)+' h'],
    ['Valeur RC théorique',EUR(T.acq*S.taux)],
    ['Écart bulletins',EUR(Math.abs(T.ecart)*S.taux),Math.abs(T.ecart)>0.5?'bad':'']
  ].map(x=>`<div class="kpi ${x[2]||''}"><b>${x[1]}</b><span>${x[0]}</span></div>`).join('');
  let ay='<tr><th>Année</th><th class="n">Jours</th><th class="n">TTE</th><th class="n">HS 25%</th><th class="n">HS 50%</th><th class="n">Brut estimé</th></tr>';
  Object.entries(byYear).sort().forEach(([y,v])=>{
    const brt=v.nor/60*S.taux+(v.h25/60*S.taux*1.25)+(v.h50/60*S.taux*1.5);
    ay+=`<tr><td><b>${y}</b></td><td class="n">${v.trav}</td><td class="n">${F(v.tte)}</td><td class="n">${C2(v.h25)}</td><td class="n">${C2(v.h50)}</td><td class="n">${EUR(brt)}</td></tr>`;
  });
  $('aAnn').innerHTML=ay;
  const uniqueFer=[...new Set(T.fer)].sort();
  const uniqueDim=[...new Set(T.dim)].sort();
  const uniqueAlerts=[];const seenAlerts=new Set();
  AA.forEach(a=>{const key=a.k+'|'+a.lvl+'|'+a.m;if(!seenAlerts.has(key)){seenAlerts.add(key);uniqueAlerts.push(a)}});
  const overlapNote=(overlaps.length
    ?`<div class="al w audit-overlap">⚠️ ${overlaps.length} période${overlaps.length>1?'s':''} chevauchante${overlaps.length>1?'s':''} ignorée${overlaps.length>1?'s':''} du cumul : les mêmes journées ne sont comptées qu’une seule fois.</div>`
    :'')+(misaligned.length
    ?`<div class="al w audit-overlap">⚠️ ${misaligned.length} période${misaligned.length>1?'s':''} enregistrée${misaligned.length>1?'s':''} hors calendrier des quatorzaines (ancre 19/05/2025) ignorée${misaligned.length>1?'s':''} du cumul : ${misaligned.map(p=>short(p.start)+' (décalage '+mhQuatorzaine.offset(p.start)+' j)').join(', ')}.</div>`
    :'');
  $('aFer').innerHTML=overlapNote+(uniqueFer.length?uniqueFer.map(k=>{const r=cd(k);
    return `<div class="al w">☀️ <b>${shortY(k)}</b> — ${F(r.tte)} → maj. 100% = <b>${EUR(r.tte/60*S.taux)}</b></div>`}).join('')
    +`<div class="al i">Total fériés : <b>${EUR(uniqueFer.reduce((a,k)=>a+cd(k).tte/60*S.taux,0))}</b></div>`
    :'<div class="al k">✅ Aucun férié travaillé</div>')
    +(uniqueDim.length?uniqueDim.map(k=>`<div class="al w">🔵 <b>${shortY(k)}</b> dimanche travaillé</div>`).join(''):'');
  const rcSol=T.acq-T.dec;
  const barPct=Math.min(100,rcSol/S.rcAlerte*100);
  $('aRc').innerHTML=`<div class="kpis">
<div class="kpi"><b>${T.acq.toFixed(2)} h</b><span>RC théorique généré total</span></div>
<div class="kpi"><b>${T.dec.toFixed(2)} h</b><span>RC bulletin référencé</span></div>
<div class="kpi ${rcSol>S.rcAlerte?'bad':rcSol>S.rcAlerte*0.6?'warn':''}"><b>${rcSol.toFixed(2)} h</b><span>Solde RC théorique</span></div>
<div class="kpi ${rcSol>S.rcAlerte?'bad':''}"><b>${EUR(rcSol*S.taux)}</b><span>Valeur RC théorique</span></div>
</div>
<div class="${rcSol>S.rcAlerte?'bar bad':'bar warn'}" style="margin-top:9px"><i style="width:${barPct.toFixed(1)}%"></i></div>
${rcSol>S.rcAlerte?`<div class="al b" style="margin-top:6px">🚨 Solde RC théorique élevé (${rcSol.toFixed(1)}h / seuil ${S.rcAlerte}h) — risque de perdre des heures !</div>`:''}`;
  /* V37.6.0-F : anomalies vues (MHVu) hors liste et hors compte, consultables dans « Vues, rien à traiter » */
  const _VU=window.MHVu,_al=_VU?_VU.partager(uniqueAlerts):{actives:uniqueAlerts,vues:[]},actives=_al.actives;
  const crit=actives.filter(a=>a.lvl==='b'),shown=(crit.length?crit:actives);
  /* V37.7-J : « Tout vu » pour toutes les anomalies actives de l'Audit (critiques affichées d'abord, puis les autres), une seule confirmation */
  const _ids=[...new Set(actives.map(a=>_VU?_VU.idAlerte(a):''))].filter(Boolean);
  $('aAl').innerHTML=(_VU&&_ids.length>=2?_VU.boutonTout('audit',_ids.map(id=>({id})),'✓ Tout vu ('+_ids.length+')',{critiques:crit.length>0}):'')+(actives.length
    ?shown.slice(0,50).map(a=>_VU?_VU.ligne(a.lvl,`<b>${shortY(a.k)}</b> — ${esc(a.m)}`,_VU.idAlerte(a)):`<div class="al ${a.lvl}"><b>${shortY(a.k)}</b> — ${esc(a.m)}</div>`).join('')
    +(actives.length>50?`<div class="mut">… et ${actives.length-50} autres anomalies</div>`:'')
    :'<div class="al k">✅ '+(_al.vues.length?'Aucune anomalie à traiter sur les périodes enregistrées':'Aucune anomalie sur les périodes enregistrées')+'</div>')
    +(_VU?_VU.section(_al.vues.map(a=>({id:_VU.idAlerte(a),libelle:shortY(a.k),texte:a.m})),50):''); /* V37.7-K : total réel, 50 lignes affichées */
}

function renderRegBase(){
  for(const g in RG)$(g).innerHTML=RG[g].map(([k,l])=>{
    const ty=['anchor','panDeb','panFin','panSoirDeb','panSoirFin','nuitDeb','nuitFin'].includes(k)?
      (k==='anchor'?'date':'time'):'number';
    // V37.0-C : l'ancre des quatorzaines est fixe (mhQuatorzaine) ; le réglage n'a plus d'effet, il est affiché en lecture seule.
    if(k==='anchor')return `<div><label>${l} (fixe)</label><input type="date" value="${mhQuatorzaine.anchor}" disabled title="Ancre métier des quatorzaines : 19/05/2025"></div>`;
    return `<div><label>${l}</label><input type="${ty}" step="any" value="${DB.s[k]??''}" onchange="DB.s['${k}']=this.type==='number'?parseFloat(this.value)||0:this.value;save();mhRefresh()"></div>`;
  }).join('');
  $('rMin').checked=DB.s.min;
  $('rNom').value=DB.s.nom||'';
  $('rEmb').value=DB.s.emb||'';
  $('rAnc').value=DB.s.anc||0;
  const anc=calcAnc(DB.s.emb||DEF.emb);
  const next=anc.y>=15?'plafond conventionnel atteint (8 %)':`prochain palier : ${anc.nextPct}% à ${anc.nextYears} ans`;
  $('rAncCalc').innerHTML=`<b>${anc.y} ans ${anc.m} mois</b> → <strong>${anc.pct}%</strong> d'ancienneté CCN · <span>${next}</span>`;
  $('rBk').innerHTML=DB.exp?'Dernier export : <b>'+DB.exp+'</b>':'<span style="color:var(--warn)">⚠️ Aucune sauvegarde</span>';
}

function renderAll(){
  if(curTab==='home')renderHome();
  if(curTab==='jour')renderDay();
  if(curTab==='mois')renderMonth();
  if(curTab==='paie')renderPay();
  if(curTab==='audit')renderAudit();
  if(curTab==='bul')renderBulHist();
  if(curTab==='romi')renderRomiTab();
  if(curTab==='reg')renderReg();
  renderBadge();
}
/* V37.6.0-F : pastille d'en-tête (alertes critiques des périodes enregistrées, sans les anomalies vues). Extraite de renderAll :
   depuis V30, renderAll est remplacé par l'ordonnanceur et la pastille n'était calculée qu'une fois, au démarrage. */
function renderBadge(){
  let tot=0;
  DB.periods.forEach(p=>{const{AL}=calcPer(p.start,p.nb);tot+=AL.filter(a=>a.lvl==='b'&&!(window.MHVu&&window.MHVu.vuAlerte(a))).length});
  const badge=$('hBadge');
  if(tot>0){badge.style.display='';badge.textContent=tot}else badge.style.display='none';
  $('t-audit')?.querySelector('.tb')?.remove();
  if(tot>0){const auditTab=$('t-audit');if(auditTab){const sp=document.createElement('span');sp.className='tb';sp.textContent=tot;auditTab.appendChild(sp)}}
}

function wipe(){
  return mhDemanderPuis({titre:'Effacer toutes les données locales ?',message:'Cette action supprime les journées, bulletins, relevés, constats et réglages enregistrés sur cet appareil.',action:'Effacer tout',danger:true},
    '⚠️ Effacer toutes les données locales MesHeures ?\n\nCette action supprime les journées, bulletins, relevés, constats et réglages enregistrés sur cet appareil.',()=>{
      try{localStorage.removeItem(LS)}catch(e){}
      DB={s:{...DEF},days:{},cmp:{},periods:[],bul:{},bulletins:[],romi:{},per:{start:DEF.anchor,nb:1},exp:null};
      curDate=today();curMonth=curDate.slice(0,7);curTab='home';_undo=null;
      save();tab('home');
      mhInformer('Données effacées','✅ Données locales effacées.');});
}

function copySum(){
  const{Q,G}=calcPer(DB.per.start,DB.per.nb);
  let t='MesHeures — Résumé\n';
  t+='Période : '+short(DB.per.start)+' → '+short(addD(DB.per.start,DB.per.nb*14-1))+'\n\n';
  Q.forEach((o,i)=>{
    o.w.forEach((s,j)=>t+='Sem. '+(j+1)+' ('+short(s.start)+') : Amp '+F(s.amp)+' · TTE '+F(s.tte)+'\n');
    t+='→ Q'+(i+1)+' : TTE '+F(o.seuil)+' | HS 25% '+F(o.h25)+' · HS 50% '+F(o.h50)+'\n\n';
  });
  t+='TOTAL : TTE '+F(G.tte)+' · Amp '+F(G.amp)+' · '+G.trav+' j · '+(G.ir+G.iru)+' paniers · IDAJ '+C2(G.idaj)+'h';
  navigator.clipboard.writeText(t).then(()=>alert('✅ Résumé copié !'),()=>prompt('Copie :',t));
}

