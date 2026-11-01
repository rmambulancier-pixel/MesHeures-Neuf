/* Estimation de la hauteur (dp) d'une mise en page de widget, service en cours, résumé du jour (pied masqué).
   V37.8.1-C : fs = taille de la police du téléphone (Paramètres > Affichage ; 1 par défaut). Une ligne de texte compte
   1,32 × taille (sp) × fs ; mesuré sur le Pixel le 29/10 (capture 12h12) : estimation à 2 dp près par ligne, par excès. */
module.exports=function(xml,masques,opts){
  const fs=opts&&opts.fs?opts.fs:1;
  const toks=[...xml.matchAll(/<(\/?)([A-Za-z]+)([^>]*?)(\/?)>/g)].filter(m=>!m[2].startsWith('?')&&m[2]!=='xml');
  const root={children:[],attrs:'',tag:'root'};const st=[root];
  for(const m of toks){if(m[1]){st.pop();continue}const n={tag:m[2],attrs:m[3],children:[]};st[st.length-1].children.push(n);if(!m[4])st.push(n)}
  const a=(n,k)=>{const r=new RegExp('android:'+k+'="([^"]+)"').exec(n.attrs);return r?r[1]:null};
  const dp=v=>v?parseFloat(v):0;
  function h(n){
    const id=(a(n,'id')||'').replace('@+id/','');if(masques.includes(id))return 0;
    const pad=dp(a(n,'paddingTop')||a(n,'padding'))+dp(a(n,'paddingBottom')||a(n,'padding'));
    const marge=dp(a(n,'layout_marginTop'))+dp(a(n,'layout_marginBottom'));
    let c;
    if(['TextView','Chronometer'].includes(n.tag))c=Math.max(dp(a(n,'layout_height'))||0,dp(a(n,'textSize'))*1.32*fs);
    else if(n.tag==='ProgressBar')c=dp(a(n,'layout_height'));
    else if(n.tag==='FrameLayout'&&/dp/.test(a(n,'layout_height')||''))c=dp(a(n,'layout_height'));
    else{const hs=n.children.map(h);c=(a(n,'orientation')==='horizontal'||n.tag==='FrameLayout')?Math.max(0,...hs):hs.reduce((x,y)=>x+y,0)}
    c=Math.max(c,dp(a(n,'minHeight')));
    return c+pad+marge;
  }
  return Math.round(h(root.children[0]));
};
