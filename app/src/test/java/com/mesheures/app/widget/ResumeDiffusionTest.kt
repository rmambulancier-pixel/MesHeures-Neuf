package com.mesheures.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Fraîcheur du centre de commandement d'Étal : MesHeures prévient Étal à chaque changement de la ligne publiée. Exemples inventés. */
class ResumeDiffusionTest {
    private fun vue(principal: String = "En service depuis 9h30", semaine: Int = 75, perime: Boolean = false) = WidgetModele.Vue().apply {
        this.principal = principal
        prochain = "Prochain : Demain · Service · 7h00 → 19h00"
        semaineTotal = "36h00 / 48h00"; semainePourcent = semaine
        quatorzaineTotal = "52h00 / 70h00"; quatorzainePourcent = 74
        this.perime = perime
    }
    private fun sig(v: WidgetModele.Vue, genere: String = "2026-12-18T18:00:00+01:00") = ResumeDiffusion.signature(ResumeLigne.json(v, genere))

    @Test fun lHorodatageSeulNEstPasUnChangement() {
        val a = sig(vue(), "2026-12-18T18:00:00+01:00")
        val b = sig(vue(), "2026-12-18T18:01:00+01:00")
        assertEquals(a, b)
        assertFalse(ResumeDiffusion.aSignaler(a, b))
    }

    @Test fun finDeServiceNouvelleSaisieEtEstimationSontSignalees() {
        val enService = sig(vue())
        assertTrue("fin de service", ResumeDiffusion.aSignaler(enService, sig(vue(principal = "Service · 9h30 → 18h30"))))
        assertTrue("semaine qui avance", ResumeDiffusion.aSignaler(enService, sig(vue(semaine = 76))))
        assertTrue("journée d'un autre jour", ResumeDiffusion.aSignaler(enService, sig(vue(perime = true))))
    }

    @Test fun premiereLigneEtLigneIllisibleSontSignalees() {
        assertTrue(ResumeDiffusion.aSignaler(null, sig(vue())))
        assertTrue(ResumeDiffusion.aSignaler(sig(vue()), ResumeDiffusion.ILLISIBLE))
        assertFalse(ResumeDiffusion.aSignaler(ResumeDiffusion.ILLISIBLE, ResumeDiffusion.ILLISIBLE))
    }

    @Test fun diffusionAdresseeAuSeulPaquetDEtal() {
        assertEquals("fr.vintedassistant.mobile.action.CENTRE_REFRESH", ResumeDiffusion.ACTION)
        assertEquals("fr.vintedassistant.mobile", ResumeProvider.ETAL_PAQUET)
    }
}
