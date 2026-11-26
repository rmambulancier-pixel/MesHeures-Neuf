import com.mesheures.app.diagnostic.JournalPlan;

/* V38.0.0 : journal des incidents Android, logique pure (JVM). */
public final class JournalAndroidTest {
    static int fails = 0;
    static void t(String n, boolean c) { System.out.println((c ? "  ok  " : "FAIL  ") + n); if (!c) fails++; }
    public static void main(String[] a) {
        String j = JournalPlan.ajouter("", 1000L, "erreur", "MesHeuresWidget", "refreshAll : NPE");
        t("une ligne « instant|niveau|étiquette|message »", j.equals("1000|erreur|MesHeuresWidget|refreshAll : NPE"));
        j = JournalPlan.ajouter(j, 2000L, "erreur", "MesHeuresWidget", "refreshAll : NPE");
        j = JournalPlan.ajouter(j, 3000L, "erreur", "MesHeuresWidget", "refreshAll : NPE");
        t("même incident répété : une ligne, compteur ×3, dernier instant", j.equals("3000|erreur|MesHeuresWidget|refreshAll : NPE ×3"));
        j = JournalPlan.ajouter(j, 4000L, "alerte", "MesHeuresSauvegarde", "écriture | refusée\nligne 2");
        t("séparateur et retours à la ligne neutralisés", JournalPlan.lignes(j).get(1).equals("4000|alerte|MesHeuresSauvegarde|écriture / refusée ligne 2"));
        String k = "";
        for (int i = 0; i < 130; i++) k = JournalPlan.ajouter(k, i, "erreur", "t", "n" + i);
        t("100 lignes au plus, les plus anciennes partent", JournalPlan.lignes(k).size() == 100 && JournalPlan.lignes(k).get(0).endsWith("|n30"));
        t("message tronqué à 400 caractères", JournalPlan.ajouter("", 1L, "erreur", "t", "x".repeat(900)).length() < 430);
        t("JSON : guillemets, barre oblique inverse, retour à la ligne, contrôle", JournalPlan.json("a\"b\\c\nd\u0001").equals("\"a\\\"b\\\\c\\nd\\u0001\"") && JournalPlan.json(null).equals("null"));
        System.out.println(fails == 0 ? "Tests Android V38.0.0 (journal, JVM) : OK" : fails + " échec(s)");
        System.exit(fails == 0 ? 0 : 1);
    }
}
