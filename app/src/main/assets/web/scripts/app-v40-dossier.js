/*
 * MesHeures V40 · E2 : dossier opposable, relevé par relevé.
 *
 * Un PDF par relevé de paie, à remettre tel quel (avocat, inspection du travail, conseil de prud'hommes) :
 *  1. salarié et période ; 2. synthèse MesHeures (moteur : calcPer, brutOf) ;
 *  3. relevé employeur ROMI1 rapproché jour par jour (MHRomiRecon) ; 4. HS payées ou converties en repos (MHConversionsRC) ;
 *  5. bulletin du mois de paie et rapprochement (mhV30MonthEvidence) ; 6. anomalies réglementaires (mhLegalAudit) ;
 *  7. journées scellées (empreinte du coffre de preuves) ; 8. historique des modifications ; 9. intégrité et vérification.
 * Deux pièces jointes dans le PDF : le journal de preuves complet (JSON) et une page de vérification autonome (HTML) qui
 * recalcule la chaîne dans n'importe quel navigateur et la confronte aux ancrages du Drive.
 *
 * Lecture seule : rien n'est écrit dans DB ni dans le coffre. Aucun calcul propre : modules existants seulement.
 * Les écarts sont des constats chiffrés et sourcés, pas des créances établies.
 */
(function(root){
  'use strict';
  const safe=(f,d)=>{try{return f()}catch(e){return d}};
  const version=()=>safe(()=>document.querySelector('meta[name="application-version"]').content,'inconnue');
  const NR='non renseigné';
  const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const TYPES={T:'Travail',NUIT:'Nuit',REPOS:'Repos',CP:'Congé payé',RC:'Repos compensateur',MAL:'Maladie',FORMATION:'Formation',
    MISE_A_NIVEAU:'Mise à niveau diplôme',VISITE_MEDICALE:'Visite médicale',REUNION:'Réunion',AUTRE_ACTIVITE:'Autre activité'};
  const isoDay=k=>/^\d{4}-\d{2}-\d{2}$/.test(String(k||''));
  const num=v=>v!==null&&v!==''&&v!==undefined&&Number.isFinite(Number(v));
  const p2=n=>String(n).padStart(2,'0');
  const dFr=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4):NR;
  const dCourt=k=>isoDay(k)?k.slice(8)+'/'+k.slice(5,7):NR;
  const mFr=ym=>/^\d{4}-\d{2}$/.test(String(ym||''))?MOIS[+ym.slice(5,7)-1]+' '+ym.slice(0,4):NR;
  const hm=m=>num(m)?(Number(m)<0?'−':'')+F(Math.abs(Math.round(Number(m)))):NR;
  const hmS=m=>num(m)?(Number(m)>0?'+':'')+hm(m):NR;
  const hDec=h=>num(h)?hm(Math.round(Number(h)*60)):NR;
  const eur=n=>{if(!num(n))return NR;const v=Number(n),s=Math.abs(v).toFixed(2).split('.');return (v<0?'−':'')+s[0].replace(/\B(?=(\d{3})+(?!\d))/g,' ')+','+s[1]+' €'};
  const dtFr=iso=>{const d=new Date(iso);return isNaN(d.getTime())?NR:p2(d.getDate())+'/'+p2(d.getMonth()+1)+'/'+d.getFullYear()+' à '+p2(d.getHours())+'h'+p2(d.getMinutes())};
  const jours=(a,b)=>{const out=[];for(let k=a;k<=b;k=addD(k,1))out.push(k);return out};
  const travail=t=>t==='T'||t==='NUIT';

  /* ---------- relevés proposés : ceux qui contiennent au moins une journée saisie ---------- */
  function releves(){
    const days=safe(()=>DB.days,{})||{},ks=Object.keys(days).filter(isoDay).sort(),now=today(),out=[];
    if(!ks.length)return out;
    for(let ps=mhQuatorzaine.payPeriod(ks[0]).start;ps<=now;){
      const pp=mhQuatorzaine.payPeriod(ps),pe=pp.end;
      if(ks.some(k=>k>=ps&&k<=pe))out.push({debut:ps,fin:pe,nb:pp.nb||Math.round((nDays(ps,pe)+1)/14),moisPaie:mhQuatorzaine.payMonth(ps),enCours:pe>=now});
      ps=addD(pe,1);
    }
    return out.reverse();
  }

  /* ---------- changement d'une journée, en clair ---------- */
  const CHAMPS={t:'Type',deb:'Début',fin:'Fin',p:'Pauses',fer:'Férié',note:'Note',repas:'Repas',meal:'Repas'};
  function valeur(k,v){
    if(v===undefined||v===null||v==='')return '—';
    if(k==='t')return TYPES[v]||String(v);
    if(k==='p')return Array.isArray(v)&&v.length?v.map(x=>(x&&x.d||'?')+'-'+(x&&x.f||'?')).join(', '):'aucune';
    if(typeof v==='boolean')return v?'oui':'non';
    return typeof v==='object'?JSON.stringify(v):String(v);
  }
  function resume(d){return !d?'—':(TYPES[d.t]||d.t||'Repos')+(travail(d.t)?' '+(d.deb||'?')+' → '+(d.fin||'?'):'')}
  function changement(avant,apres,origine){
    if(origine==='existant')return 'Scellement initial : '+resume(apres);
    if(!apres)return 'Journée effacée (était : '+resume(avant)+')';
    if(!avant)return 'Création : '+resume(apres)+(apres.p&&apres.p.length?' · pauses '+valeur('p',apres.p):'');
    const cles=[...new Set(Object.keys(avant).concat(Object.keys(apres)))].sort((a,b)=>(a in CHAMPS?0:1)-(b in CHAMPS?0:1)||a.localeCompare(b));
    const l=cles.filter(k=>JSON.stringify(avant[k]===undefined?null:avant[k])!==JSON.stringify(apres[k]===undefined?null:apres[k]))
      .map(k=>(CHAMPS[k]||k)+' : '+valeur(k,avant[k])+' → '+valeur(k,apres[k]));
    return l.length?l.join(' · '):'Aucune différence visible';
  }

  /* ---------- données du dossier ---------- */
  async function donnees(debut,fin,opts){
    opts=opts||{};
    if(!isoDay(debut)||!isoDay(fin)||debut>fin)throw new Error('période invalide');
    const P=root.MHPreuves;if(!P||typeof P.journal!=='function')throw new Error('coffre de preuves indisponible');
    const S=safe(()=>DB.s,{})||{},days=safe(()=>DB.days,{})||{},periode=jours(debut,fin);
    const nb=Math.round(periode.length/14),aligne=periode.length%14===0&&mhQuatorzaine.isStart(debut);
    const moisPaie=safe(()=>mhQuatorzaine.payMonth(debut),null);

    /* journal complet (copie) et vérification */
    const L=(await P.journal()).sort((a,b)=>a.n-b.n),verif=await P.verifier(),e=P.etat();
    const parJour={};L.forEach(l=>{(parJour[l.k]=parJour[l.k]||[]).push(l)});

    /* synthèse du moteur, seulement sur quatorzaines entières */
    let synthese=null;
    if(aligne&&nb>0)safe(()=>{const R=calcPer(debut,nb),G=R.G,b=brutOf(G);
      synthese={jours:G.trav,tte:G.tte,amp:G.amp,h25:G.h25,h50:G.h50,idaj:G.idaj,nuit:G.nuit,hab:G.hab,ir:G.ir,iru:G.iru,
        brut:b.tot,netSal:b.netSal,netEst:b.netEst,quatorzaines:R.Q.map(q=>({debut:q.start,fin:addD(q.start,13),tte:q.tte,seuil:q.seuil,h25:q.h25,h50:q.h50}))}});

    /* ROMI1 jour par jour */
    const romi=safe(()=>root.MHRomiRecon.analyze({start:debut,end:fin}),null);
    /* HS payées ou converties en repos, relevés ROMI1 compris dans la période */
    const rc=safe(()=>root.MHConversionsRC.releves().filter(x=>x.debut>=debut&&x.fin<=fin),[]);
    /* bulletin du mois de paie et rapprochement */
    const bul=safe(()=>(DB.bulletins||[]).find(b=>b&&b.mois===moisPaie),null);
    const rap=safe(()=>root.mhV30MonthEvidence().find(r=>r.mois===moisPaie&&r.bulletin),null);
    /* anomalies réglementaires de la période */
    const anomalies=safe(()=>(root.mhLegalAudit(mhQuatorzaine.start(debut),Math.max(1,nb))||[]).filter(a=>a.k>=debut&&a.k<=fin)
      .map(a=>({date:a.k,niveau:a.lvl==='b'?'Critique':'À vérifier',message:a.m,regle:a.rule||''})).sort((a,b)=>a.date.localeCompare(b.date)),[]);

    /* journées : valeurs du moteur et sceau */
    const etatCourant=safe(()=>JSON.parse(localStorage.getItem('mh_preuves_v40')).courant,{})||{};
    const journees=periode.filter(k=>days[k]&&!P.vide(days[k])).map(k=>{
      const d=days[k],r=cd(k),w=travail(d.t),h=parJour[k]||[],der=h[h.length-1];
      const hActuel=P.sha256(P.canon(d));
      return {date:k,type:TYPES[d.t]||d.t||'Repos',ferie:!!d.fer,horaires:w?(d.deb||'?')+' → '+(d.fin||'?'):'—',
        pauses:w?(Array.isArray(d.p)?d.p:[]).filter(p=>p&&(p.d||p.f)).map(p=>(p.d||'?')+'-'+(p.f||'?')).join(', ')||'aucune':'—',
        tte:w?r.tte:null,amp:w?r.amp:null,empreinte:etatCourant[k]||null,
        scelleeLe:h.length?h[0].le:null,initial:!!h.length&&h[0].origine==='existant',modifications:Math.max(0,h.length-1),derniereOrigine:der?der.origine:null,
        conforme:!!der&&der.hJour===hActuel};
    });

    /* historique : toutes les inscriptions des journées de la période, avec le changement en clair */
    const historique=[];
    periode.forEach(k=>{let avant=null;(parJour[k]||[]).forEach(l=>{const apres=l.contenu?JSON.parse(l.contenu):null;
      historique.push({n:l.n,le:l.le,date:k,origine:l.origine,changement:changement(avant,apres,l.origine),hJour:l.hJour});avant=apres})});
    historique.sort((a,b)=>a.n-b.n);

    /* scellement initial (installation du coffre) : il atteste l'intégrité à partir de sa date, jamais le passé */
    const ini=L.filter(l=>l.origine==='existant');
    const scellementInitial=ini.length?{le:ini[0].le,journees:ini.length,periode:journees.filter(j=>j.initial).length}:null;
    const tete=e.tete?{n:e.tete.n,h:e.tete.h,le:e.tete.le||null}:null;
    const ancrages=(e.ancrages||[]).map(a=>({le:a.le,lignes:a.lignes,empreinte:a.empreinte,concordant:!!L[a.lignes-1]&&L[a.lignes-1].h===a.empreinte}));
    return {
      meta:{format:'MesHeures Dossier opposable',version:version(),generatedAt:opts.generatedAt||new Date().toISOString(),
        periode:{debut,fin,quatorzaines:nb,alignee:aligne},moisPaie,scellementInitial},
      identite:{nom:S.nom||null,embauche:S.emb||null,tauxHoraire:num(S.taux)?Number(S.taux):null,baseHebdo:num(S.base)?Number(S.base):null},
      synthese,romi,rc,bulletin:bul?{mois:bul.mois,brut:num(bul.brut)?+bul.brut:null,net:num(bul.net)?+bul.net:null,hNorm:num(bul.hNorm)?+bul.hNorm:null,
        hs25H:num(bul.hs25H)?+bul.hs25H:null,hs50H:num(bul.hs50H)?+bul.hs50H:null,habH:num(bul.habH)?+bul.habH:null,ir:num(bul.irN)?+bul.irN:null,iru:num(bul.iruN)?+bul.iruN:null}:null,
      rapprochement:rap?{du:rap.calcMin,paye:rap.paidMin,ecart:rap.ecartMin,ecartEur:rap.ecartEur}:null,
      anomalies,journees,historique,
      /* V39.9.0 (V40 E3) : anomalies employeur de la période (écarts chiffrés et sourcés) */
      anomaliesEmployeur:safe(()=>root.MHAnomaliesEmployeur.pourPeriode(debut,fin).map(c=>({statut:c.niveau==='ecart'&&c.euros!=null?safe(()=>root.MHCreances.STATUTS[root.MHCreances.statut(c.id)],null):null,type:c.type,niveau:c.niveau,certitude:c.certitude,titre:c.titre,detail:c.detail,euros:c.euros,base:c.base||null,sources:c.sources})),[]),
      integrite:{chaine:{ok:!!verif.ok,raison:verif.raison||null,lignes:verif.lignes,nonInscrites:(verif.nonInscrites||[]).filter(k=>k>=debut&&k<=fin)},
        tete,ancrages,drive:e.natif&&e.natif.dernier?{dernier:e.natif.dernier,fichier:e.natif.fichier||null}:null},
      _journal:L
    };
  }

  /* ---------- pièces jointes (ASCII strict : le PDF est un fichier texte) ---------- */
  const asciiJs=s=>String(s).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const asciiHtml=s=>String(s).replace(/[\u007f-\uffff]/g,c=>'&#'+c.charCodeAt(0)+';');
  function journalJson(d){
    const o={format:'mesheures-preuves-export-1',application:'MesHeures',version:d.meta.version,genereLe:d.meta.generatedAt,
      periode:{debut:d.meta.periode.debut,fin:d.meta.periode.fin},tete:d.integrite.tete,
      ancrages:d.integrite.ancrages.map(a=>({le:a.le,lignes:a.lignes,empreinte:a.empreinte})),
      methode:'Chaque ligne : h = SHA-256 de la forme canonique (clés triées, JSON) de la ligne sans « h » ; prec = h de la ligne précédente '+
        '(null pour la première) ; hJour = SHA-256 de « contenu » (null si la journée est effacée). La tête est le h de la dernière ligne ; '+
        'chaque ancrage Drive porte le nombre de lignes et l’empreinte de la ligne correspondante.',
      lignes:d._journal};
    return asciiJs(JSON.stringify(o));
  }
  function verificateur(json){
    const css='body{font:15px/1.45 system-ui,Arial,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#111}h1{font-size:21px}'+
      '.ok{color:#0a6b2d;font-weight:700}.ko{color:#b00020;font-weight:700}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0}'+
      'th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}code{font-size:12px;word-break:break-all}';
    const html='<h1>Vérification du journal de preuves MesHeures</h1><p>Cette page recalcule, dans ce navigateur et sans connexion, '+
      'l’empreinte SHA-256 de chaque ligne du journal joint au dossier, vérifie leur enchaînement, puis compare le résultat aux empreintes '+
      'déposées dans le Drive (fichiers « ancrage-….json » du dossier « MesHeures Preuves », dont la date de création est attestée par Google).</p>'+
      '<p>Les lignes d’origine « existant » forment le scellement initial, fait à l’installation du coffre : elles prouvent que ces journées n’ont pas changé depuis cette date, pas leur passé.</p>'+
      '<div id="r">Calcul en cours…</div>';
    const js=`(async function(){
const R=document.getElementById('r'),D=JSON.parse(document.getElementById('d').textContent),L=D.lignes.slice().sort(function(a,b){return a.n-b.n});
const esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
function canon(v){if(v===null||typeof v!=='object')return JSON.stringify(v===undefined?null:v);if(Array.isArray(v))return '['+v.map(canon).join(',')+']';
return '{'+Object.keys(v).filter(function(k){return v[k]!==undefined}).sort().map(function(k){return JSON.stringify(k)+':'+canon(v[k])}).join(',')+'}'}
if(!window.crypto||!crypto.subtle){R.innerHTML='<p class="ko">Ce navigateur ne permet pas le calcul SHA-256 (ouvrir le fichier avec Chrome, Firefox, Edge ou Safari récent).</p>';return}
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(b),function(x){return x.toString(16).padStart(2,'0')}).join('')}
let prec=null,err=null;
for(let i=0;i<L.length;i++){const l=L[i];
 if(l.n!==i+1){err='ligne '+(i+1)+' manquante';break}
 if(l.prec!==prec){err='chaînage rompu à la ligne '+l.n;break}
 const x=Object.assign({},l);delete x.h;if(await sha(canon(x))!==l.h){err='ligne '+l.n+' modifiée après son inscription';break}
 if((l.contenu==null?null:await sha(l.contenu))!==l.hJour){err='contenu de la ligne '+l.n+' altéré';break}
 prec=l.h}
if(!err&&D.tete&&(D.tete.n!==L.length||D.tete.h!==prec))err='tête annoncée différente de la dernière ligne';
let h='<p class="'+(err?'ko':'ok')+'" id="resultat" data-ok="'+(err?0:1)+'">'+(err?'Chaîne rompue : '+esc(err)+'.':'Chaîne intacte : '+L.length+' lignes recalculées, aucune modification après inscription.')+'</p>';
if(!err)h+='<p>Empreinte de tête (ligne '+L.length+') : <code>'+esc(prec)+'</code></p>';
const A=D.ancrages||[];
h+='<h2>Ancrages dans le Drive</h2>'+(A.length?'<table><tr><th>Demandé le</th><th>Ligne</th><th>Empreinte déposée</th><th>Dans ce journal</th></tr>'+A.map(function(a){const l=L[a.lignes-1],c=!err&&l&&l.h===a.empreinte;
 return '<tr><td>'+esc(new Date(a.le).toLocaleString('fr-FR'))+'</td><td>'+esc(a.lignes)+'</td><td><code>'+esc(a.empreinte)+'</code></td><td class="'+(c?'ok':'ko')+'" data-ancrage="'+(c?1:0)+'">'+(c?'identique':'différente')+'</td></tr>'}).join('')+'</table>'+
 '<p>À comparer avec le champ « empreinte » des fichiers du Drive : une empreinte identique prouve que les lignes jusqu’à celle-ci existaient, inchangées, à la date du fichier.</p>':'<p>Aucun ancrage enregistré.</p>');
const P=D.periode||{},der={};L.forEach(function(l){if(l.k>=P.debut&&l.k<=P.fin)der[l.k]=l});
const ks=Object.keys(der).sort();
h+='<h2>Journées de la période ('+esc(P.debut)+' au '+esc(P.fin)+') : dernier état scellé</h2><table><tr><th>Journée</th><th>Contenu</th><th>Ligne</th><th>Inscrite le</th></tr>'+
 ks.map(function(k){const l=der[k];return '<tr><td>'+esc(k)+'</td><td><code>'+esc(l.contenu==null?'(effacée)':l.contenu)+'</code></td><td>'+l.n+'</td><td>'+esc(new Date(l.le).toLocaleString('fr-FR'))+'</td></tr>'}).join('')+'</table>';
h+='<h2>Méthode</h2><p>'+esc(D.methode)+'</p>';
R.innerHTML=h})();`;
    return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<title>Verification MesHeures</title><style>'+css+'</style></head><body>'+asciiHtml(html)+
      '<script id="d" type="application/json">'+json.replace(/</g,'\\u003c')+'</script><script>'+asciiJs(js)+'</script></body></html>';
  }

  /* ---------- document ---------- */
  const portee=si=>'le coffre a été installé le '+dtFr(si.le)+' ; les '+si.journees+' journées existantes y ont été scellées ce jour-là. Pour ces journées, le dossier prouve seulement qu’elles n’ont pas été modifiées depuis cette date (et depuis chaque dépôt Drive), pas qu’elles ont été saisies au jour le jour ni qu’elles sont exactes. Seules les journées saisies après l’installation sont horodatées à leur saisie, et la date n’est opposable qu’à partir du premier dépôt Drive qui les couvre.';

  function blocs(d,o){
    const B=[],H1=t=>B.push({k:'h1',t}),H2=t=>B.push({k:'h2',t}),P=(t,s)=>B.push({k:'p',t,small:!!s}),
      KV=rows=>B.push({k:'kv',rows}),T=(cols,rows,empty)=>B.push({k:'table',cols,rows,empty});
    const m=d.meta,pe=m.periode,s=d.synthese,ro=d.romi,it=d.integrite;
    H1('MesHeures · Dossier opposable');
    P('Relevé du '+dFr(pe.debut)+' au '+dFr(pe.fin)+' ('+pe.quatorzaines+' quatorzaine'+(pe.quatorzaines>1?'s':'')+') · mois de paie : '+mFr(m.moisPaie)+' · généré le '+dtFr(m.generatedAt)+' · MesHeures '+m.version);
    P('Dossier établi par le salarié à partir de ses relevés personnels d’heures. Chaque journée est scellée dans un journal chaîné (SHA-256) dont l’empreinte est déposée chaque semaine dans un dossier Google Drive : toute modification postérieure à un dépôt est détectable (section 9 et pièces jointes). Les écarts sont des constats chiffrés et sourcés, pas des créances établies.',true);
    if(m.scellementInitial)P('Portée de la preuve : '+portee(m.scellementInitial),true);

    H2('1. Salarié et période');
    KV([['Salarié',d.identite.nom||NR],['Date d’embauche',d.identite.embauche?dFr(d.identite.embauche):NR],
      ['Taux horaire',d.identite.tauxHoraire!=null?eur(d.identite.tauxHoraire)+' / h':NR],['Base hebdomadaire',d.identite.baseHebdo!=null?d.identite.baseHebdo+' h':NR],
      ['Période',dFr(pe.debut)+' → '+dFr(pe.fin)],['Journées enregistrées',String(d.journees.length)]]);

    H2('2. Synthèse MesHeures (moteur de calcul de l’application)');
    if(!s)P('Période hors quatorzaines entières : synthèse non calculée.',true);
    else{
      KV([['Jours travaillés',String(s.jours)],['Temps de travail effectif',hm(s.tte)],['Amplitude',hm(s.amp)],['HS 25 % / HS 50 %',hm(s.h25)+' / '+hm(s.h50)],
        ['IDAJ · nuit · habillage',hm(s.idaj)+' · '+hm(s.nuit)+' · '+hm(s.hab)],['Paniers IR / IRU',s.ir+' / '+s.iru],
        ['Brut estimé',eur(s.brut)],['Net estimé (total versé)',eur(s.netEst)]]);
      T([{t:'Quatorzaine',w:120},{t:'TTE',w:70,a:'r'},{t:'Seuil HS',w:70,a:'r'},{t:'HS 25 %',w:70,a:'r'},{t:'HS 50 %',w:70,a:'r'}],
        s.quatorzaines.map(q=>[dCourt(q.debut)+' → '+dCourt(q.fin),hm(q.tte),hm(q.seuil),hm(q.h25),hm(q.h50)]),'');
    }

    H2('3. Relevé de l’employeur (ROMI1), jour par jour');
    if(!ro||ro.statut==='absent')P('Aucun relevé ROMI1 enregistré pour cette période.',true);
    else if(ro.statut==='non_comparable')P('Relevé(s) ROMI1 chevauchant la période sans la couvrir : '+(ro.releves||[]).map(r=>dFr(r.debut)+' → '+dFr(r.fin)).join(', ')+'. Comparaison impossible.',true);
    else{
      const em=ro.employeur||{},mh=ro.mesheures||{};
      KV([['Relevé',dFr(ro.releve.debut)+' → '+dFr(ro.releve.fin)+(ro.statut==='partiel'?' (partiel)':'')],
        ['TTE (employeur / MH)',hm(em.tte)+' / '+hm(mh.tte)+(ro.ecartTte!=null?' · écart '+hmS(ro.ecartTte):'')],
        ['Présence (employeur / MH)',(em.presence!=null?em.presence:NR)+' / '+(mh.jours!=null?mh.jours:NR)],
        ['HS (employeur / MH)',hm(em.hs)+' / '+(mh.hs!=null?hm(mh.hs):'non comparable')],
        ['Écart expliqué (journées)',ro.journalier&&ro.journalier.disponible?hmS(ro.journalier.ecartExplique)+(ro.journalier.ecartRestant?' · reste '+hmS(ro.journalier.ecartRestant):''):'détail journalier ROMI1 absent']]);
      const J=ro.journalier;
      if(J&&J.disponible){
        T([{t:'Date',w:48},{t:'MesHeures',w:110},{t:'TTE MH',w:42,a:'r'},{t:'ROMI1',w:90},{t:'TTE ROMI1',w:46,a:'r'},{t:'Écart',w:42,a:'r'},{t:'Constat',w:137}],
          J.lignes.filter(l=>l.mh.saisie&&l.mh.presence||l.romi&&(l.romi.presence||l.romi.tte)).map(l=>{
            const mhT=l.mh.presence?(l.mh.debut||'?')+' → '+(l.mh.fin||'?'):l.mh.saisie?(TYPES[l.mh.type]||l.mh.type||'—'):'non saisie';
            const roT=!l.romi?'absente du relevé':l.romi.presence===false?'absence':(l.romi.debut||'?')+' → '+(l.romi.fin||'?');
            return [dFr(l.date),mhT,l.mh.presence?hm(l.mh.tte):'—',roT,l.romi&&l.romi.tte!=null?hm(l.romi.tte):'—',l.diff!=null?hmS(l.diff):'—',
              l.statut==='concordant'?'concordant':l.statut==='a_verifier'?'à vérifier':l.motif||'non comparable']}),'Aucune journée comparable.');
      }
    }

    H2('4. Heures supplémentaires payées ou converties en repos');
    T([{t:'Relevé',w:80},{t:'HS 125 % élig. / payées / RC',w:120},{t:'HS 150 % élig. / payées / RC',w:120},{t:'RC attendu / acquis',w:90},{t:'Constat',w:105}],
      d.rc.map(x=>[dCourt(x.debut)+' → '+dCourt(x.fin),hDec(x.h125.eligibles)+' / '+hDec(x.h125.payees)+' / '+hDec(x.h125.converties)+(x.h125.deduite?' (déduit)':''),
        hDec(x.h150.eligibles)+' / '+hDec(x.h150.payees)+' / '+hDec(x.h150.converties)+(x.h150.deduite?' (déduit)':''),
        hDec(x.rc.attendu)+' / '+hDec(x.rc.acquis),x.statut==='aucune'?'aucune conversion':x.statut==='ecart'?'RC acquis différent de l’attendu ('+hDec(x.rc.ecart)+')':'conversion majorations comprises']),
      'Aucun relevé ROMI1 détaillant les heures supplémentaires sur cette période.');

    H2('5. Bulletin de paie ('+mFr(m.moisPaie)+')');
    if(!d.bulletin)P('Bulletin de '+mFr(m.moisPaie)+' non importé.',true);
    else{const b=d.bulletin;
      KV([['Brut / net',eur(b.brut)+' / '+eur(b.net)],['Heures normales',hDec(b.hNorm)],['HS 25 % / HS 50 %',hDec(b.hs25H)+' / '+hDec(b.hs50H)],
        ['Habillage',hDec(b.habH)],['Paniers IR / IRU',(b.ir!=null?b.ir:'—')+' / '+(b.iru!=null?b.iru:'—')]]);
      if(d.rapprochement)KV([['Dû (TTE + CP + RC) / payé',hm(d.rapprochement.du)+' / '+hm(d.rapprochement.paye)],['Écart',hmS(d.rapprochement.ecart)+' · '+eur(d.rapprochement.ecartEur)+' brut']]);
    }

    H2('6. Anomalies réglementaires');
    T([{t:'Date',w:62},{t:'Niveau',w:58},{t:'Constat',w:270},{t:'Règle',w:125}],d.anomalies.map(a=>[dFr(a.date),a.niveau,a.message,a.regle]),'Aucune anomalie réglementaire détectée sur la période.');

    H2('6 b. Anomalies employeur (détection automatique)');
    P('Journées absentes du relevé, heures supplémentaires converties en repos, jours fériés, écarts de TTE et d’HS. Montants : estimations brutes au taux horaire, hors ancienneté et cotisations ; écarts à confronter aux pièces, pas des créances établies.',true);
    T([{t:'Constat',w:120},{t:'Certitude',w:52},{t:'Détail et sources',w:280},{t:'Montant',w:63,a:'r'}],
      (d.anomaliesEmployeur||[]).map(c=>[c.titre,c.certitude||'—',c.detail+' Sources : '+c.sources.join(', ')+'.'+(c.base?' '+c.base+'.':''),c.euros!=null?eur(c.euros)+(c.statut?' · '+c.statut.toLowerCase():''):c.niveau==='info'?'information':'—']),
      'Aucune anomalie employeur détectée sur la période (relevés ROMI1 et bulletins enregistrés).');

    H2('7. Journées scellées');
    if(m.scellementInitial&&m.scellementInitial.periode)P('Journées marquées « scellement initial » : déjà saisies quand le coffre a été installé, le '+dtFr(m.scellementInitial.le)+'. Le sceau prouve qu’elles n’ont pas changé depuis cette date ; il ne prouve ni la date de leur saisie ni leur exactitude avant elle.',true);
    P('Empreinte : SHA-256 du contenu de la journée tel qu’inscrit dans le coffre (16 premiers caractères ; complète dans la pièce jointe). « Scellée le » : première inscription.',true);
    T([{t:'Date',w:50},{t:'Type',w:52},{t:'Horaires',w:58},{t:'Pauses',w:62},{t:'TTE',w:34,a:'r'},{t:'Empreinte',w:80},{t:'Scellée le',w:66},{t:'Modif.',w:30,a:'r'},{t:'Dernière origine',w:83}],
      d.journees.map(j=>[dFr(j.date),j.type+(j.ferie?' (férié)':''),j.horaires,j.pauses,j.tte!=null?hm(j.tte):'—',j.empreinte?j.empreinte.slice(0,16):'non scellée',
        j.scelleeLe?dtFr(j.scelleeLe)+(j.initial?' (scellement initial)':''):'—',String(j.modifications),(j.derniereOrigine||'—')+(j.conforme?'':' (changement non inscrit)')]),'Aucune journée enregistrée sur la période.');

    H2('8. Historique des modifications');
    T([{t:'N°',w:30,a:'r'},{t:'Inscrit le',w:70},{t:'Journée',w:50},{t:'Origine',w:80},{t:'Changement',w:285}],
      d.historique.map(h=>[String(h.n),dtFr(h.le),dFr(h.date),h.origine,h.changement]),'Aucune inscription.');

    H2('9. Intégrité et vérification');
    KV([['Chaîne du journal',it.chaine.ok?'intacte ('+it.chaine.lignes+' lignes recalculées à la génération)':'ROMPUE : '+(it.chaine.raison||'')],
      ['Changements non inscrits (période)',it.chaine.nonInscrites.length?it.chaine.nonInscrites.map(dFr).join(', '):'aucun'],
      ['Portée de la preuve',m.scellementInitial?'journées existantes scellées le '+dtFr(m.scellementInitial.le)+' : intégrité prouvée à partir de cette date seulement (voir en-tête)':'toutes les journées ont été inscrites au fil de leur saisie'],
      ['Tête du journal',it.tete?'ligne '+it.tete.n+' · '+it.tete.h:NR],
      ['Dernier dépôt Drive confirmé',it.drive?dtFr(it.drive.dernier)+(it.drive.fichier?' · '+it.drive.fichier:''):'aucun confirmé par le téléphone']]);
    T([{t:'Ancrage demandé le',w:90},{t:'Ligne',w:40,a:'r'},{t:'Empreinte déposée',w:300},{t:'Journal',w:85}],
      it.ancrages.map(a=>[dtFr(a.le),String(a.lignes),a.empreinte,a.concordant?'identique':'DIFFÉRENTE']),'Aucun ancrage pour l’instant.');
    P('Pièces jointes au PDF (panneau « pièces jointes » du lecteur PDF) : « '+o.nomJournal+' », le journal complet, et « '+o.nomVerif+' », une page qui recalcule la chaîne hors connexion dans un navigateur et la compare aux dépôts Drive.',true);
    KV([['SHA-256 du journal joint',o.shaJournal||NR],['SHA-256 de la page de vérification',o.shaVerif||NR],['SHA-256 des données du dossier',o.shaDonnees||NR]]);
    P('Méthode : h = SHA-256 de la ligne sans « h », clés triées (JSON) ; prec = h de la ligne précédente ; hJour = SHA-256 du contenu de la journée. Les dépôts Drive (« MesHeures Preuves », non partagé) ne contiennent que le nombre de lignes et l’empreinte : aucune heure ni donnée de paie.',true);
    return B;
  }

  async function pdf(debut,fin,opts){
    const d=await donnees(debut,fin,opts),P=root.MHPreuves;
    const nomBase='MesHeures-dossier-'+debut+'_'+fin;
    const nomJournal=nomBase+'-journal.json',nomVerif=nomBase+'-verification.html';
    const json=journalJson(d),verif=verificateur(json);
    const sansJournal=Object.assign({},d);delete sansJournal._journal;
    const o={nomJournal,nomVerif,shaJournal:P.sha256(json),shaVerif:P.sha256(verif),shaDonnees:P.sha256(P.canon(sansJournal))};
    const t=d.integrite.tete;
    const bytes=root.MHDossier.pdf(d,{blocs:blocs(d,o),titre:'MesHeures - Dossier opposable '+dFr(debut)+' au '+dFr(fin),
      entete:'MesHeures · Dossier opposable du '+dFr(debut)+' au '+dFr(fin)+' · généré le '+dtFr(d.meta.generatedAt),
      pied:'Journal de preuves : '+(t?'ligne '+t.n+' · empreinte '+t.h.slice(0,16)+'…':'vide'),
      joints:[{nom:nomJournal,type:'application/json',description:'Journal de preuves MesHeures (complet)',texte:json},
        {nom:nomVerif,type:'text/html',description:'Page de vérification autonome (navigateur)',texte:verif}]});
    return {bytes,nom:nomBase+'.pdf',donnees:d,joints:{journal:json,verification:verif},empreintes:o};
  }

  async function exporter(debut,fin){
    const dlg=(m,det)=>{if(root.MHDialogue)root.MHDialogue.info({titre:'Dossier opposable',message:m,details:det});else alert(m+(det?'\n'+det:''))};
    try{
      const r=await pdf(debut,fin);
      const mode=root.mhDownloadBinary(r.nom,r.bytes,'application/pdf');
      const sha=r.bytes.length?root.MHPreuves.sha256(r.bytes):'';
      dlg((mode==='android'?'Choisis où enregistrer le PDF.':'Dossier exporté.')+(r.donnees.integrite.chaine.ok?'':' Attention : la chaîne du journal est rompue, le dossier l’indique.'),
        'Fichier : '+r.nom+'\nPages : '+r.bytes.pageCount+'\nSHA-256 du PDF : '+sha+'\nTête du journal : '+(r.donnees.integrite.tete?'ligne '+r.donnees.integrite.tete.n+' · '+r.donnees.integrite.tete.h:'vide'));
      return {mode,nom:r.nom,pages:r.bytes.pageCount,sha};
    }catch(e){dlg('Dossier impossible : '+(e&&e.message||e));return null}
  }

  /* ---------- carte Paie › Documents et période ---------- */
  function carte(){
    const R=releves(),sel=document.querySelector('[data-k="dossier-opposable"] select'),choix=sel?sel.value:'';
    const def=(R.find(r=>!r.enCours)||R[0]||{}).debut;
    const opt=R.map(r=>'<option value="'+r.debut+'|'+r.fin+'"'+((choix?choix===r.debut+'|'+r.fin:r.debut===def)?' selected':'')+'>'+dFr(r.debut)+' → '+dFr(r.fin)+' · '+mFr(r.moisPaie)+(r.enCours?' (en cours)':'')+'</option>').join('');
    return '<div class="card mh40d" data-k="dossier-opposable"><h2>Dossier opposable</h2>'+
      (R.length?'<label class="mut" for="mh40dSel">Relevé</label><select id="mh40dSel">'+opt+'</select>'+
        '<button type="button" class="p" onclick="MHDossierOpposable.exporterChoix()">Créer le dossier PDF</button>'+
        '<p class="mut">Synthèse, ROMI1 jour par jour, HS et repos, bulletin, anomalies, journées scellées, historique des modifications et vérification de la chaîne. Journal complet et page de vérification joints au PDF.</p>'
        :'<p class="mut">Aucune journée enregistrée.</p>')+'</div>';
  }
  function rendre(){
    const sec=document.getElementById('s-paie');if(!sec)return;
    const el=sec.querySelector('[data-k="dossier-opposable"]'),h=carte();
    if(el){if(el.outerHTML!==h)el.outerHTML=h}else sec.insertAdjacentHTML('beforeend',h);
  }
  function exporterChoix(){const s=document.querySelector('[data-k="dossier-opposable"] select');if(!s)return null;const [a,b]=s.value.split('|');
    return root.MHDialogue&&root.MHDialogue.exclusif?root.MHDialogue.exclusif('dossier-opposable',()=>exporter(a,b)):exporter(a,b)}
  function css(){if(document.getElementById('mh40dCss'))return;const s=document.createElement('style');s.id='mh40dCss';s.textContent=
    '.mh40d select{width:100%;min-height:48px;margin:6px 0 10px}.mh40d button{width:100%;min-height:48px;border-radius:24px;margin:0}.mh40d p{margin:8px 0 0}';document.head.appendChild(s)}
  function demarrer(){
    css();rendre();
    const sec=document.getElementById('s-paie');
    if(sec&&root.MutationObserver)new MutationObserver(()=>{if(!sec.querySelector('[data-k="dossier-opposable"]'))rendre()}).observe(sec,{childList:true});
    if(typeof root.goPer==='function'&&!root.goPer.__mh40d){const g=root.goPer;root.goPer=function(){const r=g.apply(this,arguments);safe(rendre);return r};root.goPer.__mh40d=true}
  }
  root.MHDossierOpposable={releves,donnees,blocs,pdf,exporter,exporterChoix,rendre,_test:{changement,journalJson,verificateur}};
  if(root.document&&root.document.addEventListener){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(demarrer,1000),{once:true});else setTimeout(demarrer,1000);
  }
})(typeof window!=='undefined'?window:globalThis);
