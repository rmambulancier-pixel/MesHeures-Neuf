package com.mesheures.app.pdf

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import java.io.ByteArrayOutputStream
import kotlin.math.roundToInt

/**
 * V39.3.2 : feuille de route hebdomadaire enregistrée sans passer par l'impression Android :
 * Téléchargements › amplitude semaine › « Semaine 50 2026.pdf ».
 *
 * Rendu : la page HTML de la feuille (A4 paysage) est dessinée par une WebView hors écran dans une image, puis placée
 * sur une page PDF A4 paysage (842 × 595 pt). On vérifie que l'image n'est pas blanche avant d'enregistrer.
 * Enregistrement : MediaStore (Android 10 et plus), sans permission ; un fichier du même nom créé par MesHeures est
 * remplacé (un fichier du même nom créé par une autre application est conservé : Android ajoute « (1) »).
 */
object PdfSemaine {
    const val DOSSIER = PdfRegles.DOSSIER
    const val LARGEUR_CSS = 1123   // A4 paysage à 96 ppp (297 mm)
    const val HAUTEUR_CSS = 794    // 210 mm
    const val PAGE_L = PdfRegles.PAGE_L
    const val PAGE_H = PdfRegles.PAGE_H

    fun nomValide(nom: String?): Boolean = PdfRegles.nomValide(nom)
    fun cheminRelatif(): String = Environment.DIRECTORY_DOWNLOADS + "/" + DOSSIER + "/"
    fun echelle(l: Int, h: Int): Float = PdfRegles.echelle(l, h)

    /** Vrai si l'image contient autre chose que du blanc (au moins 0,2 % des points échantillonnés). */
    fun nonVide(b: Bitmap): Boolean {
        var n = 0; var total = 0
        val pasX = maxOf(1, b.width / 200); val pasY = maxOf(1, b.height / 200)
        var y = 0
        while (y < b.height) { var x = 0; while (x < b.width) { total++; val c = b.getPixel(x, y)
            if (Color.red(c) < 200 || Color.green(c) < 200 || Color.blue(c) < 200) n++; x += pasX }; y += pasY }
        return total > 0 && n * 500 >= total
    }

    fun interface Fin { fun fin(ok: Boolean, texte: String) }

    /** Rendu puis enregistrement ; [fin] est appelé une seule fois, sur le fil principal. */
    @JvmStatic fun enregistrer(a: Activity, html: String, nom: String, fin: Fin) {
        if (!nomValide(nom)) { fin.fin(false, "Nom de fichier refusé."); return }
        if (Build.VERSION.SDK_INT < 29) { fin.fin(false, "Android 10 ou plus est nécessaire pour enregistrer directement."); return }
        val d = a.resources.displayMetrics.density
        val l = (LARGEUR_CSS * d).roundToInt()
        var h = (HAUTEUR_CSS * d).roundToInt()
        val racine = a.window.decorView as ViewGroup
        val wv = WebView(a)
        wv.settings.javaScriptEnabled = false
        wv.settings.textZoom = 100                      // la taille de police du téléphone ne déforme pas la feuille
        wv.setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        wv.setBackgroundColor(Color.WHITE)
        wv.translationX = -(l * 3f)                     // attachée (pour que le moteur la rende) mais hors écran
        racine.addView(wv, FrameLayout.LayoutParams(l, h))
        var fini = false
        fun terminer(ok: Boolean, texte: String) {
            if (fini) return
            fini = true
            runCatching { racine.removeView(wv) }
            runCatching { wv.destroy() }
            fin.fin(ok, texte)
        }
        wv.webViewClient = object : WebViewClient() {
            override fun onRenderProcessGone(v: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                terminer(false, "moteur d'affichage arrêté (utilise « Imprimer »)"); return true
            }
            override fun onPageFinished(v: WebView, url: String?) {
                v.postDelayed({
                    // page plus haute que A4 : on agrandit la vue puis on réduit l'image pour la faire tenir sur une page
                    val besoin = (v.contentHeight * d).roundToInt()
                    if (besoin > h) { h = besoin; v.layoutParams = FrameLayout.LayoutParams(l, h); v.requestLayout() }
                    v.postDelayed({
                        try {
                            val img = Bitmap.createBitmap(l, h, Bitmap.Config.ARGB_8888)
                            img.eraseColor(Color.WHITE)
                            v.draw(Canvas(img))
                            if (!nonVide(img)) { img.recycle(); terminer(false, "rendu vide (utilise « Imprimer »)"); return@postDelayed }
                            val octets = pdf(img)
                            img.recycle()
                            ecrire(a, nom, octets)
                            terminer(true, cheminRelatif() + nom)
                        } catch (e: Exception) {
                            com.mesheures.app.diagnostic.Journal.e("MesHeuresPdf", "enregistrer", e)
                            terminer(false, e.message ?: e.javaClass.simpleName)
                        }
                    }, 350)
                }, 500)
            }
        }
        wv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
        racine.postDelayed({ terminer(false, "délai dépassé") }, 20_000)
    }

    private fun pdf(img: Bitmap): ByteArray {
        val doc = PdfDocument()
        try {
            val page = doc.startPage(PdfDocument.PageInfo.Builder(PAGE_L, PAGE_H, 1).create())
            val s = echelle(img.width, img.height)
            page.canvas.drawColor(Color.WHITE)
            page.canvas.save()
            page.canvas.scale(s, s)
            page.canvas.drawBitmap(img, 0f, 0f, Paint(Paint.FILTER_BITMAP_FLAG))
            page.canvas.restore()
            doc.finishPage(page)
            return ByteArrayOutputStream().also { doc.writeTo(it) }.toByteArray()
        } finally { doc.close() }
    }

    /** Téléchargements › amplitude semaine › nom ; remplace le fichier du même nom créé par MesHeures. */
    fun ecrire(c: Context, nom: String, octets: ByteArray): Uri {
        val cr = c.contentResolver
        val coll = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val chemin = cheminRelatif()
        val existant = cr.query(coll, arrayOf(MediaStore.MediaColumns._ID),
            "${MediaStore.MediaColumns.DISPLAY_NAME}=? AND ${MediaStore.MediaColumns.RELATIVE_PATH}=?", arrayOf(nom, chemin), null)
            ?.use { if (it.moveToFirst()) ContentUris.withAppendedId(coll, it.getLong(0)) else null }
        val uri = existant ?: cr.insert(coll, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, nom)
            put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
            put(MediaStore.MediaColumns.RELATIVE_PATH, chemin)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }) ?: throw IllegalStateException("Téléchargements inaccessible")
        (cr.openOutputStream(uri, "wt") ?: throw IllegalStateException("écriture impossible")).use { it.write(octets) }
        if (existant == null) cr.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        return uri
    }
}
