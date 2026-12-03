/*
 * V39.0.0 : Paie et Réglages sont rangés en groupes repliables, fermés par défaut (app-v39-rangement.js). Les tests
 * antérieurs agissent sur des cartes maintenant rangées : la page démarre avec tous les groupes ouverts, comme chez un
 * utilisateur qui les a ouverts une fois (état retenu dans mh39_groupes). Renvoie la page.
 */
module.exports=async function ouvrirGroupes(pg){
  await pg.addInitScript(()=>{try{if(!localStorage.getItem('mh39_groupes'))localStorage.setItem('mh39_groupes',JSON.stringify(
    {'paie.points':true,'paie.calcul':true,'paie.bulletin':true,'paie.documents':true,'reg.avances':true,'reg.imports':true,'reg.archives':true}))}catch(e){}});
  return pg;
};
