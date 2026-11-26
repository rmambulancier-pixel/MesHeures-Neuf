import com.mesheures.app.affichage.AffichagePlan;

/* V39.0.0 — option « Texte plus grand » : calcul du zoom du WebView (AffichagePlan). */
public class AffichageAndroidTest {
    static int fails = 0;
    static void eq(String n, int attendu, int obtenu) {
        if (attendu == obtenu) System.out.println("  ok  " + n);
        else { fails++; System.out.println("FAIL  " + n + " : attendu " + attendu + ", obtenu " + obtenu); }
    }
    public static void main(String[] a) {
        eq("choix 100 / 115 / 130 gardés", 115, AffichagePlan.choix(115));
        eq("choix 130 gardé", 130, AffichagePlan.choix(130));
        eq("choix inconnu : normal (100)", 100, AffichagePlan.choix(250));
        eq("téléphone normal, normal : 100 %", 100, AffichagePlan.zoom(100, 100));
        eq("police système 1,15, normal : la taille du système reste (115 %)", 115, AffichagePlan.zoom(115, 100));
        eq("police système 1,15, plus grand : 132 %", 132, AffichagePlan.zoom(115, 115));
        eq("police système 1,15, très grand : 150 %", 150, AffichagePlan.zoom(115, 130));
        eq("base aberrante : prise à 100", 130, AffichagePlan.zoom(0, 130));
        eq("borne haute 300", 300, AffichagePlan.zoom(300, 130));
        System.exit(fails == 0 ? 0 : 1);
    }
}
