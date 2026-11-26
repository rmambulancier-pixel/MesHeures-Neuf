package com.mesheures.app.diagnostic;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;

/**
 * V38.0.0 : état Android pour le rapport de diagnostic (lecture seule). Chaque rubrique est lue à part : une rubrique
 * illisible donne « erreur : … » sans empêcher les autres. Aucune donnée personnelle : versions, réglages du téléphone
 * qui jouent sur l'application (police, alarmes exactes, économie de batterie), état des services programmés, des
 * actions en attente, du widget et de la sauvegarde, journal des incidents.
 */
public final class DiagnosticAndroid {
    private DiagnosticAndroid() { }

    public static String etat(Context c) {
        StringBuilder b = new StringBuilder("{");
        champ(b, "sdk", () -> String.valueOf(Build.VERSION.SDK_INT), false);
        champ(b, "android", () -> Build.VERSION.RELEASE, true);
        champ(b, "modele", () -> Build.MANUFACTURER + " " + Build.MODEL, true);
        champ(b, "application", () -> {
            android.content.pm.PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return p.versionName + " (" + (Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : 0) + ")";
        }, true);
        champ(b, "webview", () -> {
            android.content.pm.PackageInfo p = Build.VERSION.SDK_INT >= 26 ? android.webkit.WebView.getCurrentWebViewPackage() : null;
            return p == null ? "inconnue" : p.packageName + " " + p.versionName;
        }, true);
        champ(b, "police", () -> String.valueOf(c.getResources().getConfiguration().fontScale), false);
        champ(b, "ecranDp", () -> c.getResources().getConfiguration().screenWidthDp + "x" + c.getResources().getConfiguration().screenHeightDp, true);
        champ(b, "densiteDpi", () -> String.valueOf(c.getResources().getDisplayMetrics().densityDpi), false);
        champ(b, "notifications", () -> {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            return String.valueOf(nm == null || Build.VERSION.SDK_INT < 24 || nm.areNotificationsEnabled());
        }, false);
        champ(b, "alarmeExacte", () -> {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            return String.valueOf(am != null && (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()));
        }, false);
        champ(b, "economieBatterie", () -> {
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            return pm == null ? "inconnue" : "economiseur " + (pm.isPowerSaveMode() ? "actif" : "inactif")
                    + ", optimisation " + (Build.VERSION.SDK_INT >= 23 && pm.isIgnoringBatteryOptimizations(c.getPackageName()) ? "désactivée pour MesHeures" : "active");
        }, true);
        champ(b, "widgets", () -> {
            android.appwidget.AppWidgetManager w = android.appwidget.AppWidgetManager.getInstance(c);
            int s = w.getAppWidgetIds(new ComponentName(c.getPackageName(), "com.mesheures.app.widget.MhWidgetProvider")).length;
            int p = w.getAppWidgetIds(new ComponentName(c.getPackageName(), "com.mesheures.app.widget.MhWidgetSemaineProvider")).length;
            return "Service " + s + ", Semaine et paie " + p;
        }, true);
        SharedPreferences prog = c.getSharedPreferences("mh_programmation", Context.MODE_PRIVATE);
        champ(b, "programmation", () -> prog.getString("lignes", ""), true);
        champ(b, "programmationMarques", () -> prog.getString("marques", ""), true);
        champ(b, "programmationDates", () -> "prochaine " + prog.getLong("prochaine", 0L) + ", dernière alarme " + prog.getLong("derniereAlarme", 0L)
                + ", dernier démarrage " + prog.getLong("dernierDemarrage", 0L), true);
        champ(b, "actions", () -> prog.getString("actions", ""), true);
        champ(b, "sauvegarde", () -> {
            SharedPreferences s = c.getSharedPreferences("mh_sauvegarde", Context.MODE_PRIVATE);
            String u = s.getString("uri", "");
            return (u == null || u.isEmpty() ? "aucun emplacement" : "emplacement choisi") + ", dernière réussite " + s.getLong("ok", 0L)
                    + ", erreur « " + s.getString("erreur", "") + " »";
        }, true);
        champ(b, "journal", () -> Journal.lire(c), true);
        b.setLength(b.length() - 1);
        return b.append('}').toString();
    }

    interface Valeur { String lire() throws Exception; }

    private static void champ(StringBuilder b, String nom, Valeur v, boolean texte) {
        String s;
        boolean t = texte;
        try { s = v.lire(); } catch (Throwable e) { s = "erreur : " + e.getClass().getSimpleName(); t = true; }
        b.append('"').append(nom).append("\":");
        if (t || s == null) b.append(JournalPlan.json(s)); else b.append(s);
        b.append(',');
    }
}
