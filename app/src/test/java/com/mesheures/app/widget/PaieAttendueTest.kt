package com.mesheures.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** V40.2.0 : net attendu publié à MoneyPilot. Montants et dates inventés. */
class PaieAttendueTest {
    private val genere = "2026-12-22T11:00:00+01:00"

    @Test fun bulletinFaitFoiSinonEstimation() {
        val resume = """{"schema":"mesheures.widget.v378","paies":[
            {"debut":"2026-11-10","fin":"2026-12-07","totalCents":181234,"bulletinNetCents":null},
            {"debut":"2026-10-13","fin":"2026-11-09","totalCents":175000,"bulletinNetCents":176512}]}"""
        val o = PaieAttendue.json(resume, genere)
        assertEquals(1, o.getInt("version"))
        assertEquals(genere, o.getString("genere"))
        val r = o.getJSONArray("releves")
        assertEquals(2, r.length())
        assertEquals("2026-12-07", r.getJSONObject(0).getString("fin"))
        assertEquals(181234L, r.getJSONObject(0).getLong("netAttenduCents"))
        assertEquals("estimation", r.getJSONObject(0).getString("source"))
        assertEquals(176512L, r.getJSONObject(1).getLong("netAttenduCents"))
        assertEquals("bulletin", r.getJSONObject(1).getString("source"))
    }

    @Test fun rienDInventeQuandLeNetManque() {
        val resume = """{"paies":[{"debut":"2026-11-10","fin":"2026-12-07","totalCents":null,"bulletinNetCents":null},
            {"debut":"pas une date","fin":"2026-11-09","totalCents":1000}]}"""
        assertEquals(0, PaieAttendue.json(resume, genere).getJSONArray("releves").length())
    }

    @Test fun resumeAbsentOuIllisible() {
        assertEquals(0, PaieAttendue.json(null, genere).getJSONArray("releves").length())
        assertEquals(0, PaieAttendue.json("{pas du json", genere).getJSONArray("releves").length())
        assertEquals(0, PaieAttendue.json("""{"schema":"x"}""", genere).getJSONArray("releves").length())
    }

    @Test fun aucunEcartNiCreanceDansLeDocument() {
        val o = PaieAttendue.json("""{"paies":[{"debut":"2026-11-10","fin":"2026-12-07","totalCents":181234}]}""", genere).toString()
        assertFalse(o.contains("ecart") || o.contains("creance") || o.contains("brut"))
    }

    @Test fun cheminsParLecteur() {
        assertTrue(ResumeProvider.cheminAutorise("app.moneypilot", "paie"))
        assertFalse(ResumeProvider.cheminAutorise("app.moneypilot", "ligne"))
        assertTrue(ResumeProvider.cheminAutorise("fr.centre.app", "ligne"))
        assertFalse(ResumeProvider.cheminAutorise("fr.centre.app", "paie"))
        assertFalse(ResumeProvider.cheminAutorise("fr.vintedassistant.mobile", "paie"))
        assertFalse(ResumeProvider.cheminAutorise("com.exemple.intrus", "paie"))
        assertEquals("C83F229DDEF599144FF4DB1AE285BA8E0115216FDC8463EDDB970EB021AD0CC0", ResumeProvider.certificatAttendu("app.moneypilot"))
    }
}
