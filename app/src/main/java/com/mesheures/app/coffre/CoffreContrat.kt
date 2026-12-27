package com.mesheures.app.coffre

import org.json.JSONArray
import org.json.JSONObject

/**
 * V40.4.0 : contrat d'échange avec Coffre 2.1.0 (docs/echange-applications.md du dépôt Coffre, PR #41), partie sans Android.
 *
 * Deux tables en lecture seule, une colonne `json`, une ligne : `agenda` (audiences et rendez-vous à venir) et
 * `documents` (bulletins, ROMI et plannings rangés dans Coffre). Ce qui ne respecte pas le contrat est écarté, jamais
 * corrigé ni complété : une heure ou une période absente reste absente.
 */
object CoffreContrat {
    const val PAQUET = "fr.coffre.app"
    /** Certificat des compilations de Coffre (SHA-256, hexadécimal), donné par Coffre le 23/12/2026. */
    const val CERT_SHA256 = "2C43DE4BA441EBEF96C6F1A0510B83CB6B49C9B6E06A696D179991DB99402A9F"
    const val AUTORITE = "fr.coffre.app.echange"
    val TABLES = setOf("agenda", "documents")
    val GENRES = setOf("bulletin", "romi", "planning")
    /** Taille maximale d'un document repris (le planning en accepte 20 Mo, les bulletins et ROMI pèsent quelques centaines de ko). */
    const val TAILLE_MAX = 20 * 1024 * 1024

    private val JOUR = Regex("^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$")
    private val HEURE = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
    private val SHA = Regex("^[0-9a-fA-F]{64}$")
    private val URI_DOC = Regex("^content://fr\\.coffre\\.app\\.echange/document/[A-Za-z0-9_-]{1,64}$")
    private val MIME = Regex("^(application/pdf|image/(jpeg|png|webp))$")

    fun uriTable(table: String) = "content://$AUTORITE/$table"
    fun uriDocumentValide(s: String?) = s != null && URI_DOC.matches(s)
    fun shaValide(s: String?) = s != null && SHA.matches(s)
    fun jourValide(s: String?) = s != null && JOUR.matches(s)
    fun hex(b: ByteArray): String = b.joinToString("") { "%02x".format(it.toInt() and 0xff) }
    fun memeEmpreinte(a: String?, b: String?) = shaValide(a) && shaValide(b) && a!!.equals(b, ignoreCase = true)

    private fun texte(o: JSONObject, cle: String, max: Int): String? {
        if (!o.has(cle) || o.isNull(cle)) return null
        val v = o.opt(cle) as? String ?: return null
        val t = v.trim()
        return if (t.isEmpty() || t.length > max) null else t
    }

    private fun entete(src: JSONObject): JSONObject? {
        if (src.optInt("version", -1) != 1) return null
        val o = JSONObject().put("version", 1)
        texte(src, "genere", 40)?.let { o.put("genere", it) }
        return o
    }

    /** Agenda : jour obligatoire, nature obligatoire, heure seulement si elle est donnée et valide. Null si la version n'est pas 1. */
    fun agenda(json: String?): JSONObject? {
        val src = runCatching { JSONObject(json ?: return null) }.getOrNull() ?: return null
        val o = entete(src) ?: return null
        val sortie = JSONArray()
        val liste = src.optJSONArray("rendezVous") ?: JSONArray()
        for (i in 0 until liste.length()) {
            val r = liste.optJSONObject(i) ?: continue
            val jour = texte(r, "jour", 10)?.takeIf { jourValide(it) } ?: continue
            val nature = texte(r, "nature", 60) ?: continue
            val e = JSONObject().put("jour", jour).put("nature", nature)
            texte(r, "heure", 5)?.takeIf { HEURE.matches(it) }?.let { e.put("heure", it) }
            sortie.put(e)
        }
        return o.put("rendezVous", sortie)
    }

    /** Documents : genre, type, taille, empreinte et adresse obligatoires et valides ; début et fin seulement s'ils sont écrits. */
    fun documents(json: String?): JSONObject? {
        val src = runCatching { JSONObject(json ?: return null) }.getOrNull() ?: return null
        val o = entete(src) ?: return null
        val sortie = JSONArray()
        val vus = HashSet<String>()
        val liste = src.optJSONArray("documents") ?: JSONArray()
        for (i in 0 until liste.length()) {
            val d = liste.optJSONObject(i) ?: continue
            val genre = texte(d, "genre", 12)?.takeIf { it in GENRES } ?: continue
            val mime = texte(d, "mime", 40)?.takeIf { MIME.matches(it) } ?: continue
            val taille = (d.opt("taille") as? Number)?.toLong() ?: continue
            if (taille <= 0 || taille > TAILLE_MAX) continue
            val sha = texte(d, "sha256", 64)?.takeIf { shaValide(it) }?.lowercase() ?: continue
            val uri = texte(d, "uri", 120)?.takeIf { uriDocumentValide(it) } ?: continue
            if (!vus.add(sha)) continue   /* même fichier rangé deux fois : proposé une seule fois */
            val e = JSONObject().put("genre", genre).put("mime", mime).put("taille", taille).put("sha256", sha).put("uri", uri)
            val debut = texte(d, "debut", 10)?.takeIf { jourValide(it) }
            val fin = texte(d, "fin", 10)?.takeIf { jourValide(it) }
            /* période gardée seulement entière et dans l'ordre : sinon elle n'est pas écrite de façon sûre */
            if (debut != null && fin != null && debut <= fin) e.put("debut", debut).put("fin", fin)
            sortie.put(e)
        }
        return o.put("documents", sortie)
    }

    /** Message affiché pour une lecture refusée par Coffre (SecurityException) : le lien est coupé, avec la raison donnée. */
    fun messageCoupe(raison: String?): String {
        val r = raison?.trim()?.takeIf { it.isNotEmpty() && it.length <= 200 }
        return if (r == null) "Le lien avec Coffre est coupé." else "Le lien avec Coffre est coupé ($r)."
    }
}
