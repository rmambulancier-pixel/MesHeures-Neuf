import com.mesheures.app.widget.WidgetModele;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.ZoneId;
import java.util.Collections;

/**
 * V37.8.1-D : affiche ce que le widget montrerait pour un résumé de l'application, à un instant donné (estimation au fil
 * du chronomètre comprise). Utilisé par tests/v378-widget.browser.js pour comparer l'estimation au calcul réel de
 * l'application quelques heures plus tard.
 * Arguments : fichier du résumé (JSON), instant (epoch en millisecondes). Sortie : une ligne « champ=valeur » par champ.
 */
public class WidgetEstimation {
    public static void main(String[] a) throws Exception {
        String json = new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8");
        WidgetModele.Vue v = WidgetModele.construire(json, Long.parseLong(a[1]), ZoneId.of("Europe/Paris"), Collections.emptyList());
        System.out.println("estimationMin=" + v.estimationMin);
        System.out.println("estimationEnCours=" + v.estimationEnCours);
        System.out.println("detail=" + v.detail);
        System.out.println("semaineTotal=" + v.semaineTotal);
        System.out.println("quatorzaineTotal=" + v.quatorzaineTotal);
        System.out.println("quatorzaineDetail=" + v.quatorzaineDetail);
        System.out.println("quatorzaineMontant=" + v.quatorzaineMontant);
        System.out.println("releve=" + v.releve);
        System.out.println("brut=" + v.brut);
        System.out.println("net=" + v.net);
        System.out.println("releveNet=" + v.releveNet);
    }
}
