/* MesHeures V30.0.0 — persistance locale + synchronisation widget Android. */
function save(){
  let persisted=false;
  try{localStorage.setItem(LS,JSON.stringify(DB));persisted=true}
  catch(e){alert('Stockage plein : exportez vos données !\n'+e.message)}
  if(persisted&&window.MH30DataEngine)window.MH30DataEngine.invalidate('save');
  pushWidgetData();
}

/* V37.8.0-E : le widget est un miroir. Ses données viennent d'une source unique, MHWidget (app-v378-widget.js) :
   relevé en cours, semaine, service du jour et prochain service, avec les fonctions de calcul de l'application.
   L'ancienne construction (période de l'écran Paie, repos jamais compté, plusieurs écritures concurrentes) est retirée. */
function pushWidgetData(){
  try{return !!(window.MHWidget&&typeof window.MHWidget.envoyer==='function'&&window.MHWidget.envoyer())}
  catch(e){console.warn('Widget MesHeures',e);return false}
}

/* Le WebView peut démarrer avant que toutes les couches de calcul soient prêtes.
   On retente brièvement : cela évite qu'un premier payload incomplet fige le widget. */
function scheduleWidgetSync(){
  const delays=[0,250,750,1500,3000,5000,8000,12000];
  delays.forEach(ms=>setTimeout(()=>{try{pushWidgetData()}catch(e){}},ms));
}
window.mhForceWidgetSync=scheduleWidgetSync;
window.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')scheduleWidgetSync()});
window.addEventListener('pageshow',scheduleWidgetSync);

function lastDayOfMonth(ym){
  const [y,m]=String(ym).split('-').map(Number);
  return new Date(y,m,0).getDate();
}

function load(){
  try{
    const r=JSON.parse(localStorage.getItem(LS));
    if(r){
      DB={...DB,...r};
      DB.s={...DEF,...(r.s||{})};
      DB.per={...DB.per,...(r.per||{})};
      DB.periods=r.periods||[];
      DB.bul=r.bul||{};
      DB.bulletins=r.bulletins||[];
      DB.romi=r.romi||{};
      DB.constats=Array.isArray(r.constats)?r.constats:[];
      DB.events=Array.isArray(r.events)?r.events:[];
      DB.reconciliation=Array.isArray(r.reconciliation)?r.reconciliation:[];
      if(typeof mhNormalizeMealSettings==='function')mhNormalizeMealSettings();if(typeof mhMigrateLegacyMealChoices==='function')mhMigrateLegacyMealChoices();localStorage.setItem(LS,JSON.stringify(DB));
    }
  }catch(e){console.warn('Chargement local impossible',e)}
  scheduleWidgetSync();
}
