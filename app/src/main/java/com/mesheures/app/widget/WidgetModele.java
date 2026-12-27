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
        /* V37.9.1-D : net du relevé en cours (4 semaines) sur le widget Service : « Net à payer » estimé (≈ pendant le
           chronomètre), ou net payé du bulletin quand le bulletin de ce relevé est importé (le bulletin fait foi) */
        public String releveNetTitre = "";      /* « Relevé 19/10 → 15/11 » ; vide : ligne masquée */
        public String releveNet = "";           /* « ≈ 1 872 € net » ou « 1 872 € net payé » */
        public String pied = "";
        public boolean perime = false;
        /** V40.1.2 : journée tirée des lignes préparées d'avance (application pas encore ouverte aujourd'hui). */
        public boolean prepare = false;
        public String semaineTitre = "";    /* « Semaine du 19/10 » */
        public String semaineTotal = "";    /* « 22h41 / 48h00 » */
        public List<Jour> jours = new ArrayList<>();
        /* V37.8.1-B : bandeau « Quatorzaine » de l'Accueil (widget Service) ; quatorzainePourcent -1 : bandeau masqué */
        public String quatorzaineTitre = "";    /* « Quatorzaine 19/10 → 01/11 » */
        public String quatorzaineTotal = "";    /* « 68h55 / 70h00 » */
        public int quatorzainePourcent = -1;
        public String quatorzaineDetail = "";   /* « Restant 1h05 · HS 25 % 0h00 · HS 50 % 0h00 » */
        public String quatorzaineBrut = "";     /* « 1 166 € brut » ; vide : brut inconnu */
        public String quatorzaineDetailCourt = "";  /* 4 × 2 : « Restant 1h05 · HS 0h00 » ou « HS 25 % 4h34 · HS 50 % 0h00 » */
        public String quatorzaineMontant = "";  /* « 1 166 € » (format agrandi : « Brut estimé de la quatorzaine ») */
        /* V40.3.0 (Centre) : reprise après un congé ou un repos (« Reprise lun. 5 janv. · 8h00 ») ; vide : inconnue */
        public String reprise = "";
        /* V40.3.0 (Centre) : dernière vérification des données par l'application (genereLe, ISO avec fuseau) ; vide : inconnue */
        public String donneesDu = "";
        /* V40.3.0 (Centre) : détails {libellé, valeur, ton}, dix au plus ; une information inconnue est omise */
        public List<String[]> details = new ArrayList<>();
        /* V37.8.1-D : estimation au fil du chronomètre (application fermée) ; « ≈ » devant chaque valeur estimée */
        public boolean estimation = false;      /* au moins une valeur estimée depuis le dernier calcul de l'application */
        public boolean estimationEnCours = false; /* service en cours : nouvelle estimation chaque minute */
        public int estimationMin = 0;           /* minutes de TTE ajoutées depuis le dernier calcul */
        /* V38.0.0 : bouton du widget pendant un service (journal des actions, appliqué par l'application à son ouverture) */
        public String actionLibelle = "";       /* « Pause » ou « Reprise » ; vide : pas de bouton */
        public char actionType = 0;             /* ActionsPlan.PAUSE ou REPRISE */
        public String actionCle = "";           /* clé du service (date de son début) */
    }

    /** V37.8.1-D : temps de travail écoulé depuis le dernier calcul de l'application, pauses saisies déduites. */
    static final class Estimation {
        int delta = 0;              /* minutes de TTE à ajouter (journée, semaine, quatorzaine, relevé) */
        double pauseEnPlus = 0;     /* minutes de pause écoulées depuis le dernier calcul */
        boolean enCours = false;    /* le service continue : l'estimation avancera encore */
        LocalDate jour = null;      /* jour du service (veille pour une nuit commencée la veille) */
        boolean resume = false;     /* service connu de l'application (sinon démarré par l'alarme après le dernier calcul) */
        long finProgrammee = 0L;
        /* V37.9.0 : éléments de paie gagnés depuis le dernier calcul (règles de cdRaw) */
        double nuit = 0, idaj = 0, ferie = 0;   /* minutes */
        int paniers = 0, dimanches = 0, journees = 0;
        /* V38.0.0 : service concerné et actions en attente (pause ouverte, fin demandée) */
        String cle = "";
        double tteResume = 0;       /* TTE du dernier calcul de l'application (service connu d'elle) */
        com.mesheures.app.programmation.ActionsPlan.Etat actions = new com.mesheures.app.programmation.ActionsPlan.Etat();
    }
    static final long JOUR_MS = 24L * 3600_000L;

    static Estimation estimer(Map<String, Object> jour, boolean frais, long genere, long maintenant, ZoneId zone,
                              List<ProgrammationPlan.Item> programmes) { return estimer(jour, null, frais, genere, maintenant, zone, programmes); }
    static Estimation estimer(Map<String, Object> jour, Map<String, Object> regles, boolean frais, long genere, long maintenant, ZoneId zone,
                              List<ProgrammationPlan.Item> programmes) { return estimer(jour, regles, frais, genere, maintenant, zone, programmes, null); }
    /* V39.0.2 : texte du TTE pendant le service. Minimum de TTE (réglage « minimum 4h30 ») plus grand que le temps
       réellement travaillé : « travaillé 2h55 · compté 4h30 (minimum) » ; sinon « TTE 5h10 ». */
    public static String tteService(double travailleMin, double tteMin, double plancherMin) {
        if (plancherMin > 0 && travailleMin >= 0 && travailleMin < plancherMin && tteMin >= plancherMin)
            return "travaillé " + hm(travailleMin) + " · compté " + hm(tteMin) + " (minimum)";
        return "TTE " + hm(tteMin);
    }

    static Estimation estimer(Map<String, Object> jour, Map<String, Object> regles, boolean frais, long genere, long maintenant, ZoneId zone,
                              List<ProgrammationPlan.Item> programmes, List<com.mesheures.app.programmation.ActionsPlan.Entree> journal) {
        Estimation e = new Estimation();
        ProgrammationPlan.Item natif = null;
        if (programmes != null) for (ProgrammationPlan.Item it : programmes) {
            if (it.debMs > 0 && it.debMs <= maintenant && it.debMs > maintenant - JOUR_MS && (it.finMs <= 0 || it.finMs > Math.max(genere, it.debMs))) { natif = it; break; }
        }
        long deb, fin = maintenant;
        double base, resume, plancher = jour == null ? 0 : nombre(jour, "ttePlancherMin");
        List<long[]> pauses = new ArrayList<>();
        if (frais && jour != null && bool(jour, "enService") && genere > 0) {
            deb = genere; base = nombre(jour, "ampMin") - nombre(jour, "pauseMin"); resume = nombre(jour, "tteMin");
            e.resume = true; e.jour = date(texte(jour, "date")); e.cle = texte(jour, "date"); e.tteResume = resume;
            Object l = jour.get("pauses");
            if (l instanceof List) for (Object x : (List<?>) l) if (x instanceof List && ((List<?>) x).size() == 2
                    && ((List<?>) x).get(0) instanceof Double && ((List<?>) x).get(1) instanceof Double)
                pauses.add(new long[]{((Double) ((List<?>) x).get(0)).longValue(), ((Double) ((List<?>) x).get(1)).longValue()});
            if (natif != null && natif.finMs > 0) { e.finProgrammee = natif.finMs; if (natif.finMs <= maintenant) fin = natif.finMs; }
        } else if (natif != null && natif.debMs > genere) {
            deb = natif.debMs; base = 0; resume = 0; plancher = 0; e.cle = natif.k;
            e.jour = Instant.ofEpochMilli(natif.debMs).atZone(zone).toLocalDate();
            if (natif.finMs > 0) { e.finProgrammee = natif.finMs; if (natif.finMs <= maintenant) fin = natif.finMs; }
        } else {
            return e;
        }
        /* V38.0.0 : pauses et fin de service du journal (boutons), pas encore écrites dans la journée par l'application */
        e.actions = com.mesheures.app.programmation.ActionsPlan.etat(journal, e.cle);
        long debutService = e.resume ? (long) nombre(jour, "debutEpoch") : deb;
        List<long[]> boutons = new ArrayList<>(e.actions.pauses);
        if (e.actions.enPause) boutons.add(new long[]{e.actions.pauseDepuis, maintenant});
        if (e.actions.fin > 0 && e.actions.fin < fin) fin = Math.max(deb, e.actions.fin);
        fin = Math.min(fin, deb + JOUR_MS);
        if (fin <= deb && boutons.isEmpty()) { e.enCours = fin == maintenant; return e; }
        if (fin < deb) fin = deb;
        /* en minutes d'horloge, comme l'application (heure début et heure courante en HH:MM) */
        long m0 = Math.floorDiv(deb, 60000L), m1 = Math.floorDiv(fin, 60000L), pause = 0;
        for (long[] p : pauses) pause += Math.max(0, Math.min(m1, Math.floorDiv(p[1], 60000L)) - Math.max(m0, Math.floorDiv(p[0], 60000L)));
        /* une pause du journal compte en entier depuis le début du service : le dernier calcul de l'application ne la connaît pas */
        long ms0 = Math.floorDiv(Math.min(debutService > 0 ? debutService : deb, deb), 60000L);
        for (long[] p : boutons) pause += Math.max(0, Math.min(m1, Math.floorDiv(p[1], 60000L)) - Math.max(ms0, Math.floorDiv(p[0], 60000L)));
        double ecoule = m1 - m0 - pause;
        e.pauseEnPlus = pause;
        e.delta = (int) Math.max(0, Math.round(Math.max(plancher, base + ecoule) - resume));
        e.enCours = fin == maintenant;
        elements(e, jour, regles, m0, m1, zone);
        return e;
    }

    /** V37.9.0 : nuit (minutes d'amplitude dans la plage de nuit), IDAJ (amplitude au-delà du seuil), férié (TTE),
     *  panier « Auto » (fenêtre repas couverte), et pour un service démarré par l'alarme : journée (habillage), dimanche. */
    static void elements(Estimation e, Map<String, Object> jour, Map<String, Object> regles, long m0, long m1, ZoneId zone) {
        if (regles == null || e.jour == null || m1 <= m0) return;
        long minuit = Math.floorDiv(e.jour.atStartOfDay(zone).toInstant().toEpochMilli(), 60000L);
        String type = e.resume ? texte(jour, "type") : "T";
        Object n = regles.get("nuit");
        if (n instanceof List && ((List<?>) n).size() == 2 && ((List<?>) n).get(0) instanceof Double && ((List<?>) n).get(1) instanceof Double) {
            int nd = ((Double) ((List<?>) n).get(0)).intValue(), nf = ((Double) ((List<?>) n).get(1)).intValue();
            for (long m = m0; m < m1; m++) { long tm = Math.floorMod(m - minuit, 1440L); if (tm >= nd || tm < nf) e.nuit++; }
        }
        if (!"T".equals(type)) return;   /* service de nuit (NUIT) : ni IDAJ, ni panier, ni férié (cdRaw) */
        double debMin = e.resume ? nombre(jour, "debMin") : m0 - minuit;
        double amp0 = e.resume ? nombre(jour, "ampMin") : 0, amp1 = amp0 + (m1 - m0), seuil = nombre(regles, "idajSeuilMin");
        if (seuil > 0) e.idaj = Math.max(0, amp1 - seuil) - Math.max(0, amp0 - seuil);
        if (e.resume && bool(jour, "ferie")) e.ferie = e.delta;
        Map<String, Object> repas = e.resume ? objet(jour, "repas") : null;
        boolean auto = repas == null ? !e.resume : "AUTO".equals(texte(repas, "choix"));
        if (auto) {
            /* V39.3.1 : un panier par plage repas couverte (midi et soir = 2), comme cdRaw ; on retire ceux que l'application
               comptait déjà au dernier instantané (repas.compte). */
            double b = debMin + amp1;   /* fin du service en minutes du jour (au-delà de 1440 après minuit) */
            int couvertes = 0;
            Object f = regles.get("fenetresRepas");
            if (f instanceof List) for (Object w : (List<?>) f) if (w instanceof List && ((List<?>) w).size() == 2) {
                double wd = ((Double) ((List<?>) w).get(0)), wf = ((Double) ((List<?>) w).get(1));
                if (debMin <= wd && b >= wf) couvertes++;
            }
            int deja = repas == null ? 0 : (int) Math.max(0, nombre(repas, "compte"));
            e.paniers = Math.max(0, couvertes - deja);
        }
        if (!e.resume) { e.journees = 1; if (e.jour.getDayOfWeek() == java.time.DayOfWeek.SUNDAY) e.dimanches = 1; }
    }

    /** Paliers de la quatorzaine (calcPer) : normales jusqu'à l'objectif, HS 25 % jusqu'au plafond, puis HS 50 %. */
    static double[] paliers(double seuil, double objectif, double max25) {
        double nor = Math.min(seuil, objectif), h25 = Math.min(Math.max(seuil - objectif, 0), max25), h50 = Math.max(seuil - objectif - max25, 0);
        return new double[]{nor, h25, h50};
    }
    static final String E = "≈ ";

    /** V40.1.2 : entrée « avance » du résumé pour ce jour, null si absente. */
    static Map<String, Object> avance(Map<String, Object> o, LocalDate jour) {
        Object l = o.get("avance");
        if (!(l instanceof List)) return null;
        for (Object x : (List<?>) l) {
            if (!(x instanceof Map)) continue;
            Map<String, Object> e = cast(x);
            if (jour.equals(date(texte(e, "date"))) && e.get("jour") instanceof Map) return e;
        }
        return null;
    }

    public static Vue construire(String json, long maintenant, ZoneId zone, List<ProgrammationPlan.Item> programmes) {
        return construire(json, maintenant, zone, programmes, null);
    }
    /** V38.0.0 : journal = actions faites depuis la notification ou le widget, en attente de l'application. */
    public static Vue construire(String json, long maintenant, ZoneId zone, List<ProgrammationPlan.Item> programmes,
                                 List<com.mesheures.app.programmation.ActionsPlan.Entree> journal) {
        Vue v = new Vue();
        LocalDate auj = Instant.ofEpochMilli(maintenant).atZone(zone).toLocalDate();
        v.titre = jourLong(auj);
        Map<String, Object> o = null;
        try { Object x = Json.lire(json); if (x instanceof Map) o = cast(x); } catch (RuntimeException e) { o = null; }
        if (o == null || !SCHEMA.equals(texte(o, "schema"))) {
            v.perime = true;
            v.principal = "Ouvre MesHeures pour afficher tes heures";
            serviceNatif(v, null, 0L, maintenant, zone, programmes, auj);
            actions(v, estimer(null, null, false, 0L, maintenant, zone, programmes, journal), maintenant, zone);
            return v;
        }
        LocalDate date = date(texte(o, "date"));
        long genere = (long) nombre(o, "genereLe");
        if (genere > 0) v.donneesDu = Instant.ofEpochMilli(genere).atZone(zone).toOffsetDateTime().withNano(0).toString();
        Map<String, Object> jour = objet(o, "jour");
        /* V37.8.1-D : un service en cours au dernier calcul reste le service du moment après minuit (nuit), 24 h au plus */
        boolean frais = auj.equals(date) || (jour != null && bool(jour, "enService") && genere > 0 && maintenant - genere < JOUR_MS && maintenant >= genere);
        /* V40.1.2 : résumé d'un jour précédent, mais l'application a préparé d'avance la ligne d'aujourd'hui (journée saisie ou
           prévue, semaine, quatorzaine, relevé, prochain service, mêmes calculs) : elle tient lieu de résumé du jour. */
        if (!frais && date != null && auj.isAfter(date)) {
            Map<String, Object> av = avance(o, auj);
            if (av != null) {
                Map<String, Object> m = new java.util.HashMap<>(o);
                for (String c : new String[]{"jour", "prochain", "semaine", "quatorzaine", "releve"}) m.put(c, av.get(c));
                o = m; jour = objet(o, "jour"); date = auj; frais = true; v.prepare = true;
            }
        }

        /* Aujourd'hui */
        if (frais && jour != null) {
            String type = texte(jour, "type"), lib = texte(jour, "libelle");
            if (bool(jour, "enService")) {
                v.etat = "EN SERVICE";
                String deb = texte(jour, "deb");
                v.principal = deb.isEmpty() ? "En service" : "En service depuis " + h(deb);
                v.chronoDepuis = (long) nombre(jour, "debutEpoch");
                /* V37.8.0 : le chronomètre donne le temps écoulé ; le TTE (pauses déduites) est celui du dernier résumé, daté. */
                /* V39.0.2 : tant que le minimum (4h30) dépasse le temps travaillé, les deux sont affichés (avant : « TTE 4h30 »
                   après 2h55 de service) */
                v.detail = "Pause " + hm(nombre(jour, "pauseMin")) + " · " + tteService(nombre(jour, "ampMin") - nombre(jour, "pauseMin"),
                        nombre(jour, "tteMin"), nombre(jour, "ttePlancherMin")) + " à " + heure(Instant.ofEpochMilli(genere).atZone(zone));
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

        /* V37.8.1-D : estimation au fil du chronomètre ; le prochain calcul de l'application la remplace */
        Estimation est = estimer(jour, objet(o, "regles"), frais, genere, maintenant, zone, programmes, journal);
        int dEst = est.delta;
        v.estimation = dEst > 0;
        v.estimationEnCours = est.enCours;
        v.estimationMin = dEst;
        if (dEst > 0) {
            String calcul = genere > 0 ? " · calcul " + heure(Instant.ofEpochMilli(genere).atZone(zone)) : "";
            if (est.resume) {
                double tteJour = nombre(jour, "tteMin") + dEst;
                if ("EN SERVICE".equals(v.etat))
                    v.detail = "Pause " + hm(nombre(jour, "pauseMin") + est.pauseEnPlus) + " · TTE " + E + hm(tteJour) + calcul;
                else v.detail = "TTE " + E + hm(tteJour) + " · ouvre MesHeures pour confirmer";
            } else {
                v.detail = "TTE " + E + hm(dEst) + (est.finProgrammee > 0 ? " · fin programmée " + heure(Instant.ofEpochMilli(est.finProgrammee).atZone(zone)) : " · arrêt manuel");
            }
        }

        actions(v, est, maintenant, zone);

        /* Prochain service : celui du résumé, ou un service programmé plus proche connu d'Android */
        String prochainTxt = "", prochainHeure = "";
        LocalDate prochainDate = null;
        long prochainMs = Long.MAX_VALUE;
        Map<String, Object> p = objet(o, "prochain");
        if (p != null) {
            LocalDate pd = date(texte(p, "date"));
            if (pd != null && !pd.isBefore(auj) && !(pd.equals(auj) && v.chronoDepuis > 0)) {
                String deb = texte(p, "deb"), fin = texte(p, "fin"), lib = texte(p, "libelle");
                prochainTxt = relatif(pd, auj) + " · " + (lib.isEmpty() ? "Service" : lib)
                        + (deb.isEmpty() ? "" : " · " + h(deb) + (fin.isEmpty() ? "" : " → " + h(fin)));
                prochainMs = pd.atStartOfDay(zone).toInstant().toEpochMilli() + minutes(deb) * 60000L;
                prochainDate = pd; prochainHeure = h(deb);
            }
        }
        if (programmes != null) for (ProgrammationPlan.Item it : programmes) {
            if ("programme".equals(it.etat) && it.debMs > maintenant && it.debMs < prochainMs) {
                ZonedDateTime d = Instant.ofEpochMilli(it.debMs).atZone(zone);
                prochainMs = it.debMs;
                prochainDate = d.toLocalDate(); prochainHeure = heure(d);
                prochainTxt = relatif(d.toLocalDate(), auj) + " · " + (it.libelle.isEmpty() ? "Service" : it.libelle) + " · " + heure(d)
                        + (it.finMs > 0 ? " → " + heure(Instant.ofEpochMilli(it.finMs).atZone(zone)) : "");
            }
        }
        v.prochain = prochainTxt.isEmpty() ? "" : "Prochain : " + prochainTxt;
        /* V40.3.0 (Centre) : aujourd'hui en congé, repos ou absence (ni service ni travail saisi) : la reprise connue va
           dans le statut ; inconnue, rien n'est annoncé */
        if (frais && jour != null && prochainDate != null && !bool(jour, "enService") && v.chronoDepuis <= 0) {
            String ty = texte(jour, "type");
            if (!ty.isEmpty() && !"T".equals(ty) && !"NUIT".equals(ty) && !"INCONNU".equals(ty))
                v.reprise = "Reprise " + dateCourte(prochainDate) + (prochainHeure.isEmpty() ? "" : " · " + prochainHeure);
        }

        /* Semaine civile */
        String[] detSemaine = null;
        Map<String, Object> s = objet(o, "semaine");
        if (s != null && contient(texte(s, "debut"), texte(s, "fin"), auj)) {
            boolean sd = dEst > 0 && est.jour != null && contient(texte(s, "debut"), texte(s, "fin"), est.jour);
            double tte = nombre(s, "tteMin") + (sd ? dEst : 0), max = nombre(s, "maxMin");
            String ms = sd ? E : "";
            v.semaine = "Semaine " + ms + hm(tte) + (max > 0 ? " / " + hm(max) : "");
            if (max > 0) { v.semainePourcent = (int) Math.min(100, Math.round(tte * 100 / max)); v.semaineDepassee = tte > max; }
            v.semaineTitre = "Semaine du " + court(date(texte(s, "debut")));
            v.semaineTotal = ms + hm(tte) + (max > 0 ? " / " + hm(max) : "");
            detSemaine = new String[]{"Travail semaine", v.semaineTotal, v.semaineDepassee ? "rouge" : "normal"};
            double jourMax = nombre(s, "jourMaxMin");
            Object liste = s.get("jours");
            if (liste instanceof List) for (Object x : (List<?>) liste) {
                if (!(x instanceof Map)) continue;
                Map<String, Object> j = cast(x);
                LocalDate d = date(texte(j, "date"));
                if (d == null) continue;
                Jour l = new Jour();
                l.nom = JOURS_COURTS[d.getDayOfWeek().getValue() - 1].replace(".", "") + " " + d.getDayOfMonth();
                boolean jd = sd && d.equals(est.jour);
                double m = nombre(j, "tteMin") + (jd ? est.delta : 0);
                String tx = texte(j, "texte");
                l.valeur = m > 0 ? (jd ? E : "") + hm(m) : (tx.isEmpty() ? "—" : tx);
                l.pourcent = (int) Math.min(100, Math.round(m * 100 / 720));
                l.aujourdhui = d.equals(auj);
                l.depasse = jourMax > 0 && m > jourMax;
                v.jours.add(l);
            }
        }

        /* V37.8.1-B : quatorzaine en cours (chiffres du bandeau de l'Accueil).
           V37.8.1-D : avec l'estimation, les minutes ajoutées suivent les paliers de calcPer (normales, HS 25 %, HS 50 %)
           et le brut avance du brut d'une heure de chaque catégorie, calculé par l'application (tauxHeureCents). */
        double dNor = 0, d25 = 0, d50 = 0, dBrut = 0;
        boolean hsEstimees = false, brutEstime = false;
        Map<String, Object> q = objet(o, "quatorzaine");
        if (q != null && contient(texte(q, "debut"), texte(q, "fin"), auj)) {
            boolean qd = dEst > 0 && est.jour != null && contient(texte(q, "debut"), texte(q, "fin"), est.jour);
            /* V40.3.0 : tteMin = travail seul (barre) ; baseHsMin = travail + congés payés comptés (paliers des HS) */
            double trav0 = nombre(q, "tteMin"), obj = nombre(q, "objectifMin"), trav = trav0 + (qd ? dEst : 0);
            double tte0 = q.get("baseHsMin") instanceof Double ? nombre(q, "baseHsMin") : trav0, tte = tte0 + (qd ? dEst : 0);
            double conges = nombre(q, "congesMin"), congesAVenir = nombre(q, "congesAVenirMin");
            double h25 = nombre(q, "hs25Min"), h50 = nombre(q, "hs50Min"), restant = nombre(q, "restantMin");
            Map<String, Object> taux = objet(q, "tauxHeureCents");
            if (qd && obj > 0 && q.get("hs25MaxMin") instanceof Double) {
                double max25 = nombre(q, "hs25MaxMin");
                double[] avant = paliers(tte0, obj, max25), apres = paliers(tte, obj, max25);
                dNor = apres[0] - avant[0]; d25 = apres[1] - avant[1]; d50 = apres[2] - avant[2];
                h25 += d25; h50 += d50; restant = Math.max(0, obj - tte); hsEstimees = true;
                if (taux != null && q.get("brutCents") instanceof Double) {
                    dBrut = (dNor * nombre(taux, "nor") + d25 * nombre(taux, "h25") + d50 * nombre(taux, "h50")) / 60.0
                          /* V37.9.0 : nuit, IDAJ, férié (par heure) ; panier IR, dimanche, journée d'habillage (par unité) */
                          + (est.nuit * nombre(taux, "nuit") + est.idaj * nombre(taux, "idaj") + est.ferie * nombre(taux, "fer")) / 60.0
                          + est.paniers * nombre(taux, "ir") + est.dimanches * nombre(taux, "dim") + est.journees * nombre(taux, "hab");
                    brutEstime = true;
                }
            }
            String m = qd ? E : "";
            v.quatorzaineTitre = "Quatorzaine " + court(date(texte(q, "debut"))) + " → " + court(date(texte(q, "fin")));
            v.quatorzaineTotal = m + hm(trav) + (obj > 0 ? " / " + hm(obj) : "");
            v.quatorzainePourcent = obj > 0 ? (int) Math.min(100, Math.round(trav * 100 / obj)) : 0;
            v.quatorzaineDetail = (hsEstimees ? E : "") + "Restant " + hm(restant) + " · HS 25 % " + hm(h25) + " · HS 50 % " + hm(h50)
                    + (conges > 0 ? " · congés " + hm(conges) : "");
            /* V40.3.0 (Centre) : détails de la quatorzaine ; travail et congés distingués, HS selon la base (congés compris) */
            LocalDate qdeb = date(texte(q, "debut")), qfin = date(texte(q, "fin"));
            if (qdeb != null && qfin != null) v.details.add(new String[]{"Quatorzaine", periode(qdeb, qfin), "normal"});
            v.details.add(new String[]{"Travail quatorzaine", m + hm(trav), "normal"});
            if (conges > 0) {
                v.details.add(new String[]{"Congés payés comptés", hm(conges) + (congesAVenir > 0 ? " · dont " + hm(congesAVenir) + " à venir" : ""), "normal"});
                v.details.add(new String[]{"Base des heures sup", (qd ? E : "") + hm(tte) + (obj > 0 ? " / " + hm(obj) : ""), "normal"});
            }
            if (obj > 0) v.details.add(new String[]{"Au-delà de " + hm(obj), (hsEstimees ? E : "") + hm(h25 + h50), h25 + h50 > 0 ? "orange" : "normal"});
            /* le restant et les HS ne coexistent pas (HS au-delà de l'objectif) : forme courte sans perte, pour le 4 × 2 */
            v.quatorzaineDetailCourt = (hsEstimees ? E : "") + (restant > 0 || h25 + h50 <= 0 ? "Restant " + hm(restant) + " · HS 0h00" : "HS 25 % " + hm(h25) + " · HS 50 % " + hm(h50));
            if (q.get("brutCents") instanceof Double) {
                v.quatorzaineMontant = (brutEstime ? E : "") + euros(nombre(q, "brutCents") + dBrut);
                v.quatorzaineBrut = v.quatorzaineMontant + " brut";
            }
        }

        if (detSemaine != null) v.details.add(detSemaine);
        /* V40.3.0 (Centre) : dernière saisie = dernière inscription du journal scellé (journée saisie ou modifiée) */
        try {
            String ds = texte(o, "derniereSaisie");
            if (!ds.isEmpty()) {
                ZonedDateTime z = java.time.OffsetDateTime.parse(ds).atZoneSameInstant(zone);
                v.details.add(new String[]{"Dernière saisie", dateCourte(z.toLocalDate()) + " à " + heure(z), "normal"});
            }
        } catch (RuntimeException e) { /* date illisible : détail omis */ }
        while (v.details.size() > 10) v.details.remove(v.details.size() - 1);

        /* Relevé en cours (deux quatorzaines dont celle en cours : mêmes minutes, mêmes HS, même brut en plus) */
        Map<String, Object> r = objet(o, "releve");
        if (r != null && contient(texte(r, "debut"), texte(r, "fin"), auj)) {
            boolean rd = dEst > 0 && est.jour != null && contient(texte(r, "debut"), texte(r, "fin"), est.jour);
            v.releveTitre = "Relevé " + court(date(texte(r, "debut"))) + " → " + court(date(texte(r, "fin"))) + (rd ? " · estimé" : "");
            v.releve = (rd ? E : "") + "TTE " + hm(nombre(r, "tteMin") + (rd ? dEst : 0)) + " · HS 25 % " + hm(nombre(r, "hs25Min") + (rd && hsEstimees ? d25 : 0))
                    + " · HS 50 % " + hm(nombre(r, "hs50Min") + (rd && hsEstimees ? d50 : 0));
            boolean rb = rd && brutEstime;
            double brut0 = nombre(r, "brutCents");
            if (r.get("brutCents") instanceof Double) v.brut = (rb ? E : "") + euros(brut0 + (rb ? dBrut : 0));
            double coef = 0;
            if (r.get("netCents") instanceof Double) {
                double net0 = nombre(r, "netCents");
                coef = brut0 > 0 ? net0 / brut0 : 0;   /* net salaire = brut × coefficient (brutOf) */
                v.net = (rb ? E : "") + euros(net0 + (rb ? dBrut * coef : 0));
            }
            /* V37.9.1-D : net à payer du relevé (= « Total versé estimé » de l'écran Paie : net salaire + IR exonéré + IRU) ;
               pendant le chronomètre, le brut estimé passe au net par le coefficient, et chaque panier IR estimé ajoute ce
               qu'il ajoute au total versé dans l'application (irVerse, part exonérée comprise) */
            v.releveNetTitre = "Relevé " + court(date(texte(r, "debut"))) + " → " + court(date(texte(r, "fin")));
            if (r.get("bulletinNetCents") instanceof Double) {
                v.releveNet = euros(nombre(r, "bulletinNetCents")) + " net payé";
            } else if (r.get("totalCents") instanceof Double) {
                Map<String, Object> tq = q == null ? null : objet(q, "tauxHeureCents");
                double dTotal = 0;
                if (rb) {
                    dTotal = dBrut * coef;
                    if (tq != null && tq.get("irVerse") instanceof Double) dTotal += est.paniers * (nombre(tq, "irVerse") - coef * nombre(tq, "ir"));
                }
                v.releveNet = (rb ? E : "") + euros(nombre(r, "totalCents") + dTotal) + " net";
            } else {
                v.releveNetTitre = "";
            }
        }

        /* V37.8.0 : pied seulement quand il faut agir (résumé d'un autre jour) ; sinon la place sert au relevé. */
        v.pied = frais ? "" : (date == null ? "Ouvre MesHeures" : "Données du " + court(date) + " · ouvre MesHeures");
        return v;
    }

    /** V38.0.0 : état du service d'après le journal des actions (pause en cours, fin demandée) et bouton à proposer. */
    private static void actions(Vue v, Estimation est, long maintenant, ZoneId zone) {
        if (est.cle.isEmpty()) return;
        com.mesheures.app.programmation.ActionsPlan.Etat a = est.actions;
        if (a.fin > 0) {
            if (!"EN SERVICE".equals(v.etat)) return;
            v.etat = ""; v.chronoDepuis = 0L;
            v.principal = "Service terminé à " + heure(Instant.ofEpochMilli(a.fin).atZone(zone));
            v.detail = (est.delta > 0 || est.resume ? "TTE " + E + hm((est.resume ? est.tteResume : 0) + est.delta) + " · " : "") + "ouvre MesHeures pour confirmer";
            return;
        }
        if (!"EN SERVICE".equals(v.etat)) return;
        v.actionCle = est.cle;
        if (a.enPause) {
            v.etat = "EN PAUSE";
            v.principal = "En pause depuis " + heure(Instant.ofEpochMilli(a.pauseDepuis).atZone(zone));
            v.actionType = com.mesheures.app.programmation.ActionsPlan.REPRISE; v.actionLibelle = "Reprise";
        } else {
            v.actionType = com.mesheures.app.programmation.ActionsPlan.PAUSE; v.actionLibelle = "Pause";
        }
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
    static final String[] MOIS_COURTS = {"janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."};
    /** V40.3.0 : « lun. 5 janv. » */
    static String dateCourte(LocalDate d) {
        return JOURS_COURTS[d.getDayOfWeek().getValue() - 1].toLowerCase(Locale.FRANCE) + " " + d.getDayOfMonth() + " " + MOIS_COURTS[d.getMonthValue() - 1];
    }
    /** V40.3.0 : « 14 au 27 déc. », « 28 déc. au 10 janv. » */
    static String periode(LocalDate a, LocalDate b) {
        return a.getDayOfMonth() + (a.getMonthValue() == b.getMonthValue() ? "" : " " + MOIS_COURTS[a.getMonthValue() - 1]) + " au " + b.getDayOfMonth() + " " + MOIS_COURTS[b.getMonthValue() - 1];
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
