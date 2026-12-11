package com.mesheures.app.muse

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Tasks
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * V39.3.0 : autorisation Google Drive par les services Google Play (aucun mot de passe ni identifiant dans l'application :
 * Google reconnaît MesHeures par son nom de paquet et sa signature). Portée unique : drive.file (fichiers créés par
 * MesHeures seulement).
 */
object MuseDriveAuth {
    private val SCOPES = listOf(Scope("https://www.googleapis.com/auth/drive.file"))
    fun requete(): AuthorizationRequest = AuthorizationRequest.builder().setRequestedScopes(SCOPES).build()

    /** Jeton frais sans interface (bloquant, hors du fil principal), null si Google redemande l'accord. */
    fun jetonSilencieux(context: Context): String? = runCatching {
        val r = Tasks.await(Identity.getAuthorizationClient(context.applicationContext).authorize(requete()), 30, TimeUnit.SECONDS)
        if (r.hasResolution()) null else r.accessToken
    }.getOrNull()
}

/**
 * Envoi en arrière-plan de l'instantané et de evenements.json vers « MesHeures Exports ». File d'attente WorkManager :
 * réseau requis, nouvel essai à attente croissante si le téléphone est hors ligne ; n'occupe jamais l'interface.
 */
class MuseEnvoiWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val c = applicationContext
        val e = MuseEtat(c)
        val manuel = inputData.getBoolean(MANUEL, false)
        if (!manuel && !e.synchroActive) return Result.success()
        val fe = MuseEtat.fichierExport(c)
        if (!fe.isFile) { e.noter("synchro", false, "Aucun export à envoyer."); return Result.failure() }
        val jeton = MuseDriveAuth.jetonSilencieux(c)
        if (jeton == null) {
            e.driveAutorise = false
            e.noter("synchro", false, "Google Drive à reconnecter : Réglages › Muse › Exporter vers Drive.")
            return Result.failure()
        }
        return try {
            val ids = e.ids()
            val fv = MuseEtat.fichierEvenements(c)
            MuseEnvoiDrive.envoyer(DriveClient({ jeton }), ids, fe.readBytes(), if (fv.isFile) fv.readBytes() else null)
            e.garder(ids)
            e.driveAutorise = true
            e.dernierEnvoi = System.currentTimeMillis()
            e.dernierExportEnvoye = MuseEtat.exportActuel(c) ?: 0
            e.noter("synchro", true, "Envoyé dans « ${MuseRegles.DOSSIER} ».")
            Result.success()
        } catch (x: AutorisationDriveException) {
            e.driveAutorise = false
            e.noter("synchro", false, x.message ?: "Accès Drive refusé.")
            Result.failure()
        } catch (x: IOException) {
            e.noter("synchro", false, "Drive injoignable (${x.message ?: "réseau"}) : nouvel essai automatique.")
            if (runAttemptCount < 8) Result.retry() else Result.failure()
        } catch (x: Exception) {
            e.noter("synchro", false, "Erreur (${x.javaClass.simpleName}) : nouvel essai automatique.")
            if (runAttemptCount < 8) Result.retry() else Result.failure()
        }
    }

    companion object {
        private const val MANUEL = "manuel"
        private const val UNIQUE = "mesheures-muse-envoi"
        private const val QUOTIDIEN = "mesheures-muse-quotidien"

        fun planifier(context: Context, manuel: Boolean) {
            val req = OneTimeWorkRequest.Builder(MuseEnvoiWorker::class.java)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setInputData(Data.Builder().putBoolean(MANUEL, manuel).build())
                .build()
            // À la suite d'un envoi en cours ou en attente : le suivant relit l'instantané le plus récent.
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(UNIQUE, ExistingWorkPolicy.APPEND_OR_REPLACE, req)
        }

        fun enAttente(context: Context): Boolean = runCatching {
            WorkManager.getInstance(context.applicationContext).getWorkInfosForUniqueWork(UNIQUE).get(2, TimeUnit.SECONDS)
                .any { it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.RUNNING || it.state == WorkInfo.State.BLOCKED }
        }.getOrDefault(false)

        /** Export complet au moins une fois par jour tant que la synchronisation automatique est active. */
        fun quotidien(context: Context, actif: Boolean) {
            val wm = WorkManager.getInstance(context.applicationContext)
            if (!actif) { wm.cancelUniqueWork(QUOTIDIEN); return }
            val req = PeriodicWorkRequest.Builder(MuseQuotidienWorker::class.java, 24, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
            wm.enqueueUniquePeriodicWork(QUOTIDIEN, ExistingPeriodicWorkPolicy.KEEP, req)
        }
    }
}

class MuseQuotidienWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val e = MuseEtat(applicationContext)
        if (e.synchroActive && System.currentTimeMillis() - e.dernierEnvoi > 20 * 3_600_000L && MuseEtat.fichierExport(applicationContext).isFile)
            MuseEnvoiWorker.planifier(applicationContext, false)
        return Result.success()
    }
}
