/* V37.9.1-D : seules modifications admises des modules Planning gelés depuis le tag v37.3.0 (capture du 07/11/2026) :
   libellé « Condom » (règle CONDOM, et affichage par la règle : libelleAffiche) ; libellés du calendrier coupés entre les mots
   seulement (ajusterLibelles). Annule exactement ces modifications : le résultat doit être identique au fichier du tag. */
const retirer=(s,debut,fin)=>{const i=s.indexOf(debut);if(i<0)return s;const j=s.indexOf(fin,i);return j<0?s:s.slice(0,i)+s.slice(j+fin.length)};
const R={
  'app-v372-planning.js':s=>retirer(s,"  /* V37.9.1-D : libellé affiché d'une valeur interprétée","    return r&&!r.dureeDuLibelle?r.libelle:String(i.libelle==null?'':i.libelle);\n  }\n\n")
    .replace(" *  - SAMU = garde de 8h00 à 20h00 ; « Condom » (CONDOM, écrit « Condo / m » sur deux lignes dans la case) = garde commerciale de 8h00 à 20h00 ;",
             " *  - SAMU = garde de 8h00 à 20h00 ; « Condo m » (CONDOM) = garde commerciale de 8h00 à 20h00 ;")
    .replace("libelle:'Condom',horaires:{debut:'08:00',fin:'20:00'}","libelle:'Condo m',horaires:{debut:'08:00',fin:'20:00'}")
    .replace("return i?{planning:p.id,type:i.type,libelle:libelleAffiche(i),","return i?{planning:p.id,type:i.type,libelle:i.libelle,")
    .replace("creerImport,norm,interpreter,libelleAffiche,periodeDuTitre","creerImport,norm,interpreter,periodeDuTitre"),
  'app-v372-planning-calendrier.js':s=>s.replace("e.valeurs.push({libelle:P().libelleAffiche?P().libelleAffiche(i):i.libelle,","e.valeurs.push({libelle:i.libelle,"),
  'app-v372-planning-ui.js':s=>retirer(s,"  /* V37.9.1-D : « Condom » s'affichait","    if(typeof ResizeObserver==='function'){try{new ResizeObserver(fit).observe(g)}catch(e){fit()}}else fit();\n  }\n")
    .replace(".mh372-l{font-size:10.5px;line-height:1.15;overflow-wrap:normal;word-break:normal;hyphens:none;",".mh372-l{font-size:10.5px;line-height:1.15;overflow-wrap:anywhere;")
    .replace("calendrierHtml();ajusterLibelles(sec);return}","calendrierHtml();return}")
};
module.exports={fichiers:Object.keys(R),annuler:(f,s)=>R[f]?R[f](s):s};
