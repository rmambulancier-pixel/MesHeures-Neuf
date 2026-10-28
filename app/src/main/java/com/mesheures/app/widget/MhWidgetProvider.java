package com.mesheures.app.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import com.mesheures.app.MainActivity;
import com.mesheures.app.R;
import com.mesheures.app.programmation.ProgrammationNative;
import com.mesheures.app.programmation.ProgrammationPlan;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

/**
 * V37.8.0 : widget « MesHeures · Service » (le relevé et la paie : MhWidgetSemaineProvider).
 * V37.8.0-A : widget MesHeures, miroir passif. Le contenu est décidé par WidgetModele (logique pure, testée dans la JVM) ;
 * ici : choix de la taille, pose des textes, chronomètre, clics et mises à jour (minuit, services programmés).
 */
public class MhWidgetProvider extends AppWidgetProvider {
    public static final String PREFS = "mh_widget";
    public static final String KEY_PAYLOAD = "payload";
    public static final String ACTION_REFRESH = "com.mesheures.app.widget.REFRESH";
    /** Sous ces dimensions (dp), mise en page compacte ; sous MOYEN_HAUTEUR, la ligne de détail est masquée. */
    static final int PETIT_HAUTEUR = 150, PETIT_LARGEUR = 230, MOYEN_HAUTEUR = 175;
    /** V37.8.1-B : bandeau Quatorzaine complet à partir de Q_COMPLET dp (Restant, HS, brut), titre et barre seuls à partir
     *  de Q_BARRE ; en dessous, masqué (jamais de bas coupé). Hauteurs estimées : 212 dp et 192 dp (4 × 2 sur le Pixel : environ 224 dp). */
    static final int Q_COMPLET = 220, Q_BARRE = 200;

    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_REFRESH.equals(intent.getAction())) refreshAll(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
        programmerMinuit(context);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        updateOne(context, manager, id);
    }

    public static void refreshAll(Context context) {
        MhWidgetSemaineProvider.refreshAll(context);   /* V37.8.0 : les deux widgets suivent les mêmes mises à jour */
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, MhWidgetProvider.class));
            for (int id : ids) updateOne(context, manager, id);
            if (ids.length > 0) programmerMinuit(context);
        } catch (RuntimeException e) {
            android.util.Log.e("MesHeuresWidget", "refreshAll", e);
        }
    }

    /* V37.8.0 : taille réelle en portrait = largeur MIN, hauteur MAX (convention d'Android). Avant : hauteur MIN (paysage),
       plus petite : le grand format pouvait être choisi pour une zone trop basse et son bas était coupé. */
    static int hauteur(Bundle o) { return o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)); }
    static boolean petit(Bundle o) {
        if (o == null) return false;
        int h = hauteur(o), w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        return (h > 0 && h < PETIT_HAUTEUR) || (w > 0 && w < PETIT_LARGEUR);
    }
    static boolean moyen(Bundle o) { int h = hauteur(o); return h > 0 && h < MOYEN_HAUTEUR; }

    private static void updateOne(Context context, AppWidgetManager manager, int widgetId) {
        Bundle options = manager.getAppWidgetOptions(widgetId);
        boolean compact = petit(options), serre = !compact && moyen(options);
        RemoteViews v = new RemoteViews(context.getPackageName(), compact ? R.layout.widget_mesheures_petit : R.layout.widget_mesheures);
        long maintenant = System.currentTimeMillis();
        WidgetModele.Vue m = modele(context, maintenant);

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
        texte(v, R.id.widget_semaine, m.semaine);
        boolean barre = m.semainePourcent >= 0;
        v.setViewVisibility(R.id.widget_barre, barre && !m.semaineDepassee ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.widget_barre_depasse, barre && m.semaineDepassee ? View.VISIBLE : View.GONE);
        if (barre) v.setProgressBar(R.id.widget_barre, 100, m.semainePourcent, false);

        if (!compact) {
            texte(v, R.id.widget_detail, serre ? "" : m.detail);
            texte(v, R.id.widget_prochain, m.prochain);
            texte(v, R.id.widget_pied, m.pied);

            /* V37.8.1-B : bandeau Quatorzaine, selon la hauteur disponible (le pied « Données du… » prend une ligne) */
            int h = hauteur(options);
            boolean inconnu = h <= 0, pied = !m.pied.isEmpty();
            boolean qBandeau = m.quatorzainePourcent >= 0 && (inconnu || h >= (pied ? Q_COMPLET : Q_BARRE));
            boolean qLigne = qBandeau && !pied && (inconnu || h >= Q_COMPLET);
            v.setViewVisibility(R.id.widget_q, qBandeau ? View.VISIBLE : View.GONE);
            if (qBandeau) {
                v.setTextViewText(R.id.widget_q_titre, m.quatorzaineTitre);
                v.setTextViewText(R.id.widget_q_total, m.quatorzaineTotal);
                v.setProgressBar(R.id.widget_q_barre, 100, m.quatorzainePourcent, false);
                v.setViewVisibility(R.id.widget_q_ligne, qLigne ? View.VISIBLE : View.GONE);
                texte(v, R.id.widget_q_detail, qLigne ? m.quatorzaineDetail : "");
                texte(v, R.id.widget_q_brut, qLigne ? m.quatorzaineBrut : "");
            }

            Intent add = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("mh_deeplink", "jour");
            v.setOnClickPendingIntent(R.id.widget_add, PendingIntent.getActivity(context, widgetId + 10000, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, widgetId, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(widgetId, v);
    }

    /** Contenu commun aux deux widgets : résumé de l'application + services programmés connus d'Android. */
    static WidgetModele.Vue modele(Context context, long maintenant) {
        String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_PAYLOAD, null);
        String lignes = context.getSharedPreferences(ProgrammationNative.PREFS, Context.MODE_PRIVATE).getString("lignes", "");
        List<ProgrammationPlan.Item> programmes = ProgrammationPlan.parse(lignes);
        return WidgetModele.construire(raw, maintenant, ZoneId.systemDefault(), programmes);
    }

    static void texte(RemoteViews v, int id, String s) {
        v.setViewVisibility(id, s == null || s.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(id, s == null ? "" : s);
    }

    /** Mise à jour juste après minuit : le widget ne présente jamais les données de la veille comme celles du jour. */
    static void programmerMinuit(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            long minuit = ZonedDateTime.now(ZoneId.systemDefault()).toLocalDate().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 60_000L;
            Intent i = new Intent(context, MhWidgetProvider.class).setAction(ACTION_REFRESH);
            am.set(AlarmManager.RTC, minuit, PendingIntent.getBroadcast(context, 3780, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } catch (RuntimeException e) {
            android.util.Log.e("MesHeuresWidget", "minuit", e);
        }
    }
}
