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
t('série navigateur lancée, avant la compilation Gradle et la publication de l’APK',()=>{
  const n=wf.indexOf('Tests navigateur (Chromium)'),g=wf.indexOf('assembleDebug'),u=wf.indexOf('upload-artifact');
  assert.ok(n>0&&n<g&&g<u,'ordre : navigateur '+n+', Gradle '+g+', publication '+u);
  assert.ok(/for t in tests\/\*\.browser\.js/.test(wf)&&/exit \$echec/.test(wf));
  assert.ok(/\n  apk:\n    needs: tests\n/.test(wf),'APK compilé seulement si le job des tests réussit');
  assert.ok(/\n  tests:\n    runs-on: ubuntu-24\.04\n/.test(wf),'tests sur Ubuntu 24.04 (Playwright)')});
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
