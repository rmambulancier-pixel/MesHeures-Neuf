# Accès de Muse à MesHeures (V39.3.0)

Réglages › carte « Muse : Drive et accès direct ». Trois voies, toutes coupées par défaut :

1. export manuel vers Google Drive ;
2. synchronisation automatique par événements (Drive) ;
3. accès direct par Tailscale (port 8767).

Les mises à jour proposées par Muse ne sont jamais appliquées automatiquement. Le parcours est toujours le même :
- aperçu une par une ;
- confirmation ;
- sauvegarde de sécurité sur le téléphone ;
- journal ;
- annulation depuis la journée.

La sauvegarde chiffrée (Réglages › Sauvegarde automatique) reste la seule sauvegarde complète.

## 1. Export vers Drive

« Exporter vers Drive » demande une confirmation, avec un avertissement : les données de paie quittent le téléphone, en clair.

**Destination** : Mon Drive › `MesHeures Exports`.
- Le dossier est créé par MesHeures et n'est jamais partagé.
- Il est distinct des dossiers d'export d'Étal et de Coffre.
- S'il est mis à la corbeille, il est recréé.

**Contenu du dossier** :

| Fichier | Rôle |
|---|---|
| `mesheures-export.json` | toutes les données en une fois. Réécrit à chaque export (même fichier, pas de nouvelle copie). |
| `evenements.json` | les 100 derniers événements, du plus récent au plus ancien. |
| `mises-a-jour.json` | créé vide par MesHeures. **Muse remplace son contenu sur place, sans créer un autre fichier** (voir plus bas). |

### Contenu de `mesheures-export.json`

L'export est lu sur les modules existants. Le moteur n'est pas modifié.

Champs généraux : `format` "mesheures-export", `version` 1, `export`, `genere`.

**`export`** est l'identifiant de l'export, en millisecondes.
- Il ne change que si une journée a changé.
- C'est la référence que Muse doit citer.

**`journees[]`** :
- date, type, début, fin ;
- pauses `{debut, fin}` ;
- `panier` : AUTO, EXT (Extérieur, IR), ENT (Intérieur, IRU) ou NON ;
- `paniersComptes` ;
- note, férié, service en cours ;
- `tteMin`, `amplitudeMin`, `nuitMin`, `pauseDeduiteMin`, `idajMin` ;
- alertes du jour ;
- `figeeParBulletin` : mois du bulletin importé qui couvre la journée.

**`quatorzaines[]`** :
- dates ;
- `tteMin` et `baseHsMin` (TTE, base des heures supplémentaires avec CP) ;
- `seuilHsMin` : 70 h = 4 200 min ;
- heures normales, HS 25 %, HS 50 % ;
- semaines ;
- `projection` de la quatorzaine en cours.

**`releves[]`** (relevés de 4 semaines) :
- brut, net et total versé estimés ;
- heures normales, HS, habillage (minutes) ;
- paniers IR et IRU, IDAJ, nuit, dimanches ;
- ancienneté (taux, montant) ;
- lignes du brut ;
- bulletin rattaché.

**`verifications[]`** :
- type, niveau ;
- journées concernées ;
- `euros` (écart chiffré, s'il existe) ;
- `texte` : texte exact du contrôle.

**`rapprochements[]`** (Contrôle du mois, ROMI1 et bulletin) : pour chaque ligne, la valeur MesHeures, la valeur de référence, la source, l'écart et les euros.

**`modificationsMuse[]`** : journal des modifications appliquées.

**`miseAJour`** : format attendu des propositions, avec un exemple.

L'export ne contient ni identifiant de connexion, ni mot de passe, ni jeton, ni clé, ni nom.

## 2. `mises-a-jour.json` (proposé par Muse)

```json
{ "format": "mesheures-mises-a-jour", "version": 1, "export": 1765381200000,
  "modifications": [
    { "jour": "2026-12-05", "champ": "pause-ajouter", "pause": { "debut": "12:00", "fin": "12:30" } },
    { "jour": "2026-12-08", "champ": "panier", "valeur": "ENT", "avant": "EXT" },
    { "jour": "2026-12-03", "champ": "note-ajouter", "valeur": "Pause non prise : appel urgent" },
    { "jour": "2026-12-04", "champ": "fin", "valeur": "17:00", "avant": "16:30" },
    { "jour": "2026-12-01", "champ": "pause-corriger", "index": 0, "pause": { "debut": "12:15", "fin": "12:45" }, "avant": { "debut": "12:00", "fin": "12:30" } }
  ] }
```

**Champs acceptés** :
- `debut` et `fin` (HH:MM) ;
- `type` (T, NUIT, REPOS, RC, CP, MAL…) ;
- `panier` (AUTO, EXT, ENT, NON) ;
- `note` (remplace la note) et `note-ajouter` ;
- `pause-ajouter` et `pause-corriger`.

`avant` est facultatif. Muse y met la valeur lue dans l'export.

**Fichier refusé en entier, rien n'est appliqué** :
- forme fausse ;
- champ inconnu ou demande de suppression ;
- `export` différent du dernier export ;
- journées changées dans l'application depuis le dernier export.

**Modification écartée, les autres restent applicables** :
- journée absente (Muse ne crée ni ne supprime de journée) ;
- service en cours ce jour-là ;
- pause introuvable ;
- `avant` différent de la valeur actuelle ;
- valeur déjà en place.

**Journée couverte par un bulletin importé** (mois de paie de son relevé) :
- un avertissement s'affiche ;
- le bouton devient « Modifier cette journée payée » ;
- l'accord est donné pour cette journée précise.

Avec la portée `drive.file`, MesHeures ne voit que les fichiers qu'il a créés. Muse doit donc **remplacer le contenu** de `mises-a-jour.json` (Drive API `files.update` sur le même identifiant), pas créer un nouveau fichier. Sinon, il reste « Choisir un fichier de Muse », par le sélecteur Android.

## 3. Synchronisation automatique

Il faut activer le réglage, après un avertissement.

**Déclencheurs** :
- fin de service ;
- pause ajoutée ou corrigée ;
- panier changé ;
- note ;
- horaires ;
- nouvelle vérification.

**Fonctionnement** :
- `evenements.json` et l'export complet sont renvoyés une fois par rafale d'événements, 3 s après le dernier.
- Un export complet part au moins une fois par jour.
- L'envoi passe par une file d'attente WorkManager. Il faut du réseau.
- Sans réseau, un nouvel essai est fait avec une attente croissante. L'application n'est jamais bloquée.

**Ce n'est pas un flux continu** : Muse voit chaque fin de service et chaque correction dès la synchronisation suivante.

**Types d'événements** :
- `journee-saisie`, `fin-de-service`, `journee-modifiee` ;
- `pause-ajoutee`, `pause-corrigee` ;
- `panier-modifie`, `note-modifiee`, `journee-effacee` ;
- `verification-nouvelle`.

Chaque événement porte `le`, `jour`, `detail` et `montants` (TTE et paniers, ou euros de la vérification).

## 4. Accès direct par Tailscale

**Port** : 8767. Étal utilise 8765 et Coffre 8766 sur le même téléphone.

**Adresse** : `http://100.120.214.90:8767`, l'adresse Tailscale du Pixel 10 Pro XL. Elle est affichée dans Réglages › Muse quand Tailscale est connecté.

**Écoute** :
- uniquement sur l'adresse du VPN Tailscale ;
- une connexion venant d'ailleurs est fermée sans réponse et notée 403 dans le journal ;
- uniquement pendant que l'application tourne : pas de service de premier plan.

**Jeton** :
- `Authorization: Bearer …` ;
- chiffré par une clé du Keystore ;
- affiché et régénéré dans Réglages › Muse ;
- après 5 jetons faux par minute et par adresse : réponse 429.

**Lecture** :
- `/etat`
- `/journees?du=AAAA-MM-JJ&au=AAAA-MM-JJ`
- `/quatorzaines`
- `/verifications`
- `/releve` : relevé en cours, plus le rapprochement du dernier relevé terminé
- `/releves`
- `/rapprochements`
- `/evenements`
- `/modifications`

**Écriture** : `POST /mises-a-jour`, avec le même JSON que le fichier.

| Appel | Réponse |
|---|---|
| `?apercu=1` | contrôle sans rien garder (200) |
| sans paramètre | 202 : la proposition attend sur le téléphone (notification) ; aperçu et confirmation à l'ouverture de MesHeures |
| référence périmée | 409 |
| forme fausse | 422 |

Côté Muse : rejoindre le réseau sous le nom `muse` (100.66.105.9), en connexions sortantes uniquement. Recommandé : dans la politique d'accès Tailscale, n'autoriser Muse que vers le port 8767 du téléphone. Le jeton reste dans les secrets de Muse, jamais dans un dépôt.

Vérification depuis une machine du réseau Tailscale :

```sh
curl -s -H "Authorization: Bearer $JETON" http://100.120.214.90:8767/etat
curl -s -o /dev/null -w "%{http_code}\n" http://100.120.214.90:8767/etat     # 401 attendu sans jeton
```

L'accès direct d'Étal et de Coffre est bloqué pour l'instant côté plateforme Muse : le jeton de substitution n'est pas remplacé sur le chemin du tunnel. La voie Drive fonctionne seule en attendant. Celle-ci suit le même schéma.

## Configuration Google Cloud (une fois, à faire par Mickaël)

MesHeures n'a encore aucun identifiant OAuth. Sans cette étape, « Exporter vers Drive » affiche « Google Drive indisponible ».

Dans le projet Google Cloud déjà utilisé pour Coffre :
- l'API Drive est activée ;
- la portée `drive.file` est déjà sur l'écran de consentement.

Étapes :
1. Aller dans Identifiants › Créer un ID client OAuth, de type **Android**.
2. Nom du paquet : `com.mesheures.app`.
3. Empreinte SHA-1 du certificat de l'APK : `59:D9:C4:08:FA:72:1A:53:43:69:E4:14:28:0A:64:84:A0:C6:9E:F3`. C'est la clé du téléphone, dont le SHA-256 commence par 8D:A2:2D:7B.
4. Audience : l'adresse Gmail doit déjà être un utilisateur test.

Aucune clé ni aucun identifiant n'est à copier dans le code : les services Google Play reconnaissent l'application par son paquet et sa signature.
