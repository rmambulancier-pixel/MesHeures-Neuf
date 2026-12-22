package com.mesheures.app.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import com.mesheures.app.MainActivity;
import com.mesheures.app.R;
import com.mesheures.app.programmation.ProgrammationNative;
import com.mesheures.app.programmation.ProgrammationPlan;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * V37.8.0 : widget « MesHeures · Service » (le relevé et la paie : MhWidgetSemaineProvider).
 * V37.8.0-A : widget MesHeures, miroir passif. Le contenu est décidé par WidgetModele (logique pure, testée dans la JVM) ;
 * ici : choix de la taille, pose des textes, chronomètre, clics et mises à jour (minuit, services programmés).
 */
public class MhWidgetProvider extends AppWidgetProvider {
    public static final String PREFS = "mh_widget";
    public static final String KEY_PAYLOAD = "payload";
    public static final String ACTION_REFRESH = "com.mesheures.app.widget.REFRESH";
    /** Sous PETIT_LARGEUR dp de large : petit format. */
    static final int PETIT_LARGEUR = 230;
    /* V37.8.1-C : hauteur nécessaire (dp) de chaque format = fixe + par unité de taille de police (Paramètres > Affichage).
       Valeurs tirées des mises en page par tests/lib/widget-hauteur.js (vérifiées par v378-widget-android.test.js).
       Avant (37.8.1-B) : seuils fixes comparés à la hauteur annoncée au widget ; sur le Pixel (police agrandie), celle-ci
       dépassait la place réelle et la dernière ligne était coupée. Maintenant Android choisit le format qui tient. */
    static final int[] MOYEN_SANS_Q = {47, 96}, MOYEN_SANS_LIGNE = {50, 114}, MOYEN = {53, 129}, MOYEN_NET = {56, 147}, GRAND = {96, 168}, PIED = {6, 16};
    /* V37.9.1-D : MOYEN_NET = MOYEN + ligne « Relevé … net » ; GRAND comprend cette ligne */
    static int besoin(int[] c, float police, boolean pied) {
        float p = Math.max(1f, police);   /* police réduite : la hauteur du bouton + domine, on garde celle de la police normale */
        return Math.round(c[0] + c[1] * p + (pied ? PIED[0] + PIED[1] * p : 0));
    }

    /** Formats du widget Service, du plus petit au plus complet. */
    enum Format { PETIT, MOYEN_SANS_Q, MOYEN_SANS_LIGNE, MOYEN, MOYEN_NET, GRAND }

    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_REFRESH.equals(intent.getAction())) refreshAll(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
        programmerMinuit(context);
        programmerMinute(context);
        ResumeDiffusion.signaler(context, System.currentTimeMillis());
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        updateOne(context, manager, id);
    }

    public static void refreshAll(Context context) {
        MhWidgetSemaineProvider.refreshAll(context);   /* V37.8.0 : les deux widgets suivent les mêmes mises à jour */
        programmerMinute(context);
        MhWidgetCompactProvider.refreshAll(context);   /* Coffre#26 : format compact 4 × 1, mêmes mises à jour */
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, MhWidgetProvider.class));
            for (int id : ids) updateOne(context, manager, id);
            /* V40.1.2 : toujours, widget posé ou non : la ligne du centre de commandement change aussi à minuit */
            programmerMinuit(context);
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresWidget", "refreshAll", e);
        }
        ResumeDiffusion.signaler(context, System.currentTimeMillis());   /* Étal 1.73.0 : relire la ligne si elle a changé */
    }

    /* Android 11 et avant : taille annoncée (portrait : largeur MIN, hauteur MAX). Android 12 et plus : non utilisée,
       le lanceur choisit lui-même parmi les formats fournis selon la place réelle (RemoteViews par taille). */
    static int hauteur(Bundle o) { return o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)); }
    static Format choisir(int largeur, int hauteur, float police, boolean pied) {
        if (largeur > 0 && largeur < PETIT_LARGEUR) return Format.PETIT;
        if (hauteur <= 0) return Format.MOYEN;
        if (hauteur >= besoin(GRAND, police, pied)) return Format.GRAND;
        if (hauteur >= besoin(MOYEN_NET, police, pied)) return Format.MOYEN_NET;
        if (hauteur >= besoin(MOYEN, police, pied)) return Format.MOYEN;
        if (hauteur >= besoin(MOYEN_SANS_LIGNE, police, pied)) return Format.MOYEN_SANS_LIGNE;
        if (hauteur >= besoin(MOYEN_SANS_Q, police, pied)) return Format.MOYEN_SANS_Q;
        return Format.PETIT;
    }

    private static void updateOne(Context context, AppWidgetManager manager, int widgetId) {
        long maintenant = System.currentTimeMillis();
        WidgetModele.Vue m = modele(context, maintenant);
        float police = context.getResources().getConfiguration().fontScale;
        boolean pied = !m.pied.isEmpty();
        RemoteViews v;
        if (Build.VERSION.SDK_INT >= 31) {
            /* du plus petit au plus grand : Android affiche le plus grand qui tient dans la taille réelle */
            Map<SizeF, RemoteViews> formats = new LinkedHashMap<>();
            formats.put(new SizeF(1f, 1f), vue(context, widgetId, Format.PETIT, m, maintenant));
            int precedent = 0;
            for (Format f : new Format[]{Format.MOYEN_SANS_Q, Format.MOYEN_SANS_LIGNE, Format.MOYEN, Format.MOYEN_NET, Format.GRAND}) {
                int h = besoin(constantes(f), police, pied);
                if (h <= precedent) continue;
                formats.put(new SizeF(PETIT_LARGEUR, h), vue(context, widgetId, f, m, maintenant));
                precedent = h;
            }
            v = new RemoteViews(formats);
        } else {
            Bundle o = manager.getAppWidgetOptions(widgetId);
            int w = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
            v = vue(context, widgetId, choisir(w, hauteur(o), police, pied), m, maintenant);
        }
        manager.updateAppWidget(widgetId, v);
    }

    static int[] constantes(Format f) {
        switch (f) {
            case GRAND: return GRAND;
            case MOYEN_NET: return MOYEN_NET;
            case MOYEN: return MOYEN;
            case MOYEN_SANS_LIGNE: return MOYEN_SANS_LIGNE;
            default: return MOYEN_SANS_Q;
        }
    }

    /** Pose les textes d'un format. */
    static RemoteViews vue(Context context, int widgetId, Format f, WidgetModele.Vue m, long maintenant) {
        boolean compact = f == Format.PETIT;
        int layout = compact ? R.layout.widget_mesheures_petit : f == Format.GRAND ? R.layout.widget_mesheures_grand : R.layout.widget_mesheures;
        RemoteViews v = new RemoteViews(context.getPackageName(), layout);

        v.setTextViewText(R.id.widget_titre, m.titre);
        texte(v, R.id.widget_etat, m.etat);
        v.setTextViewText(R.id.widget_principal, m.principal);
        if (m.chronoDepuis > 0) {
            v.setViewVisibility(R.id.widget_chrono, View.VISIBLE);
            v.setChronometer(R.id.widget_chrono, SystemClock.elapsedRealtime() - Math.max(0L, maintenant - m.chronoDepuis), null, true);
        } else {
            v.setChronometer(R.id.widget_chrono, SystemClock.elapsedRealtime(), null, false);
            v.setViewVisibility(R.id.widget_chrono, View.GONE);
        }
        boolean barre = m.semainePourcent >= 0;
        v.setViewVisibility(R.id.widget_barre, barre && !m.semaineDepassee ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.widget_barre_depasse, barre && m.semaineDepassee ? View.VISIBLE : View.GONE);
        if (barre) v.setProgressBar(R.id.widget_barre, 100, m.semainePourcent, false);

        if (compact) {
            texte(v, R.id.widget_semaine, m.semaine);
        } else {
            texte(v, R.id.widget_detail, m.detail);
            texte(v, R.id.widget_prochain, m.prochain);
            texte(v, R.id.widget_pied, m.pied);
            v.setViewVisibility(R.id.widget_s, m.semaineTotal.isEmpty() ? View.GONE : View.VISIBLE);
            v.setTextViewText(R.id.widget_semaine_val, m.semaineTotal);

            /* V37.8.1-C : bandeau Quatorzaine ; le format choisi dit ce qui tient */
            boolean qBandeau = m.quatorzainePourcent >= 0 && f != Format.MOYEN_SANS_Q;
            v.setViewVisibility(R.id.widget_q, qBandeau ? View.VISIBLE : View.GONE);
            if (qBandeau) {
                v.setTextViewText(R.id.widget_q_total, m.quatorzaineTotal);
                v.setProgressBar(R.id.widget_q_barre, 100, m.quatorzainePourcent, false);
                if (f == Format.GRAND) {
                    v.setTextViewText(R.id.widget_q_titre, m.quatorzaineTitre);
                    texte(v, R.id.widget_q_detail, m.quatorzaineDetail);
                    v.setViewVisibility(R.id.widget_q_paie, m.quatorzaineMontant.isEmpty() ? View.GONE : View.VISIBLE);
                    v.setTextViewText(R.id.widget_q_montant, m.quatorzaineMontant);
                } else {
                    boolean ligne = f == Format.MOYEN || f == Format.MOYEN_NET;
                    v.setViewVisibility(R.id.widget_q_ligne, ligne ? View.VISIBLE : View.GONE);
                    texte(v, R.id.widget_q_detail, ligne ? m.quatorzaineDetailCourt : "");
                    texte(v, R.id.widget_q_brut, ligne ? m.quatorzaineBrut : "");
                }
            }

            /* V37.9.1-D : net du relevé en cours (4 semaines) : formats MOYEN_NET et GRAND */
            boolean net = (f == Format.MOYEN_NET || f == Format.GRAND) && !m.releveNetTitre.isEmpty();
            v.setViewVisibility(R.id.widget_r, net ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.widget_r_titre, net ? m.releveNetTitre : "");
            v.setTextViewText(R.id.widget_r_net, net ? m.releveNet : "");

            /* V38.0.0 : pendant un service, le bouton « + » laisse la place à « Pause » ou « Reprise » (sans ouvrir l'application) */
            boolean bouton = !m.actionLibelle.isEmpty() && !m.actionCle.isEmpty();
            v.setViewVisibility(R.id.widget_action, bouton ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.widget_add, bouton ? View.GONE : View.VISIBLE);
            if (bouton) {
                v.setTextViewText(R.id.widget_action, m.actionLibelle);
                v.setOnClickPendingIntent(R.id.widget_action, ProgrammationNative.intentAction(context, m.actionCle, m.actionType));
            }

            Intent add = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("mh_deeplink", "jour");
            v.setOnClickPendingIntent(R.id.widget_add, PendingIntent.getActivity(context, widgetId + 10000, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, widgetId, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    /** Contenu commun aux deux widgets : résumé de l'application + services programmés connus d'Android. */
    static WidgetModele.Vue modele(Context context, long maintenant) {
        String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_PAYLOAD, null);
        String lignes = context.getSharedPreferences(ProgrammationNative.PREFS, Context.MODE_PRIVATE).getString("lignes", "");
        /* V38.0.0 : actions faites depuis la notification ou le widget, que l'application n'a pas encore appliquées */
        List<com.mesheures.app.programmation.ActionsPlan.Entree> journal = com.mesheures.app.programmation.ActionsPlan.parse(ProgrammationNative.actionsLire(context));
        List<ProgrammationPlan.Item> programmes = com.mesheures.app.programmation.ActionsPlan.avecFins(ProgrammationPlan.parse(lignes), journal);
        return WidgetModele.construire(raw, maintenant, ZoneId.systemDefault(), programmes, journal);
    }

    static void texte(RemoteViews v, int id, String s) {
        v.setViewVisibility(id, s == null || s.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(id, s == null ? "" : s);
    }

    /** V37.8.1-D : pendant un service, nouvelle estimation à chaque minute (heures, semaine, quatorzaine, relevé, brut).
     *  Alarme sans réveil (RTC) : écran éteint, rien ne tourne ; à l'allumage, mise à jour immédiate. Hors service : annulée.
     *  Dès que l'application recalcule, son résumé remplace l'estimation (WidgetModele). */
    static final int CODE_MINUTE = 3781;
    static void programmerMinute(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(context, MhWidgetProvider.class).setAction(ACTION_REFRESH);
            PendingIntent pi = PendingIntent.getBroadcast(context, CODE_MINUTE, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            long maintenant = System.currentTimeMillis();
            if (!modele(context, maintenant).estimationEnCours) { am.cancel(pi); return; }
            long suivante = maintenant - maintenant % 60_000L + 60_000L + 500L;
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExact(AlarmManager.RTC, suivante, pi);
            else am.set(AlarmManager.RTC, suivante, pi);
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresWidget", "minute", e);
        }
    }

    /** Mise à jour juste après minuit : le widget ne présente jamais les données de la veille comme celles du jour. */
    static void programmerMinuit(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            long minuit = ZonedDateTime.now(ZoneId.systemDefault()).toLocalDate().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 60_000L;
            Intent i = new Intent(context, MhWidgetProvider.class).setAction(ACTION_REFRESH);
            /* V40.1.2 : réveil (une fois par jour) : la ligne du nouveau jour et le signal au centre de commandement sont prêts
               avant le déverrouillage, pas seulement après */
            am.set(AlarmManager.RTC_WAKEUP, minuit, PendingIntent.getBroadcast(context, 3780, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresWidget", "minuit", e);
        }
    }
}
