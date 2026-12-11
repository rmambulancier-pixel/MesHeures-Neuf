package com.mesheures.app.muse

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.net.SocketTimeoutException
import java.util.concurrent.Executors

/**
 * V39.3.0 : accès direct de Muse par Tailscale, même montage que Coffre (port 8766) et Étal (8765) : port 8767.
 *
 * - N'écoute que sur l'adresse Tailscale du téléphone (VPN, 100.64.0.0/10), jamais sur une autre interface ni sur
 *   internet ; une connexion venant d'une adresse hors Tailscale est fermée sans réponse (notée 403).
 * - Jeton obligatoire (Authorization: Bearer), 5 jetons faux par minute et par adresse puis 429 ; chaque accès est noté.
 * - Lecture : l'instantané calculé par l'application (aucun calcul ici). Écriture : POST /mises-a-jour garde la proposition
 *   en attente ; rien n'est appliqué sans aperçu et confirmation sur le téléphone.
 * - Ne tourne que pendant que l'application tourne (aucun service de premier plan). Si Tailscale se coupe, le serveur
 *   attend et repart seul au retour du réseau.
 */
class MuseServeur private constructor(private val app: Context) {
    private val etat = MuseEtat(app)
    private val journal = File(MuseEtat.dossier(app), "acces.jsonl")
    private val limite = MuseHttp.Throttle()
    @Volatile private var socket: ServerSocket? = null
    @Volatile private var actif = false
    @Volatile private var generation = 0
    private val pool = Executors.newFixedThreadPool(2)

    /** Démarre ou arrête selon le réglage. */
    fun appliquer() { if (etat.serveurActif) demarrer() else arreter() }

    @Synchronized fun demarrer() {
        if (actif) return
        actif = true
        val g = ++generation
        Thread({ tourner(g) }, "muse-serveur").apply { isDaemon = true; start() }
    }

    @Synchronized fun arreter() {
        val etait = actif
        actif = false
        generation++
        runCatching { socket?.close() }
        if (etait) etat.noter("serveur", false, "Arrêté.")
    }

    private fun tourner(g: Int) {
        var attenteNotee = false
        while (actif && g == generation) {
            val adresse = tailscale()
            if (adresse == null) {
                if (!attenteNotee) etat.noter("serveur", false, "En attente de Tailscale (pas d'adresse 100.x sur ce téléphone).")
                attenteNotee = true; dormir(15_000); continue
            }
            attenteNotee = false
            try {
                ServerSocket(MuseRegles.PORT, 8, adresse).use { s ->
                    socket = s
                    etat.noter("serveur", true, "À l'écoute sur http://${adresse.hostAddress}:${MuseRegles.PORT}")
                    s.soTimeout = 30_000
                    while (actif && g == generation) {
                        val client = try { s.accept() } catch (e: SocketTimeoutException) { if (tailscale() != adresse) break else continue }
                        if (!MuseHttp.estTailnet(client.inetAddress)) {
                            noter(System.currentTimeMillis(), client.inetAddress?.hostAddress.orEmpty(), "?", "hors Tailscale", 403)
                            runCatching { client.close() }; continue
                        }
                        pool.execute { servir(client) }
                    }
                }
            } catch (e: SocketException) {
                if (actif && g == generation) { etat.noter("serveur", false, "Coupure (${e.message}) : nouvel essai dans 15 s."); dormir(15_000) }
            } catch (e: Exception) {
                if (actif && g == generation) { etat.noter("serveur", false, "Erreur (${e.javaClass.simpleName}) : nouvel essai dans 15 s."); dormir(15_000) }
            }
        }
    }

    private fun dormir(ms: Long) = try { Thread.sleep(ms) } catch (e: InterruptedException) { }

    /** Adresse Tailscale prise sur le VPN (ou une interface tun*) : jamais une adresse 100.x d'un opérateur mobile. */
    @Suppress("DEPRECATION")
    private fun tailscale(): InetAddress? {
        val cm = app.getSystemService(ConnectivityManager::class.java)
        runCatching {
            cm?.allNetworks?.forEach { n ->
                if (cm.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) != true) return@forEach
                cm.getLinkProperties(n)?.linkAddresses?.map { it.address }
                    ?.firstOrNull { it.address.size == 4 && MuseHttp.estTailnet(it) }?.let { return it }
            }
        }
        return runCatching {
            NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && it.name.startsWith("tun") }
                .flatMap { it.inetAddresses.toList() }.firstOrNull { it.address.size == 4 && MuseHttp.estTailnet(it) }
        }.getOrNull()
    }

    fun adresse(): String? = if (etat.serveurActif) tailscale()?.hostAddress else null

    private fun servir(client: Socket) {
        val ip = client.inetAddress?.hostAddress.orEmpty()
        val le = System.currentTimeMillis()
        client.use { s ->
            s.soTimeout = 15_000
            val r = try {
                val req = MuseHttp.read(s.getInputStream())
                when {
                    limite.blocked(ip, le) -> MuseHttp.error(429, "Trop d'essais de jeton : réessaie dans une minute.")
                    !MuseHttp.authorized(req, etat.jeton()) -> {
                        limite.fail(ip, le); etat.noter("client", false, "Jeton refusé depuis $ip")
                        MuseHttp.error(401, "Jeton manquant ou faux.")
                    }
                    else -> router(req, ip).also { etat.noter("client", it.code < 400, "${req.method} ${req.path} → ${it.code} depuis $ip") }
                }.also { noter(le, ip, req.method, req.path, it.code) }
            } catch (e: MuseHttp.BadRequest) {
                noter(le, ip, "?", "?", e.code); MuseHttp.error(e.code, e.message ?: "Requête illisible")
            } catch (e: Exception) {
                noter(le, ip, "?", "?", 500); MuseHttp.error(500, e.javaClass.simpleName)
            }
            runCatching { MuseHttp.write(s.getOutputStream(), r) }
        }
    }

    private fun router(req: MuseHttp.Request, ip: String): MuseHttp.Response {
        val chemin = req.path.trimEnd('/')
        if (req.method == "GET") {
            val export = lireJson(MuseEtat.fichierExport(app))
            val evts = lireJson(MuseEtat.fichierEvenements(app))
            return MuseRegles.lire(chemin, req.query, export, evts, propositionsResume(app), version(app))
                ?: MuseHttp.error(if (chemin == "/mises-a-jour") 405 else 404, if (chemin == "/mises-a-jour") "Méthode non permise." else "Adresse inconnue.")
        }
        if (req.method == "POST" && chemin == "/mises-a-jour") {
            val c = MuseRegles.controler(req.body, MuseEtat.exportActuel(app))
            if (!c.accepte) return MuseHttp.Response(c.code, JSONObject().put("erreur", "Rien n'est gardé.")
                .put("problemes", JSONArray(c.problemes)).toString())
            if (req.query["apercu"] == "1") return MuseHttp.Response(200, JSONObject().put("apercu", true)
                .put("modifications", c.modifications).put("etat", "Forme correcte. Le téléphone refera le contrôle complet à l'aperçu.").toString())
            val id = garderProposition(app, req.body, ip)
            avertir(app, c.modifications)
            return MuseHttp.Response(202, JSONObject().put("id", id).put("modifications", c.modifications)
                .put("etat", "En attente d'aperçu et de confirmation sur le téléphone.").toString())
        }
        return if (chemin in MuseRegles.LECTURE || chemin == "/mises-a-jour") MuseHttp.error(405, "Méthode non permise.") else MuseHttp.error(404, "Adresse inconnue.")
    }

    private fun noter(le: Long, ip: String, m: String, chemin: String, code: Int) = synchronized(journal) {
        runCatching {
            journal.appendText(JSONObject().put("le", le).put("ip", ip).put("methode", m).put("chemin", chemin).put("code", code).toString() + "\n")
            if (journal.length() > 256 * 1024) journal.writeText(journal.readLines().takeLast(1000).joinToString("\n", postfix = "\n"))
        }
    }

    fun journalAcces(n: Int = 30): String = synchronized(journal) {
        JSONArray(if (!journal.exists()) emptyList() else journal.readLines().takeLast(n).reversed().mapNotNull { runCatching { JSONObject(it) }.getOrNull() }).toString()
    }

    companion object {
        @Volatile private var instance: MuseServeur? = null
        @JvmStatic fun get(context: Context): MuseServeur = instance ?: synchronized(this) { instance ?: MuseServeur(context.applicationContext).also { instance = it } }

        private fun lireJson(f: File): JSONObject? = runCatching { if (f.isFile) JSONObject(f.readText()) else null }.getOrNull()
        private fun version(c: Context): String = runCatching { c.packageManager.getPackageInfo(c.packageName, 0).versionName }.getOrNull() ?: "?"

        /* ---------------- propositions en attente (accès direct) ---------------- */
        private val ID = Regex("^[0-9]{13}-[0-9a-f]{8}$")

        fun garderProposition(c: Context, corps: String, ip: String): String {
            val id = System.currentTimeMillis().toString() + "-" + java.util.UUID.randomUUID().toString().substring(0, 8)
            File(MuseEtat.dossierPropositions(c), "$id.json").writeText(JSONObject().put("id", id).put("recueLe", System.currentTimeMillis())
                .put("source", "Muse ($ip)").put("corps", corps).toString())
            return id
        }

        fun propositions(c: Context): JSONArray = JSONArray(
            (MuseEtat.dossierPropositions(c).listFiles { f -> f.name.endsWith(".json") } ?: emptyArray()).sortedBy { it.name }
                .mapNotNull { runCatching { JSONObject(it.readText()) }.getOrNull() })

        fun propositionsResume(c: Context): JSONArray {
            val a = propositions(c); val o = JSONArray()
            for (i in 0 until a.length()) a.optJSONObject(i)?.let { o.put(JSONObject().put("id", it.opt("id")).put("recueLe", it.opt("recueLe"))) }
            return o
        }

        fun retirerProposition(c: Context, id: String): Boolean =
            ID.matches(id) && File(MuseEtat.dossierPropositions(c), "$id.json").let { it.isFile && it.delete() }

        private fun avertir(c: Context, n: Int) {
            runCatching {
                val nm = c.getSystemService(NotificationManager::class.java)
                nm.createNotificationChannel(NotificationChannel(CANAL, "Propositions de Muse", NotificationManager.IMPORTANCE_DEFAULT))
                val intent = Intent(c, com.mesheures.app.MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                val pi = PendingIntent.getActivity(c, 4801, intent, PendingIntent.FLAG_IMMUTABLE)
                val notif = android.app.Notification.Builder(c, CANAL)
                    .setSmallIcon(com.mesheures.app.R.drawable.ic_programmation)
                    .setContentTitle("Muse propose des modifications")
                    .setContentText("$n modification(s) à vérifier dans MesHeures.")
                    .setVisibility(android.app.Notification.VISIBILITY_PRIVATE)
                    .setContentIntent(pi).setAutoCancel(true).build()
                nm.notify(4801, notif)
            }
        }
        private const val CANAL = "muse"
    }
}
