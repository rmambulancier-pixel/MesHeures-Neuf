package com.mesheures.app.muse

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import com.mesheures.app.preuves.AncrageDrive
import com.mesheures.app.preuves.AncrageRegles
import java.net.InetSocketAddress
import java.net.URLDecoder

/** Faux Google Drive (API v3, sous-ensemble utilisé) : vérifie l'envoi, l'écrasement sur place et la relecture. */
class DriveClientTest {
    data class F(val id: String, var nom: String, val mime: String, val parent: String, var contenu: ByteArray = ByteArray(0), var corbeille: Boolean = false)
    private val fichiers = linkedMapOf<String, F>()
    private var suivant = 1
    private var refuser = false
    private val requetes = mutableListOf<String>()
    private lateinit var http: HttpServer
    private lateinit var drive: DriveClient

    @Before fun demarrer() {
        http = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        http.createContext("/") { x -> runCatching { traiter(x) }.onFailure { repondre(x, 500, "{}") } }
        http.start()
        drive = DriveClient({ "jeton-oauth-de-test" }, "http://127.0.0.1:${http.address.port}")
    }
    @After fun arreter() = http.stop(0)

    private fun repondre(x: HttpExchange, code: Int, corps: String) {
        val b = corps.toByteArray(); x.sendResponseHeaders(code, b.size.toLong()); x.responseBody.use { it.write(b) }
    }
    private fun json(f: F) = JSONObject().put("id", f.id).put("name", f.nom).put("mimeType", f.mime).put("trashed", f.corbeille)

    private fun traiter(x: HttpExchange) {
        val methode = x.requestHeaders.getFirst("X-HTTP-Method-Override") ?: x.requestMethod
        val chemin = x.requestURI.rawPath
        val q = (x.requestURI.rawQuery ?: "").split('&').filter { it.contains('=') }.associate { it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8") }
        requetes += "$methode $chemin"
        if (refuser || x.requestHeaders.getFirst("Authorization") != "Bearer jeton-oauth-de-test") return repondre(x, 401, "{}")
        val corps = x.requestBody.readBytes()
        when {
            methode == "GET" && chemin == "/drive/v3/files" -> {
                val f = q["q"]!!
                val nom = Regex("name='([^']*)'").find(f)?.groupValues?.get(1)
                val parent = Regex("'([^']*)' in parents").find(f)?.groupValues?.get(1)
                val dossier = f.contains("mimeType='application/vnd.google-apps.folder'")
                val l = fichiers.values.filter { !it.corbeille && (nom == null || it.nom == nom) && (parent == null || it.parent == parent) &&
                    (!dossier || it.mime == DriveClient.DOSSIER) }
                repondre(x, 200, JSONObject().put("files", JSONArray(l.map { json(it) })).toString())
            }
            methode == "GET" && chemin.startsWith("/drive/v3/files/") -> {
                val f = fichiers[chemin.removePrefix("/drive/v3/files/")] ?: return repondre(x, 404, "{}")
                if (q["alt"] == "media") repondre(x, 200, String(f.contenu)) else repondre(x, 200, json(f).toString())
            }
            methode == "POST" && chemin == "/drive/v3/files" -> {
                val m = JSONObject(String(corps)); val id = "d${suivant++}"
                fichiers[id] = F(id, m.getString("name"), m.getString("mimeType"), m.getJSONArray("parents").getString(0))
                repondre(x, 200, json(fichiers[id]!!).toString())
            }
            chemin.startsWith("/upload/drive/v3/files") -> {
                val (meta, contenu) = decouper(x.requestHeaders.getFirst("Content-Type"), corps)
                if (methode == "POST") {
                    val id = "f${suivant++}"
                    fichiers[id] = F(id, meta.getString("name"), meta.getString("mimeType"), meta.getJSONArray("parents").getString(0), contenu)
                    repondre(x, 200, json(fichiers[id]!!).toString())
                } else {
                    val f = fichiers[chemin.removePrefix("/upload/drive/v3/files/")] ?: return repondre(x, 404, "{}")
                    f.contenu = contenu; repondre(x, 200, json(f).toString())
                }
            }
            else -> repondre(x, 400, "{}")
        }
    }

    private fun decouper(type: String, corps: ByteArray): Pair<JSONObject, ByteArray> {
        val limite = "--" + type.substringAfter("boundary=")
        val parties = String(corps, Charsets.ISO_8859_1).split(limite).filter { it.contains("\r\n\r\n") }
        val meta = JSONObject(String(parties[0].substringAfter("\r\n\r\n").removeSuffix("\r\n").toByteArray(Charsets.ISO_8859_1)))
        return meta to parties[1].substringAfter("\r\n\r\n").removeSuffix("\r\n").toByteArray(Charsets.ISO_8859_1)
    }

    private fun dansDossier() = fichiers.values.filter { it.mime != DriveClient.DOSSIER && !it.corbeille }

    @Test fun premierEnvoiPuisEcrasement() {
        val ids = MuseEnvoiDrive.Ids()
        MuseEnvoiDrive.envoyer(drive, ids, "{\"export\":1,\"brut\":\"2 551,44 €\"}".toByteArray(), "{\"evenements\":[]}".toByteArray())
        val dossier = fichiers.values.single { it.mime == DriveClient.DOSSIER }
        assertEquals("MesHeures Exports", dossier.nom); assertEquals("root", dossier.parent)
        assertEquals(setOf("mesheures-export.json", "evenements.json", "mises-a-jour.json"), dansDossier().map { it.nom }.toSet())
        assertTrue(dansDossier().all { it.parent == dossier.id })
        assertEquals("{\"export\":1,\"brut\":\"2 551,44 €\"}", String(fichiers[ids.export]!!.contenu))
        val premier = ids.copy()

        // ré-export : mêmes fichiers réécrits, aucun nouveau fichier, gabarit mises-a-jour.json conservé
        MuseEnvoiDrive.envoyer(drive, ids, "{\"export\":2}".toByteArray(), "{\"evenements\":[1]}".toByteArray())
        assertEquals(premier, ids)
        assertEquals(3, dansDossier().size)
        assertEquals("{\"export\":2}", String(fichiers[ids.export]!!.contenu))
        assertTrue(requetes.any { it.startsWith("PATCH /upload/drive/v3/files/") })
    }

    @Test fun dossierMisALaCorbeilleRecree() {
        val ids = MuseEnvoiDrive.Ids()
        MuseEnvoiDrive.envoyer(drive, ids, "{}".toByteArray(), null)
        val ancien = ids.dossier!!
        fichiers[ancien]!!.corbeille = true
        MuseEnvoiDrive.envoyer(drive, ids, "{\"export\":3}".toByteArray(), null)
        assertNotEquals(ancien, ids.dossier)
        assertEquals(ids.dossier, fichiers[ids.export]!!.parent)
    }

    @Test fun relectureDesMisesAJourDeMuse() {
        val ids = MuseEnvoiDrive.Ids()
        MuseEnvoiDrive.envoyer(drive, ids, "{}".toByteArray(), null)
        assertEquals("mesheures-mises-a-jour", JSONObject(MuseEnvoiDrive.lireMisesAJour(drive, ids)!!).getString("format"))
        fichiers[ids.misesAJour]!!.contenu = "{\"format\":\"mesheures-mises-a-jour\",\"export\":42}".toByteArray()  // Muse remplace le contenu
        assertEquals(42, JSONObject(MuseEnvoiDrive.lireMisesAJour(drive, ids)!!).getInt("export"))
    }

    @Test(expected = AutorisationDriveException::class) fun accesRefuse() {
        refuser = true
        MuseEnvoiDrive.envoyer(drive, MuseEnvoiDrive.Ids(), "{}".toByteArray(), null)
    }

    /* V40 · E1 : ancrage du coffre de preuves */
    private val H = "0123456789abcdef".repeat(4)
    private fun charge(cle: String = "empreinte", h: String = H) =
        "{\"format\":\"mesheures-preuves-1\",\"application\":\"MesHeures\",\"creeLe\":\"2026-12-13T14:05:09.123Z\",\"lignes\":612,\"$cle\":\"$h\"}"

    @Test fun ancrageEmpreinteSeule() {
        val ok = AncrageRegles.contenu(charge())!!
        assertEquals("{\"format\":\"mesheures-preuves-1\",\"application\":\"MesHeures\",\"creeLe\":\"2026-12-13T14:05:09.123Z\",\"lignes\":612,\"empreinte\":\"$H\"}".length, String(ok).length)
        // toute donnée en plus, en moins ou mal formée : refus avant envoi
        assertEquals(null, AncrageRegles.contenu(charge().replace("}", ",\"brut\":\"2 551,44 €\"}")))
        assertEquals(null, AncrageRegles.contenu(charge(cle = "tte")))
        assertEquals(null, AncrageRegles.contenu(charge(h = H.uppercase())))
        assertEquals(null, AncrageRegles.contenu(charge(h = H.dropLast(1))))
        assertEquals(null, AncrageRegles.contenu(charge().replace("612", "\"612\"")))
        assertEquals(null, AncrageRegles.contenu(charge().replace("612", "0")))
        assertEquals(null, AncrageRegles.contenu(charge().replace("2026-12-13T14:05:09.123Z", "13/12/2026")))
        assertEquals(null, AncrageRegles.contenu("pas du json"))
        assertEquals(null, AncrageRegles.contenu(null))
        assertEquals("ancrage-2026-12-13T14-05-09Z.json", AncrageRegles.nom("2026-12-13T14:05:09.123Z"))
    }

    @Test fun ancrageDepotSansRemplacementNiPartage() {
        val c = AncrageRegles.contenu(charge())!!
        val r1 = AncrageDrive.deposer(drive, null, "ancrage-2026-12-13T14-05-09Z.json", c)
        val dossier = fichiers[r1.dossier]!!
        assertEquals("MesHeures Preuves", dossier.nom); assertEquals(DriveClient.DOSSIER, dossier.mime)
        assertNotEquals("MesHeures Exports", dossier.nom)
        assertEquals(String(c), String(fichiers[r1.fichier]!!.contenu))
        // même nom : jamais remplacé ; nouveau dépôt : nouveau fichier dans le même dossier
        val r2 = AncrageDrive.deposer(drive, r1.dossier, "ancrage-2026-12-13T14-05-09Z.json", "{}".toByteArray())
        assertEquals(r1.fichier, r2.fichier); assertEquals(String(c), String(fichiers[r1.fichier]!!.contenu))
        val r3 = AncrageDrive.deposer(drive, r1.dossier, "ancrage-2026-12-20T09-00-00Z.json", c)
        assertNotEquals(r1.fichier, r3.fichier); assertEquals(r1.dossier, r3.dossier)
        assertTrue(requetes.none { it.startsWith("PATCH") || it.contains("permissions") })
        // dossier mis à la corbeille : recréé
        fichiers[r1.dossier]!!.corbeille = true
        val r4 = AncrageDrive.deposer(drive, r1.dossier, "ancrage-2026-12-27T09-00-00Z.json", c)
        assertNotEquals(r1.dossier, r4.dossier)
    }
}
