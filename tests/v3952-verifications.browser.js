#!/usr/bin/env node
/*
 * V39.5.2 : Vérifications sans doublons (Chromium, sources simulées dans la page, données fictives).
 *  - écarts d'un relevé (TTE, HS 25 %, brut, net) = une seule carte, valeurs dans le détail ;
 *  - l'alerte Smart Control « Heures différentes du ROMI1 » n'est pas répétée quand cette carte existe ;
 *  - règles (HS par semaine…) sur des périodes antérieures au dernier relevé : plus listées ;
 *  - le résumé compte les lignes affichées (famille regroupée = 1).
 * 0 = OK, 1 = échec, 2 = Playwright absent.
 */
let chromium;
try{({chromium}=require('playwright'))}catch(e){console.log('SKIP : Playwright indisponible');process.exit(2)}
const http=require('http'),fs=require('fs'),path=require('path');
const WEB=path.join(__dirname,'..','app/src/main/assets/web');
const R2=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/ref-2026-09-21.json'),'utf8'));
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff'};
let fails=0;const ok=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fails++};
const srv=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html');
  fs.readFile(path.join(WEB,p),(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});r.end(b)})});
srv.listen(0,async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:412,height:900}});
    const pg=await ctx.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.clock.setFixedTime(new Date('2026-12-13T10:00:00'));
    await pg.addInitScript(db=>{try{if(!sessionStorage.getItem('s')){localStorage.setItem('mesheures_v3',JSON.stringify(db));sessionStorage.setItem('s','1')}}catch(e){}},
      {s:R2.s,days:R2.days,periods:[],per:{start:'2026-11-30',nb:2},bul:{},bulletins:[],romi:{},cmp:{}});
    await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);await pg.waitForTimeout(2000);
    const r=await pg.evaluate(()=>{
      MHWidget.donnees=()=>({releve:{debut:'2026-11-30',fin:'2026-12-27'}});
      MHControle.analyser=()=>({niveau:'ecart',periode:{debut:'2026-10-19',fin:'2026-11-29',nb:3},jours:[],taux:{ecart:false},
        lignes:[{cle:'tte',libelle:'TTE',unite:'min',mh:15685,ref:13445,ecart:2240,statut:'ecart',source:'ROMI1'},
                {cle:'hs25',libelle:'HS 25 %',unite:'min',mh:2375,ref:880,ecart:1495,statut:'ecart',source:'bulletin',euros:436.66},
                {cle:'brut',libelle:'Brut',unite:'eur',mh:2800,ref:2648.93,ecart:151.07,statut:'ecart',source:'bulletin',euros:151.07},
                {cle:'hs50',libelle:'HS 50 %',unite:'min',mh:0,ref:0,ecart:0,statut:'ok',source:'bulletin'}]});
      MHControl.analyze=()=>({alerts:[{id:'ROMI_TTE|2026-10-19',code:'ROMI_TTE',level:'warn',title:'x',result:'37h20',key:'2026-10-19',dateLabel:'ROMI1',actions:[]},
        {id:'PAUSE|2026-12-12',code:'PAUSE',level:'warn',title:'x',result:'7h30',key:'2026-12-12',dateLabel:'12/12/2026',actions:[]},
        {id:'PAUSE|2026-12-08',code:'PAUSE',level:'warn',title:'x',result:'7h00',key:'2026-12-08',dateLabel:'08/12/2026',actions:[]}],ignored:[]});
      MHConformite.controles=()=>[{cle:'HS48|2025-12-01',niveau:'w',titre:'HS à recalculer par semaine',quand:'01/12/2025 → 14/12/2025',detail:'ancien',data:{debut:'2025-12-01',fin:'2025-12-14'}},
        {cle:'HS48|2026-11-16',niveau:'w',titre:'HS à recalculer par semaine',quand:'16/11/2026 → 29/11/2026',detail:'récent',data:{debut:'2026-11-16',fin:'2026-11-29'}}];
      MHPlanningAvenir.alertes=()=>[];
      const l=MHVerifications.collecter(),res=MHVerifications.resume(l);
      return {l:l.map(x=>({id:x.id,src:x.source,t:x.titre,d:x.detail,e:x.euros})),res};
    });
    const rel=r.l.filter(x=>x.src==='releve');
    ok(rel.length===1&&rel[0].id==='RELEVE|2026-10-19'&&/^3 écarts avec le ROMI1 et bulletin|^3 écarts avec le ROMI1 et le bulletin|^3 écarts/.test(rel[0].t),'écarts du relevé 19/10 → 29/11 : une seule carte ('+(rel[0]&&rel[0].t)+')');
    ok(rel[0]&&rel[0].d.replace(/[\u00a0\u202f]/g,' ')==='TTE +37h20 · HS 25 % +24h55 · Brut +151,07 €','détail lisible : TTE +37h20 · HS 25 % +24h55 · Brut ('+(rel[0]&&rel[0].d)+')');
    ok(rel[0]&&Math.abs(rel[0].e-436.66)<0.01,'euros : écarts d’heures seulement, pas le brut compté deux fois ('+(rel[0]&&rel[0].e)+')');
    ok(!r.l.some(x=>/^ROMI_TTE/.test(x.id||'')),'« Heures différentes du ROMI1 » (Smart Control) pas répétée');
    const cf=r.l.filter(x=>x.src==='regles');
    ok(cf.length===1&&cf[0].d.startsWith('récent'),'règles : la période du 01/12/2025 (déjà payée) n’est plus listée, celle du 16/11/2026 oui');
    ok(r.res.total===3&&r.res.w===3&&r.res.texte==='3 à vérifier','résumé = lignes affichées : relevé, pause (2 jours = 1 ligne), règle ('+r.res.texte+')');
    ok(!errs.length,'aucune erreur JavaScript'+(errs.length?' : '+errs.join(' | '):''));
    await ctx.close();
  }catch(e){console.log('FAIL  exception : '+e.stack);fails++}
  await b.close();srv.close();
  console.log(fails?fails+' échec(s)':'\nTest navigateur V39.5.2 (Vérifications sans doublons) : OK');process.exit(fails?1:0);
});
