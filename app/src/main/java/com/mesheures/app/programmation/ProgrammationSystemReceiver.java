package com.mesheures.app.programmation;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Redémarrage du téléphone, changement d'heure ou de fuseau, mise à jour de l'application : les alarmes sont perdues ou décalées,
 * on les replanifie depuis SharedPreferences. Cette classe ne fait que replanifier et notifier ; un envoi factice par une autre
 * application ne peut ni écrire une journée ni modifier une programmation.
 */
public final class ProgrammationSystemReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String a = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) ProgrammationNative.appliquer(context, "demarrage");
        else if (Intent.ACTION_TIME_CHANGED.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a)) ProgrammationNative.appliquer(context, "heure");
    }
}
