package com.mesheures.app.programmation;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * V40.1 (E5) : logique PURE des alertes de limites de la journée (aucune API Android, testable dans la JVM).
 * Le JavaScript (MHConformiteJour) calcule, pendant un service, les moments où une limite approche : amplitude de 12 h et
 * de 14 h, travail effectif de 10 h, 48 h dans la semaine. Il les transmet en lignes « id|quand ms|titre|texte ».
 * Ce plan décide lesquelles notifier et quand réveiller le téléphone. Une alerte n'est jamais rendue deux fois ; une
 * alerte manquée de plus de deux heures (téléphone éteint) n'est plus notifiée : elle ne servirait plus à prévenir.
 */
public final class LimitesPlan {
    private LimitesPlan() { }

    public static final long PEREMPTION_MS = 2L * 3600_000L;

    public static final class Item {
        public final String id, titre, texte;
        public final long quand;
        Item(String id, long quand, String titre, String texte) { this.id = id; this.quand = quand; this.titre = titre; this.texte = texte; }
    }

    /** Lignes « id|quand|titre|texte » (id : « AAAA-MM-JJ:CODE ») ; une ligne invalide est ignorée, jamais d'exception. */
    public static List<Item> parse(String lignes) {
        List<Item> out = new ArrayList<>();
        if (lignes == null) return out;
        Set<String> vus = new LinkedHashSet<>();
        for (String l : lignes.split("\n")) {
            String[] v = l.split("\\|", -1);
            if (v.length < 4) continue;
            String id = v[0].trim();
            if (!id.matches("\\d{4}-\\d{2}-\\d{2}:[A-Z0-9_]+")) continue;   /* « 2026-12-13:AMP12 » */
            try {
                long q = Long.parseLong(v[1].trim());
                if (q <= 0 || v[2].trim().isEmpty()) continue;
                if (!vus.add(id)) continue;
                out.add(new Item(id, q, v[2].trim(), v[3].trim()));
            } catch (NumberFormatException ignore) { /* ligne invalide */ }
        }
        return out;
    }

    /** Alertes atteintes, pas encore notifiées et encore utiles (moins de deux heures de retard). */
    public static List<Item> dues(List<Item> items, long now, Set<String> notifiees) {
        List<Item> out = new ArrayList<>();
        for (Item it : items) if (it.quand <= now && now - it.quand < PEREMPTION_MS && !notifiees.contains(it.id)) out.add(it);
        return out;
    }

    /** Alertes périmées jamais notifiées : marquées pour ne pas être reprises. */
    public static List<Item> perimees(List<Item> items, long now, Set<String> notifiees) {
        List<Item> out = new ArrayList<>();
        for (Item it : items) if (now - it.quand >= PEREMPTION_MS && !notifiees.contains(it.id)) out.add(it);
        return out;
    }

    /** Prochaine alerte à venir (0 : aucune). */
    public static long prochaine(List<Item> items, long now, Set<String> notifiees) {
        long p = 0;
        for (Item it : items) if (it.quand > now && !notifiees.contains(it.id) && (p == 0 || it.quand < p)) p = it.quand;
        return p;
    }

    /** Marques des alertes qui ne sont plus transmises (service terminé, horaires corrigés) : retirées. */
    public static Set<String> purger(Set<String> notifiees, List<Item> items) {
        Set<String> ids = new LinkedHashSet<>();
        for (Item it : items) ids.add(it.id);
        Set<String> out = new LinkedHashSet<>(notifiees);
        out.retainAll(ids);
        return out;
    }

    public static Set<String> lire(String s) {
        Set<String> out = new LinkedHashSet<>();
        if (s == null || s.isEmpty()) return out;
        for (String x : s.split("\n")) if (!x.trim().isEmpty()) out.add(x.trim());
        return out;
    }
    public static String ecrire(Set<String> s) { return String.join("\n", s); }

    /** Plus proche de deux échéances (0 = aucune). */
    public static long min(long a, long b) { return a <= 0 ? b : b <= 0 ? a : Math.min(a, b); }
}
