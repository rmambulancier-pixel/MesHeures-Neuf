/* MesHeures — référentiel légal transport sanitaire, vérifié le 11/09/2026, mis à jour le 10/12/2026 (V39.2.0) :
   SMIC au 01/12/2026, protocole frais de déplacement (avenant n° 82), pauses (art. 5), décompte sur deux semaines
   (C. transports D3312-7), contingent (art. 8), repos (art. 7 B), classifications (accord de méthode du 04/11/2025). */
(function(){
  window.MH_LEGAL={
    version:'2026-12-10',verifie:'2026-12-10',
    ccn:'CCN transports routiers et activités auxiliaires du transport — IDCC 0016',
    transportSanitaire:'Accord du 16 juin 2016 relatif à la durée et à l’organisation du travail dans les activités du transport sanitaire',
    rules:{
      pause20:{value:20,label:'Pause minimale de 20 min dès 6 h de travail effectif',source:'Code du travail, art. L3121-16',url:'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000033020444'},
      ampNormal:{value:12,label:'Amplitude ambulancier : 12 h en principe',source:'Accord transport sanitaire du 16/06/2016, art. 3',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000033415265'},
      ampMax:{value:14,label:'Amplitude pouvant atteindre 14 h dans les cas prévus',source:'Accord transport sanitaire du 16/06/2016, art. 3',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000033415265'},
      tteDaily:{value:10,label:'Durée quotidienne maximale de TTE : 10 h, avec dépassement encadré jusqu’à 12 h',source:'Accord transport sanitaire du 16/06/2016, art. 4',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000033415266'},
      weeklyMax:{value:48,label:'Maximum hebdomadaire : 48 h',source:'Accord transport sanitaire du 16/06/2016, art. 4',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000033415266'},
      weeklyAvg12:{value:46,label:'Maximum moyen : 46 h sur 12 semaines consécutives',source:'Accord transport sanitaire du 16/06/2016, art. 4',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000033415266'},
      dailyRest:{value:11,label:'Repos quotidien immédiatement suivant une amplitude > 12 h : au moins 11 h',source:'Accord transport sanitaire du 16/06/2016, art. 7',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000033415274'},
      sundayHoliday:{value:23.90,label:'Indemnité dimanche/jour férié ambulanciers',source:'Avenant n°8 du 06/05/2025, applicable au 01/06/2025',url:'https://www.legifrance.gouv.fr/conv_coll/article/KALIARTI000052051828'},
      smic:{value:12.51,depuis:'2026-12-01',label:'SMIC horaire brut au 01/12/2026',source:'Décret n° 2026-1082 du 25 novembre 2026',url:'https://code.travail.gouv.fr/actualite/smic-une-augmentation-au-1er-decembre-2026-quelles-consequences-sur-les-salaires',
        historique:[{depuis:'2026-01-01',value:12.02},{depuis:'2026-06-01',value:12.31},{depuis:'2026-12-01',value:12.51}]},
      /* V39.2.0 */
      pauseMin:{value:20,label:'Pause ou coupure déduite du TTE seulement si elle dure au moins 20 min en continu (30 min pour le repas)',source:'Accord transport sanitaire du 16/06/2016, art. 5 B',url:'https://bretagne.dreets.gouv.fr/sites/bretagne.dreets.gouv.fr/IMG/pdf/temps_de_travail_effectif_definition_et_calcul_-5.pdf'},
      pauseCap:{value:90,dimNuitFerie:120,label:'Pauses déduites : 1h30 par jour du lundi au samedi de jour (2h00 par accord d’entreprise), 2h00 les dimanches, nuits et jours fériés',source:'Accord transport sanitaire du 16/06/2016, art. 5 C',url:'https://bretagne.dreets.gouv.fr/sites/bretagne.dreets.gouv.fr/IMG/pdf/temps_de_travail_effectif_definition_et_calcul_-5.pdf'},
      tteMin:{value:270,label:'TTE quotidien : 4h30 au minimum (temps plein, journée sans absence)',source:'Accord transport sanitaire du 16/06/2016, art. 4 D'},
      idaj:{value:12,taux:1,label:'IDAJ : durée du dépassement au-delà de 12 h × taux horaire (ou repos équivalent)',source:'Accord transport sanitaire du 16/06/2016, art. 3 C',url:'https://bourgogne-franche-comte.dreets.gouv.fr/sites/dreets-bourg-fc/files/files-spip/pdf/aambulances.pdf'},
      quatorzaine:{reposMin:3,label:'HS calculées sur deux semaines seulement si la période compte au moins 3 jours de repos et si chaque semaine respecte 48 h',source:'Code des transports, art. D3312-7',url:'https://bretagne.dreets.gouv.fr/sites/bretagne.dreets.gouv.fr/IMG/pdf/les_heures_supplementaires-3.pdf'},
      hs:{bande25:8,label:'8 premières HS de la semaine à 25 %, au-delà 50 %',source:'Accord transport sanitaire du 16/06/2016, art. 8'},
      contingent:{value:480,label:'Contingent annuel d’heures supplémentaires : 480 h',source:'Accord transport sanitaire du 16/06/2016, art. 8 b'},
      weeklyRest:{value:35,weekEnds48:2,label:'Repos hebdomadaire de 35 h consécutives ; au moins deux repos de 48 h (samedi-dimanche) par mois sauf autre règle au contrat',source:'Code du travail, art. L3132-1 et L3132-2 ; accord du 16/06/2016, art. 7 B'},
      tteFreq:{parSemaine:1,secondeMaxSur12Semaines:6,label:'TTE au-delà de 10 h (jusqu’à 12 h) une fois par semaine, une seconde fois si la semaine compte 5 jours travaillés et au plus 6 fois sur 12 semaines',source:'Code des transports, art. D3312-6'},
      nuit:{debut:'22:00',fin:'05:00',label:'Travail de nuit : 22 h → 5 h ; repos de 10 % (15 % si affectation exclusive de nuit)',source:'Accord transport sanitaire du 16/06/2016, art. 9'},
      habillage:{value:10,label:'Habillage et déshabillage : 5 + 5 min par jour, au taux horaire conventionnel moyen',source:'Accord transport sanitaire du 16/06/2016, art. 6'},
      dimanche:{debutDecale:90,label:'Dimanche travaillé de 0 h à 24 h, sauf 0 h → 1 h 30 imputable au service de la veille ; non cumulable avec l’indemnité de jour férié (sauf 1er mai)',source:'CCN annexe I, art. 7 quater'},
      repas:{ir:15.70,iru:9.69,speciale:4.38,casseCroute:7.76,chambrePetitDej:33.36,reposJournalier:36.74,depuis:'2026-03-01',
        historique:[{depuis:'2025-06-04',ir:15.54,iru:9.59,source:'Avenant n° 80'},{depuis:'2026-03-01',ir:15.70,iru:9.69,source:'Avenant n° 82 du 11/02/2026, étendu le 16/05/2026'}],
        label:'Indemnités de repas des entreprises de transport sanitaire',source:'Protocole du 30/04/1974, avenant n° 82 du 11 février 2026 (au 01/03/2026)',url:'https://www.otre.org/wp-content/uploads/2023/04/Av_n82_FDD_TRP_du_11_fevrier_2026.pdf'},
      classifications:{ambulanciers:'Accord du 28 mars 2022 (3 niveaux, étendu le 14/11/2022)',methode:'Accord de méthode du 4 novembre 2025, étendu par arrêté du 12 février 2026 (JO du 10 mars 2026) : refonte des classifications en négociation, aucune nouvelle grille',source:'CCN IDCC 16',url:'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000053642426'},
      anciennete:{paliers:[[2,2],[5,4],[10,6],[15,8]],label:'Prime d’ancienneté des ouvriers : 2 % après 2 ans, 4 % après 5, 6 % après 10, 8 % après 15',source:'CCN annexe I'},
      ccnMin:{n1:11.89,n2:11.90,n3:12.79,source:'Avenant n°8 du 06/05/2025, étendu par arrêté du 22/07/2025'}
    }
  };
  window.mhLegalAudit=function(start,nb){
    const out=[]; const weeks={}; const end=addD(start,nb*14-1);
    const auditBegin=addD(start,-77);
    const auditFinish=end;
    for(let i=0;i<=nDays(auditBegin,auditFinish);i++){
      const k=addD(auditBegin,i); const r=cd(k);
      if(r.tte) { const wk=mono(k); weeks[wk]=(weeks[wk]||0)+r.tte; }
    }
    for(let i=0;i<nb*14;i++){
      const k=addD(start,i),r=cd(k); if(!r.tte&&!r.amp)continue;
      if(r.tte>=360&&r.pz<20)out.push({k,lvl:'b',m:'Pause minimale de 20 min à contrôler dès 6 h de TTE.',rule:'L3121-16'});
      // r.amp est en minutes (12 h = 720, 14 h = 840). Critique au-delà de 14 h.
      if(r.amp>720&&r.amp<=840)out.push({k,lvl:'w',m:'Amplitude > 12 h : vérifier le motif permettant l’extension conventionnelle.',rule:'CCN transport sanitaire art. 3'});
      if(r.amp>840)out.push({k,lvl:'b',m:'Amplitude > 14 h : dépassement à vérifier impérativement.',rule:'CCN transport sanitaire art. 3'});
      if(r.tte>600&&r.tte<=720)out.push({k,lvl:'w',m:'TTE > 10 h : dépassement quotidien encadré à justifier.',rule:'CCN transport sanitaire art. 4'});
      if(r.tte>720)out.push({k,lvl:'b',m:'TTE > 12 h : dépassement quotidien au-delà de la limite conventionnelle.',rule:'CCN transport sanitaire art. 4'});
    }
    Object.entries(weeks).forEach(([wk,v])=>{if(v>2880)out.push({k:wk,lvl:'b',m:'Semaine > 48 h : '+F(v),rule:'CCN transport sanitaire art. 4'});});
    const weeksSorted=Object.keys(weeks).sort();
    const targetFirst=mono(start), targetLast=mono(end);
    for(let i=0;i<=weeksSorted.length-12;i++){
      const windowWeeks=weeksSorted.slice(i,i+12), w0=windowWeeks[0], w11=windowWeeks[11];
      if(w11<targetFirst || w0>targetLast) continue;
      const vals=windowWeeks.map(k=>weeks[k]||0);
      const avg=vals.reduce((a,b)=>a+b,0)/12;
      if(avg>2760)out.push({k:w0,lvl:'b',m:'Moyenne > 46 h sur 12 semaines : '+F(Math.round(avg))+'/semaine',rule:'CCN transport sanitaire art. 4'});
    }
    return out;
  };
})();
