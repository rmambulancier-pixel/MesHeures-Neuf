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
    static final String CANAL_LIMITES = "mh_limites_journee";   /* V40.1 (E5) */
    static final int CODE_ALARME = 3760;

    /** Horloge remplaçable pour les tests JVM. */
    public static volatile java.util.function.LongSupplier horloge = System::currentTimeMillis;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** Appelé par le pont JavaScript à chaque changement des programmations. */
    public static synchronized void synchroniser(Context c, String lignes) {
        prefs(c).edit().putString("lignes", lignes == null ? "" : lignes).apply();
        appliquer(c, "sync");
    }

    /** V40.1 (E5) : le JavaScript transmet les alertes de limites de la journée (LimitesPlan). Liste vide : plus rien à prévenir. */
    public static synchronized void synchroniserLimites(Context c, String lignes) {
        prefs(c).edit().putString("limites", lignes == null ? "" : lignes).apply();
        appliquer(c, "sync");
    }

    /** Appelé par l'alarme, le redémarrage, le changement d'heure et la mise à jour de l'application. */
    public static synchronized void appliquer(Context c, String origine) {
        long now = horloge.getAsLong();
        SharedPreferences p = prefs(c);
        List<ProgrammationPlan.Item> items = ProgrammationPlan.parse(p.getString("lignes", ""));
        Set<String> marques = ProgrammationPlan.lireMarques(p.getString("marques", ""));
        java.util.Map<String, String> affiches = ProgrammationPlan.lireLibelles(p.getString("libelles", ""));
        /* V38.0.0 : actions faites depuis la notification ou le widget (pause, reprise, fin de service) */
        List<ActionsPlan.Entree> journal = ActionsPlan.purger(ActionsPlan.parse(p.getString("actions", "")), now);
        String[] demande = demandeFin(p, now);
        items = ActionsPlan.avecFins(items, journal);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if ("demarrage".equals(origine)) {
            /* Redémarrage ou mise à jour : Android a effacé les notifications. Les services encore en cours (début notifié, fin non notifiée) sont réaffichés. */
            java.util.Iterator<String> it = marques.iterator();
            while (it.hasNext()) { String m = it.next(); if (m.endsWith("|S") && !marques.contains(ProgrammationPlan.cleFin(m.substring(0, m.length() - 2)))) it.remove(); }
        }
        try {
            for (String k : ProgrammationPlan.aRetirer(marques, items)) { if (nm != null) nm.cancel(idNotification(k)); marques.remove(ProgrammationPlan.cleDebut(k)); }
            for (ProgrammationPlan.Action a : ProgrammationPlan.dues(items, now, marques)) {
                notifier(c, nm, a, affiches, journal, demande);
                if (a.debutAussi || !a.fin) marques.add(ProgrammationPlan.cleDebut(a.item.k));
                if (a.fin) marques.add(ProgrammationPlan.cleFin(a.item.k));
            }
            /* V37.9.1-E : libellé corrigé par l'application pendant le service : notification mise à jour */
            /* V38.0.0 : de même quand une pause commence ou finit, ou qu'une fin de service attend sa confirmation */
            java.util.Map<String, String> voulues = new java.util.HashMap<>();
            for (ProgrammationPlan.Item it : items) voulues.put(it.k, ActionsPlan.signature(it.libelle, ActionsPlan.etat(journal, it.k), demandePour(demande, it.k)));
            for (ProgrammationPlan.Item it : ProgrammationPlan.libellesChanges(items, now, marques, affiches, voulues)) notifier(c, nm, new ProgrammationPlan.Action(it, false, false), affiches, journal, demande);
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "notification", e);
        }
        marques = ProgrammationPlan.purger(marques, items, now);
        java.util.Set<String> cles = new java.util.HashSet<>();
        for (ProgrammationPlan.Item it : items) cles.add(it.k);
        affiches.keySet().retainAll(cles);
        SharedPreferences.Editor ed = p.edit().putString("marques", ProgrammationPlan.ecrireMarques(marques)).putString("libelles", ProgrammationPlan.ecrireLibelles(affiches))
                .putString("actions", ActionsPlan.ecrire(journal)).putString("demandeFin", demande == null ? "" : demande[0] + "|" + demande[1]);
        if ("alarme".equals(origine)) ed.putLong("derniereAlarme", now);
        if ("demarrage".equals(origine)) ed.putLong("dernierDemarrage", now);
        long prochaine = ProgrammationPlan.prochaine(items, now, marques);
        /* V40.1 (E5) : alertes de limites, sur la même alarme unique (la plus proche des deux échéances) */
        try {
            List<LimitesPlan.Item> lim = LimitesPlan.parse(p.getString("limites", ""));
            Set<String> faites = LimitesPlan.purger(LimitesPlan.lire(p.getString("limitesMarques", "")), lim);
            for (LimitesPlan.Item it : LimitesPlan.perimees(lim, now, faites)) faites.add(it.id);
            for (LimitesPlan.Item it : LimitesPlan.dues(lim, now, faites)) { notifierLimite(c, nm, it); faites.add(it.id); }
            ed.putString("limitesMarques", LimitesPlan.ecrire(faites));
            prochaine = LimitesPlan.min(prochaine, LimitesPlan.prochaine(lim, now, faites));
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "limites", e);
        }
        ed.putLong("prochaine", prochaine).apply();
        armer(c, prochaine);
        /* V37.8.0 : le widget suit le service démarré ou terminé par l'alarme, sans attendre l'ouverture de l'application. */
        com.mesheures.app.widget.MhWidgetProvider.refreshAll(c);
    }

    static int idNotification(String k) { return 3000 + Math.abs(k.hashCode() % 90000); }
    static int idLimite(String id) { return 100000 + Math.abs(id.hashCode() % 90000); }

    /** V40.1 (E5) : une alerte de limite, canal à part (« Limites de la journée »), importance haute, effacée au toucher. */
    private static void notifierLimite(Context c, NotificationManager nm, LimitesPlan.Item it) {
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CANAL_LIMITES, "Limites de la journée", NotificationManager.IMPORTANCE_HIGH));
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return;
        Intent ouvrir = new Intent(c, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(c, idLimite(it.id), ouvrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = new Notification.Builder(c, CANAL_LIMITES).setSmallIcon(R.drawable.ic_programmation).setContentIntent(pi)
                .setCategory(Notification.CATEGORY_STATUS).setContentTitle(it.titre).setContentText(it.texte)
                .setWhen(it.quand).setShowWhen(true).setOngoing(false).setAutoCancel(true);
        nm.notify(idLimite(it.id), b.build());
    }

    private static void notifier(Context c, NotificationManager nm, ProgrammationPlan.Action a, java.util.Map<String, String> affiches,
                                 List<ActionsPlan.Entree> journal, String[] demande) {
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CANAL, "Services programmés", NotificationManager.IMPORTANCE_DEFAULT));
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return;
        SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.FRANCE);
        String libelle = a.item.libelle == null || a.item.libelle.isEmpty() ? "Service" : a.item.libelle;
        Intent ouvrir = new Intent(c, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(c, idNotification(a.item.k), ouvrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = new Notification.Builder(c, CANAL).setSmallIcon(R.drawable.ic_programmation).setContentIntent(pi).setCategory(Notification.CATEGORY_STATUS);
        ActionsPlan.Etat etat = ActionsPlan.etat(journal, a.item.k);
        long demandee = demandePour(demande, a.item.k);
        if (a.fin) {
            /* fin demandée par l'utilisateur (bouton) : dite comme telle ; l'application l'écrira dans la journée à son ouverture */
            b.setContentTitle("Service terminé").setContentText(etat.fin > 0 ? libelle + " : terminé à " + f.format(new Date(etat.fin)) + " · ouvre MesHeures pour confirmer"
                    : libelle + " : fin programmée à " + f.format(new Date(a.item.finMs)))
             .setWhen(a.item.finMs).setShowWhen(true).setOngoing(false).setAutoCancel(true);
            affiches.put(a.item.k, a.item.libelle == null ? "" : a.item.libelle);
        } else {
            String debut = libelle + " démarré à " + f.format(new Date(a.item.debMs));
            b.setWhen(a.item.debMs).setUsesChronometer(true).setShowWhen(true).setOngoing(true).setOnlyAlertOnce(true);
            if (demandee > 0) {
                /* fin de service : jamais sur un seul appui */
                b.setContentTitle("Terminer le service ?").setContentText("Fin de service à " + f.format(new Date(demandee)) + " · " + debut);
                b.addAction(0, "Confirmer la fin", intentAction(c, a.item.k, 'F'));
                b.addAction(0, "Annuler", intentAction(c, a.item.k, 'A'));
            } else {
                b.setContentTitle(etat.enPause ? "En pause" : "Service en cours").setContentText(etat.enPause ? debut + " · en pause depuis " + f.format(new Date(etat.pauseDepuis))
                        : debut + (a.item.finMs > 0 ? " · fin programmée " + f.format(new Date(a.item.finMs)) : " · arrêt manuel"));
                b.addAction(0, etat.enPause ? "Fin de pause" : "Pause", intentAction(c, a.item.k, etat.enPause ? ActionsPlan.REPRISE : ActionsPlan.PAUSE));
                b.addAction(0, "Fin de service", intentAction(c, a.item.k, 'D'));
            }
            affiches.put(a.item.k, ActionsPlan.signature(a.item.libelle, etat, demandee));
        }
        nm.notify(idNotification(a.item.k), b.build());
    }

    /* ---------- V38.0.0 : boutons de la notification et du widget ---------- */
    public static final String ACTION_BOUTON = "com.mesheures.app.programmation.BOUTON";
    static final long DEMANDE_MS = 120_000L;   /* une fin de service non confirmée en deux minutes est abandonnée */

    /** Intention d'un bouton : P pause, R reprise, D demande de fin, F fin confirmée, A demande annulée. */
    public static PendingIntent intentAction(Context c, String k, char type) {
        Intent i = new Intent(c, ActionsReceiver.class);
        i.setAction(ACTION_BOUTON + "." + type);
        i.putExtra("k", k);
        i.putExtra("type", String.valueOf(type));
        return PendingIntent.getBroadcast(c, idNotification(k) * 8 + "PRDFA".indexOf(type), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String[] demandeFin(SharedPreferences p, long now) {
        String[] v = p.getString("demandeFin", "").split("\\|");
        try { if (v.length == 2 && v[0].matches("\\d{4}-\\d{2}-\\d{2}") && now - Long.parseLong(v[1]) < DEMANDE_MS && now >= Long.parseLong(v[1])) return v; }
        catch (NumberFormatException ignore) { /* demande illisible : abandonnée */ }
        return null;
    }
    private static long demandePour(String[] demande, String k) { return demande != null && demande[0].equals(k) ? Long.parseLong(demande[1]) : 0L; }

    /** Appui sur un bouton. Rien n'est écrit dans les journées : le journal est appliqué par l'application à son ouverture. */
    public static synchronized void action(Context c, String k, char type) {
        if (k == null || !k.matches("\\d{4}-\\d{2}-\\d{2}")) return;
        long now = horloge.getAsLong();
        SharedPreferences p = prefs(c);
        List<ActionsPlan.Entree> journal = ActionsPlan.purger(ActionsPlan.parse(p.getString("actions", "")), now);
        String[] demande = demandeFin(p, now);
        SharedPreferences.Editor ed = p.edit();
        if (type == 'D') {
            if (ActionsPlan.admise(ActionsPlan.etat(journal, k), ActionsPlan.FIN)) ed.putString("demandeFin", k + "|" + now);
        } else if (type == 'A') {
            ed.putString("demandeFin", "");
        } else if (type == ActionsPlan.FIN) {
            /* l'heure de fin est celle du premier appui (« Fin de service »), pas celle de la confirmation */
            long quand = demandePour(demande, k) > 0 ? demandePour(demande, k) : now;
            ed.putString("actions", ActionsPlan.ecrire(ActionsPlan.ajouter(journal, k, ActionsPlan.FIN, quand))).putString("demandeFin", "");
        } else if (type == ActionsPlan.PAUSE || type == ActionsPlan.REPRISE) {
            ed.putString("actions", ActionsPlan.ecrire(ActionsPlan.ajouter(journal, k, type, now)));
        } else {
            return;
        }
        ed.apply();
        appliquer(c, "action");
    }

    /** Journal des actions en attente (lu par l'application et par le widget). */
    public static String actionsLire(Context c) {
        return ActionsPlan.ecrire(ActionsPlan.purger(ActionsPlan.parse(prefs(c).getString("actions", "")), horloge.getAsLong()));
    }

    /** L'application a écrit ces actions dans la journée : elles quittent le journal. */
    public static synchronized void actionsAcquitter(Context c, String lignes) {
        SharedPreferences p = prefs(c);
        p.edit().putString("actions", ActionsPlan.ecrire(ActionsPlan.acquitter(ActionsPlan.parse(p.getString("actions", "")), lignes))).apply();
        appliquer(c, "sync");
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
