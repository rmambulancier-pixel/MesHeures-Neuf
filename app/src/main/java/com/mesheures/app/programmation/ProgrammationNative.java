package com.mesheures.app.programmation;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.mesheures.app.MainActivity;
import com.mesheures.app.R;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * V37.6.0 (lot 2) : alarmes et notifications des services programmés.
 * Le JavaScript transmet les échéances (programmationSync) ; ici : une seule alarme exacte, réglée sur la prochaine échéance,
 * puis une notification « service en cours » avec chronomètre (début) ou « service terminé » (fin).
 * Après un redémarrage du téléphone, un changement d'heure ou une mise à jour de l'application, tout est replanifié
 * depuis SharedPreferences. Aucune écriture dans les journées : le JavaScript les rattrape à l'ouverture.
 */
public final class ProgrammationNative {
    private ProgrammationNative() { }

    public static final String PREFS = "mh_programmation";
    public static final String ACTION_ECHEANCE = "com.mesheures.app.programmation.ECHEANCE";
    static final String CANAL = "mh_service_programme";
    static final int CODE_ALARME = 3760;

    /** Horloge remplaçable pour les tests JVM. */
    public static volatile java.util.function.LongSupplier horloge = System::currentTimeMillis;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** Appelé par le pont JavaScript à chaque changement des programmations. */
    public static synchronized void synchroniser(Context c, String lignes) {
        prefs(c).edit().putString("lignes", lignes == null ? "" : lignes).apply();
        appliquer(c, "sync");
    }

    /** Appelé par l'alarme, le redémarrage, le changement d'heure et la mise à jour de l'application. */
    public static synchronized void appliquer(Context c, String origine) {
        long now = horloge.getAsLong();
        SharedPreferences p = prefs(c);
        List<ProgrammationPlan.Item> items = ProgrammationPlan.parse(p.getString("lignes", ""));
        Set<String> marques = ProgrammationPlan.lireMarques(p.getString("marques", ""));
        java.util.Map<String, String> affiches = ProgrammationPlan.lireLibelles(p.getString("libelles", ""));
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if ("demarrage".equals(origine)) {
            /* Redémarrage ou mise à jour : Android a effacé les notifications. Les services encore en cours (début notifié, fin non notifiée) sont réaffichés. */
            java.util.Iterator<String> it = marques.iterator();
            while (it.hasNext()) { String m = it.next(); if (m.endsWith("|S") && !marques.contains(ProgrammationPlan.cleFin(m.substring(0, m.length() - 2)))) it.remove(); }
        }
        try {
            for (String k : ProgrammationPlan.aRetirer(marques, items)) { if (nm != null) nm.cancel(idNotification(k)); marques.remove(ProgrammationPlan.cleDebut(k)); }
            for (ProgrammationPlan.Action a : ProgrammationPlan.dues(items, now, marques)) {
                notifier(c, nm, a, affiches);
                if (a.debutAussi || !a.fin) marques.add(ProgrammationPlan.cleDebut(a.item.k));
                if (a.fin) marques.add(ProgrammationPlan.cleFin(a.item.k));
            }
            /* V37.9.1-E : libellé corrigé par l'application pendant le service : notification mise à jour */
            for (ProgrammationPlan.Item it : ProgrammationPlan.libellesChanges(items, now, marques, affiches)) notifier(c, nm, new ProgrammationPlan.Action(it, false, false), affiches);
        } catch (RuntimeException e) {
            android.util.Log.e("MesHeuresProgrammation", "notification", e);
        }
        marques = ProgrammationPlan.purger(marques, items, now);
        java.util.Set<String> cles = new java.util.HashSet<>();
        for (ProgrammationPlan.Item it : items) cles.add(it.k);
        affiches.keySet().retainAll(cles);
        SharedPreferences.Editor ed = p.edit().putString("marques", ProgrammationPlan.ecrireMarques(marques)).putString("libelles", ProgrammationPlan.ecrireLibelles(affiches));
        if ("alarme".equals(origine)) ed.putLong("derniereAlarme", now);
        if ("demarrage".equals(origine)) ed.putLong("dernierDemarrage", now);
        long prochaine = ProgrammationPlan.prochaine(items, now, marques);
        ed.putLong("prochaine", prochaine).apply();
        armer(c, prochaine);
        /* V37.8.0 : le widget suit le service démarré ou terminé par l'alarme, sans attendre l'ouverture de l'application. */
        com.mesheures.app.widget.MhWidgetProvider.refreshAll(c);
    }

    static int idNotification(String k) { return 3000 + Math.abs(k.hashCode() % 90000); }

    private static void notifier(Context c, NotificationManager nm, ProgrammationPlan.Action a, java.util.Map<String, String> affiches) {
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CANAL, "Services programmés", NotificationManager.IMPORTANCE_DEFAULT));
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return;
        SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.FRANCE);
        String libelle = a.item.libelle == null || a.item.libelle.isEmpty() ? "Service" : a.item.libelle;
        Intent ouvrir = new Intent(c, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(c, idNotification(a.item.k), ouvrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = new Notification.Builder(c, CANAL).setSmallIcon(R.drawable.ic_programmation).setContentIntent(pi).setCategory(Notification.CATEGORY_STATUS);
        if (a.fin) {
            b.setContentTitle("Service terminé").setContentText(libelle + " : fin programmée à " + f.format(new Date(a.item.finMs)))
             .setWhen(a.item.finMs).setShowWhen(true).setOngoing(false).setAutoCancel(true);
        } else {
            b.setContentTitle("Service en cours").setContentText(libelle + " démarré à " + f.format(new Date(a.item.debMs)) + (a.item.finMs > 0 ? " · fin programmée " + f.format(new Date(a.item.finMs)) : " · arrêt manuel"))
             .setWhen(a.item.debMs).setUsesChronometer(true).setShowWhen(true).setOngoing(true).setOnlyAlertOnce(true);
        }
        nm.notify(idNotification(a.item.k), b.build());
        affiches.put(a.item.k, a.item.libelle == null ? "" : a.item.libelle);
    }

    private static PendingIntent intentAlarme(Context c) {
        Intent i = new Intent(c, ProgrammationReceiver.class);
        i.setAction(ACTION_ECHEANCE);
        return PendingIntent.getBroadcast(c, CODE_ALARME, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Une seule alarme, sur la prochaine échéance. Alarme exacte (USE_EXACT_ALARM) ; sinon repli inexact, signalé par statut(). */
    static void armer(Context c, long quand) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = intentAlarme(c);
        if (quand <= 0) { am.cancel(pi); return; }
        try {
            if (alarmeExacte(am)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quand, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quand, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quand, pi);
        }
    }

    private static boolean alarmeExacte(AlarmManager am) { return Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms(); }

    /** « sdk|notifications 0/1|alarme exacte 0/1|dernière alarme ms|dernier démarrage ms|prochaine échéance ms » */
    public static String statut(Context c) {
        SharedPreferences p = prefs(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        boolean notif = nm != null && (Build.VERSION.SDK_INT < 24 || nm.areNotificationsEnabled());
        boolean exact = am != null && alarmeExacte(am);
        return Build.VERSION.SDK_INT + "|" + (notif ? 1 : 0) + "|" + (exact ? 1 : 0) + "|" + p.getLong("derniereAlarme", 0) + "|" + p.getLong("dernierDemarrage", 0) + "|" + p.getLong("prochaine", 0);
    }

    /** Android 13+ : autorisation POST_NOTIFICATIONS (boîte système). Sans effet avant. */
    public static void demanderNotifications(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c instanceof android.app.Activity) {
            ((android.app.Activity) c).requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 3761);
        }
    }
}
