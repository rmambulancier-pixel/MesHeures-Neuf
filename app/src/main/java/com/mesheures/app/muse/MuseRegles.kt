package com.mesheures.app.muse

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/**
 * V39.3.0 : règles communes à la voie Drive et à l'accès direct de Muse. Aucune dépendance Android : testé sur la JVM.
 *
 * Les données (journées, quatorzaines, relevés, vérifications, rapprochements) sont calculées par l'application
 * (JavaScript, moteur inchangé) et écrites dans un instantané `mesheures-export.json`. Le natif ne recalcule rien : il
 * envoie cet instantané sur Drive et le sert à Muse.
 *
 * Écriture : Muse propose, l'application applique après aperçu et confirmation sur le téléphone (app-v393-muse.js). Le
 * contrôle fait ici n'est qu'une première barrière (forme du fichier, export de référence) ; le contrôle complet
 * (journée absente, service en cours, journée couverte par un bulletin, valeur « avant ») est refait au moment de l'aperçu.
 */
object MuseRegles {
    const val PORT = 8767                       // Étal 8765, Coffre 8766 sur le même téléphone
    const val DOSSIER = "MesHeures Exports"     // distinct des dossiers d'export d'Étal et de Coffre
    const val FICHIER_EXPORT = "mesheures-export.json"
    const val FICHIER_EVENEMENTS = "evenements.json"
    const val FICHIER_MAJ = "mises-a-jour.json"
    const val FORMAT_EXPORT = "mesheures-export"
    const val FORMAT_MAJ = "mesheures-mises-a-jour"
    const val MAX_MODIFICATIONS = 200

    /** Champs que Muse peut proposer. Aucun ne supprime une journée, une pause, une quatorzaine ni un relevé. */
    val CHAMPS = setOf("debut", "fin", "type", "panier", "note", "note-ajouter", "pause-ajouter", "pause-corriger")
    val TYPES = setOf("T", "NUIT", "REPOS", "RC", "CP", "MAL", "FORMATION", "MISE_A_NIVEAU", "VISITE_MEDICALE", "REUNION", "AUTRE_ACTIVITE")
    val PANIERS = setOf("AUTO", "EXT", "EXTERIEUR", "IR", "ENT", "INTERIEUR", "IRU", "NON", "AUCUN")
    private val HEURE = Regex("^([01]?\\d|2[0-3]):[0-5]\\d$")
    private val JOUR = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    data class Controle(val code: Int, val problemes: List<String>, val modifications: Int = 0) {
        val accepte get() = code == 202
    }

    fun estJour(s: String?): Boolean = s != null && JOUR.matches(s) && runCatching { LocalDate.parse(s) }.isSuccess
    fun estHeure(s: Any?): Boolean = s is String && HEURE.matches(s)

    /**
     * Contrôle de forme d'une proposition de Muse. [exportActuel] : identifiant du dernier export (null si aucun).
     * 409 si l'export de référence n'est pas le dernier (référence périmée), 422 si la forme est fausse, 202 sinon.
     */
    fun controler(corps: String, exportActuel: Long?): Controle {
        val o = runCatching { JSONObject(corps) }.getOrNull() ?: return Controle(422, listOf("JSON illisible."))
        if (o.optString("format") != FORMAT_MAJ) return Controle(422, listOf("format attendu : \"$FORMAT_MAJ\"."))
        if (o.optInt("version", -1) != 1) return Controle(422, listOf("version attendue : 1."))
        val ref = o.opt("export")
        if (ref !is Number) return Controle(422, listOf("export : identifiant de l'export de référence (nombre) obligatoire."))
        if (exportActuel == null) return Controle(503, listOf("Aucun export n'a encore été fait sur le téléphone."))
        if (ref.toLong() != exportActuel) return Controle(409, listOf("Référence périmée : l'export $ref n'est plus le dernier ($exportActuel). Relis les données et refais la proposition."))
        val mods = o.optJSONArray("modifications") ?: return Controle(422, listOf("modifications : tableau obligatoire."))
        if (mods.length() == 0) return Controle(422, listOf("modifications : aucune modification."))
        if (mods.length() > MAX_MODIFICATIONS) return Controle(422, listOf("modifications : $MAX_MODIFICATIONS au plus par fichier."))
        val pb = mutableListOf<String>()
        for (i in 0 until mods.length()) {
            val m = mods.optJSONObject(i)
            if (m == null) { pb += "modification ${i + 1} : objet attendu."; continue }
            pb += controlerModification(m).map { "modification ${i + 1} : $it" }
        }
        return if (pb.isEmpty()) Controle(202, emptyList(), mods.length()) else Controle(422, pb)
    }

    fun controlerModification(m: JSONObject): List<String> {
        val pb = mutableListOf<String>()
        if (!estJour(m.optString("jour", null))) pb += "jour au format AAAA-MM-JJ obligatoire."
        val champ = m.optString("champ")
        if (champ !in CHAMPS) { pb += "champ inconnu ou interdit (« $champ »)."; return pb }
        val v = m.opt("valeur")
        when (champ) {
            "debut", "fin" -> if (!estHeure(v)) pb += "valeur : heure HH:MM attendue."
            "type" -> if (v !is String || v !in TYPES) pb += "valeur : type de journée inconnu."
            "panier" -> if (v !is String || v.uppercase() !in PANIERS) pb += "valeur : AUTO, EXT (IR), ENT (IRU) ou NON."
            "note", "note-ajouter" -> if (v !is String || v.length > 500) pb += "valeur : texte de 500 caractères au plus."
            "pause-ajouter", "pause-corriger" -> {
                val p = m.optJSONObject("pause")
                if (p == null || !estHeure(p.opt("debut")) || !estHeure(p.opt("fin")) || p.optString("debut") == p.optString("fin"))
                    pb += "pause : {\"debut\":\"HH:MM\",\"fin\":\"HH:MM\"} attendu (début différent de la fin)."
                if (champ == "pause-corriger" && (m.opt("index") !is Number || m.optInt("index", -1) < 0)) pb += "index de la pause à corriger obligatoire."
            }
        }
        return pb
    }

    /** Contenu initial de mises-a-jour.json, créé par l'application dans son dossier Drive (Muse le remplace sur place). */
    fun gabaritMisesAJour(): String = JSONObject()
        .put("format", FORMAT_MAJ).put("version", 1).put("export", JSONObject.NULL)
        .put("modifications", JSONArray())
        .put("aide", "Remplacer le contenu de ce fichier (même fichier, sans en créer un autre) : export = identifiant du dernier mesheures-export.json, " +
            "modifications = [{jour, champ, valeur} ou {jour, champ:\"pause-ajouter\", pause:{debut, fin}}]. Rien n'est appliqué sans confirmation sur le téléphone.")
        .toString(2)

    /* ---------------- lecture pour l'accès direct ---------------- */

    val LECTURE = listOf("/etat", "/journees", "/quatorzaines", "/verifications", "/releve", "/releves", "/rapprochements", "/evenements", "/modifications")

    /**
     * Réponse d'une lecture à partir de l'instantané [export] (null : aucun export encore) et des événements [evenements].
     * Null si le chemin n'est pas une lecture connue.
     */
    fun lire(chemin: String, query: Map<String, String>, export: JSONObject?, evenements: JSONObject?, enAttente: JSONArray, version: String): MuseHttp.Response? {
        val c = chemin.trimEnd('/')
        if (c == "" || c == "/etat") return MuseHttp.Response(200, JSONObject()
            .put("app", "MesHeures").put("version", version)
            .put("export", export?.opt("export") ?: JSONObject.NULL).put("genere", export?.opt("genere") ?: JSONObject.NULL)
            .put("lecture", JSONArray(LECTURE))
            .put("ecriture", JSONArray(listOf("POST /mises-a-jour?apercu=1 (contrôle sans rien garder)", "POST /mises-a-jour (aperçu et confirmation sur le téléphone)")))
            .toString())
        if (c !in LECTURE) return null
        if (c == "/evenements") return MuseHttp.Response(200, (evenements ?: JSONObject().put("evenements", JSONArray())).toString())
        if (c == "/modifications") return MuseHttp.Response(200, JSONObject()
            .put("appliquees", export?.optJSONArray("modificationsMuse") ?: JSONArray())
            .put("enAttente", enAttente).toString())
        if (export == null) return MuseHttp.error(503, "Aucun export : ouvre MesHeures une fois avec l'accès direct activé.")
        val r: Any = when (c) {
            "/journees" -> filtrerJours(export.optJSONArray("journees") ?: JSONArray(), query["du"], query["au"])
            "/quatorzaines" -> export.optJSONArray("quatorzaines") ?: JSONArray()
            "/verifications" -> export.optJSONArray("verifications") ?: JSONArray()
            "/releves" -> export.optJSONArray("releves") ?: JSONArray()
            "/rapprochements" -> export.optJSONArray("rapprochements") ?: JSONArray()
            "/releve" -> releveEnCours(export)
            else -> JSONArray()
        }
        return MuseHttp.Response(200, JSONObject().put("export", export.opt("export")).put("genere", export.opt("genere")).put("donnees", r).toString())
    }

    fun filtrerJours(a: JSONArray, du: String?, au: String?): JSONArray {
        val o = JSONArray()
        for (i in 0 until a.length()) {
            val j = a.optJSONObject(i) ?: continue
            val d = j.optString("date")
            if (du != null && estJour(du) && d < du) continue
            if (au != null && estJour(au) && d > au) continue
            o.put(j)
        }
        return o
    }

    /** Relevé en cours, avec le rapprochement du dernier relevé terminé (écarts ROMI1 et bulletin). */
    fun releveEnCours(export: JSONObject): JSONObject {
        val rel = export.optJSONArray("releves") ?: JSONArray()
        var courant: JSONObject? = null
        for (i in 0 until rel.length()) rel.optJSONObject(i)?.let { if (it.optString("statut") == "en cours") courant = it }
        val rap = export.optJSONArray("rapprochements") ?: JSONArray()
        var dernier: JSONObject? = null
        for (i in 0 until rap.length()) rap.optJSONObject(i)?.let { if (it.optString("fin") < (courant?.optString("debut") ?: "9999")) dernier = it }
        return JSONObject().put("releve", courant ?: JSONObject.NULL).put("rapprochementDernierReleve", dernier ?: JSONObject.NULL)
    }

    /** Motif affiché selon le code Google (CommonStatusCodes). Pur : testé sur la JVM. */
    fun motifRefus(code: Int?, detail: String?): String = when (code) {
        10 -> "Google refuse MesHeures (code 10, DEVELOPER_ERROR) : aucun ID client OAuth Android ne correspond au paquet " +
            "com.mesheures.app et à l'empreinte SHA-1 59:D9:C4:08:FA:72:1A:53:43:69:E4:14:28:0A:64:84:A0:C6:9E:F3. À créer dans Google Cloud (voir docs/MUSE-ACCES.md)."
        16, 12501 -> "Demande d'accès Google annulée (code $code). Recommence et accepte l'accès à Google Drive."
        7 -> "Pas de réseau (code 7) : réessaie une fois connecté."
        null -> "Accès à Google Drive non accordé : ${detail ?: "motif inconnu"}."
        else -> "Accès à Google Drive refusé (code $code${if (detail.isNullOrBlank()) "" else " : $detail"})."
    }

}
