#!/usr/bin/env node
/*
 * V37.9.0 : tests navigateur sur GitHub.
 * Avant : seules les suites Node tournaient sur GitHub ; les tests navigateur (application réelle dans Chromium) ne
 * tournaient qu'en local, et trois d'entre eux (assistant paie, cohérence paie, release) extrayaient une ancienne version
 * d'un commit présent seulement dans l'historique Termux : ils échouaient partout ailleurs.
 * Ce test vérifie :
 *  1. la compilation GitHub lance la série navigateur, avant Gradle, Chromium installé, fuseau de Paris, mise à jour du
 *     cache testée depuis main ; un test ignoré (SKIP) compte comme un échec ;
 *  2. chaque ancienne version utilisée est figée dans tests/fixtures (aucun git archive d'un commit absent de GitHub) ;
 *  3. chaque fichier de bibliothèque mis en cache par une ancienne version figée existe dans la version actuelle.
 */
const fs=require('fs'),path=require('path'),assert=require('assert'),cp=require('child_process'),os=require('os');
const REPO=path.join(__dirname,'..'),WEB=path.join(REPO,'app/src/main/assets/web');
const read=p=>fs.readFileSync(path.join(REPO,p),'utf8');
let fails=0;const t=(n,f)=>{try{f();console.log('  ok  '+n)}catch(e){fails++;console.log('FAIL  '+n+'\n      '+(e&&e.message))}};

console.log('1. Compilation GitHub');
const wf=read('.github/workflows/apk-candidate.yml');
t('V38.0.0 : jobs parallèles ; APK publié seulement si tous les tests (Node, navigateur) et la compilation réussissent',()=>{
  assert.ok(/\n  node:\n    runs-on: ubuntu-24\.04\n/.test(wf)&&/\n  navigateur:\n(    if: .*\n)?    runs-on: ubuntu-24\.04\n/.test(wf),'tests sur Ubuntu 24.04 (Playwright)');
  assert.ok(/for t in tests\/\*\.test\.js/.test(wf),'suites Node');
  assert.ok(/part: \[1, 2, 3, 4, 5, 6\]/.test(wf)&&/for t in \$\(node tests\/outils\/repartir\.js \$\{\{ matrix\.part \}\} 6\)/.test(wf)&&/fail-fast: false/.test(wf),'navigateur en 6 parts');
  assert.ok(/\n  publier:\n(    #.*\n)*    needs: \[node, navigateur, apk\]\n/.test(wf),'publication après tous les jobs');
  const pub=wf.slice(wf.indexOf('\n  publier:'));assert.ok(/gh release create/.test(pub)&&!/gh release create/.test(wf.slice(0,wf.indexOf('\n  publier:'))),'seul « publier » publie');
  assert.ok(/exit \$echec/.test(wf)&&!/upload-artifact/.test(wf),'plus d’artefact (quota) : APK passé par le cache d’Actions');
  assert.ok(/actions\/cache\/save@v5/.test(wf)&&/actions\/cache\/restore@v5/.test(wf)&&/fail-on-cache-miss: true/.test(wf))});
t('V39.6.0 : budget Actions : navigateur seulement à la demande, publication si Node et compilation réussissent (navigateur réussi ou non lancé)',()=>{
  assert.ok(/\n  navigateur:\n    if: github\.event_name == 'workflow_dispatch' && inputs\.navigateur\n/.test(wf),'navigateur à la demande');
  assert.ok(/navigateur:\n        description: .*\n        type: boolean\n        default: false/.test(wf),'case « navigateur » décochée par défaut');
  const pub=wf.slice(wf.indexOf('\n  publier:'));
  assert.ok(/needs\.node\.result == 'success' && needs\.apk\.result == 'success' && \(needs\.navigateur\.result == 'success' \|\| needs\.navigateur\.result == 'skipped'\)/.test(pub),'jamais publié si un test lancé échoue')});
t('V38.0.0 : répartition des séries navigateur : chacune dans une part et une seule, parts équilibrées',()=>{
  const R=require('./outils/repartir.js'),{fichiers,durees}=R.tout(),P=R.parts(6,fichiers,durees);
  const tous=P.flatMap(p=>p.liste).sort();assert.deepEqual(tous,fichiers,'toutes une fois');
  const tot=P.map(p=>p.total),max=Math.max(...fichiers.map(f=>durees[f]!=null?durees[f]:30));
  assert.ok(Math.max(...tot)-Math.min(...tot)<=Math.max(60,max/2),'écart entre parts : '+tot.join(' / ')+' s');
  for(const i of [1,6]){const o=cp.execFileSync('node',[path.join(__dirname,'outils/repartir.js'),String(i),'6'],{encoding:'utf8'}).trim().split('\n');
    assert.deepEqual(o,P[i-1].liste.map(f=>'tests/'+f),'part '+i)}});
t('Chromium installé (Playwright), fuseau horaire de Paris',()=>{
  assert.ok(/npm install [^\n]*playwright@\d+\.\d+\.\d+/.test(wf)&&/npx playwright install --with-deps chromium/.test(wf));
  assert.ok(/TZ: Europe\/Paris/.test(wf))});
t('seul le code 0 compte comme réussi (un SKIP, code 2, est un échec)',()=>{
  assert.ok(/if timeout 900 node "\$t" "\$@" > \/tmp\/b\.log 2>&1; then echo "ok   \$t"; else/.test(wf))});
t('mise à jour du cache testée depuis la version publiée (main), historique complet récupéré',()=>{
  assert.ok(/git worktree add -f \/tmp\/ancienne "\$\(git merge-base HEAD origin\/main\)"/.test(wf)&&/\*sw-update\*\) set -- \/tmp\/ancienne \./.test(wf));
  assert.ok(/fetch-depth: 0/.test(wf))});

console.log('2. Anciennes versions figées');
const tests=fs.readdirSync(path.join(REPO,'tests')).filter(f=>/\.js$/.test(f));
const absents=['b5979ad','7ada3ed','3a10803'];
t('aucun test n’extrait plus une version d’un commit absent de GitHub ('+absents.join(', ')+')',()=>{
  for(const f of tests){const s=read('tests/'+f).replace(/\/\*[\s\S]*?\*\//g,'');for(const c of absents)assert.ok(!new RegExp('git (archive|show) '+c).test(s),f+' : '+c)}});
const utilisees=[...new Set(tests.flatMap(f=>[...read('tests/'+f).matchAll(/ancienne-version\.js'\)\('([0-9.A-Z-]+)'/g)].map(m=>m[1])))];
t('versions figées utilisées : '+utilisees.join(', '),()=>{assert.deepEqual(utilisees.sort(),['37.0-F','37.0-G','37.0-H'])});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mh390-'));
for(const v of utilisees){
  t(v+' : archive complète (index.html, sw.js, scripts), sans bibliothèques',()=>{
    const l=cp.execFileSync('tar',['-tzf',path.join(REPO,'tests/fixtures/web-'+v+'.tar.gz')],{encoding:'utf8'}).trim().split('\n');
    for(const f of ['index.html','sw.js','scripts/app-core.js','scripts/app.js','manifest.json'])assert.ok(l.includes(f),f);
    assert.ok(!l.some(f=>/^vendor\//.test(f)),'sans vendor/');assert.ok(l.length>=40,l.length+' fichiers')});
  t(v+' : chaque bibliothèque de son cache existe dans la version actuelle',()=>{
    const web=require('./lib/ancienne-version.js')(v,path.join(tmp,v),WEB);
    const sw=fs.readFileSync(path.join(web,'sw.js'),'utf8'),liste=[...sw.matchAll(/'\.\/(vendor\/[^']+)'/g)].map(m=>m[1]);
    assert.ok(liste.length>=5,liste.length+' fichiers');
    const manquants=liste.filter(f=>!fs.existsSync(path.join(web,f)));assert.deepEqual(manquants,[]);
    for(const f of ['index.html','sw.js'])assert.ok(fs.existsSync(path.join(web,f)),f)});
}
fs.rmSync(tmp,{recursive:true,force:true});

console.log(fails?`\n${fails} échec(s)`:'\nTests V37.9.0 (tests navigateur sur GitHub) : OK');process.exit(fails?1:0);
