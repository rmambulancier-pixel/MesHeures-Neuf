package com.mesheures.app.muse

import android.app.Activity
import android.content.Intent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.mesheures.app.diagnostic.Journal
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * V39.3.0 : pont JavaScript « MesHeuresMuse » (Réglages › Muse, app-v393-muse.js).
 *
 * Le JavaScript calcule l'instantané (moteur inchangé) et l'écrit ici par morceaux ; le natif l'envoie sur Drive (en
 * arrière-plan) et le sert à l'accès direct. Les mises à jour de Muse (Drive, fichier choisi ou accès direct) sont
 * rendues au JavaScript, qui affiche l'aperçu et n'applique qu'après confirmation. Rien ici n'écrit dans les journées.
 */
class MusePont(private val activite: Activity, private val web: WebView) {
    private val app = activite.applicationContext
    private val etat = MuseEtat(app)
    private val fond = Executors.newSingleThreadExecutor()
    private var suiteDrive: (() -> Unit)? = null
    private var tampon: StringBuilder? = null
    private var tamponNom: String? = null

    /* ---------------- état ---------------- */

    @JavascriptInterface fun museEtat(): String = runCatching {
        val o = JSONObject(etat.json(MuseServeur.get(app).adresse(), MuseServeur.propositions(app).length()))
        o.getJSONObject("synchro").put("enAttente", MuseEnvoiWorker.enAttente(app))
        o.toString()
    }.getOrElse { JSONObject().put("erreur", it.javaClass.simpleName).toString() }

    /* ---------------- instantané (morceaux de 12 000 caractères, comme l'export de fichier) ---------------- */

    @JavascriptInterface @Synchronized fun museFichierDebut(nom: String?): Boolean {
        if (nom != "export" && nom != "evenements") return false
        tampon = StringBuilder(); tamponNom = nom; return true
    }

    @JavascriptInterface @Synchronized fun museFichierMorceau(t: String?) {
        val b = tampon ?: return
        if (t == null || b.length + t.length > 20_000_000) { tampon = null; tamponNom = null; return }
        b.append(t)
    }

    /** Écrit le fichier d'un seul coup (fichier temporaire puis renommage) : le serveur ne lit jamais un fichier à moitié écrit. */
    @JavascriptInterface @Synchronized fun museFichierFin(): Boolean {
        val b = tampon ?: return false; val nom = tamponNom ?: return false
        tampon = null; tamponNom = null
        return runCatching {
            JSONObject(b.toString()) // refuse un contenu illisible
            val cible = if (nom == "export") MuseEtat.fichierExport(app) else MuseEtat.fichierEvenements(app)
            val tmp = File(cible.parentFile, cible.name + ".tmp")
            tmp.writeText(b.toString()); if (!tmp.renameTo(cible)) { cible.delete(); tmp.renameTo(cible) }
            true
        }.getOrElse { Journal.e("MesHeuresMuse", "instantané", it); false }
    }

    /* ---------------- Drive ---------------- */

    /** Envoi de l'instantané. Manuel : autorisation Drive demandée si besoin, puis envoi même si la synchro auto est coupée. */
    @JavascriptInterface fun museEnvoyer(manuel: Boolean) {
        if (!manuel) { if (etat.synchroActive) MuseEnvoiWorker.planifier(app, false); return }
        autoriser { MuseEnvoiWorker.planifier(app, true); rendre("envoi-planifie", "") }
    }

    @JavascriptInterface fun museSynchroActiver(actif: Boolean) {
        etat.synchroActive = actif
        MuseEnvoiWorker.quotidien(app, actif)
        if (actif) autoriser { MuseEnvoiWorker.planifier(app, false); rendre("envoi-planifie", "") }
    }

    /** mises-a-jour.json du dossier « MesHeures Exports » (le fichier créé par MesHeures, rempli par Muse). */
    @JavascriptInterface fun museLireMisesAJour() {
        autoriser {
            fond.execute {
                try {
                    val jeton = MuseDriveAuth.jetonSilencieux(app) ?: throw AutorisationDriveException()
                    val ids = etat.ids()
                    val texte = MuseEnvoiDrive.lireMisesAJour(DriveClient({ jeton }), ids)
                    etat.garder(ids)
                    if (texte == null) rendre("maj-erreur", "Aucun fichier ${MuseRegles.FICHIER_MAJ} dans « ${MuseRegles.DOSSIER} » : fais d'abord un export.")
                    else rendre("maj-recue", JSONObject().put("source", "drive").put("texte", texte).toString())
                } catch (e: Exception) {
                    rendre("maj-erreur", e.message ?: e.javaClass.simpleName)
                }
            }
        }
    }

    /** Repli : choisir le fichier dans Drive (ou ailleurs) par le sélecteur Android, sans autorisation supplémentaire. */
    @JavascriptInterface fun museChoisirFichier() {
        activite.runOnUiThread {
            runCatching {
                val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain", "application/octet-stream"))
                activite.startActivityForResult(i, REQ_FICHIER)
            }.onFailure { rendre("maj-erreur", "Impossible d'ouvrir le sélecteur de fichiers.") }
        }
    }

    private fun autoriser(suite: () -> Unit) {
        activite.runOnUiThread {
            Identity.getAuthorizationClient(activite).authorize(MuseDriveAuth.requete())
                .addOnSuccessListener { r ->
                    if (r.hasResolution()) {
                        suiteDrive = suite
                        runCatching { activite.startIntentSenderForResult(r.pendingIntent!!.intentSender, REQ_DRIVE, null, 0, 0, 0, null) }
                            .onFailure { suiteDrive = null; rendre("drive-erreur", "Impossible d'ouvrir la demande d'accès Google.") }
                    } else { etat.driveAutorise = true; suite() }
                }
                .addOnFailureListener { e -> refusDrive((e as? ApiException)?.statusCode, e.message ?: e.javaClass.simpleName) }
        }
    }

    /** Refus de Google : motif lisible, noté dans le journal Android (visible dans le rapport de diagnostic). */
    private fun refusDrive(code: Int?, detail: String?) {
        etat.driveAutorise = false
        val texte = MuseRegles.motifRefus(code, detail)
        etat.noter("synchro", false, texte)
        Journal.e("MesHeuresMuse", "Drive : code ${code ?: "?"} ${detail ?: ""}")
        rendre("drive-erreur", texte)
    }

    /** Résultats d'activité transmis par LegacyWebViewActivity. Vrai si la demande était pour Muse. */
    fun resultat(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        when (requestCode) {
            REQ_DRIVE -> {
                val suite = suiteDrive; suiteDrive = null
                // Le résultat porte le motif du refus même quand resultCode n'est pas RESULT_OK (code Google).
                try {
                    val r = Identity.getAuthorizationClient(activite).getAuthorizationResultFromIntent(data)
                    if (r.accessToken != null) { etat.driveAutorise = true; suite?.invoke() }
                    else refusDrive(null, "aucun jeton rendu (resultCode $resultCode)")
                } catch (e: ApiException) {
                    refusDrive(e.statusCode, e.message)
                } catch (e: Exception) {
                    refusDrive(null, if (resultCode == Activity.RESULT_CANCELED) "fenêtre Google fermée (resultCode 0)" else e.javaClass.simpleName)
                }
                return true
            }
            REQ_FICHIER -> {
                val uri = data?.data
                if (resultCode != Activity.RESULT_OK || uri == null) { rendre("maj-erreur", "Aucun fichier choisi."); return true }
                fond.execute {
                    try {
                        val octets = app.contentResolver.openInputStream(uri)?.use { lireAuPlus(it, MuseHttp.MAX_BODY + 1) } ?: ByteArray(0)
                        if (octets.size > MuseHttp.MAX_BODY) rendre("maj-erreur", "Fichier trop gros (2 Mo au plus).")
                        else rendre("maj-recue", JSONObject().put("source", "fichier").put("texte", String(octets, Charsets.UTF_8)).toString())
                    } catch (e: Exception) { rendre("maj-erreur", "Fichier illisible.") }
                }
                return true
            }
        }
        return false
    }

    /* ---------------- accès direct ---------------- */

    @JavascriptInterface fun musePropositions(): String = runCatching { MuseServeur.propositions(app).toString() }.getOrDefault("[]")
    @JavascriptInterface fun musePropositionRetirer(id: String?): Boolean = id != null && MuseServeur.retirerProposition(app, id)

    @JavascriptInterface fun museServeurActiver(actif: Boolean) {
        etat.serveurActif = actif
        if (actif) etat.jeton() // crée le jeton au premier usage
        MuseServeur.get(app).appliquer()
    }

    /** Jeton affiché à la demande (écran Muse), jamais écrit ailleurs. */
    @JavascriptInterface fun museJeton(): String = runCatching { etat.jeton() }.getOrDefault("")
    @JavascriptInterface fun museJetonNouveau(): String = runCatching { etat.nouveauJeton() }.getOrDefault("")
    @JavascriptInterface fun museJournalAcces(): String = runCatching { MuseServeur.get(app).journalAcces(30) }.getOrDefault("[]")

    private fun rendre(evenement: String, donnee: String) {
        web.post {
            runCatching {
                web.evaluateJavascript("(function(){try{window.MHMuse&&window.MHMuse.natif(" + JSONObject.quote(evenement) + "," +
                    JSONObject.quote(donnee) + ")}catch(e){}})()", null)
            }
        }
    }

    companion object {
        /** Lit au plus [max] octets (InputStream.readNBytes n'existe qu'à partir d'Android 13). */
        fun lireAuPlus(i: java.io.InputStream, max: Int): ByteArray {
            val o = java.io.ByteArrayOutputStream(); val b = ByteArray(8192)
            while (o.size() < max) { val n = i.read(b, 0, minOf(b.size, max - o.size())); if (n < 0) break; o.write(b, 0, n) }
            return o.toByteArray()
        }
        const val REQ_DRIVE = 7420
        const val REQ_FICHIER = 7421
    }
}
