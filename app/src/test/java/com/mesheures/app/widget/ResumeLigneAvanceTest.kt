package com.mesheures.app.widget

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

/** V40.1.2 (constaté le 19/12/2026) : ligne publiée le matin, application pas encore ouverte. Exemples inventés. */
class ResumeLigneAvanceTest {
    private val z = ZoneId.of("Europe/Paris")
    private fun t(s: String) = LocalDateTime.parse(s).atZone(z).toInstant().toEpochMilli()
    private val sem = "\"semaine\":{\"debut\":\"2026-12-14\",\"fin\":\"2026-12-20\",\"tteMin\":2400,\"maxMin\":2880,\"jourMaxMin\":600,\"jours\":[]}"
    private val quat = "\"quatorzaine\":{\"debut\":\"2026-12-07\",\"fin\":\"2026-12-20\",\"tteMin\":3990,\"objectifMin\":4200,\"restantMin\":210,\"hs25Min\":0,\"hs50Min\":0}"
    private val base = "{\"schema\":\"mesheures.widget.v378\",\"version\":\"40.1.2\",\"date\":\"2026-12-18\",\"genereLe\":${t("2026-12-18T18:40:00")}," +
        "\"jour\":{\"date\":\"2026-12-18\",\"type\":\"T\",\"libelle\":\"Service\",\"deb\":\"09:30\",\"fin\":\"18:30\",\"enService\":false,\"tteMin\":480,\"ampMin\":540,\"pauseMin\":60}," +
        "\"prochain\":{\"date\":\"2026-12-19\",\"libelle\":\"Service\",\"deb\":\"06:20\",\"fin\":\"18:30\"},$sem,$quat"
    private val avance = ",\"avance\":[{\"date\":\"2026-12-19\",\"jour\":{\"date\":\"2026-12-19\",\"type\":\"T\",\"libelle\":\"Service\",\"deb\":\"06:20\",\"fin\":\"18:30\",\"enService\":false,\"tteMin\":0,\"ampMin\":0,\"pauseMin\":0}," +
        "\"prochain\":{\"date\":\"2026-12-20\",\"libelle\":\"Service\",\"deb\":\"07:00\",\"fin\":\"19:00\"},$sem,$quat}]"
    private val demarre = com.mesheures.app.programmation.ProgrammationPlan.parse("2026-12-19|${t("2026-12-19T06:20:00")}|${t("2026-12-19T18:30:00")}|demarre|Service")

    @Test fun avantLaCorrectionLaLigneEtaitGriseSansBarresNiStatut() {
        val o = ResumeLigne.json(WidgetModele.construire("$base}", t("2026-12-19T06:25:00"), z, demarre), "g")
        assertEquals("En service depuis 6h20", o.getString("principal"))
        assertEquals("gris", o.getString("ton")); assertEquals("", o.getString("statut")); assertEquals(0, o.getJSONArray("barres").length())
    }

    @Test fun ligneDuJourPrepareeBarresEtStatutDuLendemain() {
        val o = ResumeLigne.json(WidgetModele.construire("$base$avance}", t("2026-12-19T06:25:00"), z, demarre), "g")
        assertEquals("En service depuis 6h20", o.getString("principal"))
        assertEquals("Demain · 7h00 → 19h00", o.getString("statut"))
        val b = o.getJSONArray("barres")
        assertEquals(2, b.length())
        assertEquals("Sem.", b.getJSONObject(0).getString("libelle")); assertEquals(84, b.getJSONObject(0).getInt("pourcent"))
        assertEquals("Quat.", b.getJSONObject(1).getString("libelle")); assertEquals(95, b.getJSONObject(1).getInt("pourcent"))
        assertEquals("orange", o.getString("ton"))
        assertEquals(1, o.getInt("version"))
    }

    @Test fun avantLeServiceLaJourneePrevueEstPubliee() {
        val o = ResumeLigne.json(WidgetModele.construire("$base$avance}", t("2026-12-19T05:30:00"), z, emptyList()), "g")
        assertEquals("Service · 6h20 → 18h30", o.getString("principal"))
        assertEquals(2, o.getJSONArray("barres").length())
    }
}
