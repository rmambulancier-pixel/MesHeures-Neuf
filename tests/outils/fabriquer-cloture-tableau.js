#!/usr/bin/env node
/*
 * V40.3.0 : fabrique un relevé de clôture ROMI1 FICTIF avec son tableau jour par jour (Jean DUPONT, journées et chiffres
 * inventés), en image sans couche texte, sur deux pages, comme les relevés imprimés avec « Microsoft Print to PDF ».
 * Il reproduit les pièges constatés sur les relevés réels de septembre et de novembre 2026 (jamais mis dans le dépôt) :
 *  - page 1 : en-tête de la clôture (maquette de fabriquer-cloture.js), puis le bandeau « ROMI1 … Amplitude … T.T.E. … » et
 *    le tableau ; la dernière ligne (habillage du 06/09) est coupée par le saut de page et n'est pas reprise ;
 *  - page 2 : le tableau continue SANS ligne d'en-tête, sa première ligne est « Semaine 37 » ;
 *  - codes : AC, HA et FN (habillage et férié chômé : même rouge), gardes 26 (magenta) et 30 (vert), repos H3, samedi vide ;
 *  - légende avec des codes chiffrés (« 26 : … », « 30 : … »).
 * Attendu : TTE contrôlé (chaque semaine et la période), amplitude incomplète de 10 min (la ligne coupée), semaine 36.
 * Usage : node tests/outils/fabriquer-cloture-tableau.js   (Playwright + Python/PIL ; à relancer seulement si la maquette change)
 */
const {chromium}=require('playwright');const path=require('path'),cp=require('child_process'),os=require('os');
const {page,CAS}=require('./fabriquer-cloture.js');
const OUT=path.join(__dirname,'..','fixtures'),NOM='romi1-cloture-tableau-fictif.pdf';
const P=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),dur=m=>String(Math.floor(m/60)).padStart(2,'0')+'h'+String(m%60).padStart(2,'0');
const JOURS=['di','lu','m','m','je','ve','sa'];
/* journées du 24/08 au 20/09/2026 : [code, début, fin, pause début, pause fin] ; H3 repos ; '' ligne vide ; FN férié chômé */
const PLAN={
  '2026-08-24':['AC','07:00','17:00','12:00','12:30'],'2026-08-25':['AC','08:00','18:30','12:30','13:00'],'2026-08-26':['AC','06:30','16:00'],
  '2026-08-27':['AC','07:30','17:30','12:00','12:30'],'2026-08-28':['H3'],'2026-08-29':[''],'2026-08-30':['H3'],
  '2026-08-31':['AC','07:00','18:00','12:00','12:30'],'2026-09-01':['AC','08:00','17:00','12:30','13:00'],'2026-09-02':['26','08:00','20:00','12:00','12:30'],
  '2026-09-03':['AC','07:00','16:30'],'2026-09-04':['AC','09:00','18:00','13:00','13:30'],'2026-09-05':['H3'],'2026-09-06':['30','08:00','20:00','12:00','12:50'],
  '2026-09-07':['AC','07:00','17:30','12:00','12:30'],'2026-09-08':['AC','06:00','15:00'],'2026-09-09':['FN','08:00','15:00'],
  '2026-09-10':['AC','07:30','18:30','12:30','13:00'],'2026-09-11':['AC','08:00','17:00','12:00','12:30'],'2026-09-12':['H3'],'2026-09-13':['30','08:00','20:00','12:00','12:50'],
  '2026-09-14':['AC','07:00','16:00','12:00','12:30'],'2026-09-15':['AC','08:00','14:40'],'2026-09-16':['AC','09:00','14:30'],
  '2026-09-17':['H3'],'2026-09-18':['H3'],'2026-09-19':['H3'],'2026-09-20':['H3']};
const COUL={AC:'#80ffff;color:#fff',HA:'#ff0000;color:#fff',FN:'#ff0000;color:#fff',H3:'#c0c0c0;color:#000','26':'#ff00ff;color:#fff','30':'#00a651;color:#fff','':'#fff'};
function construire(){
  const dates=Object.keys(PLAN),sem=[];let tot={amp:0,tte:0};
  for(let s=0;s<4;s++){
    const S={num:35+s,amp:0,tte:0,nonc:0,rows:[]};
    for(const k of dates.slice(s*7,s*7+7)){
      const [c,a,f,pd,pf]=PLAN[k],d=new Date(k+'T12:00:00Z'),jj=k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4)+' '+JOURS[d.getUTCDay()];
      if(c===''){S.rows.push({jj,act:''});continue}
      if(c==='H3'){S.rows.push({jj,act:'H3',deb:'12:00',fin:'12:00'});continue}
      if(c==='FN'){S.rows.push({jj,act:'FN',t:'T0',deb:a,fin:f,coef:'100',nonc:'07:00'});S.nonc+=420;continue}
      const amp=P(f)-P(a),pause=pd?P(pf)-P(pd):0,tte=amp-pause;
      S.rows.push({jj,act:c,t:'T0',deb:a,rd:pd||'',rf:pf||'',fin:f,amp:hm(amp),coef:'100',tte:hm(tte),prim:pd?'15,54':'',pauses:pd?pd+' - '+pf:''});
      S.rows.push({jj,act:'HA',t:'T0',deb:f,fin:hm(P(f)+10),amp:'00:10',prim:'2,06'});
      S.amp+=amp+10;S.tte+=tte;
    }
    sem.push(S);tot.amp+=S.amp;tot.tte+=S.tte;
  }
  return {sem,tot};
}
/* largeurs des 16 colonnes, identiques sur les deux pages (comme le document : même tableau, coupé par le saut de page) */
const COLG='<colgroup>'+[62,22,16,30,30,30,30,34,24,34,30,32,26,26,58,22].map(w=>'<col style="width:'+(w/506*100).toFixed(3)+'%">').join('')+'</colgroup>';
const td=(t,st)=>'<td'+(st?' style="'+st+'"':'')+'>'+(t||'')+'</td>';
const ligneJour=r=>'<tr>'+td(r.jj,'text-align:left')+td(r.act,'background:'+COUL[r.act]+';font-weight:bold')+td(r.t)+td(r.deb)+td(r.rd)+td(r.rf)+td(r.fin)
  +td(r.amp,'background:#ffffe0')+td(r.coef)+td(r.tte,'background:#ffffe0')+td(r.nonc,'background:#ffffe0')+td(r.prim)+td('')+td('')+td(r.pauses)+td('')+'</tr>';
const ligneSemaine=(S,hs)=>'<tr class="s"><td colspan="16"><b>Semaine '+S.num+'</b> &nbsp; Prévu: 35h00 &nbsp;&nbsp; Ampl. : '+dur(S.amp)+' &nbsp;&nbsp; TTE : '+dur(S.tte)
  +(S.nonc?' &nbsp;&nbsp; NonC. : '+dur(S.nonc):'')+' &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Diff. : '+dur(Math.abs(S.tte+S.nonc-2100))+(hs!=null?' &nbsp;&nbsp;&nbsp;&nbsp; H.Supp. : '+dur(hs):'')+'</td></tr>';
const STYLE='<style>.romi{position:absolute;left:30px;width:536px;table-layout:fixed;border-collapse:collapse;font-size:7.4px;font-family:Arial,Helvetica,sans-serif}'
  +'.romi td{border:0.7px solid #000;height:14.2px;padding:0 2px;text-align:center;white-space:nowrap}.romi .t td{background:#808080;color:#fff;font-weight:bold;font-size:8px;border:none;text-align:left}'
  +'.romi .s td{background:#e0e0e0;border-left:none;border-right:none;text-align:left}.coupe{position:absolute;left:30px;width:537px;overflow:hidden;border-bottom:0.8px solid #000}</style>';
function pages(){
  const {sem,tot}=construire(),hs=q=>Math.max(0,q[0].tte+q[1].tte-4200);
  const rows=[];sem.forEach((S,i)=>{rows.push(ligneSemaine(S,i%2===1?hs(sem.slice(i-1,i+1)):null));S.rows.forEach(r=>rows.push(ligneJour(r)))});
  /* page 1 : semaines 35 et 36 (la dernière ligne, l'habillage du 06/09, coupée par le saut de page) ; page 2 : semaines 37 et 38 */
  const coupure=rows.findIndex(r=>/Semaine 37/.test(r));
  const titre='<tr class="t"><td colspan="7">ROMI1 &nbsp;&nbsp;&nbsp; Jean DUPONT</td><td colspan="9">Amplitude : '+dur(tot.amp)+' &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; T.T.E. : '+dur(tot.tte)+'</td></tr>';
  const entete='<tr>'+['Salariés/Jour/','Act','T.','Heu.','Rep.','Rep.','Heu.','Amplit.','Coef','T.T.E.','NonC.','Prim','DA75','DA100','Pauses','CPRTT'].map((x,i)=>td(x,[7,9,10].includes(i)?'background:#ffffe0':'')).join('')+'</tr>';
  const y0=410,bas=828;   /* tableau de la page 1 : du bandeau jusqu'au saut de page (marge du bas blanche) */
  const p1=page(CAS['romi1-cloture-2q-fictif.pdf']).replace('</div></body></html>',STYLE+'<div class="coupe" style="top:'+y0+'px;height:'+(bas-y0)+'px"><table class="romi" style="left:0;top:0">'+COLG+titre+entete+rows.slice(0,coupure).join('')+'</table></div></div></body></html>');
  const leg=(c,t,w)=>'<td colspan="'+w+'" style="background:'+COUL[c]+';text-align:left;font-size:7px;font-weight:bold;height:22px;padding:0 4px">'+c+' : '+t+'</td>';
  const p2='<!doctype html><html><head><meta charset="utf-8">'+STYLE+'<style>body{margin:0}.p{width:595px;height:842px;position:relative;background:#fff;font-family:Arial,Helvetica,sans-serif}</style></head><body><div class="p">'
    +'<div style="position:absolute;left:30px;top:14px;width:200px;height:44px;border:0.7px solid #000;text-align:center;font-size:8px;font-weight:bold;line-height:13px;padding-top:4px">DUPONT Jean<br>1 rue des Essais<br>40000 VILLE FICTIVE</div>'
    +'<table class="romi" style="top:78px">'+COLG+rows.slice(coupure).join('')+'</table>'
    +'<table class="romi" style="top:'+(78+(rows.length-coupure)*15.2+18)+'px;border-collapse:separate;border-spacing:3px 0"><tr>'
    +leg('AC','JOURS NORMALE',3)+leg('26','GARDE SAMU',3)+leg('30','GARDE WEEK-END',3)+leg('FN','FÉRIÉ',2)+leg('H3','REPOS',2)+leg('HA','HABILLAGE',3)+'</tr></table></div></body></html>';
  return {p1,p2,tot,sem};
}
if(require.main!==module){module.exports={construire,PLAN};return}
(async()=>{
  const b=await chromium.launch(),pg=await (await b.newContext({viewport:{width:595,height:842},deviceScaleFactor:4})).newPage();
  const {p1,p2,tot,sem}=pages(),png=[1,2].map(i=>path.join(os.tmpdir(),'cloture-tableau-'+i+'.png'));
  await pg.setContent(p1);await pg.screenshot({path:png[0]});await pg.setContent(p2);await pg.screenshot({path:png[1]});
  const pdf=path.join(OUT,NOM);
  cp.execFileSync('python3',['-I','-c','import sys;from PIL import Image;a=[Image.open(f).convert("RGB") for f in sys.argv[1:3]];a[0].save(sys.argv[3],resolution=288.0,save_all=True,append_images=a[1:])',png[0],png[1],pdf]);
  console.log(path.relative(process.cwd(),pdf),'amplitude',dur(tot.amp),'TTE',dur(tot.tte),sem.map(s=>'S'+s.num+' '+dur(s.amp)+'/'+dur(s.tte)).join(' '));
  await b.close();
})();
