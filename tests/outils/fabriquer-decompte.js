#!/usr/bin/env node
/*
 * V37.9.1 : fabrique un décompte journalier ROMI1 FICTIF (nom et journées inventés) au format
 * « ETAT_ClotureDecompteMultiple », sans couche texte (image), comme un PDF imprimé avec « Microsoft Print to PDF ».
 * Sert aux tests (tests/fixtures/romi1-decompte-fictif*.pdf) : le décompte réel de l'utilisateur n'est pas mis dans le dépôt.
 * Usage : node tests/outils/fabriquer-decompte.js  (Playwright + Python/PIL ; à relancer seulement si le modèle change)
 *   produit romi1-decompte-fictif.pdf (totaux justes) et romi1-decompte-fictif-faux.pdf (TTE d'un jour falsifié : à bloquer).
 */
const {chromium}=require('playwright');const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const OUT=path.join(__dirname,'..','fixtures');
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),dur=m=>String(Math.floor(m/60)).padStart(2,'0')+'h'+String(m%60).padStart(2,'0');
const P=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
const JOURS=['di','lu','m','m','je','ve','sa'];
/* deux semaines fictives (45 et 46 de 2026) : [date, début, fin, pause début, pause fin, prime journée] ; null = repos */
const PLAN=[
  ['2026-11-02','07:00','15:30','12:00','12:30','15,54'],['2026-11-03','06:40','17:10','12:15','12:45','15,54'],['2026-11-04','09:00','14:00',null,null,''],
  ['2026-11-05','05:30','16:00','11:30','12:00','9,59'],['2026-11-06','07:15','18:45','13:00','13:30','15,54'],['2026-11-07','08:00','12:30',null,null,''],null,
  ['2026-11-09','06:00','17:30','12:00','12:30','15,54'],['2026-11-10','10:10','19:40','13:20','13:50','15,54'],['2026-11-11','07:30','13:30',null,null,''],
  ['2026-11-12','04:30','15:15','11:45','12:15','15,54'],['2026-11-13','07:00','16:50','12:30','13:00','9,59'],['2026-11-14','06:30','13:00',null,null,''],null];
function construire(faux){
  const debut='2026-11-02',d=k=>new Date(k+'T12:00:00Z'),add=(k,n)=>new Date(d(k).getTime()+n*864e5).toISOString().slice(0,10);
  const lignes=[],semaines=[];let tot={amp:0,tte:0};
  for(let s=0;s<2;s++){
    const sem={num:45+s,amp:0,tte:0,rows:[]};
    for(let i=0;i<7;i++){
      const k=add(debut,s*7+i),p=PLAN[s*7+i],jj=k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4)+' '+JOURS[d(k).getUTCDay()];
      if(!p){sem.rows.push({jj,act:'H3',deb:'12:00',fin:'12:00'});continue}
      const [,a,b,pd,pf,prim]=p,amp=P(b)-P(a),pause=pd?P(pf)-P(pd):0;let tte=amp-pause;
      if(faux&&k==='2026-11-10')tte+=10;   /* une journée falsifiée : TTE ≠ amplitude − pause */
      sem.rows.push({jj,act:'AC',t:'T0',deb:a,rd:pd||'',rf:pf||'',fin:b,amp:hm(amp),coef:'100',tte:hm(tte),prim,pauses:pd?pd+' - '+pf:''});
      sem.rows.push({jj,act:'HA',t:'T0',deb:b,fin:hm(P(b)+10),amp:'00:10',prim:'2,06'});
      sem.amp+=amp+10;sem.tte+=amp-pause;
    }
    semaines.push(sem);tot.amp+=sem.amp;tot.tte+=sem.tte;
  }
  const hs=Math.max(0,tot.tte-70*60);
  const cell=(t,st)=>'<td'+(st?' style="'+st+'"':'')+'>'+(t||'')+'</td>',COUL={AC:'#80ffff;color:#fff',HA:'#ff0000;color:#fff',H3:'#c0c0c0;color:#000'};
  let h='<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:Arial,Helvetica,sans-serif}'
    +'.p{width:595px;height:842px;position:relative}table{position:absolute;left:30px;top:12px;width:536px;border-collapse:collapse;font-size:7.4px}'
    +'td{border:0.7px solid #000;height:14.2px;padding:0 2px;text-align:center;white-space:nowrap}td.l{text-align:left}.t td{background:#808080;color:#fff;font-weight:bold;font-size:8px;border:none}'
    +'.s td{background:#e0e0e0;border-left:none;border-right:none;text-align:left;font-weight:normal}.y{background:#ffffe0}</style></head><body><div class="p"><table>';
  h+='<tr class="t"><td colspan="7" class="l">ROMI1 &nbsp;&nbsp;&nbsp; Jean DUPONT</td><td colspan="9" class="l">Amplitude : '+dur(tot.amp)+' &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; T.T.E. : '+dur(tot.tte)+'</td></tr>';
  h+='<tr>'+['Salariés/Jour/','Act','T.','Heu.','Rep.','Rep.','Heu.','Amplit.','Coef','T.T.E.','NonC.','Prim','DA75','DA100','Pauses','CPRTT'].map((x,i)=>cell(x,[7,9,10].includes(i)?'background:#ffffe0':'')).join('')+'</tr>';
  semaines.forEach((s,i)=>{
    h+='<tr class="s"><td colspan="16"><b>Semaine '+s.num+'</b> &nbsp; Prévu: 35h00 &nbsp;&nbsp; Ampl. : '+dur(s.amp)+' &nbsp;&nbsp; TTE : '+dur(s.tte)+' &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Diff. : '+dur(Math.abs(s.tte-2100))+(i===0?' &nbsp;&nbsp;&nbsp;&nbsp; H.Supp. : '+dur(hs):'')+'</td></tr>';
    for(const r of s.rows)h+='<tr>'+cell(r.jj,'text-align:left')+cell(r.act,'background:'+COUL[r.act])+cell(r.t)+cell(r.deb)+cell(r.rd)+cell(r.rf)+cell(r.fin)+cell(r.amp,'background:#ffffe0')+cell(r.coef)+cell(r.tte,'background:#ffffe0')+cell('','background:#ffffe0')+cell(r.prim)+cell('')+cell('')+cell(r.pauses)+cell('')+'</tr>';
  });
  h+='<tr><td colspan="16" style="border:none;height:10px"></td></tr><tr><td colspan="3" style="background:#80ffff;color:#fff;text-align:left;font-size:5px">AC : JOURS NORMALE</td><td colspan="3" style="background:#c0c0c0;text-align:left;font-size:5px">H3 : REPOS</td><td colspan="3" style="background:#ff0000;color:#fff;text-align:left;font-size:5px">HA : HABILLAGE / DESHABILLAGE</td><td colspan="7"></td></tr>';
  return {html:h+'</table></div></body></html>',tot,semaines,hs};
}
(async()=>{
  const b=await chromium.launch(),pg=await (await b.newContext({viewport:{width:595,height:842},deviceScaleFactor:4})).newPage();
  for(const faux of [false,true]){
    const c=construire(faux),png=path.join(os.tmpdir(),'decompte-'+(faux?'faux':'juste')+'.png');
    await pg.setContent(c.html);await pg.screenshot({path:png});
    const pdf=path.join(OUT,'romi1-decompte-fictif'+(faux?'-faux':'')+'.pdf');
    cp.execFileSync('python3',['-I','-c','import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],resolution=288.0)',png,pdf]);
    console.log(path.relative(process.cwd(),pdf),'amplitude',dur(c.tot.amp),'TTE',dur(c.tot.tte),'HS',dur(c.hs),c.semaines.map(s=>'S'+s.num+' '+dur(s.amp)+'/'+dur(s.tte)).join(' '));
  }
  await b.close();
})();
