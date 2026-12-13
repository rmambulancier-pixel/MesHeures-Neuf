/*
 * MesHeures V40 · E1 : coffre de preuves.
 *
 * Chaque changement d'une journée est inscrit dans un journal en AJOUT SEUL : date de l'inscription, origine (saisie,
 * service automatique, ROMI1, Muse, restauration…), contenu de la journée après le changement, empreinte SHA-256 de ce
 * contenu et empreinte de la ligne précédente (chaîne). Modifier ou retirer une ligne déjà écrite casse la chaîne :
 * MHPreuves.verifier() le détecte et dit où. À l'installation, chaque journée existante est scellée une fois
 * (origine « existant »).
 *
 * Ce que la chaîne prouve : que rien n'a été modifié depuis l'inscription, et l'historique complet des corrections.
 * Ce qu'elle ne prouve pas seule : la date (l'horloge du téléphone n'est pas opposable). D'où l'ancrage : l'empreinte de
 * tête (64 caractères, AUCUNE donnée de paie ni d'heures) est déposée chaque semaine dans le Drive, dossier
 * « MesHeures Preuves » créé par l'application, jamais partagé ; Google date le dépôt.
 *
 * Règles : DB.days n'est jamais modifié ici ; l'enregistrement de l'application n'est jamais bloqué ni ralenti
 * (inscription après coup, erreurs avalées et signalées) ; journée vide créée à l'affichage (REPOS sans rien) = absente.
 * Stockage : IndexedDB « mh_preuves » (journal) ; localStorage « mh_preuves_v40 » (empreintes courantes, tête, ancrages).
 */
(function(root){
  'use strict';
  const V='1.0.0',DBN='mh_preuves',ST='journal',LS='mh_preuves_v40',FORMAT='mesheures-preuves-1';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};

  /* ---------- SHA-256 (FIPS 180-4), synchrone, sans dépendance ---------- */
  const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  function utf8(s){return new TextEncoder().encode(String(s))}
  function sha256(s){
    const m=typeof s==='string'?utf8(s):s,l=m.length,n=((l+9+63)>>6)<<6,b=new Uint8Array(n);b.set(m);b[l]=0x80;
    const dv=new DataView(b.buffer);dv.setUint32(n-8,Math.floor(l/0x20000000));dv.setUint32(n-4,(l<<3)>>>0);
    const H=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),W=new Uint32Array(64);
    const r=(x,c)=>(x>>>c)|(x<<(32-c));
    for(let o=0;o<n;o+=64){
      for(let i=0;i<16;i++)W[i]=dv.getUint32(o+i*4);
      for(let i=16;i<64;i++){const a=W[i-15],c=W[i-2];W[i]=(W[i-16]+(r(a,7)^r(a,18)^(a>>>3))+W[i-7]+(r(c,17)^r(c,19)^(c>>>10)))>>>0}
      let [a,bb,c,d,e,f,g,h]=H;
      for(let i=0;i<64;i++){const t1=(h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+K[i]+W[i])>>>0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&bb)^(a&c)^(bb&c)))>>>0;
        h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=bb;bb=a;a=(t1+t2)>>>0}
      H[0]+=a;H[1]+=bb;H[2]+=c;H[3]+=d;H[4]+=e;H[5]+=f;H[6]+=g;H[7]+=h;
    }
    return Array.from(H,x=>x.toString(16).padStart(8,'0')).join('');
  }

  /* ---------- forme canonique (clés triées, aucune valeur indéfinie) ---------- */
  function canon(v){
    if(v===null||typeof v!=='object')return JSON.stringify(v===undefined?null:v);
    if(Array.isArray(v))return '['+v.map(canon).join(',')+']';
    return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';
  }
  /* journée créée à l'affichage (gd) : REPOS sans horaire, pause, note ni rien d'autre = absente */
  function vide(d){return !d||(d.t==='REPOS'&&Object.keys(d).every(k=>k==='t'||(k==='p'&&(!d.p||!d.p.length))))}
  const contenu=d=>vide(d)?null:canon(d);
  /* empreinte d'une ligne du journal : tout sauf « h », dans la forme canonique */
  function empreinteLigne(e){const x=Object.assign({},e);delete x.h;return sha256(canon(x))}

  /* ---------- stockage ---------- */
  function lireLS(){return safe(()=>JSON.parse(localStorage.getItem(LS)||'null'),null)||{format:FORMAT,courant:{},tete:null,ancrages:[]}}
  function ecrireLS(s){try{localStorage.setItem(LS,JSON.stringify(s));return true}catch(e){signaler('stockage',e);return false}}
  let idb=null;
  function ouvrir(){
    if(idb)return idb;
    idb=new Promise((ok,ko)=>{try{const r=indexedDB.open(DBN,1);r.onupgradeneeded=()=>{r.result.createObjectStore(ST,{keyPath:'n'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)}catch(e){ko(e)}});
    idb.catch(()=>{idb=null});return idb;
  }
  async function ajouter(lignes){
    const db=await ouvrir();
    await new Promise((ok,ko)=>{const t=db.transaction(ST,'readwrite'),s=t.objectStore(ST);lignes.forEach(l=>s.add(l));t.oncomplete=ok;t.onerror=()=>ko(t.error);t.onabort=()=>ko(t.error)});
  }
  async function toutes(){
    const db=await ouvrir();
    return new Promise((ok,ko)=>{const r=db.transaction(ST,'readonly').objectStore(ST).getAll();r.onsuccess=()=>ok(r.result||[]);r.onerror=()=>ko(r.error)});
  }

  /* ---------- inscription ---------- */
  let origineCourante=null,derniereErreur=null,file=Promise.resolve(),pret=false;
  function signaler(ou,e){derniereErreur={ou,message:String(e&&e.message||e),le:new Date().toISOString()}}
  /* origine des changements faits pendant fn() (import ROMI1, Muse, restauration…) */
  function avec(origine,fn){const p=origineCourante;origineCourante=origine;try{return fn()}finally{origineCourante=p}}
  function origineParDefaut(){
    if(origineCourante)return origineCourante;
    const live=safe(()=>root.MH30Live&&root.MH30Live.active&&root.MH30Live.active(),false);
    return live?'service en cours':'saisie';
  }
  /* état réservé en mémoire : les inscriptions s'enchaînent sans attendre l'écriture précédente, sans doublon */
  let mem=null;
  function etatMem(){if(!mem){const s=lireLS();mem={courant:Object.assign({},s.courant),tete:s.tete}}return mem}
  /* empreinte d'une journée, recalculée seulement si son contenu a changé depuis le dernier calcul */
  const cache=new Map();
  function empreinteJour(k,c){if(c==null)return null;const m=cache.get(k);if(m&&m.c===c)return m.h;const h=sha256(c);cache.set(k,{c,h});return h}
  /* compare DB.days à l'état scellé ; retourne les changements à inscrire (synchrone, sans I/O) */
  function differences(courant,origine){
    const days=safe(()=>DB.days,{})||{},vus=new Set(),sorties=[];
    Object.keys(days).sort().forEach(k=>{const c=contenu(days[k]);vus.add(k);const h=empreinteJour(k,c);if((courant[k]||null)!==h)sorties.push({k,contenu:c,hJour:h})});
    Object.keys(courant).sort().forEach(k=>{if(!vus.has(k)&&courant[k]!=null)sorties.push({k,contenu:null,hJour:null})});
    return sorties.map(x=>Object.assign(x,{origine}));
  }
  function inscrire(origine){
    const m=etatMem(),diff=differences(m.courant,origine||origineParDefaut());if(!diff.length)return file;
    const le=new Date().toISOString(),avant=m.tete;let prec=avant?avant.h:null,n=avant?avant.n:0;const lignes=[];
    diff.forEach(x=>{n++;const l={n,le,k:x.k,origine:x.origine,contenu:x.contenu,hJour:x.hJour,prec};l.h=empreinteLigne(l);prec=l.h;lignes.push(l);
      if(l.hJour)m.courant[l.k]=l.hJour;else delete m.courant[l.k]});
    m.tete={n,h:prec,le};
    file=file.then(async()=>{
      const s=lireLS();
      /* la ligne précédente doit être celle enregistrée : sinon (écriture précédente perdue) on n'écrit rien et on recalcule */
      if((s.tete?s.tete.n:0)!==(avant?avant.n:0)||(s.tete?s.tete.h:null)!==(avant?avant.h:null)){mem=null;return}
      await ajouter(lignes);
      lignes.forEach(l=>{if(l.hJour)s.courant[l.k]=l.hJour;else delete s.courant[l.k]});
      s.tete={n,h:prec,le};ecrireLS(s);derniereErreur=null;
      safe(()=>document.dispatchEvent(new CustomEvent('mh40:preuves',{detail:{n,ajoutees:lignes.length}})));
    }).catch(e=>{signaler('inscription',e);mem=null});
    return file;
  }
  /* scellement initial (première ouverture en V40) : chaque journée existante, origine « existant » */
  function initialiser(){
    const s=lireLS();if(s.tete)return file;
    return inscrire('existant');
  }

  /* ---------- vérification ---------- */
  async function verifier(){
    const L=(await toutes()).sort((a,b)=>a.n-b.n),s=lireLS();let prec=null;const etat={};
    for(let i=0;i<L.length;i++){
      const l=L[i];
      if(l.n!==i+1)return {ok:false,n:i+1,raison:'ligne '+(i+1)+' manquante',lignes:L.length};
      if(l.prec!==prec)return {ok:false,n:l.n,raison:'chaînage rompu à la ligne '+l.n,lignes:L.length};
      if(empreinteLigne(l)!==l.h)return {ok:false,n:l.n,raison:'ligne '+l.n+' modifiée après son inscription',lignes:L.length};
      if((l.contenu==null?null:sha256(l.contenu))!==l.hJour)return {ok:false,n:l.n,raison:'contenu de la ligne '+l.n+' altéré',lignes:L.length};
      prec=l.h;if(l.hJour)etat[l.k]=l.hJour;else delete etat[l.k];
    }
    if(s.tete&&(s.tete.n!==L.length||s.tete.h!==prec))return {ok:false,n:L.length,raison:'tête du journal différente de la dernière inscription connue',lignes:L.length};
    /* journées actuelles = dernier état scellé (sinon : changement non encore inscrit) */
    const days=safe(()=>DB.days,{})||{},ecarts=[];
    Object.keys(days).forEach(k=>{const c=contenu(days[k]),h=c==null?null:sha256(c);if((etat[k]||null)!==h)ecarts.push(k)});
    Object.keys(etat).forEach(k=>{if(!(k in days))ecarts.push(k)});
    return {ok:true,lignes:L.length,tete:prec,nonInscrites:[...new Set(ecarts)].sort()};
  }
  async function historique(k){return (await toutes()).filter(l=>l.k===k).sort((a,b)=>a.n-b.n).map(l=>({n:l.n,le:l.le,origine:l.origine,contenu:l.contenu?JSON.parse(l.contenu):null,h:l.hJour}))}

  /* ---------- ancrage : empreinte seule, dans le Drive (natif) ---------- */
  const SEMAINE=7*24*3600e3;
  function charge(){const s=lireLS();return s.tete?{format:FORMAT,application:'MesHeures',creeLe:new Date().toISOString(),lignes:s.tete.n,empreinte:s.tete.h}:null}
  function ancrer(manuel){
    const c=charge();if(!c)return {ok:false,texte:'Journal vide : rien à ancrer.'};
    const s=lireLS(),der=s.ancrages[s.ancrages.length-1];
    if(!manuel&&der&&(Date.now()-Date.parse(der.le)<SEMAINE))return {ok:false,texte:'Déjà ancré cette semaine.'};
    if(!manuel&&der&&der.empreinte===c.empreinte)return {ok:false,texte:'Rien de nouveau depuis le dernier ancrage.'};
    const A=root.MesHeuresAndroid;
    if(!A||typeof A.ancrerPreuves!=='function')return {ok:false,texte:'Ancrage dans le Drive : application Android uniquement.'};
    const r=String(safe(()=>A.ancrerPreuves(JSON.stringify(c)),'refus:pont indisponible'));
    if(!/^ok/.test(r))return {ok:false,texte:r.replace(/^refus:/,'')};
    s.ancrages.push({le:c.creeLe,lignes:c.lignes,empreinte:c.empreinte,etat:'en attente'});s.ancrages=s.ancrages.slice(-60);ecrireLS(s);
    return {ok:true,texte:'Empreinte envoyée dans « MesHeures Preuves » (Drive).'};
  }
  function etatNatif(){return safe(()=>JSON.parse(root.MesHeuresAndroid.etatAncrage()),null)}

  /* ---------- état et carte ---------- */
  function etat(){const s=lireLS();return {tete:s.tete,journees:Object.keys(s.courant).length,ancrages:s.ancrages.slice(),erreur:derniereErreur,natif:etatNatif()}}
  const esc=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dt=iso=>{const d=new Date(iso);return isNaN(d)?'—':d.toLocaleDateString('fr-FR')+' à '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})};
  let derniereVerif=null;
  /* carte compacte : une ligne d'état visible, le détail et les boutons repliés (écran Réglages court, V39.0) */
  function carte(ouvert){
    const e=etat(),t=e.tete,an=e.natif&&e.natif.dernier?e.natif:null,ap=e.ancrages[e.ancrages.length-1];
    const v=derniereVerif?'<span data-k="verif" data-ok="'+(derniereVerif.ok?1:0)+'">'+(derniereVerif.ok?'Chaîne intacte ('+derniereVerif.lignes+' lignes).'+(derniereVerif.nonInscrites.length?' '+derniereVerif.nonInscrites.length+' changement(s) en cours d’inscription.':''):'Chaîne rompue : '+esc(derniereVerif.raison))+'</span>':'';
    return '<div class="card mh40p" data-k="preuves"><h2>Coffre de preuves</h2>'+
      '<p>'+(t?'<b>'+t.n+'</b> inscription'+(t.n>1?'s':'')+' · '+e.journees+' journée'+(e.journees>1?'s':'')+' scellée'+(e.journees>1?'s':''):'<span class="mut">Scellement initial en cours…</span>')+(v?'<br>'+v:'')+'</p>'+
      (e.erreur?'<p class="mh40p-err">Inscription en échec ('+esc(e.erreur.message)+') : elle sera retentée au prochain enregistrement.</p>':'')+
      '<details data-k="preuves-detail"'+(ouvert?' open':'')+'><summary>Vérifier, ancrer</summary>'+
      (t?'<p class="mut">Empreinte de tête <code data-k="tete">'+esc(t.h.slice(0,16))+'…</code> · '+dt(t.le)+'</p>':'')+
      '<p class="mut" data-k="ancrage">'+(an?'Dernier ancrage Drive : '+dt(an.dernier)+(an.fichier?' · '+esc(an.fichier):''):ap?'Ancrage demandé le '+dt(ap.le)+(e.natif&&e.natif.erreur?' · '+esc(e.natif.erreur):''):'Aucun ancrage pour l’instant.')+'</p>'+
      '<div class="mh40p-b"><button type="button" class="g" onclick="MHPreuves.verifierUI()">Vérifier la chaîne</button><button type="button" class="g" onclick="MHPreuves.ancrerUI()">Ancrer maintenant</button></div>'+
      '<p class="mut mh40p-n">Dans le Drive, seule l’empreinte est déposée (aucune heure ni donnée de paie), dans « MesHeures Preuves », jamais partagé.</p></details></div>';
  }
  function rendre(){
    const sec=document.getElementById('s-reg');if(!sec)return;
    const el=sec.querySelector('[data-k="preuves"]'),d=el&&el.querySelector('details'),h=carte(!!(d&&d.open));
    if(el){if(el.outerHTML!==h)el.outerHTML=h}else{const ap=sec.querySelector('[data-k="apparence"]');if(ap)ap.insertAdjacentHTML('afterend',h);else sec.insertAdjacentHTML('beforeend',h)}
  }
  async function verifierUI(){derniereVerif=await verifier().catch(e=>({ok:false,raison:String(e&&e.message||e)}));rendre();return derniereVerif}
  function ancrerUI(){const r=ancrer(true);rendre();const n=document.querySelector('[data-k="preuves"] [data-k="ancrage"]');if(n)n.textContent=r.texte;return r}
  function css(){if(document.getElementById('mh40pCss'))return;const s=document.createElement('style');s.id='mh40pCss';s.textContent=
    '.mh40p p{margin:6px 0}.mh40p code{font-size:12px}.mh40p [data-k="verif"][data-ok="1"]{color:var(--m-p)}.mh40p [data-k="verif"][data-ok="0"],.mh40p-err{color:var(--m-e);font-weight:600}'+
    '.mh40p-b{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}.mh40p-b button{margin:0;min-height:48px;border-radius:24px}.mh40p-n{font-size:12.5px}.mh40p summary{cursor:pointer;color:var(--m-p);font-weight:600;min-height:40px;display:flex;align-items:center}';
    document.head.appendChild(s)}

  /* ---------- branchement ---------- */
  function brancherSave(){
    if(root.__mh40SavePatch||typeof root.save!=='function')return;root.__mh40SavePatch=true;
    const base=root.save;
    root.save=function(){const r=base.apply(this,arguments);if(pret)safe(()=>inscrire());return r};
  }
  /* origines connues : modules qui écrivent des journées pour l'utilisateur */
  function brancherOrigines(){
    const env=(obj,nom,origine)=>{const o=obj&&obj[nom];if(typeof o!=='function'||o.__mh40)return;const w=function(){return avec(origine,()=>o.apply(this,arguments))};w.__mh40=true;obj[nom]=w};
    safe(()=>{env(root.MHControle,'reprendreJour','ROMI1 (horaire repris)');env(root.MHControle,'retablirJour','rétablissement de la saisie')});
    safe(()=>{env(root.MHMuse,'appliquer','Muse (modification confirmée)');env(root.MHMuse,'annuler','Muse (annulation)')});
    safe(()=>{env(root.MHSauvegarde,'restaurer','restauration d’une sauvegarde')});
  }
  function demarrer(){
    css();brancherSave();brancherOrigines();
    initialiser().then(()=>{pret=true;inscrire();rendre();
      /* ancrage hebdomadaire automatique, si le téléphone et Drive le permettent */
      setTimeout(()=>safe(()=>ancrer(false)),4000)});
    const sec=document.getElementById('s-reg');
    if(sec&&root.MutationObserver)new MutationObserver(()=>{if(!sec.querySelector('[data-k="preuves"]'))rendre()}).observe(sec,{childList:true});
    document.addEventListener('mh40:preuves',()=>{const sec2=document.getElementById('s-reg');if(sec2&&sec2.classList.contains('on'))rendre()});
  }
  root.MHPreuves={version:V,FORMAT,sha256,canon,vide,avec,inscrire,verifier,historique,etat,ancrer,charge,verifierUI,ancrerUI,rendre,
    journal:async()=>(await toutes()).map(l=>Object.assign({},l))/* V40 E2 : copie du journal pour le dossier opposable */,
    _test:{empreinteLigne,differences,toutes,attendre:()=>file,oublierMemoire:()=>{mem=null}}};
  if(root.document&&root.document.addEventListener){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(demarrer,900),{once:true});else setTimeout(demarrer,900);
  }
})(typeof window!=='undefined'?window:globalThis);
