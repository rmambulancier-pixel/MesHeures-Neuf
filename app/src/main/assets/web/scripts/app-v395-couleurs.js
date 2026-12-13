/*
 * MesHeures V39.5.0 : couleurs Material You (Android 17, Material 3 Expressive).
 * Par défaut, l'app prend les couleurs du téléphone, tirées du fond d'écran (MesHeuresAndroid.couleursSysteme, Android 14+).
 * Choix dans Réglages › Apparence : Fond d'écran, MesHeures (vert d'origine), Violet, Bleu, Orange.
 * Les palettes fixes sont générées avec material-color-utilities (Google, schéma Tonal Spot) ; elles remplissent les jetons
 * --m-* de style/v377-m3.css, en clair et en sombre. Apparence seule : aucune donnée lue ni écrite hors de ce choix.
 */
(function(root){
  'use strict';
  const V='1.0.0',KEY='mesheures_couleurs';
  const PALETTES={"violet":{"l":{"bg":"fdf7ff","s0":"ffffff","s1":"f8f2fa","s2":"f2ecf4","s3":"ece6ee","s4":"e6e0e9","on":"1d1b20","onv":"49454e","out":"7a757f","outv":"cac4cf","p":"65558f","onp":"ffffff","pc":"e9ddff","onpc":"4d3d75","sec":"e8def8","onsec":"4a4458","t":"7e5260","tc":"ffd9e3","ontc":"633b48","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"141218","s0":"0f0d13","s1":"1d1b20","s2":"211f24","s3":"2b292f","s4":"36343a","on":"e6e0e9","onv":"cac4cf","out":"948f99","outv":"49454e","p":"cfbdfe","onp":"36275d","pc":"4d3d75","onpc":"e9ddff","sec":"4a4458","onsec":"e8def8","t":"efb8c8","tc":"633b48","ontc":"ffd9e3","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"bleu":{"l":{"bg":"f9f9ff","s0":"ffffff","s1":"f3f3fa","s2":"ededf4","s3":"e8e7ee","s4":"e2e2e9","on":"1a1b20","onv":"44474f","out":"74777f","outv":"c4c6d0","p":"435e91","onp":"ffffff","pc":"d8e2ff","onpc":"2a4678","sec":"dbe2f9","onsec":"3f4759","t":"715574","tc":"fbd7fc","ontc":"583e5b","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"111318","s0":"0c0e13","s1":"1a1b20","s2":"1e1f25","s3":"282a2f","s4":"33353a","on":"e2e2e9","onv":"c4c6d0","out":"8e9099","outv":"44474f","p":"adc7ff","onp":"0f2f60","pc":"2a4678","onpc":"d8e2ff","sec":"3f4759","onsec":"dbe2f9","t":"debcdf","tc":"583e5b","ontc":"fbd7fc","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"orange":{"l":{"bg":"fff8f6","s0":"ffffff","s1":"fff1ec","s2":"fceae3","s3":"f6e5de","s4":"f1dfd8","on":"221a16","onv":"52443d","out":"85736c","outv":"d7c2ba","p":"8d4d2d","onp":"ffffff","pc":"ffdbcc","onpc":"713718","sec":"ffdbcc","onsec":"5c4033","t":"665f31","tc":"eee4a9","ontc":"4d471b","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"1a120e","s0":"140c09","s1":"221a16","s2":"271e1a","s3":"322824","s4":"3d332e","on":"f1dfd8","onv":"d7c2ba","out":"a08d85","outv":"52443d","p":"ffb694","onp":"542104","pc":"713718","onpc":"ffdbcc","sec":"5c4033","onsec":"ffdbcc","t":"d1c88f","tc":"4d471b","ontc":"eee4a9","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}},"vert":{"l":{"bg":"f6fbf3","s0":"ffffff","s1":"f0f5ee","s2":"eaefe8","s3":"e5eae2","s4":"dfe4dd","on":"181d19","onv":"414942","out":"717971","outv":"c0c9bf","p":"2d6a45","onp":"ffffff","pc":"b0f1c2","onpc":"10512f","sec":"d2e8d4","onsec":"384b3d","t":"3a646f","tc":"beeaf7","ontc":"214c57","e":"ba1a1a","ec":"ffdad6","onec":"93000a"},"d":{"bg":"0f1510","s0":"0a0f0b","s1":"181d19","s2":"1c211c","s3":"262b27","s4":"313631","on":"dfe4dd","onv":"c0c9bf","out":"8b938a","outv":"414942","p":"95d5a7","onp":"00391d","pc":"10512f","onpc":"b0f1c2","sec":"384b3d","onsec":"d2e8d4","t":"a2cdda","tc":"214c57","ontc":"beeaf7","e":"ffb4ab","ec":"93000a","onec":"ffdad6"}}};
  const CHOIX=[['systeme','Fond d’écran'],['mesheures','MesHeures'],['violet','Violet'],['bleu','Bleu'],['orange','Orange']];
  let sysCache;
  function systeme(){
    if(sysCache!==undefined)return sysCache;
    try{const t=root.MesHeuresAndroid&&root.MesHeuresAndroid.couleursSysteme&&root.MesHeuresAndroid.couleursSysteme();sysCache=t?JSON.parse(t):null}catch(e){sysCache=null}
    return sysCache;
  }
  function choix(){let v=null;try{v=localStorage.getItem(KEY)}catch(e){}return CHOIX.some(c=>c[0]===v)?v:'systeme'}
  /* palette réellement appliquée : le fond d'écran si le téléphone le fournit, sinon MesHeures */
  function palette(c){
    c=c||choix();
    if(c==='systeme'){const s=systeme();return s&&s.l&&s.d?{id:'systeme',l:s.l,d:s.d}:{id:'mesheures'}}
    if(PALETTES[c])return {id:c,l:PALETTES[c].l,d:PALETTES[c].d};
    return {id:'mesheures'};
  }
  const hex=/^[0-9a-f]{6}$/i;
  function rgba(h,a){const n=parseInt(h,16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'}
  function bloc(o){
    const v=[];Object.keys(o).forEach(k=>{if(/^[a-z0-9]+$/.test(k)&&hex.test(o[k]))v.push('--m-'+k+':#'+o[k])});
    if(hex.test(o.p||''))v.push('--m-ok:#'+o.p);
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
    document.querySelectorAll('[data-mh-couleurs]').forEach(b=>{b.classList.toggle('on',b.dataset.mhCouleurs===choix());b.setAttribute('aria-pressed',String(b.dataset.mhCouleurs===choix()))});
    return p.id;
  }
  function regler(c){if(!CHOIX.some(x=>x[0]===c))return false;try{localStorage.setItem(KEY,c)}catch(e){}appliquer();return true}
  function pastille(o){return o&&hex.test(o.p||'')?'<i style="background:#'+o.p+'"></i><i style="background:#'+(o.pc||o.p)+'"></i><i style="background:#'+(o.t||o.p)+'"></i>':''}
  function reglages(){
    const box=document.getElementById('mhThemeSettings');if(!box||box.querySelector('[data-k="couleurs"]'))return;
    const s=systeme(),d=document.createElement('div');d.dataset.k='couleurs';d.className='mh395c';
    d.innerHTML='<h3>Couleurs</h3><p class="mut">'+(s?'« Fond d’écran » reprend les couleurs de ton téléphone (Material You).':'Ce téléphone ne fournit pas ses couleurs : « Fond d’écran » garde celles de MesHeures.')+'</p><div class="mh395c-l">'+
      CHOIX.map(([id,l])=>{const o=id==='systeme'?(s&&s.d):id==='mesheures'?{p:'7DDB97',pc:'00522A',t:'A2CEDB'}:PALETTES[id].d;
        return '<button type="button" class="g" data-mh-couleurs="'+id+'" onclick="MHCouleurs.regler(\''+id+'\')"><span class="mh395c-p">'+pastille(o)+'</span>'+l+'</button>'}).join('')+'</div>';
    box.appendChild(d);appliquer();
  }
  function stylesReglages(){if(document.getElementById('mh395cCss'))return;const s=document.createElement('style');s.id='mh395cCss';s.textContent=
    '.mh395c h3{margin:14px 0 4px;font-size:16px}.mh395c-l{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;margin-top:8px}'+
    '.mh395c-l button{display:flex;flex-direction:column;align-items:center;gap:6px;min-height:72px;border-radius:20px;margin:0;padding:10px 6px;font-size:13px}'+
    '.mh395c-l button.on{outline:3px solid var(--m-p);outline-offset:-3px;border-radius:28px}.mh395c-p{display:flex;gap:3px}.mh395c-p i{width:14px;height:14px;border-radius:50%;display:block}';
    document.head.appendChild(s)}
  function brancher(){
    stylesReglages();appliquer();
    const sec=document.getElementById('s-reg');
    if(sec&&root.MutationObserver)new MutationObserver(()=>reglages()).observe(sec,{childList:true,subtree:true});
    reglages();
  }
  root.MHCouleurs={version:V,choix,palette,regler,appliquer,PALETTES,_test:{css,bloc}};
  /* au plus tôt : évite un éclair de l'ancienne couleur */
  try{appliquer()}catch(e){}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',brancher,{once:true});else brancher();
})(window);
