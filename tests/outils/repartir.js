#!/usr/bin/env node
/*
 * V38.0.0 : répartit les séries de tests navigateur entre plusieurs machines GitHub, en parallèle.
 * Usage : node tests/outils/repartir.js <part> <nombre de parts>   → liste des fichiers de cette part, un par ligne.
 * Équilibrage d'après les durées mesurées sur GitHub (tests/outils/durees-ci.json ; test absent : 30 s) : la plus longue
 * série d'abord, dans la part la moins chargée. Chaque série est dans une part et une seule ; toujours dans le même ordre.
 */
const fs=require('fs'),path=require('path');
function parts(n,fichiers,durees){
  const P=Array.from({length:n},()=>({total:0,liste:[]}));
  fichiers.map(f=>({f,d:durees[f]!=null?durees[f]:30})).sort((a,b)=>b.d-a.d||a.f.localeCompare(b.f))
    .forEach(x=>{const p=P.reduce((m,q)=>q.total<m.total?q:m,P[0]);p.total+=x.d;p.liste.push(x.f)});
  return P;
}
function tout(){
  const dir=path.join(__dirname,'..');
  return {fichiers:fs.readdirSync(dir).filter(f=>/\.browser\.js$/.test(f)).sort(),durees:JSON.parse(fs.readFileSync(path.join(__dirname,'durees-ci.json'),'utf8')).durees};
}
if(require.main===module){
  const i=Number(process.argv[2]),n=Number(process.argv[3]);
  if(!(n>=1&&i>=1&&i<=n)){console.error('usage : repartir.js <part> <nombre>');process.exit(2)}
  const {fichiers,durees}=tout();
  parts(n,fichiers,durees)[i-1].liste.forEach(f=>console.log('tests/'+f));
}
module.exports={parts,tout};
