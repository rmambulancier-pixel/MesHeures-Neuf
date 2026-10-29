import com.mesheures.app.programmation.ProgrammationPlan;
import com.mesheures.app.widget.WidgetModele;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Collections;
import java.util.List;

/**
 * V37.8.0 : contenu du widget (WidgetModele, logique pure) exécuté dans la JVM.
 * Argument : fichier JSON produit par l'application réelle (tests/v378-widget-android.test.js), sinon résumés écrits ici.
 * Cas tirés de la capture du 22/10/2026 : données de la veille présentées comme du jour, « EN SERVICE » sans service,
 * service démarré par l'alarme sans que l'application soit ouverte.
 */
public class WidgetAndroidTest {
    static int oks = 0, fails = 0;
    static final ZoneId Z = ZoneId.of("Europe/Paris");
    static long t(String s) { return LocalDateTime.parse(s).atZone(Z).toInstant().toEpochMilli(); }
    static void ok(boolean c, String m) { if (c) { oks++; System.out.println("  ok  " + m); } else { fails++; System.out.println("FAIL  " + m); } }
    static List<ProgrammationPlan.Item> prog(String lignes) { return ProgrammationPlan.parse(lignes); }

    static String resume(String date, long genere, String jour, String prochain) {
        return "{\"schema\":\"mesheures.widget.v378\",\"version\":\"37.8.0\",\"date\":\"" + date + "\",\"genereLe\":" + genere + ","
             + "\"jour\":" + jour + ",\"prochain\":" + prochain + ","
             + "\"semaine\":{\"debut\":\"2026-10-19\",\"fin\":\"2026-10-25\",\"tteMin\":1001,\"maxMin\":2880,\"jourMaxMin\":600,\"jours\":["
             + "{\"date\":\"2026-10-19\",\"type\":\"T\",\"tteMin\":430,\"texte\":\"\"},{\"date\":\"2026-10-20\",\"type\":\"T\",\"tteMin\":630,\"texte\":\"\"},"
             + "{\"date\":\"2026-10-21\",\"type\":\"RC\",\"tteMin\":0,\"texte\":\"RC\"},{\"date\":\"2026-10-22\",\"type\":\"T\",\"tteMin\":376,\"texte\":\"\",\"enService\":true},"
             + "{\"date\":\"2026-10-23\",\"type\":\"\",\"tteMin\":0,\"texte\":\"\"},{\"date\":\"2026-10-24\",\"type\":\"\",\"tteMin\":0,\"texte\":\"\"},{\"date\":\"2026-10-25\",\"type\":\"\",\"tteMin\":0,\"texte\":\"\"}]},"
             + "\"quatorzaine\":{\"debut\":\"2026-10-19\",\"fin\":\"2026-11-01\",\"tteMin\":4135,\"objectifMin\":4200,\"restantMin\":65,\"hs25Min\":0,\"hs50Min\":0,\"brutCents\":116562},"
             + "\"releve\":{\"debut\":\"2026-10-19\",\"fin\":\"2026-11-15\",\"tteMin\":1002,\"hs25Min\":0,\"hs50Min\":0,\"brutCents\":36735,\"netCents\":28910,\"totalCents\":30990,\"provisoire\":true}}";
    }

    public static void main(String[] a) throws Exception {
        String repos21 = "{\"date\":\"2026-10-21\",\"type\":\"RC\",\"libelle\":\"Repos compensateur\",\"deb\":null,\"fin\":null,\"enService\":false,\"debutEpoch\":0,\"tteMin\":0,\"ampMin\":0,\"pauseMin\":0}";
        String auj = resume("2026-10-21", t("2026-10-21T20:00:00"), repos21, "null");

        System.out.println("Capture du 22/10 à 08h31 : résumé du 21/10 (jour de RC), service programmé démarré à 08h15 par l'alarme");
        WidgetModele.Vue v = WidgetModele.construire(auj, t("2026-10-22T08:31:00"), Z, prog("2026-10-22|" + t("2026-10-22T08:15:00") + "|" + t("2026-10-22T18:00:00") + "|programme|Travail"));
        ok("Jeudi 22 octobre".equals(v.titre), "titre = date du téléphone (« " + v.titre + " »), jamais celle du résumé");
        ok("EN SERVICE".equals(v.etat) && v.chronoDepuis == t("2026-10-22T08:15:00"), "service démarré par l'alarme : EN SERVICE, chronomètre depuis 08h15");
        ok(v.principal.equals("En service depuis 8h15") && v.detail.contains("fin programmée 18h00"), "« " + v.principal + " » · « " + v.detail + " »");
        ok(!v.principal.contains("Repos compensateur"), "le RC de la veille n'est pas présenté comme aujourd'hui");
        ok(v.perime && v.pied.equals("Données du 21/10 · ouvre MesHeures"), "pied : « " + v.pied + " »");
        ok(v.semaine.startsWith("Semaine 16h41") && v.semainePourcent == 35, "semaine du 19/10 encore valable le 22/10 : « " + v.semaine + " » (" + v.semainePourcent + " %)");
        ok(v.releveTitre.equals("Relevé 19/10 → 15/11") && v.brut.equals("367 €") && v.net.equals("289 €"), "relevé en cours : « " + v.releveTitre + " », brut « " + v.brut + " », net « " + v.net + " »");

        System.out.println("Widget « Semaine et paie » : jours de la semaine");
        ok(v.semaineTitre.equals("Semaine du 19/10") && v.semaineTotal.equals("16h41 / 48h00"), "« " + v.semaineTitre + " » · « " + v.semaineTotal + " »");
        ok(v.jours.size() == 7 && v.jours.get(0).nom.equals("Lun 19") && v.jours.get(0).valeur.equals("7h10") && v.jours.get(0).pourcent == 60, "lundi : « Lun 19 » 7h10, barre 60 % (sur 12 h)");
        ok(v.jours.get(1).depasse && v.jours.get(1).valeur.equals("10h30"), "mardi 10h30 : au-delà de 10 h, barre signalée");
        ok(v.jours.get(2).valeur.equals("RC") && v.jours.get(2).pourcent == 0, "mercredi : « RC », pas de barre");
        ok(v.jours.get(3).aujourdhui && !v.jours.get(2).aujourdhui && v.jours.get(4).valeur.equals("—"), "jeudi marqué aujourd'hui ; vendredi non saisi : « — »");

        System.out.println("Pas de service : jamais « EN SERVICE »");
        v = WidgetModele.construire(auj, t("2026-10-22T07:00:00"), Z, Collections.emptyList());
        ok(v.etat.isEmpty() && v.chronoDepuis == 0, "aucun service en cours : pastille et chronomètre masqués");
        ok(v.principal.equals("Ouvre MesHeures pour mettre à jour"), "résumé de la veille : « " + v.principal + " »");

        System.out.println("Résumé du jour (application ouverte)");
        String enService = "{\"date\":\"2026-10-22\",\"type\":\"T\",\"libelle\":\"Travail\",\"deb\":\"08:15\",\"fin\":null,\"enService\":true,\"debutEpoch\":" + t("2026-10-22T08:15:00") + ",\"tteMin\":16,\"ampMin\":16,\"pauseMin\":0}";
        String prochain = "{\"date\":\"2026-10-23\",\"libelle\":\"Travail\",\"deb\":\"08:00\",\"fin\":\"18:00\",\"source\":\"programme\"}";
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T08:31:00"), enService, prochain), t("2026-10-22T08:40:00"), Z, Collections.emptyList());
        ok("EN SERVICE".equals(v.etat) && v.principal.equals("En service depuis 8h15") && v.detail.equals("Pause 0h00 · TTE 0h16 à 8h31"), "« " + v.principal + " » · « " + v.detail + " » (TTE daté, pas de doublon du chronomètre)");
        ok(v.prochain.equals("Prochain : Demain · Travail · 8h00 → 18h00"), "« " + v.prochain + " »");
        ok(!v.perime && v.pied.isEmpty(), "résumé du jour : pas de pied (place laissée au relevé)");

        System.out.println("Fin programmée atteinte après le dernier résumé");
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T08:31:00"), enService, "null"), t("2026-10-22T18:05:00"), Z,
                prog("2026-10-22|" + t("2026-10-22T08:15:00") + "|" + t("2026-10-22T18:00:00") + "|demarre|Travail"));
        ok(v.etat.isEmpty() && v.chronoDepuis == 0 && v.principal.equals("Service terminé à 18h00"), "« " + v.principal + " » : chronomètre arrêté");

        System.out.println("Arrêt manuel dans l'application (résumé plus récent que le début programmé)");
        String arrete = "{\"date\":\"2026-10-22\",\"type\":\"T\",\"libelle\":\"Travail\",\"deb\":\"08:15\",\"fin\":\"12:00\",\"enService\":false,\"debutEpoch\":0,\"tteMin\":225,\"ampMin\":225,\"pauseMin\":0}";
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T12:00:30"), arrete, "null"), t("2026-10-22T12:10:00"), Z,
                prog("2026-10-22|" + t("2026-10-22T08:15:00") + "|0|demarre|Travail"));
        ok(v.etat.isEmpty() && v.principal.equals("Travail · 8h15 → 12h00") && v.detail.equals("TTE 3h45 · amplitude 3h45"), "le résumé de l'application prime : « " + v.principal + " »");

        System.out.println("Semaine et relevé périmés");
        v = WidgetModele.construire(auj, t("2026-11-16T09:00:00"), Z, Collections.emptyList());
        ok(v.semaine.isEmpty() && v.semainePourcent == -1 && v.releveTitre.isEmpty() && v.brut.isEmpty() && v.jours.isEmpty() && v.semaineTitre.isEmpty(), "16/11 : semaine, jours et relevé du résumé masqués (plus en cours)");
        String depasse = auj.replace("\"tteMin\":1001", "\"tteMin\":3075");
        v = WidgetModele.construire(depasse, t("2026-10-22T09:00:00"), Z, Collections.emptyList());
        ok(v.semaineDepassee && v.semainePourcent == 100 && v.semaine.equals("Semaine 51h15 / 48h00"), "semaine à 51h15 : barre pleine, signalée dépassée");

        System.out.println("V37.8.1-B : bandeau Quatorzaine (capture du 28/10, 23h32 : 68h55 / 70h00, restant 1h05, 1 165,62 € brut)");
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T12:00:30"), arrete, "null"), t("2026-10-22T12:10:00"), Z, Collections.emptyList());
        ok(v.quatorzaineTitre.equals("Quatorzaine 19/10 → 01/11") && v.quatorzaineTotal.equals("68h55 / 70h00"), "« " + v.quatorzaineTitre + " » · « " + v.quatorzaineTotal + " »");
        ok(v.quatorzainePourcent == 98, "barre : 68h55 sur 70h00 = 98 % (" + v.quatorzainePourcent + " %)");
        ok(v.quatorzaineDetail.equals("Restant 1h05 · HS 25 % 0h00 · HS 50 % 0h00") && v.quatorzaineBrut.equals("1 166 € brut") && v.quatorzaineMontant.equals("1 166 €"), "« " + v.quatorzaineDetail + " » · « " + v.quatorzaineBrut + " »");
        String hs = resume("2026-10-22", t("2026-10-22T12:00:30"), arrete, "null").replace("\"tteMin\":4135,\"objectifMin\":4200,\"restantMin\":65,\"hs25Min\":0,\"hs50Min\":0", "\"tteMin\":4500,\"objectifMin\":4200,\"restantMin\":0,\"hs25Min\":300,\"hs50Min\":0");
        v = WidgetModele.construire(hs, t("2026-10-22T12:10:00"), Z, Collections.emptyList());
        ok(v.quatorzainePourcent == 100 && v.quatorzaineTotal.equals("75h00 / 70h00") && v.quatorzaineDetail.equals("Restant 0h00 · HS 25 % 5h00 · HS 50 % 0h00"), "au-delà de 70 h : barre pleine, « " + v.quatorzaineDetail + " »");
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T12:00:30"), arrete, "null").replace(",\"brutCents\":116562}", ",\"brutCents\":null}"), t("2026-10-22T12:10:00"), Z, Collections.emptyList());
        ok(v.quatorzainePourcent == 98 && v.quatorzaineBrut.isEmpty() && v.quatorzaineMontant.isEmpty(), "brut inconnu : bandeau sans montant (jamais « 0 € »)");
        v = WidgetModele.construire(auj, t("2026-11-02T09:00:00"), Z, Collections.emptyList());
        ok(v.quatorzainePourcent == -1 && v.quatorzaineTitre.isEmpty() && v.quatorzaineDetail.isEmpty(), "02/11 : quatorzaine du 19/10 terminée, bandeau masqué");
        v = WidgetModele.construire(auj, t("2026-10-31T09:00:00"), Z, Collections.emptyList());
        ok(v.quatorzainePourcent == 98 && v.perime, "31/10, résumé du 21/10 : quatorzaine encore en cours, bandeau affiché (pied « Données du 21/10 »)");
        String sansQ = auj.replaceAll("\"quatorzaine\":\\{[^}]*\\},", "");
        v = WidgetModele.construire(sansQ, t("2026-10-22T09:00:00"), Z, Collections.emptyList());
        ok(!sansQ.contains("quatorzaine") && v.quatorzainePourcent == -1 && v.quatorzaineTitre.isEmpty(), "résumé sans quatorzaine (application 37.8.1-A) : bandeau masqué, rien d'autre ne change");

        System.out.println("Résumé absent, ancien ou illisible");
        for (String raw : new String[]{null, "", "{", "{\"version\":\"34.1.2\",\"source\":\"MH30DataEngine\",\"tteJourMin\":0}"}) {
            v = WidgetModele.construire(raw, t("2026-10-22T09:00:00"), Z, Collections.emptyList());
            ok(v.perime && v.principal.equals("Ouvre MesHeures pour afficher tes heures") && v.semaine.isEmpty() && v.brut.isEmpty(), "résumé " + (raw == null ? "absent" : "« " + (raw.length() > 20 ? raw.substring(0, 20) + "… »" : raw + " »")) + " : rien d'inventé");
        }

        System.out.println("Formats");
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T08:31:00"), arrete, prochain).replace("36735", "312196"), t("2026-10-22T12:10:00"), Z, Collections.emptyList());
        ok(v.brut.equals("3 122 €"), "3 121,96 € → « 3 122 € » (espace fine insécable) : « " + v.brut + " »");
        ok(WidgetModele.construire(resume("2026-10-22", 0, arrete, prochain.replace("2026-10-23", "2026-10-24")), t("2026-10-22T12:10:00"), Z, Collections.emptyList()).prochain.equals("Prochain : Sam. 24/10 · Travail · 8h00 → 18h00"), "prochain service à J+2 : « Sam. 24/10 »");

        if (a.length > 0 && Files.exists(Paths.get(a[0]))) {
            System.out.println("Résumé produit par l'application réelle (référence 10/09/2026)");
            String reel = new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8");
            v = WidgetModele.construire(reel, t("2026-09-10T12:05:00"), Z, Collections.emptyList());
            ok(!v.perime && v.releveTitre.equals("Relevé 24/08 → 20/09") && v.releve.startsWith("TTE 167h55 · HS 25 % 32h00 · HS 50 % 30h55"), "« " + v.releveTitre + " » · « " + v.releve + " »");
            ok(v.brut.endsWith("€") && v.net.endsWith("€") && v.semaine.startsWith("Semaine "), "brut « " + v.brut + " », net « " + v.net + " », « " + v.semaine + " »");
            ok(v.quatorzaineTitre.equals("Quatorzaine 07/09 → 20/09") && v.quatorzainePourcent >= 0 && v.quatorzaineDetail.startsWith("Restant ") && v.quatorzaineBrut.endsWith("€ brut"),
               "quatorzaine : « " + v.quatorzaineTitre + " » « " + v.quatorzaineTotal + " » · « " + v.quatorzaineDetail + " » · « " + v.quatorzaineBrut + " »");
        }
        System.out.println(fails == 0 ? "\nTests widget (JVM) : " + oks + " ok" : "\n" + fails + " échec(s)");
        System.exit(fails == 0 ? 0 : 1);
    }
}
