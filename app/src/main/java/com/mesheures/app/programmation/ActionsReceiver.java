package com.mesheures.app.programmation;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** V38.0.0 : boutons de la notification et du widget (intention explicite, récepteur non exporté). */
public final class ActionsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null || !intent.getAction().startsWith(ProgrammationNative.ACTION_BOUTON + ".")) return;
        String k = intent.getStringExtra("k"), t = intent.getStringExtra("type");
        if (k == null || t == null || t.length() != 1) return;
        ProgrammationNative.action(context, k, t.charAt(0));
    }
}
