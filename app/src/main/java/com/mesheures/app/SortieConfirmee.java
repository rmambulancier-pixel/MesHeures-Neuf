package com.mesheures.app;

/**
 * V39.4.0 : fermeture de l'application par le geste Retour, seulement après confirmation.
 *
 * Premier geste Retour (sans fenêtre ouverte et sur l'Accueil) : un avis « Glisse encore pour quitter ». Deuxième geste
 * dans les {@link #FENETRE_MS} millisecondes : fermeture. Au-delà, le geste suivant redonne un avis.
 *
 * Logique pure (aucune API Android), testée dans la JVM. L'heure est fournie par l'appelant (SystemClock.uptimeMillis).
 */
public final class SortieConfirmee {

    /** Délai pendant lequel un deuxième geste Retour ferme l'application. */
    public static final long FENETRE_MS = 2500L;

    public enum Decision { AVERTIR, QUITTER }

    private static final long AUCUN = Long.MIN_VALUE;
    private long dernier = AUCUN;
    private boolean peutRevenir;
    private int appuis;

    /** Le web indique s'il reste un écran où revenir (onglet autre que l'Accueil). */
    public synchronized void navigation(boolean peutRevenirDansLApp) {
        peutRevenir = peutRevenirDansLApp;
        if (peutRevenirDansLApp) dernier = AUCUN;
    }

    public synchronized boolean peutRevenir() { return peutRevenir; }

    /** Geste Retour qui n'a plus d'écran où revenir. */
    public synchronized Decision surRetour(long maintenant) {
        appuis++;
        if (dernier != AUCUN && maintenant >= dernier && maintenant - dernier <= FENETRE_MS) {
            dernier = AUCUN;
            return Decision.QUITTER;
        }
        dernier = maintenant;
        return Decision.AVERTIR;
    }

    /** Rechargement de la page ou navigation : l'avis en cours ne compte plus. */
    public synchronized void annuler() { dernier = AUCUN; }

    /** Nombre de gestes Retour arrivés jusqu'ici (tests). */
    public synchronized int appuis() { return appuis; }
}
