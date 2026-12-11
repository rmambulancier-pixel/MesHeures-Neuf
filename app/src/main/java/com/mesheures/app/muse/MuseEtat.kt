package com.mesheures.app.muse

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * V39.3.0 : réglages et état de l'accès de Muse (même schéma que Coffre, MuseLien).
 * Le jeton de l'accès direct est chiffré par une clé du Keystore Android et n'est écrit nulle part ailleurs
 * (ni code, ni journal, ni export, ni sauvegarde).
 */
class MuseEtat(context: Context) {
    private val app = context.applicationContext
    private val p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var synchroActive: Boolean
        get() = p.getBoolean("synchro", false)
        set(v) = p.edit().putBoolean("synchro", v).apply()
    var serveurActif: Boolean
        get() = p.getBoolean("serveur", false)
        set(v) = p.edit().putBoolean("serveur", v).apply()
    var driveAutorise: Boolean
        get() = p.getBoolean("drive", false)
        set(v) = p.edit().putBoolean("drive", v).apply()
    /** Dernier envoi réussi de l'export complet vers Drive (ms). */
    var dernierEnvoi: Long
        get() = p.getLong("dernier_envoi", 0)
        set(v) = p.edit().putLong("dernier_envoi", v).apply()
    /** Export envoyé lors de ce dernier envoi (identifiant) : celui que Muse doit citer. */
    var dernierExportEnvoye: Long
        get() = p.getLong("dernier_export_envoye", 0)
        set(v) = p.edit().putLong("dernier_export_envoye", v).apply()

    fun ids() = MuseEnvoiDrive.Ids(p.getString("id_dossier", null), p.getString("id_export", null), p.getString("id_evenements", null), p.getString("id_maj", null))
    fun garder(ids: MuseEnvoiDrive.Ids) = p.edit().putString("id_dossier", ids.dossier).putString("id_export", ids.export)
        .putString("id_evenements", ids.evenements).putString("id_maj", ids.misesAJour).apply()

    fun noter(cle: String, ok: Boolean, texte: String) =
        p.edit().putLong("${cle}_le", System.currentTimeMillis()).putBoolean("${cle}_ok", ok).putString("${cle}_texte", texte).apply()

    private fun etat(cle: String): JSONObject = JSONObject().put("le", p.getLong("${cle}_le", 0))
        .put("ok", p.getBoolean("${cle}_ok", false)).put("texte", p.getString("${cle}_texte", "") ?: "")

    /** État lu par l'écran Réglages › Muse. Jamais le jeton. */
    fun json(adresse: String?, enAttente: Int): String = JSONObject()
        .put("drive", JSONObject().put("autorise", driveAutorise).put("dossier", MuseRegles.DOSSIER)
            .put("dossierId", p.getString("id_dossier", null) ?: JSONObject.NULL)
            .put("dernierEnvoi", dernierEnvoi).put("dernierExportEnvoye", dernierExportEnvoye))
        .put("synchro", etat("synchro").put("active", synchroActive))
        .put("serveur", etat("serveur").put("actif", serveurActif).put("adresse", adresse ?: JSONObject.NULL).put("port", MuseRegles.PORT)
            .put("jetonLisible", jetonLisible()))
        .put("client", etat("client"))
        .put("propositions", enAttente)
        .toString()

    /* ---------------- jeton ---------------- */

    fun jetonLisible(): Boolean { val s = p.getString("jeton", null) ?: return true; return ouvrir(s) != null }

    /**
     * Jeton de Muse. Créé au premier besoin ; s'il existe mais ne se déchiffre plus, renvoie "" (toute requête est alors
     * refusée et l'écran le signale) au lieu d'en créer un autre en silence, ce qui couperait Muse sans prévenir.
     */
    @Synchronized fun jeton(): String {
        val s = p.getString("jeton", null) ?: return nouveauJeton()
        return ouvrir(s) ?: ""
    }

    @Synchronized fun nouveauJeton(): String {
        val b = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val t = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        p.edit().putString("jeton", sceller(t)).apply()
        return t
    }

    private fun cle(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        return gen.generateKey()
    }

    private fun sceller(clair: String): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, cle()) }
        return Base64.encodeToString(c.iv + c.doFinal(clair.toByteArray()), Base64.NO_WRAP)
    }

    private fun ouvrir(s: String): String? = runCatching {
        val tout = Base64.decode(s, Base64.NO_WRAP)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, cle(), GCMParameterSpec(128, tout, 0, 12)) }
        String(c.doFinal(tout, 12, tout.size - 12))
    }.getOrNull()

    companion object {
        const val PREFS = "mesheures_muse"
        private const val ALIAS = "mesheures_muse"
        fun dossier(context: Context) = File(context.applicationContext.filesDir, "muse").apply { mkdirs() }
        fun fichierExport(context: Context) = File(dossier(context), MuseRegles.FICHIER_EXPORT)
        fun fichierEvenements(context: Context) = File(dossier(context), MuseRegles.FICHIER_EVENEMENTS)
        fun dossierPropositions(context: Context) = File(dossier(context), "propositions").apply { mkdirs() }

        /** Identifiant de l'instantané présent sur le téléphone (champ « export »), null s'il n'y en a pas. */
        fun exportActuel(context: Context): Long? = runCatching {
            val f = fichierExport(context); if (!f.isFile) null else JSONObject(f.readText()).optLong("export", 0).takeIf { it > 0 }
        }.getOrNull()
    }
}
