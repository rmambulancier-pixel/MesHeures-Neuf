/*
 * MesHeures V38.0.0 : rapport de diagnostic. Un fichier que l'utilisateur exporte lui-même (Réglages, « 🩺 Diagnostic »)
 * et envoie pour qu'on voie les erreurs et les mauvais fonctionnements sans dépendre de captures d'écran.
 *
 * Contenu (toujours) : version de l'application et du cache, écran et navigateur, état Android (versions, police,
 * notifications, alarmes exactes, économie de batterie, widgets, services programmés, actions en attente, sauvegarde,
 * journal des incidents Android), versions des modules, clés de stockage et leur taille (jamais leur contenu),
 * contrôles de cohérence des journées, journal des incidents de l'application et signalements.
 * « Anonyme » (par défaut) : ni nom, ni montant, ni document ; une journée n'y figure que par son anomalie (date, heures). « Avec mes données » (confirmé à chaque
 * fois) : journées et réglages (nom retiré), plannings et relevés ROMI1 enregistrés, pour rejouer un calcul faux.
 * Lecture seule : rien n'est modifié ni envoyé ; aucun accès réseau.
 */
(function(root){
  'use strict';
  const V='1.0.0',FORMAT='MesHeures Diagnostic';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const HM=/^([01]?\d|2[0-3]):[0-5]\d$/,ISO=/^\d{4}-\d{2}-\d{2}$/;
  const min=h=>{const m=HM.exec(String(h||''));return m?+String(h).split(':')[0]*60+ +String(h).split(':')[1]:null};
  const TYPES=['T','NUIT','REPOS','RC','CP','MAL','FORMATION','MISE_A_NIVEAU','VISITE_MEDICALE','REUNION','AUTRE_ACTIVITE'];
  const pad=n=>String(n).padStart(2,'0');
  const horo=ms=>{const d=new Date(ms);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds())};
  const appVersion=()=>safe(()=>document.querySelector('meta[name="application-version"]').getAttribute('content'),null);
  const cache=()=>safe(()=>{const s=[...document.scripts].map(x=>x.src).find(x=>/app-core\.js\?v=/.test(x));return s?s.split('?v=')[1]:null},null);

  /* ---------- contrôles de cohérence des journées (lecture seule) ---------- */
  function controles(){
    const out=[],D=safe(()=>DB.days,{})||{},auj=safe(()=>today(),null);
    const actif=safe(()=>root.MH30Live.activeRecord().k,null);
    const add=(k,code,texte)=>out.push({date:k,code,texte});
    Object.keys(D).sort().forEach(k=>{
      const d=D[k];
      if(!ISO.test(k)||isNaN(Date.parse(k+'T12:00:00Z'))){add(k,'CLE','clé de journée invalide');return}
      if(!d||typeof d!=='object'){add(k,'JOURNEE','journée illisible');return}
      if(d.t&&!TYPES.includes(d.t))add(k,'TYPE','type de journée inconnu « '+d.t+' »');
      const travail=d.t==='T'||d.t==='NUIT';
      ['deb','fin'].forEach(c=>{if(d[c]!=null&&d[c]!==''&&!HM.test(String(d[c])))add(k,'HEURE',c+' invalide « '+d[c]+' »')});
      const deb=min(d.deb),fin=min(d.fin);
      if(travail&&fin!=null&&deb==null)add(k,'DEBUT','fin saisie sans début');
      if(travail&&deb!=null&&fin!=null&&deb===fin)add(k,'DUREE','début et fin identiques');
      /* « running » resté vrai avec une fin saisie : sans effet (la fin prime partout), données anciennes courantes : non signalé */
      if(d.running&&!d.fin&&k!==actif)add(k,'EN_COURS','service resté « en cours » (ce n’est pas le service actif)');
      if(d.running&&!d.fin&&auj&&k<safe(()=>addD(auj,-1),k))add(k,'EN_COURS','service en cours depuis plus d’un jour');
      const P=Array.isArray(d.p)?d.p:[];
      if(d.p!=null&&!Array.isArray(d.p))add(k,'PAUSES','pauses illisibles');
      const iv=[];
      P.forEach((p,i)=>{
        if(!p||typeof p!=='object'){add(k,'PAUSE','pause '+(i+1)+' illisible');return}
        const a=min(p.d),b=min(p.f);
        if(p.d&&a==null||p.f&&b==null){add(k,'PAUSE','pause '+(i+1)+' : heure invalide');return}
        if(a==null||b==null){if(p.d||p.f)add(k,'PAUSE','pause '+(i+1)+' incomplète');return}
        if(a===b){add(k,'PAUSE','pause '+(i+1)+' de durée nulle');return}
        let A=a,B=b<a?b+1440:b;
        if(travail&&deb!=null){const F=fin==null?null:(fin<=deb?fin+1440:fin);if(A<deb&&deb-A<720){A+=1440;B+=1440}
          if(A<deb||(F!=null&&B>F))add(k,'PAUSE','pause '+(i+1)+' ('+p.d+'–'+p.f+') hors du service ('+d.deb+'–'+(d.fin||'en cours')+')')}
        if(!travail)add(k,'PAUSE','pause sur une journée sans service ('+(d.t||'vide')+')');
        iv.push([A,B,i]);
      });
      iv.sort((x,y)=>x[0]-y[0]);for(let i=1;i<iv.length;i++)if(iv[i][0]<iv[i-1][1])add(k,'PAUSE','pauses '+(iv[i-1][2]+1)+' et '+(iv[i][2]+1)+' se chevauchent');
      const p=d.prog;
      if(p){
        if(!HM.test(String(p.deb||'')))add(k,'PROGRAMME','service programmé sans heure de début valide');
        if(p.etat==='demarre'&&!d.running&&!d.fin)add(k,'PROGRAMME','service programmé « démarré » mais la journée n’est ni en cours ni terminée');
        if(p.etat==='programme'&&auj&&k<auj)add(k,'PROGRAMME','service programmé jamais démarré, date passée');
      }
      const r=safe(()=>cd(k),null);
      if(r){if(!(Number(r.tte)>=0))add(k,'CALCUL','TTE calculé invalide ('+r.tte+')');
        if(Number(r.amp)>1440)add(k,'CALCUL','amplitude calculée de plus de 24 h');
        /* réglage « minimum 4h30 » (DB.s.min) : un service court compte 4h30 de TTE, au-delà de son amplitude, normalement
           (rapport du 26/11/2026 : 5 fausses alertes, services de 1h25 à 4h20) */
        const minimum=safe(()=>DB.s.min,false)&&Number(r.tte)===270&&Number(r.amp)<270;
        if(Number(r.tte)>Number(r.amp)+1&&!minimum)add(k,'CALCUL','TTE supérieur à l’amplitude')}
    });
    const s=safe(()=>DB.s,{})||{};
    if(!(Number(s.taux)>0))out.push({date:null,code:'REGLAGE',texte:'taux horaire non réglé'});
    if(!(Number(s.net)>0))out.push({date:null,code:'REGLAGE',texte:'coefficient du net non réglé (net estimé impossible)'});
    if(!(Number(s.base)>0))out.push({date:null,code:'REGLAGE',texte:'base horaire de la quatorzaine non réglée'});
    return out;
  }

  /* ---------- état ---------- */
  function modules(){
    const o={};Object.keys(root).filter(k=>/^MH/.test(k)).sort().forEach(k=>{const v=safe(()=>root[k],null);
      if(v&&(typeof v==='object'||typeof v==='function'))o[k]=safe(()=>v.version!=null?String(v.version):'présent','présent')});
    return o;
  }
  function stockage(){
    const o={};safe(()=>{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);o[k]=(localStorage.getItem(k)||'').length}});
    return o;
  }
  function android(){
    const b=safe(()=>root.MesHeuresAndroid,null);if(!b)return null;
    const o={pont:Object.keys(b).filter(k=>typeof b[k]==='function').sort()};
    if(typeof b.diagnosticAndroid==='function')o.etat=safe(()=>JSON.parse(String(b.diagnosticAndroid())),{illisible:true});
    if(typeof b.programmationStatut==='function')o.programmationStatut=safe(()=>String(b.programmationStatut()),null);
    return o;
  }
  const sansMontants=v=>JSON.parse(JSON.stringify(v==null?null:v,(k,x)=>/Cents$|^brut|^net|^total|^montant/i.test(k)?undefined:x));

  function rapport(o){
    o=o||{};const donnees=!!o.donnees;
    const r={format:FORMAT,version:V,genereLe:new Date().toISOString(),donneesPersonnelles:donnees,
      application:{version:appVersion(),cache:cache(),serviceWorker:safe(()=>!!(navigator.serviceWorker&&navigator.serviceWorker.controller),false)},
      appareil:{navigateur:safe(()=>navigator.userAgent,''),langue:safe(()=>navigator.language,''),fuseau:safe(()=>Intl.DateTimeFormat().resolvedOptions().timeZone,''),
        ecran:safe(()=>innerWidth+'x'+innerHeight+' px, ratio '+devicePixelRatio,''),theme:safe(()=>document.documentElement.getAttribute('data-theme')||'',''),
        ecranAffiche:safe(()=>{const s=document.querySelector('section.on');return s&&s.id},null)},
      android:android(),modules:modules(),stockage:stockage(),
      copiesInternes:safe(()=>root.mhV30BackupPolitique.copiesInternes(),null),   /* V40.1 : nombre et taille des copies de sécurité */
      controles:controles(),
      programmation:{lignesAndroid:safe(()=>root.MHProgrammation.lignesAndroid(),null),actionsEnAttente:safe(()=>root.MHActions.lire().map(x=>x.ligne),null)},
      widget:safe(()=>{const w=root.MHWidget.donnees();return donnees?w:sansMontants(w)},null),
      sauvegardeAuto:null,
      journal:safe(()=>root.MHJournal.lire().map(e=>Object.assign({quand:horo(e.t)},e)),[])};
    r.resume={incidents:r.journal.filter(e=>e.niveau==='erreur').length,alertes:r.journal.filter(e=>e.niveau==='alerte').length,
      signalements:r.journal.filter(e=>e.niveau==='signalement').length,controles:r.controles.length,
      journees:safe(()=>Object.keys(DB.days).length,0),bulletins:safe(()=>(DB.bulletins||[]).length,0)};
    if(donnees){
      const db=safe(()=>JSON.parse(JSON.stringify(DB)),null);
      if(db&&db.s){if('nom' in db.s)db.s.nom='(retiré)'}
      if(db&&Array.isArray(db.bulletins))db.bulletins.forEach(b=>{delete b._ocrDebug});
      r.donnees={DB:db,plannings:safe(()=>root.mhPlanningBackup.export(),null),romi:safe(()=>root.mhRomiStore.export(),null),
        decomptesRomi:safe(()=>root.MHRomiJournalier.stock.tous(),null)};
    }
    return r;
  }
  async function completer(r){r.sauvegardeAuto=await safe(()=>root.MHSauvegardeAuto.etat(),null);return r}

  /* ---------- actions (Réglages) ---------- */
  const dlg=()=>root.MHDialogue;
  const informer=(t,m)=>dlg()?dlg().info({titre:t,message:m}):alert(m);
  async function exporter(donnees){
    if(donnees){
      const msg='Le rapport contiendra tes journées, tes réglages (sans ton nom), tes bulletins importés, tes plannings et tes relevés ROMI1. Il sert à rejouer un calcul faux. Ne l’envoie qu’à qui doit corriger l’application.';
      const ok=dlg()?await dlg().confirmer({titre:'Rapport avec mes données',message:msg,action:'Exporter avec mes données',annuler:'Annuler'}):confirm(msg);
      if(!ok)return null;
    }
    const r=await completer(rapport({donnees}));
    const d=new Date(),nom='MesHeures-diagnostic-'+d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+(donnees?'-donnees':'')+'.json';
    const texte=JSON.stringify(r,null,1);
    const via=safe(()=>root.mhDownloadFile(nom,texte,'application/json'),null);
    safe(()=>root.MHJournal.ajouter('info','diagnostic','rapport exporté ('+(donnees?'avec données':'anonyme')+')',''));
    return {nom,via,taille:texte.length,rapport:r};
  }
  async function signaler(){
    let t=null;
    if(dlg()){const v=await dlg().formulaire({titre:'Signaler un problème',message:'Décris ce qui ne va pas, en une phrase. L’heure est notée : elle permet de retrouver le moment exact dans le rapport.',action:'Enregistrer',
      champs:[{nom:'t',libelle:'Ce qui ne va pas',multiligne:true,requis:true,placeholder:'Ex. : le widget n’a pas bougé à 14h'}]});t=v&&v.t}
    else t=prompt('Ce qui ne va pas :');
    if(!t||!String(t).trim())return false;
    root.MHJournal.signaler(t);rendre();
    informer('Signaler un problème','✅ Noté. Exporte le rapport quand tu veux l’envoyer.');return true;
  }
  async function vider(){
    const msg='Le journal des incidents est effacé sur ce téléphone (application et Android). Les journées ne changent pas.';
    const ok=dlg()?await dlg().confirmer({titre:'Vider le journal',message:msg,action:'Vider',annuler:'Garder'}):confirm(msg);
    if(!ok)return false;
    root.MHJournal.vider();safe(()=>root.MesHeuresAndroid.journalNatifVider());voir=false;rendre();return true;
  }
  let voir=false;
  function basculer(){voir=!voir;rendre()}

  /* ---------- carte ---------- */
  function html(){
    const j=safe(()=>root.MHJournal.lire(),[]),c=controles();
    const n=x=>j.filter(e=>e.niveau===x).reduce((a,e)=>a+(e.n||1),0);
    const err=n('erreur'),al=n('alerte'),sig=j.filter(e=>e.niveau==='signalement').length,der=j.length?j[j.length-1]:null;
    let h='<div class="card mh38d" data-k="diagnostic"><h2>🩺 Diagnostic</h2>'+
      '<p data-k="resume">'+(j.length?err+' erreur'+(err>1?'s':'')+', '+al+' alerte'+(al>1?'s':'')+(sig?', '+sig+' signalement'+(sig>1?'s':''):'')+' enregistrées · dernière le '+esc(horo(der.t).slice(8,10)+'/'+horo(der.t).slice(5,7)+' à '+horo(der.t).slice(11,16)):'Aucun incident enregistré.')+
      (c.length?'<br>'+c.length+' point'+(c.length>1?'s':'')+' de cohérence à vérifier dans les journées ou les réglages.':'')+'</p>'+
      '<p class="mut">Un problème ? Signale-le, puis exporte le rapport et envoie le fichier. « Anonyme » : ni nom ni montant, les journées n’y figurent que par leurs anomalies. « Avec mes données » : pour un calcul faux.</p>'+
      '<div class="mh38d-b"><button type="button" data-k="signaler" onclick="MHDiagnostic.signaler()">✍️ Signaler un problème</button>'+
      '<button type="button" class="g" data-k="exporter" onclick="MHDiagnostic.exporter(false)">Exporter le rapport (anonyme)</button>'+
      '<button type="button" class="g" data-k="exporter-donnees" onclick="MHDiagnostic.exporter(true)">Exporter avec mes données</button>'+
      '<button type="button" class="g" data-k="voir" onclick="MHDiagnostic.basculer()">'+(voir?'Masquer le journal':'Voir le journal')+'</button></div>';
    if(voir){
      h+='<ul class="mh38d-j" data-k="journal">'+(j.length?j.slice(-30).reverse().map(e=>'<li data-niveau="'+esc(e.niveau)+'"><b>'+esc(horo(e.t).slice(5,16).replace('-','/'))+'</b> '+
        (e.niveau==='signalement'?'✍️ ':e.niveau==='erreur'?'🔴 ':e.niveau==='alerte'?'🟠 ':'ℹ️ ')+esc(e.message)+(e.n>1?' (×'+e.n+')':'')+(e.ecran?' <small>'+esc(e.ecran)+'</small>':'')+'</li>').join(''):'<li>Journal vide.</li>')+'</ul>'+
        (c.length?'<ul class="mh38d-j" data-k="controles">'+c.slice(0,30).map(x=>'<li>'+esc((x.date?x.date.split('-').reverse().join('/')+' · ':'')+x.texte)+'</li>').join('')+'</ul>':'')+
        (j.length?'<button type="button" class="g" data-k="vider" onclick="MHDiagnostic.vider()">Vider le journal</button>':'');
    }
    return h+'</div>';
  }
  function rendre(){
    try{
      const sec=document.getElementById('s-reg');if(!sec)return;
      if(!document.getElementById('mh38dCss')){const s=document.createElement('style');s.id='mh38dCss';s.textContent=
        '.mh38d .mh38d-b{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.mh38d .mh38d-b button{flex:1 1 150px;min-height:44px;margin:0}'+
        '.mh38d .mh38d-j{margin:10px 0 0;padding-left:18px;font-size:12.5px}.mh38d .mh38d-j li{margin:4px 0;overflow-wrap:anywhere}.mh38d .mh38d-j small{color:var(--dim)}'+
        '.mh38d [data-k="vider"]{margin-top:8px;min-height:44px}';document.head.appendChild(s)}
      const t=document.createElement('div');t.innerHTML=html();const neuf=t.firstChild,ancien=sec.querySelector('[data-k="diagnostic"]');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.replaceWith(neuf)}
      else{const sv=sec.querySelector('[data-k="sauvegarde-auto"]');sv?sv.after(neuf):sec.insertBefore(neuf,sec.firstChild)}
    }catch(e){console.warn('MesHeures diagnostic',e)}
  }
  if(root.document&&root.document.addEventListener){
    const boot=()=>setTimeout(rendre,600);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')rendre()});
    document.addEventListener('mh30:data-invalidated',()=>setTimeout(rendre,50));
  }
  root.MHDiagnostic={version:V,FORMAT,controles,rapport,exporter,signaler,vider,basculer,rendre,html};
})(typeof window!=='undefined'?window:globalThis);
