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

    @Test fun centrePrevenuEnPlusDEtal() {
        val d = ResumeDiffusion.diffusions()
        assertEquals(2, d.size)
        assertEquals(listOf("fr.vintedassistant.mobile.action.CENTRE_REFRESH", "fr.vintedassistant.mobile"), d[0].toList())
        assertEquals(listOf("fr.centre.app.action.REFRESH", "fr.centre.app"), d[1].toList())
    }

    @Test fun lecteursAutorisesEtalEtCentreAvecLeurCertificat() {
        assertEquals("2D2CCBDE97AEA0B61FBAB26C09CAFAA6878E9581A0FD1F90FA58382C625517D2", ResumeProvider.certificatAttendu("fr.vintedassistant.mobile"))
        assertEquals("C67076FD165E1AE765CA0247A96CB2677C80CC564584C7105E153B48F1CADF49", ResumeProvider.certificatAttendu("fr.centre.app"))
        assertEquals(null, ResumeProvider.certificatAttendu("com.autre.app"))
        assertEquals(null, ResumeProvider.certificatAttendu(null))
        val o = ResumeProvider.octets(ResumeProvider.CENTRE_CERT_SHA256)
        assertEquals(32, o.size)
        assertEquals(0xC6.toByte(), o[0]); assertEquals(0x49.toByte(), o[31])
    }
}
