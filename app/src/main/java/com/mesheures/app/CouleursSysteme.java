package com.mesheures.app;

import java.util.Locale;

/**
 * V39.5.0 : couleurs Material You du téléphone (tirées du fond d'écran), transmises au web.
 *
 * Android 14 (API 34) et plus exposent chaque rôle Material 3 en ressource système (android.R.color.system_primary_light…).
 * Cette classe ne connaît que les noms : l'activité fournit la recherche (getIdentifier + getColor). Logique pure, testée
 * dans la JVM. Un rôle absent est simplement omis : la page garde alors la couleur MesHeures de ce rôle.
 *
 * Résultat : {"l":{"p":"6750a4",…},"d":{…}} (clés = jetons --m-* de style/v377-m3.css), ou "" si rien n'est disponible.
 */
public final class CouleursSysteme {

    public interface Recherche {
        /** Couleur ARGB de la ressource système nommée, ou null si elle n'existe pas sur ce téléphone. */
        Integer couleur(String nom);
    }

    /** jeton --m-* , rôle système (sans le suffixe _light / _dark) */
    static final String[][] ROLES = {
            {"bg", "system_surface"}, {"s0", "system_surface_container_lowest"}, {"s1", "system_surface_container_low"},
            {"s2", "system_surface_container"}, {"s3", "system_surface_container_high"}, {"s4", "system_surface_container_highest"},
            {"on", "system_on_surface"}, {"onv", "system_on_surface_variant"}, {"out", "system_outline"}, {"outv", "system_outline_variant"},
            {"p", "system_primary"}, {"onp", "system_on_primary"}, {"pc", "system_primary_container"}, {"onpc", "system_on_primary_container"},
            {"sec", "system_secondary_container"}, {"onsec", "system_on_secondary_container"},
            {"t", "system_tertiary"}, {"tc", "system_tertiary_container"}, {"ontc", "system_on_tertiary_container"},
            {"e", "system_error"}, {"ec", "system_error_container"}, {"onec", "system_on_error_container"},
    };

    /** Rôles indispensables : sans eux, on ne transmet rien (la page garde la palette choisie). */
    private static final String[] INDISPENSABLES = {"bg", "on", "p", "onp", "pc", "onpc", "s2"};

    private CouleursSysteme() { }

    public static String json(int sdk, Recherche r) {
        if (sdk < 34 || r == null) return "";
        String l = schema(r, "_light"), d = schema(r, "_dark");
        if (l == null || d == null) return "";
        return "{\"l\":" + l + ",\"d\":" + d + "}";
    }

    private static String schema(Recherche r, String suffixe) {
        StringBuilder b = new StringBuilder("{");
        java.util.Set<String> trouves = new java.util.HashSet<>();
        for (String[] role : ROLES) {
            Integer c;
            try { c = r.couleur(role[1] + suffixe); } catch (RuntimeException e) { c = null; }
            if (c == null) continue;
            if (trouves.size() > 0) b.append(',');
            b.append('"').append(role[0]).append("\":\"").append(String.format(Locale.ROOT, "%06x", c & 0xFFFFFF)).append('"');
            trouves.add(role[0]);
        }
        for (String k : INDISPENSABLES) if (!trouves.contains(k)) return null;
        return b.append('}').toString();
    }
}
