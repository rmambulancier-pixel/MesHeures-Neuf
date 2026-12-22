import android.app.AlarmManager;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.mesheures.app.programmation.ProgrammationNative;
import com.mesheures.app.programmation.ProgrammationPlan;
import com.mesheures.app.programmation.ProgrammationReceiver;
import com.mesheures.app.programmation.ProgrammationSystemReceiver;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/*
 * V37.6.0 (lot 2) : code Android des services programmés exécuté dans la JVM contre des stubs d'API (tests/android/stubs).
 * Vérifie la LOGIQUE de MesHeures (échéances, idempotence, redémarrage, repli). Ne prouve PAS le comportement réel d'Android
 * (veille profonde, économiseur de batterie, notifications) : cela reste à valider sur le Pixel (docs/V37.6-VALIDATION-ANDROID.md).
 */
public final class ProgrammationAndroidTest {
    static int fails = 0, oks = 0;
    static void t(String n, boolean c) { if (c) { oks++; System.out.println("  ok  " + n); } else { fails++; System.out.println("FAIL  " + n); } }

    static final class Prefs implements SharedPreferences {
        final Map<String, Object> m;
        Prefs(Map<String, Object> m) { this.m = m; }
        public String getString(String k, String d) { Object v = m.get(k); return v == null ? d : (String) v; }
        public long getLong(String k, long d) { Object v = m.get(k); return v == null ? d : (Long) v; }
        public Editor edit() {
            return new Editor() {
                final Map<String, Object> pend = new HashMap<>();
                public Editor putString(String k, String v) { pend.put(k, v); return this; }
                public Editor putLong(String k, long v) { pend.put(k, v); return this; }
                public void apply() { m.putAll(pend); }
            };
        }
    }
    /* Téléphone : le stockage (SharedPreferences) survit au redémarrage ; l'alarme et les notifications non. */
    static final class Tel extends Context {
        final Map<String, Object> disque; AlarmManager alarme = new AlarmManager(); NotificationManager notifs = new NotificationManager();
        Tel(Map<String, Object> disque) { this.disque = disque; }
        public Object getSystemService(String n) { return Context.ALARM_SERVICE.equals(n) ? alarme : Context.NOTIFICATION_SERVICE.equals(n) ? notifs : null; }
        public SharedPreferences getSharedPreferences(String n, int mode) { return new Prefs(disque); }
        Tel redemarre() { Tel t = new Tel(disque); return t; }
    }
    static long ms(String s) { return LocalDateTime.parse(s.replace(' ', 'T')).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(); }
    static void horloge(String s) { final long v = ms(s); ProgrammationNative.horloge = () -> v; }
    static String ligne(String k, String deb, String fin, String etat, String lib) { return k + "|" + ms(deb) + "|" + (fin == null ? 0 : ms(fin)) + "|" + etat + "|" + lib; }
    static String ongoing(Tel t) { for (Notification n : t.notifs.affichees.values()) if (n.ongoing) return String.valueOf(n.titre); return null; }

    public static void main(String[] args) throws Exception {
        Build.VERSION.SDK_INT = 37; /* Pixel 10 Pro XL : Android 17 (relevé 15/10/2026) */
        Map<String, Object> d = new HashMap<>();
        String J = "2026-10-13";

        System.out.println("Plan (logique pure)");
        List<ProgrammationPlan.Item> its = ProgrammationPlan.parse(ligne(J, J + " 07:00", J + " 15:00", "programme", "Samu") + "\nn'importe quoi\n2026-13-99|1|0|programme|x\n" + ligne(J, J + " 08:00", null, "programme", "doublon") + "\n" + J + "|5|3|programme|fin avant début\n2026-10-14|1000|0|inconnu|x\n");
        t("lignes invalides, doublons, fin avant début et état inconnu ignorés : 1 service", its.size() == 1 && its.get(0).libelle.equals("Samu"));
        t("texte vide ou nul : aucune exception", ProgrammationPlan.parse(null).isEmpty() && ProgrammationPlan.parse("").isEmpty());
        java.util.Set<String> vide = new java.util.LinkedHashSet<>();
        t("avant 07:00 : rien de dû, prochaine = 07:00", ProgrammationPlan.dues(its, ms(J + " 06:59"), vide).isEmpty() && ProgrammationPlan.prochaine(its, ms(J + " 06:59"), vide) == ms(J + " 07:00"));
        t("à 07:00 : début dû, prochaine = 15:00", ProgrammationPlan.dues(its, ms(J + " 07:00"), vide).size() == 1 && !ProgrammationPlan.dues(its, ms(J + " 07:00"), vide).get(0).fin);
        t("après 15:00, début jamais notifié : une seule action de fin avec début inclus", ProgrammationPlan.dues(its, ms(J + " 16:00"), vide).size() == 1 && ProgrammationPlan.dues(its, ms(J + " 16:00"), vide).get(0).fin && ProgrammationPlan.dues(its, ms(J + " 16:00"), vide).get(0).debutAussi);

        System.out.println("V37.9.1-E : libellé corrigé pendant le service (capture du 07/11 : « Condo m démarré à 08:00 »)");
        {
            Map<String, Object> dc = new HashMap<>(); Tel c = new Tel(dc); String K = "2026-11-07";
            horloge(K + " 07:00"); ProgrammationNative.synchroniser(c, ligne(K, K + " 08:00", K + " 20:00", "programme", "Condo m"));
            horloge(K + " 08:00"); ProgrammationNative.appliquer(c, "alarme");
            Notification n0 = c.notifs.affichees.values().iterator().next();
            t("08:00 : « Condo m démarré à 08:00 » (programmation faite avant la correction)", String.valueOf(n0.texte).startsWith("Condo m démarré à 08:00"));
            horloge(K + " 10:00"); int j0 = c.notifs.journal.size();
            ProgrammationNative.synchroniser(c, ligne(K, K + " 08:00", K + " 20:00", "demarre", "Condom"));
            Notification n1 = c.notifs.affichees.values().iterator().next();
            t("10:00, l'application transmet « Condom » : notification mise à jour, même identifiant, chronomètre depuis 08:00, sans nouvelle alerte",
              c.notifs.affichees.size() == 1 && c.notifs.journal.size() == j0 + 1 && String.valueOf(n1.texte).equals("Condom démarré à 08:00 · fin programmée 20:00") && n1.quand == ms(K + " 08:00") && n1.uneFois && n1.ongoing);
            ProgrammationNative.synchroniser(c, ligne(K, K + " 08:00", K + " 20:00", "demarre", "Condom")); ProgrammationNative.appliquer(c, "alarme");
            t("même libellé : aucune nouvelle notification", c.notifs.journal.size() == j0 + 1);
            Map<String, Object> dv = new HashMap<>(); Tel v = new Tel(dv);
            horloge(K + " 07:00"); ProgrammationNative.synchroniser(v, ligne(K, K + " 08:00", K + " 20:00", "programme", "Condo m"));
            horloge(K + " 08:00"); ProgrammationNative.appliquer(v, "alarme"); dv.remove("libelles");   /* notification posée par 37.9.1 ou avant */
            horloge(K + " 18:00"); ProgrammationNative.synchroniser(v, ligne(K, K + " 08:00", K + " 20:00", "demarre", "Condom"));
            t("notification posée avant 37.9.1-E (libellé affiché inconnu) : mise à jour une fois", String.valueOf(v.notifs.affichees.values().iterator().next().texte).startsWith("Condom démarré"));
            horloge(K + " 20:00"); ProgrammationNative.appliquer(c, "alarme");
            t("20:00 : « Service terminé » avec le libellé corrigé", c.notifs.affichees.size() == 1 && String.valueOf(c.notifs.affichees.values().iterator().next().texte).startsWith("Condom : fin programmée à 20:00"));
        }

        System.out.println("V38.0.0 : journal des actions (logique pure)");
        {
            String K = "2026-11-07";
            java.util.List<com.mesheures.app.programmation.ActionsPlan.Entree> j = com.mesheures.app.programmation.ActionsPlan.parse(K + "|P|" + ms(K + " 12:03") + "\nn'importe quoi\n2026-13-99|P|5\n" + K + "|X|9\n" + K + "|R|" + ms(K + " 12:33"));
            com.mesheures.app.programmation.ActionsPlan.Etat e = com.mesheures.app.programmation.ActionsPlan.etat(j, K);
            t("lignes invalides ignorées ; pause 12:03 → 12:33 terminée", j.size() == 2 && !e.enPause && e.pauses.size() == 1 && e.pauses.get(0)[0] == ms(K + " 12:03") && e.pauses.get(0)[1] == ms(K + " 12:33") && e.fin == 0);
            j = com.mesheures.app.programmation.ActionsPlan.ajouter(j, K, 'R', ms(K + " 13:00"));
            t("reprise sans pause en cours : refusée", j.size() == 2);
            j = com.mesheures.app.programmation.ActionsPlan.ajouter(j, K, 'P', ms(K + " 15:00"));
            j = com.mesheures.app.programmation.ActionsPlan.ajouter(j, K, 'P', ms(K + " 15:01"));
            e = com.mesheures.app.programmation.ActionsPlan.etat(j, K);
            t("pause ouverte à 15:00 ; second appui « Pause » refusé", j.size() == 3 && e.enPause && e.pauseDepuis == ms(K + " 15:00"));
            j = com.mesheures.app.programmation.ActionsPlan.ajouter(j, K, 'F', ms(K + " 17:42"));
            e = com.mesheures.app.programmation.ActionsPlan.etat(j, K);
            t("fin de service pendant une pause : la pause est fermée à la fin (15:00 → 17:42)", e.fin == ms(K + " 17:42") && !e.enPause && e.pauses.size() == 2 && e.pauses.get(1)[1] == ms(K + " 17:42"));
            t("après la fin : plus aucune action admise", com.mesheures.app.programmation.ActionsPlan.ajouter(j, K, 'P', ms(K + " 18:00")).size() == 4);
            java.util.List<com.mesheures.app.programmation.ActionsPlan.Entree> c = com.mesheures.app.programmation.ActionsPlan.parse(K + "|P|" + (ms(K + " 12:03") + 5000) + "\n" + K + "|R|" + (ms(K + " 12:03") + 40000));
            t("pause commencée et finie dans la même minute : ignorée (appui par erreur)", com.mesheures.app.programmation.ActionsPlan.etat(c, K).pauses.isEmpty());
            t("acquittement : seules les lignes appliquées quittent le journal", com.mesheures.app.programmation.ActionsPlan.acquitter(j, K + "|P|" + ms(K + " 12:03") + "\n" + K + "|R|" + ms(K + " 12:33")).size() == 2);
            t("ligne de plus de 36 h : abandonnée", com.mesheures.app.programmation.ActionsPlan.purger(j, ms("2026-11-09 08:00")).isEmpty() && com.mesheures.app.programmation.ActionsPlan.purger(j, ms("2026-11-08 08:00")).size() == 4);
        }

        System.out.println("V38.0.0 : boutons de la notification (pause, fin de pause, fin de service confirmée)");
        {
            Map<String, Object> db = new HashMap<>(); Tel b = new Tel(db); String K = "2026-11-07";
            horloge(K + " 07:00"); ProgrammationNative.synchroniser(b, ligne(K, K + " 08:00", K + " 20:00", "programme", "Condom"));
            horloge(K + " 08:00"); ProgrammationNative.appliquer(b, "alarme");
            Notification n = b.notifs.affichees.values().iterator().next();
            t("08:00 : « Service en cours » avec les boutons « Pause » et « Fin de service »", "Service en cours".equals(String.valueOf(n.titre)) && n.boutons.equals(java.util.Arrays.asList("Pause", "Fin de service")));
            horloge(K + " 12:03"); new com.mesheures.app.programmation.ActionsReceiver().onReceive(b, n.boutonsIntents.get(0).intent);
            n = b.notifs.affichees.values().iterator().next();
            t("12:03, appui « Pause » : « En pause », « en pause depuis 12:03 », bouton « Fin de pause », même notification, chronomètre conservé",
              b.notifs.affichees.size() == 1 && "En pause".equals(String.valueOf(n.titre)) && String.valueOf(n.texte).equals("Condom démarré à 08:00 · en pause depuis 12:03")
              && n.boutons.equals(java.util.Arrays.asList("Fin de pause", "Fin de service")) && n.quand == ms(K + " 08:00") && n.ongoing && n.uneFois);
            int j1 = b.notifs.journal.size(); ProgrammationNative.action(b, K, 'P');
            t("second appui « Pause » : sans effet, aucune nouvelle notification", b.notifs.journal.size() == j1 && ProgrammationNative.actionsLire(b).split("\n").length == 1);
            horloge(K + " 12:33"); new com.mesheures.app.programmation.ActionsReceiver().onReceive(b, n.boutonsIntents.get(0).intent);
            n = b.notifs.affichees.values().iterator().next();
            t("12:33, « Fin de pause » : « Service en cours », boutons d'origine, journal de deux lignes", "Service en cours".equals(String.valueOf(n.titre)) && n.boutons.get(0).equals("Pause")
              && ProgrammationNative.actionsLire(b).equals(K + "|P|" + ms(K + " 12:03") + "\n" + K + "|R|" + ms(K + " 12:33")));
            horloge(K + " 17:42"); new com.mesheures.app.programmation.ActionsReceiver().onReceive(b, n.boutonsIntents.get(1).intent);
            n = b.notifs.affichees.values().iterator().next();
            t("17:42, « Fin de service » : confirmation demandée (« Terminer le service ? », « Confirmer la fin », « Annuler »), rien d'enregistré",
              "Terminer le service ?".equals(String.valueOf(n.titre)) && String.valueOf(n.texte).startsWith("Fin de service à 17:42") && n.boutons.equals(java.util.Arrays.asList("Confirmer la fin", "Annuler"))
              && n.ongoing && ProgrammationNative.actionsLire(b).split("\n").length == 2);
            new com.mesheures.app.programmation.ActionsReceiver().onReceive(b, n.boutonsIntents.get(1).intent);
            n = b.notifs.affichees.values().iterator().next();
            t("« Annuler » : retour à « Service en cours », service non terminé", "Service en cours".equals(String.valueOf(n.titre)) && n.ongoing && ProgrammationNative.actionsLire(b).split("\n").length == 2);
            ProgrammationNative.action(b, K, 'D'); horloge(K + " 17:45"); ProgrammationNative.appliquer(b, "alarme");
            n = b.notifs.affichees.values().iterator().next();
            t("demande non confirmée en deux minutes : abandonnée, service toujours en cours", "Service en cours".equals(String.valueOf(n.titre)) && n.ongoing);
            horloge(K + " 17:50"); ProgrammationNative.action(b, K, 'D');
            n = b.notifs.affichees.values().iterator().next();
            horloge(K + " 17:51"); new com.mesheures.app.programmation.ActionsReceiver().onReceive(b, n.boutonsIntents.get(0).intent);
            n = b.notifs.affichees.values().iterator().next();
            t("« Confirmer la fin » à 17:51 : « Service terminé », heure du premier appui (17:50), notification non persistante",
              b.notifs.affichees.size() == 1 && "Service terminé".equals(String.valueOf(n.titre)) && String.valueOf(n.texte).equals("Condom : terminé à 17:50 · ouvre MesHeures pour confirmer") && !n.ongoing);
            t("journal : pause 12:03 → 12:33 et fin 17:50, à appliquer par l'application", ProgrammationNative.actionsLire(b).equals(K + "|P|" + ms(K + " 12:03") + "\n" + K + "|R|" + ms(K + " 12:33") + "\n" + K + "|F|" + ms(K + " 17:50")));
            int j2 = b.notifs.journal.size(); horloge(K + " 20:00"); ProgrammationNative.appliquer(b, "alarme");
            t("20:00 (fin programmée) : aucune seconde notification de fin", b.notifs.journal.size() == j2);
            ProgrammationNative.synchroniser(b, ""); ProgrammationNative.actionsAcquitter(b, ProgrammationNative.actionsLire(b));
            t("l'application applique le journal et l'acquitte : journal vide", ProgrammationNative.actionsLire(b).isEmpty());
            Map<String, Object> dm = new HashMap<>(); Tel m = new Tel(dm); horloge(K + " 09:00");
            ProgrammationNative.action(m, K, 'P'); ProgrammationNative.action(m, "pas une date", 'P'); ProgrammationNative.action(m, K, 'Z');
            t("service démarré à la main (aucune notification) : la pause du widget est enregistrée, sans notification ni erreur", m.notifs.affichees.isEmpty() && ProgrammationNative.actionsLire(m).equals(K + "|P|" + ms(K + " 09:00")));
            Map<String, Object> dr = new HashMap<>(); Tel rr = new Tel(dr);
            horloge(K + " 07:00"); ProgrammationNative.synchroniser(rr, ligne(K, K + " 08:00", K + " 20:00", "programme", "Condom"));
            horloge(K + " 08:00"); ProgrammationNative.appliquer(rr, "alarme"); horloge(K + " 12:03"); ProgrammationNative.action(rr, K, 'P');
            Tel rr2 = rr.redemarre(); horloge(K + " 12:10"); ProgrammationNative.appliquer(rr2, "demarrage");
            t("redémarrage du téléphone pendant une pause : notification « En pause » réaffichée", rr2.notifs.affichees.size() == 1 && "En pause".equals(String.valueOf(rr2.notifs.affichees.values().iterator().next().titre)));
        }

        System.out.println("Alarme et notification (Android 17, alarme exacte accordée)");
        Tel tel = new Tel(d);
        horloge(J + " 06:00");
        ProgrammationNative.synchroniser(tel, ligne(J, J + " 07:00", J + " 15:00", "programme", "Samu"));
        t("synchronisation avant le début : alarme exacte à 07:00, aucune notification", tel.alarme.mode.equals("exacte") && tel.alarme.quand == ms(J + " 07:00") && tel.notifs.affichees.isEmpty());
        t("l'alarme pointe vers ProgrammationReceiver (intention explicite) et PendingIntent immuable", tel.alarme.operation.intent.cible == ProgrammationReceiver.class && ProgrammationNative.ACTION_ECHEANCE.equals(tel.alarme.operation.intent.action) && (tel.alarme.operation.flags & android.app.PendingIntent.FLAG_IMMUTABLE) != 0);
        horloge(J + " 07:00");
        new ProgrammationReceiver().onReceive(tel, new Intent(ProgrammationNative.ACTION_ECHEANCE));
        t("à 07:00 : notification « Service en cours » avec chronomètre depuis 07:00, persistante", "Service en cours".equals(ongoing(tel)) && tel.notifs.affichees.values().iterator().next().chrono && tel.notifs.affichees.values().iterator().next().quand == ms(J + " 07:00"));
        t("prochaine alarme = fin programmée 15:00", tel.alarme.quand == ms(J + " 15:00"));
        int avant = tel.notifs.journal.size();
        new ProgrammationReceiver().onReceive(tel, new Intent(ProgrammationNative.ACTION_ECHEANCE));
        ProgrammationNative.synchroniser(tel, ligne(J, J + " 07:00", J + " 15:00", "demarre", "Samu"));
        t("idempotence : alarme rejouée et JavaScript qui confirme « démarré » : aucune notification en double", tel.notifs.journal.size() == avant && tel.notifs.affichees.size() == 1);
        t("statut : API 37, notifications et alarme exacte actives, dernière alarme enregistrée", ProgrammationNative.statut(tel).startsWith("37|1|1|" + ms(J + " 07:00") + "|"));

        System.out.println("Redémarrage du téléphone pendant le service");
        Tel apres = tel.redemarre();
        horloge(J + " 09:30");
        new ProgrammationSystemReceiver().onReceive(apres, new Intent(Intent.ACTION_BOOT_COMPLETED));
        t("alarme de fin 15:00 réarmée depuis le stockage", apres.alarme.mode.equals("exacte") && apres.alarme.quand == ms(J + " 15:00"));
        t("notification « Service en cours » réaffichée (Android l'avait effacée), chronomètre depuis 07:00", "Service en cours".equals(ongoing(apres)) && apres.notifs.affichees.values().iterator().next().quand == ms(J + " 07:00"));
        int n1 = apres.notifs.journal.size();
        new ProgrammationSystemReceiver().onReceive(apres, new Intent(Intent.ACTION_TIME_CHANGED));
        t("changement d'heure : replanifié sans doublon de notification", apres.notifs.journal.size() == n1 && apres.alarme.quand == ms(J + " 15:00"));
        new ProgrammationSystemReceiver().onReceive(apres, new Intent("android.intent.action.AIRPLANE_MODE"));
        t("action inconnue ignorée", apres.notifs.journal.size() == n1);
        horloge(J + " 15:00");
        new ProgrammationReceiver().onReceive(apres, new Intent(ProgrammationNative.ACTION_ECHEANCE));
        t("à 15:00 : « Service terminé » remplace la notification en cours (même identifiant), non persistante", apres.notifs.affichees.size() == 1 && ongoing(apres) == null && "Service terminé".equals(String.valueOf(apres.notifs.affichees.values().iterator().next().titre)));
        t("plus aucune alarme après la fin", apres.alarme.mode.equals("aucune"));
        ProgrammationNative.synchroniser(apres, "");
        t("le JavaScript clôt et retire le service : la notification de fin reste affichée", apres.notifs.affichees.size() == 1 && "Service terminé".equals(String.valueOf(apres.notifs.affichees.values().iterator().next().titre)));

        System.out.println("Téléphone éteint pendant toute la plage");
        Map<String, Object> d2 = new HashMap<>(); Tel off = new Tel(d2);
        horloge(J + " 05:00"); ProgrammationNative.synchroniser(off, ligne(J, J + " 07:00", J + " 15:00", "programme", "Condo"));
        Tel rallume = off.redemarre(); horloge(J + " 16:00");
        new ProgrammationSystemReceiver().onReceive(rallume, new Intent(Intent.ACTION_BOOT_COMPLETED));
        t("rallumé à 16:00 : une seule notification « Service terminé », sans notification de début ni alarme", rallume.notifs.affichees.size() == 1 && ongoing(rallume) == null && rallume.alarme.mode.equals("aucune"));
        new ProgrammationSystemReceiver().onReceive(rallume, new Intent(Intent.ACTION_BOOT_COMPLETED));
        t("second redémarrage : pas de nouvelle notification de fin", rallume.notifs.journal.size() == 1);

        System.out.println("Sans fin programmée, arrêt manuel, annulation, modification");
        Map<String, Object> d3 = new HashMap<>(); Tel s = new Tel(d3);
        horloge(J + " 06:00"); ProgrammationNative.synchroniser(s, ligne(J, J + " 07:00", null, "programme", "Travail"));
        horloge(J + " 07:00"); new ProgrammationReceiver().onReceive(s, new Intent(ProgrammationNative.ACTION_ECHEANCE));
        t("sans fin : notification « arrêt manuel », aucune alarme de clôture", ongoing(s) != null && s.notifs.affichees.values().iterator().next().texte.toString().contains("arrêt manuel") && s.alarme.mode.equals("aucune"));
        horloge(J + " 23:30"); ProgrammationNative.synchroniser(s, ligne(J, J + " 07:00", null, "demarre", "Travail"));
        t("23:30 : toujours ouvert, aucune clôture automatique après 14 h", ongoing(s) != null);
        horloge(J + " 23:40"); ProgrammationNative.synchroniser(s, "");
        t("arrêt manuel dans l'application : la notification en cours disparaît", s.notifs.affichees.isEmpty() && s.notifs.journal.get(s.notifs.journal.size() - 1).startsWith("cancel:"));
        Map<String, Object> d4 = new HashMap<>(); Tel a = new Tel(d4);
        horloge(J + " 06:00"); ProgrammationNative.synchroniser(a, ligne(J, J + " 07:00", J + " 15:00", "programme", "Samu"));
        ProgrammationNative.synchroniser(a, "");
        t("annulation avant le début : alarme annulée, aucune notification", a.alarme.mode.equals("aucune") && a.notifs.journal.isEmpty());
        ProgrammationNative.synchroniser(a, ligne(J, J + " 07:00", J + " 15:00", "programme", "Samu"));
        ProgrammationNative.synchroniser(a, ligne(J, J + " 07:30", J + " 15:00", "programme", "Samu"));
        t("modification du début : alarme déplacée à 07:30", a.alarme.quand == ms(J + " 07:30"));
        horloge(J + " 06:00");
        ProgrammationNative.synchroniser(a, ligne(J, J + " 07:30", J + " 15:00", "programme", "Samu") + "\n" + ligne("2026-10-14", "2026-10-14 08:00", "2026-10-14 20:00", "programme", "Condo"));
        t("deux services : l'alarme vise la plus proche", a.alarme.quand == ms(J + " 07:30"));
        horloge(J + " 07:29");
        new ProgrammationReceiver().onReceive(a, new Intent(ProgrammationNative.ACTION_ECHEANCE));
        t("alarme reçue avant l'heure (inexacte) : aucune notification, alarme réarmée", a.notifs.affichees.isEmpty() && a.alarme.quand == ms(J + " 07:30"));

        System.out.println("Notifications refusées, alarme exacte refusée, versions d'Android");
        Map<String, Object> d5 = new HashMap<>(); Tel nr = new Tel(d5); nr.notifs.autorise = false;
        horloge(J + " 06:00"); ProgrammationNative.synchroniser(nr, ligne(J, J + " 07:00", J + " 15:00", "programme", "Samu"));
        horloge(J + " 07:00"); new ProgrammationReceiver().onReceive(nr, new Intent(ProgrammationNative.ACTION_ECHEANCE));
        t("notifications refusées : aucune notification, aucune exception, alarme de fin tout de même armée", nr.notifs.affichees.isEmpty() && nr.alarme.quand == ms(J + " 15:00") && ProgrammationNative.statut(nr).split("\\|")[1].equals("0"));
        Map<String, Object> d6 = new HashMap<>(); Tel ne = new Tel(d6); ne.alarme.exactAutorise = false;
        horloge(J + " 06:00"); ProgrammationNative.synchroniser(ne, ligne(J, J + " 07:00", null, "programme", "Samu"));
        t("alarme exacte non accordée : repli inexact (setAndAllowWhileIdle) et statut le signale", ne.alarme.mode.equals("inexacte") && ProgrammationNative.statut(ne).split("\\|")[2].equals("0"));
        Map<String, Object> d7 = new HashMap<>(); Tel se = new Tel(d7); se.alarme.refuserExact = true;
        ProgrammationNative.synchroniser(se, ligne(J, J + " 07:00", null, "programme", "Samu"));
        t("SecurityException sur l'alarme exacte : repli inexact, pas de plantage", se.alarme.mode.equals("inexacte"));
        Build.VERSION.SDK_INT = 30;
        Map<String, Object> d8 = new HashMap<>(); Tel v30 = new Tel(d8); v30.alarme.exactAutorise = false; v30.notifs.autorise = true;
        ProgrammationNative.synchroniser(v30, ligne(J, J + " 07:00", null, "programme", "Samu"));
        t("Android 11 (API 30) : alarme exacte sans contrôle d'autorisation (introduit en API 31)", v30.alarme.mode.equals("exacte"));
        Build.VERSION.SDK_INT = 37;

        System.out.println("Autorisation de notifications");
        Activity act = new Activity(); ProgrammationNative.demanderNotifications(act);
        t("Android 17 : boîte système POST_NOTIFICATIONS demandée", Activity.dernieresPermissions != null && Activity.dernieresPermissions[0].equals("android.permission.POST_NOTIFICATIONS"));
        Activity.dernieresPermissions = null; Build.VERSION.SDK_INT = 32; ProgrammationNative.demanderNotifications(act);
        t("avant Android 13 : aucune demande", Activity.dernieresPermissions == null);
        Build.VERSION.SDK_INT = 37;

        System.out.println("V40.1 (E5) : alertes de limites de la journée");
        {
            String K = "2026-12-14";
            String L = K + ":AMP12|" + ms(K + " 17:30") + "|Amplitude : 12 h à 18:00|Service commencé à 06:00.\n"
                     + K + ":AMP14|" + ms(K + " 19:30") + "|Limite d’amplitude à 20:00|Dans 30 min : 14 h depuis 06:00.\n"
                     + "n'importe quoi\n2026-12-14|123|sans code|x\n" + K + ":AMP12|" + ms(K + " 17:31") + "|doublon|x";
            List<com.mesheures.app.programmation.LimitesPlan.Item> li = com.mesheures.app.programmation.LimitesPlan.parse(L);
            t("lignes invalides et doublons ignorés : 2 alertes", li.size() == 2);
            Map<String, Object> dl = new HashMap<>(); Tel tl = new Tel(dl);
            horloge(K + " 10:00"); ProgrammationNative.synchroniserLimites(tl, L);
            t("10:00 : aucune notification, alarme exacte à 17:30", tl.notifs.affichees.isEmpty() && tl.alarme.mode.equals("exacte") && tl.alarme.quand == ms(K + " 17:30"));
            horloge(K + " 17:30"); ProgrammationNative.appliquer(tl, "alarme");
            Notification n = tl.notifs.affichees.values().iterator().next();
            t("17:30 : « Amplitude : 12 h à 18:00 », canal « Limites de la journée » en importance haute, effaçable",
                tl.notifs.affichees.size() == 1 && "Amplitude : 12 h à 18:00".contentEquals(n.titre) && "mh_limites_journee".equals(n.canal) && !n.ongoing && n.autoCancel
                && tl.notifs.canaux.get("mh_limites_journee") != null && tl.notifs.canaux.get("mh_limites_journee").importance == android.app.NotificationManager.IMPORTANCE_HIGH);
            t("alarme suivante : 19:30", tl.alarme.quand == ms(K + " 19:30"));
            horloge(K + " 17:45"); ProgrammationNative.appliquer(tl, "alarme");
            t("rejouer l'alarme : pas de seconde notification", tl.notifs.journal.stream().filter(x -> x.startsWith("notify:")).count() == 1);
            Tel tr = tl.redemarre(); horloge(K + " 18:00"); ProgrammationNative.appliquer(tr, "demarrage");
            t("redémarrage : déjà notifiée, non répétée ; alarme 19:30 réarmée", tr.notifs.affichees.isEmpty() && tr.alarme.quand == ms(K + " 19:30"));
            horloge(K + " 22:00"); ProgrammationNative.appliquer(tr, "alarme");
            t("téléphone éteint jusqu'à 22:00 : l'alerte de 19:30, périmée (plus de 2 h), n'est pas notifiée", tr.notifs.affichees.isEmpty() && tr.alarme.quand == 0);
            Map<String, Object> dv = new HashMap<>(); Tel tv = new Tel(dv);
            horloge(K + " 10:00"); ProgrammationNative.synchroniserLimites(tv, L); ProgrammationNative.synchroniserLimites(tv, "");
            t("service terminé (liste vide) : alarme annulée, rien notifié", tv.alarme.quand == 0 && tv.notifs.affichees.isEmpty());
            Map<String, Object> dm = new HashMap<>(); Tel tm = new Tel(dm);
            horloge(K + " 06:00"); ProgrammationNative.synchroniser(tm, ligne(K, K + " 07:00", K + " 20:00", "programme", "Samu"));
            ProgrammationNative.synchroniserLimites(tm, L);
            t("avec un service programmé : une seule alarme, sur la plus proche (07:00)", tm.alarme.quand == ms(K + " 07:00"));
            horloge(K + " 07:00"); ProgrammationNative.appliquer(tm, "alarme");
            t("après le début du service : alarme sur la limite de 17:30 (avant la fin de 20:00) ; canal du service inchangé",
                tm.alarme.quand == ms(K + " 17:30") && "mh_service_programme".equals(tm.notifs.canal.id));
            tl.notifs.autorise = false;
        }
        Build.VERSION.SDK_INT = 37;

        String fichier = System.getProperty("mh.lignes");
        if (fichier != null) {
            System.out.println("Contrat avec le JavaScript (lignes produites par MHProgrammation.lignesAndroid)");
            String l = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(fichier)), "UTF-8");
            List<ProgrammationPlan.Item> v = ProgrammationPlan.parse(l);
            t("les 3 lignes du JavaScript sont lues par Java (démarré de nuit, programmé avec fin, programmé sans fin)", v.size() == 3);
            t("service de nuit démarré : début 12/10 22:00, fin le lendemain 04:00, état « demarre »", v.get(0).debMs == ms("2026-10-12 22:00") && v.get(0).finMs == ms("2026-10-13 04:00") && v.get(0).etat.equals("demarre"));
            t("programmé avec fin : 13/10 07:00 → 15:00 ; programmé sans fin : fin = 0", v.get(1).debMs == ms("2026-10-13 07:00") && v.get(1).finMs == ms("2026-10-13 15:00") && v.get(1).etat.equals("programme") && v.get(2).finMs == 0);
        }
        System.out.println(fails == 0 ? "\nTests Android V37.6.0 (JVM) : " + oks + " ok" : "\n" + fails + " échec(s)");
        System.exit(fails == 0 ? 0 : 1);
    }
}
