#!/usr/bin/env node
/*
 * V39.3.4 : fabrique deux relevés de clôture ROMI1 FICTIFS (Jean DUPONT, chiffres inventés), en image sans couche texte
 * (comme « Microsoft Print to PDF »), aux positions de la maquette réelle :
 *  - romi1-cloture-3q-fictif.pdf : maquette de novembre 2026 (3 quatorzaines, du 19/10 au 29/11) : lignes « Heures
 *    normales » et « Indemnité(s) Dimanche & Jour(s) Fériés », pas de ligne HS 150 %, case « RC acquis » vide, tableau
 *    des éléments de paie descendu d'environ 8 pt ;
 *  - romi1-cloture-2q-fictif.pdf : ancienne disposition (lignes HS 125 % et HS 150 %, RC acquis rempli), aux hauteurs
 *    des zones fixes d'origine.
 * Le relevé réel de l'utilisateur n'est jamais mis dans le dépôt.
 * Usage : node tests/outils/fabriquer-cloture.js   (Playwright + Python/PIL ; à relancer seulement si la maquette change)
 */
const {chromium}=require('playwright');const path=require('path'),cp=require('child_process'),os=require('os');
const OUT=path.join(__dirname,'..','fixtures');
const t=(x,y,txt,o)=>{o=o||{};const w=o.w?'width:'+o.w+'px;':'';return '<div style="position:absolute;left:'+x+'px;top:'+y+'px;'+w+'font-size:'+(o.fs||8)+'px;'+(o.b?'font-weight:bold;':'')+(o.r?'text-align:right;':'')+'white-space:nowrap">'+txt+'</div>'};
const ligneH=(x0,x1,y)=>'<div style="position:absolute;left:'+x0+'px;top:'+y+'px;width:'+(x1-x0)+'px;border-top:0.6px solid #000"></div>';
const ligneV=(x,y0,y1)=>'<div style="position:absolute;left:'+x+'px;top:'+y0+'px;height:'+(y1-y0)+'px;border-left:0.6px solid #000"></div>';
function page(d){
  let h='<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:Arial,Helvetica,sans-serif}.p{width:595px;height:842px;position:relative;background:#fff}</style></head><body><div class="p">';
  h+=t(70,12,'DUPONT Jean',{b:1,fs:9})+t(70,24,'1 rue des Essais',{fs:8})+t(70,34,'40000 VILLE FICTIVE',{fs:8});
  h+=t(240,14,d.mois,{b:1,fs:11})+t(352,17,'du '+d.du+' au '+d.au,{fs:8})+t(520,12,'Edité le',{fs:6});
  h+=t(240,34,'Décompte de la durée de travail : Quatorzaine',{b:1,fs:7})+t(240,46,'Heures supplémentaires du '+d.du+' au '+d.au,{fs:7});
  h+=t(487,46,'période',{b:1,fs:7})+t(533,46,'Année',{b:1,fs:7});
  [['Heures T.T.E.',58,d.tte,d.tteA],['Jours de présence',73,d.jours,d.joursA],['Heures supplémentaires',86,d.hs,d.hsA]].forEach(([l,y,a,b])=>{h+=t(242,y,l,{fs:7})+t(480,y,a,{w:40,r:1,fs:7.5})+t(525,y,b,{w:43,r:1,fs:7.5,b:1})});
  h+=t(260,100,'Congés Payés / RC',{b:1,fs:7})+t(405,100,'Solde a',{b:1,fs:7})+t(448,100,'Acquis',{b:1,fs:7})+t(492,100,'Pris',{b:1,fs:7})+t(535,100,'Solde a',{b:1,fs:7});
  [['Congés Payés année N-1 en jours',113,d.cp1],['Congés Payés année N en jours',125,d.cpN],['RC cumulé (centième) - base 100 %',137,d.rc]].forEach(([l,y,v])=>{
    h+=t(242,y,l,{fs:6.5})+t(399,y,v[0],{w:38,r:1,fs:7.5})+t(443,y,v[1],{w:38,r:1,fs:7.5})+t(488,y,v[2],{w:20,r:1,fs:7.5})+t(532,y,v[3],{w:36,r:1,fs:7.5,b:1})});
  [112,124,136,149].forEach(y=>{h+=ligneH(240,570,y)});[396,440,485,528].forEach(x=>{h+=ligneV(x,98,149)});
  /* tableau des éléments de paie */
  const y0=d.tableau;h+=ligneH(40,570,y0-2);
  h+=t(345,y0+1,'Base H.',{b:1,fs:8})+t(399,y0+1,'Base',{b:1,fs:8})+t(441,y0+1,'Taux',{b:1,fs:8})+t(480,y0+1,'Montant',{b:1,fs:8})+t(524,y0+1,'R.C. (H)',{b:1,fs:8});
  let y=y0+12;
  for(const [lib,bh,b,tx,rc] of d.lignes){
    h+=ligneH(40,570,y-1)+t(86,y+0.5,lib,{fs:8.5});
    if(bh)h+=t(344,y+0.5,bh,{w:41,r:1,fs:8.5});if(b)h+=t(389,y+0.5,b,{w:41,r:1,fs:8.5});if(tx)h+=t(433,y+0.5,tx,{w:37,r:1,fs:8.5});if(rc)h+=t(524,y+0.5,rc,{w:44,r:1,fs:8.5});
    y+=d.pas;
  }
  h+=ligneH(40,570,y-1);[342,388,432,472,522].forEach(x=>{h+=ligneV(x,y0-2,y-1)});
  return h+'</div></body></html>';
}
const CAS={
  'romi1-cloture-3q-fictif.pdf':{mois:'NOVEMBRE 2026',du:'19/10/2026',au:'29/11/2026',tte:'210,50',tteA:'1190,40',jours:'24',joursA:'140',hs:'18,25',hsA:'205,30',
    cp1:['10','','','10'],cpN:['11,5','2,5','','14'],rc:['120,00','','','120,00'],tableau:213,pas:11.4,
    lignes:[['Salaire de Base','','151,67'],["Dép. d'amplitude à 100%",'0,50','0,50'],['Heures normales','5,25','5,25'],['Heures supplémentaires à 125 %','13,00','13,00'],
      ["Prime d'ancienneté",'','','2,000'],['Indemnité(s) Dimanche & Jour(s) Fériés','','1,00'],['Indemnité Habillage / Déshabillage','','24,00'],
      ['Indemnité de repas','','15,00'],['Indemnité de repas unique','','6,00'],['Acompte','','']]},
  'romi1-cloture-2q-fictif.pdf':{mois:'SEPTEMBRE 2026',du:'24/08/2026',au:'20/09/2026',tte:'168,00',tteA:'980,10',jours:'18',joursA:'110',hs:'28,00',hsA:'170,00',
    cp1:['10','','','10'],cpN:['9','2,5','','11,5'],rc:['100,00','12,00','','112,00'],tableau:205,pas:11.4,
    lignes:[['Salaire de Base','','151,67'],["Dép. d'amplitude à 100%",'0,75','0,75'],['Heures supplémentaires à 125 %','16,00','8,00','','8,00'],
      ['Heures supplémentaires à 150 %','12,00','','','12,00'],["Prime d'ancienneté",'','','2,000'],['Indemnité Habillage / Déshabillage','','18,00'],
      ['Indemnité de repas','','13,00'],['Indemnité de repas unique','','2,00'],['Acompte','','']]}
};
/* V40.3.0 : maquette réutilisée par fabriquer-cloture-tableau.js (relevé de clôture avec tableau jour par jour) */
if(require.main!==module){module.exports={page,CAS};return}
(async()=>{
  const b=await chromium.launch(),pg=await (await b.newContext({viewport:{width:595,height:842},deviceScaleFactor:4})).newPage();
  for(const [nom,d] of Object.entries(CAS)){
    const png=path.join(os.tmpdir(),nom+'.png');
    await pg.setContent(page(d));await pg.screenshot({path:png});
    const pdf=path.join(OUT,nom);
    cp.execFileSync('python3',['-I','-c','import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],resolution=288.0)',png,pdf]);
    console.log(path.relative(process.cwd(),pdf));
  }
  await b.close();
})();
