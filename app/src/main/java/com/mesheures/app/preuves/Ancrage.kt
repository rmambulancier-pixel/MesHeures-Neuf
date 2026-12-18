package com.mesheures.app.preuves

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.mesheures.app.muse.AutorisationDriveException
import com.mesheures.app.muse.DriveClient
import com.mesheures.app.muse.MuseDriveAuth
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * V40 · E1 : partie Android de l'ancrage (WorkManager, autorisation Google, état). Règles et dépôt : AncrageRegles.kt.
 */

/** Dépôt en arrière-plan (réseau requis, nouvel essai si hors ligne) ; état gardé pour la carte « Coffre de preuves ». */
class AncrageWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val c = applicationContext
        val contenu = AncrageRegles.contenu(inputData.getString(CONTENU)) ?: return Result.failure()
        val creeLe = JSONObject(String(contenu, Charsets.UTF_8)).getString("creeLe")
        val p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val jeton = MuseDriveAuth.jetonSilencieux(c)
        if (jeton == null) {
            p.edit().putString("erreur", "Google Drive à connecter (Réglages › Muse › Exporter vers Drive).").apply()
            return Result.failure()
        }
        return try {
            val r = AncrageDrive.deposer(DriveClient({ jeton }), p.getString("dossier", null), AncrageRegles.nom(creeLe), contenu)
            p.edit().putString("dossier", r.dossier).putString("fichier", r.nom).putLong("dernier", System.currentTimeMillis()).remove("erreur").apply()
            Result.success()
        } catch (x: AutorisationDriveException) {
            p.edit().putString("erreur", x.message ?: "Accès Drive refusé.").apply(); Result.failure()
        } catch (x: Exception) {
            p.edit().putString("erreur", "Drive injoignable : nouvel essai automatique.").apply()
            if (runAttemptCount < 8) Result.retry() else Result.failure()
        }
    }

    companion object {
        const val CONTENU = "contenu"
        const val PREFS = "mh_preuves_ancrage"
    }
}

/** Point d'entrée du pont JavaScript (LegacyWebViewActivity). */
object Ancrage {
    /** « ok » si le dépôt est programmé, « refus:… » sinon (contenu non conforme : rien n'est envoyé). */
    @JvmStatic
    fun planifier(context: Context, json: String?): String {
        val contenu = AncrageRegles.contenu(json) ?: return "refus:contenu non conforme (empreinte seule)"
        val req = OneTimeWorkRequest.Builder(AncrageWorker::class.java)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(Data.Builder().putString(AncrageWorker.CONTENU, String(contenu, Charsets.UTF_8)).build())
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork("mesheures-preuves-ancrage", ExistingWorkPolicy.APPEND_OR_REPLACE, req)
        return "ok"
    }

    /** {"dernier": ISO ou null, "fichier", "erreur"} pour la carte. */
    @JvmStatic
    fun etat(context: Context): String {
        val p = context.getSharedPreferences(AncrageWorker.PREFS, Context.MODE_PRIVATE)
        val d = p.getLong("dernier", 0L)
        return JSONObject()
            .put("dernier", if (d > 0) java.time.Instant.ofEpochMilli(d).toString() else JSONObject.NULL)
            .put("fichier", p.getString("fichier", null) ?: JSONObject.NULL)
            .put("erreur", p.getString("erreur", null) ?: JSONObject.NULL).toString()
    }
}
