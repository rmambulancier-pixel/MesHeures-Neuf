package com.mesheures.app.sauvegarde;

/**
 * V38.0.0 : logique PURE de la sauvegarde automatique (aucune API Android, testable dans la JVM).
 * L'emplacement est un fichier choisi une fois par l'utilisateur (sélecteur Android : Drive, dossier du téléphone…) ;
 * l'application le réécrit ensuite à chaque sauvegarde. Le contenu arrive déjà chiffré par l'application (AES-256-GCM,
 * mot de passe de l'utilisateur, jamais enregistré) : Android ne voit qu'un texte chiffré.
 */
public final class SauvegardePlan {
    private SauvegardePlan() { }

    /** Taille maximale acceptée (garde-fou : un résumé chiffré fait quelques centaines de Ko). */
    public static final int TAILLE_MAX = 20 * 1024 * 1024;

    /** Un contenu n'est écrit que s'il ressemble à une sauvegarde chiffrée MesHeures : jamais de données en clair. */
    public static String refus(String contenu) {
        if (contenu == null || contenu.isEmpty()) return "contenu vide";
        if (contenu.length() > TAILLE_MAX) return "contenu trop volumineux";
        String debut = contenu.length() > 400 ? contenu.substring(0, 400) : contenu;
        if (!debut.contains("\"format\":\"MesHeures Encrypted Backup\"")) return "contenu non chiffré refusé";
        if (!contenu.contains("\"ciphertext\":\"") || contenu.contains("\"data\":{")) return "contenu non chiffré refusé";
        return null;
    }

    /** État transmis à l'application : « 1 si un emplacement est choisi|nom|dernière réussite ms|dernière erreur ». */
    public static String etat(boolean choisi, String nom, long ok, String erreur) {
        return (choisi ? "1" : "0") + "|" + propre(nom) + "|" + ok + "|" + propre(erreur);
    }
    /** V40.1 : la sauvegarde n'est comptée réussie que si le fichier relu est identique, octet pour octet, à ce qui a été
     *  écrit (« sauvegarde chiffrée vérifiée ») ; renvoie null si conforme, sinon la raison. Les copies internes de
     *  l'application ne sont réduites qu'après une sauvegarde ainsi vérifiée. */
    public static String relecture(byte[] ecrit, byte[] relu) {
        if (relu == null) return "relecture impossible";
        if (ecrit == null || relu.length != ecrit.length) return "relecture différente (taille)";
        return java.util.Arrays.equals(ecrit, relu) ? null : "relecture différente (contenu)";
    }

    static String propre(String s) { return s == null ? "" : s.replace('|', ' ').replace('\n', ' ').replace('\r', ' '); }
}
