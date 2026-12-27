/*
 * MesHeures V40.4.0 — Lien avec Coffre (demande de Coffre du 23/12/2026, contrat docs/echange-applications.md de Coffre).
 *
 * Coffre 2.1.0 ouvre à MesHeures deux tables en lecture seule, si le lien MesHeures est activé dans Coffre :
 *  - agenda : audiences et rendez-vous à venir. Un rendez-vous qui tombe un jour de garde (journée saisie, service
 *    programmé ou planning Prévu, même règle que le widget : MHWidget.planDuJour) est signalé sur l'Accueil ;
 *  - documents : bulletins, ROMI1 et plannings rangés dans Coffre. Chaque document est montré avant d'être enregistré,
 *    par le lecteur habituel de son genre ; son empreinte SHA-256 est retenue pour ne jamais le reprendre deux fois.
 *
 * La lecture se fait côté Android (pont MesHeuresCoffre, fil d'arrière-plan, paquet et certificat de Coffre vérifiés).
 * Rien n'est deviné : une heure ou une période absente reste absente. Rien n'est écrit dans les journées : un bulletin
 * s'enregistre comme un bulletin choisi à la main, un ROMI1 par l'écran ROMI1 (bouton Enregistrer), un planning rejoint
 * les sources du Planning sans créer de fiche.
 */
(function(root){
  'use strict';
  const V='1.0.0';   // version du module (celle de l'application est dans version.properties)
  const LS={cache:'mh404_coffre_cache',repris:'mh404_coffre_repris'};
  const RELIRE_MS=15*60*1000;
  const GENRES={bulletin:'Bulletin',romi:'Relevé ROMI1',planning:'Planning'};
  const JOURS=['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'];
  const MOIS=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
  const MOIS_LONGS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];

  const safe=(f,d)=>{try{const v=f();return v===undefined?d:v}catch(e){return d}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const lire=(k,d)=>safe(()=>{const v=JSON.parse(localStorage.getItem(k)||'null');return v&&typeof v==='object'?v:d},d);
  const ecrire=(k,v)=>safe(()=>{localStorage.setItem(k,JSON.stringify(v));return true},false);
  const p2=n=>String(n).padStart(2,'0');
  function auj(){const d=new Date();return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
  function dateCourte(k){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k||''));if(!m)return '';
    const d=new Date(+m[1],+m[2]-1,+m[3]);return JOURS[d.getDay()]+' '+(+m[3])+' '+MOIS[+m[2]-1]}
  function dateFr(k){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k||''));return m?m[3]+'/'+m[2]+'/'+m[1]:''}
  function heure(h){const m=/^(\d{2}):(\d{2})$/.exec(String(h||''));return m?(+m[1])+'h'+m[2]:''}
  function taille(n){n=Number(n)||0;return n<1024?n+' o':n<1048576?Math.round(n/1024)+' ko':(n/1048576).toFixed(1).replace('.',',')+' Mo'}
  function periode(d){return d&&d.debut&&d.fin?'du '+dateFr(d.debut)+' au '+dateFr(d.fin):'période non écrite'}
  function moisLong(m){const x=/^(\d{4})-(\d{2})$/.exec(String(m||''));return x?MOIS_LONGS[+x[2]-1]+' '+x[1]:''}

  /* ---------------- état ---------------- */
  function pont(){const A=root.MesHeuresCoffre;return A&&['coffreEtat','coffreLire','coffreDocument'].every(f=>typeof A[f]==='function')?A:null}
  let cache=lire(LS.cache,{});
  let repris=lire(LS.repris,{});
  let lecture=0,enCours=null,message=null,romiAttendu=null;

  function etat(){const A=pont();return A?safe(()=>String(A.coffreEtat()),'absent'):null}

  /* Lecture des deux tables ; la réponse arrive par natif(). Coffre journalise chaque lecture : pas plus d'une fois par quart d'heure hors demande. */
  function rafraichir(force){
    const A=pont();if(!A)return false;
    if(!force&&Date.now()-lecture<RELIRE_MS)return false;
    lecture=Date.now();
    const e=etat();cache.etat=e;
    if(e!=='ok'){ecrire(LS.cache,cache);rendre();return false}
    safe(()=>{A.coffreLire('agenda');A.coffreLire('documents')});
    return true;
  }

  function natif(json){
    const r=safe(()=>typeof json==='string'?JSON.parse(json):json,null);if(!r||typeof r!=='object')return;
    if(r.evenement==='table'){
      if(r.ok&&r.donnees){
        cache.etat='ok';delete cache.message;
        if(r.table==='agenda')cache.agenda={genere:r.donnees.genere||null,luLe:new Date().toISOString(),rendezVous:Array.isArray(r.donnees.rendezVous)?r.donnees.rendezVous:[]};
        if(r.table==='documents')cache.documents={genere:r.donnees.genere||null,luLe:new Date().toISOString(),liste:Array.isArray(r.donnees.documents)?r.donnees.documents:[]};
      }else{
        cache.etat=r.raison||'indisponible';
        if(r.message)cache.message=String(r.message);
        /* lien coupé ou Coffre retiré : on n'affiche plus d'anciennes données comme si elles étaient à jour */
        if(r.raison==='coupe'||r.raison==='absent'||r.raison==='certificat'){delete cache.agenda;delete cache.documents}
      }
      ecrire(LS.cache,cache);rendre();
      return;
    }
    if(r.evenement==='document'&&enCours&&enCours.sha256===r.sha256){
      const doc=enCours;
      if(!r.ok){enCours=null;
        if(r.raison==='coupe'){cache.etat='coupe';cache.message=r.message||'Le lien avec Coffre est coupé.';delete cache.agenda;delete cache.documents;ecrire(LS.cache,cache)}
        message={ton:'w',texte:raisonTexte(r.raison,r.message)};rendre();return}
      ouvrirFichier(doc,r.base64).catch(e=>{message={ton:'w',texte:'Lecture impossible : '+(e&&e.message||e)};enCours=null;rendre()});
    }
  }

  function raisonTexte(raison,msg){
    return ({
      absent:'Coffre n’est pas installé sur ce téléphone.',
      ancien:'Ce Coffre ne propose pas encore le lien direct : il faut Coffre 2.1.0.',
      certificat:'Le certificat de Coffre n’est pas celui attendu : rien n’est lu.',
      coupe:msg||'Le lien avec Coffre est coupé.',
      illisible:'Réponse de Coffre illisible : rien n’est repris.',
      empreinte:'Le fichier reçu ne correspond pas à son empreinte : rien n’est importé.',
      vide:'Coffre n’a renvoyé aucun contenu pour ce document.',
      'trop-gros':'Document trop volumineux (20 Mo au maximum).',
      indisponible:'Coffre n’a pas répondu. Réessaie dans un instant.'
    })[raison]||'Coffre n’a pas répondu.';
  }

  /* ---------------- documents ---------------- */
  function dejaRepris(d){
    if(repris[d.sha256])return true;
    /* planning déjà importé à la main : même empreinte, il n'est pas proposé une seconde fois */
    return d.genre==='planning'&&!!safe(()=>root.MHPlanning.store().importParEmpreinte(d.sha256),null);
  }
  function aImporter(){const l=cache.etat==='ok'&&cache.documents?cache.documents.liste:[];return l.filter(d=>GENRES[d.genre]&&!dejaRepris(d))}
  function marquer(d){repris[d.sha256]={le:new Date().toISOString(),genre:d.genre};ecrire(LS.repris,repris)}

  function importer(sha){
    const A=pont();if(!A||enCours)return false;
    const d=aImporter().find(x=>x.sha256===sha);if(!d)return false;
    enCours=d;message={ton:'i',texte:'Lecture du document dans Coffre…'};rendre();
    A.coffreDocument(d.uri,d.sha256);
    return true;
  }

  function octets(b64){const s=atob(String(b64||''));const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u}
  function nomFichier(d){const ext=d.mime==='application/pdf'?'pdf':d.mime.split('/')[1]==='jpeg'?'jpg':d.mime.split('/')[1];
    return 'coffre-'+d.genre+(d.debut?'-'+d.debut:'')+'.'+ext}

  async function ouvrirFichier(d,b64){
    const file=new File([octets(b64)],nomFichier(d),{type:d.mime});
    if(d.genre==='bulletin')return bulletin(d,file);
    if(d.genre==='romi')return romi(d,file);
    if(d.genre==='planning')return planning(d,file);
  }

  const D=()=>root.MHDialogue;
  async function confirmer(o){return D()?D().confirmer(o):root.confirm([o.titre,o.message].filter(Boolean).join('\n\n'))}

  /* Bulletin : lu par le lecteur spécialisé, montré, enregistré seulement après confirmation. */
  async function bulletin(d,file){
    if(typeof root.mhLireBulletin!=='function'||typeof root.mhEnregistrerBulletin!=='function')throw new Error('lecteur de bulletin indisponible');
    message={ton:'i',texte:'Lecture du bulletin…'};rendre();
    const res=await root.mhLireBulletin(file),f=res.fields||{};
    const nb=v=>Number.isFinite(Number(v))&&v!==null&&v!==''?Number(v):null;
    const eur=v=>nb(v)==null?'non lu':nb(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
    const hh=v=>nb(v)==null?'non lu':nb(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' h';
    const deja=f.mois&&safe(()=>DB.bulletins.some(b=>b.mois===f.mois),false);
    const lignes=['Mois : '+(moisLong(f.mois)||'non lu'),'Brut : '+eur(f.brut),'Net : '+eur(f.net),'HS 25 % : '+hh(f.hs25H),'HS 50 % : '+hh(f.hs50H),
      'Paniers : '+(nb(f.irN)==null?'non lu':nb(f.irN)+' IR')+', '+(nb(f.iruN)==null?'non lu':nb(f.iruN)+' IRU')];
    if(deja)lignes.push('','Remplace le bulletin de '+moisLong(f.mois)+' déjà enregistré.');
    /* période annoncée par Coffre différente du mois lu : le bulletin fait foi, l'écart est montré */
    if(f.mois&&d.debut&&d.debut.slice(0,7)!==f.mois)lignes.push('','Coffre le range '+periode(d)+' ; le bulletin indique '+moisLong(f.mois)+'.');
    enCours=null;message=null;rendre();
    const ok=await confirmer({titre:'Bulletin venu de Coffre',message:lignes.join('\n'),action:'Enregistrer le bulletin'});
    if(!ok){message={ton:'i',texte:'Bulletin non enregistré.'};rendre();return}
    root.mhEnregistrerBulletin(res);marquer(d);
    message={ton:'ok',texte:'Bulletin de '+(moisLong(f.mois)||'mois non lu')+' enregistré.'};rendre();
  }

  /* ROMI1 : ouvert dans l'écran ROMI1, qui montre les valeurs lues ; repris quand l'utilisateur l'y enregistre. */
  async function romi(d,file){
    const go=typeof root.tab==='function'?root.tab:null;if(go)go('romi');
    await new Promise(r=>setTimeout(r,0));
    const inp=document.getElementById('mhRomiFile');
    if(!inp||typeof DataTransfer!=='function')throw new Error('écran ROMI1 indisponible');
    const dt=new DataTransfer();dt.items.add(file);inp.files=dt.files;
    romiAttendu=d;enCours=null;
    inp.dispatchEvent(new Event('change',{bubbles:true}));
    message={ton:'i',texte:'Relevé ouvert dans l’écran ROMI1 : vérifie les valeurs lues, puis Enregistrer.'};rendre();
  }

  /* Planning : rangé dans les sources du Planning (comme un fichier choisi), sans créer de fiche ni toucher aux journées. */
  async function planning(d,file){
    const I=root.MHPlanningImport;if(!I||typeof I.importer!=='function')throw new Error('module Planning indisponible');
    enCours=null;message=null;rendre();
    const ok=await confirmer({titre:'Planning venu de Coffre',
      message:[(d.mime==='application/pdf'?'PDF':'Image')+' · '+taille(d.taille),'Période : '+periode(d),'',
        'Le fichier rejoint les sources du Planning. Aucune journée n’est modifiée.'].join('\n'),action:'Importer'});
    if(!ok){message={ton:'i',texte:'Planning non importé.'};rendre();return}
    const r=await I.importer(file,{sourceType:'fichier'});
    if(r&&(r.statut==='ok'||r.statut==='doublon')){marquer(d);
      message={ton:'ok',texte:r.statut==='ok'?'Planning importé : il est dans Planning, prêt à être lu.':r.message};rendre();return}
    message={ton:'w',texte:(r&&r.message)||'Import du planning impossible.'};rendre();
  }

  /* ---------------- agenda ---------------- */
  function gardeDu(k){
    const p=safe(()=>root.MHWidget.planDuJour(k),null);
    return p&&(p.type==='T'||p.type==='NUIT')?p:null;
  }
  function conflits(){
    if(cache.etat!=='ok'||!cache.agenda)return [];
    const a=auj();
    return cache.agenda.rendezVous.filter(r=>r&&r.jour>=a).map(r=>{const g=gardeDu(r.jour);return g?{rdv:r,garde:g}:null}).filter(Boolean)
      .sort((x,y)=>(x.rdv.jour+(x.rdv.heure||'')).localeCompare(y.rdv.jour+(y.rdv.heure||'')));
  }
  function conflitTexte(c){
    const g=c.garde,hor=g.deb&&g.fin?heure(g.deb)+' à '+heure(g.fin):'horaires non saisis';
    return c.rdv.nature+' '+dateCourte(c.rdv.jour)+(c.rdv.heure?' à '+heure(c.rdv.heure):'')+' · '+(g.type==='NUIT'?'nuit':'garde')+' '+hor;
  }

  /* ---------------- affichage ---------------- */
  /* Accueil : seulement s'il y a quelque chose (rendez-vous un jour de garde, documents à importer). */
  function accueil(){
    if(!pont()||cache.etat!=='ok')return '';
    const c=conflits(),n=aImporter().length;if(!c.length&&!n)return '';
    css();
    return (c.length?'<div class="mh31-card mh404 mh404-conf" data-k="coffre-conflits" data-tone="warn"><b>'+(c.length>1?c.length+' rendez-vous tombent':'Un rendez-vous tombe')+' un jour de garde</b>'+
        c.slice(0,3).map(x=>'<p data-jour="'+esc(x.rdv.jour)+'">'+esc(conflitTexte(x))+'</p>').join('')+(c.length>3?'<p>et '+(c.length-3)+' autre'+(c.length>4?'s':'')+'</p>':'')+'</div>':'')+
      (n?'<button type="button" class="mh31-card mh40r-lien" data-k="coffre-docs" onclick="MHCoffre.ouvrir()"><span>Coffre : '+n+' document'+(n>1?'s':'')+' à importer</span><em>›</em></button>':'');
  }

  function etatTexte(){
    const e=cache.etat;
    if(e==='ok'){const l=cache.documents&&cache.documents.luLe||cache.agenda&&cache.agenda.luLe;
      const t=l?new Date(l):null,k=t&&!isNaN(t)?t.getFullYear()+'-'+p2(t.getMonth()+1)+'-'+p2(t.getDate()):null;
      return {ton:'ok',texte:k?'Lien actif. Dernière lecture '+dateCourte(k)+' à '+t.getHours()+'h'+p2(t.getMinutes())+'.':'Lien actif.'}}
    if(e==='coupe')return {ton:'w',texte:(cache.message||'Le lien avec Coffre est coupé.')+' Pour le rétablir : Coffre, Réglages, « Autres applications », lien MesHeures.'};
    if(!e)return {ton:'i',texte:'Pas encore lu.'};
    return {ton:e==='absent'?'i':'w',texte:raisonTexte(e,cache.message)};
  }

  function reglagesHtml(){
    const s=etatTexte(),docs=aImporter(),c=conflits();
    const nbRepris=cache.etat==='ok'&&cache.documents?cache.documents.liste.filter(dejaRepris).length:0;
    const rdv=cache.etat==='ok'&&cache.agenda?cache.agenda.rendezVous.filter(r=>r.jour>=auj()).length:0;
    return '<div class="card mh404" data-k="coffre"><h2>Coffre</h2>'+
      '<p class="mh404-etat" data-k="coffre-etat" data-etat="'+esc(cache.etat||'')+'" data-ton="'+s.ton+'">'+esc(s.texte)+'</p>'+
      (message?'<p class="mh404-msg" data-k="coffre-message" data-ton="'+message.ton+'">'+esc(message.texte)+'</p>':'')+
      (cache.etat==='ok'?
        '<h3>Documents à importer</h3>'+
        (docs.length?'<ul class="mh404-l">'+docs.map(d=>'<li data-k="coffre-doc" data-genre="'+esc(d.genre)+'"><span><b>'+esc(GENRES[d.genre])+'</b><small>'+esc(periode(d))+' · '+esc(taille(d.taille))+'</small></span>'+
          '<button type="button" data-k="coffre-importer"'+(enCours?' disabled':'')+' onclick="MHCoffre.importer(\''+esc(d.sha256)+'\')">Voir et importer</button></li>').join('')+'</ul>'
          :'<p class="mh404-vide">Aucun nouveau document.</p>')+
        (nbRepris?'<p class="mh404-vide">'+nbRepris+' déjà repris : ils ne sont pas proposés une seconde fois.</p>':'')+
        '<h3>Rendez-vous</h3><p class="mh404-vide" data-k="coffre-rdv">'+(rdv?rdv+' à venir'+(c.length?', dont '+c.length+' un jour de garde.':', aucun un jour de garde.'):'Aucun rendez-vous à venir.')+'</p>'+
        (c.length?'<ul class="mh404-l">'+c.map(x=>'<li data-k="coffre-conflit"><span>'+esc(conflitTexte(x))+'</span></li>').join('')+'</ul>':'')
      :'')+
      (cache.etat!=='absent'?'<button type="button" class="g" data-k="coffre-actualiser" onclick="MHCoffre.rafraichir(true)">Relire Coffre</button>':'')+
    '</div>';
  }

  function css(){if(!root.document||document.getElementById('mh404Css'))return;const s=document.createElement('style');s.id='mh404Css';s.textContent=
    '.mh404 h3{font-size:14px;margin:12px 0 4px}.mh404 p[data-ton="w"]{color:var(--warn,#b26a00)}.mh404 .mh404-vide{color:var(--dim);font-size:13px;margin:4px 0}'+
    '.mh404-l{list-style:none;margin:4px 0 8px;padding:0}.mh404-l li{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line)}'+
    '.mh404-l li:first-child{border-top:none}.mh404-l li>span{flex:1;min-width:0}.mh404-l small{display:block;color:var(--dim);font-size:12px}'+
    '.mh404-l button{min-height:44px;white-space:nowrap}.mh404>button.g{width:100%;min-height:48px;margin-top:8px}'+
    '.mh404-conf{border-left:3px solid var(--warn,#b26a00)}.mh404-conf p{margin:4px 0 0;font-size:13px}';
    document.head.appendChild(s)}

  function rendreReglages(){
    const sec=root.document&&document.getElementById('s-reg');if(!sec||!pont())return;css();
    const t=document.createElement('div');t.innerHTML=reglagesHtml();const neuf=t.firstChild,ancien=sec.querySelector('[data-k="coffre"]');
    if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.innerHTML=neuf.innerHTML}else sec.appendChild(neuf);
  }
  function rendre(){
    safe(()=>rendreReglages());css();
    safe(()=>{if((root.curTab||'home')==='home'&&root.MH31&&typeof root.MH31.renderHome==='function')root.MH31.renderHome()});
  }
  function ouvrir(){
    if(typeof root.tab==='function')root.tab('reg');
    setTimeout(()=>{rendreReglages();const e=document.querySelector('#s-reg [data-k="coffre"]');if(e&&e.scrollIntoView)e.scrollIntoView({block:'start'})},0);
  }

  /* ---------------- démarrage ---------------- */
  if(root.document&&root.document.addEventListener){
    /* ROMI1 ouvert depuis Coffre puis enregistré : repris. Un fichier choisi à la main entre-temps annule l'attente. */
    document.addEventListener('change',e=>{if(e.isTrusted&&e.target&&e.target.id==='mhRomiFile')romiAttendu=null},true);
    document.addEventListener('mh:romi1-saved',()=>{if(romiAttendu){marquer(romiAttendu);romiAttendu=null;message={ton:'ok',texte:'Relevé ROMI1 venu de Coffre enregistré.'};rendre()}});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')rafraichir(false)});
    const boot=()=>{css();rendreReglages();setTimeout(()=>rafraichir(true),1500);
      const sec=document.getElementById('s-reg');
      if(sec&&typeof MutationObserver==='function')new MutationObserver(()=>{if(!sec.querySelector('[data-k="coffre"]'))setTimeout(rendreReglages,60)}).observe(sec,{childList:true})};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0),{once:true});else setTimeout(boot,0);
  }

  root.MHCoffre={version:V,natif,rafraichir,importer,ouvrir,accueil,reglagesHtml,conflits,aImporter,etat:()=>cache.etat||null,
    _test:{dateCourte,heure,taille,periode,octets,nomFichier,raisonTexte,conflitTexte,remettre:()=>{cache={};repris={};lecture=0;enCours=null;message=null;romiAttendu=null}}};
})(typeof window!=='undefined'?window:globalThis);
