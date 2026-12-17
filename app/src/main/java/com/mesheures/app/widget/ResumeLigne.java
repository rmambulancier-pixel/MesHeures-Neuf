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
    public static JSONObject json(WidgetModele.Vue v, String genere) throws JSONException {
        JSONObject o = new JSONObject().put("version", VERSION).put("genere", genere);
        o.put("principal", v.principal == null ? "" : v.principal);
        String prochain = v.prochain == null ? "" : v.prochain.replaceFirst("^Prochain : ", "").replace(" · Service · ", " · ");
        o.put("statut", v.perime ? "" : prochain);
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
        return o.put("ton", ton);
    }

    static JSONObject barre(String libelle, String valeur, int pourcent, String ton) throws JSONException {
        return new JSONObject().put("libelle", libelle).put("valeur", valeur.replace("≈ ", "≈")).put("pourcent", Math.max(0, Math.min(100, pourcent))).put("ton", ton);
    }
}
