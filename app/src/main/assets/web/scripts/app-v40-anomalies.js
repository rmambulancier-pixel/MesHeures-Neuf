/*
 * MesHeures V40 · E3 : anomalies employeur, détectées seules, relevé par relevé.
 *
 * Quatre détecteurs, calibrés sur les relevés ROMI1 et bulletins réels d'août à novembre 2026 :
 *  1. journées travaillées absentes du relevé employeur (samedis retirés…) ;
 *  2. heures supplémentaires converties en repos compensateur : conversion régulière en apparence (repos équivalent,
 *     majorations créditées, base à vérifier) ou irrégulière (repos crédité insuffisant, HS ni payées ni converties,
 *     HS payées au relevé mais absentes du bulletin) ;
 *  3. jour férié travaillé enregistré en repos, ou non majoré, et sa rectification éventuelle ;
 *  4. écarts de TTE et d'HS entre MesHeures et la référence employeur (ROMI1, bulletin).
 *
 * Sources lues, jamais modifiées : journées (DB.days, moteur cd/calcPer), relevés ROMI1 (MH_ROMI), décomptes
 * journaliers (MHRomiJournalier), conversions (MHConversionsRC), bulletins (DB.bulletins).
 * Seule écriture : l'historique des versions des relevés ROMI1 (mh40_romi_versions), pour garder la trace d'un relevé
 * rectifié par l'employeur (un nouvel import remplace l'ancien dans MH_ROMI).
 *
 * Chaque constat est un écart chiffré et sourcé, avec son degré de certitude (constaté, possible, non localisé) ; jamais une
 * créance établie. Montants : estimations brutes au taux horaire, hors ancienneté et cotisations.
 */
(function(root){
  'use strict';
  const V='1.0.0',CLE_VERSIONS='mh40_romi_versions',CLE_SIGNALES='mh40_anomalies_signalees';
  const TOL=15;   /* minutes : tolérance d'arrondi des relevés (centièmes d'heure) */
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const isoDay=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''));
  const num=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(Number(v));
  const p2=n=>String(n).padStart(2,'0');
  const dFr=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'—';
  const dC=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7):'—';
  const hm=m=>num(m)?(Number(m)<0?'−':'')+Math.floor(Math.abs(Math.round(m))/60)+'h'+p2(Math.abs(Math.round(m))%60):'—';
  const hmS=m=>num(m)?(m>0?'+':'')+hm(m):'—';
  const hhmm=m=>m==null?'?':p2(Math.floor(m/60))+':'+p2(m%60);
  const hD=h=>num(h)?String(Math.round(h*100)/100).replace('.',',')+' h':'—';
  const eur=n=>{if(!num(n))return '—';const v=Number(n),s=Math.abs(v).toFixed(2).split('.');return (v<0?'−':'')+s[0].replace(/\B(?=(\d{3})+(?!\d))/g,' ')+','+s[1]+' €'};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const JOURS=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
  const dow=k=>new Date(k+'T12:00:00').getDay();
  const r2=x=>Math.round(x*100)/100;
  const empreinte=o=>safe(()=>root.MHPreuves.sha256(root.MHPreuves.canon(o)),JSON.stringify(o));
  const taux=b=>num(b&&b.taux)?Number(b.taux):safe(()=>Number(DB.s.taux),0)||0;
  const coefNet=()=>safe(()=>Number(DB.s.net),0)||null;

  /* ---------- versions des relevés ROMI1 (un réimport remplace l'ancien : on garde la trace) ---------- */
  function lireVersions(){return safe(()=>JSON.parse(localStorage.getItem(CLE_VERSIONS)||'{}'),{})||{}}
  function capturer(){
    const V0=lireVersions();let change=false;const cles=[];
    safe(()=>root.MH_ROMI.list(),[]).forEach(d=>{
      if(!d||!isoDay(d.periodStart)||!isoDay(d.periodEnd))return;
      const cle=d.periodStart+'_'+d.periodEnd,h=empreinte(d),l=V0[cle]=V0[cle]||[];
      if(!l.length||l[l.length-1].h!==h){l.push({vu:new Date().toISOString(),h,data:JSON.parse(JSON.stringify(d))});V0[cle]=l.slice(-10);change=true;cles.push(cle)}
    });
    if(change)safe(()=>localStorage.setItem(CLE_VERSIONS,JSON.stringify(V0)));
    return cles;
  }

  /* ---------- MesHeures ---------- */
  function travailles(a,b){
    const out=[],days=safe(()=>DB.days,{})||{};
    for(let k=a;k<=b;k=addD(k,1)){const d=days[k];if(!d||!(d.t==='T'||d.t==='NUIT'))continue;const r=cd(k);
      if((r.tte||0)>0)out.push({date:k,tte:r.tte,seuil:r.seuil,ferie:safe(()=>isFerie(k),false)||!!d.fer,dow:dow(k),deb:d.deb,fin:d.fin})}
    return out;
  }
  /* retrait de journées d'une période (quatorzaines entières) : effet sur heures normales et HS, règle du moteur */
  function impactRetrait(debut,nb,keys){
    const S=safe(()=>DB.s,{})||{},N=(Number(S.base)||35)*120,PL=(Number(S.pl)||16)*60,set=new Set(keys);
    const res={nor:0,h25:0,h50:0};
    safe(()=>calcPer(debut,nb).Q,[]).forEach(q=>{
      let moins=0;for(let i=0;i<14;i++){const k=addD(q.start,i);if(set.has(k))moins+=cd(k).seuil||0}
      if(!moins)return;
      const s2=q.seuil-moins,nor2=Math.min(s2,N),h25b=Math.min(Math.max(s2-N,0),PL),h50b=Math.max(s2-N-PL,0);
      res.nor+=q.nor-nor2;res.h25+=q.h25-h25b;res.h50+=q.h50-h50b;
    });
    return res;
  }
  const valeur=(x,T)=>r2((x.nor||0)/60*T+(x.h25||0)/60*T*1.25+(x.h50||0)/60*T*1.5);

  /* heures de majoration férié d'un bulletin : champ lu (V39.9.0) ; bulletin plus ancien : texte lu conservé (_ocrDebug) ;
     sinon undefined (non vérifiable). null : bulletin lu, ligne absente. */
  function ferieBulletin(b){
    if(!b)return undefined;
    if(num(b.ferieH))return Number(b.ferieH);
    const L=Array.isArray(b._ocrDebug)?b._ocrDebug.map(x=>String(x&&x.text||'')):typeof b.texte==='string'?b.texte.split(/\n/):null;
    if(L&&L.length){for(const t of L){const n=t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
        const m=n.match(/majoration (?:des )?heures (?:de )?jours? ferie\D*?(\d{1,3}[.,]\d{2})/);if(m)return Number(m[1].replace(',','.'))}
      return null}
    return 'ferieH' in b?null:undefined;
  }
  /* ---------- relevés employeur ---------- */
  function decomptes(){return safe(()=>Object.values(root.MHRomiJournalier.stock.tous()),[]).filter(d=>d&&isoDay(d.debut)&&isoDay(d.fin)&&Array.isArray(d.jours))}
  function releves(){
    const out={};
    safe(()=>root.MH_ROMI.list(),[]).forEach(d=>{if(!d||!isoDay(d.periodStart)||!isoDay(d.periodEnd))return;
      out[d.periodStart+'_'+d.periodEnd]={debut:d.periodStart,fin:d.periodEnd,cloture:d,decompte:null}});
    decomptes().forEach(d=>{const k=d.debut+'_'+d.fin;(out[k]=out[k]||{debut:d.debut,fin:d.fin,cloture:null,decompte:null}).decompte=d});
    /* détail lu dans le relevé de clôture (complet ou partiel) quand aucun décompte n'existe pour la période */
    Object.values(details()).forEach(d=>{const k=d.debut+'_'+d.fin;if(out[k]&&!out[k].decompte)out[k].decompte={...d,partiel:!d.ok,source:'cloture'}});
    return Object.values(out).sort((a,b)=>a.debut.localeCompare(b.debut));
  }
  /* lignes du décompte d'une date ; présent = une activité avec du temps (habillage seul exclu) */
  function lignesJour(dec,k){return dec?dec.jours.filter(j=>j.date===k):null}
  const ACTIF=l=>l.act!=='HA'&&l.act!=='H3'&&((l.tte||0)>0||(l.amp||0)>0);
  const vide=l=>!l.act||(l.act==='H3'&&l.deb==null&&l.fin==null&&!l.tte&&!l.amp);   /* ligne sans code ni horaire (une case vide peut être lue H3) */
  const codes=L=>[...new Set((L||[]).filter(l=>l.act!=='HA').map(l=>vide(l)?'ligne vide':l.act))].join(', ')||'aucune ligne';


  /* ---------- 1 et 3 : journées absentes, fériés ---------- */
  function absences(R,W){
    const dec=R.decompte,cl=R.cloture;
    if(dec){
      /* une date sans aucune ligne lue n'est absente que si la lecture est complète (totaux contrôlés) */
      const X=W.map(j=>({...j,lignes:lignesJour(dec,j.date)}));
      const A=X.filter(j=>(j.lignes.length||!dec.partiel)&&!j.lignes.some(ACTIF)),nonLus=X.filter(j=>!j.lignes.length&&dec.partiel).map(j=>j.date);
      return {certitude:'constaté',jours:A.map(j=>({...j,code:j.lignes.length?codes(j.lignes):'aucune ligne'})),nonLus,
        source:(dec.source==='cloture'?'tableau jour par jour du relevé ROMI1 du ':'décompte journalier ROMI1 du ')+dFr(R.debut)+' au '+dFr(R.fin)+(dec.partiel?' (lecture partielle : seules les lignes lues comptent)':'')};
    }
    if(!cl||!num(cl.presenceDays)||!num(cl.ttePeriodH))return null;
    const g=W.length-Number(cl.presenceDays),gT=W.reduce((s,j)=>s+j.tte,0)-Math.round(Number(cl.ttePeriodH)*60);
    const base={ecartJours:g,ecartTte:gT,source:'relevé ROMI1 du '+dFr(R.debut)+' au '+dFr(R.fin)+' : '+cl.presenceDays+' jours de présence, TTE '+hD(cl.ttePeriodH)+' ; MesHeures : '+W.length+' jours, TTE '+hm(W.reduce((s,j)=>s+j.tte,0))};
    if(g<1||gT<=TOL)return {...base,certitude:null,jours:[]};
    /* totaux seuls : écart chiffré, journées non désignées. Calibrage sur le relevé réel de septembre 2026 : deux mercredis
       expliquaient l'écart à la minute près, alors que le tableau du relevé montre deux samedis vides ; aucune déduction
       de dates à partir des totaux. */
    return {...base,certitude:'non localisé',jours:[]};
  }

  /* ---------- détection d'un relevé ---------- */
  function analyserReleve(R){
    const out=[],W=travailles(R.debut,R.fin),nbJ=nDays(R.debut,R.fin)+1,nb=nbJ%14===0?nbJ/14:0;
    const aligne=nb>0&&safe(()=>mhQuatorzaine.isStart(R.debut),false);
    const mois=safe(()=>mhQuatorzaine.payMonth(R.debut),null);
    const bul=safe(()=>(DB.bulletins||[]).find(b=>b&&b.mois===mois),null),T=taux(bul),cl=R.cloture;
    const per=dC(R.debut)+' → '+dC(R.fin),id=t=>t+'|'+R.debut+'_'+R.fin;
    const srcBul=bul?'bulletin de '+mFr(mois):null;

    /* 1. journées travaillées absentes du relevé (les fériés vont au détecteur 3) */
    const ab=absences(R,W);
    const absentsNonFeries=ab&&ab.jours?ab.jours.filter(j=>!j.ferie):[];
    const retires=[];   /* journées travaillées absentes du relevé (fériés compris) : expliquent une part de l'écart */
    if(ab&&absentsNonFeries.length){
      const k=absentsNonFeries.map(j=>j.date),tte=absentsNonFeries.reduce((s,j)=>s+j.tte,0);
      const imp=aligne?impactRetrait(R.debut,nb,k):null;retires.push(...k);
      const parJour=[...new Set(absentsNonFeries.map(j=>j.dow))];
      out.push({type:'jours_absents',id:id('JOURS_ABSENTS'),niveau:'ecart',certitude:ab.certitude,periode:{debut:R.debut,fin:R.fin},jours:k,
        titre:absentsNonFeries.length+' journée'+(absentsNonFeries.length>1?'s':'')+' travaillée'+(absentsNonFeries.length>1?'s':'')+' absente'+(absentsNonFeries.length>1?'s':'')+' du relevé employeur'+(parJour.length===1?' ('+JOURS[parJour[0]]+(absentsNonFeries.length>1?'s':'')+')':''),
        detail:absentsNonFeries.map(j=>dC(j.date)+' '+hm(j.tte)+(j.code?' (relevé : '+j.code+')':'')).join(' · ')+' : '+hm(tte)+' de TTE.'+
          (ab.nonLus&&ab.nonLus.length?' Lignes non lues (non comptées) : '+ab.nonLus.map(dC).join(', ')+'.':'')+
          (imp?' Effet sur la période : '+[imp.nor?hm(imp.nor)+' normales':'',imp.h25?hm(imp.h25)+' HS 25 %':'',imp.h50?hm(imp.h50)+' HS 50 %':''].filter(Boolean).join(', ')+'.':''),
        heures:tte,euros:imp?valeur(imp,T):null,base:imp?'heures retirées valorisées au taux de '+eur(T)+'/h, majorations comprises (moteur MesHeures), hors ancienneté':null,
        sources:[ab.source,'journées MesHeures scellées']});
    }else if(ab&&ab.certitude==='non localisé'){
      out.push({type:'jours_absents',id:id('JOURS_ABSENTS'),niveau:'ecart',certitude:'non localisé',periode:{debut:R.debut,fin:R.fin},jours:[],
        titre:ab.ecartJours+' journée'+(ab.ecartJours>1?'s':'')+' de présence en moins au relevé employeur',
        detail:'Écart de '+hm(ab.ecartTte)+' de TTE. Les journées ne sont pas désignées : il faut le tableau jour par jour du relevé (lu à l’enregistrement d’un relevé de clôture ROMI1).',heures:ab.ecartTte,euros:null,sources:[ab.source]});
    }

    /* 3. jours fériés travaillés */
    const vers=(lireVersions()[R.debut+'_'+R.fin]||[]),utiliseFerie={};
    W.filter(j=>j.ferie).forEach(f=>{
      const L0=R.decompte?lignesJour(R.decompte,f.date):null,L=L0&&(L0.length||!R.decompte.partiel)?L0:null;
      const nonLoc=ab&&ab.certitude==='non localisé';
      /* majoration au bulletin du mois de paie ou des deux suivants (régularisation) */
      const moisMaj=[0,1,2].map(i=>safe(()=>{const d=new Date(mois+'-01T12:00:00');d.setMonth(d.getMonth()+i);return d.getFullYear()+'-'+p2(d.getMonth()+1)},null)).filter(Boolean);
      const bulM=moisMaj.map(m=>safe(()=>(DB.bulletins||[]).find(b=>b&&b.mois===m),null)).filter(Boolean);
      const lus=bulM.map(b=>({b,h:ferieBulletin(b)}));
      const payees=lus.filter(x=>num(x.h)&&x.h>0).map(x=>({mois:x.b.mois,h:Math.max(0,r2(x.h-(utiliseFerie[x.b.mois]||0)))})).filter(x=>x.h>0);
      const inconnus=lus.filter(x=>x.h===undefined).map(x=>x.b.mois),manquants=moisMaj.filter(m=>!bulM.some(b=>b.mois===m));
      const P=Math.round(payees.reduce((x,y)=>x+y.h,0)*60);
      const majTxt=payees.length?'Majoration férié payée : '+payees.map(x=>hD(x.h)+' au bulletin de '+mFr(x.mois)).join(', ')+'.':
        'Aucune majoration férié lue aux bulletins de '+bulM.map(b=>mFr(b.mois)).join(', ')+(manquants.length?' (bulletin'+(manquants.length>1?'s':'')+' de '+manquants.map(mFr).join(', ')+' non importé'+(manquants.length>1?'s':'')+')':'')+'.';
      /* rectification : une version antérieure avec moins de présence et de TTE */
      let rect=null;
      if(vers.length>=2){const a=vers[0].data,z=vers[vers.length-1].data;
        const dp=Number(z.presenceDays)-Number(a.presenceDays),dt=r2(Number(z.ttePeriodH)-Number(a.ttePeriodH));
        if(dp>=1&&dt>0)rect={avant:a,apres:z,vuAvant:vers[0].vu,vuApres:vers[vers.length-1].vu,dp,dt}}
      /* heures du férié : relevé (ligne du jour), sinon écart entre versions, sinon MesHeures */
      const ref=L&&L.some(ACTIF)?{h:L.filter(ACTIF).reduce((s,l)=>s+(l.tte||0),0),src:'relevé employeur'}:rect?{h:Math.round(rect.dt*60),src:'relevé rectifié'}:{h:f.tte,src:'MesHeures'};
      let etat=null;
      if(L){const act=L.filter(ACTIF).map(l=>l.act);
        etat=!act.length?'enregistré en repos ou absent du relevé (codes : '+codes(L)+')':act.includes('J1')?null:'compté comme jour normal (code '+act.join(', ')+'), sans le code férié travaillé'}
      if(!etat&&rect)etat='rectifié';
      else if(!etat&&!L&&nonLoc)etat='peut-être absent du relevé (présence en moins, journées non désignées)';
      if(L&&etat&&etat!=='rectifié'&&!L.some(ACTIF))retires.push(f.date);
      /* majoration due face à la majoration payée : le reste seul est un écart chiffré */
      const reste=P>0?ref.h-P:null;
      payees.forEach(x=>{utiliseFerie[x.mois]=(utiliseFerie[x.mois]||0)+Math.min(x.h,ref.h/60)});
      const saisie=Math.abs(f.tte-(P||ref.h))>TOL?' MesHeures n’a que '+hm(f.tte)+(f.deb?' ('+f.deb+' → '+(f.fin||'?')+')':'')+' ce jour-là pour '+hm(P||ref.h)+' '+(P?'payées':'au relevé')+' : saisie MesHeures à vérifier.':'';
      const relevTxt=(rect?'Version du relevé vue le '+dFr(rect.vuAvant.slice(0,10))+' : '+rect.avant.presenceDays+' jours, '+hD(rect.avant.ttePeriodH)+'. Version vue le '+dFr(rect.vuApres.slice(0,10))+' : '+rect.apres.presenceDays+' jours, '+hD(rect.apres.ttePeriodH)+' (+'+rect.dp+' jour, +'+hD(rect.dt)+'). ':'')+
        (L&&L.filter(l=>l.act!=='HA').length?'Relevé : '+L.filter(l=>l.act!=='HA').map(l=>(vide(l)?'ligne vide':l.act)+(l.deb!=null?' '+hhmm(l.deb)+' → '+hhmm(l.fin):'')+' (TTE '+hm(l.tte||0)+')').join(', ')+'. ':'');
      const src=[L?(R.decompte.source==='cloture'?'tableau jour par jour du relevé ROMI1':'décompte journalier ROMI1'):'relevé ROMI1 du '+dFr(R.debut)+' au '+dFr(R.fin)+(rect?' (deux versions)':''),bulM.length?'bulletins':null,'journées MesHeures'].filter(Boolean);
      const base={type:'ferie',id:id('FERIE|'+f.date),periode:{debut:R.debut,fin:R.fin},jours:[f.date],heures:ref.h,sources:src};
      const titre=t=>'Férié travaillé le '+dFr(f.date)+' : '+t;
      if(P>0&&reste<=TOL){
        /* majoration payée en entier : aucune alerte ; information seulement si le relevé a été rectifié ou si la saisie diffère */
        if(etat||saisie)out.push({...base,niveau:'info',certitude:'constaté',euros:null,
          titre:titre(etat==='rectifié'?'enregistré en repos puis rectifié, majoration payée':etat&&etat!=='rectifié'?etat+', majoration payée':'majoration payée'),
          detail:relevTxt+majTxt+(reste<-TOL?' Majoration payée sur '+hm(P)+' pour '+hm(ref.h)+' ('+ref.src+').':'')+saisie});
        return;
      }
      if(P>0){
        out.push({...base,niveau:'ecart',certitude:'constaté',euros:r2(reste/60*T),
          titre:titre('majoration payée en partie'),detail:relevTxt+majTxt+' Majoration due sur '+hm(ref.h)+' ('+ref.src+'), payée sur '+hm(P)+' : reste '+hm(reste)+'.'+saisie,
          base:'reste de la majoration de 100 % sur '+hm(reste)+' au taux de '+eur(T)+'/h'});
        return;
      }
      if(inconnus.length&&!payees.length){
        out.push({...base,niveau:'info',certitude:'à vérifier',euros:null,titre:titre('majoration à vérifier'),
          detail:relevTxt+'Bulletin'+(inconnus.length>1?'s':'')+' de '+inconnus.map(mFr).join(', ')+' importé'+(inconnus.length>1?'s':'')+' avant la version 39.9.0 sans le texte lu : la ligne de majoration férié ne peut pas être vérifiée. Réimporte ce bulletin.'+saisie});
        return;
      }
      if(!etat&&!bulM.length)return;   /* aucun bulletin des mois concernés : rien à comparer */
      out.push({...base,niveau:'ecart',certitude:L||rect?'constaté':nonLoc?'possible':'constaté',
        titre:titre(etat==='rectifié'?'enregistré en repos puis rectifié, majoration non retrouvée':etat?etat:'majoration non retrouvée'),
        detail:relevTxt+'MesHeures : '+hm(f.tte)+(f.deb?' ('+f.deb+' → '+(f.fin||'?')+')':'')+'. '+majTxt,
        euros:bulM.length?r2(ref.h/60*T):null,base:bulM.length?'majoration de 100 % (« payé double » sur le relevé employeur) sur '+hm(ref.h)+' ('+ref.src+') au taux de '+eur(T)+'/h':null});
    });

    /* 2. HS converties en repos compensateur */
    const C=cl?safe(()=>root.MHConversionsRC.releves().find(x=>x.debut===R.debut&&x.fin===R.fin),null):null;
    if(C){
      const pb=[],eu=[];
      const nt=(t,lab,maj)=>{if(num(t.eligibles)&&num(t.payees)&&num(t.converties)){const r=r2(t.eligibles-t.payees-t.converties);if(r>0.05){pb.push(hD(r)+' de '+lab+' ni payées ni converties');eu.push(r*T*maj)}}};
      nt(C.h125,'HS 125 %',1.25);nt(C.h150,'HS 150 %',1.5);
      if(C.rc&&num(C.rc.ecart)&&C.rc.ecart<-0.05){pb.push('repos crédité '+hD(C.rc.acquis)+' pour '+hD(C.rc.attendu)+' dus (majorations comprises)');eu.push(-C.rc.ecart*T)}
      if(bul){const b25=num(bul.hs25H)?Number(bul.hs25H):0,b50=num(bul.hs50H)?Number(bul.hs50H):0;
        if(num(C.h125.payees)&&b25<C.h125.payees-0.05){pb.push('HS 125 % payées au relevé '+hD(C.h125.payees)+', au bulletin '+hD(b25));eu.push((C.h125.payees-b25)*T*1.25)}
        if(num(C.h150.payees)&&b50<C.h150.payees-0.05){pb.push('HS 150 % payées au relevé '+hD(C.h150.payees)+', au bulletin '+hD(b50));eu.push((C.h150.payees-b50)*T*1.5)}}
      const conv=(C.h125.converties||0)+(C.h150.converties||0);
      if(pb.length)out.push({type:'conversion_rc',id:id('CONVERSION_IRREGULIERE'),niveau:'ecart',certitude:'constaté',periode:{debut:R.debut,fin:R.fin},jours:[],
        titre:'Heures supplémentaires : traitement irrégulier',detail:pb.join(' ; ')+'.',heures:null,euros:r2(eu.reduce((s,x)=>s+x,0)),
        base:'heures concernées au taux de '+eur(T)+'/h, majorations comprises',sources:['relevé ROMI1 (HS éligibles, payées, converties, RC acquis)',srcBul].filter(Boolean)});
      if(conv>0.05&&!pb.some(p=>/repos crédité/.test(p))){
        const vRc=r2(((C.h125.converties||0)*1.25+(C.h150.converties||0)*1.5)*T);
        out.push({type:'conversion_rc',id:id('CONVERSION_RC'),niveau:'info',certitude:'constaté',periode:{debut:R.debut,fin:R.fin},jours:[],
          titre:'HS converties en repos : conversion régulière en apparence',
          detail:[C.h125.converties?hD(C.h125.converties)+' à 125 % → '+hD(C.h125.converties*1.25)+' de repos':'',C.h150.converties?hD(C.h150.converties)+' à 150 % → '+hD(C.h150.converties*1.5)+' de repos':''].filter(Boolean).join(' ; ')+
            ' ; repos crédité '+hD(C.rc.acquis)+', égal aux majorations dues. Non payées au bulletin. Base à vérifier : accord collectif (C. trav. L3121-33), ou à défaut décision de l’employeur sans opposition du CSE (L3121-37) ; le repos doit pouvoir être pris.'+
            (num(C.rc.solde)?' Solde RC après relevé : '+hD(C.rc.solde)+'.':''),
          heures:Math.round(conv*60),euros:null,valeurRepos:vRc,base:'valeur du repos au taux de '+eur(T)+'/h : '+eur(vRc)+' (droit en repos, pas une somme due)',
          sources:['relevé ROMI1 (colonne R.C.)',srcBul].filter(Boolean)});
      }
    }

    /* 4. écarts TTE et HS, ventilés par nature. Chaque écart journalier est expliqué ligne à ligne (pause déduite au
       relevé, horaires différents, minimum journalier de MesHeures, congé payé valorisé autrement), puis chaque nature est
       retirée à son tour des quatorzaines du moteur pour en chiffrer l'effet sur les HS (faits d'abord, règles ensuite).
       Ce qui reste face au bulletin (HS payées et converties en repos) est un écart non expliqué. */
    if(aligne&&R.decompte){
      const S=safe(()=>DB.s,{})||{},days=safe(()=>DB.days,{})||{};
      const natures={pauses:[],horaires:[],minimum:[],conges:[]};
      for(let k=R.debut;k<=R.fin;k=addD(k,1)){
        if(retires.includes(k))continue;
        const d=days[k],L=lignesJour(R.decompte,k);if(!L.length)continue;
        const act=L.filter(ACTIF);
        if(d&&d.t==='CP'){   /* congé payé : heures retenues par le relevé (début → fin de la ligne CP) contre la valeur de MesHeures */
          const lc=L.find(l=>l.act==='CP'&&l.deb!=null&&l.fin!=null);if(!lc)continue;
          const emp=((lc.fin-lc.deb)%1440+1440)%1440,mh=cd(k).seuil||0,dd=mh-emp;
          if(Math.abs(dd)>=5)natures.conges.push({date:k,min:dd,txt:dC(k)+' : MesHeures '+hm(mh)+', relevé '+hhmm(lc.deb)+' → '+hhmm(lc.fin)+' ('+hm(emp)+')'});
          continue;
        }
        if(!d||!(d.t==='T'||d.t==='NUIT')||!act.length)continue;
        const r=cd(k),tEmp=act.reduce((x,l)=>x+(l.tte||0),0),diff=r.tte-tEmp;if(Math.abs(diff)<10)continue;
        const brut=Math.max(0,(r.amp||0)-(r.pz||0)),mini=r.tte-brut>0?r.tte-brut:0;
        /* écart = (amplitude MesHeures − amplitude relevé) + (pause du relevé − pause de MesHeures) + minimum journalier.
           Mêmes horaires : la différence de pause est une pause déduite. Horaires différents : tout va aux horaires. */
        const pEmp=act.reduce((x,l)=>x+(l.repDeb!=null&&l.repFin!=null?((l.repFin-l.repDeb)%1440+1440)%1440:0),0),pMh=r.pz||0;
        const a0=act[0],a1=act[act.length-1],ampEmp=a0.deb!=null&&a1.fin!=null?((a1.fin-a0.deb)%1440+1440)%1440:null;
        const dAmp=ampEmp!=null?(r.amp||0)-ampEmp:null,dP=pEmp-pMh;
        const pause=dAmp===0&&dP>0?dP:0,hor=dAmp==null?diff-mini:dAmp===0?(dP<0?dP:0):dAmp+dP;
        const mhTxt=(d.deb||'?')+' → '+(d.fin||'?')+(pMh?', pause '+hm(pMh):', sans pause');
        const empTxt=hhmm(a0.deb)+' → '+hhmm(a1.fin)+(pEmp?', pause '+act.filter(l=>l.repDeb!=null).map(l=>hhmm(l.repDeb)+' → '+hhmm(l.repFin)).join(', '):', sans pause');
        if(pause)natures.pauses.push({date:k,min:pause,txt:dC(k)+' : MesHeures '+mhTxt+' ; relevé '+empTxt+(pMh?', '+hm(pause)+' de pause en plus':', '+hm(pause)+' déduites')});
        if(hor)natures.horaires.push({date:k,min:hor,txt:dC(k)+' : MesHeures '+mhTxt+' ; relevé '+empTxt+' ('+hmS(hor)+')'});
        if(mini)natures.minimum.push({date:k,min:mini,txt:dC(k)+' : '+hm(brut)+' travaillées, '+hm(r.tte)+' comptées par le minimum journalier de MesHeures'});
        const reste=diff-pause-hor-mini;if(Math.abs(reste)>=5)natures.horaires.push({date:k,min:reste,txt:dC(k)+' : autre différence '+hmS(reste)});
      }
      /* chiffrage à la marge, quatorzaine par quatorzaine, dans l'ordre : journées absentes, pauses, horaires, puis règles */
      const N=(Number(S.base)||35)*120,PL=(Number(S.pl)||16)*60;
      const Q=safe(()=>calcPer(R.debut,nb).Q,[]).map(q=>({start:q.start,seuil:q.seuil}));
      const hs=s0=>({h25:Math.min(Math.max(s0-N,0),PL),h50:Math.max(s0-N-PL,0),nor:Math.min(s0,N)});
      const etape=liste=>{const tot={nor:0,h25:0,h50:0};Q.forEach(q=>{let m=0;for(let i=0;i<14;i++){const k=addD(q.start,i);liste.forEach(x=>{if(x.date===k)m+=x.min})}
        if(!m)return;const a=hs(q.seuil),b=hs(q.seuil-m);tot.nor+=a.nor-b.nor;tot.h25+=a.h25-b.h25;tot.h50+=a.h50-b.h50;q.seuil-=m});return tot};
      etape(retires.map(k=>({date:k,min:cd(k).seuil||0})));
      const srcR=(R.decompte.source==='cloture'?'tableau jour par jour du relevé ROMI1 du ':'décompte journalier ROMI1 du ')+dFr(R.debut)+' au '+dFr(R.fin);
      const effet=x=>[x.nor?hmS(x.nor)+' normales':'',x.h25?hmS(x.h25)+' HS 25 %':'',x.h50?hmS(x.h50)+' HS 50 %':''].filter(Boolean).join(', ');
      const NAT=[
        {cle:'pauses',type:'pauses_deduites',niveau:'ecart',cert:'constaté',titre:n=>'Pauses déduites au relevé ('+n+' journée'+(n>1?'s':'')+')'},
        {cle:'horaires',type:'horaires',niveau:'ecart',cert:'constaté',titre:n=>'Horaires différents du relevé ('+n+' journée'+(n>1?'s':'')+')'},
        {cle:'minimum',type:'minimum_journalier',niveau:'info',cert:'à qualifier',titre:n=>'Minimum journalier de MesHeures ('+n+' journée'+(n>1?'s':'')+')',note:' Règle de MesHeures (Réglages : minimum de 4h30), absente du relevé : à confirmer par le contrat ou la convention avant de la réclamer.'},
        {cle:'conges',type:'conges_payes',niveau:'info',cert:'à qualifier',titre:n=>n+' jour'+(n>1?'s':'')+' de congé payé valorisé'+(n>1?'s':'')+' autrement',note:' Les congés payés comptent pour le seuil des HS (Cass. soc. 10/09/2025, n° 23-14.455) ; leur valeur horaire par jour (MesHeures : Réglages ; relevé : sa ligne CP) reste à confirmer.'}];
      NAT.forEach(n=>{const l=natures[n.cle];if(!l.length)return;const tot=l.reduce((x,y)=>x+y.min,0);if(Math.abs(tot)<10)return;
        const ef=etape(l),eu=valeur(ef,T);
        out.push({type:n.type,id:id(n.type.toUpperCase()),niveau:n.niveau==='ecart'&&eu>0?'ecart':'info',certitude:n.cert,periode:{debut:R.debut,fin:R.fin},jours:l.map(x=>x.date),
          titre:n.titre(l.length),detail:l.map(x=>x.txt).join(' · ')+'. Total '+hmS(tot)+(effet(ef)?' ; effet sur la période : '+effet(ef):'')+'.'+(n.note||'')+(R.decompte.partiel?' Lignes lues par OCR : à vérifier sur le document.':''),
          heures:tot,euros:n.niveau==='ecart'&&eu>0?eu:null,valeurIndicative:n.niveau==='info'&&eu>0?eu:null,base:eu?'effet à la marge sur les quatorzaines, au taux de '+eur(T)+'/h majoré, hors ancienneté':null,
          lignes:l,sources:[srcR,'journées MesHeures scellées','calcul MesHeures (quatorzaines)']});
      });
      /* face au bulletin : HS restantes après toutes les natures, contre HS payées et converties en repos */
      if(bul&&num(bul.hs25H)){
        const fin=Q.reduce((x,q)=>{const h=hs(q.seuil);x.h25+=h.h25;x.h50+=h.h50;return x},{h25:0,h50:0});
        const conv125=C&&num(C.h125.converties)?C.h125.converties:0,conv150=C&&num(C.h150.converties)?C.h150.converties:0;
        const d25=fin.h25-Math.round((Number(bul.hs25H)+conv125)*60),d50=fin.h50-Math.round(((num(bul.hs50H)?Number(bul.hs50H):0)+conv150)*60);
        if(Math.abs(d25)>TOL||Math.abs(d50)>TOL){const eu=r2(Math.max(0,d25)/60*T*1.25+Math.max(0,d50)/60*T*1.5);
          out.push({type:'ecarts',id:id('ECARTS'),niveau:eu>0?'ecart':'info',certitude:'non expliqué',periode:{debut:R.debut,fin:R.fin},jours:[],
            titre:'HS non expliquées par le relevé',detail:'Après les écarts ci-dessus, HS 25 % '+hmS(d25)+' et HS 50 % '+hmS(d50)+' face au '+srcBul+(conv125||conv150?' et au repos crédité':'')+'.',
            heures:d25+d50,euros:eu>0?eu:null,base:eu?'au taux de '+eur(T)+'/h majoré':null,sources:[srcBul,'calcul MesHeures (quatorzaines)'].filter(Boolean)});}
      }
    }
    /* sans tableau jour par jour : totaux seuls, écart non ventilé */
    if(aligne&&!R.decompte&&cl&&num(cl.ttePeriodH)){
      const G=safe(()=>calcPer(R.debut,nb).G,null),dT=G?G.tte-Math.round(cl.ttePeriodH*60):0;
      if(G&&Math.abs(dT)>TOL)out.push({type:'ecarts',id:id('ECARTS'),niveau:'info',certitude:'non localisé',periode:{debut:R.debut,fin:R.fin},jours:[],
        titre:'TTE différent du relevé',detail:'TTE MesHeures '+hm(G.tte)+', relevé '+hm(Math.round(cl.ttePeriodH*60))+' ('+hmS(dT)+'). Sans le tableau jour par jour du relevé, l’écart n’est ni localisé ni chiffré.',
        heures:dT,euros:null,sources:['relevé ROMI1 (totaux)','calcul MesHeures (quatorzaines)']});
    }
    return {debut:R.debut,fin:R.fin,moisPaie:mois,source:[cl?'clôture ROMI1':null,R.decompte?'décompte journalier':null,bul?'bulletin':null].filter(Boolean).join(' + '),constats:out};
  }
  const mFr=ym=>/^\d{4}-\d{2}$/.test(String(ym||''))?['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'][+ym.slice(5,7)-1]+' '+ym.slice(0,4):'—';

  function analyser(){
    capturer();
    const R=releves().map(analyserReleve);
    const tous=[].concat(...R.map(r=>r.constats));
    const ecarts=tous.filter(c=>c.niveau==='ecart');
    return {version:V,releves:R,constats:tous,total:{ecarts:ecarts.length,euros:r2(ecarts.reduce((s,c)=>s+(c.euros||0),0)),
      reposConverti:r2(tous.filter(c=>c.type==='conversion_rc'&&c.valeurRepos).reduce((s,c)=>s+c.valeurRepos,0)),coefNet:coefNet()}};
  }
  function pourPeriode(debut,fin){return analyser().constats.filter(c=>c.periode.debut<=fin&&c.periode.fin>=debut)}

  /* ---------- Vérifications (une ligne par constat, « C'est bon » possible) ---------- */
  function verifications(){
    /* E4 : écart chiffré régularisé ou abandonné : retiré ; réclamé : pour information */
    const st=c=>safe(()=>root.MHCreances.statut(c.id),'constate');
    return analyser().constats.filter(c=>!(c.niveau==='ecart'&&c.euros!=null&&['regularise','abandonne'].includes(st(c)))).map(c=>({source:'employeur',cle:'E3|'+c.id,id:'EMPLOYEUR|'+c.id,ctx:String(c.euros==null?c.heures:c.euros),
      niveau:c.niveau==='ecart'&&st(c)!=='reclame'?'w':'i',titre:(c.niveau==='ecart'&&st(c)==='reclame'?'Réclamé · ':'')+c.titre,quand:'relevé '+dC(c.periode.debut)+' → '+dC(c.periode.fin),
      detail:c.detail+(c.certitude&&c.certitude!=='constaté'?' ('+c.certitude+')':''),euros:c.euros,
      action:{libelle:'Voir les anomalies',js:"tab('audit');setTimeout(()=>{const e=document.querySelector('[data-k=\"anomalies-employeur\"]');if(e)e.scrollIntoView({block:'start'})},300)"}}));
  }

  /* ---------- carte Analyse ---------- */
  function carte(){
    const A=analyser(),R=A.releves.filter(r=>r.constats.length).reverse();
    const net=A.total.coefNet&&A.total.euros?' (net estimé ≈ '+eur(A.total.euros*A.total.coefNet)+')':'';
    return '<div class="card mh40a" data-k="anomalies-employeur"><h2>Anomalies employeur</h2>'+
      (R.length?'<p class="mh40a-t"><b>'+A.total.ecarts+'</b> écart'+(A.total.ecarts>1?'s':'')+(A.total.euros?' · <b>'+eur(A.total.euros)+'</b> brut estimé'+net:'')+
        (A.total.reposConverti?' · '+eur(A.total.reposConverti)+' de HS converties en repos':'')+'</p>'+
        R.map(r=>{const e=r.constats.filter(c=>c.niveau==='ecart'),m=r2(e.reduce((x,c)=>x+(c.euros||0),0));
          return '<details class="mh40a-r" data-releve="'+r.debut+'"><summary><b>Relevé '+dC(r.debut)+' → '+dC(r.fin)+'</b><small>'+(e.length?e.length+' écart'+(e.length>1?'s':''):'information')+(m?' · '+eur(m):'')+'</small></summary>'+r.constats.map(c=>'<div class="mh40a-c" data-type="'+c.type+'" data-niveau="'+c.niveau+'">'+
          '<b>'+esc(c.titre)+'</b>'+(c.euros!=null?' <span class="mh40a-e">'+eur(c.euros)+'</span>':'')+
          '<p>'+esc(c.detail)+'</p><p class="mut">'+esc((c.certitude?c.certitude.charAt(0).toUpperCase()+c.certitude.slice(1)+' · ':'')+'Sources : '+c.sources.join(', ')+(c.base?' · '+c.base:''))+'</p></div>').join('')+'</details>'}).join('')+
        '<p class="mut">Écarts chiffrés et sourcés, estimations brutes hors ancienneté et cotisations : à confronter aux pièces, ce ne sont pas des créances établies.</p>'
      :'<p class="mut">Aucune anomalie détectée sur les relevés ROMI1 et bulletins enregistrés.</p>')+'</div>';
  }
  function rendre(){
    const sec=document.getElementById('s-audit');if(!sec)return;
    /* aucun relevé employeur enregistré : pas de carte (rien à comparer) */
    if(!releves().length){const e=sec.querySelector('[data-k="anomalies-employeur"]');if(e)e.remove();return}
    const el=sec.querySelector('[data-k="anomalies-employeur"]'),h=carte();
    if(el){if(el.outerHTML!==h)el.outerHTML=h}else{const v=sec.querySelector('[data-k="verifications"]');if(v)v.insertAdjacentHTML('afterend',h);else sec.insertAdjacentHTML('afterbegin',h)}
  }

  /* ---------- signalement dès la réception d'un relevé ou d'un bulletin ---------- */
  /* à l'arrivée d'un document : écarts du relevé qu'il concerne (même déjà connus), plus tout écart nouveau ailleurs */
  function signaler(motif,concerne){
    const A=analyser(),vus=new Set(safe(()=>JSON.parse(localStorage.getItem(CLE_SIGNALES)||'[]'),[]));
    const vise=c=>!!concerne&&((concerne.mois&&concerne.mois.includes(A.releves.find(r=>r.debut===c.periode.debut&&r.fin===c.periode.fin).moisPaie))||(concerne.periodes&&concerne.periodes.includes(c.periode.debut+'_'+c.periode.fin)));
    const nouveaux=A.constats.filter(c=>c.niveau==='ecart'&&(!vus.has(c.id+'|'+(c.euros==null?c.heures:c.euros))||vise(c)));
    nouveaux.forEach(c=>vus.add(c.id+'|'+(c.euros==null?c.heures:c.euros)));
    safe(()=>localStorage.setItem(CLE_SIGNALES,JSON.stringify([...vus].slice(-300))));
    safe(rendre);
    if(!nouveaux.length||!motif)return nouveaux;
    const e=r2(nouveaux.reduce((s,c)=>s+(c.euros||0),0));
    const msg=nouveaux.length+' anomalie'+(nouveaux.length>1?'s':'')+' employeur détectée'+(nouveaux.length>1?'s':'')+(e?' : '+eur(e)+' brut en jeu (estimation)':'')+'.';
    /* bandeau non bloquant (l'écran d'import reste utilisable), « Voir » mène à la carte Analyse */
    safe(()=>{let a=document.getElementById('mh40aAvis');
      if(!a){a=document.createElement('div');a.id='mh40aAvis';a.setAttribute('role','status');a.setAttribute('aria-live','polite');document.body.appendChild(a)}
      a.innerHTML='<b>'+esc(motif)+'</b><span>'+esc(msg)+'</span><button type="button" data-k="voir">Voir</button><button type="button" data-k="fermer" aria-label="Fermer">×</button>';
      a.dataset.titre=motif;a.dataset.message=msg;
      a.querySelector('[data-k="voir"]').onclick=()=>{a.classList.remove('on');safe(()=>{tab('audit');setTimeout(()=>{const e=document.querySelector('[data-k="anomalies-employeur"]');if(e)e.scrollIntoView({block:'start'})},300)})};
      a.querySelector('[data-k="fermer"]').onclick=()=>a.classList.remove('on');
      a.classList.add('on');clearTimeout(a._t);a._t=setTimeout(()=>a.classList.remove('on'),15000)});
    return nouveaux;
  }
  function signatureBulletins(){return safe(()=>Object.fromEntries((DB.bulletins||[]).map(b=>[b.mois,JSON.stringify([b.brut,b.net,b.hs25H,b.hs50H,b.ferieH])])),{})}
  function demarrer(){
    css();capturer();signaler(null);   /* premier passage : l'existant est connu, pas signalé */
    let sigB=signatureBulletins();
    document.addEventListener('mh:romi1-saved',()=>setTimeout(()=>{const k=capturer();signaler('Relevé ROMI1 enregistré',{periodes:k})},50));
    document.addEventListener('mh:romi1-jours-saved',()=>setTimeout(()=>signaler('Décompte ROMI1 enregistré',{periodes:decomptes().map(d=>d.debut+'_'+d.fin).concat(Object.keys(details()))}),50));
    if(typeof root.save==='function'&&!root.save.__mh40a){const s=root.save;root.save=function(){const r=s.apply(this,arguments);
      const n=signatureBulletins(),mois=Object.keys(n).filter(m=>n[m]!==sigB[m]);sigB=n;
      if(mois.length)setTimeout(()=>signaler('Bulletin enregistré',{mois}),50);return r};root.save.__mh40a=true}
    const sec=document.getElementById('s-audit');
    if(sec&&root.MutationObserver)new MutationObserver(()=>{if(!sec.querySelector('[data-k="anomalies-employeur"]')&&releves().length)safe(rendre)}).observe(sec,{childList:true});
  }
  function css(){if(document.getElementById('mh40aCss'))return;const s=document.createElement('style');s.id='mh40aCss';s.textContent=
    '.mh40a-r summary{display:flex;justify-content:space-between;gap:8px;align-items:center;min-height:44px;cursor:pointer}.mh40a-r summary small{opacity:.8}.mh40a-c{padding:10px 12px;border-radius:14px;margin:6px 0;background:var(--m-sc,rgba(127,127,127,.08))}'+
    '.mh40a-c[data-niveau="ecart"]{border-left:4px solid var(--m-e,#b3261e)}.mh40a-c[data-niveau="info"]{border-left:4px solid var(--m-p,#3f6a8a)}'+
    '.mh40a-c p{margin:4px 0}.mh40a-e{float:right;font-weight:700}.mh40a-t{margin:4px 0 8px}'+
    '#mh40aAvis{position:fixed;left:12px;right:12px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:60;display:none;gap:6px 10px;flex-wrap:wrap;align-items:center;padding:12px 14px;border-radius:16px;'+
    'background:var(--m-ec,#ffdad6);color:var(--m-oec,#410002);box-shadow:0 4px 16px rgba(0,0,0,.25)}#mh40aAvis.on{display:flex}#mh40aAvis span{flex:1 1 100%}'+
    '#mh40aAvis button{min-height:40px;border-radius:20px;margin:0;padding:0 16px}#mh40aAvis [data-k="fermer"]{padding:0 12px}';document.head.appendChild(s)}

  /* ---------- détail journalier des relevés de clôture ROMI1 ----------
   * Le relevé de clôture (page 1 : en-tête et totaux ; puis le tableau jour par jour) n'était lu que pour ses totaux :
   * une journée retirée ne pouvait être que déduite. Ici : page 1 recadrée à partir du bandeau « ROMI1 … Amplitude …
   * T.T.E. … », pages suivantes telles quelles, puis lecture par le lecteur du décompte journalier (MHRomiJournalier.lire,
   * inchangé : grille, OCR, contrôle de chaque ligne et des totaux). Le résultat n'est retenu que s'il est complet et
   * contrôlé (res.ok) et couvre exactement la période du relevé. */
  function bandeauRomi(c){
    const x=c.getContext('2d',{willReadFrequently:true}),W=c.width,H=c.height,d=x.getImageData(0,0,W,H).data;
    /* bandeau gris foncé plein (pas un trait de cadre) : au moins 0,6 % de la hauteur de page de rangées grises consécutives */
    const gris=y=>{let n=0,t=0;for(let i=Math.round(W*0.06);i<W*0.94;i+=4){t++;const k=(y*W+i)*4,r=d[k],g=d[k+1],b=d[k+2];if(r>95&&r<175&&Math.abs(r-g)<14&&Math.abs(r-b)<14)n++}return n>0.72*t};
    const min=Math.max(6,Math.round(H*0.006));let debut=null;
    for(let y=Math.round(H*0.15);y<H*0.9;y++){if(gris(y)){if(debut==null)debut=y}else{if(debut!=null&&y-debut>=min)return {y:debut,h:y-debut};debut=null}}
    return null;
  }
  /* traits du tableau de clôture : fins et gris (anti-crénelage), là où le décompte a des traits noirs ; le lecteur du
     décompte ne retient que les traits sombres : gris neutres foncés ramenés au noir (cases de couleur et fonds clairs intacts) */
  function traits(c,sauf){
    const x=c.getContext('2d',{willReadFrequently:true}),im=x.getImageData(0,0,c.width,c.height),d=im.data,W4=c.width*4;
    for(let i=0;i<d.length;i+=4){if(sauf&&i>=sauf.y*W4&&i<(sauf.y+sauf.h)*W4){i=(sauf.y+sauf.h)*W4-4;continue}const r=d[i],g=d[i+1],b=d[i+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx-mn<25&&(r*0.3+g*0.59+b*0.11)<175){d[i]=d[i+1]=d[i+2]=0}}
    x.putImageData(im,0,0);
  }
  async function pagesImages(buf,lib,echelle){
    const pdf=await lib.getDocument({data:buf}).promise,out=[];
    for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p),vp=page.getViewport({scale:echelle}),c=document.createElement('canvas');
      c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
      await page.render({canvasContext:x,viewport:vp,background:'#fff'}).promise;out.push({c,w:vp.width/echelle,h:vp.height/echelle})}
    return out;
  }
  /* PDF d'images JPEG (une page par image, dimensions d'origine en points) */
  function pdfImages(imgs){
    const enc=new TextEncoder(),parts=[],off=[];let len=0;const push=b=>{parts.push(b);len+=b.length};
    const obj=(n,head,bin)=>{off[n]=len;push(enc.encode(n+' 0 obj\n'+head+(bin?'\nstream\n':'\nendobj\n')));if(bin){push(bin);push(enc.encode('\nendstream\nendobj\n'))}};
    push(enc.encode('%PDF-1.4\n'));const n=imgs.length,kids=[];
    imgs.forEach((im,i)=>{const pg=3+i*3,img=pg+1,ct=pg+2;kids.push(pg+' 0 R');
      const cs=enc.encode('q '+im.w.toFixed(2)+' 0 0 '+im.h.toFixed(2)+' 0 0 cm /I Do Q');
      obj(pg,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+im.w.toFixed(2)+' '+im.h.toFixed(2)+'] /Resources << /XObject << /I '+img+' 0 R >> >> /Contents '+ct+' 0 R >>');
      obj(img,'<< /Type /XObject /Subtype /Image /Width '+im.px+' /Height '+im.py+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /'+(im.flate?'FlateDecode':'DCTDecode')+' /Length '+im.jpg.length+' >>',im.jpg);
      obj(ct,'<< /Length '+cs.length+' >>',cs)});
    obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+n+' >>');
    const tot=3+n*3,x=len;let t='xref\n0 '+tot+'\n0000000000 65535 f \n';for(let i=1;i<tot;i++)t+=String(off[i]).padStart(10,'0')+' 00000 n \n';
    push(enc.encode(t+'trailer\n<< /Size '+tot+' /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n'));
    const out=new Uint8Array(len);let o=0;parts.forEach(b=>{out.set(b,o);o+=b.length});return out;
  }
  /* image sans perte (FlateDecode) quand le navigateur sait compresser : l'OCR du bandeau blanc sur gris en dépend */
  async function flate(c){
    if(typeof CompressionStream!=='function')return null;
    const d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3);
    for(let i=0,j=0;i<d.length;i+=4,j+=3){rgb[j]=d[i];rgb[j+1]=d[i+1];rgb[j+2]=d[i+2]}
    const flux=new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(flux).arrayBuffer());
  }
  const jpeg=c=>{const u=c.toDataURL('image/jpeg',0.95),b=atob(u.slice(u.indexOf(',')+1)),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a};
  /* relevé de clôture avec couche texte : lignes du tableau lues dans le texte du PDF (valeurs exactes, sans OCR),
     chaque valeur rangée dans la colonne de l'en-tête la plus proche */
  async function lireTexte(buf,lib){
    const pdf=await lib.getDocument({data:buf}).promise,jours=[];let total=null;
    const mn=t=>{const m=String(t).match(/^(\d{1,3}):(\d{2})$/);return m?(+m[1])*60+(+m[2]):null};
    for(let p=1;p<=pdf.numPages;p++){
      const tc=await (await pdf.getPage(p)).getTextContent(),L=new Map();
      tc.items.forEach(it=>{const s=String(it.str||'').trim();if(!s)return;const y=Math.round(it.transform[5]/2.5);(L.get(y)||L.set(y,[]).get(y)).push({s,x:it.transform[4],w:it.width||0})});
      const lignes=[...L.entries()].sort((a,b)=>b[0]-a[0]).map(([,v])=>v.sort((a,b)=>a.x-b.x));
      const ent=lignes.find(l=>l.some(i=>/^Salari/i.test(i.s))&&l.some(i=>/^Amplit/i.test(i.s))&&l.some(i=>/^T\.?T\.?E/i.test(i.s)));
      if(!ent)continue;
      const tit=lignes.find(l=>/ROMI1[\s\S]*Amplitude/i.test(l.map(i=>i.s).join(' ')));
      if(tit&&!total){const t=tit.map(i=>i.s).join(' ');total={amp:mn(((t.match(/Amplitude\s*:\s*(\d+)h(\d{2})/i)||[]).slice(1,3).join(':'))),tte:mn(((t.match(/T\.T\.E\.\s*:\s*(\d+)h(\d{2})/i)||[]).slice(1,3).join(':')))}}
      /* colonnes : centre de chaque libellé d'en-tête (les deux « Heu. » et les deux « Rep. » dans l'ordre) */
      const col={},vu={};ent.forEach(i=>{const k=/^Act/i.test(i.s)?'act':/^Heu/i.test(i.s)?(vu.heu++?'fin':'deb'):/^Rep/i.test(i.s)?(vu.rep++?'repFin':'repDeb'):/^Amplit/i.test(i.s)?'amp':/^Coef/i.test(i.s)?'coef':/^T\.?T\.?E/i.test(i.s)?'tte':/^NonC/i.test(i.s)?'nonc':/^Prim/i.test(i.s)?'prim':/^Pauses/i.test(i.s)?'pauses':/^T\.$/i.test(i.s)?'t':null;
        vu.heu=vu.heu||0;vu.rep=vu.rep||0;if(k&&col[k]==null)col[k]=i.x+i.w/2});
      if(col.deb==null||col.tte==null||col.act==null)continue;
      const cols=Object.entries(col);
      lignes.forEach(l=>{const m=String(l[0].s).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(lu|ma?|me|je|ve|sa|di))?$/i);if(!m||!(m[4]||(l[1]&&/^(lu|ma?|me|je|ve|sa|di)$/i.test(l[1].s))))return;   /* une ligne du tableau : date puis jour (« Edité le 21/09/2026 » exclu) */
        const j={date:m[3]+'-'+m[2]+'-'+m[1],act:null,deb:null,repDeb:null,repFin:null,fin:null,amp:null,tte:null};
        l.slice(1).forEach(i=>{if(/^(lu|ma?|me|je|ve|sa|di)$/i.test(i.s))return;const cx=i.x+i.w/2;let best=null,d=1e9;cols.forEach(([k,x])=>{const dd=Math.abs(x-cx);if(dd<d){d=dd;best=k}});
          if(best==='act'&&/^[A-Z0-9]{1,3}$/.test(i.s))j.act=i.s;else if(['deb','repDeb','repFin','fin','amp','tte'].includes(best)&&mn(i.s)!=null&&j[best]==null)j[best]=mn(i.s)});
        jours.push(j)});
    }
    if(!jours.length)return null;
    const dates=jours.map(j=>j.date).sort(),res={type:'journalier',source:'texte',jours,total,debut:dates[0],fin:dates[dates.length-1],blocages:[]};
    const tA=jours.reduce((s,j)=>s+(j.amp||0),0),tT=jours.reduce((s,j)=>s+(j.tte||0),0);
    if(!total||total.amp==null||total.tte==null)res.blocages.push('total de la période illisible');
    else{if(tA!==total.amp)res.blocages.push('amplitude des journées '+hm(tA)+' ≠ total '+hm(total.amp));if(tT!==total.tte)res.blocages.push('TTE des journées '+hm(tT)+' ≠ total '+hm(total.tte))}
    res.ok=!res.blocages.length;return res;
  }
  async function lireCloture(buf,lib,periode){
    lib=lib||root.pdfjsLib;if(!lib||!root.MHRomiJournalier)return null;
    const tx=await lireTexte(buf.slice(),lib).catch(()=>null);
    if(tx){if(periode&&(tx.debut!==periode.debut||tx.fin!==periode.fin))return {ok:false,raison:'période lue '+tx.debut+' → '+tx.fin+' différente du relevé',res:tx};return tx}
    const E=4,P=await pagesImages(buf,lib,E);if(!P.length)return null;
    const B=bandeauRomi(P[0].c),y=B&&B.y;P.forEach((p,i)=>traits(p.c,i===0?B:null));if(y==null)return {ok:false,raison:'tableau jour par jour introuvable sur la page 1'};
    const imgs=[];
    for(let i=0;i<P.length;i++){const p=P[i];let c=p.c,h=p.h;
      if(i===0){const y0=Math.max(0,y-4*E),o=document.createElement('canvas');o.width=c.width;o.height=c.height-y0;o.getContext('2d').drawImage(c,0,-y0);c=o;h=p.h*(o.height/p.c.height)}
      const f=await flate(c).catch(()=>null);
      imgs.push({jpg:f||jpeg(c),flate:!!f,px:c.width,py:c.height,w:p.w,h})}
    const res=await root.MHRomiJournalier.lire(pdfImages(imgs),lib);
    if(!res||res.type!=='journalier')return {ok:false,raison:'tableau non reconnu',res};
    if(periode&&(res.debut!==periode.debut||res.fin!==periode.fin))return {ok:false,raison:'période lue '+res.debut+' → '+res.fin+' différente du relevé',res};
    return res;   /* res.ok : totaux contrôlés ; sinon lecture partielle (blocages) */
  }
  /* après l'enregistrement d'un relevé de clôture : détail jour par jour lu et gardé.
     Contrôlé (totaux exacts) : enregistré comme un décompte. Lecture partielle (une ligne coupée en bas de page, un total
     de semaine illisible) : gardé à part ; seules les lignes effectivement lues servent, une date non lue n'est jamais
     présentée comme absente. */
  const CLE_DETAIL='mh40_cloture_jours';
  function details(){return safe(()=>JSON.parse(localStorage.getItem(CLE_DETAIL)||'{}'),{})||{}}
  function garderDetail(r){
    const a=details();a[r.debut+'_'+r.fin]={debut:r.debut,fin:r.fin,ok:!!(r.ok||r.tteOk),controle:r.controle||(r.ok?'complet':'partiel'),blocages:(r.blocages||[]).slice(0,10),luLe:new Date().toISOString(),
      jours:r.jours.map(j=>({date:j.date,act:j.act||null,deb:j.deb,repDeb:j.repDeb==null?null:j.repDeb,repFin:j.repFin==null?null:j.repFin,fin:j.fin,amp:j.amp,tte:j.tte}))};
    safe(()=>localStorage.setItem(CLE_DETAIL,JSON.stringify(a)));
  }
  /* V40.3.0 : le résultat est rendu à l'écran ROMI1 (avant : lecture silencieuse ; une lecture partielle n'apparaissait
     nulle part et l'utilisateur croyait que rien ne s'était passé). État : complet, tte (TTE contrôlé, amplitude
     incomplète), partiel, illisible (aucun tableau lu), autre (tableau d'une autre période). */
  async function detailApres(lecture,periode){
    try{const r=await lecture(),R=r&&r.res?r.res:r;
      if(!R||R.type!=='journalier'||!R.jours||!R.jours.length)return {etat:'illisible',raison:r&&r.raison||null};
      if(periode&&(R.debut!==periode.debut||R.fin!==periode.fin))return {etat:'autre',debut:R.debut,fin:R.fin};
      garderDetail(R);if(R.ok||R.tteOk)safe(()=>root.MHRomiJournalier.stock.enregistrer(R));
      document.dispatchEvent(new CustomEvent('mh:romi1-jours-saved',{detail:{source:'cloture'}}));
      const jours=new Set(R.jours.map(j=>j.date)).size;
      return {etat:R.ok?'complet':R.tteOk?'tte':'partiel',jours,travailles:R.resume?R.resume.joursTravailles:null,lignes:R.jours.length,
        ampManquante:R.ampManquante!=null?R.ampManquante:null,semainesAmp:R.semainesAmp||[],blocages:(R.blocages||[]).slice(0,6)}}
    catch(e){return {etat:'illisible',raison:String(e&&e.message||e)}}
  }
  /* lecture partielle gardée à part : oubliée sur demande (rien d'autre n'est touché) */
  function oublier(cle){const a=details();if(!a[cle])return false;delete a[cle];safe(()=>localStorage.setItem(CLE_DETAIL,JSON.stringify(a)));
    safe(()=>document.dispatchEvent(new CustomEvent('mh:romi1-jours-saved',{detail:{source:'oubli'}})));return true}
  root.MHClotureJours={lire:lireCloture,detailApres,details,garderDetail,oublier,_test:{bandeauRomi,pdfImages}};

  root.MHAnomaliesEmployeur={version:V,analyser,pourPeriode,verifications,capturer,signaler,rendre,_test:{absences,impactRetrait,releves,lireVersions,ferieBulletin}};
  if(root.document&&root.document.addEventListener){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(demarrer,1100),{once:true});else setTimeout(demarrer,1100);
  }
})(typeof window!=='undefined'?window:globalThis);
