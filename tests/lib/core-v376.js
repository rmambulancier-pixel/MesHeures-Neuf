/* V37.6.0 : app-core.js est « gelé » par plusieurs tests qui le comparent à d'anciens tags.
 * La seule modification autorisée depuis (D1, minute de début d'un service en cours) est annulée ici,
 * ce qui garantit que TOUT LE RESTE du fichier reste strictement identique aux tags de référence. */
const PAIRES=[
 ["    let live=false; if(b0==null && d.running && d.startEpoch){ const now=new Date(); b0=now.getHours()*60+now.getMinutes(); live=true; }\n    if(a==null||b0==null)","    if(b0==null && d.running && d.startEpoch){ const now=new Date(); b0=now.getHours()*60+now.getMinutes(); }\n    if(a==null||b0==null)"],
 ["    const b=(live&&b0===a)?b0:(b0<=a?b0+1440:b0), br=b-a; /* V37.6.0 : service en cours dans sa minute de début = 0, jamais +24 h */\n","    const b=b0<=a?b0+1440:b0, br=b-a;\n"],
 ["    let live=false; if(b0==null && d.running && d.startEpoch){ const now=new Date(); b0=now.getHours()*60+now.getMinutes(); live=true; }\n    if(a!=null&&b0!=null){\n      const b=(live&&b0===a)?b0:(b0<=a?b0+1440:b0),br=b-a;","    if(b0==null && d.running && d.startEpoch){ const now=new Date(); b0=now.getHours()*60+now.getMinutes(); }\n    if(a!=null&&b0!=null){\n      const b=b0<=a?b0+1440:b0,br=b-a;"]];
module.exports=function(src){let s=src;for(const [n,o] of PAIRES){if(s.split(n).length!==2)throw new Error('correctif V37.6.0 introuvable dans app-core.js');s=s.replace(n,()=>o)}return s};
