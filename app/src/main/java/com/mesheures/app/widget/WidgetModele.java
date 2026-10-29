package com.mesheures.app.widget;

import com.mesheures.app.programmation.ProgrammationPlan;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * V37.8.0 : contenu du widget, logique PURE (aucune API Android, testable dans la JVM).
 *
 * Entrées : le résumé envoyé par l'application (MHWidget, app-v378-widget.js), l'heure du téléphone et les services
 * programmés connus d'Android (ProgrammationPlan). Aucune règle métier n'est calculée ici : chaque chiffre vient du
 * résumé ; Android ne fait que choisir ce qui est encore vrai au moment de l'affichage.
 *
 *  - Résumé d'un autre jour : jamais présenté comme celui d'aujourd'hui (« Données du 21/10 »).
 *  - Service programmé démarré ou terminé par l'alarme APRÈS le dernier résumé : il prime (le widget le sait avant l'application).
 *  - Semaine, quatorzaine et relevé : affichés seulement si aujourd'hui en fait encore partie.
 */
public final class WidgetModele {
    private WidgetModele() { }

    public static final String SCHEMA = "mesheures.widget.v378";
    static final String[] JOURS = {"lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"};
    static final String[] JOURS_COURTS = {"Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."};
    static final String[] MOIS = {"janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"};

    /** V37.8.0 : une ligne du widget « Semaine et paie ». */
    public static final class Jour {
        public String nom = "";             /* « Lun 19 » */
        public String valeur = "—";         /* « 7h10 », « RC », « — » */
        public int pourcent = 0;            /* barre : TTE sur 12 h */
        public boolean aujourdhui = false;
        public boolean depasse = false;     /* TTE au-delà du maximum quotidien (10 h, accord du 16/06/2016, art. 4) */
    }

    /** Ce que le widget affiche. Chaîne vide : ligne masquée. */
    public static final class Vue {
        public String titre = "MesHeures";
        public String etat = "";            /* EN SERVICE, PROGRAMMÉ… ; vide : pastille masquée */
        public String principal = "";
        public String detail = "";
        public long chronoDepuis = 0L;      /* epoch du début : chronomètre actif ; 0 : pas de chronomètre */
        public String prochain = "";
        public String semaine = "";
        public int semainePourcent = -1;    /* -1 : barre masquée */
        public boolean semaineDepassee = false;
        public String releveTitre = "";
        public String releve = "";
        public String brut = "";
        public String net = "";
        public String pied = "";
        public boolean perime = false;
        public String semaineTitre = "";    /* « Semaine du 19/10 » */
        public String semaineTotal = "";    /* « 22h41 / 48h00 » */
        public List<Jour> jours = new ArrayList<>();
        /* V37.8.1-B : bandeau « Quatorzaine » de l'Accueil (widget Service) ; quatorzainePourcent -1 : bandeau masqué */
        public String quatorzaineTitre = "";    /* « Quatorzaine 19/10 → 01/11 » */
        public String quatorzaineTotal = "";    /* « 68h55 / 70h00 » */
        public int quatorzainePourcent = -1;
        public String quatorzaineDetail = "";   /* « Restant 1h05 · HS 25 % 0h00 · HS 50 % 0h00 » */
        public String quatorzaineBrut = "";     /* « 1 166 € brut » ; vide : brut inconnu */
        public String quatorzaineMontant = "";  /* « 1 166 € » (format agrandi : « Brut estimé de la quatorzaine ») */
    }

    public static Vue construire(String json, long maintenant, ZoneId zone, List<ProgrammationPlan.Item> programmes) {
        Vue v = new Vue();
        LocalDate auj = Instant.ofEpochMilli(maintenant).atZone(zone).toLocalDate();
        v.titre = jourLong(auj);
        Map<String, Object> o = null;
        try { Object x = Json.lire(json); if (x instanceof Map) o = cast(x); } catch (RuntimeException e) { o = null; }
        if (o == null || !SCHEMA.equals(texte(o, "schema"))) {
            v.perime = true;
            v.principal = "Ouvre MesHeures pour afficher tes heures";
            serviceNatif(v, null, 0L, maintenant, zone, programmes, auj);
            return v;
        }
        LocalDate date = date(texte(o, "date"));
        long genere = (long) nombre(o, "genereLe");
        boolean frais = auj.equals(date);
        Map<String, Object> jour = objet(o, "jour");

        /* Aujourd'hui */
        if (frais && jour != null) {
            String type = texte(jour, "type"), lib = texte(jour, "libelle");
            if (bool(jour, "enService")) {
                v.etat = "EN SERVICE";
                String deb = texte(jour, "deb");
                v.principal = deb.isEmpty() ? "En service" : "En service depuis " + h(deb);
                v.chronoDepuis = (long) nombre(jour, "debutEpoch");
                /* V37.8.0 : le chronomètre donne le temps écoulé ; le TTE (pauses déduites) est celui du dernier résumé, daté. */
                v.detail = "Pause " + hm(nombre(jour, "pauseMin")) + " · TTE " + hm(nombre(jour, "tteMin")) + " à " + heure(Instant.ofEpochMilli(genere).atZone(zone));
            } else if ("T".equals(type) || "NUIT".equals(type)) {
                String deb = texte(jour, "deb"), fin = texte(jour, "fin");
                v.principal = lib + (deb.isEmpty() ? "" : " · " + h(deb) + (fin.isEmpty() ? "" : " → " + h(fin)));
                v.detail = "TTE " + hm(nombre(jour, "tteMin")) + " · amplitude " + hm(nombre(jour, "ampMin"));
            } else if (!type.isEmpty() && !"REPOS".equals(type)) {
                v.principal = lib;
            } else {
                v.principal = "Repos";
            }
        } else if (!frais) {
            v.perime = true;
            v.principal = "Ouvre MesHeures pour mettre à jour";
        }
        serviceNatif(v, jour, frais ? genere : 0L, maintenant, zone, programmes, auj);

        /* Prochain service : celui du résumé, ou un service programmé plus proche connu d'Android */
        String prochainTxt = "";
        long prochainMs = Long.MAX_VALUE;
        Map<String, Object> p = objet(o, "prochain");
        if (p != null) {
            LocalDate pd = date(texte(p, "date"));
            if (pd != null && !pd.isBefore(auj) && !(pd.equals(auj) && v.chronoDepuis > 0)) {
                String deb = texte(p, "deb"), fin = texte(p, "fin"), lib = texte(p, "libelle");
                prochainTxt = relatif(pd, auj) + " · " + (lib.isEmpty() ? "Service" : lib)
                        + (deb.isEmpty() ? "" : " · " + h(deb) + (fin.isEmpty() ? "" : " → " + h(fin)));
                prochainMs = pd.atStartOfDay(zone).toInstant().toEpochMilli() + minutes(deb) * 60000L;
            }
        }
        if (programmes != null) for (ProgrammationPlan.Item it : programmes) {
            if ("programme".equals(it.etat) && it.debMs > maintenant && it.debMs < prochainMs) {
                ZonedDateTime d = Instant.ofEpochMilli(it.debMs).atZone(zone);
                prochainMs = it.debMs;
                prochainTxt = relatif(d.toLocalDate(), auj) + " · " + (it.libelle.isEmpty() ? "Service" : it.libelle) + " · " + heure(d)
                        + (it.finMs > 0 ? " → " + heure(Instant.ofEpochMilli(it.finMs).atZone(zone)) : "");
            }
        }
        v.prochain = prochainTxt.isEmpty() ? "" : "Prochain : " + prochainTxt;

        /* Semaine civile */
        Map<String, Object> s = objet(o, "semaine");
        if (s != null && contient(texte(s, "debut"), texte(s, "fin"), auj)) {
            double tte = nombre(s, "tteMin"), max = nombre(s, "maxMin");
            v.semaine = "Semaine " + hm(tte) + (max > 0 ? " / " + hm(max) : "");
            if (max > 0) { v.semainePourcent = (int) Math.min(100, Math.round(tte * 100 / max)); v.semaineDepassee = tte > max; }
            v.semaineTitre = "Semaine du " + court(date(texte(s, "debut")));
            v.semaineTotal = hm(tte) + (max > 0 ? " / " + hm(max) : "");
            double jourMax = nombre(s, "jourMaxMin");
            Object liste = s.get("jours");
            if (liste instanceof List) for (Object x : (List<?>) liste) {
                if (!(x instanceof Map)) continue;
                Map<String, Object> j = cast(x);
                LocalDate d = date(texte(j, "date"));
                if (d == null) continue;
                Jour l = new Jour();
                l.nom = JOURS_COURTS[d.getDayOfWeek().getValue() - 1].replace(".", "") + " " + d.getDayOfMonth();
                double m = nombre(j, "tteMin");
                String tx = texte(j, "texte");
                l.valeur = m > 0 ? hm(m) : (tx.isEmpty() ? "—" : tx);
                l.pourcent = (int) Math.min(100, Math.round(m * 100 / 720));
                l.aujourdhui = d.equals(auj);
                l.depasse = jourMax > 0 && m > jourMax;
                v.jours.add(l);
            }
        }

        /* V37.8.1-B : quatorzaine en cours (chiffres du bandeau de l'Accueil) */
        Map<String, Object> q = objet(o, "quatorzaine");
        if (q != null && contient(texte(q, "debut"), texte(q, "fin"), auj)) {
            double tte = nombre(q, "tteMin"), obj = nombre(q, "objectifMin");
            v.quatorzaineTitre = "Quatorzaine " + court(date(texte(q, "debut"))) + " → " + court(date(texte(q, "fin")));
            v.quatorzaineTotal = hm(tte) + (obj > 0 ? " / " + hm(obj) : "");
            v.quatorzainePourcent = obj > 0 ? (int) Math.min(100, Math.round(tte * 100 / obj)) : 0;
            v.quatorzaineDetail = "Restant " + hm(nombre(q, "restantMin")) + " · HS 25 % " + hm(nombre(q, "hs25Min")) + " · HS 50 % " + hm(nombre(q, "hs50Min"));
            if (q.get("brutCents") instanceof Double) { v.quatorzaineMontant = euros(nombre(q, "brutCents")); v.quatorzaineBrut = v.quatorzaineMontant + " brut"; }
        }

        /* Relevé en cours */
        Map<String, Object> r = objet(o, "releve");
        if (r != null && contient(texte(r, "debut"), texte(r, "fin"), auj)) {
            v.releveTitre = "Relevé " + court(date(texte(r, "debut"))) + " → " + court(date(texte(r, "fin")));
            v.releve = "TTE " + hm(nombre(r, "tteMin")) + " · HS 25 % " + hm(nombre(r, "hs25Min")) + " · HS 50 % " + hm(nombre(r, "hs50Min"));
            if (r.get("brutCents") instanceof Double) v.brut = euros(nombre(r, "brutCents"));
            if (r.get("netCents") instanceof Double) v.net = euros(nombre(r, "netCents"));
        }

        /* V37.8.0 : pied seulement quand il faut agir (résumé d'un autre jour) ; sinon la place sert au relevé. */
        v.pied = frais ? "" : (date == null ? "Ouvre MesHeures" : "Données du " + court(date) + " · ouvre MesHeures");
        return v;
    }

    /** Service programmé démarré (ou terminé) par l'alarme après le dernier résumé : il prime sur le résumé. */
    private static void serviceNatif(Vue v, Map<String, Object> jour, long genere, long maintenant, ZoneId zone,
                                     List<ProgrammationPlan.Item> programmes, LocalDate auj) {
        if (programmes == null) return;
        for (ProgrammationPlan.Item it : programmes) {
            boolean commence = it.debMs <= maintenant && it.debMs > genere;
            boolean termine = it.finMs > 0 && it.finMs <= maintenant;
            ZonedDateTime deb = Instant.ofEpochMilli(it.debMs).atZone(zone);
            if (commence && !termine) {
                v.etat = "EN SERVICE";
                v.principal = "En service depuis " + heure(deb);
                v.chronoDepuis = it.debMs;
                v.detail = (it.libelle.isEmpty() ? "Service programmé" : it.libelle)
                        + (it.finMs > 0 ? " · fin programmée " + heure(Instant.ofEpochMilli(it.finMs).atZone(zone)) : " · arrêt manuel");
                return;
            }
            if (termine && it.finMs > genere && Instant.ofEpochMilli(it.finMs).atZone(zone).toLocalDate().equals(auj)) {
                v.etat = "";
                v.chronoDepuis = 0L;
                v.principal = "Service terminé à " + heure(Instant.ofEpochMilli(it.finMs).atZone(zone));
                v.detail = "Ouvre MesHeures pour mettre à jour les heures";
                return;
            }
        }
    }

    /* ---------- Formats ---------- */
    static String hm(double minutes) {
        long m = Math.round(minutes);
        String signe = m < 0 ? "-" : "";
        m = Math.abs(m);
        return signe + (m / 60) + "h" + String.format(Locale.FRANCE, "%02d", m % 60);
    }
    static String euros(double cents) {
        long e = Math.round(cents / 100.0);
        String s = String.format(Locale.FRANCE, "%,d", e).replace(' ', ' ').replace(',', ' ');
        return s + " €";
    }
    /** « 08:15 » → « 8h15 » (même écriture que les heures venues d'Android). */
    static String h(String hhmm) {
        if (hhmm == null || !hhmm.matches("\\d{1,2}:\\d{2}")) return hhmm == null ? "" : hhmm;
        String[] p = hhmm.split(":");
        return Integer.parseInt(p[0]) + "h" + p[1];
    }
    static String heure(ZonedDateTime d) { return d.getHour() + "h" + String.format(Locale.FRANCE, "%02d", d.getMinute()); }
    static String court(LocalDate d) { return d == null ? "—" : String.format(Locale.FRANCE, "%02d/%02d", d.getDayOfMonth(), d.getMonthValue()); }
    static String jourLong(LocalDate d) {
        String j = JOURS[d.getDayOfWeek().getValue() - 1];
        return Character.toUpperCase(j.charAt(0)) + j.substring(1) + " " + d.getDayOfMonth() + " " + MOIS[d.getMonthValue() - 1];
    }
    static String relatif(LocalDate d, LocalDate auj) {
        if (d.equals(auj)) return "Aujourd'hui";
        if (d.equals(auj.plusDays(1))) return "Demain";
        return JOURS_COURTS[d.getDayOfWeek().getValue() - 1] + " " + court(d);
    }
    private static int minutes(String hhmm) {
        if (hhmm == null || !hhmm.matches("\\d{1,2}:\\d{2}")) return 0;
        String[] p = hhmm.split(":");
        return Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]);
    }
    private static boolean contient(String debut, String fin, LocalDate d) {
        LocalDate a = date(debut), b = date(fin);
        return a != null && b != null && !d.isBefore(a) && !d.isAfter(b);
    }

    /* ---------- Lecture du résumé ---------- */
    static LocalDate date(String s) {
        if (s == null || !s.matches("\\d{4}-\\d{2}-\\d{2}")) return null;
        try { return LocalDate.parse(s); } catch (RuntimeException e) { return null; }
    }
    @SuppressWarnings("unchecked") private static Map<String, Object> cast(Object x) { return (Map<String, Object>) x; }
    private static Map<String, Object> objet(Map<String, Object> o, String k) { Object x = o == null ? null : o.get(k); return x instanceof Map ? cast(x) : null; }
    private static String texte(Map<String, Object> o, String k) { Object x = o == null ? null : o.get(k); return x instanceof String ? (String) x : ""; }
    private static double nombre(Map<String, Object> o, String k) { Object x = o == null ? null : o.get(k); return x instanceof Double ? (Double) x : 0; }
    private static boolean bool(Map<String, Object> o, String k) { Object x = o == null ? null : o.get(k); return Boolean.TRUE.equals(x); }

    /** Lecteur JSON minimal (objets, tableaux, chaînes, nombres, booléens, null). Erreur : IllegalArgumentException. */
    static final class Json {
        private final String s; private int i;
        private Json(String s) { this.s = s; }
        static Object lire(String s) {
            if (s == null) throw new IllegalArgumentException("vide");
            Json j = new Json(s); Object v = j.valeur(); j.blancs();
            if (j.i != s.length()) throw new IllegalArgumentException("fin attendue");
            return v;
        }
        private void blancs() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
        private Object valeur() {
            blancs();
            if (i >= s.length()) throw new IllegalArgumentException("fin");
            char c = s.charAt(i);
            if (c == '{') {
                i++; Map<String, Object> m = new java.util.LinkedHashMap<>(); blancs();
                if (s.charAt(i) == '}') { i++; return m; }
                while (true) {
                    blancs(); String k = chaine(); blancs(); attendre(':');
                    m.put(k, valeur()); blancs();
                    if (s.charAt(i) == ',') { i++; continue; }
                    attendre('}'); return m;
                }
            }
            if (c == '[') {
                i++; List<Object> l = new ArrayList<>(); blancs();
                if (s.charAt(i) == ']') { i++; return l; }
                while (true) { l.add(valeur()); blancs(); if (s.charAt(i) == ',') { i++; continue; } attendre(']'); return l; }
            }
            if (c == '"') return chaine();
            if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
            if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            int d = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            if (d == i) throw new IllegalArgumentException("valeur");
            return Double.parseDouble(s.substring(d, i));
        }
        private void attendre(char c) { if (i >= s.length() || s.charAt(i) != c) throw new IllegalArgumentException("« " + c + " » attendu"); i++; }
        private String chaine() {
            attendre('"'); StringBuilder b = new StringBuilder();
            while (true) {
                if (i >= s.length()) throw new IllegalArgumentException("chaîne");
                char c = s.charAt(i++);
                if (c == '"') return b.toString();
                if (c != '\\') { b.append(c); continue; }
                char e = s.charAt(i++);
                switch (e) {
                    case 'n': b.append('\n'); break; case 't': b.append('\t'); break; case 'r': b.append('\r'); break;
                    case 'b': b.append('\b'); break; case 'f': b.append('\f'); break;
                    case 'u': b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; break;
                    default: b.append(e);
                }
            }
        }
    }
}
