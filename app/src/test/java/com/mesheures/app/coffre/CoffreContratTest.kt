package com.mesheures.app.coffre

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** V40.4.0 : contrat d'échange avec Coffre 2.1.0. Données INVENTÉES. */
class CoffreContratTest {
    private val sha = "a".repeat(64)
    private val sha2 = "B".repeat(64)

    @Test fun agendaGardeCeQuiEstEcritEtRienDePlus() {
        val a = CoffreContrat.agenda("""{"version":1,"genere":"2026-12-23T07:00:00+01:00","rendezVous":[
            {"jour":"2027-01-11","nature":"Audience","heure":"09:00"},
            {"jour":"2027-01-12","nature":"Rendez-vous"},
            {"jour":"2027-01-13","nature":"Audience","heure":"9h"},
            {"jour":"2027-13-01","nature":"Audience"},
            {"jour":"2027-01-14"},
            {"nature":"Audience"}]}""")!!
        val r = a.getJSONArray("rendezVous")
        assertEquals(3, r.length())
        assertEquals("09:00", r.getJSONObject(0).getString("heure"))
        assertFalse("heure absente : jamais devinée", r.getJSONObject(1).has("heure"))
        assertFalse("heure mal écrite : écartée, pas corrigée", r.getJSONObject(2).has("heure"))
        assertEquals("2026-12-23T07:00:00+01:00", a.getString("genere"))
    }

    @Test fun versionInconnueOuJsonIllisibleRefuses() {
        assertNull(CoffreContrat.agenda("""{"version":2,"rendezVous":[]}"""))
        assertNull(CoffreContrat.documents("pas du json"))
        assertNull(CoffreContrat.documents(null))
    }

    @Test fun documentsFiltresEtPeriodeJamaisDevinee() {
        val d = CoffreContrat.documents("""{"version":1,"genere":"x","documents":[
            {"genre":"bulletin","mime":"application/pdf","taille":48211,"sha256":"$sha2","uri":"content://fr.coffre.app.echange/document/12","debut":"2026-11-01","fin":"2026-11-30","emetteur":"Employeur fictif"},
            {"genre":"romi","mime":"application/pdf","taille":1000,"sha256":"${"c".repeat(64)}","uri":"content://fr.coffre.app.echange/document/13","debut":"2026-11-01"},
            {"genre":"planning","mime":"image/jpeg","taille":2000,"sha256":"${"d".repeat(64)}","uri":"content://fr.coffre.app.echange/document/14","debut":"2026-12-31","fin":"2026-12-01"},
            {"genre":"releve","mime":"application/pdf","taille":10,"sha256":"$sha","uri":"content://fr.coffre.app.echange/document/15"},
            {"genre":"bulletin","mime":"application/pdf","taille":10,"sha256":"$sha","uri":"content://autre.app/document/16"},
            {"genre":"bulletin","mime":"text/html","taille":10,"sha256":"$sha","uri":"content://fr.coffre.app.echange/document/17"},
            {"genre":"bulletin","mime":"application/pdf","taille":0,"sha256":"$sha","uri":"content://fr.coffre.app.echange/document/18"},
            {"genre":"bulletin","mime":"application/pdf","taille":10,"sha256":"123","uri":"content://fr.coffre.app.echange/document/19"},
            {"genre":"bulletin","mime":"application/pdf","taille":99,"sha256":"${sha2.lowercase()}","uri":"content://fr.coffre.app.echange/document/20"}]}""")!!
        val l = d.getJSONArray("documents")
        assertEquals("genre MoneyPilot, autre fournisseur, type, taille, empreinte invalides et doublon écartés", 3, l.length())
        val b = l.getJSONObject(0)
        assertEquals(sha2.lowercase(), b.getString("sha256"))
        assertEquals("2026-11-30", b.getString("fin"))
        assertFalse("champ hors contrat MesHeures non repris", b.has("emetteur"))
        assertFalse("période incomplète : non écrite de façon sûre", l.getJSONObject(1).has("debut"))
        assertFalse("période à l'envers : écartée", l.getJSONObject(2).has("debut"))
    }

    @Test fun adressesEtEmpreintes() {
        assertTrue(CoffreContrat.uriDocumentValide("content://fr.coffre.app.echange/document/12"))
        assertFalse(CoffreContrat.uriDocumentValide("content://fr.coffre.app.echange/document/../agenda"))
        assertFalse(CoffreContrat.uriDocumentValide("content://fr.coffre.app.echange.faux/document/12"))
        assertTrue(CoffreContrat.memeEmpreinte(sha2, sha2.lowercase()))
        assertFalse(CoffreContrat.memeEmpreinte(sha, sha2))
        assertEquals("00ff10", CoffreContrat.hex(byteArrayOf(0, -1, 16)))
        assertEquals("content://fr.coffre.app.echange/agenda", CoffreContrat.uriTable("agenda"))
    }

    @Test fun lienCoupeDitSimplement() {
        assertEquals("Le lien avec Coffre est coupé.", CoffreContrat.messageCoupe(null))
        assertEquals("Le lien avec Coffre est coupé (lien désactivé pour MesHeures).", CoffreContrat.messageCoupe("lien désactivé pour MesHeures"))
    }

    @Test fun certificatDeCoffre() {
        assertEquals(64, CoffreContrat.CERT_SHA256.length)
        assertEquals("2C43DE4BA441EBEF96C6F1A0510B83CB6B49C9B6E06A696D179991DB99402A9F", CoffreContrat.CERT_SHA256)
    }
}
