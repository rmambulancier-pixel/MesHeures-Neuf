package com.mesheures.app.widget

import org.junit.Assert.assertEquals
import org.junit.Test

/** Coffre#26 : ligne MesHeures du centre de commandement d'Étal, tirée du widget Service. Exemples inventés. */
class ResumeLigneTest {
    private fun vue(semaine: Int = 75, quatorzaine: Int = 74, perime: Boolean = false, depasse: Boolean = false) = WidgetModele.Vue().apply {
        principal = "Service · 7h00 → 19h00"
        prochain = "Prochain : Demain · Service · 7h00 → 19h00"
        semaineTotal = "36h00 / 48h00"; semainePourcent = semaine; semaineDepassee = depasse
        quatorzaineTotal = "52h00 / 70h00"; quatorzainePourcent = quatorzaine
        this.perime = perime
    }

    @Test fun serviceProchainSemaineEtQuatorzaine() {
        val o = ResumeLigne.json(vue(), "2026-12-17T07:00:00+01:00")
        assertEquals(1, o.getInt("version"))
        assertEquals("Service · 7h00 → 19h00", o.getString("principal"))
        assertEquals("Demain · 7h00 → 19h00", o.getString("statut"))
        val b = o.getJSONArray("barres")
        assertEquals(2, b.length())
        assertEquals("Sem.", b.getJSONObject(0).getString("libelle"))
        assertEquals("36h00 / 48h00", b.getJSONObject(0).getString("valeur"))
        assertEquals(75, b.getJSONObject(0).getInt("pourcent"))
        assertEquals("52h00 / 70h00", b.getJSONObject(1).getString("valeur"))
        assertEquals("normal", o.getString("ton"))
    }

    @Test fun plafondProcheOrangePlafondAtteintRouge() {
        assertEquals("orange", ResumeLigne.json(vue(semaine = 92), "x").getString("ton"))
        assertEquals("rouge", ResumeLigne.json(vue(quatorzaine = 100), "x").getString("ton"))
        assertEquals("rouge", ResumeLigne.json(vue(semaine = 100, depasse = true), "x").getJSONArray("barres").getJSONObject(0).getString("ton"))
    }

    @Test fun donneesDUnAutreJourGrisesSansChiffre() {
        val o = ResumeLigne.json(vue(perime = true), "x")
        assertEquals("gris", o.getString("ton"))
        assertEquals("", o.getString("statut"))
        assertEquals(0, o.getJSONArray("barres").length())
    }

    @Test fun semaineMasqueeSansBarre() {
        val o = ResumeLigne.json(vue(semaine = -1, quatorzaine = -1), "x")
        assertEquals(0, o.getJSONArray("barres").length())
    }
}
