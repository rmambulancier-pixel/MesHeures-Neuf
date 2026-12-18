/*
 * MesHeures V38.0.0 (chantier 5) : sauvegarde automatique chiffrée vers un emplacement choisi une fois (Google Drive ou
 * dossier du téléphone, par le sélecteur Android). Les données ne dépendent plus d'un seul téléphone.
 *
 * - Format : celui de « Sauvegarde chiffrée » (MesHeures Encrypted Backup, PBKDF2-SHA256 150 000 tours, AES-256-GCM) :
 *   se restaure par « Restaurer une sauvegarde chiffrée » avec le mot de passe, sur ce téléphone ou un autre.
 * - Mot de passe : demandé une fois, jamais enregistré. Seule la clé dérivée (non exportable, WebCrypto) et son sel sont
 *   gardés sur l'appareil (IndexedDB). Mot de passe perdu = sauvegarde illisible (dit à l'utilisateur).
 * - Quand : 90 s après la dernière modification, au passage en arrière-plan si une sauvegarde attend, et à l'ouverture
 *   si la dernière date de plus de 24 h. Rien n'est réécrit si les données n'ont pas changé (empreinte SHA-256).
 * - Android (SauvegardeAuto.java) écrit le texte chiffré dans le fichier choisi ; il refuse tout contenu non chiffré.
 * - Réussite : date de dernier export (DB.exp) mise à jour, comme un export manuel (Smart Control « Sauvegarde externe »).
 */
(function(root){
  'use strict';
  const V='1.0.0',BASE='mh_sauvegarde_v38',MAGASIN='cle',DELAI=90000,JOUR=864e5,ITER=150000,FORMAT='MesHeures Encrypted Backup';
  const LS={emp:'mh38s_empreinte',ok:'mh38s_ok',err:'mh38s_erreur'};
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const lsGet=k=>safe(()=>localStorage.getItem(k),null),lsSet=(k,v)=>safe(()=>localStorage.setItem(k,v));
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const b64=u=>{const b=new Uint8Array(u);let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s)};
  const pont=()=>safe(()=>{const b=root.MesHeuresAndroid;return b&&typeof b.sauvegardeEcrire==='function'&&typeof b.sauvegardeEtat==='function'?b:null},null);
  const appVersion=()=>safe(()=>document.querySelector('meta[name="application-version"]').getAttribute('content'),'inconnue')||'inconnue';

  /* ---------- clé (IndexedDB) ---------- */
  function idb(){return new Promise((res,rej)=>{const r=indexedDB.open(BASE,1);r.onupgradeneeded=()=>r.result.createObjectStore(MAGASIN);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
  async function cleLire(){try{const db=await idb();return await new Promise(res=>{const t=db.transaction(MAGASIN,'readonly').objectStore(MAGASIN).get('k');t.onsuccess=()=>res(t.result||null);t.onerror=()=>res(null)})}catch(e){return null}}
  async function cleEcrire(v){const db=await idb();await new Promise((res,rej)=>{const t=db.transaction(MAGASIN,'readwrite');v==null?t.objectStore(MAGASIN).delete('k'):t.objectStore(MAGASIN).put(v,'k');t.oncomplete=res;t.onerror=()=>rej(t.error)})}
  async function deriver(mdp,sel){
    const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(mdp),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt:sel,iterations:ITER,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt']);
  }
  async function definirCle(mdp){
    if(!mdp||String(mdp).length<8)throw new Error('Mot de passe trop court (8 caractères au moins).');
    const sel=crypto.getRandomValues(new Uint8Array(16)),key=await deriver(String(mdp),sel);
    await cleEcrire({key,sel:b64(sel),iterations:ITER,le:new Date().toISOString()});lsSet(LS.emp,'');return true;
  }

  /* ---------- contenu ---------- */
  function contenu(){
    return {format:FORMAT,version:appVersion(),createdAt:new Date().toISOString(),formatVersion:safe(()=>root.mhV30RestoreCore.FORMAT_VERSION,null),
      data:DB,romiMaster:safe(()=>root.mhRomiStore.export(),null),plannings:safe(()=>root.mhPlanningBackup.export(),null),auto:true};
  }
  async function empreinte(){
    const c=contenu(),d=Object.assign({},c.data);delete d.exp;   /* la date d'export n'est pas une donnée : pas de boucle */
    const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([d,c.romiMaster,c.plannings])));
    return b64(h);
  }
  async function chiffrer(cle){
    const payload=contenu(),iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},cle.key,new TextEncoder().encode(JSON.stringify(payload)));
    /* mêmes champs que la sauvegarde chiffrée manuelle (app-evidence.js) : restaurable par le même écran */
    return JSON.stringify({format:FORMAT,version:payload.version,createdAt:payload.createdAt,kdf:'PBKDF2-SHA256',iterations:cle.iterations||ITER,cipher:'AES-256-GCM',
      salt:cle.sel,iv:b64(iv),ciphertext:b64(ct),auto:true});
  }

  /* ---------- état ---------- */
  function etatNatif(){const b=pont();if(!b)return null;const v=String(safe(()=>b.sauvegardeEtat(),'0|||')).split('|');
    return {choisi:v[0]==='1',nom:v[1]||'',ok:Number(v[2])||0,erreur:v[3]||''}}
  async function etat(){
    const n=etatNatif(),c=await cleLire();
    return {android:!!n,emplacement:n&&n.choisi?n.nom||'fichier choisi':null,cle:!!c,cleLe:c&&c.le||null,
      ok:Math.max(n?n.ok:0,Number(lsGet(LS.ok))||0)||0,erreur:(n&&n.erreur)||lsGet(LS.err)||'',active:!!(n&&n.choisi&&c)};
  }

  /* ---------- sauvegarde ---------- */
  let enCours=null,minuterie=0,attente=false;
  async function sauvegarder(force){
    if(enCours)return enCours;
    enCours=(async()=>{
      const b=pont();if(!b)return {ok:false,raison:'android'};
      const n=etatNatif();if(!n||!n.choisi)return {ok:false,raison:'emplacement'};
      const c=await cleLire();if(!c)return {ok:false,raison:'mot de passe'};
      if(typeof DB==='undefined'||!DB)return {ok:false,raison:'données'};
      const e=await empreinte();
      if(!force&&e===lsGet(LS.emp)){attente=false;return {ok:true,inchange:true}}
      const texte=await chiffrer(c),err=String(safe(()=>b.sauvegardeEcrire(texte),'pont indisponible')||'');
      if(err){lsSet(LS.err,err);rendre();return {ok:false,raison:err}}
      lsSet(LS.emp,e);lsSet(LS.ok,String(Date.now()));lsSet(LS.err,'');attente=false;
      /* V40.1 : Android a relu le fichier à l'identique (SauvegardePlan.relecture) avant de répondre « réussi » */
      if(typeof b.sauvegardeVerifiee!=='function'||safe(()=>b.sauvegardeVerifiee(),false))lsSet('mh38s_verifiee',String(Date.now()));
      /* V39.0.2 : copie hors de l'application faite : copies internes réduites aux 2 plus récentes (app-backup.js) */
      safe(()=>root.mhV30BackupPrune&&root.mhV30BackupPrune());
      /* comme un export manuel : « Sauvegarde externe » du Smart Control */
      safe(()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');DB.exp=p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear();save()});
      rendre();return {ok:true,taille:texte.length};
    })().finally(()=>{enCours=null});
    return enCours;
  }
  function planifier(){attente=true;if(minuterie)clearTimeout(minuterie);minuterie=setTimeout(()=>{minuterie=0;sauvegarder(false)},DELAI)}

  /* ---------- actions (Réglages) ---------- */
  const dlg=()=>root.MHDialogue;
  const informer=(t,m)=>dlg()?dlg().info({titre:t,message:m}):alert(m);
  async function motDePasse(){
    let v=null;
    if(dlg())v=await dlg().formulaire({titre:'Mot de passe de la sauvegarde automatique',
      message:'Il chiffre chaque sauvegarde et sera demandé pour la restaurer (« Restaurer une sauvegarde chiffrée »). Il n’est enregistré nulle part : sans lui, la sauvegarde est illisible. Note-le en lieu sûr.',
      action:'Enregistrer',champs:[{nom:'p',libelle:'Mot de passe (8 caractères au moins)',type:'password',requis:true,autocomplete:'new-password'},{nom:'p2',libelle:'Confirme le mot de passe',type:'password',requis:true,autocomplete:'new-password'}],
      valider:x=>String(x.p).length<8?'❌ 8 caractères au moins.':x.p!==x.p2?'❌ Les mots de passe ne correspondent pas.':null});
    else{const p=prompt('Mot de passe de la sauvegarde automatique (8 caractères au moins) :');if(!p)return false;if(prompt('Confirme le mot de passe :')!==p){alert('❌ Les mots de passe ne correspondent pas.');return false}v={p}}
    if(!v)return false;
    await definirCle(v.p);await rendre();
    if(etatNatif()&&etatNatif().choisi){const r=await sauvegarder(true);informer('Sauvegarde automatique',r.ok?'✅ Mot de passe enregistré, première sauvegarde faite.':'❌ Sauvegarde impossible : '+r.raison)}
    return true;
  }
  function choisir(){const b=pont();if(!b||typeof b.sauvegardeChoisir!=='function')return false;b.sauvegardeChoisir();return true}
  async function choisi(ok){rendre();if(!ok)return;const c=await cleLire();
    if(!c){await motDePasse();return}
    const r=await sauvegarder(true);informer('Sauvegarde automatique',r.ok?'✅ Emplacement enregistré, sauvegarde faite.':'❌ Sauvegarde impossible : '+r.raison)}
  async function maintenant(){const r=await sauvegarder(true);informer('Sauvegarde automatique',r.ok?'✅ Sauvegarde faite.':r.raison==='mot de passe'?'Définis d’abord le mot de passe.':r.raison==='emplacement'?'Choisis d’abord l’emplacement.':'❌ Sauvegarde impossible : '+r.raison);return r}
  async function arreter(){
    const msg='La sauvegarde automatique s’arrête : l’emplacement et la clé sont oubliés sur ce téléphone. Le fichier déjà écrit reste où il est.';
    const ok=dlg()?await dlg().confirmer({titre:'Arrêter la sauvegarde automatique',message:msg,action:'Arrêter',annuler:'Continuer'}):confirm(msg);
    if(!ok)return false;
    safe(()=>pont().sauvegardeOublier());await cleEcrire(null);[LS.emp,LS.ok,LS.err].forEach(k=>lsSet(k,''));await rendre();return true;
  }

  /* ---------- carte (Réglages) ---------- */
  const quand=ms=>{if(!ms)return 'jamais';const d=new Date(ms),p=n=>String(n).padStart(2,'0');return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear()+' à '+p(d.getHours())+':'+p(d.getMinutes())};
  function html(e){
    let h='<div class="card mh38s" data-k="sauvegarde-auto"><h2>☁️ Sauvegarde automatique</h2>';
    if(!e.android)return h+'<p class="mut" data-k="indisponible">Disponible dans l’application Android : sauvegarde chiffrée réécrite automatiquement dans le fichier de ton choix (Google Drive ou dossier du téléphone).</p></div>';
    h+='<div class="al '+(e.active?(e.erreur?'b':'k'):'i')+'" data-k="statut">'+(e.active
      ?(e.erreur?'❌ Dernière tentative en échec : '+esc(e.erreur)+'.<br>':'✅ Active.<br>')+'Fichier : <b>'+esc(e.emplacement)+'</b><br>Dernière sauvegarde : '+quand(e.ok)
      :'Inactive. '+(e.emplacement?'Emplacement choisi ('+esc(e.emplacement)+'), mot de passe à définir.':e.cle?'Mot de passe défini, emplacement à choisir.':'Choisis un emplacement puis un mot de passe.'))+'</div>';
    h+='<p class="mut">Chiffrée avec ton mot de passe (jamais enregistré), réécrite 90 s après chaque modification. Pour Google Drive : choisis « Drive » dans le sélecteur, puis le dossier. Restauration : « Restaurer une sauvegarde chiffrée » avec le même mot de passe.</p>';
    h+='<div class="row mh38s-b"><button type="button" data-k="choisir" onclick="MHSauvegardeAuto.choisir()">'+(e.emplacement?'Changer l’emplacement':'Choisir l’emplacement')+'</button>'+
      '<button type="button" class="g" data-k="mot-de-passe" onclick="MHSauvegardeAuto.motDePasse()">'+(e.cle?'Changer le mot de passe':'Définir le mot de passe')+'</button></div>';
    if(e.active)h+='<div class="row mh38s-b"><button type="button" class="g" data-k="maintenant" onclick="MHSauvegardeAuto.maintenant()">Sauvegarder maintenant</button>'+
      '<button type="button" class="g" data-k="arreter" onclick="MHSauvegardeAuto.arreter()">Arrêter</button></div>';
    return h+'</div>';
  }
  async function rendre(){
    try{
      const sec=document.getElementById('s-reg');if(!sec)return;
      if(!document.getElementById('mh38sCss')){const s=document.createElement('style');s.id='mh38sCss';s.textContent='.mh38s .mh38s-b{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.mh38s .mh38s-b button{flex:1 1 150px;min-height:44px;margin:0}';document.head.appendChild(s)}
      const t=document.createElement('div');t.innerHTML=html(await etat());const neuf=t.firstChild,ancien=sec.querySelector('[data-k="sauvegarde-auto"]');
      if(ancien){if(ancien.innerHTML!==neuf.innerHTML)ancien.replaceWith(neuf)}else sec.insertBefore(neuf,sec.firstChild);
    }catch(e){console.warn('MesHeures sauvegarde',e)}
  }

  if(root.document&&root.document.addEventListener){
    const boot=async()=>{rendre();const e=await etat();if(e.active&&Date.now()-e.ok>JOUR)sauvegarder(false)};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,500),{once:true});else setTimeout(boot,500);
    document.addEventListener('mh30:data-invalidated',()=>{if(etatNatif()&&etatNatif().choisi)planifier()});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&attente){if(minuterie){clearTimeout(minuterie);minuterie=0}sauvegarder(false)}else if(document.visibilityState==='visible')rendre()});
  }
  root.MHSauvegardeAuto={version:V,DELAI,etat,sauvegarder,definirCle,motDePasse,choisir,choisi,maintenant,arreter,rendre,html,_contenu:contenu};
})(typeof window!=='undefined'?window:globalThis);
