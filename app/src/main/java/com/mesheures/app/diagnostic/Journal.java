package com.mesheures.app.diagnostic;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * V38.0.0 : journal des incidents Android (alarmes, notifications, widget, sauvegarde, pont JavaScript), lu par le
 * rapport de diagnostic de l'application. Remplace android.util.Log.e / Log.w aux points d'erreur : le message part
 * aussi dans le journal système, comme avant. Rien n'est envoyé : stocké dans l'appareil (SharedPreferences).
 */
public final class Journal {
    private Journal() { }
    static final String PREFS = "mh_journal";
    private static volatile Context app;

    /** Appelé au démarrage du processus (MesHeuresApplication) : tout le reste peut journaliser sans contexte. */
    public static void init(Context c) { if (c != null) app = c.getApplicationContext(); }

    public static int e(String tag, String msg) { return ecrire("erreur", tag, msg, null); }
    public static int e(String tag, String msg, Throwable t) { return ecrire("erreur", tag, msg, t); }
    public static int w(String tag, String msg) { return ecrire("alerte", tag, msg, null); }
    public static int w(String tag, String msg, Throwable t) { return ecrire("alerte", tag, msg, t); }

    private static synchronized int ecrire(String niveau, String tag, String msg, Throwable t) {
        int r = "erreur".equals(niveau) ? android.util.Log.e(tag, msg, t) : android.util.Log.w(tag, msg, t);
        Context c = app;
        if (c == null) return r;
        try {
            String m = msg + (t == null ? "" : " : " + t.getClass().getSimpleName() + (t.getMessage() == null ? "" : " " + t.getMessage()));
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            p.edit().putString("journal", JournalPlan.ajouter(p.getString("journal", ""), System.currentTimeMillis(), niveau, tag, m)).apply();
        } catch (RuntimeException ignore) { /* journal indisponible : l'application continue */ }
        return r;
    }

    public static String lire(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("journal", ""); }
    public static void vider(Context c) { c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("journal", "").apply(); }
}
