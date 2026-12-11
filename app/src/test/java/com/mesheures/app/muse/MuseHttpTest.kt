package com.mesheures.app.muse

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress

class MuseHttpTest {
    private fun req(s: String) = MuseHttp.read(ByteArrayInputStream(s.toByteArray()))

    @Test fun lectureRequete() {
        val r = req("POST /mises-a-jour?apercu=1&x=a%20b HTTP/1.1\r\nHost: t\r\nAuthorization: Bearer abc\r\nContent-Length: 4\r\n\r\n{}{}")
        assertEquals("POST", r.method); assertEquals("/mises-a-jour", r.path)
        assertEquals("1", r.query["apercu"]); assertEquals("a b", r.query["x"]); assertEquals("{}{}", r.body)
    }

    @Test(expected = MuseHttp.BadRequest::class) fun corpsTropLong() {
        req("POST / HTTP/1.1\r\nContent-Length: ${MuseHttp.MAX_BODY + 1}\r\n\r\n")
    }

    @Test fun jeton() {
        val r = req("GET /etat HTTP/1.1\r\nAuthorization: Bearer secret-1\r\n\r\n")
        assertTrue(MuseHttp.authorized(r, "secret-1"))
        assertFalse(MuseHttp.authorized(r, "secret-2"))
        assertFalse("jeton illisible sur le téléphone : tout refuser", MuseHttp.authorized(r, ""))
        assertFalse(MuseHttp.authorized(req("GET /etat HTTP/1.1\r\n\r\n"), "secret-1"))
        assertFalse(MuseHttp.authorized(req("GET /etat HTTP/1.1\r\nAuthorization: Bearer \r\n\r\n"), ""))
    }

    @Test fun limiteDesEssais() {
        val t = MuseHttp.Throttle(5, 60_000)
        repeat(5) { assertFalse(t.blocked("100.66.105.9", 1000L + it)); t.fail("100.66.105.9", 1000L + it) }
        assertTrue(t.blocked("100.66.105.9", 2000))
        assertFalse("autre adresse non bloquée", t.blocked("100.66.105.10", 2000))
        assertFalse("débloqué après une minute", t.blocked("100.66.105.9", 70_000))
    }

    @Test fun adressesTailscale() {
        assertTrue(MuseHttp.estTailnet(InetAddress.getByName("100.120.214.90")))  // Pixel 10 Pro XL
        assertTrue(MuseHttp.estTailnet(InetAddress.getByName("100.66.105.9")))    // Muse
        assertFalse(MuseHttp.estTailnet(InetAddress.getByName("192.168.1.20")))
        assertFalse(MuseHttp.estTailnet(InetAddress.getByName("100.128.0.1")))
        assertFalse(MuseHttp.estTailnet(InetAddress.getByName("127.0.0.1")))
        assertTrue(MuseHttp.estTailnet(InetAddress.getByName("fd7a:115c:a1e0::1")))
        assertNull(MuseHttp.tailscaleAddress(listOf(byteArrayOf(10, 0, 0, 1))))
    }

    @Test fun ecritureReponse() {
        val o = ByteArrayOutputStream()
        MuseHttp.write(o, MuseHttp.Response(409, "{\"a\":\"é\"}"))
        val s = o.toString("UTF-8")
        assertTrue(s.startsWith("HTTP/1.1 409 Conflict\r\n"))
        assertTrue(s.contains("Content-Length: 10\r\n"))
        assertTrue(s.contains("Cache-Control: no-store"))
        assertTrue(s.endsWith("{\"a\":\"é\"}"))
    }
}
