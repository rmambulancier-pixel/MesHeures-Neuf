package com.mesheures.app.programmation;

import java.util.ArrayList;
import java.util.List;

/**
 * V38.0.0 : logique PURE des actions faites hors de l'application (boutons de la notification et du widget) :
 * début de pause, fin de pause, fin de service. Aucune API Android, testable dans la JVM.
 *
 * Android n'écrit jamais dans les journées. Il tient un journal « clé du service|type|instant ms » ; l'application
 * l'applique à son ouverture (pauses terminées, fin de service) puis acquitte les lignes appliquées. Une pause encore
 * ouverte reste dans le journal jusqu'à sa fin.
 * Types : P = début de pause, R = reprise (fin de pause), F = fin de service.
 */
public final class ActionsPlan {
    private ActionsPlan() { }

    public static final char PAUSE = 'P', REPRISE = 'R', FIN = 'F';
    /** Au-delà, une ligne jamais acquittée est abandonnée (service oublié). */
    public static final long DUREE_MAX_MS = 36L * 3600_000L;

    public static final class Entree {
        public final String k; public final char type; public final long ms;
        public Entree(String k, char type, long ms) { this.k = k; this.type = type; this.ms = ms; }
        public String ligne() { return k + "|" + type + "|" + ms; }
    }

    /** État d'un service d'après le journal. */
    public static final class Etat {
        public boolean enPause = false;
        public long pauseDepuis = 0L;                       /* début de la pause ouverte, 0 sinon */
        public long fin = 0L;                               /* fin de service demandée, 0 sinon */
        public final List<long[]> pauses = new ArrayList<>();   /* pauses terminées [début, fin] */
        public boolean vide() { return !enPause && fin == 0L && pauses.isEmpty(); }
    }

    /** Lignes « clé|type|ms », dans l'ordre du temps. Une ligne invalide est ignorée, jamais d'exception. */
    public static List<Entree> parse(String lignes) {
        List<Entree> out = new ArrayList<>();
        if (lignes == null) return out;
        for (String l : lignes.split("\n")) {
            String[] v = l.split("\\|", -1);
            if (v.length != 3) continue;
            try {
                String k = v[0].trim(), t = v[1].trim();
                long ms = Long.parseLong(v[2].trim());
                if (!k.matches("\\d{4}-\\d{2}-\\d{2}") || t.length() != 1 || ms <= 0) continue;
                char c = t.charAt(0);
                if (c != PAUSE && c != REPRISE && c != FIN) continue;
                java.time.LocalDate.parse(k);
                out.add(new Entree(k, c, ms));
            } catch (NumberFormatException | java.time.format.DateTimeParseException ignore) { /* ligne invalide */ }
        }
        out.sort((a, b) -> Long.compare(a.ms, b.ms));
        return out;
    }

    public static String ecrire(List<Entree> l) {
        StringBuilder b = new StringBuilder();
        for (Entree e : l) { if (b.length() > 0) b.append('\n'); b.append(e.ligne()); }
        return b.toString();
    }

    /** Rejoue le journal d'un service. Une ligne qui ne suit pas l'ordre (reprise sans pause, pause après la fin) est sans effet. */
    public static Etat etat(List<Entree> journal, String k) {
        Etat e = new Etat();
        if (journal == null || k == null) return e;
        for (Entree x : journal) {
            if (!k.equals(x.k) || e.fin > 0) continue;
            if (x.type == PAUSE && !e.enPause) { e.enPause = true; e.pauseDepuis = x.ms; }
            else if (x.type == REPRISE && e.enPause) { fermer(e, x.ms); }
            else if (x.type == FIN) { if (e.enPause) fermer(e, x.ms); e.fin = x.ms; }
        }
        return e;
    }
    private static void fermer(Etat e, long ms) {
        /* une pause commencée et finie dans la même minute d'horloge n'en est pas une (appui par erreur) */
        if (Math.floorDiv(ms, 60000L) > Math.floorDiv(e.pauseDepuis, 60000L)) e.pauses.add(new long[]{e.pauseDepuis, ms});
        e.enPause = false; e.pauseDepuis = 0L;
    }

    /** Une action n'est admise que dans l'ordre : pause hors pause, reprise en pause, rien après la fin. */
    public static boolean admise(Etat e, char type) {
        if (e.fin > 0) return false;
        if (type == PAUSE) return !e.enPause;
        if (type == REPRISE) return e.enPause;
        return type == FIN;
    }

    /** Ajoute une action si elle est admise ; sinon le journal est rendu tel quel. */
    public static List<Entree> ajouter(List<Entree> journal, String k, char type, long ms) {
        List<Entree> out = new ArrayList<>(journal);
        if (k == null || !k.matches("\\d{4}-\\d{2}-\\d{2}") || ms <= 0 || !admise(etat(journal, k), type)) return out;
        if (!out.isEmpty() && ms < out.get(out.size() - 1).ms) ms = out.get(out.size() - 1).ms;   /* horloge reculée : l'ordre des appuis prime */
        out.add(new Entree(k, type, ms));
        return out;
    }

    /** Retire les lignes appliquées par l'application (mêmes clé, type et instant). */
    public static List<Entree> acquitter(List<Entree> journal, String lignesAppliquees) {
        List<Entree> out = new ArrayList<>();
        java.util.Set<String> faites = new java.util.HashSet<>();
        for (Entree e : parse(lignesAppliquees)) faites.add(e.ligne());
        for (Entree e : journal) if (!faites.contains(e.ligne())) out.add(e);
        return out;
    }

    public static List<Entree> purger(List<Entree> journal, long maintenant) {
        List<Entree> out = new ArrayList<>();
        for (Entree e : journal) if (maintenant - e.ms < DUREE_MAX_MS) out.add(e);
        return out;
    }

    /** Services programmés vus avec la fin demandée par l'utilisateur (elle remplace la fin programmée). */
    public static List<ProgrammationPlan.Item> avecFins(List<ProgrammationPlan.Item> items, List<Entree> journal) {
        List<ProgrammationPlan.Item> out = new ArrayList<>();
        for (ProgrammationPlan.Item it : items) {
            long f = etat(journal, it.k).fin;
            out.add(f > it.debMs ? new ProgrammationPlan.Item(it.k, it.debMs, f, it.etat, it.libelle) : it);
        }
        return out;
    }

    /** Ce que la notification d'un service en cours doit montrer ; sert à savoir quand la reposer. */
    public static String signature(String libelle, Etat e, long demandeFin) {
        String lib = libelle == null ? "" : libelle;
        if (e.vide() && demandeFin == 0L) return lib;   /* même valeur que la 37.9.2 : pas de repose inutile à la mise à jour */
        return lib + "\u0001" + (e.enPause ? "P" + e.pauseDepuis : "S") + "\u0001" + e.pauses.size() + "\u0001" + demandeFin;
    }
}
