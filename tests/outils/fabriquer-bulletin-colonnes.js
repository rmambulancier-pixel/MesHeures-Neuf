#!/usr/bin/env node
/*
 * V37.9.1-C : fabrique un bulletin de paie FICTIF (Jean DUPONT) à la maquette du bulletin réel : libellés à gauche,
 * colonnes Base / Taux / Montant séparées par des traits, police à empattements, PDF avec couche texte.
 * Tesseract y rend libellés et nombres en blocs séparés (cas du bulletin réel où « HS 50 % » restait vide).
 * Usage : node tests/outils/fabriquer-bulletin-colonnes.js  → tests/fixtures/pdf/bulletin-colonnes-fictif.pdf
 */
const {chromium}=require('playwright');
const L=[['Salaire de base','151.67','13.80','2 093.05'],['',''],['Heures supplémentaires 25%','24.50','17.25','422.63'],['Heures supplémentaires 50%','9.75','20.70','201.83'],
['Indemnité d\'habillage et de déshabillage','3.00','12.60','37.80'],['Indemnité de Repas','11.00','5.30','58.30'],['<b>Salaire brut</b>','','','2 813.61'],['',''],['<b>Santé</b>'],['Sécurité Sociale - Mal. Mat. Inval. Décès'],['Complémentaire - Incap. Inval. Décès','2 813.61','0.60'],['',''],
['Indemnité de Repas','11.00','10.40','114.40'],['Indemnité de Repas unique','2.00','9.69','19.38'],['<b>Net payé</b>','','','2 214.37']];   /* V38.0.0 : parts non soumises et net, comme le bulletin réel */
const rows=L.map(r=>`<tr><td class=l>${r[0]||'&nbsp;'}</td><td>${r[1]||''}</td><td>${r[2]||''}</td><td>${r[3]||''}</td></tr>`).join('');
const html=`<html><head><style>body{font-family:'Liberation Serif','Times New Roman',serif;font-size:10.5px;margin:30px}table{border-collapse:collapse;width:100%}
th{background:#00008b;color:#fff;padding:8px;font-size:12px}td{padding:0 6px;text-align:right;line-height:1.4;border-left:1px solid #000}td.l{text-align:left;border-left:none;width:55%}</style></head><body>
<p><b>BULLETIN DE PAIE - EXEMPLE FICTIF</b> &nbsp; Période du 01/10/2026 au 31/10/2026 &nbsp; Jean DUPONT</p><p>Emploi : <b>AMBULANCIER</b> &nbsp; Ancienneté : <b>5 ans et 2 mois</b></p>
<table><tr><th>Eléments de paie</th><th>Base</th><th>Taux</th><th>Montant</th></tr>${rows}</table></body></html>`;
(async()=>{const b=await chromium.launch(),p=await b.newPage();await p.setContent(html);await p.pdf({path:require('path').join(__dirname,'..','fixtures','pdf','bulletin-colonnes-fictif.pdf'),format:'A4'});await b.close()})();
