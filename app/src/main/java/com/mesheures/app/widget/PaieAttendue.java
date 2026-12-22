package com.mesheures.app.widget;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * V40.2.0 : net attendu des derniers relevés terminés, pour MoneyPilot (content://com.mesheures.app.resume/paie).
 *
 * Source : le résumé du widget écrit par l'application (app-v378-widget.js, champ « paies »). Aucun calcul ici : le
 * net payé du bulletin quand il est importé (il fait foi), sinon le total versé estimé de l'écran Paie. Aucun écart
 * n'est calculé ni classé : MoneyPilot compare aux virements reçus, le détail par mécanisme reste dans MesHeures.
 * Contrat (même texte dans MoneyPilot) : docs/paie-moneypilot.md.
 */
public final class PaieAttendue {
    private PaieAttendue() { }

    public static final int VERSION = 1;

    /** Document publié à MoneyPilot à partir du résumé brut du widget (null ou illisible : liste vide). */
    public static JSONObject json(String resume, String genere) throws JSONException {
        JSONObject o = new JSONObject().put("version", VERSION).put("genere", genere);
        JSONArray out = new JSONArray();
        JSONArray paies = null;
        if (resume != null) {
            try { paies = new JSONObject(resume).optJSONArray("paies"); } catch (JSONException e) { paies = null; }
        }
        if (paies != null) for (int i = 0; i < paies.length(); i++) {
            JSONObject p = paies.optJSONObject(i);
            if (p == null) continue;
            String debut = p.optString("debut", ""), fin = p.optString("fin", "");
            if (!date(debut) || !date(fin)) continue;
            long bulletin = centimes(p, "bulletinNetCents"), estime = centimes(p, "totalCents");
            if (bulletin <= 0 && estime <= 0) continue;
            out.put(new JSONObject().put("debut", debut).put("fin", fin)
                    .put("netAttenduCents", bulletin > 0 ? bulletin : estime)
                    .put("source", bulletin > 0 ? "bulletin" : "estimation"));
        }
        return o.put("releves", out);
    }

    private static boolean date(String s) { return s.matches("\\d{4}-\\d{2}-\\d{2}"); }

    private static long centimes(JSONObject p, String k) {
        if (!p.has(k) || p.isNull(k)) return 0;
        double v = p.optDouble(k, 0);
        return Double.isFinite(v) ? Math.round(v) : 0;
    }
}
