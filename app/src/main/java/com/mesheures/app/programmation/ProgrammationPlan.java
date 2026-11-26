package com.mesheures.app.programmation;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * V37.6.0 (lot 2) : logique PURE des services programmés côté Android (aucune API Android, testable dans la JVM).
 * Android ne calcule rien de métier : le JavaScript lui transmet des échéances (une ligne par service
 * « clé|début ms|fin ms ou 0|état|libellé ») et ce plan décide quoi notifier et quand réveiller l'application.
 * La journée réelle (heures, TTE) reste écrite par le JavaScript, qui rattrape les échéances à son ouverture.
 */
public final class ProgrammationPlan {
    private ProgrammationPlan() { }

    public static final class Item {
        public final String k, etat, libelle;
        public final long debMs, finMs;
        Item(String k, long debMs, long finMs, String etat, String libelle) {
            this.k = k; this.debMs = debMs; this.finMs = finMs; this.etat = etat; this.libelle = libelle;
        }
    }

    public static final class Action {
        public final Item item;
        public final boolean fin;          /* false : début de service, true : fin de service */
        public final boolean debutAussi;   /* fin atteinte alors que le début n'avait pas encore été notifié (téléphone éteint) */
        Action(Item item, boolean fin, boolean debutAussi) { this.item = item; this.fin = fin; this.debutAussi = debutAussi; }
    }

    /** Lignes « clé|début|fin|état|libellé ». Une ligne invalide est ignorée, jamais d'exception. */
    public static List<Item> parse(String lignes) {
        List<Item> out = new ArrayList<>();
        if (lignes == null) return out;
        Set<String> vus = new LinkedHashSet<>();
        for (String l : lignes.split("\n")) {
            String[] v = l.split("\\|", -1);
            if (v.length < 4) continue;
            try {
                String k = v[0].trim();
                long deb = Long.parseLong(v[1].trim()), fin = Long.parseLong(v[2].trim());
                String etat = v[3].trim();
                if (!k.matches("\\d{4}-\\d{2}-\\d{2}") || deb <= 0 || fin < 0) continue;
                java.time.LocalDate.parse(k); /* date réelle (refuse 2026-13-99) */
                if (!"programme".equals(etat) && !"demarre".equals(etat)) continue;
                if (fin > 0 && fin <= deb) continue;
                if (!vus.add(k)) continue;
                out.add(new Item(k, deb, fin, etat, v.length > 4 ? v[4].trim() : ""));
            } catch (NumberFormatException | java.time.format.DateTimeParseException ignore) { /* ligne invalide */ }
        }
        return out;
    }

    public static String cleDebut(String k) { return k + "|S"; }
    public static String cleFin(String k) { return k + "|F"; }

    /** Échéances atteintes et pas encore notifiées (idempotent : une même échéance n'est jamais rendue deux fois). */
    public static List<Action> dues(List<Item> items, long now, Set<String> notifies) {
        List<Action> out = new ArrayList<>();
        for (Item it : items) {
            boolean s = notifies.contains(cleDebut(it.k)), f = notifies.contains(cleFin(it.k));
            boolean debutDu = it.debMs <= now, finDue = it.finMs > 0 && it.finMs <= now;
            if (finDue) { if (!f) out.add(new Action(it, true, !s)); }
            else if (debutDu && !s) out.add(new Action(it, false, false));
        }
        return out;
    }

    /** V37.9.1-E : services en cours dont le début est déjà notifié mais dont le libellé transmis par l'application diffère de
     *  celui de la notification affichée (ou inconnu : notification posée avant 37.9.1-E). La notification est alors reposée
     *  sous le même identifiant, sans nouvelle alerte. Capture du 07/11 : « Condo m démarré à 08:00 » après la correction. */
    public static List<Item> libellesChanges(List<Item> items, long now, Set<String> notifies, java.util.Map<String, String> affiches) {
        return libellesChanges(items, now, notifies, affiches, null);
    }
    /** V38.0.0 : voulues = ce que la notification de chaque service doit montrer (libellé, pause en cours, fin à confirmer). */
    public static List<Item> libellesChanges(List<Item> items, long now, Set<String> notifies, java.util.Map<String, String> affiches, java.util.Map<String, String> voulues) {
        List<Item> out = new ArrayList<>();
        for (Item it : items) {
            boolean enCours = notifies.contains(cleDebut(it.k)) && !notifies.contains(cleFin(it.k)) && it.debMs <= now && (it.finMs == 0 || it.finMs > now);
            String lib = voulues != null && voulues.containsKey(it.k) ? voulues.get(it.k) : it.libelle == null ? "" : it.libelle;
            if (enCours && !lib.equals(affiches.get(it.k))) out.add(it);
        }
        return out;
    }
    public static java.util.Map<String, String> lireLibelles(String s) {
        java.util.Map<String, String> m = new java.util.LinkedHashMap<>();
        if (s != null) for (String l : s.split("\n")) { int i = l.indexOf('\t'); if (i > 0) m.put(l.substring(0, i), l.substring(i + 1)); }
        return m;
    }
    public static String ecrireLibelles(java.util.Map<String, String> m) {
        StringBuilder b = new StringBuilder();
        for (java.util.Map.Entry<String, String> e : m.entrySet()) { if (b.length() > 0) b.append('\n'); b.append(e.getKey()).append('\t').append(e.getValue().replace('\n', ' ').replace('\t', ' ')); }
        return b.toString();
    }

    /** Prochaine échéance future (début non notifié, ou fin non notifiée), 0 si aucune. */
    public static long prochaine(List<Item> items, long now, Set<String> notifies) {
        long best = 0;
        for (Item it : items) {
            if (it.debMs > now && !notifies.contains(cleDebut(it.k))) best = min(best, it.debMs);
            if (it.finMs > now && !notifies.contains(cleFin(it.k))) best = min(best, it.finMs);
        }
        return best;
    }

    /** Services dont la notification « en cours » doit disparaître : début notifié, fin non notifiée, et service plus transmis
     *  (arrêté à la main, programmation retirée). Une notification de fin déjà affichée n'est jamais retirée. */
    public static List<String> aRetirer(Set<String> notifies, List<Item> items) {
        Set<String> presents = new LinkedHashSet<>();
        for (Item it : items) presents.add(it.k);
        List<String> out = new ArrayList<>();
        for (String n : notifies) {
            if (!n.endsWith("|S")) continue;
            String k = n.substring(0, n.length() - 2);
            if (!presents.contains(k) && !notifies.contains(cleFin(k))) out.add(k);
        }
        return out;
    }

    /** Ne garde que les marques des services encore transmis ; une marque de fin d'un service retiré est conservée un jour
     *  de plus pour éviter qu'une resynchronisation tardive ne la rejoue : elle disparaît quand son jour est dépassé de 3 jours. */
    public static Set<String> purger(Set<String> notifies, List<Item> items, long now) {
        Set<String> presents = new LinkedHashSet<>();
        for (Item it : items) presents.add(it.k);
        Set<String> out = new LinkedHashSet<>();
        for (String n : notifies) {
            int i = n.lastIndexOf('|');
            if (i <= 0) continue;
            String k = n.substring(0, i);
            if (presents.contains(k)) { out.add(n); continue; }
            if (n.endsWith("|F") && recente(k, now)) out.add(n);
        }
        return out;
    }

    private static boolean recente(String k, long now) {
        try {
            java.time.LocalDate d = java.time.LocalDate.parse(k);
            long dayMs = d.atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli();
            return now - dayMs < 3L * 86_400_000L;
        } catch (Exception e) { return false; }
    }

    public static Set<String> lireMarques(String csv) {
        Set<String> s = new LinkedHashSet<>();
        if (csv != null) for (String x : csv.split(",")) if (x.trim().length() > 2) s.add(x.trim());
        return s;
    }

    public static String ecrireMarques(Set<String> s) { return String.join(",", s); }

    private static long min(long a, long b) { return a == 0 ? b : Math.min(a, b); }
}
