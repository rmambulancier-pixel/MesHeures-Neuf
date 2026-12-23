package com.mesheures.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * V40.3.0 (demande de Centre du 22/12/2026) : barres Sem. et Quat. sur la même base (le travail), congés payés comptés pour
 * les heures sup distingués dans les détails, reprise dans le statut, donneesDu, détails pour Centre seul.
 * Chiffres INVENTÉS : quatorzaine du 9 au 22 février 2026, 30h00 de travail, 4 jours de congés à 7h00 (28h00) la 2e semaine.
 */
class ResumeLigneCentreTest {
    private val z = ZoneId.of("Europe/Paris")
    private fun t(s: String) = LocalDateTime.parse(s).atZone(z).toInstant().toEpochMilli()
    private val sem = "\"semaine\":{\"debut\":\"2026-02-16\",\"fin\":\"2026-02-22\",\"tteMin\":0,\"maxMin\":2880,\"jourMaxMin\":600,\"jours\":[]}"
    /* avant : tteMin portait la base des HS (travail + congés) ; désormais le travail seul, la base à part */
    private val quat = "\"quatorzaine\":{\"debut\":\"2026-02-09\",\"fin\":\"2026-02-22\",\"tteMin\":1800,\"baseHsMin\":3480,\"congesMin\":1680,\"congesAVenirMin\":1260," +
        "\"objectifMin\":4200,\"restantMin\":720,\"hs25Min\":0,\"hs50Min\":0,\"hs25MaxMin\":960}"
    private fun payload(type: String, prochain: String = "\"prochain\":{\"date\":\"2026-02-23\",\"libelle\":\"Service\",\"deb\":\"07:30\",\"fin\":\"16:00\"},") =
        "{\"schema\":\"mesheures.widget.v378\",\"version\":\"40.3.0\",\"date\":\"2026-02-17\",\"genereLe\":${t("2026-02-17T08:05:00")}," +
        "\"jour\":{\"date\":\"2026-02-17\",\"type\":\"$type\",\"libelle\":\"Congés payés\",\"enService\":false,\"tteMin\":0,\"ampMin\":0,\"pauseMin\":0}," +
        prochain + "$sem,$quat,\"derniereSaisie\":\"2026-02-16T19:42:10.000Z\"}"
    private fun ligne(json: String, centre: Boolean) = ResumeLigne.json(WidgetModele.construire(json, t("2026-02-17T09:00:00"), z, emptyList()), "2026-02-17T09:00:00+01:00", centre)

    @Test fun lesDeuxBarresMontrentLeTravail() {
        val b = ligne(payload("CP"), false).getJSONArray("barres")
        assertEquals(2, b.length())
        assertEquals("0h00 / 48h00", b.getJSONObject(0).getString("valeur"))
        assertEquals("30h00 / 70h00", b.getJSONObject(1).getString("valeur"))   /* avant : 58h00, congés comptés d'avance */
        assertEquals(43, b.getJSONObject(1).getInt("pourcent"))
    }

    @Test fun repriseDansLeStatutPendantUnConge() {
        assertEquals("Reprise lun. 23 févr. · 7h30", ligne(payload("CP"), false).getString("statut"))
        assertEquals("Reprise lun. 23 févr. · 7h30", ligne(payload("REPOS"), false).getString("statut"))
        /* jour travaillé : le prochain service, comme avant */
        assertEquals("Lun. 23/02 · 7h30 → 16h00", ligne(payload("T"), false).getString("statut"))
        /* reprise inconnue : rien d'annoncé */
        assertEquals("", ligne(payload("CP", ""), false).getString("statut"))
    }

    @Test fun donneesDuEstLaDerniereVerificationAvecFuseau() {
        val o = ligne(payload("CP"), false)
        assertEquals("2026-02-17T08:05+01:00", o.getString("donneesDu"))
        assertEquals("2026-02-17T09:00:00+01:00", o.getString("genere"))
        assertEquals(1, o.getInt("version"))
    }

    @Test fun detailsPourCentreSeulement() {
        assertFalse(ligne(payload("CP"), false).has("details"))
        val d = ligne(payload("CP"), true).getJSONArray("details")
        assertTrue(d.length() in 1..10)
        val m = (0 until d.length()).associate { d.getJSONObject(it).getString("libelle") to d.getJSONObject(it).getString("valeur") }
        assertEquals("9 au 22 févr.", m["Quatorzaine"])
        assertEquals("30h00", m["Travail quatorzaine"])
        assertEquals("28h00 · dont 21h00 à venir", m["Congés payés comptés"])
        assertEquals("58h00 / 70h00", m["Base des heures sup"])
        assertEquals("0h00", m["Au-delà de 70h00"])
        assertEquals("0h00 / 48h00", m["Travail semaine"])
        assertEquals("lun. 16 févr. à 20h42", m["Dernière saisie"])
        for (i in 0 until d.length()) assertTrue(d.getJSONObject(i).getString("ton") in setOf("normal", "orange", "rouge"))
    }

    @Test fun unePublicationAncienneNeDonneQueLaDerniereSaisie() {
        val o = ResumeLigne.json(WidgetModele.construire(payload("CP"), t("2026-02-21T09:00:00"), z, emptyList()), "g", true)
        assertEquals(0, o.getJSONArray("barres").length())
        val d = o.getJSONArray("details")
        assertEquals(1, d.length()); assertEquals("Dernière saisie", d.getJSONObject(0).getString("libelle"))
    }

    @Test fun uneVerificationSansChangementNePrevientPasCentre() {
        val a = ligne(payload("CP"), false)
        val b = org.json.JSONObject(a.toString()).put("donneesDu", "2026-02-17T08:35+01:00").put("genere", "autre")
        assertEquals(ResumeDiffusion.signature(a), ResumeDiffusion.signature(b))
    }
}
