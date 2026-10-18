package com.mesheures.app.programmation;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarme exacte des services programmés (intention explicite, non exportée). */
public final class ProgrammationReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !ProgrammationNative.ACTION_ECHEANCE.equals(intent.getAction())) return;
        ProgrammationNative.appliquer(context, "alarme");
    }
}
