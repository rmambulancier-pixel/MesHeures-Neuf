import com.mesheures.app.sauvegarde.SauvegardePlan;

/* V38.0.0 : sauvegarde automatique, logique pure (JVM). Android n'écrit qu'un contenu chiffré MesHeures. */
public final class SauvegardeAndroidTest {
    static int fails = 0;
    static void t(String n, boolean c) { System.out.println((c ? "  ok  " : "FAIL  ") + n); if (!c) fails++; }
    public static void main(String[] a) {
        String chiffre = "{\"format\":\"MesHeures Encrypted Backup\",\"version\":\"38.0.0\",\"kdf\":\"PBKDF2-SHA256\",\"salt\":\"AAAA\",\"iv\":\"BBBB\",\"ciphertext\":\"CCCC\",\"auto\":true}";
        t("sauvegarde chiffrée acceptée", SauvegardePlan.refus(chiffre) == null);
        t("sauvegarde en clair (format MesHeures Backup) refusée", SauvegardePlan.refus("{\"format\":\"MesHeures Backup\",\"data\":{\"days\":{}}}") != null);
        t("en-tête chiffré mais données en clair : refusé", SauvegardePlan.refus("{\"format\":\"MesHeures Encrypted Backup\",\"ciphertext\":\"x\",\"data\":{\"days\":{}}}") != null);
        t("sans texte chiffré : refusé", SauvegardePlan.refus("{\"format\":\"MesHeures Encrypted Backup\"}") != null);
        t("vide ou nul : refusé", SauvegardePlan.refus("") != null && SauvegardePlan.refus(null) != null);
        t("trop volumineux : refusé", SauvegardePlan.refus(chiffre + " ".repeat(SauvegardePlan.TAILLE_MAX)) != null);
        byte[] octetsV401 = chiffre.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        t("V40.1 : relecture identique : sauvegarde vérifiée", SauvegardePlan.relecture(octetsV401, octetsV401.clone()) == null);
        t("V40.1 : fichier illisible, tronqué ou différent : non vérifiée", SauvegardePlan.relecture(octetsV401, null) != null
            && SauvegardePlan.relecture(octetsV401, java.util.Arrays.copyOf(octetsV401, octetsV401.length - 1)) != null
            && SauvegardePlan.relecture(octetsV401, java.util.Arrays.copyOf(octetsV401, octetsV401.length + 1)) != null
            && SauvegardePlan.relecture(octetsV401, new byte[octetsV401.length]) != null);
        t("état : choisi, nom, réussite, erreur (séparateur neutralisé)", SauvegardePlan.etat(true, "a|b.json", 12L, "x\ny").equals("1|a b.json|12|x y")
            && SauvegardePlan.etat(false, null, 0L, null).equals("0||0|"));
        System.out.println(fails == 0 ? "Tests Android V38.0.0 (sauvegarde, JVM) : OK" : fails + " échec(s)");
        System.exit(fails == 0 ? 0 : 1);
    }
}
