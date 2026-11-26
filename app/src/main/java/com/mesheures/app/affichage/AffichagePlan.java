package com.mesheures.app.affichage;

/**
 * V39.0.0 — option « Texte plus grand » (Réglages). Calcul pur, testé dans la JVM (tests/android/AffichageAndroidTest.java).
 *
 * Android applique déjà la taille de police du système au WebView (zoom de base, 115 % sur un téléphone réglé à 1,15).
 * Le choix MesHeures (100, 115 ou 130 %) s'ajoute à ce réglage au lieu de le remplacer : 115 % sur un téléphone à
 * 1,15 donne 132 %. Toute autre valeur revient à 100 % (normal) ; le résultat reste dans les bornes du WebView.
 */
public final class AffichagePlan {
    public static final String PREFS = "mh_affichage";
    public static final String CLE_TEXTE = "texte";
    public static final int[] CHOIX = {100, 115, 130};

    private AffichagePlan() { }

    public static int choix(int c) {
        for (int x : CHOIX) if (x == c) return c;
        return 100;
    }

    public static int zoom(int base, int c) {
        if (base < 50 || base > 300) base = 100;
        int z = Math.round(base * choix(c) / 100f);
        return Math.max(50, Math.min(300, z));
    }
}
