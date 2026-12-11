package com.mesheures.app.muse

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket

class MuseReglesTest {
    private val EXPORT = 1765400000000L

    private fun maj(export: Any?, vararg m: JSONObject) = JSONObject().put("format", "mesheures-mises-a-jour").put("version", 1)
        .put("export", export ?: JSONObject.NULL).put("modifications", JSONArray(m.toList())).toString()
    private fun mod(jour: String, champ: String, valeur: Any? = null) = JSONObject().put("jour", jour).put("champ", champ).apply { if (valeur != null) put("valeur", valeur) }

    @Test fun constantes() {
        assertEquals(8767, MuseRegles.PORT)
        assertEquals("MesHeures Exports", MuseRegles.DOSSIER)
    }

    @Test fun propositionValide() {
        val c = MuseRegles.controler(maj(EXPORT, mod("2026-12-01", "panier", "ENT"),
            JSONObject().put("jour", "2026-12-01").put("champ", "pause-ajouter").put("pause", JSONObject().put("debut", "12:30").put("fin", "13:00")),
            mod("2026-12-03", "note-ajouter", "Pause non prise : appel SAMU"), mod("2026-12-05", "fin", "18:10")), EXPORT)
        assertEquals(202, c.code); assertTrue(c.accepte); assertEquals(4, c.modifications)
    }

    @Test fun referencePerimeeRefusee() {
        val c = MuseRegles.controler(maj(EXPORT - 1, mod("2026-12-01", "panier", "ENT")), EXPORT)
        assertEquals(409, c.code); assertTrue(c.problemes[0].contains("périmée"))
        assertEquals(503, MuseRegles.controler(maj(EXPORT, mod("2026-12-01", "panier", "ENT")), null).code)
        assertEquals(422, MuseRegles.controler(maj(null, mod("2026-12-01", "panier", "ENT")), EXPORT).code)
    }

    @Test fun formeRefusee() {
        assertEquals(422, MuseRegles.controler("pas du json", EXPORT).code)
        assertEquals(422, MuseRegles.controler(JSONObject().put("format", "autre").toString(), EXPORT).code)
        assertEquals(422, MuseRegles.controler(maj(EXPORT), EXPORT).code)
        // aucune suppression possible : champ inconnu refusé
        val sup = MuseRegles.controler(maj(EXPORT, mod("2026-12-01", "supprimer")), EXPORT)
        assertEquals(422, sup.code); assertTrue(sup.problemes[0].contains("interdit"))
        assertEquals(422, MuseRegles.controler(maj(EXPORT, mod("2026-02-30", "fin", "18:00")), EXPORT).code)
        assertEquals(422, MuseRegles.controler(maj(EXPORT, mod("2026-12-01", "fin", "25:00")), EXPORT).code)
        assertEquals(422, MuseRegles.controler(maj(EXPORT, mod("2026-12-01", "panier", "DOM")), EXPORT).code)
        assertEquals(422, MuseRegles.controler(maj(EXPORT, JSONObject().put("jour", "2026-12-01").put("champ", "pause-corriger")
            .put("pause", JSONObject().put("debut", "12:00").put("fin", "12:30"))), EXPORT).code)
        assertEquals(422, MuseRegles.controler(maj(EXPORT, JSONObject().put("jour", "2026-12-01").put("champ", "pause-ajouter")
            .put("pause", JSONObject().put("debut", "12:00").put("fin", "12:00"))), EXPORT).code)
    }

    private val instantane = JSONObject().put("format", "mesheures-export").put("export", EXPORT).put("genere", "2026-12-10T16:40:00+01:00")
        .put("journees", JSONArray().put(JSONObject().put("date", "2026-11-30")).put(JSONObject().put("date", "2026-12-01")).put(JSONObject().put("date", "2026-12-05")))
        .put("releves", JSONArray().put(JSONObject().put("debut", "2026-10-19").put("fin", "2026-11-15").put("statut", "antérieur"))
            .put(JSONObject().put("debut", "2026-11-16").put("fin", "2026-12-13").put("statut", "en cours").put("brut", 2551.44)))
        .put("rapprochements", JSONArray().put(JSONObject().put("debut", "2026-10-19").put("fin", "2026-11-15").put("lignes", JSONArray())))
        .put("verifications", JSONArray().put(JSONObject().put("texte", "Pause insuffisante")))
        .put("modificationsMuse", JSONArray())

    @Test fun lectures() {
        val etat = MuseRegles.lire("/etat", emptyMap(), instantane, null, JSONArray(), "39.3.0")!!
        assertEquals(200, etat.code); assertEquals(EXPORT, JSONObject(etat.body).getLong("export"))
        val j = JSONObject(MuseRegles.lire("/journees", mapOf("du" to "2026-12-01", "au" to "2026-12-04"), instantane, null, JSONArray(), "")!!.body)
        assertEquals(1, j.getJSONArray("donnees").length())
        val r = JSONObject(MuseRegles.lire("/releve", emptyMap(), instantane, null, JSONArray(), "")!!.body).getJSONObject("donnees")
        assertEquals(2551.44, r.getJSONObject("releve").getDouble("brut"), 0.001)
        assertEquals("2026-10-19", r.getJSONObject("rapprochementDernierReleve").getString("debut"))
        assertEquals(503, MuseRegles.lire("/journees", emptyMap(), null, null, JSONArray(), "")!!.code)
        assertNull(MuseRegles.lire("/inconnu", emptyMap(), instantane, null, JSONArray(), ""))
        assertEquals("{\"evenements\":[]}", MuseRegles.lire("/evenements", emptyMap(), null, null, JSONArray(), "")!!.body)
    }

    /** V39.3.0-B : le refus de Google est expliqué (V39.3.0-A affichait seulement « non accordé »). */
    @Test fun motifDuRefusGoogle() {
        val m10 = MuseRegles.motifRefus(10, "10: ")
        assertTrue(m10.contains("code 10") && m10.contains("com.mesheures.app") && m10.contains("59:D9:C4:08:FA:72:1A:53:43:69:E4:14:28:0A:64:84:A0:C6:9E:F3"))
        assertTrue(MuseRegles.motifRefus(16, null).contains("annulée"))
        assertTrue(MuseRegles.motifRefus(7, null).contains("réseau"))
        assertTrue(MuseRegles.motifRefus(8, "interne").contains("code 8 : interne"))
        assertTrue(MuseRegles.motifRefus(null, "fenêtre Google fermée").contains("fenêtre Google fermée"))
    }

    @Test fun gabaritSansSecret() {
        val g = MuseRegles.gabaritMisesAJour()
        assertEquals("mesheures-mises-a-jour", JSONObject(g).getString("format"))
        assertFalse(Regex("(?i)jeton|token|password|mot de passe|secret").containsMatchIn(g))
    }

    /**
     * Interface locale de bout en bout sur une vraie connexion : lecture de la requête, jeton, lecture de l'instantané,
     * proposition (aperçu, acceptée, périmée), réponse. Même enchaînement que MuseServeur.servir (sans Android).
     */
    @Test fun interfaceLocale() {
        val jeton = "jeton-de-test"
        val gardees = mutableListOf<String>()
        val serveur = ServerSocket(0, 8, InetAddress.getLoopbackAddress())
        val fil = Thread {
            repeat(5) {
                serveur.accept().use { s ->
                    val q = MuseHttp.read(s.getInputStream())
                    val r = when {
                        !MuseHttp.authorized(q, jeton) -> MuseHttp.error(401, "Jeton manquant ou faux.")
                        q.method == "GET" -> MuseRegles.lire(q.path, q.query, instantane, null, JSONArray(), "39.3.0") ?: MuseHttp.error(404, "?")
                        else -> MuseRegles.controler(q.body, EXPORT).let { c ->
                            if (!c.accepte) MuseHttp.Response(c.code, "{}") else if (q.query["apercu"] == "1") MuseHttp.Response(200, "{}")
                            else { gardees += q.body; MuseHttp.Response(202, "{}") }
                        }
                    }
                    MuseHttp.write(s.getOutputStream(), r)
                }
            }
        }.apply { start() }
        fun appel(m: String, chemin: String, corps: String = "", auth: String? = jeton): Pair<Int, String> =
            Socket(InetAddress.getLoopbackAddress(), serveur.localPort).use { s ->
                val b = corps.toByteArray()
                s.getOutputStream().write(("$m $chemin HTTP/1.1\r\nHost: x\r\n" + (auth?.let { "Authorization: Bearer $it\r\n" } ?: "") +
                    "Content-Length: ${b.size}\r\n\r\n").toByteArray() + b)
                val t = s.getInputStream().readBytes().toString(Charsets.UTF_8)
                t.substring(9, 12).toInt() to t.substringAfter("\r\n\r\n")
            }
        assertEquals(401, appel("GET", "/etat", auth = null).first)
        val e = appel("GET", "/verifications"); assertEquals(200, e.first); assertTrue(e.second.contains("Pause insuffisante"))
        val p = maj(EXPORT, mod("2026-12-01", "panier", "EXT"))
        assertEquals(200, appel("POST", "/mises-a-jour?apercu=1", p).first)
        assertEquals(202, appel("POST", "/mises-a-jour", p).first)
        assertEquals(409, appel("POST", "/mises-a-jour", maj(EXPORT - 5, mod("2026-12-01", "panier", "EXT"))).first)
        fil.join(5000); serveur.close()
        assertEquals("seule la proposition confirmée est gardée (pas l'aperçu, pas la périmée)", 1, gardees.size)
    }
}
