package com.mesheures.app.preuves

import com.mesheures.app.muse.DriveClient
import org.json.JSONObject
import java.io.IOException

/**
 * V40 · E1 : ancrage du coffre de preuves dans Google Drive.
 *
 * Conditions fixées par Mickaël (13/12/2026) : EMPREINTE SEULE, aucune donnée de paie ni d'heures en clair, dossier
 * non partagé. D'où :
 *  - [AncrageRegles.contenu] n'accepte qu'un objet JSON aux cinq clés exactes {format, application, creeLe, lignes,
 *    empreinte}, empreinte = 64 caractères hexadécimaux : tout autre contenu est refusé avant tout envoi ;
 *  - dossier « MesHeures Preuves », distinct de « MesHeures Exports », créé par l'application (portée drive.file) ;
 *    aucun appel de partage n'existe dans ce code (pas de /permissions) ;
 *  - un fichier par dépôt, jamais remplacé : Google date sa création (horodatage tiers).
 * Logique pure (règles et dépôt) testée sur la JVM avec un faux Drive.
 */
object AncrageRegles {
    const val DOSSIER = "MesHeures Preuves"
    const val FORMAT = "mesheures-preuves-1"
    private val CLES = setOf("format", "application", "creeLe", "lignes", "empreinte")
    private val HEX64 = Regex("^[0-9a-f]{64}$")
    private val ISO = Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,3})?Z$")

    /** Contenu à déposer (JSON réécrit, rien d'autre), ou null si [json] n'est pas exactement une empreinte de tête. */
    @JvmStatic
    fun contenu(json: String?): ByteArray? {
        val o = runCatching { JSONObject(json ?: return null) }.getOrNull() ?: return null
        val cles = mutableSetOf<String>(); o.keys().forEach { cles.add(it) }
        if (cles != CLES) return null
        val format = o.opt("format"); val app = o.opt("application"); val le = o.opt("creeLe"); val n = o.opt("lignes"); val h = o.opt("empreinte")
        if (format != FORMAT || app != "MesHeures") return null
        if (le !is String || !ISO.matches(le)) return null
        if (n !is Int || n < 1) return null
        if (h !is String || !HEX64.matches(h)) return null
        return JSONObject().put("format", FORMAT).put("application", "MesHeures").put("creeLe", le).put("lignes", n).put("empreinte", h)
            .toString().toByteArray(Charsets.UTF_8)
    }

    /** « ancrage-2026-12-13T14-05-09Z.json » : un nom par dépôt, sûr pour Drive. */
    @JvmStatic
    fun nom(creeLe: String): String = "ancrage-" + creeLe.substring(0, 19).replace(':', '-') + "Z.json"
}

object AncrageDrive {
    data class Depot(val dossier: String, val fichier: String, val nom: String)

    /** Dépose [contenu] sous [nom] dans le dossier de preuves ; un fichier existant de même nom n'est jamais remplacé. */
    fun deposer(d: DriveClient, dossierConnu: String?, nom: String, contenu: ByteArray): Depot {
        val dossier = dossierConnu?.takeIf { existe(d, it) }
            ?: d.dossier(AncrageRegles.DOSSIER)?.id ?: d.creerDossier(AncrageRegles.DOSSIER).id
        val deja = d.fichier(dossier, nom)
        val id = deja?.id ?: d.creer(dossier, nom, "application/json", contenu).id
        return Depot(dossier, id, nom)
    }

    private fun existe(d: DriveClient, id: String): Boolean =
        try { !d.element(id).corbeille } catch (e: IOException) { false }
}

