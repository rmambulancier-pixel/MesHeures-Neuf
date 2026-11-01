/* V37.9.0 : ancienne version de l'application (assets web) pour les tests de mise à jour du cache.
   Avant : extraite d'un commit (git archive) qui n'existait que dans l'historique local de Termux ; ces tests ne pouvaient
   pas tourner sur GitHub. Maintenant : figée dans tests/fixtures/web-<version>.tar.gz (scripts, styles, index.html, sw.js),
   sans les bibliothèques (vendor/, 13 Mo), reprises de la version actuelle : ces tests vérifient le passage d'une version
   de l'application à l'autre, pas les bibliothèques ; chaque fichier de bibliothèque mis en cache par l'ancienne version
   existe toujours (contrôlé par tests/v390-ci.test.js).
   Usage : require('./lib/ancienne-version.js')('37.0-F', dossierTemporaire, dossierWebActuel)
   → crée dossierTemporaire/app/src/main/assets/web. */
const fs=require('fs'),path=require('path'),cp=require('child_process');
module.exports=function(version,racine,webActuel){
  const archive=path.join(__dirname,'..','fixtures','web-'+version+'.tar.gz');
  if(!fs.existsSync(archive))throw new Error('ancienne version absente : '+archive);
  const web=path.join(racine,'app/src/main/assets/web');
  fs.mkdirSync(web,{recursive:true});
  cp.execFileSync('tar',['-xzf',archive,'-C',web]);
  const vendor=path.join(web,'vendor');
  if(!fs.existsSync(vendor)){
    try{fs.symlinkSync(path.join(webActuel,'vendor'),vendor,'dir')}
    catch(e){fs.cpSync(path.join(webActuel,'vendor'),vendor,{recursive:true})}
  }
  return web;
};
