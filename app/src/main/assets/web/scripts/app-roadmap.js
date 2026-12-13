/* MesHeures V32.2 — Feuille de route hebdomadaire transport sanitaire */
(function(){
'use strict';
const C={company:"SARL AMBULANCE DE L'UBY",address:"57 rue de Gascogne · 32150 Cazaubon",siret:"79916160900018",employee:"Roth Mickaël",job:"Ambulancier DEA"};
const D=["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
const E=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const dt=s=>{let[a,b,c]=String(s).split('-').map(Number);return new Date(a,b-1,c)};
const iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,'0')+"-"+String(d.getDate()).padStart(2,'0');
const add=(s,n)=>typeof addD==='function'?addD(s,n):(()=>{let d=dt(s);d.setDate(d.getDate()+n);return iso(d)})();
const mon=s=>{let d=dt(s);d.setDate(d.getDate()-((d.getDay()+6)%7));return iso(d)};
const min=t=>{if(!t||!/^\d{2}:\d{2}$/.test(t))return null;let[a,b]=t.split(':').map(Number);return a*60+b};
const H=m=>m==null?'—':Math.floor(Math.round(m)/60)+"h"+String(Math.round(m)%60).padStart(2,'0');
const SD=s=>{let d=dt(s);return String(d.getDate()).padStart(2,'0')+"/"+String(d.getMonth()+1).padStart(2,'0')+"/"+d.getFullYear()};
/* V39.3.2 : numéro de semaine ISO (lundi → dimanche, semaine du jeudi) et nom du fichier « Semaine 50 2026.pdf » */
const semaine=s=>{let d=dt(mon(s));d.setDate(d.getDate()+3);let y=d.getFullYear(),ys=new Date(y,0,1);return {n:Math.ceil((((d-ys)/86400000)+1)/7),y}};
const nomPdf=s=>{const w=semaine(s);return 'Semaine '+w.n+' '+w.y+'.pdf'};
const libSemaine=s=>{const m=mon(s),w=semaine(m);return 'Semaine '+w.n+' · du '+SD(m).slice(0,5)+' au '+SD(add(m,6))};
const semaines=(du,au)=>{let a=mon(du),b=mon(au||du);if(b<a)[a,b]=[b,a];const o=[];for(let k=a;k<=b&&o.length<53;k=add(k,7))o.push(k);return o};
function pm(d){let n=0;(d.p||[]).forEach(p=>{let a=min(p.d),b=min(p.f);if(a!=null&&b!=null)n+=(b<a?b+1440:b)-a});return n}
function mc(d){let a=min(d.deb),b=min(d.fin);if(a==null||b==null)return 0;b=b<=a?b+1440:b;let cur=a,max=0,ps=(d.p||[]).map(p=>{let x=min(p.d),y=min(p.f);if(x==null||y==null)return null;if(y<=x)y+=1440;while(x<a){x+=1440;y+=1440}return{x,y}}).filter(Boolean).sort((x,y)=>x.x-y.x);ps.forEach(p=>{max=Math.max(max,p.x-cur);cur=Math.max(cur,p.y)});return Math.max(max,b-cur)}
/* Repas affiché = repas compté par le moteur (cd(k).ir / cd(k).iru), y compris un choix
   explicite hors plage repas ; « Aucun » est affiché tel quel. Aucune pause n'est inventée. */
function meal(d,r){
  let a=min(d.deb),b=min(d.fin);
  if(a==null||b==null)return null;
  const choice=typeof mhMealChoice==='function'?mhMealChoice(d):null;
  const kind=r&&r.iru?'ENT':(r&&r.ir?'EXT':(choice==='NON'?'NON':null));
  if(!kind)return null;
  const windows=typeof mhMealWindows==='function'?mhMealWindows(DB.s):[];
  let pauseOk=false;
  (d.p||[]).forEach(p=>{
    let x=min(p.d),y=min(p.f);
    if(x==null||y==null)return;
    if(y<=x)y+=1440;
    if(y-x>=30&&windows.some(w=>x>=w.deb&&y<=w.fin))pauseOk=true;
  });
  return {choice:kind,auto:!choice,pauseOk,n:Math.max(1,(r&&(r.iru||r.ir))||1)};
}
function rows(s){let o=[];for(let i=0;i<7;i++){let k=add(s,i),d=DB.days[k]||{t:'REPOS',p:[]},r=typeof cd==='function'?cd(k):{tte:0},a=min(d.deb),b=min(d.fin),work=(d.t==='T'||d.t==='NUIT')&&a!=null&&b!=null,amp=work?((b<=a?b+1440:b)-a):0;o.push({k,d,r,work,label:D[i]+" "+SD(k),status:{
  CP:'CONGÉS PAYÉS',
  RC:'REPOS COMPENSATEUR',
  MAL:'MALADIE',
  FORMATION:'FORMATION',
  MISE_A_NIVEAU:'MISE À NIVEAU DIPLÔME',
  VISITE_MEDICALE:'VISITE MÉDICALE',
  REUNION:'RÉUNION',
  AUTRE_ACTIVITE:'AUTRE ACTIVITÉ',
  NUIT:'NUIT',
  T:'TRAVAIL',
  REPOS:'REPOS'
}[d.t]||String(d.t||'REPOS').replaceAll('_',' '),amp,tte:work?Math.max(0,+r.tte||0):0,pause:pm(d),max:mc(d),meal:work?meal(d,r):null,sa:work?a+i*1440:null,ea:work?((b<=a?b+1440:b)+i*1440):null,holiday:!!d.fer,perm:d.perm||d.permanence||'',tasks:d.tasks||d.taches||d.activites||'',note:d.note||''})}return o}
function dailyTTE(x){
  if(!x.work)return 0;
  return Math.max(0,+x.tte||0);
}
function dailyAmp(x){
  return x.work?Math.max(0,+x.amp||0):0;
}
function checks(r){let a=[];r.forEach(x=>{if(!x.work)return;if(x.amp>840)a.push(["critical",x.label+" : amplitude > 14 h — dépassement à justifier."]);else if(x.amp>720)a.push(["warn",x.label+" : amplitude > 12 h — motif réglementaire/contrepartie à vérifier."]);if(x.max>=360&&x.pause<20)a.push(["warn",x.label+" : aucune pause de 20 min ou plus détectée."]);if(x.meal&&!x.meal.auto&&x.meal.choice!=='NON'&&!x.meal.pauseOk)a.push(["warn",x.label+" : pause repas d'au moins 30 min dans la plage concernée à vérifier."] )});let w=r.filter(x=>x.work).sort((a,b)=>a.ea-b.ea);for(let i=1;i<w.length;i++)if(w[i].sa-w[i-1].ea<660)a.push(["warn",w[i].label+" : repos entre services < 11 h — vérifier la dérogation."]);let t=r.reduce((s,x)=>s+dailyTTE(x),0);if(t>2880)a.push(["critical","Cumul hebdomadaire TTE > 48 h — anomalie à traiter."]);return a}
function make(s){let r=rows(s),a=checks(r),amp=r.reduce((x,y)=>x+y.amp,0),tte=r.reduce((x,y)=>x+dailyTTE(y),0),alerts=a.length?a.map(x=>`<div class="a ${x[0]}"><b>${x[0]==='critical'?'ANOMALIE':'À VÉRIFIER'}</b> · ${E(x[1])}</div>`).join(''):'<div class="a ok"><b>OK</b> · Aucun contrôle de base en anomalie.</div>';
let wn=semaine(s).n;let weekTitle=`Feuille de route — Semaine ${wn} — ${SD(s)} au ${SD(add(s,6))}`;
let body=r.map(x=>{
  if(!x.work){
    let detail=x.note||x.tasks||'';
    return '<tr class="off status-'+(x.d.t||'REPOS')+'"><td colspan="8"><div class="status-row"><span class="status-date">'+E(x.label)+'</span><span class="status-sep">—</span><span class="status-name">'+E(x.status)+'</span></div>'+(x.holiday?'<div class="status-note">JOUR FÉRIÉ</div>':'')+(detail?'<div class="status-detail">'+E(detail)+'</div>':'')+'</td></tr>';
  }
  let pauseText=(x.d.p||[]).filter(p=>p&&(p.d||p.f)).map(p=>(p.d||'??')+'–'+(p.f||'??')).join('<br>');
  if(x.meal&&x.meal.choice==='EXT')pauseText+=(pauseText?'<br>':'')+'Repas · '+(x.meal.n>1?x.meal.n+' × ':'')+'EXTÉRIEUR';
  else if(x.meal&&x.meal.choice==='ENT')pauseText+=(pauseText?'<br>':'')+'Repas · '+(x.meal.n>1?x.meal.n+' × ':'')+'INTÉRIEUR';
  else if(x.meal&&x.meal.choice==='NON')pauseText+=(pauseText?'<br>':'')+'Repas · AUCUN';
  let amp=x.work?H(dailyAmp(x)):'—';
  let tte=x.work?H(dailyTTE(x)):'—';
  let perm=E(x.perm)||'—';
  let tasks=E(x.tasks)||(x.note?'Note : '+E(x.note):'—');
  return '<tr><td><b>'+E(x.label)+'</b>'+(x.holiday?' · FÉRIÉ':'')+'</td><td>'+(x.d.deb||'—')+'</td><td>'+ (pauseText||'—') +'</td><td>'+(x.d.fin||'—')+'</td><td class="num"><b>'+amp+'</b><br><span class="tjed">TTE '+tte+'</span></td><td>'+perm+'</td><td>'+tasks+'</td><td></td></tr>';
}).join('');
return `<!doctype html><html lang=fr><meta charset=utf-8><title>${E(weekTitle)}</title><style>
@page{size:A4 landscape;margin:6mm}
body{font-family:Arial,Helvetica,sans-serif;color:#111;font-size:9pt;margin:0}
*{box-sizing:border-box}
.head{border:1.5px solid #111;padding:8px;margin-bottom:7px}
.g{display:grid;grid-template-columns:1.7fr 1fr 1fr;gap:8px}
.title{font-size:14pt;font-weight:800}
table{width:100%;border-collapse:collapse;table-layout:fixed}
thead{display:table-header-group}
tr{break-inside:avoid;page-break-inside:avoid}
th,td{border:1px solid #222;padding:4.5px 4px;vertical-align:middle;overflow-wrap:anywhere;word-break:break-word}
th{background:#e9ecef;text-align:center;font-size:7.8pt;padding:5px 4px}
th:nth-child(1){width:11%} th:nth-child(2){width:9%} th:nth-child(3){width:17%}
th:nth-child(4){width:9%} th:nth-child(5){width:7%} th:nth-child(6){width:8%}
th:nth-child(7){width:28%} th:nth-child(8){width:11%}
.num{text-align:center;white-space:nowrap}.tjed{font-size:7pt;font-weight:600;color:#555;white-space:nowrap}
.off td{padding:0;border-left:1px solid #222;border-right:1px solid #222;color:#111}
.status-row{width:100%;min-height:30px;display:grid;grid-template-columns:36% 6% 58%;align-items:center;padding:5px 12px;gap:0;font-weight:700}
.status-date{font-size:10.5pt;white-space:nowrap}
.status-sep{text-align:center;font-size:11pt}
.status-name{font-size:12pt;letter-spacing:.15px;white-space:nowrap}
.status-note{padding:0 12px 3px;font-size:6.5pt;font-weight:700}
.status-detail{padding:0 12px 5px;font-size:7pt;font-weight:400;overflow-wrap:anywhere}
.status-CP td,.status-FORMATION td,.status-MISE_A_NIVEAU td,.status-VISITE_MEDICALE td,.status-REUNION td,.status-AUTRE_ACTIVITE td{background:#eef8ee}
.status-RC td{background:#eef4fb}
.status-MAL td{background:#fff5e8}
.status-REPOS td{background:#f5f5f5}
@media print and (orientation:portrait){
 .status-row{grid-template-columns:38% 6% 56%;padding:4px 7px}
 .status-date{font-size:8.2pt}
 .status-sep{font-size:8.5pt}
 .status-name{font-size:9.2pt}
 .status-note{font-size:5.5pt}
 .status-detail{font-size:5.8pt}
}
.sum{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:8px;break-inside:avoid;page-break-inside:avoid}
.box{border:1px solid #333;padding:6px;text-align:center}
.box b{display:block;font-size:11pt}
.a{border-left:4px solid #777;background:#f4f4f4;padding:4px 6px;margin:2px 0;font-size:7.2pt;overflow-wrap:anywhere;break-inside:avoid}
.warn{border-left-color:#b36b00;background:#fff8e8}
.critical{border-left-color:#a40000;background:#fff0f0}
.ok{border-left-color:#287a2b;background:#eef8ee}
.sig{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:9px;break-inside:avoid;page-break-inside:avoid}
.s{border:1px solid #222;min-height:55px;padding:6px}
.foot{margin-top:7px;font-size:7pt;color:#444;line-height:1.3;overflow-wrap:anywhere}
@media print and (orientation:portrait){
 body{font-size:8.5pt}
 .head{padding:7px;margin-bottom:6px}
 .g{grid-template-columns:1.4fr 1fr 1fr;gap:4px}
 .title{font-size:13pt}
 th{font-size:7.2pt;padding:4px 3px}
 th,td{padding:4px 3px}
 th:nth-child(1){width:12%} th:nth-child(2){width:9%} th:nth-child(3){width:19%}
 th:nth-child(4){width:9%} th:nth-child(5){width:8%} th:nth-child(6){width:9%}
 th:nth-child(7){width:23%} th:nth-child(8){width:11%}
 .a,.foot{font-size:7pt}
 .box{padding:5px;font-size:7pt}
 .box b{font-size:10pt}
 .sig{gap:4px}
 .s{min-height:58px;padding:5px}
}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style><body>
<div class=head><div class=g><div><div class=title>FEUILLE DE ROUTE HEBDOMADAIRE</div>Transport sanitaire · feuille individuelle</div><div><b>Entreprise</b><br>${E(C.company)}<br>${E(C.address)}<br>SIRET ${E(C.siret)}</div><div><b>Salarié</b><br>${E(C.employee)}<br>${E(C.job)}</div></div><div style="margin-top:5px"><b>Semaine n° ${wn}</b> · du <b>${SD(s)}</b> au <b>${SD(add(s,6))}</b> · Généré le ${SD(iso(new Date()))}</div></div>
<table><thead><tr><th>Jour</th><th>Heure de prise<br>de service</th><th>Pause(s) réglementaire(s) et/ou repas<br>Début – Fin · Lieu</th><th>Heure de fin<br>de service</th><th>Amplitude<br>journalière<br><small>+ TTE jour</small></th><th>Permanence<br>Type 1 / 2 / 3</th><th>Tâches complémentaires<br>ou activités annexes</th><th>Signature(s)</th></tr></thead><tbody>${body}</tbody></table>
<div class=sum><div class=box><b>${r.filter(x=>x.work).length}</b>jours travaillés</div><div class=box><b>${H(amp)}</b>amplitude cumulée</div><div class=box><b>${H(tte)}</b>TTE calculé</div></div>
<div class=sig><div class=s><b>Employeur / représentant</b><br><br>Signature :</div><div class=s><b>Salarié</b><br><br>Signature :</div></div>
<div class=foot><b>Observations éventuelles :</b> ___________________________________________________________________________________________<br>
(1) Lieu : <b>ENT</b> = entreprise · <b>DOM</b> = domicile · <b>EXT</b> = extérieur. La feuille doit être signée chaque jour ou, en cas d'impossibilité, dans les meilleurs délais et, en tout état de cause, chaque semaine.<br>
Document généré par MesHeures et structuré selon le modèle réglementaire. Références : arrêté du 19 décembre 2001 modifié le 18 août 2009 · accord du 16 juin 2016.</div>
</body></html>`}
/* V39.3.2 : PDF enregistrés directement dans Téléchargements › amplitude semaine (Android), nommés « Semaine 50 2026.pdf »,
   une ou plusieurs semaines d'un coup. Sans Android (navigateur) : impression comme avant. */
let file=[],enCours=null,suivi=0;
function etat(t){const e=document.getElementById('mhRoadmapEtat');if(e)e.textContent=t}
function suivant(){
  if(enCours||!file.length)return;
  const s=file.shift(),id='rm'+(++suivi);enCours={id,s,nom:nomPdf(s)};
  etat('Enregistrement de '+enCours.nom+'…');
  try{window.MesHeuresAndroid.pdfEnregistrer(id,make(s),enCours.nom)}catch(e){retour(id,false,String(e&&e.message||e))}
}
const bilan={ok:[],ko:[]};
function retour(id,ok,texte){
  if(!enCours||enCours.id!==id)return;
  (ok?bilan.ok:bilan.ko).push(enCours.nom+(ok?'':' : '+texte));enCours=null;
  if(file.length){suivant();return}
  const m=(bilan.ok.length?bilan.ok.length+' PDF enregistré(s) dans Téléchargements › amplitude semaine :\n'+bilan.ok.join('\n'):'')+
    (bilan.ko.length?(bilan.ok.length?'\n\n':'')+'Échec :\n'+bilan.ko.join('\n'):'');
  etat(bilan.ko.length?'Terminé avec '+bilan.ko.length+' échec(s).':'Terminé : '+bilan.ok.length+' PDF enregistré(s).');
  bilan.ok=[];bilan.ko=[];
  if(window.MHDialogue)MHDialogue.info({titre:'Feuilles de route',message:m});
}
function imprimer(s){let h=make(s);if(window.MesHeuresAndroid?.printHtml)MesHeuresAndroid.printHtml(h);else{let w=window.open('','_blank');if(!w){alert('Aperçu indisponible');return}w.document.write(h);w.document.close();let done=false;const go=()=>{if(done)return;done=true;try{w.requestAnimationFrame(()=>w.requestAnimationFrame(()=>w.print()))}catch(_e){w.print()}};w.onload=go;setTimeout(go,900)}}
function inject(){let sec=document.getElementById('s-paie');if(!sec||document.getElementById('mhRoadmapCard'))return;let c=document.createElement('div');c.id='mhRoadmapCard';c.className='card';
  c.innerHTML=`<h2>📄 Feuille de route hebdomadaire</h2><div class="al i" style="margin-bottom:9px">Feuille individuelle transport sanitaire A4, enregistrée directement dans <b>Téléchargements › amplitude semaine</b> sous le nom « Semaine 50 2026.pdf ». Un PDF du même nom déjà créé par MesHeures est remplacé.</div>`+
  `<div class="g2"><div><label>De la semaine du lundi</label><input type=date id=mhRoadmapDate><div class=mut id=mhRoadmapDu style="margin-top:4px"></div></div><div><label>À la semaine du lundi</label><input type=date id=mhRoadmapAu><div class=mut id=mhRoadmapAuTxt style="margin-top:4px"></div></div></div>`+
  `<button id=mhRoadmapPdf style="width:100%;margin-top:10px">📄 Enregistrer le PDF</button><div class=mut id=mhRoadmapEtat style="margin-top:6px"></div>`+
  `<button class=g id=mhRoadmapImprimer style="width:100%;margin-top:6px">🖨️ Imprimer ou choisir un autre emplacement (première semaine)</button>`+
  `<div class=mut style="margin-top:8px">Le repas indiqué pour chaque journée (Extérieur, Intérieur ou Aucun) est celui choisi dans la saisie de la journée.</div>`;
  /* V39.3.4-B : insérée juste après la carte de la période, dans SON parent (un groupe de rangement peut l'avoir déplacée : « insertBefore » sur l'écran levait alors une erreur) */
  let a=document.getElementById('pAlign')?.closest('.card');if(a&&a.parentNode)a.after(c);else sec.insertBefore(c,sec.firstChild);
  let i=document.getElementById('mhRoadmapDate'),j=document.getElementById('mhRoadmapAu'),b=document.getElementById('mhRoadmapPdf');
  const maj=()=>{i.value=mon(i.value||today());if(!j.value||j.value<i.value)j.value=i.value;j.value=mon(j.value);
    document.getElementById('mhRoadmapDu').textContent=libSemaine(i.value);document.getElementById('mhRoadmapAuTxt').textContent=libSemaine(j.value);
    const n=semaines(i.value,j.value).length;b.textContent=n>1?'📄 Enregistrer les '+n+' PDF (semaines '+semaine(i.value).n+' à '+semaine(j.value).n+')':'📄 Enregistrer le PDF ('+nomPdf(i.value).replace(/\.pdf$/,'')+')'};
  i.value=mon((DB.per&&DB.per.start)||today());j.value=i.value;maj();i.onchange=()=>{j.value='';maj()};j.onchange=maj;
  document.getElementById('mhRoadmapImprimer').onclick=()=>{try{imprimer(mon(i.value||today()))}catch(e){alert('Impression impossible : '+(e&&e.message||e))}};
  b.onclick=()=>{try{const l=semaines(i.value,j.value);
    if(!window.MesHeuresAndroid?.pdfEnregistrer){imprimer(l[0]);return}
    if(enCours||file.length){etat('Enregistrement déjà en cours…');return}
    file=l.slice();suivant()}catch(e){console.error('Feuille de route',e);let m='Génération du PDF impossible : '+(e&&e.message||e);if(window.MesHeuresAndroid?.toast)MesHeuresAndroid.toast(m);else alert(m)}};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{inject();setTimeout(inject,700)}, {once:true});else{inject();setTimeout(inject,700)}
window.MHRoadmap={generate:s=>make(mon(s||today())),semaine,nomPdf,semaines,libSemaine,retour};
})();
