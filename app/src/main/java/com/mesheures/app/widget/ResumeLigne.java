package com.mesheures.app.widget;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Centre de commandement d'Étal (Coffre#26) : la ligne MesHeures, tirée du contenu du widget Service (WidgetModele).
 * Aucun calcul ici : service du jour, prochain service, semaine sur 48 h et quatorzaine sur 70 h tels que le widget
 * les affiche. Données d'un autre jour : ton gris et pas de barre, jamais présentées comme celles du jour.
 * Contrat (même texte dans Étal) : docs/centre-commandement.md.
 */
public final class ResumeLigne {
    private ResumeLigne() { }

    public static final int VERSION = 1;
    /** Au-delà de ce pourcentage du plafond, la barre passe à l'orange ; à 100 % et plus, au rouge. */
    static final int SEUIL_ORANGE = 90;

    static String ton(int pourcent, boolean depasse) {
        if (depasse || pourcent >= 100) return "rouge";
        return pourcent >= SEUIL_ORANGE ? "orange" : "vert";
    }

    /** Ligne publiée pour Étal : principal (service du jour), statut (prochain service), ton, barres. */
    public static JSONObject json(WidgetModele.Vue v, String genere) throws JSONException { return json(v, genere, false); }

    /**
     * V40.3.0 (Centre) : toujours en version 1. statut = reprise après un congé ou un repos si elle est connue ; donneesDu =
     * dernière vérification des données par l'application (jamais l'heure de la réponse) ; details (dix au plus) seulement
     * pour Centre, lecteur vérifié par ResumeProvider (paquet et certificat). Une information inconnue est omise.
     */
    public static JSONObject json(WidgetModele.Vue v, String genere, boolean details) throws JSONException {
        JSONObject o = new JSONObject().put("version", VERSION).put("genere", genere);
        if (v.donneesDu != null && !v.donneesDu.isEmpty()) o.put("donneesDu", v.donneesDu);
        o.put("principal", v.principal == null ? "" : v.principal);
        String prochain = v.prochain == null ? "" : v.prochain.replaceFirst("^Prochain : ", "").replace(" · Service · ", " · ");
        o.put("statut", v.perime ? "" : (v.reprise != null && !v.reprise.isEmpty() ? v.reprise : prochain));
        JSONArray barres = new JSONArray();
        if (!v.perime && v.semainePourcent >= 0 && !v.semaineTotal.isEmpty())
            barres.put(barre("Sem.", v.semaineTotal, v.semainePourcent, ton(v.semainePourcent, v.semaineDepassee)));
        if (!v.perime && v.quatorzainePourcent >= 0 && !v.quatorzaineTotal.isEmpty())
            barres.put(barre("Quat.", v.quatorzaineTotal, v.quatorzainePourcent, ton(v.quatorzainePourcent, false)));
        o.put("barres", barres);
        String ton = "normal";
        if (v.perime) ton = "gris";
        else for (int i = 0; i < barres.length(); i++) {
            String t = barres.getJSONObject(i).getString("ton");
            if ("rouge".equals(t)) ton = "rouge";
            else if ("orange".equals(t) && !"rouge".equals(ton)) ton = "orange";
        }
        if ("EN SERVICE".equals(v.etat) && "normal".equals(ton)) ton = "vert";
        o.put("ton", ton);
        if (details && v.details != null && !v.details.isEmpty()) {
            JSONArray d = new JSONArray();
            for (String[] x : v.details) {
                if (d.length() >= 10) break;
                /* données d'un autre jour : seule la dernière saisie reste un fait ; les chiffres périmés sont omis */
                if (v.perime && !"Dernière saisie".equals(x[0])) continue;
                d.put(new JSONObject().put("libelle", x[0]).put("valeur", x[1].replace("≈ ", "≈")).put("ton", x[2]));
            }
            if (d.length() > 0) o.put("details", d);
        }
        return o;
    }

    static JSONObject barre(String libelle, String valeur, int pourcent, String ton) throws JSONException {
        return new JSONObject().put("libelle", libelle).put("valeur", valeur.replace("≈ ", "≈")).put("pourcent", Math.max(0, Math.min(100, pourcent))).put("ton", ton);
    }
}
