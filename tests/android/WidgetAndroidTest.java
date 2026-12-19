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
        ok(v.semaine.startsWith("Semaine ≈ 16h57") && v.semainePourcent == 35, "semaine du 19/10 encore valable le 22/10, + 16 min estimées depuis 08h15 (V37.8.1-D) : « " + v.semaine + " » (" + v.semainePourcent + " %)");
        ok(v.releveTitre.equals("Relevé 19/10 → 15/11 · estimé") && v.brut.equals("367 €") && v.net.equals("289 €"), "relevé en cours : « " + v.releveTitre + " », brut « " + v.brut + " », net « " + v.net + " »");

        System.out.println("Widget « Semaine et paie » : jours de la semaine");
        ok(v.semaineTitre.equals("Semaine du 19/10") && v.semaineTotal.equals("≈ 16h57 / 48h00"), "« " + v.semaineTitre + " » · « " + v.semaineTotal + " »");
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
        ok("EN SERVICE".equals(v.etat) && v.principal.equals("En service depuis 8h15") && v.detail.equals("Pause 0h00 · TTE ≈ 0h25 · calcul 8h31"), "« " + v.principal + " » · « " + v.detail + " » (TTE estimé 9 min après le calcul de 8h31, daté)");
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
        ok(v.quatorzaineDetail.equals("Restant 1h05 · HS 25 % 0h00 · HS 50 % 0h00") && v.quatorzaineDetailCourt.equals("Restant 1h05 · HS 0h00") && v.quatorzaineBrut.equals("1 166 € brut") && v.quatorzaineMontant.equals("1 166 €"), "« " + v.quatorzaineDetail + " » · « " + v.quatorzaineBrut + " »");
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

        System.out.println("V39.0.2 : minimum de 4h30 pendant le service (diagnostic du 03/12 : service depuis 9h45, calcul à 12h40)");
        ok(WidgetModele.tteService(175, 270, 270).equals("travaillé 2h55 · compté 4h30 (minimum)"), "2h55 travaillées, minimum 4h30 : les deux affichés");
        ok(WidgetModele.tteService(300, 300, 270).equals("TTE 5h00"), "minimum dépassé : TTE seul");
        ok(WidgetModele.tteService(175, 175, 0).equals("TTE 2h55"), "sans minimum : TTE seul");
        {
            String s3 = "{\"date\":\"2026-12-03\",\"type\":\"T\",\"libelle\":\"Travail\",\"deb\":\"09:45\",\"fin\":null,\"enService\":true,\"debutEpoch\":" + t("2026-12-03T09:45:00") + ",\"tteMin\":270,\"ampMin\":175,\"pauseMin\":0,\"ttePlancherMin\":270,\"pauses\":[]}";
            String d3 = "{\"schema\":\"mesheures.widget.v378\",\"version\":\"39.0.2\",\"date\":\"2026-12-03\",\"genereLe\":" + t("2026-12-03T12:40:00") + ",\"jour\":" + s3 + ",\"prochain\":null}";
            WidgetModele.Vue v3 = WidgetModele.construire(d3, t("2026-12-03T12:40:20"), Z, Collections.emptyList());
            ok("EN SERVICE".equals(v3.etat) && v3.detail.equals("Pause 0h00 · travaillé 2h55 · compté 4h30 (minimum) à 12h40"), "widget Service : « " + v3.detail + " » (avant : « TTE 4h30 à 12h40 »)");
        }

        System.out.println("V37.8.1-D : estimation au fil du chronomètre (capture du 29/10 : calcul à 14h19, en service depuis 8h10)");
        String srv = "{\"date\":\"2026-10-29\",\"type\":\"T\",\"libelle\":\"Travail\",\"deb\":\"08:10\",\"fin\":null,\"enService\":true,\"debutEpoch\":" + t("2026-10-29T08:10:00") + ",\"tteMin\":339,\"ampMin\":369,\"pauseMin\":30,\"ttePlancherMin\":0,\"pauses\":[[" + t("2026-10-29T12:00:00") + "," + t("2026-10-29T12:30:00") + "],[" + t("2026-10-29T14:45:00") + "," + t("2026-10-29T15:00:00") + "]]}";
        String q29 = "{\"schema\":\"mesheures.widget.v378\",\"version\":\"37.8.1\",\"date\":\"2026-10-29\",\"genereLe\":" + t("2026-10-29T14:19:00") + ",\"jour\":" + srv + ",\"prochain\":null,\"semaine\":{\"debut\":\"2026-10-26\",\"fin\":\"2026-11-01\",\"tteMin\":1794,\"maxMin\":2880,\"jourMaxMin\":600,\"jours\":[{\"date\":\"2026-10-29\",\"type\":\"T\",\"tteMin\":339,\"texte\":\"\",\"enService\":true}]},\"quatorzaine\":{\"debut\":\"2026-10-19\",\"fin\":\"2026-11-01\",\"tteMin\":4474,\"objectifMin\":4200,\"restantMin\":0,\"hs25Min\":274,\"hs50Min\":0,\"brutCents\":127300,\"hs25MaxMin\":960,\"tauxHeureCents\":{\"nor\":1700,\"h25\":2125,\"h50\":2550}},\"releve\":{\"debut\":\"2026-10-19\",\"fin\":\"2026-11-15\",\"tteMin\":4474,\"hs25Min\":274,\"hs50Min\":0,\"brutCents\":127300,\"netCents\":100567,\"totalCents\":110000,\"provisoire\":true}}";
        v = WidgetModele.construire(q29, t("2026-10-29T14:19:30"), Z, Collections.emptyList());
        ok(!v.estimation && v.estimationEnCours && v.detail.equals("Pause 0h30 · TTE 5h39 à 14h19") && v.quatorzaineTotal.equals("74h34 / 70h00"), "juste après le calcul : valeurs de l'application, sans « ≈ » (« " + v.detail + " »)");
        v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList());
        ok(v.estimation && v.estimationMin == 21 && v.detail.equals("Pause 0h30 · TTE ≈ 6h00 · calcul 14h19"), "14h40 : + 21 min, « " + v.detail + " »");
        ok(v.semaineTotal.equals("≈ 30h15 / 48h00") && v.jours.get(0).valeur.equals("≈ 6h00"), "semaine « " + v.semaineTotal + " », jour « " + v.jours.get(0).valeur + " »");
        ok(v.quatorzaineTotal.equals("≈ 74h55 / 70h00") && v.quatorzaineDetail.equals("≈ Restant 0h00 · HS 25 % 4h55 · HS 50 % 0h00") && v.quatorzaineDetailCourt.equals("≈ HS 25 % 4h55 · HS 50 % 0h00"), "quatorzaine « " + v.quatorzaineTotal + " » · « " + v.quatorzaineDetail + " »");
        ok(v.quatorzaineMontant.equals("≈ 1 280 €"), "brut : 1 273,00 € + 21 min de HS 25 % à 21,25 €/h = 1 280,44 € → « " + v.quatorzaineMontant + " »");
        ok(v.releveTitre.endsWith(" · estimé") && v.releve.equals("≈ TTE 74h55 · HS 25 % 4h55 · HS 50 % 0h00") && v.brut.equals("≈ 1 280 €") && v.net.equals("≈ 1 012 €"),
           "relevé « " + v.releve + " », brut « " + v.brut + " », net « " + v.net + " » (coefficient du net conservé)");
        System.out.println("V37.9.1-D : net du relevé en cours (4 semaines) sur le widget Service");
        v = WidgetModele.construire(q29, t("2026-10-29T14:19:30"), Z, Collections.emptyList());
        ok(v.releveNetTitre.equals("Relevé 19/10 → 15/11") && v.releveNet.equals("1\u202F100\u00A0€ net"), "juste après le calcul : « " + v.releveNetTitre + " » « " + v.releveNet + " » (total versé de l'application, sans « ≈ »)");
        v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList());
        ok(v.releveNet.equals("≈ 1\u202F106\u00A0€ net"), "14h40 : 1 100,00 € + 21 min de HS 25 % (7,44 € brut × 0,79) = 1 105,88 € → « " + v.releveNet + " »");
        String bul = q29.replace("\"totalCents\":110000,", "\"totalCents\":110000,\"bulletinNetCents\":262144,");
        v = WidgetModele.construire(bul, t("2026-10-29T14:40:00"), Z, Collections.emptyList());
        ok(!bul.equals(q29) && v.releveNet.equals("2\u202F621\u00A0€ net payé"), "bulletin du relevé importé : il fait foi, sans « ≈ » : « " + v.releveNet + " »");
        String sansNet = q29.replace("\"netCents\":100567,\"totalCents\":110000,", "");
        v = WidgetModele.construire(sansNet, t("2026-10-29T14:40:00"), Z, Collections.emptyList());
        ok(!sansNet.equals(q29) && v.releveNetTitre.isEmpty() && v.releveNet.isEmpty(), "coefficient du net non réglé (pas de net) : ligne masquée, rien d'inventé");
        System.out.println("V38.0.0 : bouton « Pause » / « Reprise » du widget (journal des actions)");
        {
            java.util.function.Function<String, java.util.List<com.mesheures.app.programmation.ActionsPlan.Entree>> J = com.mesheures.app.programmation.ActionsPlan::parse;
            String K = "2026-10-29";
            v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList(), J.apply(""));
            ok(v.actionLibelle.equals("Pause") && v.actionType == 'P' && v.actionCle.equals(K) && v.etat.equals("EN SERVICE") && v.estimationMin == 21, "en service : bouton « Pause » pour le service du " + v.actionCle + ", estimation inchangée (+ 21 min)");
            v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList(), J.apply(K + "|P|" + t("2026-10-29T14:30:00")));
            ok(v.etat.equals("EN PAUSE") && v.principal.equals("En pause depuis 14h30") && v.actionLibelle.equals("Reprise") && v.actionType == 'R' && v.chronoDepuis == t("2026-10-29T08:10:00"),
               "pause ouverte à 14h30 : « " + v.etat + " », « " + v.principal + " », bouton « " + v.actionLibelle + " »");
            ok(v.estimationMin == 11 && v.estimationEnCours && v.detail.equals("Pause 0h40 · TTE ≈ 5h50 · calcul 14h19"), "la pause en cours est déduite : + 11 min (21 − 10), « " + v.detail + " »");
            v = WidgetModele.construire(q29, t("2026-10-29T14:50:00"), Z, Collections.emptyList(), J.apply(K + "|P|" + t("2026-10-29T14:30:00") + "\n" + K + "|R|" + t("2026-10-29T14:40:00")));
            ok(v.etat.equals("EN SERVICE") && v.actionLibelle.equals("Pause") && v.estimationMin == 16, "pause 14h30 → 14h40 terminée, puis pause saisie 14h45 : + 16 min (31 − 10 − 5), bouton « Pause »");
            v = WidgetModele.construire(q29, t("2026-10-29T16:00:00"), Z, Collections.emptyList(), J.apply(K + "|P|" + t("2026-10-29T14:30:00") + "\n" + K + "|R|" + t("2026-10-29T14:40:00") + "\n" + K + "|F|" + t("2026-10-29T15:10:00")));
            ok(v.etat.isEmpty() && v.chronoDepuis == 0 && v.principal.equals("Service terminé à 15h10") && v.actionLibelle.isEmpty() && !v.estimationEnCours && v.estimationMin == 26
               && v.detail.equals("TTE ≈ 6h05 · ouvre MesHeures pour confirmer"), "fin de service à 15h10 (notification) : estimation arrêtée à 15h10 (+ 26 min), « " + v.principal + " » « " + v.detail + " »");
            v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList(), J.apply(K + "|P|" + t("2026-10-29T14:00:00")));
            ok(v.etat.equals("EN PAUSE") && v.estimationMin == 0 && !v.estimation, "pause ouverte avant le dernier calcul de l'application : le TTE n'avance pas pendant la pause");
            String repos38 = q29.replace("\"enService\":true,\"debutEpoch\":" + t("2026-10-29T08:10:00"), "\"enService\":false,\"debutEpoch\":0");
            v = WidgetModele.construire(repos38, t("2026-10-29T18:00:00"), Z, Collections.emptyList(), J.apply(K + "|P|" + t("2026-10-29T14:30:00")));
            ok(v.actionLibelle.isEmpty() && v.actionCle.isEmpty() && !v.etat.equals("EN PAUSE"), "pas de service en cours : aucun bouton, journal sans effet");
            v = WidgetModele.construire(repos38, t("2026-10-29T18:00:00"), Z, prog("2026-10-29|" + t("2026-10-29T17:00:00") + "|0|demarre|Travail"), J.apply("2026-10-29|P|" + t("2026-10-29T17:40:00")));
            ok(v.etat.equals("EN PAUSE") && v.actionCle.equals(K) && v.actionType == 'R' && v.estimationMin == 40, "service démarré par l'alarme à 17h00, pause à 17h40 : « En pause », + 40 min");
            v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList(), J.apply("2026-10-28|P|" + t("2026-10-28T14:30:00")));
            ok(v.etat.equals("EN SERVICE") && v.estimationMin == 21, "journal d'un autre service : ignoré");
            v = WidgetModele.construire(q29, t("2026-10-29T14:40:00"), Z, Collections.emptyList());
            ok(v.actionLibelle.equals("Pause") && v.estimationMin == 21, "sans journal (appel de 37.9) : mêmes valeurs qu'avant, bouton « Pause »");
        }
        v = WidgetModele.construire(q29, t("2026-10-29T15:10:00"), Z, Collections.emptyList());
        ok(v.estimationMin == 36 && v.detail.equals("Pause 0h45 · TTE ≈ 6h15 · calcul 14h19"), "pause saisie 14h45 → 15h00 déduite : + 36 min (51 − 15), « " + v.detail + " »");
        String q69 = q29.replace("\"tteMin\":4474,\"objectifMin\":4200,\"restantMin\":0,\"hs25Min\":274", "\"tteMin\":4170,\"objectifMin\":4200,\"restantMin\":30,\"hs25Min\":0");
        v = WidgetModele.construire(q69, t("2026-10-29T15:34:00"), Z, Collections.emptyList());
        ok(v.estimationMin == 60 && v.quatorzaineTotal.equals("≈ 70h30 / 70h00") && v.quatorzaineDetail.equals("≈ Restant 0h00 · HS 25 % 0h30 · HS 50 % 0h00") && v.quatorzaineMontant.equals("≈ 1 292 €"),
           "palier franchi : 69h30 + 60 min = 30 min normales + 30 min HS 25 % (brut + 8,50 + 10,63 €) : « " + v.quatorzaineDetail + " » « " + v.quatorzaineMontant + " »");
        String q955 = q29.replace("\"tteMin\":4474,\"objectifMin\":4200,\"restantMin\":0,\"hs25Min\":274", "\"tteMin\":5150,\"objectifMin\":4200,\"restantMin\":0,\"hs25Min\":950");
        v = WidgetModele.construire(q955, t("2026-10-29T14:40:00"), Z, Collections.emptyList());
        ok(v.quatorzaineDetail.equals("≈ Restant 0h00 · HS 25 % 16h00 · HS 50 % 0h11"), "plafond des HS 25 % (16 h) atteint : la suite en HS 50 % : « " + v.quatorzaineDetail + " »");
        v = WidgetModele.construire(q29, t("2026-10-29T17:00:00"), Z, prog("2026-10-29|" + t("2026-10-29T08:10:00") + "|" + t("2026-10-29T16:00:00") + "|demarre|Travail"));
        ok(v.estimationMin == 86 && !v.estimationEnCours && v.principal.equals("Service terminé à 16h00") && v.detail.equals("TTE ≈ 7h05 · ouvre MesHeures pour confirmer"),
           "fin programmée 16h00 atteinte : estimation arrêtée à 16h00 (+ 86 min), « " + v.principal + " » « " + v.detail + " »");
        String nouveau = q29.replace("\"genereLe\":" + t("2026-10-29T14:19:00"), "\"genereLe\":" + t("2026-10-29T15:30:00")).replace("\"tteMin\":339", "\"tteMin\":396");
        v = WidgetModele.construire(nouveau, t("2026-10-29T15:30:10"), Z, Collections.emptyList());
        ok(!v.estimation && v.detail.equals("Pause 0h30 · TTE 6h36 à 15h30") && !v.semaineTotal.startsWith("≈"), "application ouverte à 15h30 : calcul officiel, plus de « ≈ » (« " + v.detail + " »)");
        String repos = q29.replace("\"enService\":true,\"debutEpoch\":" + t("2026-10-29T08:10:00"), "\"enService\":false,\"debutEpoch\":0");
        v = WidgetModele.construire(repos, t("2026-10-29T18:00:00"), Z, Collections.emptyList());
        ok(!v.estimation && !v.estimationEnCours && !v.quatorzaineTotal.startsWith("≈"), "pas de service en cours : rien d'estimé");
        v = WidgetModele.construire(repos, t("2026-10-29T18:00:00"), Z, prog("2026-10-29|" + t("2026-10-29T17:00:00") + "|0|demarre|Travail"));
        ok(v.estimationMin == 60 && v.estimationEnCours && v.detail.equals("TTE ≈ 1h00 · arrêt manuel") && v.quatorzaineTotal.equals("≈ 75h34 / 70h00"), "service démarré par l'alarme à 17h00, application fermée : + 60 min, « " + v.detail + " »");

        String nuit = q29.replace("\"genereLe\":" + t("2026-10-29T14:19:00"), "\"genereLe\":" + t("2026-10-29T23:50:00")).replace("\"pauses\":[[", "\"pausesX\":[[");
        v = WidgetModele.construire(nuit, t("2026-10-30T00:30:00"), Z, Collections.emptyList());
        ok("EN SERVICE".equals(v.etat) && v.estimationMin == 40 && v.pied.isEmpty() && v.detail.startsWith("Pause 0h30 · TTE ≈ 6h19"), "service de nuit, calcul à 23h50 la veille, 00h30 : toujours en service, + 40 min (« " + v.detail + " »)");
        v = WidgetModele.construire(nuit, t("2026-10-31T00:30:00"), Z, Collections.emptyList());
        ok(!"EN SERVICE".equals(v.etat) && v.estimationMin == 0 && v.perime, "plus de 24 h après le calcul : plus d'estimation, « " + v.principal + " »");

        System.out.println("V37.9.0 : nuit, journée et dimanche dans l'estimation du brut");
        String regles = ",\"regles\":{\"nuit\":[1260,360],\"idajSeuilMin\":0,\"fenetresRepas\":[[690,840]]}}";
        String q29r = q29.replace("\"tauxHeureCents\":{\"nor\":1700,\"h25\":2125,\"h50\":2550}", "\"tauxHeureCents\":{\"nor\":1700,\"h25\":2125,\"h50\":2550,\"nuit\":425,\"fer\":1700,\"idaj\":1700,\"ir\":530,\"dim\":2000,\"hab\":216}");
        q29r = q29r.substring(0, q29r.length() - 1) + regles;
        String soir = q29r.replace("\"genereLe\":" + t("2026-10-29T14:19:00"), "\"genereLe\":" + t("2026-10-29T20:30:00"));
        v = WidgetModele.construire(soir, t("2026-10-29T21:30:00"), Z, Collections.emptyList());
        ok(v.estimationMin == 60 && v.quatorzaineMontant.equals("≈ 1 296 €"), "20h30 → 21h30 : 60 min de HS 25 % (21,25 €) + 30 min de nuit après 21h (2,13 €) : « " + v.quatorzaineMontant + " »");
        String reposR = q29r.replace("\"enService\":true,\"debutEpoch\":" + t("2026-10-29T08:10:00"), "\"enService\":false,\"debutEpoch\":0");
        v = WidgetModele.construire(reposR, t("2026-11-01T10:00:00"), Z, prog("2026-11-01|" + t("2026-11-01T08:00:00") + "|0|demarre|Travail"));
        ok(v.estimationMin == 120 && v.quatorzaineMontant.equals("≈ 1 338 €"), "dimanche 01/11, service démarré par l'alarme à 8h : 2 h de HS 25 % (42,50 €) + prime dimanche (20 €) + habillage (2,16 €) : « " + v.quatorzaineMontant + " »");

        System.out.println("Résumé absent, ancien ou illisible");
        for (String raw : new String[]{null, "", "{", "{\"version\":\"34.1.2\",\"source\":\"MH30DataEngine\",\"tteJourMin\":0}"}) {
            v = WidgetModele.construire(raw, t("2026-10-22T09:00:00"), Z, Collections.emptyList());
            ok(v.perime && v.principal.equals("Ouvre MesHeures pour afficher tes heures") && v.semaine.isEmpty() && v.brut.isEmpty(), "résumé " + (raw == null ? "absent" : "« " + (raw.length() > 20 ? raw.substring(0, 20) + "… »" : raw + " »")) + " : rien d'inventé");
        }

        System.out.println("Formats");
        v = WidgetModele.construire(resume("2026-10-22", t("2026-10-22T08:31:00"), arrete, prochain).replace("36735", "312196"), t("2026-10-22T12:10:00"), Z, Collections.emptyList());
        ok(v.brut.equals("3 122 €"), "3 121,96 € → « 3 122 € » (espace fine insécable) : « " + v.brut + " »");
        ok(WidgetModele.construire(resume("2026-10-22", 0, arrete, prochain.replace("2026-10-23", "2026-10-24")), t("2026-10-22T12:10:00"), Z, Collections.emptyList()).prochain.equals("Prochain : Sam. 24/10 · Travail · 8h00 → 18h00"), "prochain service à J+2 : « Sam. 24/10 »");

        System.out.println("V40.1.2 (constaté le 19/12) : résumé de la veille, ligne du jour préparée d'avance par l'application");
        {
            String hier = "{\"date\":\"2026-12-18\",\"type\":\"T\",\"libelle\":\"Service\",\"deb\":\"09:30\",\"fin\":\"18:30\",\"enService\":false,\"debutEpoch\":0,\"tteMin\":480,\"ampMin\":540,\"pauseMin\":60}";
            String sem = "\"semaine\":{\"debut\":\"2026-12-14\",\"fin\":\"2026-12-20\",\"tteMin\":2400,\"maxMin\":2880,\"jourMaxMin\":600,\"jours\":[]}";
            String quat = "\"quatorzaine\":{\"debut\":\"2026-12-07\",\"fin\":\"2026-12-20\",\"tteMin\":3990,\"objectifMin\":4200,\"restantMin\":210,\"hs25Min\":0,\"hs50Min\":0}";
            String jour19 = "{\"date\":\"2026-12-19\",\"type\":\"T\",\"libelle\":\"Service\",\"deb\":\"06:20\",\"fin\":\"18:30\",\"enService\":false,\"debutEpoch\":0,\"tteMin\":0,\"ampMin\":0,\"pauseMin\":0}";
            String base = "{\"schema\":\"mesheures.widget.v378\",\"version\":\"40.1.2\",\"date\":\"2026-12-18\",\"genereLe\":" + t("2026-12-18T18:40:00") + ",\"jour\":" + hier
                + ",\"prochain\":{\"date\":\"2026-12-19\",\"libelle\":\"Service\",\"deb\":\"06:20\",\"fin\":\"18:30\"}," + sem + "," + quat;
            String avance = ",\"avance\":[{\"date\":\"2026-12-19\",\"jour\":" + jour19 + ",\"prochain\":{\"date\":\"2026-12-20\",\"libelle\":\"Service\",\"deb\":\"07:00\",\"fin\":\"19:00\"}," + sem + "," + quat + "}]";
            List<ProgrammationPlan.Item> demarre = prog("2026-12-19|" + t("2026-12-19T06:20:00") + "|" + t("2026-12-19T18:30:00") + "|demarre|Service");

            WidgetModele.Vue s0 = WidgetModele.construire(base + "}", t("2026-12-19T06:25:00"), Z, demarre);
            ok(s0.perime && s0.principal.equals("En service depuis 6h20") && s0.prochain.isEmpty(),
               "cause (avant V40.1.2) : sans ligne préparée, résumé de la veille = périmé, barres et prochain masqués (Sem. " + s0.semainePourcent + " %, Quat. " + s0.quatorzainePourcent + " % pourtant calculés)");

            WidgetModele.Vue m = WidgetModele.construire(base + avance + "}", t("2026-12-19T05:30:00"), Z, Collections.emptyList());
            ok(!m.perime && m.prepare && m.principal.equals("Service · 6h20 → 18h30") && m.prochain.equals("Prochain : Demain · Service · 7h00 → 19h00"),
               "5 h 30, application pas encore ouverte : « " + m.principal + " », « " + m.prochain + " »");
            ok(m.semainePourcent == 83 && m.quatorzainePourcent == 95 && m.semaineTotal.equals("40h00 / 48h00") && m.quatorzaineTotal.equals("66h30 / 70h00"),
               "barres sans estimation avant le service : Sem. " + m.semaineTotal + " (" + m.semainePourcent + " %), Quat. " + m.quatorzaineTotal + " (" + m.quatorzainePourcent + " %)");

            WidgetModele.Vue e = WidgetModele.construire(base + avance + "}", t("2026-12-19T06:25:00"), Z, demarre);
            ok(!e.perime && "EN SERVICE".equals(e.etat) && e.principal.equals("En service depuis 6h20") && e.prochain.equals("Prochain : Demain · Service · 7h00 → 19h00"),
               "6 h 25, service démarré par Android : « " + e.principal + " », « " + e.prochain + " »");
            ok(e.semainePourcent == 84 && e.quatorzainePourcent == 95 && e.semaineTotal.startsWith("≈ ") && e.quatorzaineTotal.startsWith("≈ "),
               "barres avec l'estimation du service en cours : Sem. " + e.semaineTotal + " (" + e.semainePourcent + " %), Quat. " + e.quatorzaineTotal + " (" + e.quatorzainePourcent + " %)");

            WidgetModele.Vue autre = WidgetModele.construire(base + avance.replace("2026-12-19\",\"jour", "2026-12-21\",\"jour") + "}", t("2026-12-19T05:30:00"), Z, Collections.emptyList());
            ok(autre.perime && autre.principal.equals("Ouvre MesHeures pour mettre à jour"), "ligne préparée pour un autre jour : jamais utilisée pour aujourd'hui");
            WidgetModele.Vue veille = WidgetModele.construire(base + avance + "}", t("2026-12-18T20:00:00"), Z, Collections.emptyList());
            ok(!veille.prepare && veille.principal.equals("Service · 9h30 → 18h30"), "résumé du jour : la ligne préparée n'est pas consultée");
        }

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
