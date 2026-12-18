package com.mesheures.app.widget;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Centre de commandement d'Étal, fraîcheur (contrat d'Étal 1.73.0, docs/centre-commandement.md du dépôt
 * VintedAssistantMobile) : à chaque changement de la ligne publiée par ResumeProvider (début et fin de service, nouvelle
 * saisie, pause, estimation qui avance), MesHeures prévient Étal par une diffusion adressée à son seul paquet. Étal relit
 * alors la ligne par le fournisseur (paquet et certificat vérifiés). La diffusion ne porte aucune donnée.
 *
 * Appelé là où le widget Service est remis à jour (MhWidgetProvider.refreshAll et onUpdate) : même contenu, même moment.
 * Rien n'est envoyé si la ligne n'a pas changé (l'horodatage « genere » n'est pas un changement).
 */
public final class ResumeDiffusion {
    private ResumeDiffusion() { }

    public static final String ACTION = "fr.vintedassistant.mobile.action.CENTRE_REFRESH";
    static final String PREFS = "mh_resume_diffusion";
    static final String CLE = "signature";
    /** Ligne illisible : ResumeProvider renvoie un curseur vide ; c'est aussi un état, signalé une fois. */
    static final String ILLISIBLE = "illisible";

    /** Contenu de la ligne sans son horodatage : deux lectures identiques à des moments différents ont la même signature. */
    public static String signature(JSONObject ligne) throws JSONException {
        if (ligne == null) return ILLISIBLE;
        JSONObject c = new JSONObject(ligne.toString());
        c.remove("genere");
        return c.toString();
    }

    /** Faut-il prévenir Étal ? Oui à la première signature connue et à chaque différence. */
    public static boolean aSignaler(String precedente, String nouvelle) {
        return nouvelle != null && !nouvelle.equals(precedente);
    }

    /** Calcule la ligne comme ResumeProvider, compare à la dernière signalée, diffuse si elle a changé. Jamais d'exception. */
    public static boolean signaler(Context ctx, long maintenant) {
        try {
            String sig;
            try { sig = signature(ResumeLigne.json(MhWidgetProvider.modele(ctx, maintenant), "")); }
            catch (Exception e) { sig = ILLISIBLE; }
            SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            if (!aSignaler(p.getString(CLE, null), sig)) return false;
            p.edit().putString(CLE, sig).apply();
            ctx.sendBroadcast(new Intent(ACTION).setPackage(ResumeProvider.ETAL_PAQUET));
            return true;
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresResume", "diffusion", e);
            return false;
        }
    }
}
