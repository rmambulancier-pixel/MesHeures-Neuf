#!/usr/bin/env bash
# Vérification locale complète, à la place de GitHub Actions (0 minute facturée).
#   tests/verifier.sh                syntaxe et suites Node (environ une minute)
#   tests/verifier.sh --navigateur   ajoute les tests Chromium (Playwright ; long)
#   tests/verifier.sh --apk          ajoute la compilation et les tests JVM (ANDROID_HOME requis)
#   tests/verifier.sh --audit        ajoute l'audit mesuré des écrans
# Sort en 1 au moindre échec. Un test ignoré (code 2) est compté à part, jamais comme réussi.
set -u
cd "$(dirname "$0")/.."
export TZ=Europe/Paris
ok=0; ko=0; saute=0; journal=$(mktemp)
passer() { if "$@" >"$journal" 2>&1; then ok=$((ok+1)); else c=$?; if [ $c -eq 2 ]; then saute=$((saute+1)); echo "IGNORÉ $*"; else ko=$((ko+1)); echo "ÉCHEC $*"; tail -12 "$journal"; fi; fi; }
for f in app/src/main/assets/web/scripts/*.js app/src/main/assets/web/sw.js; do node --check "$f" || { ko=$((ko+1)); echo "SYNTAXE $f"; }; done
for t in tests/*.test.js; do passer node "$t"; done
for a in "$@"; do case "$a" in
  --navigateur) for t in tests/*.browser.js; do
      # la mise à jour du cache hors ligne compare avec la branche principale
      if [ "$t" = tests/sw-update.browser.js ]; then d=$(mktemp -d); git archive origin/main app | tar x -C "$d"; passer node "$t" "$d" .; rm -rf "$d"; else passer node "$t"; fi; done ;;
  --apk) ${GRADLE:-./gradlew} --no-daemon -q ${GRADLE_OPTIONS:-} assembleDebug testDebugUnitTest >"$journal" 2>&1 && ok=$((ok+1)) || { ko=$((ko+1)); echo "ÉCHEC Gradle"; tail -20 "$journal"; } ;;
  --audit) node tests/outils/auditer-ecrans.js ;;
  *) echo "option inconnue : $a"; ko=$((ko+1)) ;;
esac; done
rm -f "$journal"
echo "réussis: $ok · échecs: $ko · ignorés: $saute"
[ $ko -eq 0 ]
