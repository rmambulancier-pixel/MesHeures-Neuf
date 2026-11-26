package com.mesheures.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import com.mesheures.app.MainActivity;
import com.mesheures.app.R;

/**
 * V37.8.0 : widget « MesHeures · Semaine et paie ». Même contenu que le widget Service (WidgetModele, même résumé),
 * autre présentation : TTE de chaque jour de la semaine civile, total et plafond, relevé en cours (TTE, HS, brut, net).
 * Mises à jour : celles du widget Service (MhWidgetProvider.refreshAll appelle refreshAll ici).
 */
public class MhWidgetSemaineProvider extends AppWidgetProvider {
    static final int[][] LIGNES = {
        {R.id.widget_j0_nom, R.id.widget_j0_barre, R.id.widget_j0_barre_depasse, R.id.widget_j0_val},
        {R.id.widget_j1_nom, R.id.widget_j1_barre, R.id.widget_j1_barre_depasse, R.id.widget_j1_val},
        {R.id.widget_j2_nom, R.id.widget_j2_barre, R.id.widget_j2_barre_depasse, R.id.widget_j2_val},
        {R.id.widget_j3_nom, R.id.widget_j3_barre, R.id.widget_j3_barre_depasse, R.id.widget_j3_val},
        {R.id.widget_j4_nom, R.id.widget_j4_barre, R.id.widget_j4_barre_depasse, R.id.widget_j4_val},
        {R.id.widget_j5_nom, R.id.widget_j5_barre, R.id.widget_j5_barre_depasse, R.id.widget_j5_val},
        {R.id.widget_j6_nom, R.id.widget_j6_barre, R.id.widget_j6_barre_depasse, R.id.widget_j6_val},
    };

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
        MhWidgetProvider.programmerMinuit(context);
        MhWidgetProvider.programmerMinute(context);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        updateOne(context, manager, id);
    }

    public static void refreshAll(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            for (int id : manager.getAppWidgetIds(new ComponentName(context, MhWidgetSemaineProvider.class))) updateOne(context, manager, id);
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresWidget", "semaine", e);
        }
    }

    private static void updateOne(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_mesheures_semaine);
        WidgetModele.Vue m = MhWidgetProvider.modele(context, System.currentTimeMillis());
        int on = context.getColor(R.color.wg_on), onv = context.getColor(R.color.wg_onv), primaire = context.getColor(R.color.wg_primary);

        v.setTextViewText(R.id.widget_semaine_titre, m.semaineTitre.isEmpty() ? m.titre : m.semaineTitre);
        v.setTextViewText(R.id.widget_semaine_total, m.semaineTotal.isEmpty() ? "—" : m.semaineTotal);
        for (int i = 0; i < LIGNES.length; i++) {
            int[] l = LIGNES[i];
            WidgetModele.Jour j = i < m.jours.size() ? m.jours.get(i) : null;
            if (j == null) {
                v.setTextViewText(l[0], WidgetModele.JOURS_COURTS[i].replace(".", ""));
                v.setTextViewText(l[3], "—");
                v.setProgressBar(l[1], 100, 0, false);
                v.setViewVisibility(l[1], View.VISIBLE);
                v.setViewVisibility(l[2], View.GONE);
                continue;
            }
            v.setTextViewText(l[0], j.nom);
            v.setTextViewText(l[3], j.valeur);
            v.setTextColor(l[0], j.aujourdhui ? primaire : onv);
            v.setTextColor(l[3], j.aujourdhui ? primaire : on);
            v.setViewVisibility(l[1], j.depasse ? View.GONE : View.VISIBLE);
            v.setViewVisibility(l[2], j.depasse ? View.VISIBLE : View.GONE);
            v.setProgressBar(j.depasse ? l[2] : l[1], 100, j.pourcent, false);
        }

        v.setViewVisibility(R.id.widget_carte, m.releveTitre.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.widget_releve_titre, m.releveTitre);
        MhWidgetProvider.texte(v, R.id.widget_releve, m.releve);
        v.setTextViewText(R.id.widget_brut, m.brut.isEmpty() ? "—" : m.brut);
        v.setViewVisibility(R.id.widget_net_bloc, m.net.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.widget_net, m.net);
        MhWidgetProvider.texte(v, R.id.widget_pied, m.pied);

        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, widgetId + 20000, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(widgetId, v);
    }
}
