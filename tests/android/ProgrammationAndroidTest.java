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
