package com.mesheures.app.coffre

import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.mesheures.app.diagnostic.Journal
import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * V40.4.0 : pont JavaScript « MesHeuresCoffre » (app-v404-coffre.js).
 *
 * Lit les deux tables que Coffre ouvre à MesHeures, en lecture seule, après avoir vérifié que le fournisseur appartient
 * bien au paquet fr.coffre.app et que ce paquet est signé par le certificat attendu. Les lectures passent par un fil
 * d'arrière-plan (Coffre fermé met plusieurs secondes à répondre) et reviennent au JavaScript par MHCoffre.natif().
 * Rien n'est enregistré ici : le JavaScript montre ce qui sera importé et n'enregistre qu'après confirmation.
 */
class CoffrePont(context: Context, private val web: WebView) {
    private val app = context.applicationContext
    private val fond = Executors.newSingleThreadExecutor()

    /** « ok », « absent » (Coffre non installé), « ancien » (Coffre sans le lien direct, avant 2.1.0) ou « certificat ». */
    @JavascriptInterface fun coffreEtat(): String = runCatching { etat(app) }.getOrDefault("absent")

    /** Lecture d'une table (« agenda » ou « documents ») ; réponse par MHCoffre.natif({evenement:"table",…}). */
    @JavascriptInterface fun coffreLire(table: String?) {
        if (table == null || table !in CoffreContrat.TABLES) return
        fond.execute {
            val r = JSONObject().put("evenement", "table").put("table", table)
            try {
                val e = etat(app)
                if (e != "ok") r.put("ok", false).put("raison", e)
                else {
                    val brut = app.contentResolver.query(Uri.parse(CoffreContrat.uriTable(table)), arrayOf("json"), null, null, null)?.use { c ->
                        if (c.moveToFirst()) c.getString(c.getColumnIndexOrThrow("json")) else null
                    }
                    val propre = if (table == "agenda") CoffreContrat.agenda(brut) else CoffreContrat.documents(brut)
                    if (propre == null) r.put("ok", false).put("raison", "illisible")
                    else r.put("ok", true).put("donnees", propre)
                }
            } catch (s: SecurityException) {
                r.put("ok", false).put("raison", "coupe").put("message", CoffreContrat.messageCoupe(s.message))
            } catch (t: Throwable) {
                Journal.e("MesHeuresCoffre", "table $table", t)
                r.put("ok", false).put("raison", "indisponible")
            }
            rendre(r)
        }
    }

    /** Lecture d'un document annoncé par la table « documents » ; l'empreinte des octets reçus doit être celle annoncée. */
    @JavascriptInterface fun coffreDocument(uri: String?, sha256: String?) {
        if (!CoffreContrat.uriDocumentValide(uri) || !CoffreContrat.shaValide(sha256)) return
        fond.execute {
            val r = JSONObject().put("evenement", "document").put("uri", uri).put("sha256", sha256!!.lowercase())
            try {
                val e = etat(app)
                if (e != "ok") r.put("ok", false).put("raison", e)
                else {
                    val octets = app.contentResolver.openInputStream(Uri.parse(uri))?.use { lireAuPlus(it, CoffreContrat.TAILLE_MAX + 1) }
                    when {
                        octets == null || octets.isEmpty() -> r.put("ok", false).put("raison", "vide")
                        octets.size > CoffreContrat.TAILLE_MAX -> r.put("ok", false).put("raison", "trop-gros")
                        !CoffreContrat.memeEmpreinte(CoffreContrat.hex(MessageDigest.getInstance("SHA-256").digest(octets)), sha256) ->
                            r.put("ok", false).put("raison", "empreinte")
                        else -> r.put("ok", true).put("base64", Base64.encodeToString(octets, Base64.NO_WRAP))
                    }
                }
            } catch (s: SecurityException) {
                r.put("ok", false).put("raison", "coupe").put("message", CoffreContrat.messageCoupe(s.message))
            } catch (t: Throwable) {
                Journal.e("MesHeuresCoffre", "document", t)
                r.put("ok", false).put("raison", "indisponible")
            }
            rendre(r)
        }
    }

    private fun rendre(o: JSONObject) {
        val js = "(function(){try{window.MHCoffre&&window.MHCoffre.natif(" + JSONObject.quote(o.toString()) + ")}catch(e){}})()"
        web.post { runCatching { web.evaluateJavascript(js, null) } }
    }

    companion object {
        /** Paquet installé, fournisseur « fr.coffre.app.echange » tenu par ce paquet, certificat attendu (Android 9 et plus). */
        fun etat(ctx: Context): String {
            val pm = ctx.packageManager
            try { pm.getPackageInfo(CoffreContrat.PAQUET, 0) } catch (e: PackageManager.NameNotFoundException) { return "absent" }
            if (Build.VERSION.SDK_INT < 28) return "certificat"
            val signe = runCatching {
                pm.hasSigningCertificate(CoffreContrat.PAQUET, octets(CoffreContrat.CERT_SHA256), PackageManager.CERT_INPUT_SHA256)
            }.getOrDefault(false)
            if (!signe) return "certificat"
            val fournisseur = runCatching { pm.resolveContentProvider(CoffreContrat.AUTORITE, 0) }.getOrNull()
            if (fournisseur == null) return "ancien"
            return if (fournisseur.packageName == CoffreContrat.PAQUET) "ok" else "certificat"
        }

        private fun octets(hex: String) = ByteArray(hex.length / 2) { hex.substring(2 * it, 2 * it + 2).toInt(16).toByte() }

        private fun lireAuPlus(i: java.io.InputStream, max: Int): ByteArray {
            val o = java.io.ByteArrayOutputStream(); val b = ByteArray(16384)
            while (o.size() < max) { val n = i.read(b, 0, minOf(b.size, max - o.size())); if (n < 0) break; o.write(b, 0, n) }
            return o.toByteArray()
        }
    }
}
