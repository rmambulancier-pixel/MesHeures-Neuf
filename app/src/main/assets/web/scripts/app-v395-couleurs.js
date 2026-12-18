/*
 * MesHeures V39.5.1 : couleurs (Material 3 Expressive), au choix dans Réglages › Apparence.
 * Par défaut : couleurs MesHeures (vert d'origine). Au choix : palettes douces (Sobre, Ardoise, Bleu nuit), vives (Violet,
 * Bleu, Orange), « Fond d'écran » (couleurs Material You du téléphone, MesHeuresAndroid.couleursSysteme, Android 14+),
 * « Ta couleur » (teinte choisie + style Doux / Équilibré / Vif, palette construite par material-color-utilities,
 * vendor/material-color). Les palettes remplissent les jetons --m-* de style/v377-m3.css, en clair et en sombre.
 * Apparence seule : seuls les choix de couleur sont enregistrés (localStorage), aucune donnée de travail.
 */
(function(root){
  'use strict';
  const V='1.2.0',KEY='mesheures_couleurs',KEY_PERSO='mesheures_couleurs_perso';
  const PALETTES={"instrument":{"l":{"bg":"f4f5f7","s0":"ffffff","s1":"fafbfc","s2":"ffffff","s3":"f0f2f5","s4":"e8ebef","on":"14171a","onv":"4a525a","out":"6b737b","outv":"dcdfe3","p":"1f4fd1","onp":"ffffff","pc":"e6ecfb","onpc":"15327f","sec":"e9edf5","onsec":"1b2b4f","t":"2c4f8a","tc":"e3ebf7","ontc":"10233f","e":"b3261e","ec":"fde7e5","onec":"5c0b06","w":"a04a07","wc":"fdeee2","onwc":"4a2000","hs50":"a04a07","ok":"1e7a3e"},"d":{"bg":"111316","s0":"0c0e10","s1":"16191c","s2":"1a1d21","s3":"22262b","s4":"2a2f35","on":"eceef0","onv":"b3bac2","out":"8a929a","outv":"353b42","p":"9db8ff","onp":"0c1f55","pc":"23366e","onpc":"dbe4ff","sec":"2a3142","onsec":"dce2f2","t":"a9c1e8","tc":"243650","ontc":"d6e3f8","e":"ffb4ab","ec":"5c1410","onec":"ffdad6","w":"f3b072","wc":"4a2a0e","onwc":"ffdcc2","hs50":"f3b072","ok":"6fcf8e"}},"sobre":{"l":{"bg":"fbf9f7","s0":"ffffff","s1":"f5f3f1","s2":"efeeeb","s3":"e9e8e6","s4":"e3e2e0","on":"1b1c1b","onv":"464745","out":"777775","outv":"c7c6c4","p":"536258","onp":"ffffff","pc":"d6e7da","onpc":"3b4a41","sec":"dce5dd","onsec":"404943","t":"4d6356","tc":"d0e8d8","ontc":"364b3f","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"121413","s0":"0d0e0d","s1":"1b1c1b","s2":"1f201f","s3":"292a29","s4":"343534","on":"e3e2e0","onv":"c7c6c4","out":"91918f","outv":"464745","p":"bacbbf","onp":"25342b","pc":"3b4a41","onpc":"d6e7da","sec":"404943","onsec":"dce5dd","t":"b4ccbc","tc":"364b3f","ontc":"d0e8d8","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"ardoise":{"l":{"bg":"fbf9f9","s0":"ffffff","s1":"f5f3f4","s2":"efedee","s3":"e9e8e8","s4":"e3e2e2","on":"1b1c1c","onv":"464747","out":"777777","outv":"c7c6c7","p":"526067","onp":"ffffff","pc":"d6e5ed","onpc":"3b494f","sec":"dce4e9","onsec":"40484c","t":"4c616b","tc":"cfe6f2","ontc":"354a53","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"121314","s0":"0d0e0f","s1":"1b1c1c","s2":"1f2020","s3":"292a2b","s4":"343535","on":"e3e2e2","onv":"c7c6c7","out":"919091","outv":"464747","p":"bac9d1","onp":"253239","pc":"3b494f","onpc":"d6e5ed","sec":"40484c","onsec":"dce4e9","t":"b4cad5","tc":"354a53","ontc":"cfe6f2","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"nuit":{"l":{"bg":"faf8ff","s0":"ffffff","s1":"f4f3fa","s2":"eeedf4","s3":"e8e7ef","s4":"e2e2e9","on":"1a1b20","onv":"44464f","out":"757780","outv":"c5c6d0","p":"475d91","onp":"ffffff","pc":"d9e2ff","onpc":"2e4578","sec":"dce2f9","onsec":"404659","t":"725572","tc":"fdd7fa","ontc":"593d5a","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"121318","s0":"0c0e13","s1":"1a1b20","s2":"1e1f25","s3":"282a2f","s4":"33353a","on":"e2e2e9","onv":"c5c6d0","out":"8f9099","outv":"44464f","p":"b0c6ff","onp":"142e60","pc":"2e4578","onpc":"d9e2ff","sec":"404659","onsec":"dce2f9","t":"e0bbde","tc":"593d5a","ontc":"fdd7fa","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"violet":{"l":{"bg":"fdf7ff","s0":"ffffff","s1":"f8f2fa","s2":"f2ecf4","s3":"ece6ee","s4":"e6e0e9","on":"1d1b20","onv":"49454e","out":"7a757f","outv":"cac4cf","p":"65558f","onp":"ffffff","pc":"e9ddff","onpc":"4d3d75","sec":"e8def8","onsec":"4a4458","t":"7e5260","tc":"ffd9e3","ontc":"633b48","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"141218","s0":"0f0d13","s1":"1d1b20","s2":"211f24","s3":"2b292f","s4":"36343a","on":"e6e0e9","onv":"cac4cf","out":"948f99","outv":"49454e","p":"cfbdfe","onp":"36275d","pc":"4d3d75","onpc":"e9ddff","sec":"4a4458","onsec":"e8def8","t":"efb8c8","tc":"633b48","ontc":"ffd9e3","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"bleu":{"l":{"bg":"f9f9ff","s0":"ffffff","s1":"f3f3fa","s2":"ededf4","s3":"e8e7ee","s4":"e2e2e9","on":"1a1b20","onv":"44474f","out":"74777f","outv":"c4c6d0","p":"435e91","onp":"ffffff","pc":"d8e2ff","onpc":"2a4678","sec":"dbe2f9","onsec":"3f4759","t":"715574","tc":"fbd7fc","ontc":"583e5b","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"111318","s0":"0c0e13","s1":"1a1b20","s2":"1e1f25","s3":"282a2f","s4":"33353a","on":"e2e2e9","onv":"c4c6d0","out":"8e9099","outv":"44474f","p":"adc7ff","onp":"0f2f60","pc":"2a4678","onpc":"d8e2ff","sec":"3f4759","onsec":"dbe2f9","t":"debcdf","tc":"583e5b","ontc":"fbd7fc","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"orange":{"l":{"bg":"fff8f6","s0":"ffffff","s1":"fff1ec","s2":"fceae3","s3":"f6e5de","s4":"f1dfd8","on":"221a16","onv":"52443d","out":"85736c","outv":"d7c2ba","p":"8d4d2d","onp":"ffffff","pc":"ffdbcc","onpc":"713718","sec":"ffdbcc","onsec":"5c4033","t":"665f31","tc":"eee4a9","ontc":"4d471b","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"1a120e","s0":"140c09","s1":"221a16","s2":"271e1a","s3":"322824","s4":"3d332e","on":"f1dfd8","onv":"d7c2ba","out":"a08d85","outv":"52443d","p":"ffb694","onp":"542104","pc":"713718","onpc":"ffdbcc","sec":"5c4033","onsec":"ffdbcc","t":"d1c88f","tc":"4d471b","ontc":"eee4a9","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}}};
  const CHOIX=[['instrument','MesHeures'],['mesheures','Vert d’origine'],['sobre','Sobre'],['ardoise','Ardoise'],['nuit','Bleu nuit'],['violet','Violet'],['bleu','Bleu'],['orange','Orange'],['systeme','Fond d’écran'],['perso','Ta couleur']];
  const STYLES=[['doux','Doux'],['tonal','Équilibré'],['vif','Vif']];
  const hex=/^[0-9a-f]{6}$/i;
  let sysCache;
  function systeme(){
    if(sysCache!==undefined)return sysCache;
    try{const t=root.MesHeuresAndroid&&root.MesHeuresAndroid.couleursSysteme&&root.MesHeuresAndroid.couleursSysteme();sysCache=t?JSON.parse(t):null}catch(e){sysCache=null}
    return sysCache;
  }
  const lire=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:v}catch(e){return d}};
  /* V39.9.7 (refonte) : palette neutre à accent bleu par défaut ; l'ancien défaut vert est repris une seule fois */
  function choix(){
    try{if(!localStorage.getItem('mh40_refonte_couleurs')){if(localStorage.getItem(KEY)==='mesheures')localStorage.setItem(KEY,'instrument');localStorage.setItem('mh40_refonte_couleurs','1')}}catch(e){}
    const v=lire(KEY,null);return CHOIX.some(c=>c[0]===v)?v:'instrument'}
  function perso(){let o=null;try{o=JSON.parse(lire(KEY_PERSO,'null'))}catch(e){}
    return {hex:o&&/^#[0-9a-f]{6}$/i.test(o.hex)?o.hex:'#5E7D6B',style:o&&STYLES.some(s=>s[0]===o.style)?o.style:'doux'}}
  function construire(h,style){try{return typeof root.MHPalette==='function'?root.MHPalette(h,style):null}catch(e){return null}}
  /* palette réellement appliquée ; MesHeures si le choix n'est pas disponible */
  function palette(c){
    c=c||choix();
    if(c==='systeme'){const s=systeme();return s&&s.l&&s.d?{id:'systeme',l:s.l,d:s.d}:{id:'mesheures'}}
    if(c==='perso'){const p=perso(),o=construire(p.hex,p.style);return o?{id:'perso',l:o.l,d:o.d}:{id:'mesheures'}}
    if(PALETTES[c])return {id:c,l:PALETTES[c].l,d:PALETTES[c].d};
    return {id:'mesheures'};
  }
  function rgba(h,a){const n=parseInt(h,16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'}
  function bloc(o){
    const v=[];Object.keys(o).forEach(k=>{if(/^[a-z0-9]+$/.test(k)&&hex.test(o[k]))v.push('--m-'+k+':#'+o[k])});
    if(hex.test(o.p||'')&&!hex.test(o.ok||''))v.push('--m-ok:#'+o.p);
    if(hex.test(o.onpc||''))v.push('--m-pcs:'+rgba(o.onpc,.12));
    return v.join(';');
  }
  function css(p){
    if(p.id==='mesheures')return '';
    return ':root:not([data-theme="light"]):not(#_mhc){'+bloc(p.d)+'}:root[data-theme="light"]:not(#_mhc){'+bloc(p.l)+'}';
  }
  function appliquer(){
    const p=palette();let s=document.getElementById('mhCouleurs');
    if(!s){s=document.createElement('style');s.id='mhCouleurs'}
    document.head.appendChild(s); /* toujours en dernier : priorité sur les feuilles chargées avant */
    s.textContent=css(p);
    document.documentElement.dataset.mhCouleurs=p.id;
    const c=choix();
    document.querySelectorAll('[data-mh-couleurs]').forEach(b=>{const on=b.dataset.mhCouleurs===c;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
    document.querySelectorAll('[data-mh-style]').forEach(b=>{const on=b.dataset.mhStyle===perso().style;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
    const z=document.querySelector('[data-k="couleur-perso"]');if(z)z.hidden=c!=='perso';
    return p.id;
  }
  function regler(c){if(!CHOIX.some(x=>x[0]===c))return false;try{localStorage.setItem(KEY,c)}catch(e){}appliquer();return true}
  function reglerPerso(h,style){
    const p=perso();if(h!=null){if(!/^#[0-9a-f]{6}$/i.test(h))return false;p.hex=h.toLowerCase()}
    if(style!=null){if(!STYLES.some(s=>s[0]===style))return false;p.style=style}
    try{localStorage.setItem(KEY_PERSO,JSON.stringify(p));localStorage.setItem(KEY,'perso')}catch(e){}
    appliquer();return true;
  }
  function pastille(o){return o&&hex.test(o.p||'')?'<i style="background:#'+o.pc+'"></i><i style="background:#'+o.p+'"></i><i style="background:#'+(o.tc||o.p)+'"></i>':''}

  /* carte Apparence visible dans Réglages (avant : dans le groupe replié « Sauvegarde manuelle et archive ») */
  function carte(){
    const s=systeme(),pp=perso(),mode=root.MHTheme?root.MHTheme.get():'auto';
    const apercu=id=>id==='instrument'?{p:'9db8ff',pc:'23366e',tc:'243650'}:id==='mesheures'?{p:'7DDB97',pc:'00522A',tc:'204D58'}:id==='systeme'?(s&&s.d):id==='perso'?(construire(pp.hex,pp.style)||{}).d:PALETTES[id].d;
    return '<div class="card mh395c" data-k="apparence"><h2>Apparence</h2>'+
      '<div class="mh395c-m" role="group" aria-label="Thème">'+[['auto','Auto'],['light','Clair'],['dark','Sombre']].map(([m,l])=>'<button type="button" class="g'+(m===mode?' on':'')+'" data-mh-theme="'+m+'" onclick="MHTheme.set(\''+m+'\');MHCouleurs.appliquer()">'+l+'</button>').join('')+'</div>'+
      '<h3>Couleurs</h3><div class="mh395c-l" role="group" aria-label="Couleurs">'+
      CHOIX.map(([id,l])=>{const dispo=id!=='systeme'||!!s;return '<button type="button" class="g" data-mh-couleurs="'+id+'"'+(dispo?'':' disabled')+' onclick="MHCouleurs.regler(\''+id+'\')"><span class="mh395c-p">'+pastille(apercu(id))+'</span>'+l+'</button>'}).join('')+'</div>'+
      (s?'':'<p class="mut">« Fond d’écran » : ce téléphone ne fournit pas ses couleurs.</p>')+
      '<div class="mh395c-perso" data-k="couleur-perso" hidden><label>Ta teinte <input type="color" value="'+pp.hex+'" oninput="MHCouleurs.reglerPerso(this.value)" aria-label="Ta teinte"></label>'+
      '<div class="mh395c-m" role="group" aria-label="Intensité">'+STYLES.map(([id,l])=>'<button type="button" class="g" data-mh-style="'+id+'" onclick="MHCouleurs.reglerPerso(null,\''+id+'\')">'+l+'</button>').join('')+'</div>'+
      '<p class="mut">MesHeures construit toutes les couleurs (fonds, boutons, alertes) à partir de ta teinte, en clair et en sombre.</p></div></div>';
  }
  function poserCarte(){
    const sec=document.getElementById('s-reg');if(!sec||sec.querySelector('[data-k="apparence"]'))return;
    /* en tête des Réglages, avant la première carte */
    const premiere=[...sec.children].find(e=>e.classList&&(e.classList.contains('card')||e.tagName==='DETAILS'));
    if(premiere)premiere.insertAdjacentHTML('beforebegin',carte());else sec.insertAdjacentHTML('beforeend',carte());
    appliquer();
  }
  function stylesCarte(){if(document.getElementById('mh395cCss'))return;const s=document.createElement('style');s.id='mh395cCss';s.textContent=
    /* l'ancienne carte Apparence (app-theme.js, groupe replié) fait doublon avec celle-ci */
    '#mhThemeSettings{display:none!important}'+
    '.mh395c h3{margin:16px 0 8px;font-size:15px}.mh395c-l{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}'+
    '.mh395c-l button{display:flex;flex-direction:column;align-items:center;gap:6px;min-height:76px;border-radius:20px;margin:0;padding:10px 4px;font-size:13px;font-weight:600}'+
    '.mh395c button.on{outline:3px solid var(--m-p);outline-offset:-3px;border-radius:28px;background:var(--m-sec)!important;color:var(--m-onsec)!important}'+
    '.mh395c-l button[disabled]{opacity:.45}.mh395c-p{display:flex;gap:3px}.mh395c-p i{width:16px;height:16px;border-radius:50%;display:block;box-shadow:0 0 0 1px rgba(127,127,127,.35)}'+
    '.mh395c-m{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}.mh395c-m button{margin:0;min-height:48px;border-radius:10px;font-weight:600}'+
    '.mh395c-m button:first-child{border-radius:24px 10px 10px 24px}.mh395c-m button:last-child{border-radius:10px 24px 24px 10px}.mh395c-m button.on{border-radius:24px!important}'+
    '.mh395c-perso{margin-top:12px;display:flex;flex-direction:column;gap:10px}.mh395c-perso label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:600}'+
    '.mh395c-perso input[type=color]{width:64px;height:48px;border:0;border-radius:16px;padding:0;background:none}';
    document.head.appendChild(s)}
  function brancher(){
    stylesCarte();appliquer();
    const sec=document.getElementById('s-reg');
    if(sec&&root.MutationObserver)new MutationObserver(()=>poserCarte()).observe(sec,{childList:true});
    poserCarte();
  }
  root.MHCouleurs={version:V,choix,palette,regler,reglerPerso,perso,appliquer,PALETTES,CHOIX,_test:{css,bloc}};
  /* au plus tôt : évite un éclair de l'ancienne couleur */
  try{appliquer()}catch(e){}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',brancher,{once:true});else brancher();
})(window);
