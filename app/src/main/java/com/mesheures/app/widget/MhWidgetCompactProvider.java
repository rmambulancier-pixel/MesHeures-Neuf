package com.mesheures.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import com.mesheures.app.MainActivity;
import com.mesheures.app.R;

/**
 * Coffre#26 : widget « MesHeures · Compact » 4 × 1, pour les pages 2 à 4. Même contenu que le widget Service
 * (WidgetModele, même résumé), réduit à une ligne : service du jour, semaine sur 48 h et sa barre.
 * Mises à jour : celles du widget Service (MhWidgetProvider.refreshAll appelle refreshAll ici).
 */
public class MhWidgetCompactProvider extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
        MhWidgetProvider.programmerMinuit(context);
    }

    public static void refreshAll(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            for (int id : manager.getAppWidgetIds(new ComponentName(context, MhWidgetCompactProvider.class))) updateOne(context, manager, id);
        } catch (RuntimeException e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresWidget", "compact", e);
        }
    }

    private static void updateOne(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_mesheures_compact);
        WidgetModele.Vue m = MhWidgetProvider.modele(context, System.currentTimeMillis());
        v.setTextViewText(R.id.widget_titre, m.etat.isEmpty() ? m.titre : m.titre + " · " + m.etat.toLowerCase(java.util.Locale.FRENCH));
        v.setTextViewText(R.id.widget_principal, m.principal);
        v.setTextColor(R.id.widget_principal, m.perime ? 0x99FFFFFF : 0xFFFFFFFF);
        boolean barre = m.semainePourcent >= 0 && !m.semaineTotal.isEmpty();
        v.setViewVisibility(R.id.widget_s, barre ? View.VISIBLE : View.GONE);
        if (barre) {
            v.setTextViewText(R.id.widget_semaine, "Sem. " + m.semaineTotal);
            v.setViewVisibility(R.id.widget_barre, m.semaineDepassee ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.widget_barre_depasse, m.semaineDepassee ? View.VISIBLE : View.GONE);
            v.setProgressBar(m.semaineDepassee ? R.id.widget_barre_depasse : R.id.widget_barre, 100, m.semainePourcent, false);
        }
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, widgetId + 30000, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(widgetId, v);
    }
}
