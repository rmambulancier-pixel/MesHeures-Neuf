# Net attendu pour MoneyPilot (contrat version 1)

MesHeures publie, en lecture seule, le net attendu de ses derniers relevés terminés ; MoneyPilot le compare aux
virements de salaire reçus. Rien ne sort du téléphone.

- Adresse : `content://com.mesheures.app.resume/paie`, curseur d'une ligne, colonne `json`.
- Lecteur unique : MoneyPilot, paquet `app.moneypilot`, certificat SHA-256
  `C83F229DDEF599144FF4DB1AE285BA8E0115216FDC8463EDDB970EB021AD0CC0` (vérifié par `hasSigningCertificate`). Étal et
  Centre gardent la seule ligne `ligne` ; MoneyPilot n'y a pas accès.
- Côté MoneyPilot : la lecture vérifie que `com.mesheures.app` est signé par le certificat de MesHeures
  `8DA22D7BACBE5D2E71380E22A04E01EB8CF5488A890AAD66E6C400D8E4AA7AEA`.

```json
{ "version": 1, "genere": "2026-12-22T11:00:00+01:00",
  "releves": [
    { "debut": "2026-11-10", "fin": "2026-12-07", "netAttenduCents": 181234, "source": "estimation" },
    { "debut": "2026-10-13", "fin": "2026-11-09", "netAttenduCents": 176512, "source": "bulletin" } ] }
```

- `releves` : les 3 derniers relevés terminés au plus, du plus récent au plus ancien. Un relevé sans heure saisie
  n'est pas publié (aucun salaire de base inventé).
- `netAttenduCents` : net payé du bulletin quand il est importé (`source` = `bulletin`, il fait foi), sinon total versé
  estimé de l'écran Paie (`source` = `estimation`).
- Pas de brut, d'heures, d'écart ni de créance : MesHeures garde le détail par mécanisme ; MoneyPilot constate un
  écart entre attendu et reçu, sans le classer.
- Champs inconnus à ignorer ; version 1 tant que le sens des champs ne change pas.
