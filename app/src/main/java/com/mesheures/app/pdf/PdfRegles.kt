package com.mesheures.app.pdf

import kotlin.math.min

/** V39.3.2 : règles de la feuille de route en PDF, sans Android (testées sur la JVM). */
object PdfRegles {
    const val DOSSIER = "amplitude semaine"
    const val PAGE_L = 842         // A4 paysage en points PDF
    const val PAGE_H = 595
    /** « Semaine 1 2026.pdf » à « Semaine 53 2026.pdf » : rien d'autre ne peut être écrit dans Téléchargements. */
    private val NOM = Regex("^Semaine ([1-9]|[1-4][0-9]|5[0-3]) (20[0-9]{2})\\.pdf$")

    fun nomValide(nom: String?): Boolean = nom != null && NOM.matches(nom)

    /** Échelle qui fait tenir une image l × h (pixels) sur la page, proportions gardées. */
    fun echelle(l: Int, h: Int): Float = min(PAGE_L.toFloat() / l, PAGE_H.toFloat() / h)
}
