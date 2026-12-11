package com.mesheures.app.muse

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class AutorisationDriveException : IOException("Accès Google Drive refusé ou expiré : reconnecte Drive dans MesHeures.")
class AbsentDriveException : IOException("Élément introuvable sur Google Drive.")

/**
 * V39.3.0 : client minimal de l'API Drive v3, même principe que Coffre (HttpURLConnection et org.json, aucune
 * bibliothèque cliente Drive). Portée drive.file : l'application ne voit et ne modifie que les fichiers qu'elle a créés.
 * Appels bloquants (à faire hors du fil principal). [base] remplaçable pour les tests.
 */
class DriveClient(private val jeton: () -> String, private val base: String = "https://www.googleapis.com") {
    data class Element(val id: String, val nom: String, val mime: String, val corbeille: Boolean)

    /** Élément [id], ou exception AbsentDriveException (supprimé définitivement). */
    fun element(id: String): Element = versElement(JSONObject(requete("GET", "/drive/v3/files/${enc(id)}?fields=" + enc("id,name,mimeType,trashed"), null, null)))

    /** Premier dossier nommé [nom] à la racine de Mon Drive, hors corbeille (seuls ceux créés par l'application sont visibles). */
    fun dossier(nom: String): Element? =
        lister("name='${echapper(nom)}' and mimeType='$DOSSIER' and 'root' in parents and trashed=false").firstOrNull()

    fun fichier(parent: String, nom: String): Element? =
        lister("'${echapper(parent)}' in parents and name='${echapper(nom)}' and trashed=false").firstOrNull()

    fun creerDossier(nom: String): Element =
        versElement(JSONObject(requete("POST", "/drive/v3/files?fields=" + enc("id,name,mimeType,trashed"), "application/json; charset=UTF-8",
            JSONObject().put("name", nom).put("mimeType", DOSSIER).put("parents", JSONArray().put("root")).toString().toByteArray())))

    /** Crée [nom] dans [parent]. */
    fun creer(parent: String, nom: String, mime: String, contenu: ByteArray): Element =
        versElement(JSONObject(multipart("POST", "/upload/drive/v3/files?uploadType=multipart&fields=" + enc("id,name,mimeType,trashed"),
            JSONObject().put("name", nom).put("mimeType", mime).put("parents", JSONArray().put(parent)), mime, contenu)))

    /** Remplace le contenu du fichier [id] : une seule version visible, pas de nouveau fichier à chaque export. */
    fun remplacer(id: String, mime: String, contenu: ByteArray): Element =
        versElement(JSONObject(multipart("PATCH", "/upload/drive/v3/files/${enc(id)}?uploadType=multipart&fields=" + enc("id,name,mimeType,trashed"),
            JSONObject().put("mimeType", mime), mime, contenu)))

    fun lireTexte(id: String): String = requete("GET", "/drive/v3/files/${enc(id)}?alt=media", null, null)

    private fun lister(q: String): List<Element> {
        val o = JSONObject(requete("GET", "/drive/v3/files?spaces=drive&pageSize=10&orderBy=modifiedTime%20desc&fields=" +
            enc("files(id,name,mimeType,trashed)") + "&q=" + enc(q), null, null))
        val a = o.optJSONArray("files") ?: JSONArray()
        return (0 until a.length()).map { versElement(a.getJSONObject(it)) }
    }

    private fun multipart(methode: String, chemin: String, meta: JSONObject, mime: String, contenu: ByteArray): String {
        val limite = "mesheures-" + java.util.UUID.randomUUID()
        val corps = java.io.ByteArrayOutputStream().apply {
            write("--$limite\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".toByteArray())
            write(meta.toString().toByteArray(Charsets.UTF_8))
            write("\r\n--$limite\r\nContent-Type: $mime\r\n\r\n".toByteArray())
            write(contenu)
            write("\r\n--$limite--\r\n".toByteArray())
        }.toByteArray()
        return requete(methode, chemin, "multipart/related; boundary=$limite", corps)
    }

    /**
     * HttpURLConnection ne gère pas PATCH sur toutes les versions d'Android : POST avec X-HTTP-Method-Override, accepté par Google.
     */
    private fun requete(methode: String, chemin: String, type: String?, corps: ByteArray?): String {
        val cx = URL(base + chemin).openConnection() as HttpURLConnection
        try {
            cx.requestMethod = if (methode == "PATCH") "POST" else methode
            if (methode == "PATCH") cx.setRequestProperty("X-HTTP-Method-Override", "PATCH")
            cx.setRequestProperty("Authorization", "Bearer " + jeton())
            cx.connectTimeout = 20_000
            cx.readTimeout = 60_000
            if (corps != null) {
                cx.doOutput = true
                cx.setRequestProperty("Content-Type", type ?: "application/octet-stream")
                cx.setFixedLengthStreamingMode(corps.size)
                cx.outputStream.use { it.write(corps) }
            }
            val code = cx.responseCode
            if (code == 401 || code == 403) throw AutorisationDriveException()
            if (code == 404) throw AbsentDriveException()
            if (code !in 200..299) throw IOException("Google Drive a répondu $code")
            return cx.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
        } finally {
            cx.disconnect()
        }
    }

    private fun versElement(f: JSONObject) = Element(f.getString("id"), f.optString("name"), f.optString("mimeType"), f.optBoolean("trashed", false))

    companion object {
        const val DOSSIER = "application/vnd.google-apps.folder"
        fun enc(s: String): String = URLEncoder.encode(s, "UTF-8").replace("+", "%20")
        fun echapper(s: String) = s.replace("\\", "\\\\").replace("'", "\\'")
    }
}

/**
 * Envoi de l'instantané dans « MesHeures Exports » : dossier créé au besoin (ou recréé s'il a été mis à la corbeille),
 * fichiers réécrits sur place. Crée aussi mises-a-jour.json (gabarit vide) : avec drive.file, l'application ne peut lire
 * que les fichiers qu'elle a créés ; Muse remplace donc le contenu de ce fichier au lieu d'en créer un autre.
 * [ids] : identifiants connus (dossier, fichiers), mis à jour en place. Pur : testé sur la JVM avec un faux Drive.
 */
object MuseEnvoiDrive {
    data class Ids(var dossier: String? = null, var export: String? = null, var evenements: String? = null, var misesAJour: String? = null)

    fun envoyer(d: DriveClient, ids: Ids, export: ByteArray?, evenements: ByteArray?) {
        val dossier = dossierValide(d, ids)
        if (export != null) ids.export = ecrire(d, dossier, ids.export, MuseRegles.FICHIER_EXPORT, export)
        if (evenements != null) ids.evenements = ecrire(d, dossier, ids.evenements, MuseRegles.FICHIER_EVENEMENTS, evenements)
        if (ids.misesAJour == null || !existe(d, ids.misesAJour!!)) {
            ids.misesAJour = d.fichier(dossier, MuseRegles.FICHIER_MAJ)?.id
                ?: d.creer(dossier, MuseRegles.FICHIER_MAJ, "application/json", MuseRegles.gabaritMisesAJour().toByteArray()).id
        }
    }

    /** Contenu actuel de mises-a-jour.json (celui créé par l'application, que Muse a remplacé). */
    fun lireMisesAJour(d: DriveClient, ids: Ids): String? {
        val dossier = dossierValide(d, ids)
        val id = ids.misesAJour?.takeIf { existe(d, it) } ?: d.fichier(dossier, MuseRegles.FICHIER_MAJ)?.id ?: return null
        ids.misesAJour = id
        return d.lireTexte(id)
    }

    private fun dossierValide(d: DriveClient, ids: Ids): String {
        ids.dossier?.let { if (existe(d, it)) return it }
        val id = d.dossier(MuseRegles.DOSSIER)?.id ?: d.creerDossier(MuseRegles.DOSSIER).id
        if (id != ids.dossier) { ids.dossier = id; ids.export = null; ids.evenements = null; ids.misesAJour = null }
        return id
    }

    private fun existe(d: DriveClient, id: String): Boolean = try { !d.element(id).corbeille } catch (e: AbsentDriveException) { false }

    private fun ecrire(d: DriveClient, dossier: String, connu: String?, nom: String, contenu: ByteArray): String {
        if (connu != null && existe(d, connu)) return d.remplacer(connu, "application/json", contenu).id
        val trouve = d.fichier(dossier, nom)
        return if (trouve != null) d.remplacer(trouve.id, "application/json", contenu).id
        else d.creer(dossier, nom, "application/json", contenu).id
    }
}
