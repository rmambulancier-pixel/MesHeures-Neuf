package com.mesheures.app.pdf

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PdfReglesTest {
    @Test fun nomsAcceptes() {
        assertTrue(PdfRegles.nomValide("Semaine 50 2026.pdf"))
        assertTrue(PdfRegles.nomValide("Semaine 1 2027.pdf"))
        assertTrue(PdfRegles.nomValide("Semaine 53 2026.pdf"))
    }

    @Test fun nomsRefuses() {
        for (n in listOf(null, "", "Semaine 0 2026.pdf", "Semaine 54 2026.pdf", "Semaine 50 2026.PDF", "../Semaine 50 2026.pdf",
            "Semaine 50 2026.pdf/..", "Semaine 50 26.pdf", "MesHeures-Document.pdf", "Semaine 05 2026.pdf"))
            assertFalse(n.toString(), PdfRegles.nomValide(n))
    }

    @Test fun pageA4Paysage() {
        assertEquals("amplitude semaine", PdfRegles.DOSSIER)
        val d = 390f / 160f                                   // densité du Pixel 10 Pro XL
        val l = Math.round(1123 * d); val h = Math.round(794 * d)
        val s = PdfRegles.echelle(l, h)
        assertTrue(l * s <= 842.01f && h * s <= 595.01f)       // tient sur la page
        assertTrue(l * s >= 841f)                              // et occupe toute la largeur
        val s2 = PdfRegles.echelle(l, h * 2)                   // page deux fois plus haute : réduite pour tenir
        assertEquals(595f, h * 2 * s2, 0.5f)
    }
}
